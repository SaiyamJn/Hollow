import { create } from "zustand";
import { toast } from "sonner";
import { savePreferences } from "./api";
import { FOCUS } from "./focus";

// Kept in this browser for the first paint, and with the account for other devices.
const KEY = "hollow.focusColors";
type Category = (typeof FOCUS)[number]["id"];
type Colors = Partial<Record<Category, string>>;

function clean(raw: unknown): Colors {
  const colors: Colors = {};
  for (const { id } of FOCUS) {
    const hex = (raw as Colors | null)?.[id];
    if (typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex)) colors[id] = hex.toLowerCase();
  }
  return colors;
}

function paint(colors: Colors) {
  for (const { id } of FOCUS) {
    if (colors[id]) document.documentElement.style.setProperty(`--focus-${id}`, colors[id]);
    else document.documentElement.style.removeProperty(`--focus-${id}`);
  }
}

interface FocusColors {
  colors: Colors;
  /** Take over what the account has stored. */
  load: (raw: unknown) => void;
  setColor: (id: Category, hex: string | null) => void;
  reset: () => void;
}

export const useFocusColors = create<FocusColors>()((set, get) => {
  let initial: Colors = {};
  try {
    if (typeof window !== "undefined") initial = clean(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    // unreadable: use the defaults
  }
  const apply = (colors: Colors) => {
    localStorage.setItem(KEY, JSON.stringify(colors));
    paint(colors);
    set({ colors });
  };
  let timer: ReturnType<typeof setTimeout>;
  const save = (colors: Colors) => {
    apply(colors);
    // A colour picker sends many values while dragging.
    clearTimeout(timer);
    timer = setTimeout(() => {
      savePreferences({ focusColors: colors }).catch(() => toast.error("Your colours weren't saved to your account."));
    }, 500);
  };
  return {
    colors: initial,
    load: (raw) => apply(clean(raw)),
    setColor: (id, hex) => {
      const next = { ...get().colors };
      if (hex) next[id] = hex;
      else delete next[id];
      save(clean(next));
    },
    reset: () => save({}),
  };
});
