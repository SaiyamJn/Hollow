import { create } from "zustand";

export type ThemeMode = "light" | "dark" | "system";

export const FONTS = [
  { id: "sora", label: "Sora" },
  { id: "rethink", label: "Rethink Sans" },
  { id: "be-vietnam", label: "Be Vietnam Pro" },
  { id: "lexend", label: "Lexend" },
  { id: "nunito", label: "Nunito Sans" },
  { id: "inter", label: "Inter" },
  { id: "system", label: "System font" },
] as const;
export type FontId = (typeof FONTS)[number]["id"];

/** Runs before the first paint so the page never flashes the wrong theme. */
export const themeScript = `(function(){try{
var d=document.documentElement,s=localStorage,t=s.getItem("theme");
var dark=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);
d.classList.toggle("dark",dark);
var f=s.getItem("hollow-font");if(f)d.dataset.font=f;
var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=dark?"#0a0f0e":"#dcf0e5";
var c=JSON.parse(s.getItem("hollow.focusColors")||"{}");for(var k in c)if(/^#[0-9a-f]{6}$/i.test(c[k]))d.style.setProperty("--focus-"+k,c[k]);
}catch(e){}})()`;

const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

function paint(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && systemDark());
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0a0f0e" : "#dcf0e5");
  return dark;
}

interface ThemeState {
  mode: ThemeMode;
  dark: boolean;
  font: FontId;
  setMode: (mode: ThemeMode) => void;
  setFont: (font: FontId) => void;
}

const inBrowser = typeof window !== "undefined" && typeof document !== "undefined";
const stored = (key: string) => (inBrowser ? localStorage.getItem(key) : null);

export const useTheme = create<ThemeState>()((set) => {
  const saved = stored("theme");
  const mode: ThemeMode = saved === "light" || saved === "dark" ? saved : "system";
  return {
    mode,
    dark: inBrowser && document.documentElement.classList.contains("dark"),
    font: FONTS.find((f) => f.id === stored("hollow-font"))?.id ?? "sora",
    setMode: (mode) => {
      if (mode === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", mode);
      set({ mode, dark: paint(mode) });
    },
    setFont: (font) => {
      localStorage.setItem("hollow-font", font);
      document.documentElement.dataset.font = font;
      set({ font });
    },
  };
});

if (inBrowser) {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    const { mode } = useTheme.getState();
    if (mode === "system") useTheme.setState({ dark: paint(mode) });
  });
}
