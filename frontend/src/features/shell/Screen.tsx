"use client";

import clsx from "clsx";
import { ArrowLeft, ChevronRight, PanelLeftOpen, Search } from "lucide-react";
import { Fragment, type ReactNode, type Ref } from "react";
import { IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { useTitle } from "@/lib/hooks";
import { goBack } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { AccountMenu } from "./AccountMenu";

export interface Crumb {
  label: string;
  href: string;
}

interface ScreenProps {
  /** Browser tab, and the heading in the bar on small screens. */
  title: string;
  /** Where this screen sits, above its own title. */
  crumbs?: Crumb[];
  actions?: ReactNode;
  /** Between the title and the actions, for views and filters. */
  middle?: ReactNode;
  /** The column the content sits in. */
  width?: "narrow" | "page" | "wide" | "full";
  /** The content has its own heading, so the bar only repeats it once that is out of sight. */
  quiet?: boolean;
  scrollRef?: Ref<HTMLDivElement>;
  /** A bar that stays over the lower edge while the content scrolls. */
  floating?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** One screen: a slim bar along the top edge of the opening, and what scrolls under it. */
export function Screen({
  title,
  crumbs = [],
  actions,
  middle,
  width = "wide",
  quiet,
  scrollRef,
  floating,
  className,
  children,
}: ScreenProps) {
  useTitle(title);
  const { sidebarOpen, focusMode, set } = useUi();
  const parent = crumbs.at(-1);

  return (
    <>
      <div ref={scrollRef} className="relative h-full overflow-y-auto overscroll-contain scroll-pt-16 scroll-pb-28">
        <header
          className={clsx(
            "sticky top-0 z-20 pt-[var(--inset-top)] transition-opacity duration-300 print:hidden",
            // What scrolls under it blurs away.
            "before:absolute before:inset-x-0 before:top-0 before:-bottom-3 before:-z-10 before:mask-[linear-gradient(#000_60%,transparent)] before:backdrop-blur-lg",
            focusMode && "opacity-0 focus-within:opacity-100 hover:opacity-100",
          )}
        >
          <div className="flex h-(--topbar) items-center gap-1 px-2 sm:px-3">
            {parent && (
              <IconButton label={`Back to ${parent.label}`} onClick={() => goBack(parent.href)} className="lg:hidden">
                <ArrowLeft />
              </IconButton>
            )}
            {!sidebarOpen && !focusMode && (
              <IconButton label="Show sidebar" onClick={() => set({ sidebarOpen: true })} className="max-lg:hidden">
                <PanelLeftOpen />
              </IconButton>
            )}
            <nav
              aria-label="Breadcrumb"
              className={clsx(
                "flex min-w-0 items-center gap-1 px-2 text-sm",
                quiet && (middle ? "max-lg:sr-only" : "max-lg:scroll-title"),
              )}
            >
              {crumbs.map((c) => (
                <Fragment key={c.label + c.href}>
                  <Link href={c.href} className="truncate text-ink-3 transition-colors hover:text-ink max-lg:hidden">
                    {c.label}
                  </Link>
                  <ChevronRight size={13} className="shrink-0 text-ink-3/60 max-lg:hidden" aria-hidden />
                </Fragment>
              ))}
              <span aria-current="page" className={clsx("truncate font-medium", quiet && !crumbs.length && "lg:hidden")}>
                {title}
              </span>
            </nav>
            <div className="flex min-w-0 flex-1 justify-center">{middle}</div>
            <div className="flex shrink-0 items-center gap-0.5">
              {actions}
              <IconButton
                label="Search"
                onClick={() => set({ searchOpen: true })}
                className={clsx(sidebarOpen && !focusMode && "lg:hidden")}
              >
                <Search />
              </IconButton>
              {!parent && <AccountMenu small />}
            </div>
          </div>
        </header>
        <div
          className={clsx(
            "mx-auto px-5 pt-2 pb-32 sm:px-8",
            width === "narrow" && "max-w-[47rem]",
            // Leaves room beside the text for the handles that move blocks.
            width === "page" && "max-w-[51rem] lg:px-14",
            width === "wide" && "max-w-[64rem]",
            className,
          )}
        >
          {children}
        </div>
      </div>
      {floating && (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(var(--tabbar)+12px)] z-30 flex justify-center [&>*]:pointer-events-auto">
          {floating}
        </div>
      )}
    </>
  );
}

/** The large heading at the top of a screen's content. */
export function Heading({ children, sub, aside }: { children: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 lg:mt-4">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight tracking-[-0.035em] sm:text-[2.125rem]">{children}</h1>
        {sub && <p className="mt-1.5 text-sm text-ink-2">{sub}</p>}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
    </div>
  );
}
