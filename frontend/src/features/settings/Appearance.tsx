import clsx from "clsx";
import { Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Menu";
import { FOCUS, focusColor } from "@/lib/focus";
import { useFocusColors } from "@/lib/focusColors";
import { FONTS, useTheme, type ThemeMode } from "@/lib/theme";
import { Part, Tile } from "./parts";

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "Like the device" },
];

// Drawn in the colours of each theme, so these don't follow the current one.
const LOOK = {
  light: { frame: "#dcf0e5", opening: "#f5fcf8", ink: "#0f2a1f", line: "#b9ddcb", core: "#0cb879" },
  dark: { frame: "#16211d", opening: "#0a0f0e", ink: "#f2faf6", line: "#2e403b", core: "#5ee9b5" },
};

function Sketch({ look, className }: { look: keyof typeof LOOK; className?: string }) {
  const c = LOOK[look];
  return (
    <svg viewBox="0 0 160 96" aria-hidden className={clsx("block w-full", className)}>
      <path fill={c.frame} d="M0 0h160v96H0z" />
      <rect x="44" y="7" width="109" height="82" rx="8" fill={c.opening} />
      <g fill={c.line}>
        <rect x="11" y="14" width="22" height="4" rx="2" />
        <rect x="11" y="28" width="16" height="4" rx="2" />
        <rect x="11" y="42" width="19" height="4" rx="2" />
        <rect x="58" y="40" width="74" height="4" rx="2" />
        <rect x="58" y="50" width="60" height="4" rx="2" />
      </g>
      <rect x="58" y="22" width="44" height="8" rx="2.5" fill={c.ink} />
      <rect x="58" y="66" width="9" height="9" rx="2" fill={c.core} />
      <rect x="73" y="68.5" width="38" height="4" rx="2" fill={c.line} />
    </svg>
  );
}

export function Appearance() {
  const { mode, setMode, font, setFont } = useTheme();
  return (
    <Part title="Appearance" hint="Kept on this device.">
      <fieldset>
        <legend className="sr-only">Theme</legend>
        <div className="grid grid-cols-3 gap-3">
          {THEMES.map((t) => (
            <Tile key={t.id} name="theme" label={t.label} checked={mode === t.id} onSelect={() => setMode(t.id)}>
              {t.id === "system" ? (
                <span className="relative block">
                  <Sketch look="light" />
                  <Sketch look="dark" className="absolute inset-0 [clip-path:polygon(58%_0,100%_0,100%_100%,42%_100%)]" />
                </span>
              ) : (
                <Sketch look={t.id} />
              )}
            </Tile>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-8">
        <legend className="mb-3 text-sm font-medium text-ink-2">Font</legend>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {FONTS.map((f) => (
            <Tile key={f.id} name="font" label={f.label} checked={font === f.id} onSelect={() => setFont(f.id)}>
              <span
                aria-hidden
                style={{ fontFamily: f.id === "system" ? "system-ui, sans-serif" : `"${f.label}", sans-serif` }}
                className="grid h-16 place-items-center text-[1.625rem] tracking-[-0.02em]"
              >
                Aa
              </span>
            </Tile>
          ))}
        </div>
      </fieldset>
    </Part>
  );
}

const PRESETS = [
  "#f43f5e",
  "#ea580c",
  "#f59e0b",
  "#eab308",
  "#0cb879",
  "#0ea5a4",
  "#0284c7",
  "#4f6bf0",
  "#8b5cf6",
  "#db2777",
  "#b4703c",
  "#7b828b",
];
const shownColor = (id: string) => getComputedStyle(document.documentElement).getPropertyValue(`--focus-${id}`).trim();

export function FocusColors() {
  const { colors, setColor, reset } = useFocusColors();
  const custom = Object.keys(colors).length > 0;
  return (
    <Part title="Focus colours" hint="How tasks are marked on lists, boards and the calendar. Kept with your account.">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FOCUS.map(({ id, label, hint }) => (
          <Popover
            key={id}
            label={`Colour of ${label}`}
            className="w-60"
            trigger={
              <button
                type="button"
                aria-label={`${label}, change colour`}
                className="flex items-center gap-3 rounded-card bg-well p-3 text-left ring-1 ring-line transition-colors ring-inset hover:bg-well-strong data-[state=open]:bg-well-strong"
              >
                <span aria-hidden className="size-7 shrink-0 rounded-[8px]" style={{ background: focusColor(id) }} />
                <span className="text-sm font-medium">{label}</span>
              </button>
            }
          >
            <p className="mb-3 px-0.5 text-[0.8125rem] text-ink-2">{hint}</p>
            <div className="grid grid-cols-6 gap-2">
              {PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={hex}
                  aria-pressed={colors[id] === hex}
                  onClick={() => setColor(id, hex)}
                  style={{ background: hex }}
                  className="aspect-square rounded-[8px] ring-offset-2 ring-offset-raised transition-transform hover:scale-108 aria-pressed:ring-2 aria-pressed:ring-ink"
                />
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <label className="relative flex h-9 flex-1 items-center justify-center gap-2 rounded-control bg-well text-sm text-ink-2 ring-1 ring-line ring-inset focus-within:ring-2 focus-within:ring-accent hover:text-ink pointer-coarse:h-11">
                <Plus size={15} /> Another colour
                <input
                  type="color"
                  value={colors[id] ?? shownColor(id)}
                  onChange={(e) => setColor(id, e.target.value)}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
              </label>
              {colors[id] && (
                <Button variant="ghost" onClick={() => setColor(id, null)}>
                  Reset
                </Button>
              )}
            </div>
          </Popover>
        ))}
      </div>
      {custom && (
        <Button variant="ghost" size="sm" className="mt-3 -ml-3" icon={<RotateCcw size={14} />} onClick={reset}>
          Reset all four
        </Button>
      )}
    </Part>
  );
}
