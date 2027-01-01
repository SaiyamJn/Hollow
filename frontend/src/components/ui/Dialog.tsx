"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { Dialog as Radix } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { IconButton } from "./Button";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Hide the heading when the content has its own. It is still read out. */
  hideTitle?: boolean;
  description?: string;
  width?: "sm" | "md" | "lg";
  children: ReactNode;
  /** Buttons along the bottom edge. */
  footer?: ReactNode;
  onOpenAutoFocus?: ComponentProps<typeof Radix.Content>["onOpenAutoFocus"];
  className?: string;
}

export const overlay = "fixed inset-0 z-50 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade";
export const frame = "pointer-events-none fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6";
export const surface = clsx(
  "pointer-events-auto flex max-h-[92dvh] w-full flex-col bg-raised text-ink shadow-raise outline-none",
  "rounded-t-[22px] pb-[var(--inset-bottom)] data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet",
  "sm:max-h-[86dvh] sm:rounded-[18px] sm:pb-0 sm:data-[state=closed]:animate-pop-out sm:data-[state=open]:animate-pop"
);

/** Centred dialog on larger screens, a sheet from the bottom on phones. */
export function Dialog({
  open,
  onOpenChange,
  title,
  hideTitle,
  description,
  width = "sm",
  children,
  footer,
  onOpenAutoFocus,
  className,
}: DialogProps) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className={overlay} />
        <div className={frame}>
          <Radix.Content
            {...(description ? {} : { "aria-describedby": undefined })}
            onOpenAutoFocus={onOpenAutoFocus}
            onInteractOutside={(e) => {
              // "Undo" in a notification doesn't close what is open.
              if ((e.detail.originalEvent.target as Element | null)?.closest?.("[data-sonner-toaster]")) e.preventDefault();
            }}
            className={clsx(
              surface,
              width === "sm" && "sm:max-w-[420px]",
              width === "md" && "sm:max-w-[560px]",
              width === "lg" && "sm:max-w-[760px]",
              className
            )}
          >
            <header className={clsx("flex items-start gap-3 px-5 pt-5", hideTitle && "sr-only")}>
              <div className="min-w-0 flex-1">
                <Radix.Title className="text-[1.0625rem] leading-snug">{title}</Radix.Title>
                {description && <Radix.Description className="mt-1 text-sm text-ink-2">{description}</Radix.Description>}
              </div>
              <Radix.Close asChild>
                <IconButton label="Close" size="sm" className="-mt-1 -mr-1">
                  <X />
                </IconButton>
              </Radix.Close>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
            {footer && <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
          </Radix.Content>
        </div>
      </Radix.Portal>
    </Radix.Root>
  );
}
