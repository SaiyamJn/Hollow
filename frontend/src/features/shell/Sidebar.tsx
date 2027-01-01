"use client";

import clsx from "clsx";
import { CalendarDays, ChevronRight, House, Lock, PanelLeftClose, Plus, Search, SquareCheck, StickyNote } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Mark } from "@/components/ui/Mark";
import { Menu, RightClick, type MenuEntry } from "@/components/ui/Menu";
import {
  newNotebook,
  newPage,
  notebookMenu,
  notebookSealed,
  pageMenu,
  sectionMenu,
  sectionSealed,
  unlockWith,
  useNotebooks,
} from "@/features/library/actions";
import { pageTitle } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { comboKeys, useKeybinds } from "@/lib/keybinds";
import { notebookPath, pagePath, type Route } from "@/lib/routes";
import { dueToday } from "@/lib/taskLists";
import type { Notebook, Section } from "@/lib/types";
import { useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { useUnlock } from "@/stores/unlock";
import { AccountMenu } from "./AccountMenu";
import { Connection } from "./Connection";
import { newMenu } from "./newMenu";

const row =
  "group/row relative flex h-8 w-full items-center gap-2 rounded-[9px] pr-1.5 text-left text-[0.8438rem] transition-colors";
const rest = "text-ink-2 hover:bg-well hover:text-ink";
const current = "bg-well-strong text-ink";

/** The light in the core: where you are. */
const Here = () => <span aria-hidden className="absolute right-2.5 size-1.5 rounded-[2px] bg-accent" />;

export function Sidebar({ route }: { route: Route }) {
  const set = useUi((s) => s.set);
  const palette = useKeybinds((s) => s.binds.palette);
  const { data: tasks } = useTasks();
  const now = useNow();
  const waiting = dueToday(tasks, now).length;

  const nav: { screen: Route["screen"]; href: string; label: string; icon: ReactNode; count?: number }[] = [
    { screen: "home", href: "/", label: "Home", icon: <House /> },
    { screen: "tasks", href: "/tasks", label: "Tasks", icon: <SquareCheck />, count: waiting },
    { screen: "calendar", href: "/calendar", label: "Calendar", icon: <CalendarDays /> },
    { screen: "notes", href: "/quick-notes", label: "Quick notes", icon: <StickyNote /> },
  ];

  return (
    <aside className="flex w-66 shrink-0 flex-col pt-3">
      <div className="flex items-center gap-2 pr-3 pl-4">
        <Link href="/" className="flex flex-1 items-center gap-2.5 rounded-control py-1">
          <Mark size={22} />
          <span className="text-[1.0625rem] font-medium tracking-[-0.03em]">Hollow</span>
        </Link>
        <IconButton label="Hide sidebar" size="sm" onClick={() => set({ sidebarOpen: false })}>
          <PanelLeftClose />
        </IconButton>
      </div>

      <div className="mt-4 flex gap-1.5 px-3">
        <button
          type="button"
          onClick={() => set({ searchOpen: true })}
          className="flex h-9 flex-1 items-center gap-2.5 rounded-control bg-well px-2.5 text-[0.8438rem] text-ink-3 ring-1 ring-line transition-colors ring-inset hover:text-ink"
        >
          <Search size={15} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="font-sans text-2xs">{comboKeys(palette).join(" ")}</kbd>
        </button>
        <Menu
          align="start"
          label="Create"
          items={newMenu()}
          trigger={
            <button
              type="button"
              aria-label="Create"
              title="Create"
              className="grid size-9 shrink-0 place-items-center rounded-control bg-ink text-opening transition-colors hover:bg-ink/85"
            >
              <Plus size={17} />
            </button>
          }
        />
      </div>

      <nav aria-label="Main" className="mt-4 space-y-0.5 px-3">
        {nav.map(({ screen, href, label, icon, count }) => {
          const active = route.screen === screen;
          return (
            <Link
              key={screen}
              href={href}
              aria-current={active ? "page" : undefined}
              className={clsx(row, "px-2.5 [&_svg]:size-4 [&_svg]:shrink-0", active ? current : rest)}
            >
              {icon}
              <span className="flex-1">{label}</span>
              {active ? <Here /> : !!count && <span className="tabular text-xs text-ink-3">{count}</span>}
            </Link>
          );
        })}
      </nav>

      <Tree route={route} />
      <Connection />
      <AccountMenu active={route.screen === "settings"} />
    </aside>
  );
}

function Tree({ route }: { route: Route }) {
  const { data: notebooks } = useNotebooks();
  return (
    <>
      <div className="mt-6 flex items-center justify-between pr-3 pl-5.5">
        <Link
          href="/notebooks"
          aria-current={route.screen === "notebooks" ? "page" : undefined}
          className={clsx("text-xs hover:text-ink", route.screen === "notebooks" ? "text-ink" : "text-ink-3")}
        >
          Notebooks
        </Link>
        <IconButton label="New notebook" size="sm" onClick={() => void newNotebook()}>
          <Plus />
        </IconButton>
      </div>
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto fade-bottom px-3 pb-7">
        {notebooks?.length === 0 && (
          <p className="px-2.5 py-1.5 text-[0.8125rem] text-ink-3">A notebook holds sections, and sections hold pages.</p>
        )}
        <ul className="space-y-0.5">
          {notebooks?.map((nb) => (
            <NotebookNode key={nb.id} notebook={nb} route={route} />
          ))}
        </ul>
      </div>
    </>
  );
}

function Node({
  label,
  depth,
  active,
  open,
  onToggle,
  sealed,
  locked,
  menu,
  action,
  children,
  ...target
}: {
  label: string;
  depth: 0 | 1;
  active?: boolean;
  open: boolean;
  onToggle: () => void;
  sealed: boolean;
  locked: boolean;
  menu: MenuEntry[];
  action?: ReactNode;
  children?: ReactNode;
} & ({ href: string } | { onPress: () => void })) {
  const text = (
    <span className={clsx("min-w-0 flex-1 truncate text-left", depth === 0 && "font-medium text-ink")}>{label}</span>
  );
  const textClass = "flex h-full min-w-0 flex-1 items-center rounded-[9px]";
  return (
    <li>
      <RightClick items={menu}>
        <div className={clsx(row, active ? current : rest, depth === 0 ? "pl-1" : "pl-5")}>
          <button
            type="button"
            aria-label={open ? `Fold ${label}` : `Unfold ${label}`}
            aria-expanded={open}
            onClick={onToggle}
            className="grid size-5 shrink-0 place-items-center rounded-md text-ink-3 hover:text-ink"
          >
            {sealed ? (
              <Lock size={12} />
            ) : (
              <ChevronRight size={14} className={clsx("transition-transform duration-200", open && "rotate-90")} />
            )}
          </button>
          {"href" in target ? (
            <Link href={target.href} aria-current={active ? "page" : undefined} className={textClass}>
              {text}
            </Link>
          ) : (
            <button type="button" onClick={target.onPress} className={textClass}>
              {text}
            </button>
          )}
          {locked && !sealed && <Lock size={11} className="text-ink-3 group-hover/row:hidden" aria-label="Locked" />}
          <span className="hidden group-focus-within/row:flex group-hover/row:flex">{action}</span>
          {active && <Here />}
        </div>
      </RightClick>
      {open && children}
    </li>
  );
}

const Add = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className="grid size-6 place-items-center rounded-md text-ink-3 hover:bg-well-strong hover:text-ink"
  >
    <Plus size={14} />
  </button>
);

function NotebookNode({ notebook, route }: { notebook: Notebook; route: Route }) {
  const passwords = useUnlock((s) => s.passwords);
  const open = useUi((s) => s.expanded[notebook.id]);
  const toggle = useUi((s) => s.toggleExpanded);
  const sealed = notebookSealed(notebook, passwords);
  const inside = route.params.notebookId === notebook.id;

  // Opening something inside unfolds the way to it, once.
  useEffect(() => {
    if (inside) toggle(notebook.id, true);
  }, [inside, notebook.id, toggle]);

  return (
    <Node
      depth={0}
      label={notebook.title}
      href={notebookPath(notebook.id)}
      active={inside && !route.params.pageId}
      open={!!open && !sealed}
      sealed={sealed}
      locked={notebook.isLocked}
      menu={notebookMenu(notebook, passwords)}
      onToggle={() => {
        if (!sealed) return toggle(notebook.id);
        void unlockWith("notebooks", notebook).then((ok) => ok && toggle(notebook.id, true));
      }}
    >
      <ul className="mt-0.5 space-y-0.5">
        {notebook.sections.map((s) => (
          <SectionNode key={s.id} section={s} route={route} />
        ))}
      </ul>
    </Node>
  );
}

function SectionNode({ section, route }: { section: Section; route: Route }) {
  const passwords = useUnlock((s) => s.passwords);
  const open = useUi((s) => s.expanded[section.id]);
  const toggle = useUi((s) => s.toggleExpanded);
  const sealed = sectionSealed(section, passwords);
  const inside = route.params.sectionId === section.id;

  useEffect(() => {
    if (inside) toggle(section.id, true);
  }, [inside, section.id, toggle]);

  const flip = () => {
    if (!sealed) return toggle(section.id);
    void unlockWith("sections", section).then((ok) => ok && toggle(section.id, true));
  };
  return (
    <Node
      depth={1}
      label={section.title}
      onPress={flip}
      open={!!open && !sealed}
      sealed={sealed}
      locked={section.isLocked}
      menu={sectionMenu(section, passwords)}
      onToggle={flip}
      action={<Add label={`New page in ${section.title}`} onClick={() => void newPage(section)} />}
    >
      <ul className="relative mt-0.5 space-y-0.5 before:absolute before:inset-y-0 before:left-7.5 before:w-px before:bg-line">
        {section.pages.map((page) => (
          <PageNode
            key={page.id}
            title={pageTitle(page.title)}
            href={pagePath({ id: page.id, sectionId: section.id, notebookId: section.notebookId })}
            active={route.params.pageId === page.id}
            menu={pageMenu(page, section)}
          />
        ))}
        {section.pages.length === 0 && <li className="py-1 pl-10.5 text-[0.8125rem] text-ink-3">No pages yet</li>}
      </ul>
    </Node>
  );
}

function PageNode({ title, href, active, menu }: { title: string; href: string; active: boolean; menu: MenuEntry[] }) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <li ref={ref}>
      <RightClick items={menu}>
        <Link href={href} aria-current={active ? "page" : undefined} className={clsx(row, "pr-6 pl-10.5", active ? current : rest)}>
          <span className="truncate">{title}</span>
          {active && <Here />}
        </Link>
      </RightClick>
    </li>
  );
}
