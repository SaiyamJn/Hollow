"use client";

import type { ComponentProps } from "react";
import { go } from "@/lib/nav";

/** A link inside the app. Opens new tabs and windows like any other link. */
export function Link({ href, onClick, replace, ...props }: ComponentProps<"a"> & { href: string; replace?: boolean }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(href, { replace });
      }}
      {...props}
    />
  );
}
