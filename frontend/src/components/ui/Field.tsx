"use client";

import clsx from "clsx";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";

export const inputClass =
  "w-full rounded-control bg-well px-3 h-10 text-[0.9375rem] text-ink outline-none ring-1 ring-inset ring-line transition-shadow " +
  "hover:ring-line-strong focus:ring-2 focus:ring-accent aria-invalid:ring-danger pointer-coarse:h-12 disabled:opacity-50";

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (props: { id: string; className: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[0.8125rem] font-medium text-ink-2">
        {label}
      </label>
      {children({
        id,
        className: inputClass,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": note ? `${id}-note` : undefined,
      })}
      {note && (
        <p id={`${id}-note`} role={error ? "alert" : undefined} className={clsx("mt-1.5 text-[0.8125rem]", error ? "text-danger" : "text-ink-3")}>
          {note}
        </p>
      )}
    </div>
  );
}

/** What was wrong with a form as a whole. */
export const FormError = ({ children }: { children?: string }) =>
  children ? (
    <p role="alert" className="animate-rise rounded-control bg-danger-wash px-3 py-2.5 text-sm text-danger">
      {children}
    </p>
  ) : null;

export function PasswordInput({ className, ...props }: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...props} type={shown ? "text" : "password"} className={clsx(className, "pr-11")} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-control text-ink-3 hover:text-ink"
      >
        <Icon size={17} />
      </button>
    </div>
  );
}

/** On or off, as a switch. The label belongs to the row around it. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative h-6 w-10 shrink-0 rounded-[7px] transition-colors duration-200",
        checked ? "bg-accent" : "bg-well-strong ring-1 ring-line ring-inset"
      )}
    >
      <span
        className={clsx(
          "absolute top-1 left-1 size-4 rounded-[4px] transition-[translate,background-color] duration-200 ease-hollow",
          checked ? "translate-x-4 bg-on-accent" : "bg-ink-3"
        )}
      />
    </button>
  );
}

/** A few exclusive choices side by side. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx("inline-flex rounded-control bg-well p-0.5 ring-1 ring-line ring-inset", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.title}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={clsx(
            "inline-flex h-7.5 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[0.8125rem] font-medium whitespace-nowrap transition-colors pointer-coarse:h-9",
            o.value === value ? "bg-raised text-ink shadow-lift" : "text-ink-2 hover:text-ink"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
