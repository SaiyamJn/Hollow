import clsx from "clsx";
import { Check } from "lucide-react";
import { NOTE_COLORS } from "@/lib/notes";

export const colorName = (color: string) => (color === "gray" ? "No colour" : color[0].toUpperCase() + color.slice(1));

/** The surface of a note. Unknown colours, from older apps, stay plain. */
export const noteSurface = (color: string) => `paper! c-${color}`;

export const Swatch = ({ color, className }: { color: string; className?: string }) => (
  <span
    aria-hidden
    data-color={color}
    className={clsx("inline-block size-4 rounded-full bg-(--shade,var(--raised)) ring-1 ring-line-strong ring-inset", className)}
  />
);

export function ColorPicker({ value, onPick }: { value?: string; onPick: (color: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="no-scrollbar flex min-w-0 items-center overflow-x-auto">
      {NOTE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={colorName(color)}
          title={colorName(color)}
          onClick={() => onPick(color)}
          className="group/swatch grid size-7 shrink-0 place-items-center rounded-full pointer-coarse:size-9"
        >
          <span
            data-color={color}
            className={clsx(
              "grid size-5 place-items-center rounded-full bg-(--shade,var(--raised)) ring-1 ring-line-strong transition-transform ring-inset group-hover/swatch:scale-115",
              color === "gray" ? "text-ink" : "text-raised",
            )}
          >
            {value === color && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      ))}
    </div>
  );
}
