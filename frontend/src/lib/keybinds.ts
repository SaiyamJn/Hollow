import { create } from "zustand";

export interface KeyCombo {
  key: string;
  /** Ctrl, or Cmd on a Mac */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export const SHORTCUTS = [
  { id: "palette", label: "Search and commands", combo: { key: "k", mod: true } },
  { id: "home", label: "Go to Home", combo: { key: "1", mod: true } },
  { id: "notebooks", label: "Go to Notebooks", combo: { key: "2", mod: true } },
  { id: "quickNotes", label: "Go to Quick notes", combo: { key: "3", mod: true } },
  { id: "tasks", label: "Go to Tasks", combo: { key: "4", mod: true } },
  { id: "graph", label: "Go to Map", combo: { key: "5", mod: true } },
  { id: "daily", label: "Open today's journal", combo: { key: "d", mod: true } },
  { id: "settings", label: "Open Settings", combo: { key: ",", mod: true } },
  { id: "focus", label: "Focus mode", combo: { key: "\\", mod: true } },
  { id: "theme", label: "Switch light and dark", combo: { key: "l", mod: true, shift: true } },
] as const satisfies readonly { id: string; label: string; combo: KeyCombo }[];

export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
type Binds = Record<ShortcutId, KeyCombo>;

const KEY = "hollow-keybinds-v2";
const defaults = Object.fromEntries(SHORTCUTS.map((s) => [s.id, s.combo])) as Binds;
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const normalize = (key: string) => (key === " " ? "space" : key.toLowerCase());
const same = (a: KeyCombo, b: KeyCombo) =>
  a.key === b.key && !!a.mod === !!b.mod && !!a.shift === !!b.shift && !!a.alt === !!b.alt;

/** The combination in a key event, or null while only modifiers are down. */
export function comboFrom(e: KeyboardEvent): KeyCombo | null {
  const key = normalize(e.key);
  if (["control", "meta", "alt", "shift"].includes(key)) return null;
  return { key, mod: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey };
}

const NAMES: Record<string, string> = {
  space: "Space",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
};

export function comboKeys({ key, mod, shift, alt }: KeyCombo): string[] {
  return [
    ...(mod ? [isMac ? "⌘" : "Ctrl"] : []),
    ...(alt ? [isMac ? "⌥" : "Alt"] : []),
    ...(shift ? [isMac ? "⇧" : "Shift"] : []),
    NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1)),
  ];
}

interface Keybinds {
  binds: Binds;
  /** Returns the shortcut already using these keys, if any. */
  setBind: (id: ShortcutId, combo: KeyCombo) => ShortcutId | null;
  reset: () => void;
}

export const useKeybinds = create<Keybinds>()((set, get) => {
  let saved: Partial<Binds> = {};
  try {
    if (typeof window !== "undefined") saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    // unreadable: use the defaults
  }
  const ids = SHORTCUTS.map((s) => s.id);
  return {
    binds: { ...defaults, ...Object.fromEntries(ids.flatMap((id) => (saved[id]?.key ? [[id, saved[id]]] : []))) },
    setBind: (id, combo) => {
      const { binds } = get();
      const taken = ids.find((other) => other !== id && same(binds[other], combo));
      if (taken) return taken;
      const next = { ...binds, [id]: combo };
      localStorage.setItem(KEY, JSON.stringify(next));
      set({ binds: next });
      return null;
    },
    reset: () => {
      localStorage.removeItem(KEY);
      set({ binds: defaults });
    },
  };
});

export function shortcutFor(e: KeyboardEvent): ShortcutId | null {
  const combo = comboFrom(e);
  if (!combo) return null;
  const { binds } = useKeybinds.getState();
  return SHORTCUTS.find((s) => same(binds[s.id], combo))?.id ?? null;
}

/** True while a key press would edit text. */
export function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
