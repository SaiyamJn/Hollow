import clsx from "clsx";
import { tick } from "@/lib/tick";

/**
 * The checkbox is a small Hollow mark: an empty frame whose core fills in when
 * something is done.
 */
export function Check({
  checked,
  onChange,
  label,
  color,
  size = 20,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  /** Tints the frame, e.g. with the task's focus colour. */
  color?: string;
  size?: number;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        tick();
        onChange();
      }}
      style={{ width: size, height: size, color: checked ? undefined : color }}
      className={clsx(
        "group/check relative grid shrink-0 place-items-center rounded-[28%] border-[1.75px] transition-colors duration-200",
        "after:absolute after:-inset-2.5 disabled:opacity-40",
        checked ? "border-accent" : color ? "border-current" : "border-ink-3/70 hover:border-ink-2",
        className
      )}
    >
      <span
        className={clsx(
          "size-[54%] rounded-[24%] transition-[scale,opacity,background-color] duration-250 ease-hollow",
          checked
            ? "scale-100 bg-accent"
            : "scale-40 bg-current opacity-0 hover:group-hover/check:scale-75 group-hover/check:opacity-35"
        )}
      />
    </button>
  );
}
