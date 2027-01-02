"use client";

import clsx from "clsx";
import { BookText, CalendarDays, House, Plus, SquareCheck, StickyNote } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "@/components/ui/Link";
import { Menu } from "@/components/ui/Menu";
import { useNow } from "@/lib/hooks";
import { comboKeys, useKeybinds, type ShortcutId } from "@/lib/keybinds";
import type { Route, ScreenName } from "@/lib/routes";
import { dueToday } from "@/lib/taskLists";
import { useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { Connection } from "./Connection";
import { newMenu } from "./newMenu";

const ITEMS: { href: string; label: string; short?: string; icon: ReactNode; bind: ShortcutId; screens: ScreenName[] }[] = [
  { href: "/", label: "Home", icon: <House />, bind: "home", screens: ["home"] },
  { href: "/notebooks", label: "Notebooks", icon: <BookText />, bind: "notebooks", screens: ["notebooks", "notebook", "page"] },
  { href: "/quick-notes", label: "Quick notes", short: "Notes", icon: <StickyNote />, bind: "quickNotes", screens: ["notes"] },
  { href: "/calendar", label: "Calendar", icon: <CalendarDays />, bind: "calendar", screens: ["calendar"] },
  { href: "/tasks", label: "Tasks", icon: <SquareCheck />, bind: "tasks", screens: ["tasks"] },
];

const Tip = ({ label, bind }: { label: string; bind: ShortcutId }) => {
  const combo = useKeybinds((s) => s.binds[bind]);
  return (
    <span aria-hidden className="dock-tip rounded-[9px] bg-raised px-2.5 py-1 text-xs whitespace-nowrap text-ink shadow-raise">
      {label}
      <kbd className="ml-2 font-sans text-accent-ink">{comboKeys(combo).join(" ")}</kbd>
    </span>
  );
};

/** Where to go, and one button to create: one floating bar, the same on every screen size. */
export function Dock({ route }: { route: Route }) {
  const { data: tasks } = useTasks();
  const waiting = dueToday(tasks, useNow()).length;
  const { createOpen, set } = useUi();
  const binds = useKeybinds((s) => s.binds);
  const at = ITEMS.findIndex((i) => i.screens.includes(route.screen));

  return (
    <div
      data-tabbar
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 bg-[linear-gradient(transparent,color-mix(in_srgb,var(--opening)_88%,transparent)_70%)] px-2 pt-8 sm:px-3 pb-[calc(0.875rem+var(--inset-bottom))] lg:rounded-b-opening print:hidden [&>*]:pointer-events-auto"
    >
      <Connection className="bg-raised! shadow-raise lg:hidden" />
      <div
        // Room for the name of where you are, by its length.
        style={
          {
            "--word": `${(ITEMS[at]?.label.length ?? 0) * 0.47}rem`,
            "--short": `${(ITEMS[at]?.short ?? ITEMS[at]?.label ?? "").length * 0.47}rem`,
          } as CSSProperties
        }
        className="dock flex items-center gap-1.5 rounded-full p-1.5 glass shadow-raise"
      >
        <nav aria-label="Main" className="relative flex">
          <span
            aria-hidden
            style={{ "--at": Math.max(at, 0) } as CSSProperties}
            className={clsx(
              "dock-light absolute inset-y-0 left-0 rounded-full bg-accent shadow-[0_0_24px_-4px_var(--accent)]",
              at < 0 && "opacity-0",
            )}
          />
          {ITEMS.map(({ href, label, short, icon, bind }, i) => {
            const active = i === at;
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "dock-item relative flex h-11 items-center rounded-full [&>svg]:mx-auto [&>svg]:size-[1.1875rem] [&>svg]:shrink-0",
                  active ? "px-3 text-on-accent sm:px-3.5" : "text-ink-2 hover:text-ink",
                )}
              >
                {icon}
                {active && (
                  <span className="dock-name flex-1 truncate pl-2 text-[0.8125rem] font-semibold">
                    {short ? (
                      <>
                        <span className="sm:hidden">{short}</span>
                        <span className="max-sm:hidden">{label}</span>
                      </>
                    ) : (
                      label
                    )}
                  </span>
                )}
                {href === "/tasks" && !active && waiting > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[0.625rem] leading-none font-semibold tabular text-on-accent"
                  >
                    {waiting > 9 ? "9+" : waiting}
                  </span>
                )}
                {!active && <Tip label={label} bind={bind} />}
              </Link>
            );
          })}
        </nav>
        <Menu
          align="end"
          side="top"
          label="Create"
          open={createOpen}
          onOpenChange={(createOpen) => set({ createOpen })}
          items={newMenu(binds)}
          trigger={
            <button
              type="button"
              aria-label="Create"
              className="group/new relative grid size-11 shrink-0 place-items-center rounded-full text-accent-ink ring-1 ring-accent/45 transition-colors ring-inset hover:bg-accent-soft data-[state=open]:bg-accent-soft"
            >
              <Plus size={20} className="transition-transform duration-300 ease-hollow group-data-[state=open]/new:rotate-135" />
              {!createOpen && <Tip label="Create" bind="create" />}
            </button>
          }
        />
      </div>
    </div>
  );
}
