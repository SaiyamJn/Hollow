"use client";

import clsx from "clsx";
import { Check, ChevronRight } from "lucide-react";
import { ContextMenu, DropdownMenu, Popover as RadixPopover } from "radix-ui";
import type { ReactNode } from "react";

/** One description for both the button menu and the right-click menu. */
export type MenuEntry =
  | "line"
  | false
  | null
  | undefined
  | {
      label: string;
      icon?: ReactNode;
      onSelect?: () => void;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      hint?: string;
      /** Choosing it leaves the menu open, for picking several. */
      stay?: boolean;
      items?: MenuEntry[];
    };

const panel =
  "z-50 max-h-[min(420px,var(--radix-popper-available-height))] min-w-48 overflow-y-auto rounded-[13px] bg-raised p-1 text-ink shadow-raise " +
  "data-[state=closed]:animate-pop-out data-[state=open]:animate-pop origin-(--radix-popper-transform-origin)";
const item =
  "flex h-8.5 cursor-default select-none items-center gap-2.5 rounded-[9px] px-2.5 text-sm outline-none pointer-coarse:h-11 " +
  "data-[highlighted]:bg-well-strong data-[disabled]:opacity-40 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-3";

/** Focus goes back to where the menu was opened, unless the choice has put it somewhere, like in a new field. */
function keepFocus(e: Event) {
  const focused = document.activeElement;
  if (focused && focused !== document.body && !(e.target as Element | null)?.contains(focused)) e.preventDefault();
}

function Entries({ items, kind: M }: { items: MenuEntry[]; kind: typeof DropdownMenu | typeof ContextMenu }) {
  return items.map((entry, i) => {
    if (!entry) return null;
    if (entry === "line") return <M.Separator key={i} className="mx-2 my-1 h-px bg-line" />;
    const body = (
      <>
        {entry.icon}
        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        {entry.hint && <span className="pl-3 text-xs text-ink-3">{entry.hint}</span>}
        {entry.checked && <Check className="text-accent-ink!" />}
      </>
    );
    if (entry.items) {
      return (
        <M.Sub key={i}>
          <M.SubTrigger disabled={entry.disabled} className={clsx(item, "data-[state=open]:bg-well-strong")}>
            {body}
            <ChevronRight />
          </M.SubTrigger>
          <M.Portal>
            <M.SubContent className={panel} sideOffset={4} collisionPadding={10}>
              <Entries items={entry.items} kind={M} />
            </M.SubContent>
          </M.Portal>
        </M.Sub>
      );
    }
    return (
      <M.Item
        key={i}
        disabled={entry.disabled}
        onSelect={(e) => {
          if (entry.stay) e.preventDefault();
          entry.onSelect?.();
        }}
        className={clsx(item, entry.danger && "text-danger [&>svg]:text-danger!")}
      >
        {body}
      </M.Item>
    );
  });
}

/** Opens from a button. */
export function Menu({
  trigger,
  items,
  align = "end",
  side,
  label,
  open,
  onOpenChange,
}: {
  trigger: ReactNode;
  items: MenuEntry[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  label?: string;
}) {
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          aria-label={label}
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={10}
          className={panel}
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={keepFocus}
        >
          <Entries items={items} kind={DropdownMenu} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const fromTouch = (e: PointerEvent | MouseEvent) => "pointerType" in e && (e.pointerType === "touch" || e.pointerType === "pen");

/**
 * The same entries on right-click, or a long press on touch screens. Turn
 * `longPress` off for things a long press picks up to drag.
 */
export function RightClick({ items, longPress = true, children }: { items: MenuEntry[]; longPress?: boolean; children: ReactNode }) {
  const ignoreTouch = (e: React.PointerEvent | React.MouseEvent) => {
    if (!longPress && fromTouch(e.nativeEvent)) e.preventDefault();
  };
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild onPointerDown={ignoreTouch} onContextMenu={ignoreTouch}>
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className={panel}
          collisionPadding={10}
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={keepFocus}
        >
          <Entries items={items} kind={ContextMenu} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** Anything else that opens from a button. */
export function Popover({
  trigger,
  children,
  align = "start",
  side,
  open,
  onOpenChange,
  className,
  label,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  label: string;
}) {
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          aria-label={label}
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={10}
          className={clsx(
            "z-50 max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-[14px] bg-raised p-3 text-ink shadow-raise outline-none",
            "origin-(--radix-popover-content-transform-origin) data-[state=closed]:animate-pop-out data-[state=open]:animate-pop",
            className
          )}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
