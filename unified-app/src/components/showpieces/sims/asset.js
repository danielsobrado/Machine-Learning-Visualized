const ARRAY_TYPES = { 8: Int8Array, 16: Int16Array };

export function decodeTensor({ data, scale, bits }) {
  const binary = atob(data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return Float32Array.from(new ARRAY_TYPES[bits](bytes.buffer), (value) => value * scale);
}
