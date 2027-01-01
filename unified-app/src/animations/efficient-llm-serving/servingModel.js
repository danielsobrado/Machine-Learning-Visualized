function positiveInteger(value, name, allowZero = false) {
  if (!Number.isInteger(value) || (allowZero ? value < 0 : value <= 0)) throw new RangeError(`${name} must be ${allowZero ? 'non-negative' : 'positive'} integer`);
}

export function kvBytesPerToken({ layers, kvHeads, headDim, bytesPerElement }) {
  [layers, kvHeads, headDim].forEach((value, index) => positiveInteger(value, ['layers', 'kvHeads', 'headDim'][index]));
  // Fractional bytes are real: INT4 KV is 0.5 bytes per element. Requiring an
  // integer here crashed the page when the KV-precision slider reached 0.5.
  positiveNumber(bytesPerElement, 'bytesPerElement');
  return 2 * layers * kvHeads * headDim * bytesPerElement;
}

export function pagedAllocation(tokens, blockSize) {
  positiveInteger(tokens, 'tokens', true);
  positiveInteger(blockSize, 'blockSize');
  const blocks = tokens === 0 ? 0 : Math.ceil(tokens / blockSize);
  const allocatedTokens = blocks * blockSize;
  return { blocks, allocatedTokens, wastedTokens: allocatedTokens - tokens };
}

export function contiguousReservation(tokens, maxSequenceTokens) {
  positiveInteger(tokens, 'tokens', true);
  positiveInteger(maxSequenceTokens, 'maxSequenceTokens');
  if (tokens > maxSequenceTokens) throw new RangeError('tokens exceed maxSequenceTokens');
  return { allocatedTokens: maxSequenceTokens, wastedTokens: maxSequenceTokens - tokens };
}

// One common prefix, present in every request (sharedPrefixTokens is its
// length in that request; the common part is the minimum). Only full blocks
// are reusable: block-hash prefix caches cannot hit on a partial block, so
// the tail of an unaligned shared prefix is recomputed by every request.
// The first request computes the reusable blocks; each later one saves them.
export function prefixCacheTokenSavings(requests, blockSize = 1) {
  if (!Array.isArray(requests) || requests.length === 0) throw new TypeError('requests must be non-empty');
  positiveInteger(blockSize, 'blockSize');
  for (const request of requests) {
    positiveInteger(request.promptTokens, 'promptTokens');
    positiveInteger(request.sharedPrefixTokens ?? 0, 'sharedPrefixTokens', true);
    if ((request.sharedPrefixTokens ?? 0) > request.promptTokens) {
      throw new RangeError('sharedPrefixTokens cannot exceed promptTokens');
    }
  }
  const shared = Math.min(...requests.map((request) => request.sharedPrefixTokens ?? 0));
  const reusablePrefixTokens = Math.floor(shared / blockSize) * blockSize;
  const withoutCache = requests.reduce((sum, request) => sum + request.promptTokens, 0);
  const savedTokens = (requests.length - 1) * reusablePrefixTokens;
  return {
    sharedPrefixTokens: shared,
    reusablePrefixTokens,
    withoutCache,
    withCache: withoutCache - savedTokens,
    savedTokens,
  };
}

function cloneRequests(requests) {
  if (!Array.isArray(requests) || requests.length === 0) throw new TypeError('requests must be non-empty');
  for (const request of requests) {
    if (!Number.isFinite(request.arrival) || request.arrival < 0) throw new RangeError('arrival must be non-negative');
    positiveInteger(request.outputTokens, 'outputTokens');
  }
  return requests.map((request) => ({ ...request, remaining: request.outputTokens, completion: null }));
}

export function simulateStaticBatching(requests, maxBatchSize) {
  positiveInteger(maxBatchSize, 'maxBatchSize');
  const pending = cloneRequests(requests).sort((a, b) => a.arrival - b.arrival || a.id.localeCompare(b.id));
  let time = 0;
  let allocatedSlots = 0;
  let usefulSlots = 0;
  while (pending.some((request) => request.completion === null)) {
    const available = pending.filter((request) => request.completion === null && request.arrival <= time && request.remaining > 0);
    if (available.length === 0) {
      time = Math.min(...pending.filter((request) => request.completion === null).map((request) => request.arrival));
      continue;
    }
    const batch = available.slice(0, maxBatchSize);
    const batchSteps = Math.max(...batch.map((request) => request.remaining));
    for (let step = 0; step < batchSteps; step += 1) {
      allocatedSlots += batch.length;
      for (const request of batch) {
        if (request.remaining > 0) {
          request.remaining -= 1;
          usefulSlots += 1;
          if (request.remaining === 0) request.completion = time + step + 1;
        }
      }
    }
    time += batchSteps;
  }
  return {
    completionTimes: Object.fromEntries(pending.map((request) => [request.id, request.completion])),
    makespan: Math.max(...pending.map((request) => request.completion)),
    allocatedSlots,
    usefulSlots,
    wastedSlots: allocatedSlots - usefulSlots,
  };
}

export function simulateContinuousBatching(requests, maxBatchSize) {
  positiveInteger(maxBatchSize, 'maxBatchSize');
  const pending = cloneRequests(requests).sort((a, b) => a.arrival - b.arrival || a.id.localeCompare(b.id));
  const active = [];
  let time = 0;
  let usefulSlots = 0;
  while (pending.some((request) => request.completion === null)) {
    for (const request of pending) {
      if (active.length >= maxBatchSize) break;
      if (request.completion === null && request.remaining > 0 && request.arrival <= time && !active.includes(request)) active.push(request);
    }
    if (active.length === 0) {
      time = Math.min(...pending.filter((request) => request.completion === null).map((request) => request.arrival));
      continue;
    }
    time += 1;
    for (let index = active.length - 1; index >= 0; index -= 1) {
      const request = active[index];
      request.remaining -= 1;
      usefulSlots += 1;
      if (request.remaining === 0) {
        request.completion = time;
        active.splice(index, 1);
      }
    }
  }
  return {
    completionTimes: Object.fromEntries(pending.map((request) => [request.id, request.completion])),
    makespan: Math.max(...pending.map((request) => request.completion)),
    allocatedSlots: usefulSlots,
    usefulSlots,
    wastedSlots: 0,
  };
}

export function expectedAcceptedDraftPrefix(draftLength, acceptanceProbability) {
  positiveInteger(draftLength, 'draftLength');
  if (!Number.isFinite(acceptanceProbability) || acceptanceProbability < 0 || acceptanceProbability > 1) throw new RangeError('acceptanceProbability must be in [0,1]');
  if (acceptanceProbability === 1) return draftLength;
  if (acceptanceProbability === 0) return 0;
  return (acceptanceProbability * (1 - acceptanceProbability ** draftLength)) / (1 - acceptanceProbability);
}

function positiveNumber(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be positive`);
}

// ---- Roofline accounting -------------------------------------------------
// Conventions, stated on the page: dense matmul work is ~2 FLOPs per
// parameter per token; attention work is approximated with the KV width
// (layers x kvHeads x headDim), a lower bound when query heads outnumber KV
// heads. A decode step reads all weights once plus every live sequence's KV.
// Times are lower bounds: max(compute time, memory time). Real kernels,
// launch overhead, sampling and communication only add to them.

export function ridgeIntensity(peakFlops, bandwidthBytesPerSecond) {
  positiveNumber(peakFlops, 'peakFlops');
  positiveNumber(bandwidthBytesPerSecond, 'bandwidthBytesPerSecond');
  return peakFlops / bandwidthBytesPerSecond; // FLOPs per byte where the roof bends
}

function validateService({ kvBytesPerToken: kvBpt, layers, kvHeads, headDim, peakFlops, bandwidthBytesPerSecond }) {
  positiveNumber(kvBpt, 'kvBytesPerToken');
  [layers, kvHeads, headDim].forEach((value, index) => positiveInteger(value, ['layers', 'kvHeads', 'headDim'][index]));
  positiveNumber(peakFlops, 'peakFlops');
  positiveNumber(bandwidthBytesPerSecond, 'bandwidthBytesPerSecond');
}

export function decodeStep({
  params, weightBytes, batch, totalContextTokens, kvBytesPerToken: kvBpt,
  layers, kvHeads, headDim, peakFlops, bandwidthBytesPerSecond,
}) {
  positiveNumber(params, 'params');
  positiveNumber(weightBytes, 'weightBytes');
  validateService({ kvBytesPerToken: kvBpt, layers, kvHeads, headDim, peakFlops, bandwidthBytesPerSecond });
  positiveInteger(batch, 'batch');
  positiveInteger(totalContextTokens, 'totalContextTokens', true);
  const weightBytesTotal = params * weightBytes;
  const kvReadBytes = totalContextTokens * kvBpt;
  const bytesMoved = weightBytesTotal + kvReadBytes;
  const denseFlops = 2 * params * batch;
  const attentionFlops = 4 * layers * kvHeads * headDim * totalContextTokens;
  const flops = denseFlops + attentionFlops;
  const computeSeconds = flops / peakFlops;
  const memorySeconds = bytesMoved / bandwidthBytesPerSecond;
  const seconds = Math.max(computeSeconds, memorySeconds);
  return {
    flops,
    denseFlops,
    attentionFlops,
    bytesMoved,
    weightBytesTotal,
    kvReadBytes,
    arithmeticIntensity: flops / bytesMoved,
    computeSeconds,
    memorySeconds,
    seconds,
    bound: computeSeconds >= memorySeconds ? 'compute' : 'memory',
    tokensPerSecond: batch / seconds,
    tpotMs: seconds * 1000,
  };
}

// promptTokens is this pass's chunk; prefixTokens is already-prefilled
// context the chunk attends to (chunked prefill). Attention pairs are
// chunk x prefix plus the causal triangle inside the chunk, and the pass
// rereads the prefix KV. Charging each chunk as a standalone prompt (the
// old behaviour) dropped most attention work at long prompts and made
// chunked prefill look cheaper than the same prompt prefilled whole.
export function prefillPass({
  params, weightBytes, promptTokens, prefixTokens = 0, kvBytesPerToken: kvBpt,
  layers, kvHeads, headDim, peakFlops, bandwidthBytesPerSecond,
}) {
  positiveNumber(params, 'params');
  positiveNumber(weightBytes, 'weightBytes');
  validateService({ kvBytesPerToken: kvBpt, layers, kvHeads, headDim, peakFlops, bandwidthBytesPerSecond });
  positiveInteger(promptTokens, 'promptTokens');
  positiveInteger(prefixTokens, 'prefixTokens', true);
  const weightBytesTotal = params * weightBytes;
  const kvWriteBytes = promptTokens * kvBpt;
  const prefixKvReadBytes = prefixTokens * kvBpt;
  const bytesMoved = weightBytesTotal + kvWriteBytes + prefixKvReadBytes;
  const denseFlops = 2 * params * promptTokens;
  // Causal attention: QK and AV, ~2 * L * kvWidth * N * (2 * prefix + N).
  const attentionFlops = 2 * layers * kvHeads * headDim * promptTokens * (2 * prefixTokens + promptTokens);
  const flops = denseFlops + attentionFlops;
  const computeSeconds = flops / peakFlops;
  const memorySeconds = bytesMoved / bandwidthBytesPerSecond;
  const seconds = Math.max(computeSeconds, memorySeconds);
  return {
    flops,
    denseFlops,
    attentionFlops,
    bytesMoved,
    weightBytesTotal,
    kvWriteBytes,
    prefixKvReadBytes,
    arithmeticIntensity: flops / bytesMoved,
    computeSeconds,
    memorySeconds,
    seconds,
    bound: computeSeconds >= memorySeconds ? 'compute' : 'memory',
    tokensPerSecond: promptTokens / seconds,
  };
}

// One fused forward pass holding decode tokens and a prefill chunk (how
// chunked prefill actually runs): weights are read once for both, not once
// per part. Summing a decode step and a chunk pass double-counts the
// weight read and takes the roofline max twice.
export function mixedDecodePrefillStep(args) {
  const { batch, totalContextTokens, chunkTokens, prefixTokens = 0 } = args;
  const decode = decodeStep({ ...args, batch, totalContextTokens });
  const chunk = prefillPass({ ...args, promptTokens: chunkTokens, prefixTokens });
  const flops = decode.flops + chunk.flops;
  const bytesMoved = decode.bytesMoved + chunk.bytesMoved - decode.weightBytesTotal;
  const computeSeconds = flops / args.peakFlops;
  const memorySeconds = bytesMoved / args.bandwidthBytesPerSecond;
  const seconds = Math.max(computeSeconds, memorySeconds);
  return {
    flops,
    bytesMoved,
    computeSeconds,
    memorySeconds,
    seconds,
    bound: computeSeconds >= memorySeconds ? 'compute' : 'memory',
    separatePassSeconds: decode.seconds + chunk.seconds,
  };
}

// Decode intensity as batch grows at fixed context: weights amortise away
// and each sequence's KV reread is left. Below the ridge, decode can never
// flip compute-bound however large the batch; above it (short context) it
// does flip, so "intensity saturates" alone does not settle the bound.
export function decodeIntensityLimit({ params, contextTokens, kvBytesPerToken: kvBpt, layers, kvHeads, headDim }) {
  positiveNumber(params, 'params');
  positiveInteger(contextTokens, 'contextTokens');
  positiveNumber(kvBpt, 'kvBytesPerToken');
  const flopsPerSequence = 2 * params + 4 * layers * kvHeads * headDim * contextTokens;
  return flopsPerSequence / (contextTokens * kvBpt);
}

// Batch where decode flips from memory- to compute-bound, ignoring KV reads
// and attention: intensity 2B/weightBytes meets the ridge. The exact sweep
// (with KV) crosses earlier at long context, which the page shows.
export function crossoverBatchApprox({ weightBytes, peakFlops, bandwidthBytesPerSecond }) {
  positiveNumber(weightBytes, 'weightBytes');
  return (ridgeIntensity(peakFlops, bandwidthBytesPerSecond) * weightBytes) / 2;
}

export function batchSweep(args, batches = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512]) {
  return batches.map((batch) => ({
    batch,
    ...decodeStep({ ...args, batch, totalContextTokens: batch * args.contextTokens }),
  }));
}

export function kvCapacity({ hbmBytes, params, weightBytes, reserveFraction = 0.1, contextTokens, kvBytesPerToken: kvBpt, blockSize = 1 }) {
  positiveNumber(hbmBytes, 'hbmBytes');
  positiveNumber(params, 'params');
  positiveNumber(weightBytes, 'weightBytes');
  if (!Number.isFinite(reserveFraction) || reserveFraction < 0 || reserveFraction >= 1) throw new RangeError('reserveFraction must be in [0,1)');
  positiveInteger(contextTokens, 'contextTokens');
  positiveNumber(kvBpt, 'kvBytesPerToken');
  positiveInteger(blockSize, 'blockSize');
  const weightBytesTotal = params * weightBytes;
  const reserveBytes = hbmBytes * reserveFraction;
  const kvBudgetBytes = hbmBytes - weightBytesTotal - reserveBytes;
  // Paged allocation rounds each sequence up to whole blocks.
  const allocatedTokensPerSequence = Math.ceil(contextTokens / blockSize) * blockSize;
  const bytesPerSequence = allocatedTokensPerSequence * kvBpt;
  const maxSequences = kvBudgetBytes > 0 ? Math.floor(kvBudgetBytes / bytesPerSequence) : 0;
  return {
    weightBytesTotal,
    reserveBytes,
    kvBudgetBytes,
    bytesPerSequence,
    allocatedTokensPerSequence,
    // "Fits" means at least one sequence at this context fits. A positive
    // KV budget smaller than one sequence is still zero usable sequences;
    // reporting fits=true with maxSequences=0 hid exactly that case.
    fits: maxSequences >= 1,
    maxSequences,
    maxContextTokensTotal: kvBudgetBytes > 0 ? Math.floor(kvBudgetBytes / kvBpt) : 0,
  };
}

// Expected tokens emitted per target-model verification pass: the accepted
// draft prefix plus the bonus token sampled at the first rejection (or after
// a fully accepted draft). Speedup needs draft+verify cost below this.
export function speculativeTokensPerPass(draftLength, acceptanceProbability) {
  return 1 + expectedAcceptedDraftPrefix(draftLength, acceptanceProbability);
}

// ---- Seeded queue simulation ---------------------------------------------
// Poisson arrivals, lognormal prompt/output lengths. Service times come from
// the roofline functions above, so policies differ only in scheduling.
// Prefill of a newly admitted request stalls decode (unchunked) or is split
// into chunkTokens pieces interleaved with decode steps (chunked): the same
// GPU does both, so an iteration costs decode step + chunk prefill.

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRequests({ seed = 7, count = 200, arrivalRate, promptMedian = 1500, outputMedian = 200 }) {
  positiveNumber(arrivalRate, 'arrivalRate');
  positiveInteger(count, 'count');
  positiveNumber(promptMedian, 'promptMedian');
  positiveNumber(outputMedian, 'outputMedian');
  const random = mulberry32(seed);
  const gaussian = () => {
    const u = Math.max(random(), 1e-12);
    const v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const requests = [];
  let arrival = 0;
  for (let index = 0; index < count; index += 1) {
    arrival += -Math.log(1 - random()) / arrivalRate;
    requests.push({
      id: `Q${index + 1}`,
      arrival,
      promptTokens: Math.max(32, Math.round(promptMedian * Math.exp(0.7 * gaussian()))),
      outputTokens: Math.max(4, Math.round(outputMedian * Math.exp(0.8 * gaussian()))),
    });
  }
  return requests;
}

function percentile(sorted, q) {
  // Undefined stays undefined: an empty sample has no percentile, and
  // returning 0 dressed it up as an instant result.
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
  return sorted[index];
}

export function simulateServingQueue(requests, { policy, maxBatch, chunkTokens = 512, service, ttftSloSeconds = 1, tpotSloMs = 50 }) {
  if (!['static', 'continuous', 'chunked'].includes(policy)) throw new RangeError(`unknown policy ${policy}`);
  positiveInteger(maxBatch, 'maxBatch');
  positiveInteger(chunkTokens, 'chunkTokens');
  if (!Array.isArray(requests) || requests.length === 0) throw new TypeError('requests must be non-empty');
  for (const request of requests) {
    if (!Number.isFinite(request.arrival) || request.arrival < 0) throw new RangeError('arrival must be non-negative');
    positiveInteger(request.promptTokens, 'promptTokens');
    positiveInteger(request.outputTokens, 'outputTokens');
  }
  const pending = requests
    .map((request) => ({ ...request, remaining: request.outputTokens, prefillLeft: request.promptTokens, firstTokenAt: null, completion: null, decodeSeconds: 0, maxGapSeconds: 0 }))
    .sort((a, b) => a.arrival - b.arrival);
  const decodeSecondsFor = (active) => decodeStep({
    ...service,
    batch: Math.max(1, active.length),
    totalContextTokens: active.reduce((sum, r) => sum + r.promptTokens + (r.outputTokens - r.remaining), 0),
  }).seconds;
  const prefillSecondsFor = (tokens, prefixTokens = 0) => prefillPass({ ...service, promptTokens: tokens, prefixTokens }).seconds;

  let time = 0;
  let guard = 0;
  const waiting = () => pending.filter((r) => r.completion === null && r.firstTokenAt === null && r.arrival <= time);
  const unfinished = () => pending.filter((r) => r.completion === null);

  if (policy === 'static') {
    while (unfinished().length > 0 && guard < 100000) {
      guard += 1;
      const available = waiting();
      if (available.length === 0) {
        time = Math.min(...unfinished().map((r) => r.arrival));
        continue;
      }
      const batch = available.slice(0, maxBatch);
      // Whole batch prefills before anyone sees a token; decode then pads
      // to the longest output.
      time += batch.reduce((sum, r) => sum + prefillSecondsFor(r.promptTokens), 0);
      for (const r of batch) {
        r.firstTokenAt = time;
        if (r.outputTokens <= 1) r.completion = time;
      }
      const maxRemaining = Math.max(...batch.map((r) => r.outputTokens - 1));
      for (let step = 0; step < maxRemaining; step += 1) {
        const stepSeconds = decodeSecondsFor(batch);
        time += stepSeconds;
        for (const r of batch) {
          if (r.completion === null) {
            r.decodeSeconds += stepSeconds;
            r.maxGapSeconds = Math.max(r.maxGapSeconds, stepSeconds);
            r.remaining -= 1;
            if (r.remaining <= 1) r.completion = time;
          }
        }
      }
    }
  } else {
    const active = [];
    let prefilling = null;
    while (unfinished().length > 0 && guard < 200000) {
      guard += 1;
      // Admit into free slots.
      if (policy === 'continuous') {
        const admitted = [];
        for (const r of waiting()) {
          if (active.length + admitted.length >= maxBatch) break;
          admitted.push(r);
        }
        if (admitted.length > 0) {
          // Unchunked prefill stalls every running decode; charge the stall
          // to their token gaps so TPOT comparisons stay honest.
          const stall = admitted.reduce((sum, r) => sum + prefillSecondsFor(r.promptTokens), 0);
          time += stall;
          for (const r of active) {
            r.decodeSeconds += stall;
            r.maxGapSeconds = Math.max(r.maxGapSeconds, stall);
          }
          for (const r of admitted) {
            r.firstTokenAt = time;
            if (r.outputTokens <= 1) r.completion = time;
            else active.push(r);
          }
          continue;
        }
      } else if (!prefilling && active.length < maxBatch) {
        const next = waiting()[0];
        if (next) prefilling = next;
      }
      if (active.length === 0 && !prefilling) {
        const nextArrival = Math.min(...unfinished().map((r) => r.arrival));
        if (nextArrival > time) time = nextArrival;
        continue;
      }
      let iterationSeconds = 0;
      let chunkDone = null;
      const chunk = prefilling ? Math.min(chunkTokens, prefilling.prefillLeft) : 0;
      const chunkPrefix = prefilling ? prefilling.promptTokens - prefilling.prefillLeft : 0;
      if (active.length > 0 && prefilling) {
        // Fused mixed batch: one forward pass, weights read once.
        iterationSeconds = mixedDecodePrefillStep({
          ...service,
          batch: active.length,
          totalContextTokens: active.reduce((sum, r) => sum + r.promptTokens + (r.outputTokens - r.remaining), 0),
          chunkTokens: chunk,
          prefixTokens: chunkPrefix,
        }).seconds;
      } else if (active.length > 0) {
        iterationSeconds = decodeSecondsFor(active);
      } else if (prefilling) {
        iterationSeconds = prefillSecondsFor(chunk, chunkPrefix);
      }
      if (prefilling) {
        prefilling.prefillLeft -= chunk;
        if (prefilling.prefillLeft <= 0) chunkDone = prefilling;
      }
      time += iterationSeconds;
      for (let index = active.length - 1; index >= 0; index -= 1) {
        const r = active[index];
        r.decodeSeconds += iterationSeconds;
        r.maxGapSeconds = Math.max(r.maxGapSeconds, iterationSeconds);
        r.remaining -= 1;
        if (r.remaining <= 1) {
          r.completion = time;
          active.splice(index, 1);
        }
      }
      if (chunkDone) {
        chunkDone.firstTokenAt = time;
        if (chunkDone.outputTokens <= 1) chunkDone.completion = time;
        else active.push(chunkDone);
        prefilling = null;
      }
    }
  }

  if (unfinished().length > 0) {
    // The iteration guard is a safety net, not a result: never summarise a
    // half-finished queue as if those requests had completed.
    throw new Error(`queue simulation did not finish within ${guard} iterations (${unfinished().length} requests unfinished)`);
  }
  const ttfts = pending.map((r) => r.firstTokenAt - r.arrival).sort((a, b) => a - b);
  const latencies = pending.map((r) => r.completion - r.arrival).sort((a, b) => a - b);
  const tpots = pending
    .filter((r) => r.outputTokens > 1)
    .map((r) => (r.decodeSeconds / (r.outputTokens - 1)) * 1000)
    .sort((a, b) => a - b);
  const makespan = Math.max(...pending.map((r) => r.completion));
  const withinSlo = pending.filter((r) => (
    r.firstTokenAt - r.arrival <= ttftSloSeconds
    && (r.outputTokens <= 1 || (r.decodeSeconds / (r.outputTokens - 1)) * 1000 <= tpotSloMs)
  )).length;
  return {
    policy,
    makespan,
    requestsPerSecond: pending.length / makespan,
    outputTokensPerSecond: pending.reduce((sum, r) => sum + r.outputTokens, 0) / makespan,
    meanTtft: ttfts.reduce((sum, v) => sum + v, 0) / ttfts.length,
    p95Ttft: percentile(ttfts, 0.95),
    // TPOT is undefined when no request emits a second token; null, not 0.
    meanTpotMs: tpots.length ? tpots.reduce((sum, v) => sum + v, 0) / tpots.length : null,
    p95TpotMs: percentile(tpots, 0.95),
    p95Latency: percentile(latencies, 0.95),
    p95MaxGapMs: percentile(pending.filter((r) => r.outputTokens > 1).map((r) => r.maxGapSeconds * 1000).sort((a, b) => a - b), 0.95),
    sloFraction: withinSlo / pending.length,
    goodputPerSecond: withinSlo / makespan,
  };
}

export function buildServingLab({ model, blockSize, maxSequenceTokens, maxBatchSize, speculativeDraftLength, speculativeAcceptance, requests }) {
  const bytesPerToken = kvBytesPerToken(model);
  const paged = requests.map((request) => ({ ...request, ...pagedAllocation(request.promptTokens + request.outputTokens, blockSize) }));
  const contiguous = requests.map((request) => ({ ...request, ...contiguousReservation(request.promptTokens + request.outputTokens, maxSequenceTokens) }));
  const pagedWasteTokens = paged.reduce((sum, request) => sum + request.wastedTokens, 0);
  const contiguousWasteTokens = contiguous.reduce((sum, request) => sum + request.wastedTokens, 0);
  const staticBatch = simulateStaticBatching(requests, maxBatchSize);
  const continuousBatch = simulateContinuousBatching(requests, maxBatchSize);
  const prefix = prefixCacheTokenSavings(requests, blockSize);
  return {
    bytesPerToken,
    kibPerToken: bytesPerToken / 1024,
    pagedWasteTokens,
    contiguousWasteTokens,
    pagedWasteBytes: pagedWasteTokens * bytesPerToken,
    contiguousWasteBytes: contiguousWasteTokens * bytesPerToken,
    prefix,
    staticBatch,
    continuousBatch,
    expectedAcceptedDraftTokens: expectedAcceptedDraftPrefix(speculativeDraftLength, speculativeAcceptance),
    speculativeTokensPerPass: speculativeTokensPerPass(speculativeDraftLength, speculativeAcceptance),
  };
}
