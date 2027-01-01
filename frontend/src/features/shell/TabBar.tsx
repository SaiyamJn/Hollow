"use client";

import clsx from "clsx";
import { BookText, CalendarDays, House, Plus, SquareCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/components/ui/Link";
import { Menu } from "@/components/ui/Menu";
import type { Route, ScreenName } from "@/lib/routes";
import { Connection } from "./Connection";
import { newMenu } from "./newMenu";

const tabs: ({ href: string; label: string; icon: ReactNode; screens: ScreenName[] } | null)[] = [
  { href: "/", label: "Home", icon: <House />, screens: ["home"] },
  { href: "/notebooks", label: "Notes", icon: <BookText />, screens: ["notebooks", "notebook", "page", "map", "notes"] },
  null,
  { href: "/tasks", label: "Tasks", icon: <SquareCheck />, screens: ["tasks"] },
  { href: "/calendar", label: "Calendar", icon: <CalendarDays />, screens: ["calendar"] },
];

/** The frame on phones and tablets: where to go, and one button to create. */
export function TabBar({ route }: { route: Route }) {
  return (
    <div data-tabbar className="fixed inset-x-0 bottom-0 z-30 lg:hidden print:hidden">
      <Connection className="mb-2 bg-raised shadow-raise" />
      <nav
        aria-label="Main"
        className="grid h-(--tabbar) grid-cols-5 border-t border-line bg-frame pb-[var(--inset-bottom)]"
      >
        {tabs.map((tab) => {
          if (!tab) {
            return (
              <div key="new" className="grid place-items-center">
                <Menu
                  align="center"
                  side="top"
                  label="Create"
                  items={newMenu()}
                  trigger={
                    <button
                      type="button"
                      aria-label="Create"
                      className="grid size-11 place-items-center rounded-[13px] bg-ink text-opening transition-transform active:scale-95"
                    >
                      <Plus size={21} />
                    </button>
                  }
                />
              </div>
            );
          }
          const active = tab.screens.includes(route.screen);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "relative flex flex-col items-center justify-center gap-1 text-2xs transition-colors [&_svg]:size-5",
                active ? "text-ink" : "text-ink-3"
              )}
            >
              {active && <span aria-hidden className="absolute top-1.5 size-1 rounded-[1.5px] bg-accent" />}
              {tab.icon}
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
