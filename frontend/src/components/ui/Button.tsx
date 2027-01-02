import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { Mark } from "./Mark";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent/85",
  secondary: "bg-raised text-ink shadow-lift hover:bg-well-strong",
  ghost: "text-ink-2 hover:bg-well hover:text-ink",
  danger: "bg-danger-wash text-danger hover:bg-danger hover:text-opening",
};

export const buttonClass = (variant: Variant = "secondary", size: "sm" | "md" | "lg" = "md") =>
  clsx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none",
    "transition-[background-color,color,scale] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
    size === "sm" && "h-8 px-3 text-[0.8125rem] pointer-coarse:h-9",
    size === "md" && "h-9 px-3.5 text-sm pointer-coarse:h-11",
    size === "lg" && "h-12 px-5 text-[0.9375rem]",
    VARIANT[variant]
  );

interface ButtonProps extends ComponentProps<"button"> {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  busy?: boolean;
  icon?: ReactNode;
}

export function Button({ variant, size, busy, icon, className, children, disabled, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={clsx(buttonClass(variant, size), className)}
      {...props}
    >
      {busy ? <Mark size={16} busy lit={false} /> : icon}
      {children}
    </button>
  );
}

interface IconButtonProps extends ComponentProps<"button"> {
  label: string;
  /** Shown as pressed. */
  active?: boolean;
  size?: "sm" | "md";
}

/** Square button with only an icon. The label is read out and shown on hover. */
export function IconButton({ label, active, size = "md", className, type = "button", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={clsx(
        "relative inline-grid shrink-0 place-items-center rounded-control transition-colors duration-150",
        "before:absolute before:-inset-1 before:hidden pointer-coarse:before:block",
        size === "sm" ? "size-7 [&_svg]:size-4" : "size-9 [&_svg]:size-[18px]",
        active ? "bg-well-strong text-ink" : "text-ink-3 hover:bg-well hover:text-ink",
        "disabled:pointer-events-none disabled:opacity-40",
        className
      )}
      {...props}
    />
  );
}
