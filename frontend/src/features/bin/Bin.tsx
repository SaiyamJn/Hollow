"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookMarked, FileText, ListChecks, Notebook, SquareCheck, StickyNote, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { confirm } from "@/components/ui/ask";
import { Button, IconButton } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { Empty, Failed, Rows } from "@/components/ui/States";
import { plural } from "@/features/library/actions";
import { Heading, Screen } from "@/features/shell/Screen";
import {
  deleteNote,
  deleteNotebook,
  deletePage,
  deleteSection,
  deleteTask,
  errorText,
  fetchLibraryTrash,
  fetchTrashedNotes,
  fetchTrashedPages,
  fetchTrashedTasks,
  restoreNote,
  restoreNotebook,
  restorePage,
  restoreSection,
  restoreTask,
} from "@/lib/api";
import { pageTitle } from "@/lib/dates";
import { useItemKeys } from "@/lib/itemKeys";
import { go, useQueryParam } from "@/lib/nav";
import { noteName } from "@/lib/notes";
import { keys, queryClient } from "@/lib/query";
import { notebookPath, pagePath } from "@/lib/routes";

const KEPT_DAYS = 7;
const TABS = [
  { value: "all", label: "All" },
  { value: "pages", label: "Pages" },
  { value: "notes", label: "Notes" },
  { value: "tasks", label: "Tasks" },
  { value: "notebooks", label: "Notebooks" },
] as const;
type Tab = (typeof TABS)[number]["value"];

interface Item {
  id: string;
  tab: Exclude<Tab, "all">;
  icon: typeof FileText;
  title: string;
  /** What it was part of, or what goes with it. */
  note: string;
  deletedAt: string;
  /** Where to find it after it is restored. */
  href: string;
  restore: () => Promise<unknown>;
  destroy: () => Promise<unknown>;
}

async function fetchTrash(): Promise<Item[]> {
  const [pages, notes, tasks, library] = await Promise.all([
    fetchTrashedPages(),
    fetchTrashedNotes(),
    fetchTrashedTasks(),
    fetchLibraryTrash(),
  ]);
  const items: Item[] = [
    ...pages.map((p) => ({
      id: p.id,
      tab: "pages" as const,
      icon: FileText,
      title: pageTitle(p.title),
      note: `${p.notebookTitle}, ${p.sectionTitle}`,
      deletedAt: p.deletedAt,
      href: pagePath(p),
      restore: () => restorePage(p.id),
      destroy: () => deletePage(p.id, true),
    })),
    ...notes.map((n) => ({
      id: n.id,
      tab: "notes" as const,
      icon: n.kind === "list" ? ListChecks : StickyNote,
      title: noteName(n),
      note: n.kind === "list" ? "Checklist" : "Quick note",
      deletedAt: n.deletedAt!,
      href: `/quick-notes?${n.archived ? "view=archive&" : ""}note=${n.id}`,
      restore: () => restoreNote(n.id),
      destroy: () => deleteNote(n.id, true),
    })),
    ...tasks.map((t) => ({
      id: t.id,
      tab: "tasks" as const,
      icon: SquareCheck,
      title: t.title,
      note: [t.parentTaskId ? "Subtask" : "Task", t.subtasks?.length && `with ${plural(t.subtasks.length, "subtask")}`]
        .filter(Boolean)
        .join(" "),
      deletedAt: t.deletedAt!,
      href: "/tasks",
      restore: () => restoreTask(t.id),
      destroy: () => deleteTask(t.id, true),
    })),
    ...library.sections.map((s) => ({
      id: s.id,
      tab: "notebooks" as const,
      icon: BookMarked,
      title: s.title,
      note: `Section of ${s.notebookTitle}, ${plural(s.pages, "page")}`,
      deletedAt: s.deletedAt,
      href: notebookPath(s.notebookId),
      restore: () => restoreSection(s.id),
      destroy: () => deleteSection(s.id, true),
    })),
    ...library.notebooks.map((nb) => ({
      id: nb.id,
      tab: "notebooks" as const,
      icon: Notebook,
      title: nb.title,
      note: `Notebook, ${plural(nb.pages, "page")}`,
      deletedAt: nb.deletedAt,
      href: notebookPath(nb.id),
      restore: () => restoreNotebook(nb.id),
      destroy: () => deleteNotebook(nb.id, true),
    })),
  ];
  return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

function timeLeft(deletedAt: string) {
  const days = Math.ceil((new Date(deletedAt).getTime() + KEPT_DAYS * 86_400_000 - Date.now()) / 86_400_000);
  return days > 1 ? `${days} days left` : "Last day";
}

const refresh = () =>
  Promise.all(
    [keys.trash, keys.notebooks, keys.recent, keys.notes, keys.tasks].map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );

export default function Bin() {
  const { data: items, error, refetch } = useQuery({ queryKey: keys.trash, queryFn: fetchTrash });
  const wanted = useQueryParam("tab");
  const tab: Tab = TABS.find((t) => t.value === wanted)?.value ?? "all";
  const shown = items?.filter((i) => tab === "all" || i.tab === tab);
  const [busy, setBusy] = useState<string[]>([]);

  /** Runs one action on each item, a few at a time, and says how many it couldn't do. */
  async function run(list: Item[], action: "restore" | "destroy") {
    setBusy((b) => [...b, ...list.map((i) => i.id)]);
    const left = [...list];
    const failures: unknown[] = [];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let item = left.shift(); item; item = left.shift()) await item[action]().catch((err) => failures.push(err));
      })
    );
    await refresh();
    setBusy((b) => b.filter((id) => !list.some((i) => i.id === id)));
    if (failures.length) {
      const verb = action === "restore" ? "restored" : "deleted";
      toast.error(list.length === 1 ? `That wasn't ${verb}` : `${plural(failures.length, "thing wasn't", "things weren't")} ${verb}`, {
        description: errorText(failures[0]),
      });
    }
    return !failures.length;
  }

  async function restore(item: Item) {
    if (await run([item], "restore"))
      toast("Restored", { description: item.title, action: { label: "Open", onClick: () => go(item.href) } });
  }

  async function destroy(list: Item[]) {
    const one = list.length === 1 ? list[0] : null;
    const ok = await confirm({
      title: one ? `Delete “${one.title}” for good?` : `Delete ${list.length} things for good?`,
      description: `${one ? "It" : "They"} can’t be brought back after this.`,
      action: "Delete for good",
      danger: true,
    });
    if (ok) await run(list, "destroy");
  }

  const withItem = (act: (item: Item) => void) => (id: string) => {
    const item = shown?.find((i) => i.id === id);
    if (item && !busy.includes(id)) act(item);
  };
  useItemKeys({ delete: withItem((item) => void destroy([item])), r: withItem((item) => void restore(item)) });

  return (
    <Screen title="Recycle bin" quiet width="narrow">
      <Heading
        sub="What you delete waits here for 7 days."
        aside={
          !!shown?.length && (
            <Button variant="danger" disabled={busy.length > 0} onClick={() => void destroy(shown)}>
              {tab === "all" ? "Empty the bin" : `Delete these ${shown.length}`}
            </Button>
          )
        }
      >
        Recycle bin
      </Heading>

      {!!items?.length && (
        <div className="no-scrollbar -mx-5 mb-4 overflow-x-auto px-5 sm:-mx-8 sm:px-8">
          <Segmented
            label="Show"
            value={tab}
            onChange={(value) => go(value === "all" ? "/recycle-bin" : `/recycle-bin?tab=${value}`, { replace: true })}
            options={[...TABS]}
          />
        </div>
      )}

      {!shown ? (
        error ? (
          <Failed error={error} what="the recycle bin" retry={() => void refetch()} />
        ) : (
          <Rows count={6} className="h-14" />
        )
      ) : shown.length === 0 ? (
        items!.length === 0 ? (
          <Empty title="The bin is empty">Delete something by mistake and you’ll find it here for a week.</Empty>
        ) : (
          <Empty title={`No ${tab} in the bin`} />
        )
      ) : (
        <ul className="-mx-2.5">
          {shown.map((item) => (
            <li
              key={item.id}
              data-item={item.id}
              tabIndex={0}
              className="flex items-center gap-3 rounded-[12px] py-2 pr-1.5 pl-2.5 transition-colors hover:bg-well aria-busy:opacity-50"
              aria-busy={busy.includes(item.id) || undefined}
            >
              <item.icon size={17} strokeWidth={1.75} className="shrink-0 text-ink-3" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.9375rem]">{item.title}</p>
                <p className="truncate text-[0.8125rem] text-ink-3">
                  {item.note}
                  <span className="sm:hidden">, {timeLeft(item.deletedAt).toLowerCase()}</span>
                </p>
              </div>
              <span className="shrink-0 text-xs tabular text-ink-3 max-sm:hidden">{timeLeft(item.deletedAt)}</span>
              <Button
                size="sm"
                variant="ghost"
                icon={<Undo2 size={15} />}
                aria-label={`Restore ${item.title}`}
                disabled={busy.includes(item.id)}
                onClick={() => void restore(item)}
              >
                Restore
              </Button>
              <IconButton
                size="sm"
                label={`Delete ${item.title} for good`}
                disabled={busy.includes(item.id)}
                onClick={() => void destroy([item])}
                className="-ml-2"
              >
                <Trash2 />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
