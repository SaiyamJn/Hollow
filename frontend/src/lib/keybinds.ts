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
  { id: "calendar", label: "Go to Calendar", combo: { key: "5", mod: true } },
  { id: "daily", label: "Open today's journal", combo: { key: "d", mod: true } },
  { id: "settings", label: "Open Settings", combo: { key: ",", mod: true } },
  { id: "focus", label: "Focus mode", combo: { key: "\\", mod: true } },
  { id: "theme", label: "Switch light and dark", combo: { key: "l", mod: true, shift: true } },
  { id: "escape", label: "Close, or go back in notebooks", combo: { key: "escape" } },
  { id: "create", label: "Create something", combo: { key: "c" } },
  { id: "newTask", label: "New task", combo: { key: "n" } },
  { id: "newNote", label: "New quick note", combo: { key: "n", shift: true } },
  { id: "newList", label: "New checklist", combo: { key: "l", shift: true } },
  { id: "newPage", label: "New page", combo: { key: "p", shift: true } },
  { id: "sidebar", label: "Show or hide the sidebar", combo: { key: "[" } },
  { id: "help", label: "All shortcuts", combo: { key: "?" } },
] as const satisfies readonly { id: string; label: string; combo: KeyCombo }[];

export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
type Binds = Record<ShortcutId, KeyCombo>;

const KEY = "hollow-keybinds-v2";
const defaults = Object.fromEntries(SHORTCUTS.map((s) => [s.id, s.combo])) as Binds;
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const normalize = (key: string) => (key === " " ? "space" : key.toLowerCase());
/** Whether "?" or "[" needs Shift depends on the keyboard, so for signs it doesn't count. */
const shiftCounts = ({ key }: KeyCombo) => key.length > 1 || /[\p{L}\d]/u.test(key);
const same = (a: KeyCombo, b: KeyCombo) =>
  a.key === b.key && !!a.mod === !!b.mod && !!a.alt === !!b.alt && (!shiftCounts(a) || !!a.shift === !!b.shift);

/** The combination in a key event, or null while only modifiers are down. */
export function comboFrom(e: KeyboardEvent): KeyCombo | null {
  const key = normalize(e.key);
  if (["control", "meta", "alt", "shift"].includes(key)) return null;
  return { key, mod: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey };
}

const NAMES: Record<string, string> = {
  space: "Space",
  escape: "Esc",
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

/** The editor takes every Esc for itself. It needs it only to close its menus and to let go of a selection. */
export const editorNeedsEscape = () =>
  !!document.querySelector(".bn-suggestion-menu, .bn-grid-suggestion-menu") || !getSelection()?.isCollapsed;

/** True while a dialog, a menu or something being dragged has the keyboard. */
export const isBusy = () =>
  !!document.querySelector('[role="dialog"]:not([data-aside]), [role="alertdialog"], [role="menu"]') ||
  !!document.body.dataset.recordingKeybind ||
  !!document.body.dataset.dragging;

/** True while a key press would edit text. */
export function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
