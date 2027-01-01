import clsx from "clsx";

/** Rounded rectangle centred in a 24-unit box, as a path. */
const square = (size: number, r: number) => {
  const a = 12 - size / 2;
  const s = size - 2 * r;
  return `M${a + r} ${a}h${s}a${r} ${r} 0 0 1 ${r} ${r}v${s}a${r} ${r} 0 0 1 -${r} ${r}h-${s}a${r} ${r} 0 0 1 -${r} -${r}v-${s}a${r} ${r} 0 0 1 ${r} -${r}z`;
};

// Same proportions as the logo: a frame, its opening, and the core inside.
const FRAME = `${square(22, 3.6)}${square(14, 1.1)}`;
const CORE = square(6, 0.7);

export function Mark({
  size = 24,
  lit = true,
  busy = false,
  className,
}: {
  size?: number;
  /** Lights the core in the accent colour. */
  lit?: boolean;
  /** The core breathes: something is loading. */
  busy?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden className={clsx("shrink-0", className)}>
      <path d={FRAME} fill="currentColor" fillRule="evenodd" />
      <path
        d={CORE}
        fill={lit ? "var(--accent)" : "currentColor"}
        className={clsx("origin-center", busy && "animate-core")}
      />
    </svg>
  );
}

/** Quiet full-area loading state. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid h-full min-h-48 w-full place-items-center">
      <Mark size={28} busy className="animate-fade text-ink/25 [animation-delay:250ms]" />
    </div>
  );
}
