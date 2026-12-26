import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ReactNode } from "react";
import { X } from "lucide-react";
import clsx from "clsx";

export const Dialog = DialogPrimitive.Root;

export function DialogContent({
  title,
  children,
  className,
  style,
  hideHeader = false,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  hideHeader?: boolean;
}) {
  const hasWidthOverride = className?.includes("max-w-");
  const hasHeightOverride = className?.includes("max-h-");
  const hasOverflowOverride = className?.includes("overflow-");
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60 sm:backdrop-blur-[3px] animate-fade-in" />
      <DialogPrimitive.Content
        data-hollow-dialog=""
        style={style}
        className={clsx(
          "fixed left-1/2 top-1/2 z-50 w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2",
          "rounded-2xl border border-border bg-[var(--surface-1)] p-6 text-primary shadow-pop",
          !hasHeightOverride && "max-h-[min(90dvh,44rem)]",
          !hasOverflowOverride && "overflow-y-auto overscroll-contain overflow-x-hidden",
          "focus:outline-none animate-pop-in",
          !hasWidthOverride && "max-w-sm",
          className
        )}
      >
        <div className={clsx(hideHeader ? "sr-only" : "mb-5 flex items-start justify-between gap-3")}>
          <DialogPrimitive.Title className="text-lg font-medium leading-6 tracking-tight">{title}</DialogPrimitive.Title>
          {!hideHeader && (
            <DialogPrimitive.Close
              aria-label="Close"
              className="-mr-1.5 shrink-0 rounded-lg p-1.5 text-secondary hover:bg-accent-soft hover:text-primary"
            >
              <X size={16} />
            </DialogPrimitive.Close>
          )}
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
