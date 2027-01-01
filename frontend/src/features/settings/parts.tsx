import type { ReactNode } from "react";

/** One part of the settings: what it is on the left, the controls on the right. */
export function Part({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-x-12 gap-y-4 border-t border-line py-8 md:grid-cols-[13rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-[1.0625rem]">{title}</h2>
        {hint && <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-pretty text-ink-3">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** A choice shown by example. Arrow keys move between the choices of a group. */
export function Tile({
  name,
  checked,
  onSelect,
  label,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="group block cursor-pointer">
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="peer sr-only" />
      {/* The ring sits on top, so a picture can't cover it. */}
      <span className="relative block overflow-hidden rounded-card bg-well outline-accent after:absolute after:inset-0 after:rounded-card after:ring-1 after:ring-line after:ring-inset group-hover:after:ring-line-strong peer-checked:after:ring-2 peer-checked:after:ring-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3">
        {children}
      </span>
      <span className="mt-2 flex items-center gap-2 text-[0.8125rem] text-ink-2 peer-checked:font-medium peer-checked:text-ink">
        {label}
        {checked && <span aria-hidden className="size-1.5 rounded-[2px] bg-accent" />}
      </span>
    </label>
  );
}
