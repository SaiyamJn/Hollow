import clsx from "clsx";
import type { ReactNode } from "react";
import { errorText } from "@/lib/api";
import { Button } from "./Button";

/** Nothing here yet: an empty frame, what belongs in it, and how to start. */
export function Empty({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("flex flex-col items-center px-6 py-14 text-center animate-rise", className)}>
      <svg viewBox="0 0 48 48" width={48} height={48} aria-hidden className="mb-5 text-ink-3">
        <rect x="2" y="2" width="44" height="44" rx="8" fill="none" stroke="currentColor" strokeWidth="1.25" opacity=".55" />
        <rect x="10" y="10" width="28" height="28" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <rect x="18" y="18" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2.5 2.5" />
      </svg>
      <h2 className="text-base">{title}</h2>
      {children && <p className="mt-1.5 max-w-[38ch] text-sm text-pretty text-ink-2">{children}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Loading failed: say so, and offer the way out. */
export function Failed({ error, retry, what }: { error: unknown; retry?: () => void; what: string }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-14 text-center">
      <h2 className="text-base">Couldn’t load {what}</h2>
      <p className="mt-1.5 max-w-[38ch] text-sm text-ink-2">{errorText(error)}</p>
      {retry && (
        <Button className="mt-5" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Placeholder rows while a list loads. */
export function Rows({ count = 5, className = "h-11" }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className="animate-fade space-y-2 [animation-delay:150ms]">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={clsx("animate-shimmer rounded-control bg-well", className)} style={{ animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}
