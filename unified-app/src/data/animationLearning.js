import { getGlossaryTermsForCategory, GLOSSARY_IDS_BY_CATEGORY, FULL_GLOSSARY_CATEGORY_IDS } from './glossaryRepository.js';
import { curriculumTracks } from './animations.js';
import { getCurriculumDepth } from './curriculumDepth.js';
import { getConceptMap } from './conceptMaps.js';
import { getMindmapCuration } from './mindmapCuration.js';
import { EXCEPTIONAL_LEARNING_CARD_OVERRIDES } from './exceptionalLearningCardOverrides.js';

export const CARD_TYPES = [
  { id: 'def', label: 'def.', title: 'Definition' },
  { id: 'int', label: 'int.', title: 'Intuition' },
  { id: 'eqn', label: 'eqn.', title: 'Equation' },
  { id: 'ex', label: 'ex.', title: 'Example' },
  { id: 'why', label: 'why.', title: 'Why it matters' },
  { id: 'do', label: 'do.', title: 'Try it' },
];

export const MATH_CONTROLS = [
  { id: 'prereq', sigil: '∂', label: 'Prereq' },
  { id: 'reset', sigil: '↺', label: 'Reset' },
  { id: 'play', sigil: '▷', label: 'Focus' },
  { id: 'sum', sigil: 'Σ', label: 'Glossary' },
  { id: 'next', sigil: '∇', label: 'Next' },
];

const CATEGORY_GLOSSARY_LIMITS = Object.fromEntries(
  FULL_GLOSSARY_CATEGORY_IDS.map((categoryId) => [
    categoryId,
    GLOSSARY_IDS_BY_CATEGORY[categoryId].length,
  ]),
);

function glossaryLimitForCategory(categoryId) {
  return CATEGORY_GLOSSARY_LIMITS[categoryId] || 12;
}

const CATEGORY_EQUATIONS = {
  nlp: 'x_{text} \\rightarrow v \\in \\mathbb{R}^d',
  transformers: '\\operatorname{Attention}(Q,K,V)=\\operatorname{softmax}(QK^T/\\sqrt{d_k})V',
  'frontier-llms': 'token_t \\rightarrow active\\ compute,\\ KV\\ memory,\\ context,\\ generation,\\ modality',
  'neural-networks': 'h_{\\ell}=\\sigma(W_{\\ell}h_{\\ell-1}+b_{\\ell})',
  'advanced-models': 'p_\\theta(y\\mid x,c)=\\int p_\\theta(y,z\\mid x,c)\\,dz',
  'math-fundamentals': 'f(x;\\theta) \\rightarrow \\arg\\min_\\theta \\mathcal{L}(\\theta)',
  'core-ml': '\\hat{f}=\\arg\\min_f \\mathcal{L}_{train}(f)\\quad then\\quad score(\\hat{f},D_{test})',
  'probability-stats': '\\mathbb{E}[X]=\\sum_x x\\,p(x)',
  'reinforcement-learning': "Q(s,a) \\leftarrow r+\\gamma\\max_{a'}Q(s',a')",
  algorithms: 'score(v)=\\sum_{u\\rightarrow v} w_{uv}\\,score(u)',
  'diffusion-models': 'dx_t=v_\\theta(x_t,t)\\,dt',
};

const EQUATION_OVERRIDES = {
  relu: 'f(x)=\\max(0,x)',
  'leaky-relu': 'f(x)=\\max(\\alpha x,x)',
  lstm: 'c_t=f_t\\odot c_{t-1}+i_t\\odot\\tilde{c}_t,\\quad h_t=o_t\\odot\\tanh(c_t)',
  conv2d: 'Y_{i,j}=\\sum_m\\sum_n X_{i+m,j+n}K_{m,n}',
  'conv-relu': 'A=\\max(0, X*K+b)',
  'max-pooling': 'Y_{i,j}=\\max_{0\\le m,n<k} X_{si+m,sj+n}',
  softmax: 'p_i=\\frac{e^{z_i}}{\\sum_j e^{z_j}}',
  'matrix-multiplication': 'C_{ij}=\\sum_k A_{ik}B_{kj},\\quad \\text{MACs}=mnk,\\quad \\text{intensity}=\\frac{2mnk}{\\text{bytes}}',
  'eagle-3-1-speculative-decoding': '\\alpha=\\sum_x\\min(p_x,q_x),\\ E[tokens]=1+\\alpha+\\cdots+\\alpha^\\gamma',
  'matrix-decompositions': 'PA=LU,\\ A=QR,\\ A=LL^T,\\ A=U\\Sigma V^T,\\ \\kappa(A^TA)=\\kappa(A)^2',
  'fundamental-subspaces': '\\dim Row=\\dim Col=r,\\ \\dim Null=n-r,\\ \\dim Null(A^T)=m-r,\\ Ax=b \\text{ solvable } \\iff y^Tb=0\\ \\forall y\\in Null(A^T)',
  eigenvalue: 'Av=\\lambda v',
  svd: 'A=U\\Sigma V^T,\\quad \\sigma_1\\ge\\sigma_2\\ge\\cdots\\ge0',
  'qr-decomposition': 'A=QR,\\quad Q^TQ=I,\\quad R\\;\\text{upper triangular}',
  'taylor-series': 'f(a+h)\\approx f(a)+f\\prime(a)h+\\frac{f\\prime\\prime(a)}{2}h^2,\\quad |R_n|\\le \\frac{M|h|^{n+1}}{(n+1)!}',
  'graph-theory-basics': '(A^k)_{ij}=\\#\\text{walks }i\\to j,\\quad L=D-A,\\quad \\lambda_2>0\\iff\\text{connected}',
  'floating-point': '\\text{spacing in }[2^e,2^{e+1})=2^{e-m},\\quad \\epsilon=2^{-m},\\quad \\text{LSE}=\\max z+\\log\\sum e^{z-\\max z}',
  'matrix-calculus': 'J_{ij}=\\frac{\\partial y_i}{\\partial x_j},\\quad \\text{JVP}=Jv,\\quad \\text{VJP}=J^Tu,\\quad dW=X^T\\Delta',
  'combinatorics': 'P(n,k)=\\frac{n!}{(n-k)!},\\quad C(n,k)=\\frac{P(n,k)}{k!},\\quad \\log_2 C(n,k)\\approx nH(k/n)',
  'fisher-information': 'I(\\theta)=\\mathrm{Var}(\\partial_\\theta\\log f)=E[-\\partial_\\theta^2\\log f],\\quad \\mathrm{Var}(\\hat\\theta)\\ge\\frac{1}{nI(\\theta)}',
  'generating-functions': 'G(z)=E[z^X],\\quad G_{X+Y}=G_XG_Y,\\quad G\'(1)=E[X],\\quad \\phi(t)=E[e^{itX}]',
  'order-statistics': 'X_{(k)}\\sim\\mathrm{Beta}(k,n+1-k),\\quad E[X_{(k)}]=\\frac{k}{n+1},\\quad \\mathrm{Var}(\\hat q_p)\\approx\\frac{p(1-p)}{n f(q_p)^2}',
  'manifolds': 'd_{geo}=R\\theta\\ge 2R\\sin(\\theta/2)=d_{chord},\\quad K=k_1k_2,\\quad ds^2=(r^2+b^2)d\\theta^2+dh^2',
  'fdr-benjamini-hochberg': 'k^*=\\max\\{k:p_{(k)}\\le kq/m\\},\\quad \\mathrm{FDR}=E[\\mathrm{FDP}]\\le\\pi_0 q,\\quad q_{(i)}=\\min_{k\\ge i} m p_{(k)}/k',
  'lagrange-kkt': '\\nabla f+\\lambda\\nabla g=0,\\ \\lambda\\ge0,\\ \\lambda g=0,\\ df^*/dc=-\\lambda',
  'complex-fourier': 'X[k]=\\sum_n x[n]e^{-2\\pi i k n/N},\\quad \\sum_n|x[n]|^2=\\frac{1}{N}\\sum_k|X[k]|^2',
  'linear-regression': '\\hat{y}=X\\beta+\\epsilon',
  'train-validation-test-split': 'D=D_{train}\\cup D_{val}\\cup D_{test}',
  'cross-validation': '\\operatorname{CV}_k=\\frac{1}{k}\\sum_{i=1}^{k} score_i',
  'hyperparameter-search': 'P(\\text{hit})=1-(1-q)^n,\\quad \\text{grid}=\\text{levels}^{\\text{dims}},\\quad x_{\\text{next}}=\\arg\\max \\text{EI}(x)',
  'data-leakage-deep-dive': 'D_{eval}\\cap Information(D_{train})=\\varnothing',
  'feature-scaling-preprocessing': 'z=\\frac{x-\\mu_{train}}{\\sigma_{train}}',
  overfitting: '\\mathcal{L}_{train}\\downarrow\\quad while\\quad \\mathcal{L}_{val}\\uparrow',
  'logistic-regression': 'p(y=1\\mid x)=\\sigma(w^Tx+b)',
  'classification-metrics': 'F_1=2\\cdot\\frac{precision\\cdot recall}{precision+recall}',
  'roc-pr-curves': 'ROC=(FPR,TPR)\\quad PR=(Recall,Precision)',
  calibration: 'P(y=1\\mid \\hat{p}=p)\\approx p',
  'bias-variance-tradeoff': '\\mathbb{E}[(y-\\hat{f}(x))^2]=Bias^2+Variance+Noise',
  regularization: '\\mathcal{L}_{total}=\\mathcal{L}_{data}+\\lambda\\lVert w\\rVert_2^2',
  'knn-naive-bayes-svm': '\\hat{y}=\\operatorname{vote}_k(x)\\quad or\\quad \\arg\\max_y p(y)\\prod_j p(x_j\\mid y)',
  'tree-ensembles': '\\hat{y}=\\operatorname{aggregate}(T_1(x),\\ldots,T_M(x))',
  'computation-graph-backprop': '\\frac{\\partial L}{\\partial w}=\\frac{\\partial L}{\\partial a}\\frac{\\partial a}{\\partial z}\\frac{\\partial z}{\\partial w}',
  'transformer-token-generation': 'x_{t+1}\\sim \\operatorname{Filter}(\\operatorname{softmax}(z_t/\\tau))',
  'kv-cache': 'K_{cache},V_{cache}\\leftarrow [K_{old},K_t],[V_{old},V_t]',
  'grouped-query-attention': 'H_{kv}<H_q,\\quad group=\\lfloor h_q/(H_q/H_{kv})\\rfloor',
  'flash-attention': 'O_i\\leftarrow \\operatorname{OnlineSoftmaxTile}(Q_i,K_j,V_j)',
  'rag-retrieval-evaluation': '\\mathrm{nDCG@k}=\\frac{\\sum_i (2^{g_i}-1)/\\log_2(i+1)}{\\mathrm{ideal\\ DCG@k}}',
  'attention-masks': '\\operatorname{softmax}(QK^T/\\sqrt{d_k}+M)V',
  'positional-encoding': 'PE_{pos,2i}=\\sin(pos/10000^{2i/d}),\\quad PE_{pos,2i+1}=\\cos(pos/10000^{2i/d})',
  rope: 'q_m^T k_n=(R_m q)^T(R_n k)=q^T R_{n-m} k',
  'residual-stream': 'x_{\\ell+1}=x_{\\ell}+\\operatorname{Attn}(x_{\\ell})+\\operatorname{MLP}(x_{\\ell})',
  'transformer-architecture-families': 'Q_{dec}K_{enc}^T\\in\\mathbb{R}^{m\\times n},\\quad \\text{layer}=12d^2\\;(16d^2\\text{ with cross-attn})',
  'llm-training-objectives': '\\mathcal{L}=-\\log p_\\theta(target\\mid context)',
  'scaling-laws': 'L(N,D)=E+\\frac{A}{N^{\\alpha}}+\\frac{B}{D^{\\beta}},\\quad C\\approx 6ND,\\quad \\alpha\\frac{A}{N^{\\alpha}}=\\beta\\frac{B}{D^{\\beta}}',
  'distributed-training': '\\text{state}\\approx16\\,\\text{B/param},\\quad \\text{all-reduce}=\\frac{2(N-1)}{N}\\times\\text{message},\\quad \\text{bubble}=\\frac{p-1}{m+p-1}',
  'federated-learning': 'w\leftarrow\sum_i\frac{n_i}{N}w_i^{(E)},\quad \text{drift}=\frac{1}{m}\sum_i\|w_i-w\|',
  'sampling-strategies': 'x_{t+1}\\sim \\operatorname{Sample}(\\operatorname{TopP}(\\operatorname{TopK}(\\operatorname{softmax}(z/\\tau))))',
  'fine-tuning': 'W^{\\prime}=W+BA\\quad or\\quad \\max_\\theta\\log p_\\theta(y_{chosen})-\\log p_\\theta(y_{rejected})',
  'frontier-llm-architecture-overview': '\\text{total}=\\text{embed}+\\text{attn}+\\text{all experts},\\quad \\text{active}=\\text{total}-\\text{inactive experts},\\quad \\text{KV/token}=L\\cdot2H_{kv}d_h',
  moe: '\\text{active}=\\text{base}+k\\cdot\\text{expert},\\quad \\text{total}=\\text{base}+E\\cdot\\text{expert},\\quad L_{aux}=E\\sum_e f_e P_e',
  'frontier-moe-systems': '\\operatorname{MoE}(x)=\\operatorname{SharedExpert}(x) + \\sum_{e\\in E_{selected}} g_e(x) \\cdot \\operatorname{Expert}_e(x)',
  'multi-head-latent-attention': 'c_t = W_{down} x_t \\quad K_t, V_t \\approx W_{up} c_t',
  'native-sparse-attention': 'o = g_{cmp} o_{cmp} + g_{slc} o_{slc} + g_{win} o_{win},\\ g \\in [0,1] \\text{ each}',
  'grpo-reasoning': 'A_i^{LOO}=r_i-\\operatorname{mean}_{j\\ne i} r_j\\quad A_i^{GRPO}=\\frac{r_i-\\bar r}{\\operatorname{std}(r)}\\quad P(\\text{zero signal})=p^G+(1-p)^G',
  'dapo-reasoning-rl': 'L=\\operatorname{mean}_{tokens}\\min(r_t A,\\operatorname{clip}(r_t,1-\\epsilon_{low},1+\\epsilon_{high})A)',
  'coconut-latent-reasoning': 'x_{t+1}=h_t,\\quad \\text{mass(correct leaf)}=q^{d}\\ \\text{without late evidence}',
  'reasoning-rlvr-grpo': 'A_i = \\frac{r_i - \\mu}{\\sigma + \\epsilon} \\quad \\Delta \\theta \\propto \\mathbb{E}[\\nabla \\log \\pi_\\theta(y_i|x) A_i]',
  'test-time-compute-thinking-budgets': 'acc(N) \\approx 1 - (1 - p_{correct})^N \\quad cost(N) = N \\cdot L_{avg}',
  'long-context-frontier-models': '\\text{effective}(\\theta)=\\max\\{L: P(\\text{found}\\mid L,\\text{depth},\\text{distractors})\\ge\\theta\\}\\quad \\text{prefill}\\propto L^2,\\ \\text{KV}\\propto L',
  'omni-multimodal-architectures': 'N = N_{text} + \\lceil HW/P^2\\rceil \\cdot \\text{frames} + \\text{rate}_{audio}\\cdot T,\\quad \\text{pairs}\\approx N^2/2,\\quad \\text{KV}\\propto N',
  'diffusion-language-models': 'q(x_t|x_0)=\\operatorname{mask}(x_0,t) \\quad \\mathcal{L}=-\\mathbb{E}\\left[\\frac{1}{t}\\sum_{i:\\,x_t^i=[M]}\\log p_\\theta(x_0^i|x_t)\\right]',
  'efficient-llm-serving': 't_{\\text{step}} \\ge \\max\\left(\\frac{\\text{FLOPs}}{\\text{peak}}, \\frac{\\text{weight+KV bytes}}{\\text{bandwidth}}\\right) \\quad \\text{goodput}=\\frac{\\text{requests within SLO}}{\\text{s}}',
  'frontier-evaluation-safety': '\\text{pass@}k=1-(1-p)^k,\\quad \\text{pass}^k=p^k,\\quad 0/n \\Rightarrow p \\lesssim 3/n\\ (95\\%)',
  'tool-using-reasoning-models': 'P(\\text{chain ok})=p^n,\\quad P(\\text{step ok})=\\frac{p(1-f)}{1-r}\\left(1-r^{A}\\right)',
  'jev-decision-models': 'p_i=\\operatorname{softmax}_i(q\\cdot k_i),\\quad \\mathcal{L}=-\\log p_{correct},\\quad \\text{act iff } \\max_i p_i\\ge\\tau',
  'agentic-coding-systems': '\\text{solved}=\\text{correct fix}\\land\\neg\\text{regression (hidden tests)},\\quad \\text{pass@}k=1-(1-p)^k',
  'rag-chunking-context': 'chunks=\\operatorname{Split}(D,size,overlap)\\quad pack=\\arg\\max_{token\\ budget}\\sum relevance',
  'rag-vector-indexing': '\\operatorname{ANN}(q,I)\\approx \\arg\\min_{x_i\\in D}\\lVert q-x_i\\rVert,\\quad \\text{recall@}k=\\frac{|\\operatorname{ANN}_k\\cap\\operatorname{exact}_k|}{k}',
  'rag-reranking-grounding': '\\text{Recall@}k \\le \\text{Recall@}D_{\\text{pool}},\\quad \\text{RRF}=\\sum \\frac{1}{60+\\text{rank}},\\quad \\text{MMR}=\\lambda\\,\\text{rel}-(1-\\lambda)\\max\\text{sim}',
  'multimodal-llm': 'N=(R/P)^2\\ \\text{per tile},\\quad \\text{signal}\\le(\\text{size}/P)^2,\\quad \\text{details carried}\\le Q,\\quad \\text{answer}\\sim\\sigma(\\text{evidence}-\\text{prior})',
  rag: 'p(y\\mid q,\\operatorname{top\\text{-}}k(q))\\quad \\text{accuracy}\\le\\text{recall@}k,\\quad \\text{filter before search}',
  'rag-failure-modes': '\\text{answer} \\le \\text{context} \\le \\text{pool} \\le \\text{chunk} \\le \\text{corpus ceilings}',
  gans: '\\min_G\\max_D\\;\\mathbb{E}[\\log D(x)]+\\mathbb{E}[\\log(1-D(G(z)))],\\quad D^*=\\frac{p_{data}}{p_{data}+p_g},\\quad V^*=-\\log 4+2\\,\\mathrm{JS}',
  'energy-based-models': 'p_\\theta(x)=\\frac{e^{-E_\\theta(x)}}{Z(\\theta)},\\quad \\nabla_x\\log p=-\\nabla_x E,\\quad x\\prime=x-\\tfrac{\\epsilon}{2T}\\nabla E+\\sqrt{\\epsilon}\\,z,\\quad \\nabla_\\theta\\log p=\\mathbb{E}_{data}[-\\nabla_\\theta E]-\\mathbb{E}_{model}[-\\nabla_\\theta E]',
  'normalizing-flows': '\\log p(x)=\\log p_z(f^{-1}(x))+\\log|\\det J_{f^{-1}}(x)|,\\quad x_a=z_a e^{s(z_b)}+t(z_b),\\quad \\log|\\det|=\\sum s',
  'diffusion-basics': 'x_t=\\sqrt{\\bar{\\alpha}_t}\\,x_0+\\sqrt{1-\\bar{\\alpha}_t}\\,\\epsilon,\\quad \\hat{x}_0=(x_t-\\sqrt{1-\\bar{\\alpha}_t}\\,\\hat{\\epsilon}_\\theta)/\\sqrt{\\bar{\\alpha}_t}',
  'diffusion-sampling': 'x_s=\\sqrt{\\bar{\\alpha}_s}\\,\\hat{x}_0+\\sqrt{1-\\bar{\\alpha}_s-\\sigma_t^2}\\,\\hat{\\epsilon}+\\sigma_t z,\\quad \\sigma_t=\\eta\\sqrt{\\tfrac{1-\\bar{\\alpha}_s}{1-\\bar{\\alpha}_t}}\\sqrt{1-\\tfrac{\\bar{\\alpha}_t}{\\bar{\\alpha}_s}}',
  'consistency-models': 'f(x,\\sigma)=c_{skip}(\\sigma)x+c_{out}(\\sigma)F(c_{in}(\\sigma)x,\\log\\sigma),\\quad f(x,\\epsilon)=x,\\quad \\mathcal{L}=\\|f_\\theta(x_{n+1},\\sigma_{n+1})-f_{target}(\\hat{x}_n,\\sigma_n)\\|^2',
  'classifier-free-guidance': '\\hat{\\epsilon}=\\epsilon_{uncond}+s(\\epsilon_{cond}-\\epsilon_{uncond})',
  'unet-vs-dit': 'N=(H/P)(W/P),\\quad Attention\\;cost\\propto N^2',
  'gradient-descent': '\\theta_{t+1}=\\theta_t-\\eta\\nabla\\mathcal{L}(\\theta_t)',
  optimization: '\\nabla f(x^*)+\\lambda\\nabla g(x^*)=0,\\quad \\lambda\\ge 0,\\quad \\lambda g(x^*)=0',
  'second-order-optimization': 'x\\prime=x-P^{-1}g,\\quad (H+\\lambda I)d=g,\\quad H_{GN}=J^TJ/n,\\quad F=J^TJ/(n\\sigma^2),\\quad \\kappa(P^{-1}H)\\to 1',
  optimizers: '\\theta_{t+1}=\\theta_t-\\eta\\,\\operatorname{Update}(g_t,m_t,v_t)',
  initialization: '\\sigma_{xavier}=\\sqrt{\\frac{2}{fan_{in}+fan_{out}}}\\quad \\sigma_{he}=\\sqrt{\\frac{2}{fan_{in}}}',
  'training-loop-dynamics': '\\theta_{t+1}=\\theta_t-\\eta\\hat{g}_{B_t},\\quad monitor:\\mathcal{L}_{train},\\mathcal{L}_{val}',
  'dropout-batchnorm': '\\hat{x}=\\frac{x-\\mu_B}{\\sqrt{\\sigma_B^2+\\epsilon}},\\quad y=\\gamma\\hat{x}+\\beta',
  'gradient-problems': '\\frac{\\partial L}{\\partial h_0}=\\frac{\\partial L}{\\partial h_L}\\prod_{\\ell=1}^{L}\\frac{\\partial h_\\ell}{\\partial h_{\\ell-1}}',
  'layer-normalization': '\\operatorname{LN}(x)=\\gamma\\frac{x-\\mu_x}{\\sqrt{\\sigma_x^2+\\epsilon}}+\\beta',
  entropy: 'H(P)=-\\sum_x p(x)\\log_2 p(x),\\quad H\\le L<H+1,\\quad \\text{PPL}=2^{H(P,Q)}',
  'cross-entropy': 'H(p,q)=-\\sum_x p(x)\\log q(x)',
  'cosine-similarity': '\\cos(\\theta)=\\frac{u\\cdot v}{\\lVert u\\rVert\\lVert v\\rVert}',
  pca: 'X_c^TX_c v_i=\\lambda_i v_i',
  'anomaly-detection': '\\text{precision}=\\frac{p\\cdot\\text{TPR}}{p\\cdot\\text{TPR}+(1-p)\\cdot\\text{FPR}},\\quad s_{\\text{IF}}(x)=2^{-E[h(x)]/c(\\psi)}',
  dbscan: '\\text{core}(p)\\iff |N_{\\varepsilon}(p)|\\ge\\text{minPts},\\quad \\text{noise}=-1',
  'spectral-clustering': 'W_{ij}=e^{-\\|x_i-x_j\\|^2/2\\sigma^2},\\quad L_{sym}=I-D^{-1/2}WD^{-1/2},\\quad \\text{embed}=\\text{rows of }k\\text{ smallest eigenvectors}',
  'contrastive-learning': '\\mathcal{L}=-\\log\\frac{e^{\\operatorname{sim}(z,z^+)/\\tau}}{\\sum_j e^{\\operatorname{sim}(z,z_j)/\\tau}},\\quad I\\ge\\log K-\\mathcal{L}',
  'state-space-models': 'h_t=\\bar A h_{t-1}+\\bar B x_t,\\quad \\bar A=e^{\\Delta A},\\quad \\bar B=A^{-1}(\\bar A-I)B,\\quad K_j=C\\bar A^j\\bar B',
  'graph-neural-networks': 'H^{(l+1)}=\\sigma(\\tilde D^{-1/2}\\tilde A\\tilde D^{-1/2}H^{(l)}W^{(l)}),\\quad E(H)=\\frac{1}{|E|}\\sum_{(i,j)\\in E}\\|h_i-h_j\\|^2',
  'em-gaussian-mixtures': 'r_{ik}=\\frac{\\pi_k\\mathcal{N}(x_i\\mid\\mu_k,\\Sigma_k)}{\\sum_j\\pi_j\\mathcal{N}(x_i\\mid\\mu_j,\\Sigma_j)},\\quad \\mu_k=\\frac{\\sum_i r_{ik}x_i}{\\sum_i r_{ik}}',
  'gaussian-processes': '\\mu_*=K_*^T(K+\\sigma_n^2I)^{-1}y,\\quad \\sigma_*^2=k_{**}-K_*^T(K+\\sigma_n^2I)^{-1}K_*,\\quad EI=(f_{best}-\\mu)\\Phi(z)+\\sigma\\phi(z)',
  'mcmc': '\\alpha=\\min(1,e^{\\log p(x^\\prime)-\\log p(x)}),\\quad ESS=\\frac{n}{1+2\\sum_k\\rho_k}',
  'kalman-filter': 'K=P^-H^T(HP^-H^T+R)^{-1},\\quad \\hat{x}=\\hat{x}^-+K(y-H\\hat{x}^-),\\quad P^-=FPF^T+Q',
  'hidden-markov-models': '\\alpha_t(j)\\propto B_j(y_t)\\sum_i\\alpha_{t-1}(i)A_{ij},\\quad \\gamma_t\\propto\\alpha_t\\beta_t,\\quad \\delta_t(j)=\\log B_j(y_t)+\\max_i[\\delta_{t-1}(i)+\\log A_{ij}]',
  'particle-filters': 'w_i\\propto w_i^- p(y_t\\mid x_i),\\quad \\mathrm{ESS}=1/\\sum_i w_i^2,\\quad \\text{resample if }\\mathrm{ESS}<N/2',
  'conditional-random-fields': 'P(y\\mid x)=\\frac{\\exp(\\sum_t e_t(y_t)+\\sum_t T_{y_{t-1}y_t})}{Z(x)},\\quad \\nabla\\log P(y^*\\mid x)=\\text{empirical counts}-\\mathbb{E}_{P(y\\mid x)}[\\text{counts}]',
  'tsne-umap': 'H(p(\\cdot\\mid i))=\\log(\\text{perplexity}),\\quad q_{ij}\\propto(1+\\lVert y_i-y_j\\rVert^2)^{-1},\\quad \\min KL(P\\Vert Q)',
  'active-learning': '\\text{margin: }\\arg\\min_x |p(y{=}1\\mid x)-\\tfrac12|,\\quad \\text{BALD: } H(\\mathbb{E}_\\theta p)-\\mathbb{E}_\\theta H(p)',
  'in-context-learning': '\\hat{y}_q+\\eta\\sum_i (x_q\\cdot x_i)(y_i-w\\cdot x_i)=x_q\\cdot w^{\\prime},\\quad P(k\\mid\\text{demos})\\propto\\prod_i P(x_i\\mid k)P(y_i\\mid x_i,k)',
  'meta-learning': '\\theta_T=\\theta-\\alpha\\nabla_S\\mathcal{L}(\\theta),\\quad \\nabla_\\theta\\mathcal{L}_Q=(I-\\alpha H_S)\\nabla\\mathcal{L}_Q(\\theta_T),\\quad c_k=\\mathrm{mean}_{i\\in S_k} f(x_i)',
  'k-means': '\\min_C\\sum_i \\lVert x_i-c_{a_i}\\rVert^2',
  'conditional-probability': 'P(A\\mid B)=\\frac{P(A\\cap B)}{P(B)}',
  'bayes-rule-ml': '\\log\\frac{P(y\\mid x)}{1-P(y\\mid x)}=\\log\\frac{P(y)}{1-P(y)}+\\log\\frac{P(x\\mid y)}{P(x\\mid \\neg y)}',
  'concentration-inequalities': 'P(\\bar{X}-p\\ge\\epsilon)\\le e^{-nD(p+\\epsilon\\|p)},\\quad P\\le e^{-2n\\epsilon^2},\\quad n\\ge\\frac{\\log(1/\\delta)}{2\\epsilon^2}',
  'central-limit-theorem': 'Z=\\frac{\\bar{X}-\\mu}{\\sigma/\\sqrt{n}}\\to N(0,1),\\quad \\sup|F_Z-\\Phi|\\le 0.4748\\frac{\\rho}{\\sigma^3\\sqrt{n}}',
  'sampling-confidence-intervals': '\\hat{p}\\pm z\\sqrt{\\frac{\\hat{p}(1-\\hat{p})}{n}}',
  'probability-distributions': 'p(x)\\ge 0,\\quad \\sum_x p(x)=1\\quad or\\quad \\int p(x)\\,dx=1',
  'hypothesis-testing-intuition': 'z=\\frac{observed\\ effect}{standard\\ error}',
  'ab-testing-foundations': '\\hat{\\Delta}=\\hat{p}_T-\\hat{p}_C,\\quad z=\\frac{\\hat{\\Delta}}{SE(\\hat{\\Delta})}',
  'power-sample-size': 'n_{per\\ group}\\approx\\frac{(z_{\\alpha/2}+z_{1-\\beta})^2(\\sigma_C^2+\\sigma_T^2)}{MDE^2}',
  'sequential-testing-peeking': '\\alpha_{OBF}(t)=2-2\\Phi(z_{\\alpha/2}/\\sqrt{t}),\\quad e_n=\\sqrt{\\rho/(n+\\rho)}\\,e^{S_n^2/2(n+\\rho)}',
  'cuped-variance-reduction': 'Y_{cuped}=Y-\\theta(X-\\bar{X}),\\quad Var(Y_{cuped})\\approx Var(Y)(1-\\rho^2)',
  'confounding-simpsons-paradox': '\\tau_{target}=\\sum_s P_{target}(s)[E(Y\\mid T=1,s)-E(Y\\mid T=0,s)]',
  'causal-graphs-dags': 'Backdoor:\\ T\\leftarrow C\\rightarrow Y,\\quad Collider:\\ T\\rightarrow S\\leftarrow U',
  'causal-discovery': 'z=\\sqrt{n-|S|-3}\\,\\operatorname{atanh}(r_{ij\\cdot S}),\\quad X\\rightarrow Y\\leftarrow Z\\ \\text{compelled},\\quad |[G]|=2\\ \\text{here}',
  'treatment-effects': 'ATE=E[Y(1)-Y(0)],\\quad CATE(x)=E[Y(1)-Y(0)\\mid X=x]',
  'propensity-scores': 'e(x)=P(T=1\\mid X=x),\\quad w_T=1/e(x),\\quad w_C=1/(1-e(x))',
  'difference-in-differences': '\\text{DiD}=(\\bar Y_{T,post}-\\bar Y_{T,pre})-(\\bar Y_{C,post}-\\bar Y_{C,pre}),\\quad \\beta_{TWFE}=\\sum_{g,t}w_{g,t}\\tau_{g,t}',
  'time-series-forecasting-track': '\\hat{y}_{t+h}=f(y_t,y_{t-1},season(t),x_t),\\quad train[0:t]\\rightarrow test[t+1:t+h]',
  'recommender-systems-ranking-track': 'score(u,i)=p_u^Tq_i,\\quad DCG=\\sum_{r=1}^{K}\\frac{2^{rel_r}-1}{\\log_2(r+1)}',
  'recommender-training': 'P(\\text{click})=P(\\text{exposed}\\mid z_i)\\,\\sigma(p_u^Tq_i),\\quad \\text{logQ: } s_{ui}-\\log q_i',
  'learning-to-rank': '\\lambda_{ij}=-\\sigma(-(s_i-s_j))\\,|\\Delta\\text{NDCG}_{ij}|,\\quad \\text{IPS: } \\mathbb{E}[\\text{click}/\\theta(p)]=\\text{attractiveness}',
  'quantization-aware-training': 's=\\text{clip}/(2^{b-1}-1),\\quad \\hat{w}=s\\,\\mathrm{clamp}(\\mathrm{round}(w/s)),\\quad \\partial\\mathcal{L}/\\partial w=\\partial\\mathcal{L}/\\partial\\hat{w}\\;\\mathbf{1}[|w|\\le\\text{clip}]',
  'data-curation-synthetic-data': 'J=|A\\cap B|/|A\\cup B|,\\quad P(\\text{MinHash agree})=J,\\quad \\text{score}=c+(1-c)\\,\\text{skill},\\quad D_{\\text{eff}}=\\sum_e \\rho^e',
  'regression-discontinuity-synthetic-control': '\\tau_{RD}=\\lim_{x\\downarrow 0}E[Y|x]-\\lim_{x\\uparrow 0}E[Y|x],\\quad w\\ge 0,\\ \\sum_j w_j=1,\\ \\text{gap}_t=Y_t-\\sum_j w_jY_{jt}',
  'multi-agent-games': '\\x^TAy,\\quad \\text{exploitability}(s)=\\max_i(As)_i-v,\\quad \\bar\\pi_T=\\frac{1}{T}\\sum_t\\pi_t',
  'imitation-learning': '\\text{BC cost}=O(\\epsilon T^2),\\quad \\text{DAgger cost}=O(\\epsilon T),\\quad \\epsilon=\\mathbb{E}_{s\\sim\\pi^*}[\\mathbf{1}\\{\\hat\\pi(s)\\ne\\pi^*(s)\\}]',
  'masked-autoencoding': '\\mathcal{L}_{\\mathrm{MAE}}=\\frac{1}{|M|}\\sum_{i\\in M}\\|\\hat{x}_i-x_i\\|^2,\\quad p_{\\mathrm{teacher}}=\\mathrm{softmax}\\left(\\frac{z-c}{\\tau}\\right)',
  'detection-segmentation': '\\mathrm{IoU}=|A\\cap B|/|A\\cup B|,\\quad \\mathrm{PQ}=\\mathrm{SQ}\\cdot\\mathrm{RQ},\\quad \\mathrm{RQ}=\\frac{TP}{TP+0.5FP+0.5FN}',
  '3d-vision-geometry': 'u=c_x+fX/Z,\\quad d=fB/Z,\\quad Z=fB/d,\\quad |\\Delta Z|\\approx Z^2|\\Delta d|/(fB)',
  'mech-interp-circuits': '\\text{recovery}=\\frac{\\text{patched}-\\text{corrupted}}{\\text{clean}-\\text{corrupted}},\\quad \\Delta\\text{logit}=\\text{logit}(B)-\\text{logit}(A)',
  'sparse-autoencoders': 'f=\\operatorname{ReLU}(W_{enc}(x-b_{dec})+b_{enc}),\\quad \\hat{x}=W_{dec}f+b_{dec},\\quad \\mathcal{L}=\\|x-\\hat{x}\\|^2+\\lambda\\|f\\|_1\\ \\text{or TopK mask}',
  'speech-audio-models': '\\text{frames/s}=1000/\\text{hop}_{ms},\\quad \\text{tokens/s}=\\text{frames/s}/\\text{downsample},\\quad \\text{WER}=(S+D+I)/N_{ref}',
  'differential-privacy': '\\Pr[M(D)\\in S]\\le e^{\\varepsilon}\\Pr[M(D\')\\in S],\\quad b=\\Delta f/\\varepsilon,\\quad \\rho(\\alpha)=\\frac{\\alpha\\Delta^2}{2\\sigma^2}',
  'ml-security-robustness-track': 'x\\prime=x+\\varepsilon\\,\\mathrm{sign}(\\nabla_x\\mathcal{L}),\\quad R_{\\mathrm{cert}}=\\sigma\\Phi^{-1}(p_A)',
  'efficient-inference-compression-track': 'T_{decode}\\ge\\frac{W+B\\cdot C\\cdot kv/token}{BW},\\quad \\mathrm{RMS}_{quant}=\\frac{1}{2^{bits}-1}',
  'data-engineering-for-ml-track': '\\text{event\\_time}\\in(t-24h,t],\\ \\text{available\\_at}\\le t',
  'model-debugging': '\\text{same drop}\\ne\\text{same cause: probes with healthy ranges}\\rightarrow\\text{localize}\\rightarrow\\text{one change}',
  'model-monitoring': '\\mathrm{PSI}=\\sum_i(q_i-p_i)\\ln(q_i/p_i),\\quad \\mathbb{E}[\\mathrm{PSI}\\mid\\text{null}]\\approx(B-1)/n',
  'model-interpretability': '\\phi_i=\\sum_S \\frac{|S|!(n-|S|-1)!}{n!}[v(S\\cup i)-v(S)],\\quad v=\\text{interventional or conditional}',
  'spearman-correlation': '\\rho_s=\\operatorname{corr}(\\operatorname{rank}X,\\operatorname{rank}Y)',
  'maximum-likelihood-estimation': '\\hat{\\theta}=\\arg\\max_\\theta P(D\\mid\\theta)',
  'survival-analysis': '\\hat S(t)=\\prod_{t_i\\le t}(1-d_i/n_i),\\quad h(t\\mid x)=h_0(t)e^{\\beta x},\\quad \\mathrm{HR}=e^\\beta=0.6\\ \\text{planted}',
  'loss-functions-likelihoods': '\\mathcal{L}(\\theta)=-\\log P(y\\mid x,\\theta)',
  'expected-value-variance': '\\operatorname{Var}(X)=\\mathbb{E}[(X-\\mu)^2]',
  'rl-foundations': 'G_t=R_{t+1}+\\gamma R_{t+2}+\\gamma^2R_{t+3}+\\cdots',
  'mdp-formalism': 'M=(S,A,P,R,\\gamma)',
  'value-iteration': 'V_{k+1}(s)=\\max_a\\sum_{s\\prime}P(s\\prime\\mid s,a)[R+\\gamma V_k(s\\prime)]',
  'policy-iteration': '\\pi_{k+1}(s)=\\arg\\max_a\\mathbb{E}[R+\\gamma V^{\\pi_k}(s\\prime)]',
  'q-learning': "Q(s,a)\\leftarrow Q(s,a)+\\alpha[r+\\gamma\\max Q(s',a')-Q(s,a)]",
  'rl-exploration': 'R_T=\\sum_t(\\mu^*-\\mu_{a_t}),\\quad \\text{UCB: }\\hat\\mu_a+c\\sqrt{\\ln t/n_a}',
  'model-based-rl-mcts': '\\text{UCT: }\\bar Q(s,a)+c\\sqrt{\\ln N(s)/N(s,a)},\\quad |V-\\hat V|\\le\\frac{\\epsilon_r+\\gamma\\epsilon_{TV}\\operatorname{span}(V)}{1-\\gamma}',
  'offline-rl': '\\min_Q\\;\\mathbb{E}_{\\mathcal{D}}[(Q-r-\\gamma\\max_{a\\prime}Q(s\\prime,a\\prime))^2]+\\alpha\\,(\\operatorname{logsumexp}_a Q(s,a)-\\mathbb{E}_{a\\sim\\pi_\\beta}Q(s,a))',
  'policy-gradients': '\\nabla J(\\theta)=\\mathbb{E}[G_t\\nabla_\\theta\\log\\pi_\\theta(a_t\\mid s_t)]',
  'actor-critic': '\\delta_t=r_t+\\gamma V_\\phi(s\\prime)-V_\\phi(s_t)\\quad actor:\\nabla\\log\\pi_\\theta(a_t\\mid s_t)\\delta_t',
  'ppo-clipped-policy-gradient': 'L^{clip}=\\mathbb{E}[\\min(r_tA_t,\\operatorname{clip}(r_t,1-\\epsilon,1+\\epsilon)A_t)]',
  'reward-shaping': "r'=r+\\gamma\\Phi(s')-\\Phi(s)",
  'reward-modelling': 'P(y_w\\succ y_l)=\\sigma(r(y_w)-r(y_l)),\\quad \\max_\\pi\\mathbb{E}[\\hat r]-\\beta\\,\\mathrm{KL}(\\pi\\|\\pi_{\\mathrm{ref}}),\\quad r_{\\mathrm{DPO}}=\\beta\\log\\frac{\\pi}{\\pi_{\\mathrm{ref}}}',
  'bloom-filter': 'p\\approx(1-e^{-kn/m})^k',
  pagerank: '\\pi=\\pi G,\\quad G=d(P+a v^{\\top})+(1-d)\\mathbf{1}v^{\\top}',
};

function cardSet(def, intuition, equation, example, why, tryIt) {
  return {
    def: { body: def },
    int: { body: intuition },
    eqn: { body: equation },
    ex: { body: example },
    why: { body: why },
    do: { body: tryIt },
  };
}

export const LEARNING_CARD_OVERRIDES = {
  ...EXCEPTIONAL_LEARNING_CARD_OVERRIDES,
  'matrix-multiplication': cardSet(
    'Matrix multiplication composes many weighted sums into one operation — and its cost is set by memory traffic as much as by arithmetic.',
    'Read each output cell as one row asking one column how strongly they line up; read the whole product as tiles streaming past a block of C kept on chip.',
    'MACs = m·n·k and FLOPs = 2·m·n·k, but time = max(FLOPs/peak, bytes/bandwidth): arithmetic intensity decides which bound applies.',
    'Sweep m from 1 (decode) to 512 (prefill) and watch achieved TFLOP/s climb from ~2 to the 100 peak at fixed FLOPs per output.',
    'Mistake to avoid: FLOPs are not time, transposing is not free, and a shape mismatch is undefined — matmul does not broadcast.',
    'Check understanding by predicting whether a skinny GEMM is compute- or memory-bound before moving the shape sliders.',
  ),
  'linear-regression': cardSet(
    'Linear regression solves the problem of fitting a simple numeric trend from features to a continuous target.',
    'The line is a compromise: it moves to reduce all residuals, not to pass through every point.',
    'The math compares predictions with targets through residuals, then chooses parameters that reduce squared error.',
    'Manipulate slope and intercept, then watch which residuals shrink and which grow.',
    'Mistake to avoid: heteroscedasticity breaks classical standard errors and efficiency, not unbiasedness; noise in x attenuates the slope.',
    'Check understanding by predicting whether a slope change raises or lowers total residual error.',
  ),
  'train-validation-test-split': cardSet(
    'Data splitting solves the problem of measuring generalization without letting evaluation data shape the model.',
    'Training is practice, validation is coaching, and the test set is the final exam — sized by the precision the decision needs.',
    'The math separates D into train, validation, and test slices; accuracy standard error is sqrt(p(1-p)/n_test), so proportions say nothing without n.',
    'Manipulate test rows and watch the interval shrink with the square root; 10% of 1,000 is ±9.8 points, 1% of 100,000 is ±3.1.',
    'Mistake to avoid: stratification fixes label counts only — entities, time and shift still drift, and repeated test tuning turns test into validation.',
    'Check understanding: compute the test rows for a ±1-point interval (9,604) and the exact best-of-20 test-reuse optimism.',
  ),
  'cross-validation': cardSet(
    'Cross-validation estimates generalization by rotating held-out folds, but the estimate itself has bias and variance.',
    'Each fold gets one turn as validation while the other folds act as training data; small K trains on less, so it is pessimistic.',
    'The math averages fold scores, corrects their standard error for shared training rows, and refits every learned step inside each rotation.',
    'Manipulate the fold design and feature count, then compare the CV estimate with the exact full-data risk.',
    'Mistake to avoid: selecting features or fitting preprocessing before the split invents signal that honest folds remove.',
    'Check understanding: compute a corrected fold-score standard error and choose with the one-SE rule.',
  ),
  'data-leakage-deep-dive': cardSet(
    'Data leakage audits solve the problem of scores looking valid while hidden evaluation information shaped training.',
    'Leakage is an information boundary failure: validation or future facts sneak into features, preprocessing, splits, or decisions.',
    'The math is an independence promise: evaluation rows must not share learned information with the training process.',
    'Manipulate leakage mode and strict-pipeline controls, then price each leak: 30% twin rows turn 72% honest accuracy into 80.4% apparent.',
    'Mistake to avoid: random rows are not always independent when entities repeat, chronology matters, or features know the answer; supervised selection on all rows invents signal a leaked scaler never could.',
    'Check understanding by computing the apparent score from the twin share and the honest accuracy.',
  ),
  'feature-scaling-preprocessing': cardSet(
    'Feature scaling solves the problem of raw columns having incompatible units, ranges, and missing-value treatments.',
    'A scaler learns training-set statistics, then applies the same transformation to validation, test, and production rows.',
    'The math includes z = (x - train_mean) / train_std, min-max ranges, and robust median/IQR scaling.',
    'Manipulate scaler type, outlier presence, fit scope, and selected point to compare distances before and after preprocessing.',
    'Mistake to avoid: fitting on all rows leaks and hides outliers (standardised values cap at sqrt(n-1)); units also set the ridge prior, so age in months is punished 144x less than age in years.',
    'Check understanding by predicting which scaler changes most when one validation outlier appears.',
  ),
  'fundamental-subspaces': cardSet(
    'The four fundamental subspaces solve the problem of understanding what a matrix measures, erases, reaches, and misses.',
    'The domain splits into row-space directions A can see and null-space directions it erases; the codomain splits into reachable column-space outputs and left-null constraints that grade every b.',
    'The math is one SVD: first r columns of V and U span Row and Col, the rest span Null and Null(A^T); Ax = b is solvable exactly when y^T b = 0 for every left-null y (Fredholm), and solutions then form x_p + Null(A).',
    'Slide x along the null direction and watch Ax stay fixed; lift b off Col(A) and watch the residual equal the lift; shrink epsilon and watch rank flip with tolerance.',
    'Mistake to avoid: reporting rank without a tolerance, or interpreting fitted weights along a null direction of the data — that component is chosen by the regulariser, not measured.',
    'Check understanding by deciding, for a tall full-rank A, whether solutions are unique, existent, both, or neither for a generic b.',
  ),
  'matrix-decompositions': cardSet(
    'Matrix decompositions solve the problem of replacing one hard matrix operation with structured factors suited to a job.',
    'Each factorisation assumes something checkable about A: square for LU, SPD for Cholesky, diagonalizable for eigen, nothing for SVD.',
    'The math is PA=LU, A=QR, A=LL^T, A=V Lambda V^-1 and A=U Sigma V^T, judged by residual, backward error, growth and flop cost.',
    'Switch presets and watch Cholesky fail on an indefinite matrix, growth reach 2^(n-1) on Wilkinson, and Gram-Schmidt lose orthogonality.',
    'Mistake to avoid: SVD for everything, or an explicit inverse, pays many times the flops for a solve LU already does at machine precision.',
    'Check understanding by choosing Cholesky for an SPD solve, QR over normal equations for least squares, and SVD for rank.',
  ),
  eigenvalue: cardSet(
    'Eigenvalue analysis solves the problem of finding directions a square matrix only scales, rather than turns into a new direction.',
    'Picture the unit circle mapped to an ellipse; eigenvector lines are where the image stays on the same line, and some matrices have one such line or none.',
    'The math is A v = lambda v with det(A - lambda I) = 0; complex pairs rotate, defective matrices lack a second direction, and cond(V) measures eigenvector geometry.',
    'Switch presets and watch power iteration stall at gap ratio 0.99, flip sign under a negative dominant eigenvalue, and never settle under rotation.',
    'Mistake to avoid: eigenvalues below 1 do not mean repeated application only shrinks; a nonnormal matrix can amplify 27-fold before decaying.',
    'Check understanding by explaining why the largest stretch is sigma1, not lambda1, unless A is symmetric.',
  ),
  'taylor-series': cardSet(
    'A Taylor polynomial matches a function and its derivatives at one centre; the Lagrange remainder bounds the error, and the radius of convergence, set by the nearest singularity, decides where adding terms helps at all.',
    'Think local model with an expiry distance: gradient descent spends the linear term, Newton the quadratic, trust regions grade how far the model told the truth.',
    'Sin at x=1.5 degree 5: error 0.00329, bound 0.0158. Log(1+x) degree 12: error 6.4e-6 at x=0.5, error 221 at x=2 outside radius 1. Rosenbrock Newton step predicts f=0, lands f=100, rho=-99; trust delta=0.05 gives rho=0.994. Finite differences floor at 6.6e-9 forward, 3.3e-11 central.',
    'Drag degree and probe across the radius wall for log(1+x), then sweep the trust-region delta and the finite-difference h through their floors.',
    'Mistake to avoid: adding terms outside the radius, trusting a Newton step at full length because the model predicts the minimum, or shrinking finite-difference h past the roundoff floor.',
    'Check understanding by predicting whether degree 20 helps log(1+x) at x=2 about 0, and what recentring fixes it, before touching the sliders.',
  ),
  'complex-fourier': cardSet(
    'Multiplying by e^{i theta} rotates; the DFT is coordinates in the orthogonal basis of phasors turning at integer cycles per window, lossless by Parseval and conjugate symmetry for real signals.',
    'Think change of basis where the basis vectors spin: a tone matching a basis phasor stands still and piles into one bin, a tone between bins leaks into all of them.',
    'N=16, 3-cycle cosine: bins 3 and 13 at 8 = N/2, rest below 1e-14, round-trip 5.7e-15. 70 Hz at fs=100 aliases to 30 Hz with identical samples (difference 3.4e-14). N=64, 8.5 cycles: sidelobe -14.0 dB rect vs -30.9 dB Hann, Hann adjacent ratio 0.5 on an integer tone. FFT at N=1024: 5,120 vs 1,048,576 multiplications.',
    'Drag cycles from 3 to 3.5 and toggle Hann, then push the tone frequency past Nyquist and watch the alias fold back.',
    'Mistake to avoid: reading a peak as the true frequency without asking what aliases onto it, calling leakage noise, or FFT-convolving without zero-padding and eating the wrap-around.',
    'Check understanding by predicting the alias of 130 Hz at fs=100 and the bin pattern of a half-integer tone before touching the sliders.',
  ),
  'qr-decomposition': cardSet(
    'QR builds an orthonormal basis for the columns of A, but how orthonormal Q stays in floating point depends on the algorithm that built it.',
    'Classical Gram-Schmidt loses orthogonality like kappa squared times machine epsilon, modified like kappa, Householder like machine epsilon alone; one reorthogonalization pass repairs the classical version.',
    'The math writes A=QR with Q^T Q=I and R upper triangular; the Householder sign choice and column pivoting decide whether that identity and the R diagonal can be trusted.',
    'Sweep the Läuchli agreement eps and watch classical Q collapse while Householder holds, then check the Kahan matrix where pivoted QR misses the rank the SVD sees.',
    'Mistake to avoid: a small residual or an accurate QR reconstruction does not prove Q is orthonormal, and normal equations square the condition number before solving.',
    'Check understanding by computing classical Gram-Schmidt orthogonality loss at condition number 10^6 with machine epsilon 2e-16.',
  ),
  svd: cardSet(
    'SVD finds the strongest input and output axes of any rectangular matrix, and truncation is optimal in every unitarily invariant norm at once.',
    'Price a truncation in the norm you mean: spectral error is the first dropped singular value, Frobenius the root sum of squares of the rest, nuclear their sum.',
    'Equal singular values make the vectors arbitrary rotations, signs only cancel in u-v pairs, and an uncentered mean spends the first component on the offset.',
    'Compare a randomized sketch with the Eckart-Young optimum and check whether a singular value clears the Marchenko-Pastur noise bulk before calling it structure.',
    'Mistake to avoid: quoting a truncation error or an energy share without its norm, or reading meaning into a component sign.',
    'Check understanding by computing spectral and Frobenius rank-1 errors for singular values 10, 6, 3, 1.',
  ),
  'bayes-rule-ml': cardSet(
    'Bayes rule solves the problem of updating a class belief after evidence arrives.',
    'In log-odds form independent evidence adds: each signal contributes its log likelihood ratio, and the action threshold comes from error costs, not from 0.5.',
    'The math multiplies prior odds by the likelihood ratio; Gaussian likelihoods give LDA, QDA and naive Bayes, whose log-odds inflate by exactly 1 + rho under correlation.',
    'Manipulate base rate, hit rate, false alarm rate, cost ratio and feature correlation to see calibration break while accuracy survives.',
    'Mistake to avoid: sensitivity is P(evidence | class), a likelihood, not the probability of the class.',
    'Check understanding by computing the action threshold when a miss costs twenty false alarms.',
  ),
  'graph-theory-basics': cardSet(
    'The adjacency matrix counts walks through its powers and the Laplacian counts components through its zero eigenvalues: degrees sum to 2m, A^k revisits vertices, and lambda2 is positive exactly when the graph is connected.',
    'Think walks versus paths and parity plus connectivity: BFS/Dijkstra search for paths, matrix powers count walks; bipartite and Euler both fail on parity obstructions that connectivity clauses complete.',
    'Shipped two triangles plus bridge: degrees (2,2,3,3,2,2), 82 walks of length 3, BFS hops (0,1,1,2,3,3), Dijkstra cost 9 vs 3-hop route 11, MST weight 9, lambda2 0.438 with bridge and 0 without, conductance 1/7.',
    'Remove the bridge and watch lambda2 hit 0 while every degree stays even, then raise walk length k and watch counts grow while hops stay fixed.',
    'Mistake to avoid: reading A^k as path counts, running Dijkstra on negative edges (settles 2, truth 1), or trusting parity without the connectivity clause.',
    'Check understanding by diagnosing a disconnected even-degree graph and a negative-edge shortest path before touching the sliders.',
  ),
  'floating-point': cardSet(
    'A float splits its bits between exponent range and mantissa resolution; spacing doubles with magnitude, so algorithms must be rearranged, centred, compensated or accumulated wider before small quantities are rounded away.',
    'Think gaps, not digits: relative spacing is epsilon in every binade, but the absolute gap at your magnitude decides whether an increment, a gradient or a variance survives.',
    'Spacing at 1024: fp16 1, bf16 8, fp32 1.2e-4, so adding 1 vanishes in bf16. Exact integers end at 256/2048/16777216. Naive fp32 variance at offset 1e6 is -131072 against exact 8.25; two-pass and Welford are exact. Kahan recovers a thousand 1s naive summation loses at 2^24.',
    'Drag magnitude and increment across the half-spacing cliff, then push the variance offset until the naive formula goes negative.',
    'Mistake to avoid: loss scaling for bf16 stalls (range is fine, resolution is not), naive E[x^2]-(E x)^2 variance, or exponentiating unshifted logits.',
    'Check understanding by predicting whether adding 0.5 at magnitude 1024 survives in fp16, bf16 and fp32 before touching the sliders.',
  ),
  'matrix-calculus': cardSet(
    'Derivative shapes are the contract: in numerator layout J is m x n, a scalar-loss gradient is shaped like its variable, JVP pushes tangents forward and VJP pulls cotangents back, and mode cost is a dimension count.',
    'Think shapes first, numbers second: each gradient is the unique product of the other factors with the right shape, and the silent failures are the ones whose wrong answer also fits.',
    'Square-layer transpose trap: right 3x3 shape, cosine 0 with the true gradient. Quadratic grad (A+A^T)x = [5,-1,3] vs 2Ax = [2,2,6]. Scalar loss reverse 1 pass vs forward 1000. Softmax VJP O(n) vs 10 GB Jacobian at n = 50000. Gradcheck error 5.1e-11 at h = 1e-5, 6.0e-4 at h = 1e-12.',
    'Drag n, hidden and m and watch forward/reverse pass counts flip, then sweep gradcheck h across the U-curve floor.',
    'Mistake to avoid: copying a denominator-layout formula into numerator-layout code, using 2Ax for non-symmetric A, A^-1 for the logdet gradient, or forming a softmax Jacobian.',
    'Check understanding by computing dW, dX and db shapes for X 4x3, W 3x2 before touching the sliders.',
  ),
  'combinatorics': cardSet(
    'Counting starts with two questions: does order count, and what does the representation forget? Permutations against combinations differ by exactly k!, stars and bars collapses indistinguishable balls, inclusion-exclusion repairs double counting, and pigeonhole turns a count into a guarantee.',
    'Think pairs and logs: collisions scale with C(n, 2) pairs, class sizes enter sample prices through log |H|, and entropy nH gives the exponent of a binomial coefficient while the sqrt term carries the finite-n remainder.',
    'Shipped P(20, 6) = 27,907,200 vs C(20, 6) = 38,760 (720x); stars and bars 286 vs distinct 1,048,576; derangement probability 0.36787946 at n = 10; birthday exact 0.50730 at 23 people vs approximation 0.50000; Stirling -0.42% at n = 20; entropy overcounts C(100, 50) 12.56x; 2^20 labelings priced n = 3,833 vs 1,060.',
    'Drag k and watch the factorial gap, then drag features d and watch an exponential class charge a linear sample price.',
    'Mistake to avoid: reporting the best of 2^20 subsets at single-model confidence, using the birthday approximation as the exact value, or quoting nH bits as the count without the sqrt term.',
    'Check understanding by counting poker hands against ordered deals and naming the factor between them, before touching the sliders.',
  ),
  'fisher-information': cardSet(
    'Fisher information is score variance and expected curvature at once: how much the log-likelihood bends at the truth prices how precisely any unbiased estimator can locate the parameter, through the Cramer-Rao bound 1/(nI).',
    'Think geometry: KL curvature is Fisher, natural gradient steps in distribution space, reparametrisation relabels precision without changing it, and sufficiency says which summary keeps all of it.',
    'Shipped Bernoulli p = 0.3, n = 100: I = 4.7619 per draw, CRLB variance 0.0021 attained by p-hat; logit I = 0.21; observed 416.7 vs expected 476.2; KL exact 0.005630 vs quadratic 0.005952; Uniform beats naive bound 12x.',
    'Drag p and watch curvature sharpen for rarer events, then drag delta and watch the quadratic KL approximation drift.',
    'Mistake to avoid: quoting the CRLB where regularity fails (support depending on theta, boundary or singular information), or treating observed and expected information as interchangeable.',
    'Check understanding by computing I(p) and the CRLB sd at p = 0.5, n = 100 before touching the sliders.',
  ),
  'generating-functions': cardSet(
    'A generating function stores a distribution or count sequence as coefficients: products convolve (independent sums), derivatives at z = 1 give factorial moments, and singularities set coefficient growth.',
    'Think polynomial arithmetic as probability: multiplying PGFs adds independent variables, differentiating reads moments, composing handles random counts, and the Fourier-flavoured characteristic function exists even when the MGF diverges.',
    'Two dice P(7) = 6/36; Bin(10, 0.3) mean 3 variance 2.1 from G\'(1), G\'\'(1); CLT CF error 0.379 at n = 1 to 0.019 at n = 400; Binet error 60 at n = 80; Chernoff 0.08655 vs exact tail 0.01633.',
    'Drag n, p and threshold and watch coefficients, derivative moments, exact tail and Chernoff bound move together.',
    'Mistake to avoid: reading G\'\'(1) as variance (it is E[X(X-1)]), or assuming finite moments imply an MGF (lognormal refutes it).',
    'Check understanding by computing two-dice P(7) and Bin(10, 0.3) variance from derivatives before touching sliders.',
  ),
  'order-statistics': cardSet(
    'Sorting iid draws creates exact structure: uniform X_(k) is Beta(k, n+1-k) with mean k/(n+1), the n+1 spacings including edges are Dirichlet and exchangeable, and ranks alone give distribution-free coverage.',
    'Think gaps, not points: k/(n+1) is k gaps averaging 1/(n+1); quantile precision divides binomial rank wobble by local density; the maximum is biased low by construction and records thin like 1/k.',
    'Shipped n = 9: median Beta(5,5) mean 0.5 sd 0.1508, P(0.4<median<0.6) = 0.4669, largest seeded gap 0.3204 vs mean gap 0.1; German tank N=1000 n=10 bias -90, RMSE 122.2 naive vs 90.9 unbiased; median sd n=100 from 0.05 Uniform to 0.1571 Cauchy; records H_100 = 5.187.',
    'Drag n, rank k and tank sample size and watch Beta mean, spacing bars and max bias move together.',
    'Mistake to avoid: k/n instead of k/(n+1), reporting the max as the endpoint, or quoting quantile precision from n alone without the density at the quantile.',
    'Check understanding by computing E[X_(3)] and the spacing mean at n = 9, and the German tank estimate for m = 910, n = 10, before touching sliders.',
  ),
  'manifolds': cardSet(
    'Data on a curved low-dimensional surface: charts flatten patches with distortion, tangent spaces linearise locally, geodesic distance along the surface exceeds the Euclidean chord, and curvature sign decides whether exact flattening exists.',
    'Think sheet, not cloud: intrinsic dimension counts generating coordinates, ambient dimension counts embedding coordinates; folds put geodesic strangers in ambient proximity.',
    'Shipped R = 2: geodesic pi vs chord 2.8284 at 90 degrees, K +0.25/0/-0.25 sphere/cylinder/saddle, chart distortion 2 at latitude 60 and 57.2987 at 89; roll unrolls exactly to 33.0985 x 3 while PCA variance is 42.40/39.13/18.47% with 2-PC RMSE 0.8515; layer gap 0.5027 vs geodesic 11.0321; 10NN overlap 68.9% n=600, 45.9% n=150; Fisher geodesic pi/3 vs 0.5.',
    'Drag central angle, latitude and patch noise and watch geodesic/chord ratio, sec(phi) distortion and local PCA third eigenvalue move.',
    'Mistake to avoid: trusting ambient neighbours across a fold, calling a cylinder intrinsically curved, or reporting a chart distance near its singularity as a data distance.',
    'Check understanding by computing geodesic and chord at R = 2, theta = 90 degrees and chart distortion at latitude 60 before touching sliders.',
  ),
  'fdr-benjamini-hochberg': cardSet(
    'FDR control budgets the expected false fraction of a discovery list: BH rejects ranks 1..k* where the sorted p-value staircase last touches the line rank q/m, so the threshold adapts to how many discoveries are being claimed.',
    'Think budget per discovery: rank 1 faces Bonferroni q/m because a lone false discovery is FDP 1; rank k faces kq/m because k discoveries can afford a q fraction false. FWER promises no false discovery at all and pays for it in power.',
    'Shipped m = 1000, pi0 = 0.9, q = 0.1: BH 60 rejections, FDP 0.100, power 0.54; Bonferroni/Holm 25, power 0.25; BY 34 (H_1000 = 7.4855); hand toy FDP 1/6 in one run; exact arbitrary-dependence BH FDR q H_m = 0.1833 at m = 3.',
    'Drag q and signals and watch the staircase cutoff move, then drag dependence and watch nulls move together while marginals stay uniform.',
    'Mistake to avoid: reading q as a bound on this run\'s FDP, or a q-value as the probability this hypothesis is null; q bounds E[FDP] and q-values are list properties.',
    'Check understanding by running BH by hand on the m = 20 toy and naming why ranks 4-5 are rejected from above their own line.',
  ),
  'lagrange-kkt': cardSet(
    'A constrained optimum is a tangency: the objective gradient is parallel to the constraint gradient, and the multiplier lambda is the shadow price of the budget, df*/dc = -lambda under the L = f + lambda g, g <= 0 convention.',
    'Think price, not penalty: complementary slackness says a slack constraint is free (lambda = 0) and a binding one charges per unit; SVM alphas, ridge strength and the GRPO KL coefficient are the same object.',
    'Shipped quadratic: optimum (0.4, 0.6), lambda 1.6, f 1.6; relaxing c 1 to 2 drops f to 0.4. Penalty rho=4 violates by 1/3, augmented Lagrangian exact at rho=4. Nonconvex (x^2-1)^2 with x=0: primal 1, dual 0, gap 1. SVM margins (1,1,3), alphas (0.25,0.25,0).',
    'Drag the budget c through 3 and watch lambda switch off, then raise penalty rho and watch violation shrink like 1/rho without reaching zero.',
    'Mistake to avoid: reading lambda sign without the convention, treating KKT as a global certificate without convexity, or enforcing a hard constraint with a finite quadratic penalty.',
    'Check understanding by auditing a claimed optimum against the four KKT residuals and naming which one fails, before touching the sliders.',
  ),
  'central-limit-theorem': cardSet(
    'The sample mean has an exact law by convolution; the LLN concentrates it when the mean exists, the CLT makes its wobble normal when variance is finite, and skewness, heavy tails and dependence each price a failure.',
    'Think shape against speed: skewness of the mean falls as gamma1/sqrt(n), so a skewed law keeps its shoulder long after n = 30, while a Cauchy mean never concentrates at all.',
    'Exact KS to normal at n = 30: die 0.0214, rare event 0.1474, payout 0.1141; Berry-Esseen bound 0.3466 for the payout at n = 30 against exact 0.1141. Cauchy P(|mean| > 1) = 0.50 at every n. Equicorrelated rho = 0.1, n = 100: effective n 9.2. Payout t-interval coverage 43.6% at n = 10 vs 91.4% with known sigma.',
    'Switch distributions and drag n, then push rho up and watch effective n collapse while n stands still.',
    'Mistake to avoid: citing n >= 30 as a theorem, quoting a symmetric interval for a skewed mean, or counting correlated rows as independent evidence.',
    'Check understanding by predicting which direction a payout t interval misses and why, before touching the sliders.',
  ),
  'concentration-inequalities': cardSet(
    'A concentration bound is a guarantee over a class of distributions, priced by what it may assume: mean only (Markov), variance (Chebyshev), boundedness plus independence (Hoeffding, McDiarmid), variance plus bound (Bernstein), or the full law (Chernoff).',
    'Think exponent against information: polynomial decay for moment bounds, exponential once independence is spent, and the exponent improves exactly as variance knowledge improves.',
    'Shipped n = 200, p = 0.1, eps = 0.05: exact tail 0.01633; Chernoff 0.0866 (5.3x), Bernstein 0.0925, Chebyshev 0.180, Hoeffding = McDiarmid 0.3679 (22.5x), Markov 0.667. Inverted at delta = 0.01: exact stable n 227, Chernoff 377, Hoeffding 922, Chebyshev 3600, Markov infeasible.',
    'Drag p toward 0.5 and watch Hoeffding become honest, then raise correlation rho and watch the true tail floor at rho p while the bound keeps decaying.',
    'Mistake to avoid: quoting Hoeffding for correlated or clustered rows (perfect correlation makes it false by 298x), capping a vacuous bound at 1, or substituting true variance as a sub-Gaussian proxy.',
    'Check understanding by computing the union bound over 100 events and the sample cost of delta = 0.01 before touching the sliders.',
  ),
  'sampling-confidence-intervals': cardSet(
    'Confidence intervals solve the problem of reporting sample estimates with their sampling uncertainty, and of choosing a procedure whose coverage claim survives audit.',
    'A sample is a noisy measurement of the population; nominal 95% is a claim about the procedure, and Wald, Wilson, Clopper-Pearson and bootstrap procedures keep it to very different degrees.',
    'The math is an estimate plus or minus a critical value times standard error; exact coverage sums the binomial probability of every outcome whose interval contains the truth.',
    'Manipulate true rate and sample size to see exact coverage: at n = 40 and a 5% rate, Wald and bootstrap percentile cover 86.8% while Wilson covers 95.2%.',
    'Mistake to avoid: a narrow Wald interval is not reassuring; the narrower half of Wald intervals can cover far below nominal, and zero events never means zero uncertainty.',
    'Check understanding by explaining why mean plus or minus 1.96 standard errors covers only 87.8% at n = 5, and what critical value repairs it.',
  ),
  'hypothesis-testing-intuition': cardSet(
    'Hypothesis testing solves the problem of asking whether an observed effect is surprising under a no-effect baseline.',
    'Evidence grows when the effect is large compared with noise, and when sample size makes the estimate stable.',
    'The math divides observed effect by standard error to form a test statistic.',
    'Manipulate effect size, noise, and sample size to separate statistical evidence from raw difference.',
    'Mistake to avoid: significance does not prove size or usefulness; null p-values are uniform, multiplicity and peeking spend alpha, and significant estimates from low-powered tests exaggerate.',
    'Check understanding by identifying when a tiny effect becomes significant only because the sample is huge.',
  ),
  'ab-testing-foundations': cardSet(
    'A/B testing solves the problem of deciding whether a product change caused an outcome difference.',
    'Random assignment creates comparable treatment and control groups before the change has a chance to act.',
    'The math estimates treatment minus control, then divides by standard error to judge statistical signal.',
    'Manipulate allocation, sample size, lift, MDE, and guardrail impact to decide whether the variant should ship.',
    'Mistake to avoid: interference, novelty, ratio denominators and segment fishing can make a clean difference estimate the wrong rollout effect.',
    'Check understanding by explaining why a guardrail breach blocks an otherwise positive treatment result.',
  ),
  'power-sample-size': cardSet(
    'Power analysis solves the problem of planning whether an experiment can detect the smallest effect worth acting on, and of pricing what significance does to underpowered results.',
    'Sample size is the resolution of the experiment; significance is a filter that only exaggerated estimates pass when power is low.',
    'The math balances detectable effect against variance, alpha, and target power; Type M and Type S price the filter exactly.',
    'Manipulate design power to see significant estimates average 3.71x the true effect at 10% power and 2.26x at 20%.',
    'Mistake to avoid: post-hoc observed power only restates the p-value (p = 0.05 gives 50% by construction); report the interval and design sensitivity instead.',
    'Check understanding by computing the sample multiplier when take-up is 50%, and explaining why it is 4x, not 2x.',
  ),
  'sequential-testing-peeking': cardSet(
    'Sequential testing solves the problem of monitoring experiments without quietly increasing false positives.',
    'Each unplanned peek gives random noise another chance to look like a discovery.',
    'The math spends one total alpha budget across planned interim looks instead of reusing 5 percent every time.',
    'Manipulate the number of looks and alpha budget to see naive peeking inflate error.',
    'Mistake to avoid: stopping when p first dips below 0.05 is not the same as a valid sequential design.',
    'Check understanding by comparing fixed-horizon and any-look false positive risk.',
  ),
  'cuped-variance-reduction': cardSet(
    'CUPED solves the problem of noisy experiment metrics by subtracting predictable pre-treatment variation.',
    'Users who were high or low before treatment often stay partly high or low after treatment.',
    'The math adjusts outcomes with a pre-period covariate; variance falls by rho squared only with a fresh theta and full history.',
    'Manipulate pre/post correlation and raw standard error to see confidence intervals narrow.',
    'Mistake to avoid: using post-treatment variables for adjustment can bias the causal estimate.',
    'Check understanding by naming why the covariate must be measured before assignment.',
  ),
  'confounding-simpsons-paradox': cardSet(
    'Confounding analysis solves the problem of treatment and control groups differing before treatment acts.',
    'An aggregate effect mixes treatment impact with who ended up in each group; standardization gives both arms one target mix.',
    'The math is a target-weighted average of within-stratum contrasts, identified only with the right adjustment set and positivity.',
    'Manipulate allocation, baselines, heterogeneous effects and target mix to create and decompose a Simpson reversal.',
    'Mistake to avoid: stratified is not always right; mediators change the estimand and colliders can create bias.',
    'Check understanding by choosing adjustment from the causal role of Z, then pricing hidden confounding with a tipping point.',
  ),
  'causal-graphs-dags': cardSet(
    'Causal DAGs solve the problem of making adjustment assumptions explicit before estimating effects.',
    'Confounders open backdoor paths, colliders can open biasing paths, and mediators carry effects.',
    'The math is graphical: block non-causal paths without blocking or distorting the causal path of interest.',
    'Manipulate confounding, adjustment, and collider conditioning to see bias risk move.',
    'Mistake to avoid: adding every variable is not always safer; colliders and their descendants open biasing paths, mediators change the estimand, and Markov-equivalent graphs fit the same data.',
    'Check understanding by choosing whether a variable is a confounder, collider, or mediator.',
  ),
  'causal-discovery': cardSet(
    'Causal discovery asks which arrows observational data can orient at all: PC deletes edges by conditional-independence tests, orients colliders, and returns the CPDAG of compelled arrows.',
    'Think of it as cross-examining pairs of variables: separate them by conditioning, remember what separated them, and only colliders confess their direction.',
    'Fisher-z tests partial correlations level by level; a v-structure needs the middle missing from the sepset; Markov-equivalent DAGs share skeleton and v-structures, here a class of exactly two.',
    'Move n and alpha and watch skeleton precision/recall over replicates, then break faithfulness and causal sufficiency and finish with do(B).',
    'Mistake to avoid: reporting a fully oriented graph from observational data. Here A-B is unorientable at any n; a vendor arrow there came from an unstated assumption or a tie-break.',
    'Check understanding by predicting the CPDAG and class size for A -> B -> D <- C before running PC.',
  ),
  'treatment-effects': cardSet(
    'Treatment-effect analysis solves the problem of averages hiding who benefits or is harmed, and of offers being mistaken for take-up.',
    'ATE, ATT, ATC and LATE average the same effects over different people; CATE shows how effects differ by segment.',
    'The math compares potential outcomes, Y(1) minus Y(0); naive gaps split into ATT plus selection bias, and Wald divides ITT by the first stage.',
    'Manipulate complier share and exclusion violations to see LATE separate from ATE: defaults give ITT +4, Wald +10, ATE +5.2.',
    'Mistake to avoid: per-protocol and as-treated contrasts condition on take-up and un-randomize the trial, reading +14 when no true effect exceeds +10.',
    'Check understanding by computing LATE from an ITT and a take-up difference, and naming the assumption that would make it the ATE.',
  ),
  'propensity-scores': cardSet(
    'Propensity scores solve the problem of comparing observational treated and control units with different covariates.',
    'Match or weight users with similar treatment probabilities so observed covariates become more balanced.',
    'The math estimates e(x), the probability of treatment given observed features, then uses matching or inverse weights.',
    'Manipulate overlap, initial imbalance, and hidden bias, then price the estimand: trimming a 10% extreme stratum moves 5.6 to 4.0 exactly.',
    'Mistake to avoid: propensity methods cannot fix unmeasured confounders or missing common support, and pooled ESS hides the weak arm.',
    'Check understanding by computing effective sample size when one weight dominates the rest.',
  ),
  'difference-in-differences': cardSet(
    'Difference-in-differences compares the treated change with the control change when treatment arrives at a known time and randomisation did not.',
    'Levels may differ freely; the bet is that trends would have matched without treatment, and that counterfactual trend is never observed.',
    'The math prices each violation against a planted ATT: slope-gap bias, anticipation and composition contamination, TWFE weights on cohort-time effects, and cluster-level inference.',
    'Sweep trend violation, anticipation, composition, effect growth and cluster count, watching the estimate separate from ground truth.',
    'Mistake to avoid: reading flat pretrends as proof of parallel trends, or a negative TWFE under staggered adoption as a harmful policy.',
    'Check understanding by predicting the DiD bias from a slope gap, then explaining how TWFE can flip sign with every effect positive.',
  ),
  'regression-discontinuity-synthetic-control': cardSet(
    'RD reads the outcome jump at an assignment cutoff; synthetic control blends untreated donors to reproduce a treated unit pre-treatment path. Both build the counterfactual nearby and check it where it is built.',
    'Think of the cutoff as a shoreline: compare swimmers just inside and just outside the rope, not the whole lake; and of the synthetic as a stunt double cast from donors who moved like the treated unit before treatment.',
    'Planted jump 2: replication RMSE 0.50 at h=0.05, 0.18 near h=0.5, 0.36 at h=1.0 with bias -0.34; sorting lifts density ratio 1.06 to 2.45 and biases naive RD +0.40, donut bias -0.11 at sd 0.41 vs 0.30; synthetic gap 3.17 vs planted 3.10, pre-RMSPE 0.199, placebo p=0.05 floor, hull gap 4.07, contaminated gap 2.37.',
    'Drag bandwidth, sorting share and donut radius on the RD bench, then hull violation and donor contamination on the synthetic bench, watching diagnostics move with estimates.',
    'Mistake to avoid: reporting a wide-bandwidth, global-polynomial or small-donor-pool result as precise without the density ratio, pre-RMSPE and placebo granularity beside it.',
    'Check understanding by predicting the donut price and the smallest placebo p-value for 12 donors before touching the sliders.',
  ),
  'probability-distributions': cardSet(
    'Probability distributions solve the problem of describing uncertainty over possible outcomes instead of treating one observed value as the whole story.',
    'A distribution is a map from possible values to how much probability they receive, whether as discrete mass or continuous density.',
    'The math includes PMFs, PDFs, CDFs, expectation, variance, and families such as Bernoulli, Poisson, and Normal.',
    'Manipulate n, p and the Pareto index, then price the Poisson and normal approximations in the tail, not just overall.',
    'Mistake to avoid: rate versus scale and variance versus sd are silent convention traps, and a Pareto mean or variance may not exist at all.',
    'Check understanding by computing an exponential median from its rate and naming which trap gives the mean instead.',
  ),
  'time-series-forecasting-track': cardSet(
    'Forecasting predicts future values when rows are ordered and dependent over time; baselines and evaluation discipline come before model complexity.',
    'Seasonal naive is biased low by slope times period under trend, MAPE pays for low forecasts, and MASE compares to an in-sample scale.',
    'Interval width follows the process: h-step sd is √h only for a random walk and bounded for stationary AR(1), so √h widths overcover.',
    'Move persistence, seasonality and horizon, and watch baseline crossover, coverage and metric traps move.',
    'Mistake to avoid: reading MASE below 1 or 100% coverage of an 80% interval as proof the forecast is good.',
    'Check understanding by pricing the MAPE-optimal forecast for outcomes 50/150 and the coverage a √h width gives at φ = 0.5.',
  ),
  'recommender-systems-ranking-track': cardSet(
    'Recommenders retrieve candidates, rank them, and learn from the exposure they caused.',
    'Retrieval caps recall before ranking starts; clicks measure examination times preference, not relevance alone.',
    'NDCG with exponential gain rewards one excellent item at the top, MAP rewards finding every relevant item, and IPS correction trades bias for variance.',
    'Move retrieved-relevant count, history and exploration, and watch ceilings, concentration and corrected winners move.',
    'Mistake to avoid: treating unclicked impressions as negatives, or offline NDCG on logged clicks as evidence about items never shown.',
    'Check understanding by explaining why NDCG@10 = 1 can still cap recall at 60%, and pricing the relevant share hiding in unclicked impressions.',
  ),
  'recommender-training': cardSet(
    'Recommender training learns from logs the previous system created: clicks mix exposure with preference, and the negative definition decides which one the model absorbs.',
    'Think of every non-click as two different events wearing one label: seen-and-rejected, or never seen.',
    'Unobserved-as-negative gave NDCG 0.558 against planted preference with 64% of top-10 slots popular; exposed-only negatives gave 0.656 and 21%, same model, seed and budget.',
    'Move the exposure-bias slider and watch the naive trainer concentrate on popular items while the exposed-only trainer stays honest.',
    'Mistake to avoid: expecting logQ correction to debias exposure; it recovers the logged distribution, bias included, and offline NDCG on logged clicks will applaud it.',
    'Check understanding by predicting which negative definition leaves a score slope on popularity, and which way logQ moves popular share here.',
  ),
  'learning-to-rank': cardSet(
    'Learning to rank chooses an objective that prices swaps: pointwise fits grades, RankNet fits pair order, LambdaRank reweights pairs by delta NDCG so gradient flows where the metric moves.',
    'Think of each objective as a price list for mistakes; the top of the list and the tail are different currencies.',
    'Seeded graded queries, paired budget: NDCG@5 pointwise 0.887, pairwise 0.894, LambdaRank 0.898, while pointwise wins grade MSE 1.89 to 2.92 and buys the planted popularity correlation LambdaRank sells.',
    'Switch objectives, query weighting and click targets on the bench: traffic weighting flips freshness sign, naive clicks collapse to 0.706, IPS recovers to 0.894.',
    'Mistake to avoid: reporting traffic-weighted NDCG gains while macro NDCG falls, and clipping IPS weights harder than the session count justifies.',
    'Check understanding by predicting the popularity weight sign under each objective before switching, and pricing a top swap against a tail swap.',
  ),
  'quantization-aware-training': cardSet(
    'PTQ rounds a finished model and hopes; QAT fake-quantizes in the forward pass and trains latent weights through the straight-through estimator, so the solution moves onto the grid that ships.',
    'Think of the scale as a budget of codes: one outlier channel spending it leaves the quiet channels rounding to zero.',
    'Seeded toy: full precision 94.0%, 2-bit PTQ 74.8% per-channel and 51.1% per-tensor, 2-bit QAT 92.3%; at 4 bits PTQ already holds 93.7% and QAT buys nothing.',
    'Switch the bench from per-channel to per-tensor at 4 bits and watch 99.4% of quiet planted weights round to exactly zero.',
    'Mistake to avoid: reaching for QAT before fixing scale granularity and calibration, which cap what training can recover.',
    'Check understanding by predicting which bitwidth makes QAT worth its training run, and what a saturated activation gradient does.',
  ),
  'data-curation-synthetic-data': cardSet(
    'The corpus teaches before the architecture does: duplicates weight content twice, contamination grades memory, filters delete tails with junk, and recursive synthetic data extinguishes rare categories.',
    'Think of curation as setting the training distribution by hand: every threshold decides which parts of the world the model sees, and how often.',
    'Dedup at 0.8 keeps all 20 paraphrase copies; 30% contamination inflates 0.600 skill to 0.720 and decontamination still leaves 0.617; filter 0.7 reaches zero junk with 10% tail retention; ten synthetic generations cut support 24 to 11, tail mass 15.2% to 2.7%.',
    'Drag real data mixed back in from 0% to 20% and watch extinct categories return, then sweep the quality filter and price junk share against tail retention.',
    'Mistake to avoid: reporting token count, filter purity or a decontaminated score without the duplicate share, tail retention and residual overlap behind it.',
    'Check understanding by predicting contamination inflation for a weaker model, and why pure resampling collapses far slower than sharpened recursion.',
  ),
  'multi-agent-games': cardSet(
    'Against an adaptive opponent the optimum is a mixed Nash strategy, graded by exploitability against a best response; self-play dynamics converge in their average while the last iterate cycles.',
    'Think of rock-paper-scissors against someone watching your habits: any lean is a leak with a price, and only the uniform mix gives the watcher nothing.',
    'Pure rock exploitability 1 with self-payoff 0; (0.5, 0.3, 0.2) exploitability 0.30; fictitious-play average 0.069 to 0.0012 over 100 to 100,000 steps with last iterate 1 throughout; regret-matching average 0.111 to 0.0023, last iterate cycling 0.33 to 1; uniform population mixture 0, skewed 2:1:1 mixture 0.25.',
    'Drag the rock and paper shares and watch the best response price every lean, then switch the showpiece between fictitious play and regret matching.',
    'Mistake to avoid: grading self-play by win rate against the current checkpoint, or shipping the last iterate of a run whose average converged.',
    'Check understanding by predicting exploitability for (0.6, 0.2, 0.2) and for the uniform mixture of the three pure strategies, before touching the sliders.',
  ),
  'imitation-learning': cardSet(
    'Behavioral cloning trains on expert occupancy and deploys on learner occupancy; that covariate shift turns a small per-step error into horizon-compounding cost.',
    'Think of copying a driver who never leaves the centre lane: the first drift puts you somewhere the demonstrations never showed, and every later decision is improvised.',
    'Epsilon 0.023 under the expert distribution compounds to exact cost 21.74 at T=50 (epsilon T scale 1.16, off-support 15.5% of steps); DAgger with 3,000 expert queries cuts cost to 2.17, while the same labels as extra demonstrations reach only 20.75; a causal-confusion signal clones at 0.02 demo error and fails at 0.90 under intervention.',
    'Drag horizon and error floor to watch cost per step grow, then add DAgger rounds and price each round in expert queries against the paired BC control.',
    'Mistake to avoid: selecting a cloned policy by held-out demonstration accuracy, or buying more demonstrations to fix a coverage failure the demonstrations cannot reach.',
    'Check understanding by predicting whether doubling demonstrations or one DAgger round helps more at T=100, and which feature a brake-light leak would make BC prefer.',
  ),
  'masked-autoencoding': cardSet(
    'Masking ratio decides whether reconstruction rewards copying neighbours or learning shape; the probe, not the loss, tells you which happened.',
    'Think of hiding most of a jigsaw: with a few pieces missing you interpolate edges, with most missing you must know what the picture is.',
    'Texture copying wins MSE at 15% masking (1.340 vs shape 1.698) with probe 0.502; shape wins at 75% (1.743 vs 1.763) with probe 0.987, falling to 0.792 at 95%; visible-only encoding of 49/196 tokens cuts attention pairs 16x.',
    'Drag masking from 0.15 to 0.75 and watch the rewarded feature flip, then to 0.95 and watch the probe starve.',
    'Mistake to avoid: copying BERT 15% masking into vision, or judging pretraining by reconstruction loss, which is best exactly where the representation is useless.',
    'Check understanding by predicting which masking ratio a highly redundant video dataset needs, and which collapse centering alone invites in DINO.',
  ),
  'detection-segmentation': cardSet(
    'Detection evaluation is a claim on space: IoU matching decides who owns each object, AP prices the ranking, and NMS cannot tell a duplicate from a crowd partner.',
    'Think of each ground-truth object as a seat: the highest score claims it, duplicates stand, and NMS clears everyone sitting too close to a seated box.',
    'Duplicate at IoU 0.93 ranked above the true second person costs person AP50 down to 0.833; NMS 0.5 then deletes that person (crowd IoU 0.54) and mAP50 falls to 0.833, while NMS 0.6 gives 1.000; merged people score semantic mIoU 1.000 but PQ 0.811.',
    'Drag the NMS threshold from 0.5 to 0.6 and watch the second person return, then switch matching to IoU 0.75 and watch the dog vanish from AP.',
    'Mistake to avoid: blaming the model or the score threshold for a deleted crowd partner, or reporting semantic mIoU for a system that must count instances.',
    'Check understanding by predicting which threshold band separates duplicates from neighbours here, and why a 12 px object on a stride-32 map is usually unassigned.',
  ),
  '3d-vision-geometry': cardSet(
    'One image fixes a ray per pixel, never a depth: scaled copies of a point at 3, 6, 12 and 24 m share the identical pixel, and a second camera buys depth through disparity at a price quadratic in distance.',
    'Think of disparity as a budget of pixels: depth spends it as fB/Z, so far points have almost none left to measure with.',
    'At baseline 0.12 m and f = 800 px, one pixel of disparity error costs 0.094 m at 3 m, 0.375 m at 6 m, 1.50 m at 12 m and 6.00 m at 24 m; integer disparity at 40 m reads depth as 48 m.',
    'Drag baseline to zero and watch depth become undefined, then drag depth up and watch the allowed interval stretch.',
    'Mistake to avoid: budgeting depth error linearly with distance, or widening baseline without checking that near points still fit the disparity search range.',
    'Check understanding by predicting the error at 24 m from the 6 m figure, and what an opaque front slab does to a NeRF ray.',
  ),
  'mech-interp-circuits': cardSet(
    'A circuit is a composition across layers: a previous-token head writes an index into the residual stream, an induction head reads it to copy, and a backup head waits to cover for the primary.',
    'Think of each head as reading and writing named slots of a shared bus; patching swaps one slot between runs, ablation zeroes a writer.',
    'Ablating the primary left copying at 100% while its direct write was 2.69 of logit difference, because backup attention to the source sharpened from 44% to 93%; joint ablation collapsed accuracy to 0%.',
    'Switch the intervention to ablate-primary and watch the violet backup arcs thicken, then ablate both.',
    'Mistake to avoid: ranking head importance by single-head ablation drop, or reading a flat logit lens as an idle layer; the essential previous-token head is invisible to the lens here.',
    'Check understanding by predicting patching recovery direction for necessity versus sufficiency, and what a control site must show.',
  ),
  'sparse-autoencoders': cardSet(
    'A sparse autoencoder learns an overcomplete dictionary of candidate feature directions plus a sparse code per activation, undoing superposition: 18 planted features in 6 dimensions here, graded against ground truth training never sees.',
    'Think of each activation as a chord of about two notes from an 18-note instrument squeezed into 6 strings; the SAE must name the notes, not just replay the chord.',
    'Dense control FVU 0.02% at L0 18.1 with recovery 0.792; TopK k=2 FVU 11.6% at L0 2 with recovery 0.946 and 16/18 features above cos 0.9; L1 lambda=1 slope 0.44; width 72 splits 3.1 latents per feature with 19/72 dead.',
    'Drag the variant slider from dense to TopK and watch decoder rays snap onto the gold planted rays while FVU gets worse.',
    'Mistake to avoid: quoting FVU without L0, dead share and a splitting/absorption audit; reconstruction certifies information, not that latents mean things.',
    'Check understanding by predicting recovery, dead count and magnitude slope when moving from L1 lambda=1 to TopK k=2, before moving the slider.',
  ),
  'speech-audio-models': cardSet(
    'Speech models never read the waveform: a front end turns 16,000 samples a second into frames, mel bands and finally about 50 encoder tokens a second, and every later stage lives inside that budget.',
    'Think of the front end as a sampling decision about evidence: window sets frequency resolution, hop sets how often you look, downsampling sets the token price.',
    'At a 10 ms hop three frame centres landed in the planted 30 ms burst; at 40 ms one smeared frame remained and peak burst log-energy fell from 2.99 to 2.09, while greedy CTC dropped a double letter beam search kept at probability 0.383.',
    'Drag the hop slider and watch the burst thin out, then price the same clip in context minutes at each frame rate.',
    'Mistake to avoid: treating WER as a bounded percentage or greedy per-frame argmax as decoding; insertions push WER past 100% and repeats need a blank greedy never emits.',
    'Check understanding by pricing 10 minutes of audio in tokens at 50/s, and predicting what a 40 ms hop does to a 30 ms consonant.',
  ),
  'differential-privacy': cardSet(
    'Differential privacy bounds what one record can do to the output distribution: neighbouring datasets must produce answers whose probabilities differ by at most e^epsilon, for every output and every attacker.',
    'Think of epsilon as a budget of evidence about any one person, spent by every query and never refunded; sensitivity is the exchange rate between records and noise.',
    'Count at epsilon=1: Laplace RMSE 1.41, neighbouring distributions 0.393 apart, membership guess 0.697; same 100-query Gaussian mechanism reads epsilon 10 basic, 5.99 advanced, 0.85 RDP; rounding to 5 leaks the bit at 0.600, DP at total epsilon=1 holds differencing to 0.557; DP-SGD clip optimum C=2 here.',
    'Drag epsilon and watch the neighbouring curves separate, drain the budget across queries, then sweep the DP-SGD clip through its interior optimum.',
    'Mistake to avoid: reporting epsilon without delta, neighbour definition and accountant, or calling rounded, name-stripped releases anonymous.',
    'Check understanding by predicting the membership success at epsilon=0.1 and the per-query RMSE when 100 queries share epsilon=1, before touching the sliders.',
  ),
  'ml-security-robustness-track': cardSet(
    'ML security keeps a model reliable when an attacker chooses inputs, training data, or queries on purpose.',
    'A robustness number is meaningless without its threat model: attacker knowledge, access, goal, norm, and budget.',
    'The math is attack geometry: FGSM/PGD spend an L-infinity budget along the loss gradient, and randomized smoothing certifies an L2 radius sigma Phi^-1(pA).',
    'Manipulate the perturbation budget and watch naive, adaptive, transfer, and query-only attacks against the same defenses.',
    'Mistake to avoid: 0% attack success against naive FGSM usually means gradient masking; evaluate adaptively before believing a defense.',
    'Check understanding by explaining why a backdoor can leave clean accuracy unchanged while a trigger flips most negatives.',
  ),
  'efficient-inference-compression-track': cardSet(
    'Compression trades bits, parameters or training compute against memory, bandwidth and quality — each at an exact exchange rate.',
    'Quantization error is set by the group outlier, KV cache overtakes int4 weights near 27k token-slots, and unstructured zeros pay index bytes.',
    'Decode reads weights plus the whole KV cache per step; the roofline ridge batch separates bandwidth-bound from compute-bound serving.',
    'Move the outlier slider and watch typical int4 error pass clean int2; raise context until KV dominates the step.',
    'Mistake to avoid: halving weight bits when most bytes read per step are KV cache, not weights.',
    'Predict, then check by pricing a compression claim: effective bits, crossover, ridge batch, break-even tokens.',
  ),
  'data-engineering-for-ml-track': cardSet(
    'Data engineering for ML produces features that were actually knowable at prediction time.',
    'An event that existed is not an event you knew: joins must respect event time and availability time.',
    'Point-in-time: event_time in (t-24h, t] and available_at <= t. The label window must never intersect the feature window.',
    'Vary late arrivals, duplicates and schema drift; read AUC, rows changed by hindsight, completeness and freshness decay.',
    'Mistake to avoid: backfilling from final tables rewrites most rows, and AUC cannot see a broken serving scaler.',
    'Check understanding by explaining why offline AUC can stay flat while approval rates move.',
  ),
  'model-debugging': cardSet(
    'Model debugging solves the problem of localizing where expected behavior first diverged before applying a fix.',
    'Treat an incident as a pipeline investigation: leakage, label noise, shift, capacity, a broken slice, and serving skew can each produce the same accuracy drop.',
    'The math is discriminating probes with healthy ranges: one-batch fit, initial loss near ln 2, shuffled-label retraining, a simple baseline, label audit agreement, distribution distance, replay parity, and slice rates with support.',
    'Inject one fault at a time into identical seeded rows, read the signature matrix, and watch which probe fires for each cause.',
    'Mistake to avoid: reading a production drop as overfitting and regularizing before any probe has localized the fault.',
    'Check understanding by naming which probe separates leakage from a serving bug when both crash production accuracy.',
  ),
  'model-monitoring': cardSet(
    'Model monitoring solves the problem of noticing production change before delayed labels confirm a quality drop.',
    'Watch data, score, and serving signals immediately, then confirm with delayed outcomes when they arrive.',
    'The math is layered detection: PSI, KS, EWMA and CUSUM each trade false alarms against detection delay, and PSI null size scales as (bins-1)/window.',
    'Manipulate drift type, shift size, window, thresholds, and label delay to measure false alarms against detection delay on identical streams.',
    'Mistake to avoid: treating a fixed PSI cutoff or an input-drift alert as proof that accuracy fell.',
    'Check understanding by deciding whether to act on an early proxy or wait for delayed labels.',
  ),
  'model-interpretability': cardSet(
    'Model interpretability solves the problem of explaining which inputs moved a prediction without confusing correlation for cause.',
    'An explanation is a local or grouped attribution, not a proof that changing one feature would change the real-world outcome.',
    'The math includes attributions, background distributions, and stability checks under tiny input perturbations.',
    'Manipulate correlated features and background data to see when attributions become unstable or misleading.',
    'Mistake to avoid: ranking one correlated feature as the cause because its attribution is largest.',
    'Check understanding by explaining why grouped or background-shifted explanations can change the story.',
  ),
  'spearman-correlation': cardSet(
    'Spearman correlation solves the problem of measuring whether two variables move in the same order, even when the curve is not linear.',
    'Replace raw values with ranks, then ask whether high-ranked X values tend to pair with high-ranked Y values.',
    'Spearman is Pearson correlation of average ranks; the squared-rank-difference formula is only the no-ties shortcut, and one discordant point can still move rho a lot at small n.',
    'Step through the rank table and predict rho before the formula uses the sum of squared rank gaps.',
    'Mistake to avoid: Spearman measures monotonic order, not causation and not necessarily straight-line fit.',
    'Check understanding by changing an outlier and deciding whether its rank order actually changed.',
  ),
  'maximum-likelihood-estimation': cardSet(
    'Maximum likelihood chooses the parameter that makes observed data most probable — consistent, but biased at finite n and sometimes infinite.',
    'Try a candidate parameter, ask how plausible the data would be, then move toward the peak of that plausibility.',
    'The math chooses theta that maximizes P(data given theta), often by maximizing log-likelihood.',
    'Manipulate successes, trials, and candidate probability to see the likelihood peak around the observed rate.',
    'Mistake to avoid: invariance is not unbiasedness, separable data has no finite MLE, and a misspecified family converges to its KL-closest member, not the truth.',
    'Check understanding by explaining why more trials punish a wrong candidate probability more sharply.',
  ),
  'survival-analysis': cardSet(
    'Survival analysis estimates time-to-event when some subjects are censored: known event-free to a point, unknown after.',
    'Think of the risk set as everyone still under observation: censored subjects vote while watched, then leave quietly.',
    'Kaplan-Meier multiplies (1 - deaths/at risk) over event times; Cox compares each death against its risk set to estimate a hazard ratio without modelling the baseline.',
    'Raise the censoring rate and watch KM stay on planted truth while complete-case and censored-as-alive walk away in opposite directions.',
    'Mistake to avoid: dropping censored subjects or counting them alive, reading 1-KM as incidence under competing risks, and ever-treated clocks that gift immortal time.',
    'Check understanding by predicting which naive estimator overstates survival and which understates it, before moving the slider.',
  ),
  'loss-functions-likelihoods': cardSet(
    'Loss-as-likelihood explains why common ML losses have their shapes — and which constants were dropped to get them.',
    'A loss is often the negative log of how plausible the observed target is under the model prediction.',
    'The math is negative log-likelihood: squared error comes from Gaussian noise and cross-entropy from class probabilities.',
    'Manipulate regression error, noise scale, and true-class probability to compare loss pressure.',
    'Mistake to avoid: dropped constants are free only inside one fixed objective; tuning Huber delta, smoothing or reduction on raw loss values compares different units.',
    'Check understanding by matching squared error to regression noise and cross-entropy to classification likelihood.',
  ),
  'logistic-regression': cardSet(
    'Logistic regression solves binary classification by turning a linear score into a class probability.',
    'A straight boundary creates a logit; sigmoid bends that score onto a 0-to-1 scale.',
    'The math is p = sigmoid(w x + b), followed by a decision threshold.',
    'Manipulate weight, bias, or threshold and predict which points flip labels.',
    'Mistake to avoid: a sigmoid output is not automatically well calibrated just because it is between 0 and 1.',
    'Check understanding by explaining what changes when the threshold moves from 0.5 to 0.7.',
  ),
  'classification-metrics': cardSet(
    'Classification metrics solve the problem of describing which mistakes a classifier is making.',
    'The confusion matrix is an accounting table for positive and negative decisions.',
    'The math builds precision, recall, F1, and accuracy from TP, FP, FN, and TN counts.',
    'Manipulate the threshold and predict which count changes before reading the metrics.',
    'Mistake to avoid: AUC ignores prevalence while average precision collapses with it, and F1 only rewards the class called positive — swap labels and the same decisions score 0.84 or 0.98.',
    'Check understanding by choosing a metric for a case where false negatives are expensive.',
  ),
  'roc-pr-curves': cardSet(
    'ROC and PR curves solve the problem of evaluating every threshold instead of trusting one cutoff.',
    'Slide the threshold and the classifier trades found positives against false alarms.',
    'The math plots TPR against FPR for ROC, and precision against recall for PR.',
    'Manipulate prevalence, capacity and the FPR budget, then price crossing curves: the higher-AUC model finds 25% of positives at 2% FPR against 50% for its rival.',
    'Mistake to avoid: linear PR interpolation invents precision (chord 75% where randomization achieves 52%), and a tie block ordered by luck swings AUC from 0.48 to 0.84.',
    'Check understanding by computing a standardized partial AUC so chance reads 0.5 at a given FPR budget.',
  ),
  calibration: cardSet(
    'Calibration solves the problem of knowing whether a probability score can be trusted as a frequency estimate.',
    'A score bucket is calibrated when examples scored around 0.8 are positive about 80 percent of the time.',
    'The math compares predicted probability buckets with observed positive rates using reliability gaps, ECE, and Brier score.',
    'Manipulate confidence behavior and threshold to separate probability quality from classification cutoff behavior.',
    'Mistake to avoid: ECE has a finite-sample floor — a perfectly calibrated model reads about 0.10 at n=100 in 10 bins — and isotonic recalibration on 50 cases can be far worse than doing nothing.',
    'Check understanding by finding which bucket sits farthest from the perfect-calibration diagonal.',
  ),
  overfitting: cardSet(
    'Overfitting: the gap is not the whole story — interpolation, selection and effective capacity decide what generalises.',
    'The model starts learning the pattern, then begins chasing quirks of the sample.',
    'The math prices the optimism identity 2σ²·df/n, the double-descent peak at p = n, label-noise votes and best-of-many selection bias.',
    'Manipulate model complexity and find the point where validation error is lowest.',
    'Mistake to avoid: the most flexible model is not automatically the best model.',
    'Check understanding by naming the first visual sign that memorization has started.',
  ),
  'bias-variance-tradeoff': cardSet(
    'Bias-variance solves the problem of diagnosing why a model fails to generalize, not just whether it fails.',
    'For squared error it is an identity over resampled training sets: bias squared plus variance plus irreducible noise. Optimal complexity moves with n and noise.',
    'Averaging removes only the uncorrelated share of variance; the correlated floor and the bias stay. Under 0-1 loss there is no additive identity at all.',
    'Manipulate complexity, sample size, and noise, then watch the best row of the sweep move as the data budget changes.',
    'Mistake to avoid: quoting bias squared plus variance plus noise for a classifier, where variance can help when the main prediction is wrong.',
    'Check understanding by explaining why 3 features can beat the 7 that represent the truth exactly.',
  ),
  regularization: cardSet(
    'Regularization solves the problem of models spending too much complexity on weak evidence.',
    'Ridge is a spectral filter: direction a survives by a/(a+lambda), so weak directions are cut first.',
    'Effective degrees of freedom is the sum of surviving fractions, and lambda only means something relative to the objective convention and n.',
    'Manipulate lambda and watch weak directions vanish while strong ones pass, then compare early stopping as a different filter shape.',
    'Mistake to avoid: copying a lambda between mean-form and sum-form objectives silently rescales the penalty by n.',
    'Check understanding by computing what fraction of an a = 0.01 direction survives at lambda = 0.25.',
  ),
  'knn-naive-bayes-svm': cardSet(
    'kNN, Naive Bayes, and SVM solve classification with three different assumptions about the same feature space.',
    'kNN trusts local neighbors, Naive Bayes trusts class-conditional feature likelihoods, and SVM trusts a separating margin.',
    'The math is neighbor voting, probabilistic argmax over feature likelihoods, or a signed distance from a margin boundary.',
    'Manipulate the query point, k value, and classifier mode to see which assumption controls the prediction.',
    'Mistake to avoid: these models are not plug-compatible; scaling, independence, and margin geometry matter.',
    'Check understanding by explaining why two classifiers disagree on the same query point.',
  ),
  'tree-ensembles': cardSet(
    'Tree ensembles solve the problem of making threshold-split models stronger and more stable than one tree.',
    'A single tree asks yes/no feature questions; forests vote across many trees; boosting fixes errors in sequence.',
    'The math aggregates tree predictions, either by averaging votes or by summing scaled weak-tree corrections.',
    'Manipulate depth, forest size, boosting rounds, and learning rate to compare variance and correction behavior.',
    'Mistake to avoid: more ensemble members do not mean the same thing as a deeper individual tree.',
    'Check understanding by explaining why a forest can generalize better even when each tree is noisy.',
  ),
  'gradient-descent': cardSet(
    'Gradient descent improves parameters using only local slope information.',
    'The steepest direction caps the step at 2/L; the flattest sets how many steps you need.',
    'Condition number kappa: GD contracts by (kappa-1)/(kappa+1) per step, momentum by (sqrt(kappa)-1)/(sqrt(kappa)+1).',
    'Sweep kappa and compare GD and momentum step counts; then check the SGD noise floor.',
    'Mistake to avoid: constant-step SGD does not converge to a point, it orbits at a noise floor.',
    'Check understanding by predicting steps to 1e-6 at kappa=100, with and without momentum.',
  ),
  'second-order-optimization': cardSet(
    'A preconditioner rescales coordinates so the valley looks round: Newton (P = H) makes the condition number 1, diagonal methods (Jacobi, Adam) rescale axes only, and damping (H + lambda I) trades the Newton step for a shorter, gradient-like one.',
    'Think of a rotated canyon: rescaling the map axes cannot straighten a canyon that runs diagonally, and the same curvature map that finds the canyon floor in one step points straight at a saddle pass.',
    'Exact toys, same start and budget: f after 60 steps GD 29.73, exact diagonal 13.64, Adam 0.061, Newton 0 in one step; steps to f < 1e-4 GD 376, diagonal 284, Adam 378; diagonal condition number 75.5 at 30 degrees, 100 at 45; pure Newton converged to the saddle, damped Newton escaped at step 6; Kronecker captured 83.1% of the Newton reduction at 25 stored numbers vs diagonal 59.9% at 12 and full 144.',
    'Rotate the valley on the bench and watch diagonal preconditioning die at 45 degrees, then switch the saddle method and watch pure Newton settle on the pass.',
    'Mistake to avoid: proposing pure Newton to escape a saddle, and reading Adam\'s fast early descent as convergence to tolerance.',
    'Check understanding by predicting the diagonal condition number at 45 degrees and who escapes from exactly on the stable manifold.',
  ),
  optimization: cardSet(
    'Optimization is the geometry of the problem — convexity, curvature, constraints — before any update rule is chosen.',
    'In d directions a random critical point is a local minimum with probability 2^-d, so saddles, not bad minima, are the obstacle; escaping one from a 1e-6 offset at 1% growth takes 145 steps.',
    'The math prices second-order information (a million-parameter Hessian is 4 TB in fp32), Newton failure modes (it converges to the double-well maximum and only linearly on x^4), and KKT stationarity, where a constrained optimum keeps a nonzero gradient balanced by its multiplier.',
    'Sweep the dimension for saddle odds, then compare the hard constraint x + y <= 1 with its quadratic penalty as rho grows.',
    'Mistake to avoid: convex does not mean a minimizer exists or rates are fast — e^x has none, and x^4 has zero curvature at its optimum.',
    'Check understanding by computing the KKT multiplier for min 1/2[(x-2)^2+(y-2)^2] subject to x + y <= 1, and saying why the gradient there is not zero.',
  ),
  'neural-network': cardSet(
    'A neural network solves the problem of composing many learned transformations into a flexible predictor.',
    'Each layer computes weighted sums, adds bias, and applies a nonlinear activation; identical hidden units receive identical gradients and never split, so random initialisation is what makes units different functions.',
    'The core layer equation is h_l = sigma(W_l h_{l-1} + b_l); one hidden ReLU layer with w units has at most w + 1 linear pieces in 1-D, while composing the tent map L times gives 2^L pieces.',
    'Train XOR from identical and from seeded random initialisation, then sweep width past the interpolation threshold where test error peaks.',
    'Mistake to avoid: universal approximation promises a representing network exists on a compact set, not that training finds it or that it extrapolates.',
    'Check understanding by explaining why more epochs cannot fix identical initialisation.',
  ),
  optimizers: cardSet(
    'Optimizers solve the problem of turning noisy training gradients into useful parameter updates over many steps.',
    'SGD follows the current mini-batch, momentum carries velocity through stable directions, and Adam rescales updates per parameter.',
    'The math starts with theta_next = theta - eta * update, where update can be a raw gradient, velocity, or bias-corrected adaptive step.',
    'Manipulate update rule, learning rate, momentum, batch size, and steps to compare path smoothness and final loss.',
    'Mistake to avoid: epsilon is not just divide-by-zero protection, and a rare sparse gradient under dense Adam drifts far more than one learning-rate step.',
    'Check understanding by predicting the total movement from one gradient every 1,000 steps before reading the sparse table.',
  ),
  initialization: cardSet(
    'Initialization solves the problem of starting a deep network with signal scales that can survive many layers.',
    'Xavier and He choose random weight variance from fan-in and fan-out instead of using arbitrary small numbers.',
    'The math sets standard deviation so activation and gradient variance stay near a useful range.',
    'Manipulate fan-in, fan-out, activation, and depth to see when signal vanishes, stays stable, or explodes.',
    'Mistake to avoid: preserved expected variance still lets finite-width norms spread, inputs correlate toward 1, and residual streams accumulate branch variance.',
    'Check understanding by computing the stream variance of 24 unscaled residual blocks and the scale that caps it.',
  ),
  'training-loop-dynamics': cardSet(
    'The training loop runs on optimizer steps, not epochs: schedules, noise, clipping and EMA all count steps.',
    'Warmup plus cosine to a 10% floor spends only about 55% of peak-times-steps; batch noise falls as 1/sqrt(B), so quadrupling the batch halves noise while quartering steps per epoch.',
    'The math prices schedule area, critical batch size, global-norm clipping, EMA half-life, shuffle excursions, the OLS overfitting gap and best-checkpoint selection bias.',
    'Manipulate learning rate, curvature, micro-batches and loop bugs; unscaled accumulation crosses the exact alpha-lambda stability boundary.',
    'Mistake to avoid: reporting the best of 100 checkpoints at evaluation noise 0.01 understates the true score by about 0.025 on average.',
    'Check understanding by computing the optimizer steps for 50,000 examples, batch 128 and accumulation 4 into optimizer steps per epoch.',
  ),
  'dropout-batchnorm': cardSet(
    'Dropout and BatchNorm solve different training problems: over-reliance on units and unstable activation scale.',
    'BatchNorm recenters and rescales a batch; dropout randomly removes units during training so paths cannot co-adapt too easily.',
    'The math normalizes with biased batch variance, stores unbiased variance in running state, and inverted dropout inflates variance by p/(1-p) E[x^2].',
    'Manipulate batch statistics, dropout rate, activation mean, batch size, and layer order to measure the train/eval variance shift.',
    'Mistake to avoid: mean preservation is not distribution preservation; dropout before BatchNorm contaminates running variance.',
    'Check understanding by predicting eval variance for p=0.5 dropout before BatchNorm.',
  ),
  'gradient-problems': cardSet(
    'Gradient problems are a spectrum problem: mean gain 1 with spread still explodes one direction and vanishes another.',
    'At L=100, gains 1.02 and 0.98 give singular values 7.24 and 0.13; residual forward variance adds while expected squared gradient norm multiplies.',
    'The math is the singular spectrum of the Jacobian product, plus E[clip(g)] not equal to clip(E[g]).',
    'Manipulate depth, gain spread and branch variance; price clipping bias, fp16 range, noise scale and checkpointing.',
    'Mistake to avoid: clipping preserves each sample direction but biases the expected update toward frequent small gradients.',
    'Check understanding by predicting the condition number when every layer has mean gain exactly 1.',
  ),
  'layer-normalization': cardSet(
    'LayerNorm solves the problem of token features drifting to unstable scales inside deep networks.',
    'Normalize across one token vector, then let learned gamma and beta restore useful scale and shift.',
    'The math subtracts the feature mean, divides by feature standard deviation, then applies an affine transform.',
    'Manipulate token case, gamma, beta, branch strength, and pre/post placement to inspect residual stability.',
    'Mistake to avoid: LayerNorm is not BatchNorm; it does not need statistics from other examples in the batch.',
    'Check understanding by predicting whether a shifted token keeps its large mean after normalization.',
  ),
  relu: cardSet(
    'ReLU solves the activation problem by cutting space into flat linear regions while passing positive signal unchanged.',
    'Positive inputs go through unchanged; negative inputs are shut off, so one layer of n units carves at most 1+n+n(n-1)/2 regions in 2-D.',
    'The math is f(x)=max(0,x): slope 1 active, 0 blocked, output mean 1/sqrt(2*pi) for standard normal input, and E[ReLU(z)^2]=Var(z)/2.',
    'Manipulate units, bias and gain: count grid patterns against the region bound, kill units by shifting bias, and watch gain sqrt(2) hold signal power steady.',
    'Mistake to avoid: inactive on most examples is not dead; dead means max z <= 0 over the whole dataset, and shifting the data can revive it.',
    'Check understanding by predicting whether gain 1 or gain sqrt(2) preserves E[x^2] through twenty ReLU layers.',
  ),
  'leaky-relu': cardSet(
    'Leaky ReLU rents a slow exit from the dead zone: negative slope alpha revives units in roughly 1/alpha steps.',
    'Positive values pass through; negative values keep sign scaled by alpha, so depth multiplies alpha^L and alpha=1 collapses to a linear unit.',
    'The math is f(z)=max(alpha z,z): mean (1-alpha)/sqrt(2*pi), E[f(z)^2]=(1+alpha^2)/2, init gain sqrt(2/(1+alpha^2)).',
    'Manipulate alpha to watch revival steps, output mean, init gain and the eight-layer negative path move together.',
    'Mistake to avoid: nonzero slope is not fast revival or healthy depth; alpha=0.01 took 121 steps here and retains 1e-16 over eight negative layers.',
    'Check understanding by predicting revival order for alpha 0.01, 0.1 and 0.3 before reading the table.',
  ),
  lstm: cardSet(
    'LSTMs solve the problem of carrying useful sequence context across many time steps without rewriting memory at every step.',
    'A gated cell state is the long path; hidden state is the exposed output that the next step and downstream layers can read.',
    'The math uses forget, input, and output gates to keep old memory, write candidate content, and reveal a hidden state.',
    'Manipulate gate values across two time steps and predict whether cell memory is preserved, overwritten, or hidden.',
    'Mistake to avoid: the cell state is not lossless — forget gates below 1 decay memory exponentially, truncated BPTT zeroes long dependencies, and exposure bias compounds at generation.',
    'Check understanding by tracing which gate changed cell state versus hidden output on a single step.',
  ),
  conv2d: cardSet(
    'Conv2D solves the problem of detecting local spatial patterns with a small reusable set of weights.',
    'Slide the same kernel across the input; each stop asks whether the local patch matches the learned pattern.',
    'The math sums input-window values times aligned kernel weights for each output location.',
    'Manipulate stride, padding, and kernel type to see how shape and local responses change.',
    'Mistake to avoid: convolution is shift-equivariant, not invariant, and stride or zero padding break even that — a one-pixel shift at stride 2 changes responses instead of moving them.',
    'Check understanding by computing one output cell from its highlighted 3x3 input window.',
  ),
  'conv-relu': cardSet(
    'Conv + ReLU solves the problem of turning local image patterns into sparse positive feature maps.',
    'The convolution filter gives signed evidence; ReLU keeps positive detections and blocks negative responses.',
    'The math applies a kernel and bias first, then a = max(0, z) for each output location.',
    'Manipulate filter choice, bias, and input contrast to see which feature responses survive.',
    'Mistake to avoid: ReLU does not create the feature map; it gates the pre-activation made by convolution — and a paired ±filter recovers both polarities only at zero bias, since a shared negative bias opens a dead zone where both channels are silent.',
    'Check understanding by predicting which cells will become zero before reading the activation map.',
  ),
  'max-pooling': cardSet(
    'Max pooling solves the problem of shrinking feature maps while keeping the strongest local detections.',
    'Each pooling window asks which activation shouts loudest, then passes only that value onward.',
    'The math takes a maximum over each k by k window, with stride deciding where the next window starts.',
    'Manipulate pool size, stride, and feature-map pattern to trace which input coordinate creates each output cell.',
    'Mistake to avoid: pooling tolerance depends on phase against the window grid — a one-pixel shift crossing a boundary jumps output cells, and the maximum of zero-mean noise is biased positive.',
    'Check understanding by predicting one pooled output from its highlighted input window.',
  ),
  'computation-graph-backprop': cardSet(
    'Backpropagation solves the problem of assigning blame to each parameter in a nested computation.',
    'The forward graph stores local operations; the backward pass reuses them in reverse, summing at every fan-out.',
    'The math is reverse-mode differentiation: one vector-Jacobian product per node, accumulated over every use of a value, broadcast axes included.',
    'Manipulate x, w, b, target, or learning rate and predict the next loss before updating.',
    'Mistake to avoid: backprop is not just multiplying backward — shared parameters, broadcasts and branches add contributions, and stop-gradient makes value and gradient disagree on purpose.',
    'Check understanding by explaining why reverse mode needs one pass for a scalar loss but forward mode wins with few inputs and many outputs.',
  ),
  tokenization: cardSet(
    'Tokenization solves the problem of turning raw text into units a model can index and embed.',
    'The tokenizer decides what the model sees: characters, words, or reusable subword pieces.',
    'The math is mostly discrete mapping from text spans to token ids before vectors enter the model.',
    'Manipulate the input phrase and compare how character, word, BPE, or WordPiece splits change length.',
    'Mistake to avoid: tokens are not the same as words, especially for rare words and punctuation.',
    'Check understanding by predicting which part of a rare word becomes a shared subword.',
  ),
  embeddings: cardSet(
    'Embeddings solve the problem of representing discrete items as vectors that can be compared and transformed.',
    'Nearby vectors often share learned behavior, but the geometry comes from data and objectives.',
    'The math stores each item as a dense vector in R^d and compares vectors with distance or similarity.',
    'Manipulate one vector or query and observe which neighbors become closest.',
    'Mistake to avoid: embedding distance is learned correlation, not guaranteed semantic truth.',
    'Check understanding by explaining why two similar words can still differ along one direction.',
  ),
  'cosine-similarity': cardSet(
    'Cosine similarity solves the problem of comparing vector direction without letting vector length dominate the score.',
    'Two vectors are similar when they point the same way, even if one has a larger magnitude.',
    'The math divides the dot product by both vector norms, producing 1 for same direction, 0 for perpendicular, and -1 for opposite direction.',
    'Move the vectors or edit the search query, then predict which candidate should rank highest before reading the score.',
    'Mistake to avoid: cosine 0.8 is not universally similar; random cosines concentrate with sd 1/sqrt(d) and a shared component inflates every score, so thresholds need calibration per corpus.',
    'Check understanding by explaining why scaling one nonzero vector alone does not change its cosine similarity, and why mean centering restores the relevant-distractor gap.',
  ),
  pca: cardSet(
    'PCA solves the problem of compressing numeric data while preserving the largest directions of variation.',
    'Imagine rotating the axes until the first axis catches the longest shadow cast by the point cloud.',
    'The math centers X, forms a covariance matrix, and keeps eigenvectors with the largest eigenvalues.',
    'Manipulate correlation, noise, and component count to see how projection changes reconstruction.',
    'Mistake to avoid: PCA does not use labels, so high variance is not automatically predictive signal.',
    'Check understanding by explaining why the blue PC1 axis changes when the cloud rotates.',
  ),
  'spectral-clustering': cardSet(
    'Spectral clustering embeds points by the smallest eigenvectors of a graph Laplacian, turning communities into blobs that k-means can split.',
    'Think of cutting a net: clusters are regions joined by many strong threads and separated by few weak ones, whatever shape they make in space.',
    'Affinity decays with squared distance over 2 sigma squared; the normalized Laplacian is I minus D^-1/2 W D^-1/2; NJW row-normalises the eigenvector embedding onto the unit sphere.',
    'Move sigma, k and the kNN count on moons, rings and blobs, watching ARI against k-means and DBSCAN, the spectrum, components and the eigengap suggestion.',
    'Mistake to avoid: trusting a default sigma across scales, or reading many near-zero eigenvalues as many clusters instead of a fragmented graph.',
    'Check understanding by predicting components and ARI on rings at sigma 0.04 versus 0.15 versus 1 before moving the slider.',
  ),
  'anomaly-detection': cardSet(
    'Anomaly detection ranks points by unusualness; whether the alerts are mostly true depends on prevalence, anomaly type, threshold budget and training contamination.',
    'Think of a smoke alarm in a building that almost never burns: even a good alarm mostly cries wolf when fires are rare enough.',
    'Precision is p times TPR over p times TPR plus (1-p) times FPR; isolation forest scores 2 to the minus average path length over c(psi); Mahalanobis measures distance in covariance units.',
    'Move prevalence, scorer, anomaly type, alert budget and contamination, watching AUC stay put while precision and catch rate move.',
    'Mistake to avoid: quoting AUC or balanced-test precision for a rare-event alert stream, where AUC 0.997 here is precision 0.085 at 0.1% prevalence.',
    'Check understanding by predicting true and false alerts per 10,000 at 5% versus 0.1% prevalence before changing the control.',
  ),
  dbscan: cardSet(
    'DBSCAN groups points by density: core points seed clusters, chains of core points grow them, and sparse points are noise.',
    'Think flood fill through crowded ground: where points are packed within eps of each other the cluster spreads, and where they thin out it stops.',
    'A point is core when at least minPts points (itself included) lie within eps; clusters are maximal density-connected sets plus border points, scored here by ARI against planted labels.',
    'Move eps and minPts across moons, blobs and varying-density data and watch fragmentation, chaining merges and noise share trade against ARI.',
    'Mistake to avoid: eps is a chosen density prior with units, not a discovered truth; one bridge merges clusters and varying density defeats every single eps.',
    'Check understanding by predicting what raising eps does to a sparse cluster next to a dense one, and why no value fixes both.',
  ),
  'contrastive-learning': cardSet(
    'Contrastive learning trains embeddings by picking the augmented view of the same item out of a batch of negatives.',
    'Think of a line-up: the positive view must be identifiable against every other item, so augmentation decides what identity means.',
    'InfoNCE is cross-entropy over cosine similarities divided by temperature; alignment pulls positives together, uniformity spreads the sphere, and same-class negatives floor the loss.',
    'Drag augmentation strength from identical views to destroyed label, then remove the negatives and watch uniformity and rank collapse.',
    'Mistake to avoid: reading a plateaued loss as bad embeddings — false negatives and batch size move the floor; judge by held-out probe accuracy.',
    'Check understanding by predicting probe accuracy at strength 0, 1 and 2 before dragging there.',
  ),
  'state-space-models': cardSet(
    'A state-space model compresses history into a fixed state per channel; Mamba makes the step size Delta depend on the input so content gates memory.',
    'Think of a notebook with N lines per channel: small Delta means barely write and barely erase, large Delta means overwrite the page with the new token.',
    'Fixed Delta is a convolution with kernel C abar^j bbar; selective Delta breaks that equivalence, which is why Mamba trains with a parallel scan.',
    'Switch fixed to selective and watch recall error collapse, then shrink N until exact copy fails.',
    'Mistake to avoid: treating the state as a lossless KV cache — copy capacity is capped by state dimension and arbitrary exact recall is not guaranteed.',
    'Check understanding by predicting recall when the marker moves but input values stay identical, in both modes.',
  ),
  'graph-neural-networks': cardSet(
    'A graph neural network updates each node by aggregating neighbour embeddings; stacking layers widens the receptive field one hop at a time.',
    'Think of gossip: each round everyone averages what neighbours believe, until the whole graph agrees and nobody remembers who started where.',
    'GCN weights by degree, GAT by feature agreement, GraphSAGE by a sampled subset; repeated averaging drives Dirichlet energy to zero and embeddings to rank one.',
    'Drag depth on planted communities and watch accuracy, energy and effective rank collapse together, then buy identity back with residual teleport.',
    'Mistake to avoid: reading deep-GNN failure as underfitting — oversmoothing, oversquashing and the WL ceiling are aggregation limits no training removes.',
    'Check understanding by predicting layer-1 accuracy when every neighbour has the opposite label, and what attention changes.',
  ),
  'em-gaussian-mixtures': cardSet(
    'A Gaussian mixture models data as weighted elliptical components; EM alternates soft responsibilities with weighted maximum-likelihood updates.',
    'Think of each point splitting its vote between overlapping spotlights, and each spotlight moving to the centre of the votes it received.',
    'The E-step computes responsibilities from weight times density; the M-step is weighted MLE, and exact EM never decreases observed-data log-likelihood.',
    'Move covariance type, component count, initialisation and regularisation across planted mixtures and watch ARI, likelihood and BIC move together.',
    'Mistake to avoid: monotone likelihood is not a good clustering — identical means converge to the k=1 fit and a component on duplicates sends likelihood to infinity without a variance floor.',
    'Check understanding by predicting what spherical covariance and BIC do on elongated components, and why.',
  ),
  'gaussian-processes': cardSet(
    'A Gaussian process is Bayes over functions: a kernel prior plus observations gives a posterior mean and a distance-aware sd at every input.',
    'Think of each observation pinning a flexible sheet; near pins the sheet is certain, far away it relaxes back to the prior.',
    'The math conditions a joint Gaussian exactly via Cholesky: mean is a kernel-weighted blend, variance reverts to signal variance far from data, and marginal likelihood scores the lengthscale.',
    'Move lengthscale, noise and kernel and watch RMSE, 95% coverage, marginal likelihood and the EI-chosen next point move together.',
    'Mistake to avoid: coverage of 100% from a huge band is ignorance, not calibration; a too-large lengthscale is narrow and wrong, and misspecified BO can lose to random search.',
    'Check understanding by predicting what happens to coverage, RMSE and BO regret when the lengthscale grows far past the marginal-likelihood peak.',
  ),
  'mcmc': cardSet(
    'MCMC draws dependent samples from a posterior known only up to a constant, using acceptance rules that make the target the chain stationary distribution.',
    'Think of a wanderer who accepts every step uphill and some steps downhill, spending time in each region in proportion to its posterior mass — if the wandering mixes.',
    'The math prices dependence: ESS converts correlated draws into independent equivalents, R-hat compares dispersed chains, and mode switches bound how well mixture weights are estimated.',
    'Move proposal sd and sampler and watch acceptance, ESS, right-mode share against the true 50 percent, and the trace together.',
    'Mistake to avoid: high acceptance and R-hat near one from same-side starts can hide a missed mode; Gibbs accepts everything while correlation destroys ESS.',
    'Check understanding by predicting acceptance, switches and ESS at proposal sd 0.15 versus 3 before moving the slider.',
  ),
  'kalman-filter': cardSet(
    'A Kalman filter tracks a hidden state through noisy observations when dynamics and noise are linear and Gaussian, carrying a mean and covariance that update exactly each step.',
    'Think of a navigator alternating dead reckoning with fixes: prediction drifts and uncertainty grows, each fix pulls the estimate by a gain set by which source is currently more trustworthy.',
    'The math prices the variance ratio: steady gain depends only on Q/R, scaling both leaves estimates unchanged and rescales the band, and standardized innovations are white only when Q and R are right.',
    'Drag assumed Q and R across orders of magnitude and watch RMSE, band coverage and innovation autocorrelation move together, then open an observation gap.',
    'Mistake to avoid: gain near 1 copies observation noise, a 3-sigma gate can lock out the truth after one accepted outlier, and the smoother margin uses future data.',
    'Check understanding by predicting coverage and innovation correlation when assumed Q drops tenfold, before moving the slider.',
  ),
  'hidden-markov-models': cardSet(
    'A hidden Markov model tracks a discrete hidden state through noisy symbols: forward-backward gives exact filtered and smoothed marginals, Viterbi the best joint path, Baum-Welch the parameters.',
    'Think of hearing muffled weather reports from a regime that mostly persists: each symbol votes, persistence pools the votes, and hindsight revises earlier guesses.',
    'The math separates three questions: filtering conditions on the past, smoothing on everything, Viterbi maximises joint path probability, so the best path need not contain the best per-step guesses.',
    'Drag emission match and stickiness and watch smoothed, filtered and Viterbi accuracy plus their disagreement move together against planted truth.',
    'Mistake to avoid: reporting Viterbi as per-step most likely states, comparing fitted state labels across runs without alignment, and trusting dwell shapes the geometric law cannot bend.',
    'Check understanding by predicting disagreement and smoothed accuracy when emission match drops toward one third, before moving the slider.',
  ),
  'particle-filters': cardSet(
    'A particle filter carries the posterior as weighted samples: propagate through the dynamics, weight by the sensor likelihood, resample when ESS collapses.',
    'Think of a crowd of guesses about where you are: each step everyone walks by the motion model, guesses the sensor dislikes fade, and the survivors clone themselves.',
    'Exact grid referee on a magnitude-sensor double well: posterior stays 50/50 between wells, yet N = 50 loses a well in 25/40 seeds, ESS without resampling falls to about 1 by step 9, and proposal choice prices mean ESS at 85 bootstrap, 102 auxiliary, 140 optimal.',
    'Drag particles, assumed sensor sd and the resample threshold and watch the tick row go one colour while the exact curve keeps both modes.',
    'Mistake to avoid: reading a tight cloud as certainty, shipping multinomial resampling, and proposing from the dynamics when the sensor is precise.',
    'Check understanding by predicting mode-loss rate and ESS when particles halve or the sensor sharpens, before moving the slider.',
  ),
  'conditional-random-fields': cardSet(
    'A linear-chain CRF scores whole label sequences, emission fit plus transition fit, and normalises once over every sequence, so BIO validity is priced into decoding instead of hoped for per token.',
    'Think of grading whole sentences rather than words: a labelling wins or loses as one object, and "I-PER after B-LOC" is a sequence that should never win.',
    'Exact seeded toy: independent argmax emits invalid BIO in 68.3% of sequences, marginal decoding 2.8%, Viterbi 0.0%; marginal wins token accuracy 89.7% to 88.9% while Viterbi wins exact match 56.3% to 52.5%.',
    'Sweep the transition weight and switch decoders on the lattice: at x0 Viterbi degenerates to independent argmax, at x2.5 structure drowns the emissions and accuracy collapses.',
    'Mistake to avoid: fixing invalid output with marginal decoding, which averages incompatible worlds, and treating a soft transition penalty as a validity guarantee instead of masking.',
    'Check understanding by predicting which decoder wins token accuracy, exact match and validity before switching, and why the marginal at "with" favours I-PER.',
  ),
  'tsne-umap': cardSet(
    't-SNE and UMAP embed high-dimensional points in 2-D by matching neighbour probabilities, not distances: perplexity or n_neighbors sets how local the matching is.',
    'Think of seating guests so each person sits near their closest friends; where whole tables end up relative to each other is mostly arbitrary.',
    'The math calibrates per-point bandwidths by entropy, then minimises KL or cross-entropy against a heavy-tailed low-dimensional similarity; trustworthiness prices false neighbours by their original rank.',
    'Move perplexity, method, dataset and seed and watch trustworthiness, silhouette and the picture together, including the pure-noise data.',
    'Mistake to avoid: reading cluster gaps, areas or densities off the plot, or trusting clumps that pure noise also produces.',
    'Check understanding by predicting silhouette and trustworthiness at perplexity 2 versus 60 before moving the slider.',
  ),
  'hyperparameter-search': cardSet(
    'Hyperparameter search spends a trial budget on configurations whose true quality is unknown, then selects a winner using noisy validation scores.',
    'Think of prospecting: a grid drills a fixed lattice including barren ground, random drills everywhere at once, Bayesian optimisation drills where the map looks promising, and the assay office overstates whichever core it picks as best.',
    'Hit probability is 1-(1-q)^n for iid trials; a grid of levels^dims trials tries only levels distinct values per dimension; GP-EI picks the point of maximum expected improvement under a GP surrogate; successive halving keeps the top 1/eta at each budget rung.',
    'Move trials, validation noise, dimensions and eta, watching grid vs random best, BO regret against paired random, halving cost and elimination, and reported versus held-out winner scores.',
    'Mistake to avoid: believing the best validation score after many trials, or that BO always beats random; noise plus a misspecified lengthscale makes BO lose outright here.',
    'Check understanding by predicting reported and held-out scores at 10 versus 1000 configs before moving the noise slider.',
  ),
  'active-learning': cardSet(
    'Active learning chooses which unlabelled pool points to label next, spending a label budget where the model is most uncertain instead of at random.',
    'Think of a student choosing practice questions: boundary cases teach more per question than easy ones, but a student who only practises weird edge cases, or grades themselves on the questions they picked, fools themselves.',
    'Margin sampling queries the probability closest to one half (identical ranking to binary entropy); BALD queries maximal disagreement between plausible models; batch rules add a diversity bonus against redundancy.',
    'Move budget, outlier share, batch size and seed size and watch label efficiency, outlier share and queried-set accuracy together.',
    'Mistake to avoid: trusting epistemic acquisition near outliers, evaluating on queried labels, or assuming batch top-uncertain points are independent information.',
    'Check understanding by predicting which strategy ends ahead at 8% outliers, and why, before moving the slider.',
  ),
  'meta-learning': cardSet(
    'Meta-learning optimises query loss after support adaptation over a task distribution: MAML differentiates through the inner loop, FOMAML drops the Hessian factor, Reptile moves the init toward adapted points, and prototypical networks rebuild class means per episode under a learned metric.',
    'Think of the init as where you start and the inner rates or metric as how you move; they are separate artefacts and fail separately.',
    'Seeded sinusoid tasks, paired streams: pooled, MAML, FOMAML and Reptile all reach true MSE 0.660-0.663 after 5 steps against zero init 0.951, while meta-learned per-coordinate inner rates reach 0.022 and one step beats five scalar steps.',
    'Switch method, steps and task family on the bench: shifted phase makes every scalar init worse than zero, learned rates recover, and leaked prototypes lift 1-shot accuracy 0.519 to 0.928.',
    'Mistake to avoid: crediting the init for what the update rule earned, and reporting query numbers from episodes where query points touched adaptation.',
    'Check understanding by predicting which basis coordinates get large learned inner rates, and whether the init or the rates survive a task shift.',
  ),
  'in-context-learning': cardSet(
    'In-context learning changes behaviour from demonstrations in the prompt with frozen weights: the forward pass computes the lesson and stores it in activations.',
    'Think of an exam with worked examples on the cover sheet: you adapt to the question type without rewriting the textbook, and the adaptation leaves when the sheet does.',
    'Constructed linear attention equals one gradient-descent step exactly; exact Bayes over planted tasks concentrates the posterior with shots and predicts by mixture.',
    'Move shots, flipped-label share and recency weight and watch exact MSE, posterior mass and order sensitivity together.',
    'Mistake to avoid: claiming demonstrations update weights, that scrambled labels must destroy everything, or that prompt-order effects are compatible with exact Bayesian updating.',
    'Check understanding by predicting random-label MSE against zero-shot and clean before moving the slider.',
  ),
  'k-means': cardSet(
    'K-means groups unlabeled points around a chosen number of centroids, assuming round, similarly sized clusters.',
    'Each centroid acts like a magnet; points join the nearest one, then the magnet moves to the group average.',
    'The math minimizes within-cluster squared distance by alternating assignment and centroid update steps; the boundary between two centroids is always their perpendicular bisector, whatever the spreads.',
    'Manipulate k, iterations and the noise-axis scale; compare recovery (ARI) on equal, unequal and elongated seeded mixtures.',
    'Mistake to avoid: converged, balanced clusters and a falling inertia curve also happen on elongated strips and on a single Gaussian with no structure.',
    'Check understanding by predicting what happens to recovery when a pure-noise feature is scaled up past the signal.',
  ),
  'attention-mechanism': cardSet(
    'Multi-head attention solves the problem of retrieving several relations at once, which one convex mix cannot do.',
    'Heads split the width; they do not multiply it. Each head mixes in its own slice, then concat and the output projection recombine them.',
    'The math keeps parameters at 4d² for any head count at fixed width, while head dim d/h caps each score matrix rank.',
    'Sweep the planted score gap and watch two heads reach [1, 1] where one head is stuck at [0.5, 0.5]; ablate duplicate and unique heads.',
    'Mistake to avoid: similar attention patterns do not make a head free to prune — ablation moves the output by its full contribution.',
    'Check understanding by predicting parameter count when heads double at fixed width, and what compensation makes duplicate removal exact.',
  ),
  'self-attention': cardSet(
    'Self-attention solves the problem of letting every token build context from the same sequence.',
    'Each token creates its own query, then mixes value information from other positions.',
    'The math uses softmax(QK^T / sqrt(d_k))V so dot-product scale does not overwhelm softmax.',
    'Manipulate one token vector and inspect which row of attention weights changes.',
    'Mistake to avoid: self-attention recomputes mixtures for each sequence, not a fixed lookup table.',
    'Check understanding by explaining one row of weights and the context vector it creates.',
  ),
  'attention-masks': cardSet(
    'Attention masks solve the problem of enforcing which tokens are legally visible before attention weights are formed.',
    'A mask is a gate on the score matrix: keep allowed pairs, and only -infinity (or an underflowing finite bias) makes blocked probability exactly zero.',
    'The math adds M to scaled scores before softmax, where blocked cells receive a very negative value.',
    'Manipulate mask type, window size, [PAD] tokens and query row to compare causal, sliding-window, padding, bidirectional, and cross-attention visibility; drag the blocked score to see leaked softmax mass.',
    'Mistake to avoid: a mask saves no dense compute and a finite bias leaks sigmoid(gap+bias); left padding leaks pad mass without a padding mask.',
    'Check understanding by predicting which keys a decoder query can read before revealing the selected row.',
  ),
  transformer: cardSet(
    'A transformer solves sequence modeling by stacking blocks that write into a shared residual stream.',
    'Attention moves information across positions; the MLP transforms each position alone; residuals preserve the stream and carry gradient.',
    'The math alternates token mixing and per-token transforms: encoder matrices are 4d² attention and 8d² MLP, so the MLP holds two thirds.',
    'Sweep depth and switch pre-norm, post-norm and no residual on one seeded stack to watch stream RMS, input cosine and first-layer gradient move.',
    'Mistake to avoid: attention is not most of the model — by parameters and short-context compute the MLP dominates.',
    'Check understanding by explaining why pre-norm stream RMS grows with depth while post-norm stays pinned at 1.',
  ),
  'transformer-architecture-families': cardSet(
    'Transformer architecture families solve the problem of matching a transformer stack to the way a task consumes and produces text.',
    'Encoder-only models read fixed inputs, decoder-only models generate from a prefix, and encoder-decoder models condition generation on a source.',
    'The math changes the attention mask and the accounting: n×n square, causal triangle, or m×n cross-attention rectangle; plain layers cost 12d² parameters, cross-attention decoder layers 16d².',
    'Manipulate layers, encoder/decoder split, width and source/target lengths to compare parameters, training targets, decode-step MACs and KV cache across BERT-style, GPT-style and T5-style families at one layer budget.',
    'Mistake to avoid: encoder-decoder is not automatically best for seq2seq and decoders do read prompts; family fit is an efficiency and inductive-bias trade, not inherent capability.',
    'Check understanding by choosing the family for classification, chat completion, and translation before revealing the examples.',
  ),
  'scaling-laws': cardSet(
    'A scaling law predicts final loss from parameters and tokens, so a fixed compute budget can be split before training starts.',
    'Think of a budget split between a bigger engine and more fuel: isoFLOP curves show every split that spends the same, and the valley is the best one.',
    'L(N,D) = E + A/N^alpha + B/D^beta with C = 6ND; the optimum equalises marginal loss reduction per FLOP, near 20 tokens per parameter under the refit coefficients.',
    'Drag the allocation along the isoFLOP curve, switch coefficient sets, then price inference volume into the same budget.',
    'Mistake to avoid: copying printed coefficients without checking the allocation they imply, and calling 20 tokens per parameter a law instead of a local fit.',
    'Check understanding by predicting which way the optimum moves when served tokens grow, and why repeated epochs cannot substitute forever.',
  ),
  'distributed-training': cardSet(
    'Distributed training splits one optimisation across GPUs along data, tensor, pipeline and expert axes, each buying memory or throughput with a different communication tax.',
    'Think of a workshop: replicate the whole bench per worker, shard the tool cabinet, split the assembly line into stations, or route each job to a specialist; each layout idles or shouts in its own way.',
    'Adam state is about 16 bytes per parameter; ring all-reduce moves 2(N-1)/N times the gradient bytes per GPU; the pipeline bubble is (p-1)/(m+p-1); compute is 6 x params x tokens.',
    'Drag model size, GPU count and bandwidth and watch ZeRO floors, all-reduce saturation and the bubble trade against compute.',
    'Mistake to avoid: assuming ZeRO-1 fits eventually, strong scaling keeps helping, or tensor parallelism can cross nodes; floors, saturation and per-layer collectives forbid all three.',
    'Check understanding by predicting efficiency when GPUs octuple at fixed batch versus octupled batch, before moving the slider.',
  ),
  'federated-learning': cardSet(
    'Federated learning trains on data that never leaves the clients: the server broadcasts a model, clients train locally, and only updates are averaged.',
    'Think of twenty clinics each refining a shared protocol on their own patients; the average protocol fits no clinic exactly, and the longer each clinic refines alone, the more the average is pulled by whoever shouts loudest.',
    'FedAvg averages sample-weighted local models after E local steps; drift is mean distance from broadcast to local model, and DP variants clip updates and add Gaussian noise before averaging.',
    'Sweep heterogeneity and local epochs, watching drift spokes and distance to the exact optimum, then switch on clipping, partial participation and a Byzantine client.',
    'Mistake to avoid: raising local epochs or rounds to fix a plateau that is fixed-point bias; under non-IID data E=20 settles further from the optimum than E=5.',
    'Check understanding by predicting final distance at E=1, 5 and 20 under heterogeneity 1 and under IID data.',
  ),
  'llm-training-objectives': cardSet(
    'LLM training objectives solve the problem of turning raw text, demonstrations, and preferences into different learning signals.',
    'Pretraining teaches prediction, supervised fine-tuning teaches response format, and preference optimization teaches chosen-over-rejected behavior.',
    'The math is usually log-probability loss, but the target changes from next token to masked token to reference answer or preferred answer.',
    'Train CLM and MLM softmax tables on a known Markov chain and compare target counts, held-out loss and exact entropy floors; sweep mask rate and label smoothing.',
    'Mistake to avoid: alignment objectives do not simply add factual knowledge; they mostly change how the model responds.',
    'Check understanding by matching continuation, instruction following, and preference shaping to the right objective.',
  ),
  'transformer-token-generation': cardSet(
    'Token generation turns a trained transformer into text one decision at a time, and each decision pays full price: all weights and the whole KV cache re-read for one token.',
    'Prefill processes the prompt in parallel and emits the first token; each decode step then runs one row, attends over the cached context, samples from the logits and appends — errors included, since nothing is taken back.',
    'The math: causal pairs P(P+1)/2 in prefill plus a growing row per decode step; clean-run probability q^n; EOS length geometric with cap truncation (1-e)^cap; decode intensity about batch-size FLOP/byte.',
    'Step the loop, then check the audit plate: cache pair ratio, bandwidth floor, compounding, EOS versus cap, eviction and padding waste, all computed from stated sizes.',
    'Mistake to avoid: a length-cap stop is a truncation, not a finished answer; and slow typing is decode bandwidth, not the sampler.',
    'Check understanding by pricing a 1,000-token prompt plus 100 generated tokens with and without the cache, and by explaining why 99% per-token reliability still fails half of 70-token runs.',
  ),
  'kv-cache': cardSet(
    'KV cache solves one-token-at-a-time generation reprojecting every old token at every step: cached decoding is exactly the same computation, not an approximation.',
    'Causal attention means an old token\'s K/V never change as new tokens arrive, so each step appends one K/V pair per layer and re-reads the whole cache; batching amortises weight reads, nothing amortises cache reads.',
    'The math: bytes = batch x tokens x layers x 2(K,V) x KV heads x head dim x dtype bytes, re-read in full each decode step, so intensity falls as context grows.',
    'Manipulate decode step, KV heads, window and dtype, then check the measured plates: exact equivalence, prefix invalidation, bandwidth crossover, eviction and int8 damage.',
    'Mistake to avoid: the cache does not skip attention or make decode constant-cost; and prefix reuse is exact only for an identical prefix — one edited token invalidates deeper-layer entries downstream.',
    'Check understanding by explaining why a position-reset bug changes logits while correct caching changes nothing, and why eviction error tracks dropped attention mass.',
  ),
  'grouped-query-attention': cardSet(
    'Grouped-query attention solves KV cache storage and read bandwidth growing with every query head, without collapsing to one shared KV head as in MQA.',
    'Query heads stay distinct and numerous; groups of them share one key/value head, so only W_K, W_V and the cache shrink.',
    'The math: cache bytes scale with KV heads, projection parameters fall from 4d^2 toward 2d^2, but decode attention MACs and softmax elements are unchanged because every query head still scores every position.',
    'Manipulate query heads, KV heads, context and head dim, then check measured conversion pooling: exact when grouped heads agree, costly when they diverge.',
    'Mistake to avoid: materialising repeat_interleave expansion restores the full MHA cache payload; the saving needs a kernel that broadcasts the shared head.',
    'Check understanding by predicting cache, parameter and MAC ratios when KV heads quarter, and why plain repeat pairs heads wrongly.',
  ),
  'flash-attention': cardSet(
    'FlashAttention solves exact attention being memory-bound: the unfused kernel writes and re-reads an N x N score matrix in HBM, at arithmetic intensity far below the hardware ridge.',
    'It streams key/value tiles through SRAM past a resident query tile, keeping per-row running max, denominator and fp32 output accumulator (online softmax), and stores only the output plus one log-sum-exp per row.',
    'The math is unchanged dense attention, 4N^2d FLOPs; HBM traffic falls by about 2*tile/d because K and V are re-read once per query block instead of scores making four HBM passes.',
    'Manipulate sequence length, head dimension and query tile height to measure traffic ratio, SRAM fit, causal tiles skipped and backward recompute cost.',
    'Mistake to avoid: it is not sparse, approximate or linear-time; causal skipping is the mask reducing work, and short sequences or single-row decode gain little.',
    'Check understanding by explaining why backward recomputes scores (+1/6 FLOPs) instead of storing probabilities, and why tile height is bounded by SRAM.',
  ),
  'positional-encoding': cardSet(
    'Positional encoding solves the problem of self-attention being permutation-equivariant: without it, shuffling tokens shuffles outputs identically and word order is invisible.',
    'Sinusoidal pairs are clocks at geometrically spaced rates; their dot product depends only on offset, while learned tables have no row past the trained length and ALiBi penalises score by distance instead of adding a vector.',
    'The math: PE(pos, 2i) = sin(pos·θᵢ), PE(pos, 2i+1) = cos(pos·θᵢ), θᵢ = 10000^(−2i/d), so PE(m)·PE(n) = Σᵢ cos((m−n)θᵢ) and the norm is √(d/2) at every position.',
    'Manipulate dimension, trained length, score noise and head count to measure retrieval past the trained length and compare interpolation against NTK-aware scaling.',
    'Mistake to avoid: a formula defined at any position does not extrapolate for free; slow pairs enter unseen angles and softmax mass dilutes as length grows.',
    'Check understanding by explaining why position interpolation blurs neighbours while NTK-aware scaling leaves the fastest pair untouched.',
  ),
  rope: cardSet(
    'RoPE gives attention scores relative-position information by rotating query and key pairs, each pair at its own frequency.',
    'Pair i rotates by position × base^(−2i/d); the dot product then depends only on the offset m − n, and norms are preserved.',
    'Wavelengths run from 6.3 positions to 2π·base^((d−2)/d) — 54,410 at d = 128, base 10,000 — so 14 of 64 pairs never complete a turn in an 8k context.',
    'Move context, extension scale and rotary share: PI spends neighbour resolution, NTK stretches slow pairs, YaRN interpolates by turns-in-training.',
    'Mistake to avoid: interleaved and half-split pairing are the same model only after permuting Q/K projection rows; angles and inv_freq need fp32 at long context.',
    'Check understanding by predicting the score after shifting query and key together, then compute what each scaling method spends to reach a longer context.',
  ),
  'residual-stream': cardSet(
    'The residual stream is a sum of writes, and a sum has interference: more features than dimensions can share it only while they stay sparse.',
    'Attention and MLP blocks add vector writes into the current token representation; later layers read, steer or cancel what earlier ones wrote.',
    'Superposition interference variance is ratio × sparsity (0.28 sd at 8× features, 1% active); direct logit attribution sums exactly only with the final norm frozen — naive per-component normalization gives 8.00 against a true logit of 3.74.',
    'Move width, feature ratio and outlier size: widening at fixed ratio does not reduce interference, and one size-50 dimension holds 71% of variance and compresses every ordinary dimension to 0.54 after LayerNorm.',
    'Mistake to avoid: stream magnitude past the final norm is not information — LN(10x) = LN(x) and LN(x + 10) = LN(x); a write matters relative to the grown stream.',
    'Check understanding by explaining why attribution needs the norm frozen, and why zero ablation confounds missing information with norm shock (10 → 8 vs 8.94 for mean ablation).',
  ),
  'sampling-strategies': cardSet(
    'Sampling strategies solve the problem of choosing one useful continuation from a probability distribution.',
    'Greedy and beam search lean deterministic; temperature, top-k, and top-p keep controlled uncertainty for more varied output.',
    'The math rescales logits with temperature, filters candidates by rank or cumulative probability, then samples or maximizes sequence score.',
    'Manipulate temperature, top-k, top-p, and beam width to see which tokens or paths remain eligible.',
    'Mistake to avoid: decoding settings do not retrain the model; they only change how inference chooses from existing probabilities.',
    'Check understanding by picking settings for factual QA, brainstorming, and translation before comparing the candidate set.',
  ),
  'fine-tuning': cardSet(
    'Fine-tuning methods solve the problem of changing a pretrained model behavior using a smaller task-specific signal.',
    'Full fine-tuning changes many weights, LoRA learns small adapter updates, SFT imitates demonstrations, and preference tuning compares answers.',
    'The math can be a low-rank weight update W plus BA or a preference objective that raises chosen answers over rejected answers.',
    'Manipulate adapter rank, quantization, data quality, and preference margin to compare memory and behavior tradeoffs.',
    'Mistake to avoid: fine-tuning is not retrieval and it is not one fixed method; the data signal decides what behavior can improve.',
    'Check understanding by matching limited GPU memory, demonstration data, and preference pairs to the right method.',
  ),
  'frontier-llm-architecture-overview': cardSet(
    'Total, active and cached are three different numbers, and frontier architectures trade them against each other.',
    'Rebuild each disclosed model from its published config: embeddings, attention, dense MLP and experts sum to the reported total within rounding.',
    'Active share runs from 100% for a dense 32B to 5.6% for DeepSeek-V3, while KV bytes per token are set by the attention layout, not by model size.',
    'Move context and precision in the calculator and watch decode traffic flip from weight reads to cache reads.',
    'Mistake to avoid: quoting a closed model\'s parameter count. No config is published, so the honest entry is undisclosed.',
    'Check a new model announcement yourself: compute total, active (and its convention), KV per token, and whether a config exists.',
  ),
  moe: cardSet(
    'Mixture of Experts routes each token to a top-k subset of expert MLPs, so total parameters grow with expert count while active parameters per token stay near the dense budget.',
    'Think of a dispatch desk with a capacity limit per specialist: routing quality, load balance and overflow handling decide whether the extra capacity is usable.',
    'The core accounting is active = base + k * expert versus total = base + E * expert, with balance loss L_aux = E * sum f_e P_e.',
    'Move skew and bias correction gamma and watch dropped assignments fall from about a third to a few percent at fixed capacity.',
    'Mistake to avoid: sparse activation cuts FLOPs, not weight memory, and experts are soft partitions of token space rather than semantic departments.',
    'Diagnose a serving regression by separating routing collapse, token dropping, dead experts and all-to-all straggler effects.'
  ),
  entropy: cardSet(
    'Entropy is the expected code length floor for a source: H(P) = -sum p log2 p, and no lossless code averages below it.',
    'Think of Huffman lengths as rounding each ideal length -log2 p up to whole bits; block coding shares the rounding and approaches H.',
    'The core identities are H(P,Q) = H(P) + KL(P||Q), perplexity = 2^H, and I(X;Y) = H(Y) - H(Y|X).',
    'Try the almost-certain preset and watch Huffman average 1.05 bits against H of 0.24, then code pairs to claw redundancy back.',
    'Mistake to avoid: KL is not a distance and differential entropy is not a bit count; direction and units carry the meaning.',
    'Diagnose an entropy estimate by checking alphabet size against sample count before trusting the plug-in value.'
  ),
  'frontier-moe-systems': cardSet(
    'Frontier MoE systems scale model capacity by storing many experts but activating only a small subset for each token.',
    'Think of an MoE layer as a dispatch system: the router reads a token, sends it to selected experts, then blends their outputs.',
    'The core equation is MoE(x) = SharedExpert(x) + \\sum w_e Expert_e(x) over selected top-k experts.',
    'Send a batch of math, code, and general tokens through the router and watch which experts light up.',
    'Mistake to avoid: sparse active compute does not remove serving complexity; routing, load balance, and communication are now central.',
    'Check understanding by diagnosing whether poor behavior comes from routing collapse, dead experts, token dropping, or communication bottlenecks.'
  ),
  'multi-head-latent-attention': cardSet(
    'MLA caches one low-rank latent per token (512 numbers plus a 64-number RoPE key at DeepSeek scale) instead of keys and values for all 128 heads (32,768 numbers).',
    'GQA shares whole KV heads between query heads; MLA shares a compressed state and lets each head read it through its own up-projection, so heads stay distinct at a GQA-2.25 cache size.',
    'Absorption regroups the algebra: q dot (W_UK c) = (W_UK^T q) dot c, so decode attends to the latent directly and never rebuilds keys; RoPE on the content path would break the fold, hence the decoupled RoPE key.',
    'Resize the latent, sweep context length and GQA groups, and compare cache bytes against decode arithmetic for MHA, GQA, MQA and MLA.',
    'Mistake to avoid: MLA saves bytes read, not arithmetic — the absorbed attention core does about 4.25x MHA multiply-adds per decode step at DeepSeek scale.',
    'Explain why query compression (1536-wide) shrinks training activations but leaves the KV cache untouched.'
  ),
  'native-sparse-attention': cardSet(
    'Native Sparse Attention reduces how much context each query reads during long-context attention.',
    'Think of NSA as reading a map, shining a flashlight on important blocks, and keeping recent notes open.',
    'The core merge is z = gate_c z_c + gate_s z_s + gate_w z_w for compression, selection, and sliding-window outputs.',
    'Move sequence length, block sizes, selected blocks, local window, GQA group size, and gate mode to compare dense attention with NSA.',
    'Mistake to avoid: sparse attention is not automatically fast; scattered token reads can lose the hardware benefit.',
    'Check understanding by explaining why native training, blockwise selection, and shared GQA-group KV loads matter together.'
  ),
  'grpo-reasoning': cardSet(
    'GRPO replaces the critic with the group itself; which group statistic you divide by decides what estimator you actually run.',
    'Think of grading on a curve: leave-one-out grades against classmates only, GRPO also divides by how spread out the class was.',
    'Leave-one-out is exactly unbiased; the group mean is it shrunk by (G-1)/G; std division multiplies the expected gradient by a difficulty-dependent factor.',
    'Sweep success probability, group size and reward offset; compare exact bias and sd, zero-signal share, length aggregation and KL estimators.',
    'Mistake to avoid: a rare success with advantage +2.65 is not 2.65x the learning; unanimous groups teach nothing and the multiplier is an expectation over outcomes.',
    'Check understanding by explaining why G = 2 makes GRPO and leave-one-out identical, and why sequence-mean aggregation dilutes long wrong answers.'
  ),
  'dapo-reasoning-rl': cardSet(
    'DAPO makes GRPO-style reasoning RL train reliably at long chain-of-thought scale.',
    'Think of DAPO as a batch factory with quality control: keep useful comparisons, preserve exploration, grade token by token, and smooth length penalties.',
    'The objective uses group-relative advantages with separated clip bounds (epsilon_low=0.20, epsilon_high=0.28 in the paper), token-level aggregation, and no KL penalty.',
    'Move prompt success p, group size, clip bounds, response lengths, generation cap, cache, and selected length to see sampling cost, gradient-active regions, loss weights, and total length reward.',
    'Mistake to avoid: Dynamic Sampling is not free, and Clip-Higher only extends positive-advantage updates; neither creates contrast or guarantees exploration.',
    'Check understanding by explaining why Dynamic Sampling, Clip-Higher, Token-Level Loss, and Overlong Reward Shaping work together.'
  ),
  'coconut-latent-reasoning': cardSet(
    'Coconut separates reasoning from explanation by feeding hidden states back as continuous thoughts.',
    'Think of CoT as speaking each scratchpad step aloud and Coconut as taking silent vector scratchpad steps before answering.',
    'In language mode, hidden state goes through the LM head to a token; in latent mode, h_t becomes the next input embedding directly.',
    'Sweep depth, branching, signal, noise and capacity in the exact search toy and compare carried mass against greedy q^depth.',
    'Mistake to avoid: superposition alone does not beat greedy odds; without late evidence the correct leaf mass is exactly q^depth, and latent traces are not auditable.',
    'Explain why terminal evidence helps a latent frontier but not a committed CoT path, and why capacity truncation can drop the correct branch.'
  ),
  'reasoning-rlvr-grpo': cardSet(
    'Reasoning post-training teaches a model to produce, check, and improve multi-step solution traces rather than only imitate next-token text.',
    'Think of the model as trying several solution paths, receiving scores, and increasing the probability of paths that solve the problem cleanly.',
    'GRPO samples a group of responses, normalizes their rewards within the group, and uses those advantages to update the policy without a separate critic.',
    'Generate 8 candidate solutions, score correctness and format, then watch positive-advantage traces become more likely.',
    'Mistake to avoid: rewarding format or length too heavily can create polished but wrong reasoning (reward hacking) or overthinking.',
    'Check understanding by designing a reward that improves correctness without causing overthinking, language mixing, or reward hacking.'
  ),
  'tool-using-reasoning-models': cardSet(
    'Tool-using reasoning models solve tasks by interleaving internal reasoning with external actions such as search, Python, file reads, browser actions, or structured function calls. Reliability compounds: a chain of n dependent steps each succeeding with probability p succeeds with probability p^n.',
    'Read the system as a loop: think about what is missing, call a tool to reduce uncertainty, observe the result, then update the plan. Split failures into transient (explicit error, retryable) and silent (plausible but wrong, only a verifier catches it).',
    'Blind retries fix transient failures only and ship more wrong answers; a verifier converts silent failures into retries or abstentions. Systematic failures repeat identically and no retry count fixes them.',
    'Sweep steps, per-step success, retries, verifier catch rate and systematic share in the simulation lab, then run the permission trace with injection and approval scenarios.',
    'Mistake to avoid: tool output is not automatically true or safe; it must be checked for relevance, freshness, provenance, and permissions. Retrying a mutation without an idempotency key can duplicate its side effect.',
    'Check understanding by diagnosing whether a failure was transient, silent, systematic, injected, or a permission boundary, and which mechanism would actually fix it.'
  ),
  'long-context-frontier-models': cardSet(
    'Advertised context is capacity; effective context is measured retrieval at a depth, under a distractor load, for all required facts at once.',
    'Think maximum of many scores: lengthening the context raises the best distractor and splits softmax mass, so retrieval degrades even if per-token quality never changes.',
    'In the seeded toy a middle needle falls from about 72% success at 512 positions to 7% at 32,768 while an end needle stays high; similar distractors, not random text, do most of the damage, and five needles raise total mass while lowering all-found success.',
    'Sweep depth, length and similar-distractor share, then compare full context with recall@k times reader success and read KV, prefill and decode accounting from disclosed configs.',
    'Mistake to avoid: a needle test at one depth, or a config context length, certifies neither middle-depth use nor multi-fact reasoning; closed-model architecture numbers without a config are rumours and render undisclosed.',
    'Check understanding by stating the three measurements that decide full context versus RAG: depth/distractor/multi-fact success, recall ceiling, and per-question prefill plus KV plus decode cost with caching.'
  ),
  'omni-multimodal-architectures': cardSet(
    'Omni models solve the problem of understanding and generating across text, image, video, and audio in one interactive system.',
    'Think of each modality as a token stream with its own encoder, timing, and failure modes before the streams meet inside a shared reasoning system.',
    'Vision encoders produce image tokens; audio systems may produce codec tokens; Thinker-Talker designs separate multimodal reasoning from speech generation.',
    'Send text, image, audio, and video through different fusion strategies and compare grounding, token budget, and first-audio latency.',
    'Mistake to avoid: one context window does not make modalities equal — token rates decide shares, and the loudest stream can crowd out the rest.',
    'Check understanding by deciding when early fusion, late fusion, Thinker-Talker, diffusion audio, or codec autoregression is the right design choice.'
  ),
  'diffusion-language-models': cardSet(
    'Diffusion language models generate text by iteratively denoising masked or corrupted token sequences instead of committing to one next token at a time.',
    'Think of the response as a draft with blanks: the model fills confident blanks first, revises uncertain positions, and gradually turns a noisy sequence into text.',
    'AR factorizes text left-to-right; masked diffusion learns a reverse process that predicts clean tokens from corrupted token states.',
    'Start with a fully masked response, change denoising steps and confidence threshold, then watch multiple positions refine in parallel.',
    'Mistake to avoid: parallel commits sample per-position marginals as if independent given context, so joint coherence can collapse while per-token accuracy looks fine; and fewer passes is not automatically less compute without a KV cache.',
    'Check understanding by comparing AR, full-sequence diffusion, and block diffusion on continuation, infilling, and editing tasks.'
  ),
  'efficient-llm-serving': cardSet(
    'Efficient LLM serving turns one expensive autoregressive model into a multi-user service under TTFT and TPOT targets, where decode is usually memory-bound and queueing sets tail latency.',
    'Think roofline plus scheduler: prefill reuses weights over thousands of tokens and is compute-bound; decode rereads all weights and KV per token, so bandwidth, batch and KV capacity set speed.',
    'Decode intensity saturates as KV reads grow with batch and context, so throughput flattens while TPOT rises; continuous batching removes slot padding, chunked prefill bounds token gaps at a TTFT cost.',
    'Sweep batch, context, quantization and hardware in the roofline calculator, then push arrival rate through static, continuous and chunked policies in the seeded queue and watch goodput.',
    'Mistake to avoid: peak FLOPS do not set decode speed, and a bigger batch is not lower latency — it trades per-user TPOT for aggregate throughput until KV capacity or saturation stops it.',
    'Check understanding by computing the ridge intensity, the batch where decode would flip compute-bound, and whether a slowdown is bandwidth, KV capacity, prefill stalls or queue saturation.'
  ),
  'frontier-evaluation-safety': cardSet(
    'Frontier evaluation measures a rate under specific elicitation, attempts, tools and time, with sampling uncertainty on top: capability, propensity and reliability are different quantities.',
    'Think of every eval result as an interval, not a point: 0 successes in 100 tasks bounds the per-attempt rate below about 3%, it does not prove the capability absent.',
    'pass@k = 1-(1-p)^k is capability over k attempts; pass^k = p^k is reliability. Zero events in n trials give a 95% upper bound near 3/n (rule of three).',
    'Sweep eval size, attempts, elicitation, contamination and the false-negative/false-positive cost ratio, and watch bounds, pass@k vs pass^k and the optimal flagging threshold move.',
    'Mistake to avoid: reading 0/100 as impossible, or a benchmark score as a capability ceiling. Under-elicitation, unwillingness and eval awareness all lower the observed rate without lowering latent capability.',
    'Check understanding by computing what 0/100 establishes, what 16 attempts do to a residual 2% rate, and why bounding below 0.1% needs about 3,000 clean trials.'
  ),
  'agentic-coding-systems': cardSet(
    'Agentic coding systems loop over retrieval, localisation, patching and testing; the verifier quality decides whether retries help or merely select symptom patches.',
    'Think of the loop as optimising whatever it can see: visible tests are the reward, hidden tests are the truth, and the gap between them is where gaming lives.',
    'Solved means a correct fix with no regression on hidden tests. Exact pass@k for independent attempts is 1-(1-p)^k, but best-of-n selection needs a verifier that can tell correct from symptom.',
    'Run the seeded simulation: one-shot vs test loop vs best-of-n on identical tasks, sweep attempts, retrieval recall/precision, test coverage, flakiness and patch scope, and watch tokens per solve.',
    'Mistake to avoid: visible pass is not solved. With weak coverage the loop ships visible-passing patches almost always while a third are symptom patches; with no tests, retries gain nothing.',
    'Check understanding by explaining why doubling retries raised visible pass rate but barely moved hidden solve rate.'
  ),
  'jev-decision-models': cardSet(
    'Jev-style decision models score declared answers in parallel and return calibrated probabilities, never generated text.',
    'Think judge, not author: the caller fixes the answer space (Choice, Score, Noul), so invalid outputs are unrepresentable and software can branch on confidence directly.',
    'A pointer scorer gives p_i = softmax_i(q · k_i) over exactly the declared options; RLCD training rewards a proper scoring rule, so honest confidence beats bluffing and confident errors cost most.',
    'Train the toy scorer on seeded synthetic decisions, then move temperature, extra irrelevant options and the abstain threshold while accuracy, log loss, ECE and expected cost are measured on held-out data.',
    'Mistake to avoid: treating the closed Jev architecture as known, or confidence as accuracy. Temperature changes confidence without changing any winner, and extra options dilute every probability.',
    'Check understanding by explaining why halving temperature leaves accuracy flat but worsens log loss, and what coverage a threshold spends to buy selective accuracy.'
  ),
  'test-time-compute-thinking-budgets': cardSet(
    'Test-time compute is budget allocation: the same tokens buy one long attempt, many short attempts, or attempts plus a verifier, and the best split is interior.',
    'Coverage is not selection: pass@N says a correct attempt exists, majority and verifiers decide whether the system finds it.',
    'At 8,192 tokens on the planted population, 4 attempts beat both serial and 32 attempts; majority solves ~6% of hard problems at 16x512 while a d-prime 1.5 verifier solves ~64%.',
    'Sweep the budget and split, watch the hard class under majority, then turn the verifier separation to zero and see selection collapse to the single-attempt rate.',
    'Mistake to avoid: quoting pass@k as deployed accuracy, and assuming attempts are independent — correlation cuts pass@16 from 99.9% to about 85% at kappa 2.',
    'Check understanding by explaining why shortening easy problems can raise accuracy while saving tokens, and when training a larger model beats paying the inference premium.'
  ),
  'rag-chunking-context': cardSet(
    'RAG chunking and context packing solve the problem of turning long documents into evidence the model can actually use.',
    'Chunks are retrieval units; packed context is the subset that survives ranking, top-k, and token budget constraints. Recall@k, coverage, intactness and precision measure different gates.',
    'BM25 ranks chunks with length normalisation, so oversized chunks dilute their own score; packing then selects under a token budget, and overlap duplicates are paid for twice.',
    'Sweep chunk size and overlap on the toy corpus: one-sentence chunks fragment every answer, six-sentence chunks blow the budget, and overlap rescues intactness at a redundancy cost.',
    'Mistake to avoid: more overlap or larger top-k can duplicate text and crowd out the answer space; a reranker cannot recover an answer the chunks split apart.',
    'Check understanding by explaining how recall@k can be 100% while coverage is not, and when parent expansion beats overlap.',
  ),
  'rag-vector-indexing': cardSet(
    'Vector indexing buys recall with work, memory and freshness: every shortcut has a priced ceiling.',
    'Exact scan is a bandwidth bill (1M x 768 fp32 is 3.07 GB read per query); IVF probes buckets, HNSW walks a graph, product quantization stores short codes and reranks.',
    'The model computes Euclidean nearest neighbours and recall@k against exact ground truth; cosine ranking agrees only for normalised vectors. Filter selectivity and unindexed fraction cap recall before breadth matters.',
    'Sweep method, breadth and filter on the toy corpus, then price selectivity on the audit plate slider.',
    'Mistake to avoid: trusting unfiltered recall@k for filtered queries, or probing every IVF bucket, which checks more distances than exact search.',
    'Check understanding by explaining why filtered exact can be both cheapest and perfect while narrow ANN starves.',
  ),
  'rag-reranking-grounding': cardSet(
    'Reranking reorders a candidate pool it cannot enlarge; grounding tests whether a cited chunk actually entails the claim.',
    'A cross-encoder reads query and document together and demotes hard negatives, but final recall is bounded by candidate recall, and depth costs linear latency.',
    'The math is a ceiling (Recall@k ≤ Recall@pool), rank fusion for the pool, MMR for diversity, and a verifier threshold trading citation precision against abstention.',
    'Deepen the pool with a weak reranker and watch nDCG fall; raise the verifier threshold and watch abstentions buy citation precision.',
    'Mistake to avoid: expecting a reranker to fix recall, or treating a citation as proof the claim is supported.',
    'Check understanding by explaining why oracle ordering of the pool still misses relevant documents, and what raising tau costs.',
  ),
  'rag-failure-modes': cardSet(
    'RAG failure localization: the same wrong answer can come from corpus, chunking, index, packing, ordering, generation, or citation, and each stage needs a different fix.',
    'Stage ceilings nest: answer ≤ context ≤ pool ≤ chunk ≤ corpus. The first ceiling that collapses bounds everything downstream, and one-stage oracle probes confirm which stage it is.',
    'The math is ceiling arithmetic plus probe deltas on identical queries: a probe that repairs only its stage localizes the fault; tripling k under injection or lost-in-the-middle measurably hurts.',
    'Inject each fault, read the ceilings top to bottom, then check which probe repairs the answer and which probes do nothing or make it worse.',
    'Mistake to avoid: increasing k or model size before localizing — neither repairs a missing document, and larger k admits more injected or diluting text.',
    'Check understanding by explaining why stale evidence and missing evidence share an answer rate but differ in wrong answers, and why freshness filtering alone converts wrong answers to abstentions.',
  ),
  gans: cardSet(
    'A GAN trains a generator against a discriminator; the equilibrium is p_g = p_data with D = 1/2, but finite alternating training collapses onto part of the distribution while samples stay sharp.',
    'Think of a forger and an inspector: the forger only needs the inspector fooled, so mastering four of eight painting styles perfectly beats attempting all eight badly.',
    'Optimal D is p_data/(p_data + p_g) and the value is -log 4 + 2 JS; saturating generator gradient scales with D(fake), non-saturating with 1 - D(fake); WGAN-GP penalises critic gradient norms away from 1.',
    'Switch regimes and seeds, watching per-mode shares against the true 12.5% each, precision against coverage, and FID against both.',
    'Mistake to avoid: certifying a generator by sample sharpness or FID. Here collapse covers 4/8 modes at 86% precision with FID 0.0118, ahead of full-coverage WGAN-GP at 0.0183.',
    'Check understanding by predicting coverage and precision when discriminator steps go from 1 to 5, before switching the regime.',
  ),
  'energy-based-models': cardSet(
    'An energy-based model defines p(x) = exp(-E(x))/Z with Z the integral of exp(-E): the energy is cheap, the normaliser is intractable in general, and training is a positive-minus-negative phase difference of expectations.',
    'Think of a landscape with three gold basins and a 5.77-nat ridge between them: Langevin particles roll downhill with calibrated noise, and the ridge, not the basins, decides whether mode weights can ever be learned.',
    'Seeded three-mode mixture, grid truth: Z 1.000 and masses 0.450/0.350/0.200 recovered exactly; E+2 moves Z to 0.135 with identical probabilities; 200 Langevin steps at eps 0.05 leave 93% of chains in mode 0; exact training weights 0.410/0.357/0.232, CD-1 0.294/0.375/0.331, trapped persistent chains 0.804/0.128/0.068.',
    'Move eps and temperature on the bench and watch particles cross or fail to cross the barrier, then switch the negative phase and compare learned weights against grid truth.',
    'Mistake to avoid: ranking checkpoints by mean data energy (no absolute zero without Z) and trusting sharp samples from chains that never visited a mode.',
    'Check understanding by predicting the negative phase trapped chains will report, and which mode training will inflate as a result.',
  ),
  'normalizing-flows': cardSet(
    'A normalizing flow is an invertible map from a base Gaussian to data: density is exact by change of variables, sampling is one forward pass, and coupling layers keep the Jacobian triangular so the log-det is a sum of scales.',
    'Think of stretching a rubber sheet printed with a Gaussian: you can warp it into two hills, but the sheet cannot tear, so a thin bridge of material always crosses the valley between them.',
    'Planted two-mode mixture, exact quadrature truth: KL 0.067/0.0072/0.0026 and bridge mass 5.05%/1.47%/0.85% at depths 2/4/8 against 0.70% target; centre density 27.5x/11.1x/3.2x too high; fixed mask stalls at KL 1.014; samples split near 50/50 at every depth.',
    'Drag coupling depth and watch rose bridge particles thin out while the KL readout improves faster than the samples clean up.',
    'Mistake to avoid: certifying a flow by likelihood alone. Forward KL barely prices mass in near-empty regions, so the bridge hides inside a good score.',
    'Check understanding by predicting bridge mass and centre density when depth doubles, before moving the slider.',
  ),
  'diffusion-basics': cardSet(
    'Diffusion basics solve the beginner gap between latent-variable models and advanced SD3 components.',
    'The forward process corrupts data with controlled noise; the reverse process learns how to remove that noise.',
    'The math mixes clean signal with noise at timestep t, then uses predicted noise to estimate the clean sample.',
    'Scrub the timestep, switch linear vs cosine schedules, then run the reverse chain and sample training examples to see SNR, alpha-bar, and the epsilon loss move.',
    'Mistake to avoid: the model is not asked to invent the whole image in one step; it learns many denoising steps.',
    'Check understanding by predicting what happens when the model overestimates the noise that was added.',
  ),
  'diffusion-sampling': cardSet(
    'Diffusion sampling solves the problem of turning a trained denoiser into an actual generation procedure.',
    'One denoiser, many update rules: DDIM eta interpolates deterministic (eta=0) to ancestral DDPM (eta=1, sigma squared = beta-tilde exactly), while Euler and Heun discretise the probability-flow ODE in sigma space.',
    'The math is the DDIM update x_s = sqrt(alphaBar_s) x0hat + sqrt(1-alphaBar_s-sigma_t^2) eps_hat + sigma_t z; Euler in sigma space is algebraically DDIM eta=0 on the same grid, and Heun is second order at 2 NFE per step (2N-1 total).',
    'Manipulate eta, NFE budget, and timestep spacing on an exact 2D mixture toy to watch sliced distance to the true distribution fall, hit a finite-sample floor, and overshoot when Heun steps are too coarse.',
    'Mistake to avoid: comparing samplers at equal step count instead of equal NFE, and copying a timestep grid without the update rule it was tuned for.',
    'Check understanding by explaining why eta=1 is exactly ancestral DDPM, why Euler equals DDIM eta=0, and when stochasticity helps despite costing reproducibility.',
  ),
  'consistency-models': cardSet(
    'A consistency function maps any point on a probability-flow trajectory straight to its endpoint, so generation is one evaluation instead of an ODE integration.',
    'Think of it as memorising where every trajectory lands: self-consistency along the trajectory is the training signal, and the boundary condition at eps anchors it.',
    'Seeded exact toy: one-step consistency puts 70.9% of samples on a mode with share error 0.039, one teacher Euler step 0.0% with share error 0.600; by 8 evaluations the teacher leads 90.9% to 76.7%.',
    'Sweep the paired evaluation budget and the distillation rounds, and watch the bootstrap arrive late and renoise rounds drain the rarest mode.',
    'Mistake to avoid: judging renoise multistep sampling by sharpness alone while coverage drains, here the rarest mode falls 11.4% to 6.6% against a true 10%.',
    'Check understanding by predicting which sampler wins at 1, 4 and 18 evaluations, and what f(x, eps) must equal.',
  ),
  'classifier-free-guidance': cardSet(
    'Classifier-free guidance solves prompt steering without training or running a separate image classifier.',
    'The denoiser predicts noise once with the prompt and once without it, then amplifies the difference between those predictions.',
    'The math is eps_uncond plus w times the conditional-minus-unconditional direction: w = 0 unconditional, w = 1 conditional, w > 1 extrapolation, sampling the tilted density p_cond^w p_uncond^(1-w).',
    'Manipulate w on an exact 2D Gaussian-mixture toy to watch samples concentrate on the prompt mode, then overshoot past it as diversity falls.',
    'Mistake to avoid: comparing guidance scales across papers without checking the convention; the (1 + s) form differs by exactly 1, and higher w is not always better.',
    'Check understanding by converting s = 6 in the (1 + s) convention to w here, and explaining why the sample centroid passes the mode.',
  ),
  'unet-vs-dit': cardSet(
    'U-Net vs DiT solves the architectural bridge between classic diffusion backbones and newer transformer diffusion systems.',
    'U-Nets process a multi-scale pyramid of feature maps with local convolutions and skip connections; DiTs cut the VAE latent into patches and run a plain transformer with adaLN-Zero conditioning.',
    'The math splits DiT block MACs into tokenwise 12*N*d^2 and pairwise 2*N^2*d, with 18d^2 parameters per block; UNet conv MACs stay flat per level when resolution halves and channels double, while skip activations concentrate at the top level.',
    'Manipulate config, latent size and patch size to compute tokens, attention pairs, forward MACs and parameters, compare a toy UNet ladder, and slide the adaLN-Zero gate from its identity initialisation.',
    'Mistake to avoid: halving patch size multiplies pairwise attention by 16 but total MACs by much less until tokens pass about 6d; also check whether a quoted FLOP count is really MACs.',
    'Check understanding by predicting the MAC growth from patch 4 to patch 2, and explaining why skip connections, not the bottleneck, carry fine detail.',
  ),
  'rl-foundations': cardSet(
    'RL foundations solve the problem of describing learning as repeated interaction with an environment.',
    'An agent acts, the environment responds, and reward tells the agent which outcomes the designer made valuable.',
    'The math collects future rewards into discounted return; values predict that return, and TD errors assign credit one step at a time.',
    'Change gamma to flip the best action, compare Monte Carlo against TD(0) on a random walk with known exact values, and watch SARSA earn more online than Q-learning on the cliff while Q-learning learns the optimal path.',
    'Mistake to avoid: off-policy targets ignore exploration risk, so the best learned policy can come with the worst behaviour while learning; also, reward is not the real goal unless the reward function encodes it well.',
    'Check understanding by naming state, action, reward, next state and return in one move, and explaining why SARSA and Q-learning targets differ.',
  ),
  'mdp-formalism': cardSet(
    'MDP formalism solves the problem of describing sequential decisions with one consistent vocabulary.',
    'A state says where the agent is, an action says what it tries, and the environment samples what happens next.',
    'The math is M=(S,A,P,R,gamma): states, actions, transition probabilities, rewards, and discounted future value.',
    'Manipulate state, action and gamma to read the transition distribution, sample it until the mean matches the expectation, run rollouts, and compare exact policy evaluation with the optimality backup.',
    'Mistake to avoid: treating one sampled transition or episode return as the value; values are expectations over the distribution, and gamma sets an effective horizon of 1/(1-gamma) steps.',
    'Check understanding by predicting which action has higher expected return before changing gamma, and what happens to the optimal policy at gamma = 0.99.',
  ),
  'value-iteration': cardSet(
    'Value iteration solves the planning problem of choosing actions when the transition model and rewards are known.',
    'Each sweep asks every state what its best one-step lookahead would be if neighboring values were trusted.',
    'The math is a Bellman optimality backup: reward plus discounted next-state value, then max over actions.',
    'Manipulate discount and sweep count to watch values propagate backward, compare synchronous with in-place sweeps, and read the residual error bound.',
    'Mistake to avoid: a small residual is not a small error when gamma is near 1; the guarantee is residual divided by (1 - gamma).',
    'Check understanding by predicting which state changes after one more Bellman sweep, and when the greedy policy stops changing.',
  ),
  'policy-iteration': cardSet(
    'Policy iteration plans by alternating exact policy evaluation with greedy improvement, and modified policy iteration truncates evaluation to m sweeps.',
    'Exact rounds improve monotonically in every state and terminate finitely, but each round pays a dense linear solve; truncated evaluation trades rounds against cheap sparse sweeps.',
    'The math solves (I - gamma P^pi) V^pi = r^pi, then sets each state policy to the action with best one-step lookahead; conditioning blows up as (1+gamma)/(1-gamma) for improper policies.',
    'Sweep gamma, evaluation depth m and the initial policy, then compare exact, modified and value iteration work on the same MDP and on a scaling chain.',
    'Mistake to avoid: few rounds is not the same as little work, evaluation does not have to be exact, and switching actions on ties can oscillate forever.',
    'Check understanding by explaining when m=1 modified policy iteration is exactly value iteration and when it is not.',
  ),
  'q-learning': cardSet(
    'Q-learning: off-policy, optimistic max — action values learned from sampled experience, priced against exact Q*.',
    'Each step nudges Q toward reward plus discounted best future Q, whoever chose the action actually taken; exploration buys table coverage at online cost, and the max over noisy estimates is biased upward.',
    'The math prices maximisation bias by action count, double estimation underestimating when the gap is small, the constant-alpha noise floor, and terminal bootstrapping inflating r to r/(1-gamma).',
    'Sweep epsilon in the cliff lab and compare table RMSE against exact Q* with the online return; then read the audit plate.',
    'Mistake to avoid: an already-optimal greedy policy does not mean the table is right, and fixed alpha/epsilon tracks rather than converges.',
    'Check understanding by explaining why gamma controls delayed reward while alpha controls update size and noise floor.',
  ),
  'rl-exploration': cardSet(
    'Exploration buys information about actions the current estimates cannot rank, and cumulative regret prices every exploratory pull against the best arm.',
    'Directed exploration spends pulls where uncertainty is highest: UCB adds a bonus c*sqrt(ln t / n) that decays as an arm is pulled, Thompson samples from the posterior, and optimistic initial values make untried arms look good. Epsilon-greedy explores uniformly forever, including arms already known to be bad.',
    'Regret R_T sums mu* - mu_{a_t}; on the lab toy each non-optimal pull costs exactly the gap, so final regret is gap times non-optimal pulls.',
    'Compare greedy, epsilon-greedy, optimistic, UCB, Thompson and Boltzmann on identical reward tables, then sweep epsilon at two gaps and watch the optimum move.',
    'Mistake to avoid: epsilon=0.1 is a convention, not an optimum, because exploration cost scales with the gap and horizon; and UCB does not explore randomly, it deterministically pulls the highest upper bound.',
    'Check understanding by explaining why plain Thompson adapts worst after the best arm switches, and what forgetting, sliding windows and constant step sizes trade away to fix that.',
  ),
  'model-based-rl-mcts': cardSet(
    'Model-based RL and MCTS plan inside a learned or given simulator: Dyna-Q rehearses transitions between real steps, UCT rehearses trajectories before acting.',
    'Think of a chess player calculating variations: calculation is only as good as the rules in their head, and deeper calculation finds both the best move and the most seductive illegal one.',
    'The math prices planning against exact optimum: simulation-lemma error compounding over horizon, exact regret of the model-greedy policy, UCB exploration scaled by return range, and rollout bias against Q*.',
    'Sweep planning steps, simulations, c, model samples and the corrupted simulator, watching believed value and true value move in opposite directions.',
    'Mistake to avoid: buying more search to fix bad decisions when the model is wrong; deeper planning exploits model error more reliably.',
    'Check understanding by predicting chosen-action true value at 10 versus 1000 simulations in the true and corrupted simulators.',
  ),
  'offline-rl': cardSet(
    'Offline RL learns a policy from a fixed dataset with no environment interaction, so nothing corrects the policy where the data does not reach.',
    'Think of learning to drive from dashcam footage of someone who never turned left: a model that extrapolates left turns as wonderful has no crash in the data to argue with it.',
    'The math prices extrapolation against exact optimum: fitted-Q targets whose max ranges over unseen actions, CQL-style logsumexp penalty, behaviour constraint, and stitching returns no trajectory achieved.',
    'Sweep dataset quality, penalty alpha and episodes, watching naive Q inflation at the cliff edge and which methods recover the optimum.',
    'Mistake to avoid: collecting more of the same behaviour to fix a coverage failure; leap coverage stays zero at any dataset size.',
    'Check understanding by predicting naive, CQL and constrained values on random-quality data and on the stitch dataset.',
  ),
  'policy-gradients': cardSet(
    'Policy gradients solve the problem of learning a stochastic action policy directly from returns.',
    'Good sampled actions become more likely, bad sampled actions become less likely, but the estimator variance decides whether learning works at all.',
    'The math is the log-derivative trick: gradient equals expected return times score, and an action-independent baseline changes variance only, never the expected gradient.',
    'Sweep the reward offset and batch size in the Monte Carlo lab, then compare full return against return-to-go and seeded training with and without a baseline.',
    'Mistake to avoid: a constant added to every reward leaves the exact gradient unchanged but explodes no-baseline variance; also, the mean baseline J is good, not variance-optimal.',
    'Check understanding by predicting whether subtracting a baseline biases the expected gradient or only reduces its variance.',
  ),
  'actor-critic': cardSet(
    'Actor-critic solves the noisy policy-gradient problem by learning both a policy and a value baseline.',
    'The critic does not grade actions: subtracted as a state-only baseline it cannot bias the actor at any error; bootstrapped into a TD target it can.',
    'The math is advantage times score, with exact bias/variance per estimator: baseline bias 0, TD and Q-critic bias linear in critic error, lambda interpolating between them.',
    'Sweep critic error and lambda in the exact estimator lab, then critic learning rate against actor rate in the seeded training lab.',
    'Mistake to avoid: lower TD error is not a better critic; the E[delta^2]-optimal critic here is biased, and an aliased critic plateaus at every learning rate.',
    'Check understanding by predicting whether a badly wrong baseline biases the expected actor gradient or only changes its variance.',
  ),
  'ppo-clipped-policy-gradient': cardSet(
    'PPO solves the problem of making policy-gradient updates large enough to learn but small enough to stay stable.',
    'It compares the new policy probability with the old collection policy and clips extra gain when the ratio moves too far.',
    'The math takes the minimum of ratio times advantage and clipped-ratio times advantage.',
    'Reuse a stale batch for several epochs on a shared parameter: clipped ratios still pass 1+epsilon, dragged by unclipped samples; compare exact return and KL for unclipped, clipped and KL-penalty variants.',
    'Mistake to avoid: clipping does not bound KL or the policy change; it only zeroes gradient in the helpful-overshoot region. Monitor k3 KL, entropy and clip fraction separately.',
    'Check understanding by predicting which side clips when the advantage sign changes, and why a logged approx KL can be negative (k1 estimator).',
  ),
  'reward-modelling': cardSet(
    'Reward modelling turns preference pairs into a score with Bradley-Terry regression; optimising that score hard finds its errors, so true reward peaks at finite KL while the proxy keeps climbing.',
    'Think of a metal detector tuned by biased judges: chase its loudest reading far enough and you are digging where the judges liked shiny length, not where the treasure is.',
    'Preference probability is sigmoid of the score margin; the KL-regularised optimum is pi proportional to pi_ref exp(r/beta), which is also why DPO implicit reward is beta times the log-ratio.',
    'Move pressure, annotator length bias, label noise and pair count, watching proxy and planted true reward separate; then spend ensemble pessimism and a KL budget.',
    'Mistake to avoid: trusting held-out preference accuracy or proxy reward as quality. Here accuracy 0.75 grades against biased annotators and proxy +4.32 at KL 13 comes with true reward -1.91, below the reference.',
    'Check understanding by predicting where true reward peaks in KL and what mean length does past it, before moving the pressure slider.',
  ),
  'reward-shaping': cardSet(
    'Reward shaping solves sparse feedback by adding a denser hint without changing what counts as success.',
    'Potential-based shaping F = gamma Phi(s\') - Phi(s) shifts Q* by exactly -Phi(s), so the optimal policy cannot move (Ng et al. 1999) — verified exactly on a chain MDP.',
    'A naive positive-only progress bonus has no such guarantee: large enough, the exact optimum loops to farm it instead of finishing.',
    'Manipulate gamma, shaping scale and potential quality; break the caveats (mismatched gamma, non-zero terminal potential) and watch the exact policy flip.',
    'Mistake to avoid: any helpful-looking bonus preserves the optimum. Only the potential form does, and even then a bad potential can destroy learning speed.',
    'Check understanding by predicting whether a reversed potential changes the optimal policy, the learning speed, or both.',
  ),
  'rag-retrieval-evaluation': cardSet(
    'RAG retrieval evaluation solves the problem of knowing whether the answer evidence actually reached the model, separately from whether the generator used it faithfully.',
    'Exact graded metrics on editable ranked lists, a paired-bootstrap significance lab, an LLM-judge calibration lab, and citation/abstention accounting.',
    'Recall@k, precision@k, hit@k, reciprocal rank, AP@k over all relevant documents, and nDCG@k with exponential gain 2^g - 1; undefined, not zero, when nothing is relevant.',
    'Edit relevance grades and k to watch metrics disagree, then shrink the gold set until a real effect stops being significant.',
    'Mistake to avoid: MRR sees only the first relevant document, and high recall says nothing about faithfulness.',
    'Check understanding by explaining how a system with MRR 1.0 can be the worse retriever.',
  ),
  'bloom-filter': cardSet(
    'A Bloom filter solves approximate set membership with a compact bit array instead of storing every key.',
    'Each inserted item flips several hash-selected bits; a query checks whether all of those bits are already set.',
    'The false-positive probability is approximated by p = (1 - exp(-kn/m))^k, with k tuned near (m/n) ln 2.',
    'Add words, force a false positive, then change m, n, and k to see how saturation changes the error rate.',
    'Mistake to avoid: probably present is not proof of presence, capacity is part of the error budget, and public hashes let attackers search for false positives.',
    'Check understanding by identifying which shared bits caused a false positive in the collision lab.',
  ),
};

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function getCategoryAnimations(animation, allAnimations) {
  return allAnimations.filter((item) => item.categoryId === animation.categoryId);
}

function cleanSentence(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '')
    .trim();
}

function withPeriod(value) {
  const sentence = cleanSentence(value);
  if (!sentence) return '';
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

function makeNodeExplanation(animation, relation = 'related') {
  const description = withPeriod(animation.description);
  if (relation === 'current') return `${animation.name}: ${description}`;
  if (relation === 'prereq') return `${animation.name} is useful background for this lesson. ${description}`;
  if (relation === 'next') return `${animation.name} is a good next step after this lesson. ${description}`;
  return `${animation.name}: ${description}`;
}

function toNode(animation, relation = 'related') {
  return {
    id: animation.id,
    label: animation.name,
    description: animation.description,
    explanation: makeNodeExplanation(animation, relation),
  };
}

function makeInsightNodes(animation) {
  const curation = getMindmapCuration(animation.id);
  if (curation) {
    return [
      {
        id: `${animation.id}-mental-model`,
        label: 'Mental model',
        tag: 'Model',
        explanation: `Mental model: ${withPeriod(curation.mentalModel)} Use this as the simplest picture for the lesson.`,
      },
      {
        id: `${animation.id}-explore`,
        label: 'Try this',
        tag: 'Do',
        explanation: `Try this: ${withPeriod(curation.explore)}`,
      },
      {
        id: `${animation.id}-self-check`,
        label: 'Check yourself',
        tag: 'Check',
        explanation: `Check yourself: ${withPeriod(curation.selfCheck)}`,
      },
      {
        id: `${animation.id}-trap`,
        label: 'Common trap',
        tag: 'Trap',
        explanation: `Common trap: ${withPeriod(curation.trap)}`,
      },
    ];
  }

  const objectives = (animation.learningObjectives || []).slice(0, 2);
  return [
    {
      id: `${animation.id}-key-idea`,
      label: 'Key idea',
      tag: 'Idea',
      explanation: `${animation.name} focuses on ${cleanSentence(animation.description).toLowerCase()}.`,
    },
    ...objectives.map((objective, index) => ({
      id: `${animation.id}-goal-${index + 1}`,
      label: index === 0 ? 'Main goal' : 'Practice goal',
      tag: 'Goal',
      explanation: withPeriod(objective),
    })),
    {
      id: `${animation.id}-watch-out`,
      label: 'Watch out',
      tag: 'Trap',
      explanation: withPeriod(animation.commonMisconception),
    },
  ].filter((node) => node.explanation);
}

function getNeighborNodes(animation, allAnimations, direction) {
  const categoryAnimations = getCategoryAnimations(animation, allAnimations);
  const categoryIndex = categoryAnimations.findIndex((item) => item.id === animation.id);
  const globalIndex = allAnimations.findIndex((item) => item.id === animation.id);
  const nodes = [];

  if (direction === 'prev') {
    if (categoryIndex > 0) nodes.push(toNode(categoryAnimations[categoryIndex - 1], 'prereq'));
    if (globalIndex > 0) nodes.push(toNode(allAnimations[globalIndex - 1], 'prereq'));
  } else {
    if (categoryIndex < categoryAnimations.length - 1) nodes.push(toNode(categoryAnimations[categoryIndex + 1], 'next'));
    if (globalIndex < allAnimations.length - 1) nodes.push(toNode(allAnimations[globalIndex + 1], 'next'));
  }

  const fallback = direction === 'prev'
    ? categoryAnimations.find((item) => item.id !== animation.id) || allAnimations.find((item) => item.id !== animation.id)
    : [...categoryAnimations].reverse().find((item) => item.id !== animation.id) || [...allAnimations].reverse().find((item) => item.id !== animation.id);
  if (nodes.length === 0 && fallback) nodes.push(toNode(fallback, direction === 'prev' ? 'prereq' : 'next'));

  return nodes.filter((node, index, list) => (
    node.id !== animation.id && list.findIndex((candidate) => candidate.id === node.id) === index
  ));
}

function byId(allAnimations) {
  return new Map(allAnimations.map((animation) => [animation.id, animation]));
}

function getPrereqNodes(animation, allAnimations) {
  const animationById = byId(allAnimations);
  const nodes = (animation.prerequisites || [])
    .map((id) => animationById.get(id))
    .filter(Boolean)
    .filter((item) => item.id !== animation.id)
    .map((item) => toNode(item, 'prereq'));

  if (nodes.length > 0) return nodes;
  return getNeighborNodes(animation, allAnimations, 'prev').slice(0, 2);
}

function getTrackNextNodes(animation, allAnimations) {
  const animationById = byId(allAnimations);
  const nodes = [];

  for (const trackId of animation.trackIds || []) {
    const track = curriculumTracks.find((candidate) => candidate.id === trackId);
    if (!track) continue;

    const index = track.animationIds.indexOf(animation.id);
    if (index === -1) continue;

    const nextId = track.animationIds[index + 1];
    const nextAnimation = animationById.get(nextId);
    if (nextAnimation && nextAnimation.id !== animation.id) {
      nodes.push(toNode(nextAnimation, 'next'));
    }
  }

  const uniqueNodes = nodes.filter((node, index, list) => (
    list.findIndex((candidate) => candidate.id === node.id) === index
  ));

  if (uniqueNodes.length > 0) return uniqueNodes.slice(0, 3);
  return getNeighborNodes(animation, allAnimations, 'next').slice(0, 2);
}

function formatPrereqChip(prereqs) {
  if (!prereqs.length) return 'No prerequisites';
  return prereqs.slice(0, 3).map((node) => node.label).join(', ');
}

function termSet(glossary, requestedTerms) {
  const available = new Map(glossary.flatMap((entry) => [
    [entry.id, entry],
    [entry.term.toLowerCase(), entry],
  ]));

  return requestedTerms
    .map((term) => available.get(slugify(term)) || available.get(String(term).toLowerCase()))
    .filter(Boolean)
    .slice(0, 4);
}

function makeCards(animation, glossary, equation) {
  const category = animation.categoryName.toLowerCase();
  const terms = glossary.map((entry) => entry.id);

  const cards = CARD_TYPES.map((type) => {
    const common = {
      type: type.id,
      label: type.label,
      title: type.title,
    };

    if (type.id === 'def') {
      return {
        ...common,
        body: `${animation.name} studies how ${animation.description.toLowerCase()} becomes a repeatable computational concept.`,
        terms: termSet(glossary, [terms[0], 'concept', 'input', 'output']),
      };
    }

    if (type.id === 'int') {
      return {
        ...common,
        body: 'Read the stage as a flow: an input representation is transformed, compared, or updated until the key pattern becomes visible.',
        terms: termSet(glossary, ['input', 'representation', 'vector', terms[1]]),
      };
    }

    if (type.id === 'eqn') {
      return {
        ...common,
        body: 'The headline equation compresses the central operation into symbols so you can connect the visual motion to the math.',
        equation,
        terms: termSet(glossary, ['matrix', 'parameter', 'gradient', terms[2]]),
      };
    }

    if (type.id === 'ex') {
      return {
        ...common,
        body: 'Example lens: change one value, token, state, or vector and watch how the downstream output responds.',
        terms: termSet(glossary, ['token', 'state', 'vector', 'output']),
      };
    }

    if (type.id === 'why') {
      return {
        ...common,
        body: `This matters because ${category} systems only become reliable when you can explain the objective and the failure mode.`,
        terms: termSet(glossary, ['objective', 'loss', 'probability', 'normalization']),
      };
    }

    return {
      ...common,
      body: `${animation.commonMisconception} Do one pass slowly: predict the update, run the animation, then compare your prediction with the output.`,
      terms: termSet(glossary, ['input', 'iteration', 'gradient', 'output']),
    };
  });

  if (animation.id === 'softmax') {
    cards.push(
      {
        type: 'theorem',
        label: 'thm.',
        title: 'Theorem 3.1: translation invariance',
        body: 'Translation invariance says adding the same constant to every logit leaves softmax unchanged, because the common exponential factor cancels from numerator and denominator.',
        equation: '\\operatorname{softmax}(z+c\\mathbf{1})=\\operatorname{softmax}(z)',
        terms: termSet(glossary, ['logits', 'temperature', 'probability', 'normalization']),
      },
      {
        type: 'marginalia',
        label: 'note.',
        title: 'Overflow margin note',
        body: 'Notebook aside: implementations subtract the largest logit before exponentiating. The probabilities are identical, but the numbers stay away from overflow.',
        terms: termSet(glossary, ['logits', 'probability', 'normalization', 'temperature']),
      },
    );
  }

  const overrides = LEARNING_CARD_OVERRIDES[animation.id];
  if (!overrides) {
    throw new Error(`Missing curated learning-card content for active lesson: ${animation.id}`);
  }

  return cards.map((card) => ({
    ...card,
    ...(overrides[card.type] || {}),
  }));
}

export function createLearningModel(animation, allAnimations) {
  const glossary = getGlossaryTermsForCategory(animation.categoryId).slice(0, glossaryLimitForCategory(animation.categoryId));
  const headlineLatex = EQUATION_OVERRIDES[animation.id] || CATEGORY_EQUATIONS[animation.categoryId] || 'y=f(x)';
  const prereqs = getPrereqNodes(animation, allAnimations);
  const next = getTrackNextNodes(animation, allAnimations);
  const conceptMap = getConceptMap(animation.id);
  const mindmap = conceptMap
    ? { ...conceptMap, prereqs, next }
    : {
        prereqs,
        current: toNode(animation, 'current'),
        insights: makeInsightNodes(animation),
        next,
      };

  return {
    conceptName: animation.name,
    headlineEquation: {
      latex: headlineLatex,
    },
    chips: {
      difficulty: animation.difficulty || 'intermediate',
      prereq: formatPrereqChip(prereqs),
      category: animation.categoryName,
      minutes: `${animation.estimatedMinutes || 15} min`,
    },
    mindmap,
    learningCards: makeCards(animation, glossary, headlineLatex),
    depth: getCurriculumDepth(animation),
    controls: MATH_CONTROLS,
    glossary,
  };
}
