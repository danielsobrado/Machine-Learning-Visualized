export const VECTOR_PRESETS = [
  { id: 'similar', label: 'Similar direction', a: [3, 2], b: [6, 5] },
  { id: 'orthogonal', label: 'Orthogonal', a: [3, 0], b: [0, 4] },
  { id: 'opposite', label: 'Opposite', a: [3, 2], b: [-6, -4] },
  { id: 'zero', label: 'Zero-vector trap', a: [0, 0], b: [4, 1] },
];

export const SEARCH_QUERY = [1, 0];

export const SEARCH_ITEMS = [
  { id: 'near', label: 'Nearby, slight angle', vector: [1, 0.2] },
  { id: 'far-same', label: 'Far away, exact direction', vector: [10, 0] },
  { id: 'diagonal', label: 'Diagonal', vector: [1.4, 1.4] },
  { id: 'opposite', label: 'Opposite direction', vector: [-2, 0] },
];

export const COSINE_DEFAULTS = {
  presetId: 'similar',
  scaleA: 1,
  scaleB: 1,
};

export const DIMENSION_STEPS = [2, 4, 8, 16, 32, 64, 128, 256, 512, 768, 1024];

// Ratings-style vectors for the Pearson (centered cosine) panel.
export const PEARSON_A = [1, 2, 3, 4];
export const PEARSON_B = [2, 1, 4, 3];

// Sparse non-negative term vectors: cosine can never go below 0 here.
export const TFIDF_DOCS = [
  { id: 'd1', label: 'Doc 1: cat sat mat', vector: [2, 1, 1, 0, 0] },
  { id: 'd2', label: 'Doc 2: cat dog', vector: [2, 0, 0, 1, 0] },
  { id: 'd3', label: 'Doc 3: stock bond market', vector: [0, 0, 0, 0, 3] },
];
export const TFIDF_QUERY = [2, 0, 0, 0, 0];
