import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

/** Shared empty / all-clear panel — accent icon + calm copy. */
export function EmptyState({
  icon: Icon,
  title,
  subtitle,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "flex flex-col items-center gap-4 rounded-3xl border border-dashed border-border px-6 py-14 text-center",
        className
      )}
    >
      <Icon size={24} strokeWidth={1.5} className="text-accent" />
      <div className="space-y-1.5 max-w-sm">
        <p className="text-base font-medium text-primary">{title}</p>
        {subtitle ? <p className="text-sm text-secondary leading-relaxed">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}
