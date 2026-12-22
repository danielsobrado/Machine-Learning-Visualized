export const CODE_DRAFTS_KEY = 'ml-animations:code-drafts:v1';

function storageOrNull(storage) {
  try {
    return storage ?? window.localStorage;
  } catch {
    return null;
  }
}

function readAll(storage) {
  try {
    return JSON.parse(storageOrNull(storage)?.getItem(CODE_DRAFTS_KEY)) ?? {};
  } catch {
    return {};
  }
}

export const readDrafts = (scopeId, storage) => readAll(storage)[scopeId] ?? {};

// Saves one draft. Code that equals the starter is removed, so storage holds only real work.
export function saveDraft(scopeId, exerciseId, code, starterCode, storage) {
  const all = readAll(storage);
  const drafts = { ...all[scopeId] };
  if (code === starterCode) delete drafts[exerciseId];
  else drafts[exerciseId] = code;
  try {
    storageOrNull(storage)?.setItem(CODE_DRAFTS_KEY, JSON.stringify({ ...all, [scopeId]: drafts }));
  } catch {
    // A full or blocked storage must not stop anyone from coding.
  }
}
