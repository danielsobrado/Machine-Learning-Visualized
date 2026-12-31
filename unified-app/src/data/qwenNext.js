import { makeQwenDrills } from './qwenNextDrills.js';
// Original teaching examples; simplified calculators are not model implementations or benchmarks.
// Published configuration verified 2026-12-31 against the official model card
// (https://huggingface.co/Qwen/Qwen3.8-Flash-Next) and release post
// (https://qwen.ai/blog?id=qwen3.8-flash-next). Derived accounting below states
// its assumptions; the vision encoder's parameter count is not listed separately
// on the card, so it is never added to or subtracted from the 125B main model.
export const QWEN_SOURCE = 'https://huggingface.co/Qwen/Qwen3.8-Flash-Next';
export const QWEN_REPO = 'https://github.com/QwenLM/Qwen3.8-Flash-Next';
export const QWEN_CONFIG = Object.freeze({
  mainParamsB: 125, activatedParamsB: 6, ngramParamsB: 51, mtpParamsB: 4,
  hidden: 2560, vocabPadded: 248320, ngramRows: 20_000_000, layers: 48,
  gdnLayers: 36, qsaLayers: 12, qsaQueryHeads: 24, qsaKvHeads: 2, qsaHeadDim: 256,
  qsaBudgetBlocks: 512, qsaBudgetTokens: 2048, experts: 512, routedActive: 10,
  sharedActive: 1, expertIntermediate: 640, residualBranches: 4, residualBottleneckRank: 320,
  nativeContext: 262_144, extendedContext: 1_000_000,
});
const need = (ok, message) => { if (!ok) throw new RangeError(message); };
export function qsaRead(context, blockSize, blocks) {
  need(context >= 0 && blockSize > 0 && blocks >= 0, 'context and blocks must be nonnegative, blockSize positive');
  return Math.min(context, blockSize * blocks);
}
// KV cache for the 12 QSA layers only: K and V, 2 KV heads of dimension 256.
// Gated DeltaNet layers keep a fixed-size state instead of a growing cache.
// Indexer keys are excluded; caching them would add 12 x 128 values per token.
export function qsaKvCacheBytes(context, bytesPerValue = 2) {
  need(context >= 0 && bytesPerValue > 0, 'context must be nonnegative and bytesPerValue positive');
  return context * QWEN_CONFIG.qsaLayers * 2 * QWEN_CONFIG.qsaKvHeads * QWEN_CONFIG.qsaHeadDim * bytesPerValue;
}
// 20,000,000 rows at the 2560-wide hidden size: 51.2B, matching the listed 51B.
export function ngramTableParams() { return QWEN_CONFIG.ngramRows * QWEN_CONFIG.hidden; }
// One routed expert as a SwiGLU MLP (gate, up and down matrices). All 512 routed
// experts in all 48 layers come to about 120.8B of the 125B main model; the 11
// experts active per token and layer (10 routed + 1 shared) come to about 2.6B
// of the 6B activated, the rest being attention, DeltaNet, embeddings and head.
export function expertParams() { return 3 * QWEN_CONFIG.hidden * QWEN_CONFIG.expertIntermediate; }
export function gatedUpdate(x, read, write) {
  need(x.length === read.length, 'read gate must match the residual width');
  return x.map((v, i) => v + write * read[i] * v);
}
export function hashNgram(ids, buckets) {
  need(Number.isInteger(buckets) && buckets > 0, 'buckets must be a positive integer');
  need(ids.every(id => Number.isInteger(id) && id >= 0), 'token ids must be nonnegative integers');
  return ids.reduce((h, id) => (h * 31 + id) % buckets, 0);
}
export function expertBudget(stored, active) {
  need(stored > 0 && active >= 0 && active <= stored, 'active experts must lie between zero and the stored count');
  return { stored, active, fraction: active / stored };
}
export function trainingSteps(tokens, batch) {
  need(tokens >= 0 && batch > 0, 'tokens must be nonnegative and batch positive');
  return Math.ceil(tokens / batch);
}
export function taskCost(seconds, successProbability) {
  need(seconds >= 0 && successProbability >= 0 && successProbability <= 1, 'seconds must be nonnegative and probability within [0, 1]');
  return successProbability === 0 ? Infinity : seconds / successProbability;
}

export const chapters = [
  {
    id: 'qwen-hybrid-qsa', title: 'Hybrid Attention with QSA', short: 'Read the right blocks',
    description: 'Combine a compact running memory with selective access to micro-blocks of earlier tokens.',
    prerequisites: ['attention-mechanism', 'kv-cache'], minutes: 30,
    objective: 'Explain why block selection can save memory traffic without guaranteeing an equal latency speedup.',
    analogy: 'Imagine reading a long case file. A running notebook preserves the broad story. When you need an exact number, an index sends you to a few short passages in the original file.',
    fact: 'Qwen pairs Gated DeltaNet with QSA: 12 repeats of three DeltaNet layers then one QSA layer (36 + 12 = 48). QSA has 24 query heads but only 2 KV heads of dimension 256, an MQA indexer (4 query heads, 1 shared key head, dimension 128), and a budget of 512 blocks / 2,048 tokens, so a micro-block is 4 tokens. Context is 262,144 tokens natively, extensible to 1,000,000 with YaRN.',
    sections: [
      ['Start with ordinary attention', 'A token is one piece of text. A query represents what the current position needs; keys help find relevant positions; values carry information to combine. During decoding, reading a growing cache of earlier keys and values can cost substantial memory bandwidth. During prefill, computing attention for many prompt positions also adds work.'],
      ['Two complementary ways to remember', 'A recurrent state is a compact running summary: update it as tokens arrive instead of re-reading every old token. This is efficient, but a compressed state may lose exact details. Sparse attention offers another path: choose some old context and read its detailed representations. Hybrid layers let the network use both kinds of access.'],
      ['Select a block, then use its tokens', 'A lightweight indexer identifies useful small groups of adjacent tokens. Fetching groups can be friendlier to hardware than fetching isolated positions. Selection is sparse and done independently in each QSA layer; the computation within selected context can still use individual token keys and values. Micro-block selection does not mean replacing every group with one output token.'],
      ['Separate a saving from a speedup', 'An estimate of tokens read omits indexer work, cache layout, projections, memory bandwidth and the other layers. Fewer reads can help without making end-to-end time shrink by the same factor. A selection mistake can also hide the evidence needed for a correct answer. Compare quality and measured time at the same context length.'],
    ],
    formula: 'selected-token budget = min(visible tokens, block size × selected blocks)',
    worked: 'Toy example: 32 visible tokens form eight blocks of four. Selecting two full blocks loads eight token positions: 25% of the dense read count, a 4× reduction in this count, not a measured 4× speedup. At the real native context the 2,048-token budget is 2,048 / 262,144 ≈ 0.78% of positions, while the indexer still scores 262,144 / 4 = 65,536 blocks. Only the 12 QSA layers grow a KV cache: 12 layers × K and V × 2 heads × 256 = 12,288 values per token, 24 KiB per token in bf16, so 6 GiB at 262,144 tokens before indexer keys and overhead. A causal mask must still exclude future positions inside a boundary block.',
    trap: 'QSA is not synonymous with FlashAttention or with every other sparse-attention design. Also, a small read budget does not by itself prove that the entire KV cache is small.',
    controls: [{ id: 'budget', label: 'Selected blocks', min: 1, max: 8, step: 1, value: 2 }],
    experiment: 'Predict how many token positions four blocks will read. Then increase the budget. The fixed scores in this toy index rank blocks by relevance; they are not learned Qwen scores.',
    exercises: [
      ['Calculate', 'A toy decode query sees 4,096 tokens. With 64 selected blocks of four tokens each, what share is read?', '64 × 4 = 256 tokens; 256 / 4,096 = 6.25%. The read-count reduction is 16×. You still need a latency benchmark.'],
      ['Debug', 'A selected block contains positions 12–15, but the query is at position 13. Which positions may it attend to?', 'Only 12 and 13 from that block. Selecting a whole block must not bypass causal masking.'],
      ['Design', 'The answer is a serial number mentioned once 80,000 tokens ago. How would you test the sparse budget?', 'Place exact-match facts at many distances among distractors. Sweep the budget; measure retrieval accuracy, prefill time, decode time and peak memory. A recurring summary may not preserve the exact string.'],
    ],
    questions: [
      ['What does QSA select at its indexing stage?', ['Micro-blocks of earlier context', 'Only single token positions', 'Which optimizer updates a layer'], 0, 'The index selects small contiguous groups; detailed attention can still use token representations inside them.'],
      ['Why combine a running state with selective attention?', ['They remove the need for training the attention layers at all', 'They offer compressed history and access to selected details', 'They make every past token equally visible to every later layer'], 1, 'A compact state is useful for broad history while sparse access provides another route to particular evidence.'],
      ['Two blocks of four from 32 tokens represent which read fraction?', ['50%', '6.25%', '25%'], 2, 'Two times four is eight, and eight divided by 32 is one quarter of the dense token count.'],
      ['A toy has 8× fewer reads. What latency claim is justified?', ['An 8× end-to-end speedup on every GPU and batch size', 'Latency needs measurement including indexing and other work', 'An 8× reduction in all stored weights and cache entries'], 1, 'The read-count ratio excludes many costs and cannot be substituted for an end-to-end benchmark.'],
      ['A block straddles the current query. What must remain enforced?', ['Causal masking of future positions', 'Reading all future tokens', 'Discarding the whole prompt'], 0, 'Block selection cannot allow future-token information to leak into a causal prediction.'],
      ['Which evaluation detects a missed old fact?', ['Counting model files and their total download size', 'Measuring only short prompts that fit in one block budget', 'Exact retrieval at varied distances with distractors'], 2, 'Long-range exact retrieval probes whether the selection mechanism preserves access to the needed evidence.'],
    ],
    terms: [['Micro-block', 'A small contiguous group selected as one unit for attention access.'], ['Recurrent state', 'A compact representation updated as the sequence advances.'], ['Prefill', 'Processing the prompt before generating new tokens.'], ['Decode', 'Generating new tokens while reusing earlier computation.']],
  },
  {
    id: 'qwen-gated-residual', title: 'Gated Residual', short: 'Control reads and writes',
    description: 'Understand widened residual streams, element-wise reads, and scalar writes with small vectors.',
    prerequisites: ['residual-stream'], minutes: 25,
    objective: 'Trace a gated update and distinguish a read vector from a branch write scalar.',
    analogy: 'A shared workspace has several notebooks. A read gate controls which details a worker takes from a notebook; a write gate controls how strongly the worker adds the result back.',
    fact: 'Qwen uses four residual branches (gate bottleneck rank 320), data-dependent element-wise read gates and a scalar write gate per branch. The release post says extra branch mixing was removed once the gates were expressive enough, and the residual state can be stored in FP8 to cut memory traffic.',
    sections: [
      ['Why keep a residual path?', 'In a simple residual layer, x_next = x + F(x). The layer adds a learned correction while preserving a direct path for the old representation. This helps information and gradients travel through a deep network. The residual stream is the representation passed between layers, not a collection of independent answers.'],
      ['Read and write have different jobs', 'A read gate scales features before the transformation sees them. An element-wise gate can admit one coordinate strongly and another weakly. A write gate scales a branch update before it is added back. A scalar applies the same multiplier across that branch update. These controls are not interchangeable.'],
      ['What widening adds', 'Multiple residual branches provide more channels for carrying information across depth. Qwen reports that additional branch mixing added no significant benefit once the read and write gates were expressive enough, so it was removed; normalization and low-rank gate projections remain. Our two-coordinate experiment isolates one branch and sets F to the identity so you can do every multiplication by hand; it is not the full architecture.'],
      ['Stability is a training property', 'A zero write gate preserves the old value in our toy. This illustrates how updates can be moderated, but does not prove that all real gradients remain bounded. Gate initialization, normalization, optimizer settings and training data still matter. A small gate value also does not mean the sublayer computation was skipped.'],
    ],
    formula: 'toy: x_next = x + w × F(r ⊙ x), with F(z) = z',
    worked: 'Take x = [2, 4], read r = [0.5, 0.25], and write w = 0.5. Read: r ⊙ x = [1, 1]. Transform: identity leaves [1, 1]. Write: [0.5, 0.5]. Add the residual: [2.5, 4.5]. The two read multipliers differ; the write multiplier is shared.',
    trap: 'The official read gate is element-wise; the write gate is a scalar per branch. The slider range 0–1 is chosen for this toy and is not a claim about the implementation’s gate parameterization.',
    controls: [{ id: 'read', label: 'First coordinate read gate', min: 0, max: 1, step: 0.05, value: 0.5 }, { id: 'write', label: 'Branch write gate', min: 0, max: 1, step: 0.05, value: 0.5 }],
    experiment: 'Predict the output when write is zero. Then restore it to 0.5 and change only the first read coordinate. Explain why the second output stays fixed.',
    exercises: [
      ['Calculate', 'For x = [3, 2], r = [1, 0.5], w = 0.2 and identity F, find the next state.', 'Read [3, 1], write [0.6, 0.2], add to x: [3.6, 2.2].'],
      ['Compare', 'Does reading nothing mean the residual stream becomes zero?', 'No. With F equal to identity and a zero read vector the update is zero, but the old x remains. With a general F, biases can produce a nonzero output even from zero input.'],
      ['Explain', 'A colleague claims a 0.01 write gate means the layer uses 1% of its FLOPs. What is missing?', 'Scaling a computed output does not save the computation that produced it. Actual compute savings require an implementation that skips work, which this gate equation does not establish.'],
    ],
    questions: [
      ['Which operation is element-wise in the stated Qwen design?', ['A single write scalar for the whole model', 'The read gate, element by element', 'The optimizer-step counter'], 1, 'Read gates modulate features individually, while a write scalar controls each branch update.'],
      ['With identity F, what does a zero write gate do?', ['Preserves x', 'Erases x', 'Doubles x'], 0, 'The entire added update is multiplied by zero, so the residual value passes through unchanged.'],
      ['What is the toy update for x=2, r=0.5 and w=0.5?', ['0.5', '2', '2.5'], 2, 'The read produces one, the write contributes 0.5, and the residual addition returns 2.5.'],
      ['Why is the identity transform used in this exercise?', ['It is the complete Qwen sublayer, gates and all', 'It makes read, write and addition easy to trace', 'It proves all training with these gates is stable'], 1, 'Identity removes unrelated computation so the numerical example isolates the two gates.'],
      ['Does a small write weight guarantee less computation?', ['No, the update may already have been computed', 'Yes, in direct proportion to the size of the gate', 'Yes, because the gated parameters disappear from memory'], 0, 'A multiplication after a sublayer can reduce its influence without reducing its execution cost.'],
      ['What does widening a residual stream provide?', ['Extra generated tokens at no extra serving cost', 'An automatic proof that training will converge', 'Additional channels for cross-layer information'], 2, 'Additional branches carry a richer state, with gates and projections controlling its use.'],
    ],
    terms: [['Residual stream', 'The evolving representation passed between layers.'], ['Element-wise product', 'Multiplication of corresponding vector coordinates.'], ['Scalar gate', 'One multiplier applied to an entire branch update.'], ['Gradient', 'Sensitivity of the loss to a parameter or activation.']],
  },
  {
    id: 'qwen-ngram-embedding', title: 'N-gram Embedding', short: 'Look up local patterns',
    description: 'Trace token n-grams through a toy hash table and understand collisions, learned vectors, and offloading.',
    prerequisites: ['embeddings', 'tokenization'], minutes: 30,
    objective: 'Distinguish a deterministic table address from a learned vector and quantify the cost of moving rows.',
    analogy: 'A phrasebook stores useful representations of short patterns. Instead of making a large network reconstruct every familiar local pattern, look up a compact entry and combine it with the token’s representation.',
    fact: 'The model card lists 51B additional n-gram parameters: 20,000,000 bigram/trigram rows at layer 2. At the 2,560-wide hidden size that is 20,000,000 × 2,560 = 51.2B values, matching the listed 51B after rounding. It is a single layer near the start of the network, and the table can live in host memory with asynchronous prefetching.',
    sections: [
      ['A token alone loses its neighbors', 'A token embedding maps a token ID to a vector. A bigram uses two consecutive IDs, and a trigram uses three. These are token sequences, not necessarily whole words. A causal lookup at position t can use the IDs ending at t; it must not consult the unknown token at t+1.'],
      ['Address first, learn the contents', 'In a hash-addressed design, a deterministic function maps the short ID sequence to a table row. The row contains learned numbers, updated through training. The hash is an address calculation, not a database of human-readable facts. The toy polynomial hash here demonstrates addressing only and is not the official hash function.'],
      ['Collisions and generalization', 'A finite table can map different sequences to the same row. This is a collision, and it means that row must serve more than one pattern. Enlarging a table changes the collision tradeoff but costs memory. Surrounding network computation can still distinguish contexts; one shared row does not make entire model outputs identical.'],
      ['Why lookup changes the memory tradeoff', 'A lookup reads selected rows instead of running every row through a matrix multiplication. A large table can therefore add capacity with relatively little arithmetic. Moving requested rows from host RAM still consumes bandwidth and adds latency. Prefetching may overlap that transfer with other work, but a missed prefetch or a slow link can expose the delay.'],
    ],
    formula: 'toy hash: h = (31 × h + token_id) mod table_size, starting at h = 0',
    worked: 'For token IDs [1, 2] in eight rows: h becomes 1, then (31 + 2) mod 8 = 1. For [1, 10], it is also 1: a collision. Reversing the first sequence to [2, 1] yields 7. Real token IDs and learned tables are much larger.',
    trap: 'An n-gram table is not an independently editable knowledge base. Swapping trained rows without compatible weights and validation is not guaranteed to insert or remove a fact. Also, n-gram lookup does not replace all MoE computation.',
    controls: [{ id: 'token', label: 'Second token ID', min: 0, max: 15, step: 1, value: 2 }, { id: 'buckets', label: 'Table rows', min: 4, max: 16, step: 4, value: 8 }],
    experiment: 'Keep the first ID at 1. Predict the row for second IDs 2 and 10 with eight rows. Then enlarge the table to 16 and check whether that particular collision remains.',
    exercises: [
      ['Trace', 'List the causal bigrams for IDs [4, 7, 2].', '[4, 7] at the second position and [7, 2] at the third. The first position needs an explicit boundary convention or has no full bigram.'],
      ['Calculate', 'A row holds 256 values at two bytes each. How many bytes must be moved for 10 distinct rows, ignoring overhead?', '256 × 2 × 10 = 5,120 bytes. Repeated row accesses may reuse a cache; metadata and transfer overhead can add cost.'],
      ['Evaluate', 'A table fits in host RAM but not GPU memory. What measurements decide whether offloading helps?', 'Measure transfer bandwidth, prefetch hit rate, exposed stalls, end-to-end throughput and peak device memory under realistic batching. Capacity saved on the device can be offset by transfer latency.'],
    ],
    questions: [
      ['What does the hash function produce in this toy?', ['A final answer', 'A new learned optimizer', 'A table address'], 2, 'The deterministic hash selects a row; learning changes the vector stored at that row.'],
      ['Two n-grams share a row. What is this called?', ['A hash collision', 'A residual branch', 'A reasoning effort'], 0, 'A finite hash table may map distinct sequences to the same address, creating a shared representation.'],
      ['Which IDs are allowed in a causal bigram ending at t?', ['t and t+1', 't−1 and t', 't+1 and t+2'], 1, 'A representation used to predict the next token can depend on the present and past, but not the unknown future.'],
      ['Why can a lookup add capacity with modest arithmetic?', ['Every row is multiplied into the state on every token', 'Host RAM has zero latency compared with GPU memory', 'Only a small number of rows are accessed'], 2, 'Addressing and reading selected vectors avoids evaluating all stored table parameters per token.'],
      ['What remains a cost when rows live in host memory?', ['Transfer traffic and potential stalls', 'A mandatory new tokenizer per row', 'No cost at all'], 0, 'Offloading changes where capacity lives; row transfers still need bandwidth and successful scheduling.'],
      ['Can an arbitrary row swap reliably replace one fact?', ['Always, because each row stores one readable sentence', 'No, the learned representation and other weights interact', 'Yes, provided the row number happens to be prime'], 1, 'The table is part of a jointly trained network rather than a collection of isolated, human-readable facts.'],
    ],
    terms: [['Bigram / trigram', 'Two / three adjacent tokens.'], ['Hash collision', 'Different keys receiving the same table address.'], ['Offloading', 'Keeping some data outside accelerator memory and transferring it when needed.'], ['Prefetching', 'Requesting data early enough to overlap its transfer with other work.']],
  },
  {
    id: 'qwen-multimodal-moe', title: 'Multimodal Sparse MoE', short: 'Store many, run a few',
    description: 'Separate total capacity, active experts, n-gram storage, and the cost of multimodal inputs.',
    prerequisites: ['moe', 'multimodal-llm'], minutes: 30,
    objective: 'Read parameter counts correctly and explain why low active compute does not imply a small memory footprint.',
    analogy: 'A large workshop owns many specialist stations. Each job visits a few stations, plus a shared workbench. Buying all the stations determines storage; the route taken by one job determines part of its computation.',
    fact: 'The card lists a 125B main model with 6B activated, plus 51B n-gram embeddings and 4B MTP. It reports 512 experts, 10 routed plus one shared active expert, and a vision encoder.',
    sections: [
      ['Routing selects computation', 'A router scores experts for a token representation and chooses a small subset. Their outputs are combined with routing weights. A shared expert provides a path used broadly. The selected experts need not have human-assigned specialties such as “math” or “images”; any specialization is learned.'],
      ['Three different accounting questions', 'Stored parameters determine how many weight values exist. Active parameters describe the values involved in processing a token under a stated accounting convention. Runtime memory additionally includes activations, KV cache, workspaces and framework overhead. A routed-expert fraction cannot alone recover the active parameter total, because shared and dense components also contribute.'],
      ['Multimodal inputs still need representations', 'A vision encoder turns visual input into representations the language model can use. More image patches or video frames can increase sequence length and preprocessing work. Sparse language-model routing does not make the vision encoder, attention or input processing free. Compare workloads with matched image resolution and frame sampling.'],
      ['Sparse work can have dense systems costs', 'Experts must reside somewhere or be transferred. Distributed routing can move token activations between devices; skewed routing can overload a few experts. Thus low per-token active capacity is only one part of efficiency. Batch shape, load balance, communication and quantization influence actual throughput.'],
    ],
    formula: 'toy routed fraction = selected routed experts / available routed experts',
    worked: 'Ten routed selections from 512 available experts is 10 / 512 ≈ 1.95%. This is a routing fraction, not 6 / 125 = 4.8% activated, and not total runtime memory. Cross-check the card: one expert is a SwiGLU MLP of 3 × 2,560 × 640 ≈ 4.92M parameters, so all routed experts in 48 layers are 512 × 48 × 4.92M ≈ 120.8B of the 125B main model, and the 11 active experts per layer (10 routed + 1 shared) are about 2.6B of the 6B activated; attention, DeltaNet, embeddings and the output head make up most of the rest. For storage, 125B + 51B + 4B = 180B values; at two bytes each that is 360 GB in decimal units before runtime memory. The card does not list the vision encoder separately, so do not add or subtract a guessed size for it.',
    trap: 'The 51B n-gram table is additional to the 125B main model. “6B activated” is not a claim that a 6B-sized weight file or 12 GB of RAM can hold the full model.',
    controls: [{ id: 'active', label: 'Selected routed experts (toy budget)', min: 1, max: 32, step: 1, value: 10 }],
    experiment: 'Increase the toy routed budget. Explain why the active markers change while the 512 stored slots stay fixed. The actual model’s published routing count is 10; this slider is a design experiment.',
    exercises: [
      ['Account', 'Why is 125B − 51B not the main model size described by the card?', 'Because the 51B n-gram parameters are listed in addition to the 125B main model, not as a subset to subtract.'],
      ['Calculate', 'How many raw bytes do 51B table parameters occupy at one byte per value? Is that the full inference memory?', '51 billion bytes, or 51 GB decimal. This omits scales or other quantization metadata, main weights, activations, caches and execution buffers.'],
      ['Diagnose', 'Two GPUs have identical FLOPs but different interconnect bandwidth. Why can MoE throughput differ?', 'Routing may move token activations to remote experts and return their outputs. Communication and load imbalance can dominate even with identical peak compute.'],
    ],
    questions: [
      ['How are the n-gram parameters counted in the card?', ['Included inside the 6B activated parameter count', 'Additional to the 125B main model', 'Subtracted from the vision encoder input token count'], 1, 'The model overview separates the main model, n-gram embeddings and MTP rather than merging these counts.'],
      ['What does a low active-parameter count directly describe?', ['Part of the per-token computation', 'The full model download size', 'All runtime memory'], 0, 'Active computation and stored capacity answer different questions; inactive weights still require storage somewhere.'],
      ['What is 10 divided by 512 approximately?', ['19.5%', '51.2%', '1.95%'], 2, 'This is a routed selection fraction only; it omits dense and shared computation.'],
      ['What extra cost can more video frames introduce?', ['A guaranteed lower sequence length for the language model', 'More visual processing and input representations', 'Fewer stored experts needed in the language model layers'], 1, 'Multimodal preprocessing and longer input sequences add work independently of sparse expert selection.'],
      ['Why might expert imbalance slow a batch?', ['Some devices receive more routed work', 'All expert weights vanish', 'The tokenizer stops working'], 0, 'An overloaded device can become the critical path while others wait for its outputs.'],
      ['Which is a valid inference-memory estimate?', ['6B activated parameters times bytes per weight, and nothing else', 'Ten routed expert IDs times four bytes each, plus the router', 'Weights plus cache, activations, buffers and other overhead'], 2, 'Runtime memory includes multiple allocations beyond active parameters and must respect precision and placement.'],
    ],
    terms: [['Router', 'A learned mechanism that chooses expert computation for a representation.'], ['Shared expert', 'An expert path used broadly alongside routed paths.'], ['Active parameters', 'Parameters used for a token under the stated counting convention.'], ['MTP', 'Multi-token prediction; an additional component listed separately in this model card.']],
  },
  {
    id: 'qwen-training-recipe', title: 'Tailored Training Recipe', short: 'Budget updates carefully',
    description: 'Understand optimizer roles, token batches, scaling-law experiments, and why fewer steps need careful interpretation.',
    prerequisites: ['optimizers', 'training-loop-dynamics'], minutes: 30,
    objective: 'Compute optimizer-step counts and distinguish batch-size warmup from learning-rate warmup.',
    analogy: 'Training is a long series of workshop adjustments. Different tools suit different parts. Taking measurements in larger groups can reduce the number of adjustments, but does not mean fewer objects were measured.',
    fact: 'Qwen applies Muon to two-dimensional linear maps (attention, DeltaNet and expert weights, with fused QKV, SwiGLU and DeltaNet projections split before orthogonalization) and AdamW to embeddings, the router and low-rank gated-residual parameters. With refitted scaling laws it starts at the target batch size; the reported batch-size warmup needed 18.8% more optimizer steps for no better result.',
    sections: [
      ['What an optimizer changes', 'Backpropagation supplies gradients: directions associated with changing loss. An optimizer converts them into parameter updates. AdamW tracks moment estimates and applies decoupled weight decay. Muon uses a matrix-oriented momentum update with an approximate orthogonalization step. Different tensor roles can benefit from different update rules.'],
      ['Why split weight categories?', 'A two-dimensional weight matrix and a small normalization vector have different structure. Qwen reported assignment follows that split: Muon for the main two-dimensional maps in attention, DeltaNet and experts, AdamW for embeddings, the MoE router and the low-rank gated-residual parameters, and fused projections split into their separate maps before orthogonalization. A toy assignment exercise is still a design illustration, not a reproduction of Qwen training.'],
      ['Batch size is not learning rate', 'A token batch is how many tokens contribute to one optimizer update, possibly accumulated over multiple microbatches and devices. A batch-size warmup starts with smaller batches. A learning-rate warmup starts with smaller step sizes. Removing one does not establish that the other is absent.'],
      ['Scaling laws guide, experiments decide', 'A scaling law is an empirical fit relating training choices and outcomes. Changing the architecture can change that relationship. Refitting means running experiments and estimating a new useful regime. Starting with a large target batch may reduce updates at fixed token count, while each update contains more work. Compare validation loss, processed tokens, wall time and stability together.'],
    ],
    formula: 'optimizer steps ≈ ceil(total training tokens / tokens per optimizer step)',
    worked: 'For a toy 1,024-token run, batch 64 requires 16 updates. Batch 256 requires four. Both process 1,024 tokens. In a two-phase illustration, 512 tokens at batch 64 plus 512 at batch 256 requires 8 + 2 = 10 updates, 2.5× the constant-batch count. That exaggerates Qwen reported schedule, where batch-size warmup cost 18.8% more steps; the toy isolates accounting, not convergence quality.',
    trap: 'Fewer optimizer steps do not automatically mean proportionally lower FLOPs, and “no batch-size warmup” does not mean “no learning-rate warmup.” A stable setting from one architecture is not a universal default.',
    controls: [{ id: 'batch', label: 'Tokens per optimizer step', min: 64, max: 512, step: 64, value: 256 }],
    experiment: 'Predict the step count when the batch doubles. Compare constant target batching with a toy first half at one-quarter batch. Totals use ceiling because a partial final update still counts.',
    exercises: [
      ['Calculate', 'With 10,000 tokens and 3,000 tokens per optimizer update, how many updates are needed?', 'ceil(10,000 / 3,000) = 4. The last update holds fewer tokens unless the data pipeline pads or drops it.'],
      ['Distinguish', 'You start with the target batch but ramp the learning rate from small to large. Is that contradictory?', 'No. Batch size and learning rate are independent schedules. Removing batch-size warmup does not forbid a learning-rate ramp.'],
      ['Design', 'What would make an optimizer comparison fair?', 'Use matched data and token budgets, document parameter-category assignments and tuning effort, compare validation quality and wall time, and check multiple seeds plus instability indicators. Step counts alone are insufficient.'],
    ],
    questions: [
      ['What does batch-size warmup change?', ['The number of tokens per update over time', 'The vocabulary after every step', 'The number of output experts at inference'], 0, 'Batch-size warmup gradually changes the amount of training data contributing to an optimizer update.'],
      ['1,024 tokens at 256 tokens per update require how many updates?', ['16', '4', '256'], 1, 'Divide the fixed token budget by tokens per update: 1,024 divided by 256 is four.'],
      ['What does removing batch-size warmup imply about learning-rate warmup?', ['It must also disappear', 'It must become longer', 'Nothing by itself about it'], 2, 'A token-batch schedule and a step-size schedule govern different aspects of optimization.'],
      ['Why refit a scaling law after changing the architecture?', ['The measured relationship may change', 'It proves every run converges', 'It eliminates all validation data'], 0, 'An empirical fit belongs to the regime in which it was measured and may not transfer unchanged.'],
      ['Why can fewer updates still involve similar token processing?', ['Updates have no cost', 'Each update can contain more tokens', 'The loss is always zero'], 1, 'Larger batches reduce the number of updates for a fixed dataset while increasing work per update.'],
      ['What is needed to claim an optimizer recipe is better?', ['Only its name and the laboratory that published it', 'Only fewer optimizer steps at the same batch size', 'Matched-budget quality, stability and time measurements'], 2, 'A meaningful comparison measures the outcome and resources consumed, not just one scheduling statistic.'],
    ],
    terms: [['Optimizer step', 'One parameter update after accumulating a batch of gradients.'], ['Microbatch', 'A smaller chunk whose gradients can be accumulated into one update.'], ['Scaling law', 'An empirical relationship used to guide resource allocation.'], ['Learning rate', 'A factor controlling the scale of parameter updates.']],
  },
  {
    id: 'qwen-reasoning-control', title: 'Native Reasoning Control', short: 'Spend effort where it helps',
    description: 'Choose reasoning effort by task outcomes, including retries, and separate effort from thinking on/off.',
    prerequisites: ['test-time-compute-thinking-budgets'], minutes: 25,
    objective: 'Choose a reasoning policy using measured success, latency and token use rather than response speed alone.',
    analogy: 'Before submitting a tricky calculation, you can spend time checking it. A short check is quick, but repeated failed submissions can cost more than one careful attempt.',
    fact: 'The Flash-Next card documents reasoning_effort values low, medium and xhigh, with xhigh as default. It separately exposes enable_thinking and preserve_thinking, both on by default in the card example; serving-framework support and flag placement matter.',
    sections: [
      ['Effort is an inference control', 'An effort setting influences how much the model deliberates while producing a response. It is separate from architecture, stored parameters and training optimizer choice. It is not a fixed promise of a particular number of tokens or a guarantee that a hard problem will be solved.'],
      ['Three controls, three questions', 'reasoning_effort asks how much reasoning effort to use. enable_thinking controls whether thinking is enabled. preserve_thinking controls retention of earlier thinking in the conversation format. Do not use low effort as a synonym for thinking disabled. Consult the serving engine’s supported request schema.'],
      ['Optimize completed tasks', 'Per-response latency answers how soon one response arrives. Task latency also includes tool work, verification and retries. In a simplified independent-retry model with success probability p, the expected attempts are 1/p. If each attempt costs t seconds, expected time is t/p. Real retries may be correlated or capped; then this model no longer describes them accurately.'],
      ['Build a small evaluation', 'Use representative easy and difficult tasks with checkable outcomes. Sweep supported effort settings while holding the model, tools, sampling configuration and output limits fixed. Record completion success, total tokens, time and retries. Choose a policy on held-out tasks. A stronger setting may pay for itself on complex jobs but waste resources on easy ones.'],
    ],
    formula: 'toy expected seconds to success = seconds per attempt / probability of success',
    worked: 'Toy low effort costs 2 seconds with p = 0.25: expected time is 8 seconds. Toy xhigh costs 5 seconds with p = 1: time is 5 seconds. These are invented values showing how retries can reverse the ranking; they are not Qwen benchmark results.',
    trap: 'Lower effort can be faster per response yet slower per completed task. The retry calculation assumes independent attempts with constant cost and probability; production workflows can violate all three assumptions.',
    controls: [{ id: 'success', label: 'Low-effort success probability (toy)', min: 0.1, max: 1, step: 0.05, value: 0.25 }],
    experiment: 'Predict when the two toy policies tie. Low costs 2 seconds per attempt; xhigh costs 5 with certain success. Move the low-effort probability until both expected times match.',
    exercises: [
      ['Calculate', 'Medium costs 3 seconds per attempt with p = 0.75. Compare it with low at 2 seconds and p = 0.4.', 'Medium: 3 / 0.75 = 4 seconds. Low: 2 / 0.4 = 5 seconds. In this toy retry model, medium wins on time to success.'],
      ['Configure', 'You want thinking enabled at medium effort. What two concepts must you keep separate?', 'Set the supported effort field to medium while keeping thinking enabled in the serving engine’s expected location. Do not disable thinking and expect the effort setting to restore it.'],
      ['Capstone', 'A document-and-image assistant misses old facts, exceeds GPU memory and retries difficult answers. Match interventions to bottlenecks and propose measurements.', 'Test QSA evidence recall versus read budget; profile weights, n-gram placement, visual input cost and cache memory separately; compare reasoning effort by successful-task latency. Gated residual and optimizer changes concern architecture/training and are not ordinary serving knobs. Change one factor at a time before testing interactions.'],
    ],
    questions: [
      ['Which effort values are documented for this model?', ['low, high, unlimited', 'low, medium, xhigh', 'false, true, auto'], 1, 'The official card names low, medium and xhigh; accepted values depend on the serving stack.'],
      ['Is low effort identical to disabling thinking?', ['Yes in all frameworks', 'Only when batch size is large', 'No, these are separate controls'], 2, 'An effort setting and the thinking enable switch answer different configuration questions.'],
      ['An attempt costs 2 seconds and succeeds with p=0.5. Toy expected time?', ['4 seconds', '1 second', '2.5 seconds'], 0, 'Under independent constant-probability retries, expected attempts are two, for a total of four seconds.'],
      ['Which metric best captures retries in a tool workflow?', ['Only the time to the first token of the first response', 'Total time and tokens per successful task', 'Only the length of the first response before any retry'], 1, 'A workflow may need several responses and tool actions before reaching a verified successful outcome.'],
      ['When does the simple t/p model become unreliable?', ['When the arithmetic is done with decimal probabilities', 'When there are three effort settings to choose between', 'When retries are correlated or capped'], 2, 'The calculation assumes unlimited independent attempts at a constant success probability and cost.'],
      ['Which change is usually a serving-time control?', ['Choosing the reasoning effort level', 'Replacing the pretraining optimizer after deployment', 'Widening the trained residual branches at serving time'], 0, 'Reasoning effort can be requested during inference; changing trained architecture or optimization is a different intervention.'],
    ],
    terms: [['Reasoning effort', 'An inference setting that influences deliberation depth.'], ['Task success', 'Completion verified against the task’s acceptance criteria.'], ['Retry', 'Another attempt after a failed or inadequate result.'], ['Held-out evaluation', 'Assessment on tasks not used to tune the policy.']],
  },
];

export const qwenAssessments = Object.fromEntries(chapters.map(c => [c.id, {
  quiz: [...c.questions.map(([prompt, choices, answerIndex, explanation], i) => ({ id: `${c.id}-${String(i + 1).padStart(3, '0')}`, prompt, choices, answerIndex, explanation, level: ['Foundation', 'Mechanism', 'Application', 'Tricky', 'Interview', 'Application'][i], skill: i < 2 ? 'mechanism' : 'transfer', countsForCompletion: true })), ...makeQwenDrills(c.id)],
  labs: c.exercises.map(([title, prompt, successCriteria], i) => ({ id: `${c.id}-practice-${i}`, title, prompt, successCriteria })),
  completionPolicy: { masteryRequired: 6, labsRequired: 1 },
}]));
