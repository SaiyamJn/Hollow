import clsx from "clsx";
import { Ellipsis, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "./Button";
import { Link } from "./Link";
import { Menu, RightClick, type MenuEntry } from "./Menu";

export interface RailItem {
  href: string;
  name: string;
  icon: ReactNode;
  active: boolean;
  count?: number;
  menu?: MenuEntry[];
}

/** One group of places in the sidebar. */
export function RailGroup({
  title,
  add,
  items,
  empty,
}: {
  title?: string;
  add?: { label: string; run: () => void };
  items: RailItem[];
  empty?: string;
}) {
  return (
    <section className="mb-4">
      {title && (
        <div className="flex h-8 items-center justify-between pr-0 pl-2.5">
          <h2 className="text-xs font-normal tracking-normal text-ink-3">{title}</h2>
          {add && (
            <IconButton label={add.label} size="sm" onClick={add.run}>
              <Plus />
            </IconButton>
          )}
        </div>
      )}
      {!items.length && empty && <p className="px-2.5 pb-1 text-[0.8125rem] text-ink-3">{empty}</p>}
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.href}>
            <Item {...item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Item({ href, name, icon, active, count, menu }: RailItem) {
  const row = (
    <div
      className={clsx(
        "group/rail relative flex h-9 items-center rounded-[11px] text-[0.875rem] transition-colors",
        active ? "bg-accent-soft text-accent-ink" : "text-ink-2 hover:bg-well hover:text-ink",
      )}
    >
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-[11px] pr-2 pl-2.5 [&>svg]:size-4 [&>svg]:shrink-0"
      >
        <span className="grid w-4 shrink-0 place-items-center [&>svg]:size-4">{icon}</span>
        <span className={clsx("min-w-0 flex-1 truncate", active && "font-medium")}>{name}</span>
        {!!count && (
          <span
            className={clsx("text-xs tabular opacity-80", menu && "group-focus-within/rail:opacity-0 group-hover/rail:opacity-0")}
          >
            {count}
          </span>
        )}
      </Link>
      {menu && (
        <div className="absolute right-1">
          <Menu
            label={`Actions for ${name}`}
            items={menu}
            trigger={
              <IconButton
                label={`Actions for ${name}`}
                size="sm"
                className="opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
              >
                <Ellipsis />
              </IconButton>
            }
          />
        </div>
      )}
    </div>
  );
  return menu ? <RightClick items={menu}>{row}</RightClick> : row;
}

/** The same places as a row that scrolls sideways, where there is no sidebar. */
export function RailChips({ label, items, children }: { label: string; items: RailItem[]; children?: ReactNode }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 py-1 sm:-mx-8 sm:px-8">
      {items.map(({ href, name, icon, active, count, menu }) => {
        const chip = (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[0.8125rem] font-medium whitespace-nowrap ring-1 transition-colors ring-inset [&_svg]:size-3.5",
              active ? "bg-accent-soft text-accent-ink ring-accent/35" : "text-ink-2 ring-line hover:bg-well hover:text-ink",
            )}
          >
            {icon}
            {name}
            {!!count && <span className="text-xs tabular opacity-70">{count}</span>}
          </Link>
        );
        return menu ? (
          <RightClick key={href} items={menu}>
            {chip}
          </RightClick>
        ) : (
          chip
        );
      })}
      {children}
    </nav>
  );
}
