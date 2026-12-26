import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, FileText, RotateCcw, StickyNote, Trash2 } from "lucide-react";
import {
  deletePagePermanent,
  deleteQuickNotePermanent,
  deleteTaskPermanent,
  fetchQuickNotes,
  fetchTrashedPages,
  fetchTrashedTasks,
  restorePage,
  restoreQuickNote,
  restoreTask,
} from "../lib/api";
import type { QuickNote } from "../lib/types";
import { shouldHandleItemDelete } from "../lib/keys";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { Button } from "../components/ui/button";

const DAY_MS = 24 * 60 * 60 * 1000;

function daysLeft(deletedAt?: string | null) {
  if (!deletedAt) return 7;
  return Math.max(0, Math.ceil((new Date(deletedAt).getTime() + 7 * DAY_MS - Date.now()) / DAY_MS));
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function notePreview(note: QuickNote) {
  if (note.kind === "list") return plural((note.items ?? []).filter((i) => i.text.trim()).length, "item");
  return note.content.trim().slice(0, 80) || "Empty";
}

/** What differs between the three bins; everything else is shared. */
const KINDS = {
  notes: {
    noun: "note",
    icon: StickyNote,
    restore: restoreQuickNote as (id: string) => Promise<unknown>,
    purge: deleteQuickNotePermanent,
  },
  pages: {
    noun: "page",
    icon: FileText,
    restore: restorePage as (id: string) => Promise<unknown>,
    purge: deletePagePermanent,
  },
  tasks: {
    noun: "task",
    icon: CheckSquare,
    restore: restoreTask as (id: string) => Promise<unknown>,
    purge: deleteTaskPermanent,
  },
};
type Tab = keyof typeof KINDS;

export default function RecycleBin() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initial = searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(initial === "tasks" || initial === "pages" ? initial : "notes");
  const [confirm, setConfirm] = useState<{ ids: string[]; all: boolean } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const notes = useQuery({ queryKey: ["quicknotes", "trash"], queryFn: () => fetchQuickNotes(false, true) });
  const pages = useQuery({ queryKey: ["pages", "trash"], queryFn: fetchTrashedPages });
  const tasks = useQuery({ queryKey: ["tasks", "trash"], queryFn: fetchTrashedTasks });

  const rows = {
    notes: (notes.data ?? []).map((n) => ({
      id: n.id,
      title: n.title?.trim() || (n.kind === "list" ? "List" : "Note"),
      detail: notePreview(n),
      deletedAt: n.deletedAt,
    })),
    pages: (pages.data ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      detail: `${p.notebookTitle} / ${p.sectionTitle}`,
      deletedAt: p.deletedAt,
    })),
    tasks: (tasks.data ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      detail: t.subtasks?.length ? plural(t.subtasks.length, "subtask") : "",
      deletedAt: t.deletedAt,
    })),
  };
  const kind = KINDS[tab];
  const list = rows[tab];

  const refresh = () =>
    ["quicknotes", "pages", "notebooks", "graph", "tasks"].forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
  const restore = useMutation({ mutationFn: kind.restore, onSuccess: refresh });
  const purge = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => kind.purge(id))),
    onSettled: refresh,
  });
  const busy = restore.isPending || purge.isPending;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!shouldHandleItemDelete(e) || !hoverId) return;
      e.preventDefault();
      setConfirm({ ids: [hoverId], all: false });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hoverId]);

  const tabLabel = (id: Tab, label: string) => ({ id, label: rows[id].length ? `${label} ${rows[id].length}` : label });

  return (
    <div className="page max-w-3xl animate-rise-in">
      <PageHeader title="Recycle bin" subtitle="Kept for 7 days, then gone for good.">
        {list.length > 0 && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => setConfirm({ ids: list.map((row) => row.id), all: true })}
          >
            Empty {tab}
          </Button>
        )}
        <Segmented
          label="Bin"
          options={[tabLabel("notes", "Notes"), tabLabel("pages", "Pages"), tabLabel("tasks", "Tasks")]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setHoverId(null);
          }}
        />
      </PageHeader>

      {{ notes, pages, tasks }[tab].isLoading ? (
        <p className="text-sm text-secondary">Loading…</p>
      ) : list.length === 0 ? (
        <EmptyState icon={Trash2} title={`No ${tab} in here`} subtitle={`Deleted ${tab} wait here for a week.`} />
      ) : (
        <ul key={tab} className="stagger divide-y divide-border/50">
          {list.map(({ id, title, detail, deletedAt }) => (
            <li
              key={id}
              className="flex items-center gap-4 py-3.5"
              onMouseEnter={() => setHoverId(id)}
              onMouseLeave={() => setHoverId(null)}
            >
              <kind.icon size={16} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{title}</p>
                {detail && <p className="mt-0.5 truncate text-xs text-secondary">{detail}</p>}
              </div>
              <span className="shrink-0 text-xs tabular-nums text-secondary">
                {plural(daysLeft(deletedAt), "day")} left
              </span>
              <Button variant="ghost" className="!px-2.5" disabled={busy} onClick={() => restore.mutate(id)}>
                <RotateCcw size={14} /> Restore
              </Button>
              <button
                type="button"
                disabled={busy}
                title="Delete forever"
                aria-label={`Delete ${title} forever`}
                onClick={() => setConfirm({ ids: [id], all: false })}
                className="rounded-lg p-1.5 text-secondary hover:text-danger disabled:opacity-50"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.all ? `Empty ${tab}?` : "Delete forever?"}
        message={
          confirm?.all
            ? `Permanently delete ${plural(confirm.ids.length, kind.noun)}? This can't be undone.`
            : "This can't be undone."
        }
        confirmLabel={confirm?.all ? "Empty" : "Delete"}
        confirmBusy={purge.isPending}
        onConfirm={() => {
          if (confirm) purge.mutate(confirm.ids);
          setConfirm(null);
        }}
      />
    </div>
  );
}
