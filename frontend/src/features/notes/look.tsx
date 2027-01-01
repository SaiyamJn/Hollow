import clsx from "clsx";
import { Check } from "lucide-react";
import { NOTE_COLORS } from "@/lib/notes";

// Spelled out, so Tailwind finds them.
const TINT: Record<string, string> = {
  yellow: "tint-yellow!",
  green: "tint-green!",
  blue: "tint-blue!",
  red: "tint-red!",
  purple: "tint-purple!",
};
const SWATCH: Record<string, string> = {
  gray: "bg-well-strong",
  yellow: "bg-note-yellow",
  green: "bg-note-green",
  blue: "bg-note-blue",
  red: "bg-note-red",
  purple: "bg-note-purple",
};
export const colorName = (color: string) => (color === "gray" ? "No colour" : color[0].toUpperCase() + color.slice(1));

/** The surface of a note. Unknown colours, from older apps, stay plain. */
export const noteSurface = (color: string) => TINT[color] ?? "bg-raised";

export const Swatch = ({ color, className }: { color: string; className?: string }) => (
  <span aria-hidden className={clsx("inline-block size-4 rounded-[5px] ring-1 ring-line-strong ring-inset", SWATCH[color] ?? SWATCH.gray, className)} />
);

export function ColorPicker({ value, onPick }: { value?: string; onPick: (color: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="flex items-center">
      {NOTE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={colorName(color)}
          title={colorName(color)}
          onClick={() => onPick(color)}
          className="group/swatch grid size-7 place-items-center rounded-[9px] pointer-coarse:size-9"
        >
          <span
            className={clsx(
              "grid size-4.5 place-items-center rounded-[6px] ring-1 ring-line-strong transition-transform ring-inset group-hover/swatch:scale-115",
              SWATCH[color],
              color === "gray" ? "text-ink" : "text-[#101214]"
            )}
          >
            {value === color && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      ))}
    </div>
  );
}
