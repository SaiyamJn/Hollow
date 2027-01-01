import { create } from "zustand";

/**
 * Passwords of opened sections and notebooks, in memory only. The server needs
 * them on every request to derive the key; storing them would defeat the lock.
 */
interface UnlockState {
  passwords: Record<string, string>;
  remember: (id: string, password: string) => void;
  forget: (...ids: string[]) => void;
}

export const useUnlock = create<UnlockState>()((set) => ({
  passwords: {},
  remember: (id, password) => set((s) => ({ passwords: { ...s.passwords, [id]: password } })),
  forget: (...ids) =>
    set((s) => ({ passwords: Object.fromEntries(Object.entries(s.passwords).filter(([id]) => !ids.includes(id))) })),
}));

/** A section opens with its own password, or with the one that opened its notebook. */
export const passwordFor = (section: { id: string; notebookId: string; isLocked: boolean }) => {
  if (!section.isLocked) return undefined;
  const { passwords } = useUnlock.getState();
  return passwords[section.id] ?? passwords[section.notebookId];
};

export const useSectionPassword = (section?: { id: string; notebookId: string; isLocked: boolean } | null) =>
  useUnlock((s) => (section?.isLocked ? (s.passwords[section.id] ?? s.passwords[section.notebookId]) : undefined));
