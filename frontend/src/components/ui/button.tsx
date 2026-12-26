import { ButtonHTMLAttributes, forwardRef } from "react";
import clsx from "clsx";

type Variant = "default" | "accent" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

const styles: Record<Variant, string> = {
  default: "border border-border text-primary hover:border-accent/40 hover:bg-accent-soft",
  accent: "bg-accent text-surface-0 hover:brightness-110",
  ghost: "text-secondary hover:bg-accent-soft hover:text-primary",
  danger: "bg-danger/10 text-danger hover:bg-danger/20",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "default", className, ...props }, ref) => (
    <button
      ref={ref}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium",
        "transition-all duration-150 active:scale-[0.97]",
        "disabled:opacity-50 disabled:pointer-events-none",
        styles[variant],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";
