// Editors that may hold unsaved text. Anything that would cut them off from
// saving (locking, moving, signing out) asks them to finish first.
const editors = new Set<() => Promise<void>>();

export function onFlush(save: () => Promise<void>) {
  editors.add(save);
  return () => void editors.delete(save);
}

export const flushEdits = () => Promise.all([...editors].map((save) => save()));
