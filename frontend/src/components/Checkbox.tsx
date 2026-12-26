import clsx from "clsx";

/** Round check whose tick draws itself in. */
export function Checkbox({
  checked,
  onToggle,
  label = checked ? "Mark incomplete" : "Mark complete",
  disabled,
  size = 18,
}: {
  checked: boolean;
  onToggle: () => void;
  label?: string;
  disabled?: boolean;
  size?: number;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      style={{ width: size, height: size }}
      className={clsx("check shrink-0", checked && "check-on")}
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden>
        <path d="M4 8.4 6.9 11 12 5.4" pathLength={1} />
      </svg>
    </button>
  );
}
