/**
 * Entries in localStorage with a key each. Tabs share localStorage: one that
 * saved its whole list would wipe what another tab had just added.
 */
export function storedEntries<T>(prefix: string) {
  /** What this tab has read or written. */
  const mine = new Map<string, string>();
  return {
    /** In the order of their ids. */
    load(): [id: string, entry: T][] {
      const found: [string, T][] = [];
      for (const key of Object.keys(localStorage).sort()) {
        if (!key.startsWith(prefix)) continue;
        const text = localStorage.getItem(key)!;
        try {
          found.push([key.slice(prefix.length), JSON.parse(text)]);
          mine.set(key, text);
        } catch {
          localStorage.removeItem(key);
        }
      }
      return found;
    },
    /** Throws when storage is full. */
    save(entries: Record<string, T>) {
      for (const key of [...mine.keys()]) {
        if (key.slice(prefix.length) in entries) continue;
        localStorage.removeItem(key);
        mine.delete(key);
      }
      for (const [id, entry] of Object.entries(entries)) {
        const key = prefix + id;
        const text = JSON.stringify(entry);
        if (mine.get(key) === text) continue;
        localStorage.setItem(key, text);
        mine.set(key, text);
      }
    },
  };
}
