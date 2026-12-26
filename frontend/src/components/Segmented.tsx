import type { CSSProperties } from "react";
import clsx from "clsx";

/** Equal-width options with a sliding thumb. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={clsx("w-fit rounded-full border border-border p-1", className)}>
      <div
        role="group"
        aria-label={label}
        className="slider"
        style={{ "--n": options.length, "--i": options.findIndex((o) => o.id === value) } as CSSProperties}
      >
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === value}
            onClick={() => onChange(o.id)}
            className={clsx(
              "rounded-full px-3 py-1 text-xs font-medium",
              o.id === value ? "text-accent" : "text-secondary hover:text-primary"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
