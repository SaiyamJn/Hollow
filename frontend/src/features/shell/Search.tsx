"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import {
  BookPlus,
  BookText,
  CalendarDays,
  CalendarHeart,
  FilePlus2,
  FileText,
  Focus,
  House,
  ListChecks,
  Lock,
  Moon,
  Search as SearchIcon,
  Settings,
  SquareCheck,
  StickyNote,
  Sun,
  Trash2,
  Waypoints,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { Fragment, useDeferredValue, useState, type ReactNode } from "react";
import { Mark } from "@/components/ui/Mark";
import {
  currentNotebook,
  newNotebook,
  newPageAnywhere,
  notebookSealed,
  openJournal,
  sectionSealed,
  useNotebooks,
} from "@/features/library/actions";
import { fetchRecentPages, search } from "@/lib/api";
import { dueLabel, pageTitle } from "@/lib/dates";
import { comboKeys, useKeybinds, type ShortcutId } from "@/lib/keybinds";
import { matches } from "@/lib/match";
import { go } from "@/lib/nav";
import { keys } from "@/lib/query";
import { mapPath, matchRoute, notebookPath, pagePath } from "@/lib/routes";
import { flatten } from "@/lib/taskCache";
import { useTheme } from "@/lib/theme";
import { useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { useUnlock } from "@/stores/unlock";
import { newTask } from "./newMenu";

interface Result {
  id: string;
  label: string;
  /** Where it is, or what it contains. */
  detail?: string;
  icon: ReactNode;
  locked?: boolean;
  keys?: ShortcutId;
  run: () => void;
}

export default function Search() {
  const set = useUi((s) => s.set);
  const close = () => set({ searchOpen: false, searchFor: "" });
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 top-0 z-50 mx-auto flex max-h-dvh animate-pop flex-col overflow-hidden bg-raised text-ink shadow-raise outline-none max-sm:h-dvh sm:top-[12vh] sm:max-h-[68vh] sm:w-[min(620px,calc(100vw-3rem))] sm:rounded-[18px]"
        >
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Results close={close} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Results({ close }: { close: () => void }) {
  const [text, setText] = useState(() => useUi.getState().searchFor);
  const query = useDeferredValue(text.trim());
  const searching = query.length >= 2;
  const local = useLocalResults(query);
  const { data: found, isFetching } = useQuery({
    queryKey: ["search", query],
    queryFn: ({ signal }) => search(query, signal),
    enabled: searching,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });

  const groups: { heading: string; items: Result[] }[] = [];
  if (!query) {
    groups.push({ heading: "Jump back in", items: local.recent }, { heading: "Create", items: local.create });
    groups.push({ heading: "Go to", items: local.places });
  } else {
    const inContent = searching ? (found?.pages ?? []).filter((p) => !local.sealed(p)) : [];
    const snippets = new Map(inContent.map((p) => [p.id, p.snippet]));
    const named = local.pages.slice(0, 7).map((p) => ({ ...p, detail: snippets.get(p.id) ?? p.detail }));
    const shown = new Set(named.map((p) => p.id));
    groups.push(
      {
        heading: "Pages",
        items: [
          ...named,
          ...inContent
            .filter((p) => !shown.has(p.id))
            .map((p) => ({
              id: p.id,
              label: pageTitle(p.title),
              detail: p.snippet ?? `${p.notebookTitle} / ${p.sectionTitle}`,
              icon: <FileText />,
              locked: p.locked,
              run: () => go(pagePath(p)),
            })),
        ],
      },
      { heading: "Notebooks", items: local.notebooks },
      { heading: "Tasks", items: local.tasks.slice(0, 6) },
      {
        heading: "Quick notes",
        items: (searching ? (found?.notes ?? []) : []).map((n) => ({
          id: n.id,
          label: n.title || n.snippet || "Untitled note",
          detail: n.title ? n.snippet : undefined,
          icon: n.kind === "list" ? <ListChecks /> : <StickyNote />,
          run: () => go(`/quick-notes?note=${n.id}${n.archived ? "&view=archive" : ""}`),
        })),
      },
      { heading: "Commands", items: [...local.create, ...local.places].filter((c) => matches(c.label, query)) }
    );
  }
  const filled = groups.filter((g) => g.items.length);

  return (
    <Command shouldFilter={false} loop label="Search and commands" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-line px-5 pt-[var(--inset-top)]">
        {isFetching && searching ? (
          <Mark size={18} busy className="text-ink-3" />
        ) : (
          <SearchIcon size={18} className="shrink-0 text-ink-3" />
        )}
        <Command.Input
          autoFocus
          value={text}
          onValueChange={setText}
          placeholder="Search pages, notes and tasks"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <Dialog.Close className="rounded-md px-2 py-1 text-xs text-ink-3 hover:text-ink">
          <span className="max-sm:hidden">Esc</span>
          <span className="sm:hidden">Close</span>
        </Dialog.Close>
      </div>
      <Command.List className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-[calc(var(--inset-bottom)+8px)]">
        {filled.length === 0 && (
          <p role="status" className="py-14 text-center text-sm text-ink-2">
            {isFetching ? "Looking…" : `Nothing matches “${query}”.`}
          </p>
        )}
        {filled.map((g) => (
          <Command.Group
            key={g.heading}
            heading={g.heading}
            className="pb-1.5 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3"
          >
            {g.items.map((item) => (
              <Row
                key={item.id}
                item={item}
                query={query}
                onSelect={() => {
                  close();
                  item.run();
                }}
              />
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command>
  );
}

function Row({ item, query, onSelect }: { item: Result; query: string; onSelect: () => void }) {
  const bind = useKeybinds((s) => (item.keys ? s.binds[item.keys] : null));
  return (
    <Command.Item
      value={item.id}
      onSelect={onSelect}
      className="flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 py-1.5 text-sm data-[selected=true]:bg-well-strong pointer-coarse:min-h-12 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-3"
    >
      {item.icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate">
          <Highlight text={item.label} query={query} />
        </span>
        {item.detail && (
          <span className="block truncate text-xs text-ink-3">
            <Highlight text={item.detail} query={query} />
          </span>
        )}
      </span>
      {item.locked && <Lock aria-label="Locked" />}
      {bind && <kbd className="font-sans text-xs text-ink-3 max-sm:hidden">{comboKeys(bind).join(" ")}</kbd>}
    </Command.Item>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(pattern).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="bg-transparent font-medium text-accent-ink">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );
}

/** What can be found without asking the server. */
function useLocalResults(query: string) {
  const set = useUi((s) => s.set);
  const { dark, setMode } = useTheme();
  const passwords = useUnlock((s) => s.passwords);
  const { data: notebooks = [] } = useNotebooks();
  const { data: tasks } = useTasks();
  const { data: recentPages = [] } = useQuery({ queryKey: keys.recent, queryFn: () => fetchRecentPages() });
  const onPage = matchRoute(location.pathname)?.screen === "page";
  const mapOf = currentNotebook();

  const open = notebooks.filter((nb) => !notebookSealed(nb, passwords));
  const allPages = open.flatMap((nb) =>
    nb.sections.filter((s) => !sectionSealed(s, passwords)).flatMap((s) => s.pages.map((p) => ({ p, s, nb })))
  );

  const recent: Result[] = recentPages
    .filter((p) => !sectionSealed(p.section, passwords))
    .slice(0, 5)
    .map((p) => ({
      id: p.id,
      label: pageTitle(p.title),
      detail: `${p.section.notebook.title} / ${p.section.title}`,
      icon: <FileText />,
      locked: p.section.isLocked,
      run: () => go(pagePath({ id: p.id, sectionId: p.section.id, notebookId: p.section.notebookId })),
    }));

  const create: Result[] = [
    { id: "new-task", label: "New task", icon: <SquareCheck />, run: newTask },
    { id: "new-page", label: "New page", icon: <FilePlus2 />, run: () => void newPageAnywhere() },
    { id: "new-note", label: "New quick note", icon: <StickyNote />, run: () => go("/quick-notes?action=new-note") },
    { id: "journal", label: "Open today’s journal", icon: <CalendarHeart />, keys: "daily", run: () => void openJournal() },
    { id: "new-notebook", label: "New notebook", icon: <BookPlus />, run: () => void newNotebook() },
  ];
  const places: Result[] = [
    { id: "go-home", label: "Home", icon: <House />, keys: "home", run: () => go("/") },
    { id: "go-tasks", label: "Tasks", icon: <SquareCheck />, keys: "tasks", run: () => go("/tasks") },
    { id: "go-calendar", label: "Calendar", icon: <CalendarDays />, run: () => go("/calendar") },
    { id: "go-notes", label: "Quick notes", icon: <StickyNote />, keys: "quickNotes", run: () => go("/quick-notes") },
    { id: "go-notebooks", label: "Notebooks", icon: <BookText />, keys: "notebooks", run: () => go("/notebooks") },
    ...(mapOf
      ? [{ id: "go-map", label: `Map of ${mapOf.title}`, icon: <Waypoints />, keys: "graph" as const, run: () => go(mapPath(mapOf.id)) }]
      : []),
    { id: "go-settings", label: "Settings", icon: <Settings />, keys: "settings", run: () => go("/settings") },
    { id: "go-bin", label: "Recycle bin", icon: <Trash2 />, run: () => go("/recycle-bin") },
    ...(onPage
      ? [{ id: "focus", label: "Focus mode", icon: <Focus />, keys: "focus" as const, run: () => set({ focusMode: true }) }]
      : []),
    {
      id: "theme",
      label: dark ? "Switch to the light theme" : "Switch to the dark theme",
      icon: dark ? <Sun /> : <Moon />,
      keys: "theme",
      run: () => setMode(dark ? "light" : "dark"),
    },
  ];

  const lower = query.toLowerCase();
  const closeness = (title: string) => {
    const at = title.toLowerCase().indexOf(lower);
    return at === 0 ? 0 : at > 0 ? 1 : 2;
  };
  return {
    sealed: (p: { sectionId: string; notebookId: string; locked: boolean }) =>
      sectionSealed({ id: p.sectionId, notebookId: p.notebookId, isLocked: p.locked }, passwords),
    recent,
    create,
    places,
    pages: allPages
      .filter(({ p }) => matches(p.title, query))
      .sort((a, b) => closeness(a.p.title) - closeness(b.p.title) || b.p.updatedAt.localeCompare(a.p.updatedAt))
      .map<Result>(({ p, s, nb }) => ({
        id: p.id,
        label: pageTitle(p.title),
        detail: `${nb.title} / ${s.title}`,
        icon: <FileText />,
        locked: s.isLocked,
        run: () => go(pagePath({ id: p.id, sectionId: s.id, notebookId: nb.id })),
      })),
    notebooks: notebooks
      .filter((nb) => matches(nb.title, query))
      .slice(0, 5)
      .map<Result>((nb) => ({
        id: nb.id,
        label: nb.title,
        icon: <BookText />,
        locked: nb.isLocked,
        run: () => go(notebookPath(nb.id)),
      })),
    tasks: flatten(tasks)
      .filter((t) => matches(`${t.title} ${t.description}`, query))
      .sort((a, b) => Number(a.done) - Number(b.done))
      .map<Result>((t) => ({
        id: t.id,
        label: t.title,
        detail: t.done ? "Done" : t.dueAt ? dueLabel(new Date(t.dueAt)) : undefined,
        icon: <SquareCheck />,
        run: () => set({ taskDialog: { task: t } }),
      })),
  };
}
