import { KeyboardEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, CalendarDays, Lock, NotebookPen, Star } from "lucide-react";
import clsx from "clsx";
import {
  createQuickNote,
  fetchNotebooks,
  fetchRecentPages,
  fetchTasks,
  unlockNotebook,
  unlockSection,
} from "../lib/api";
import type { RecentPage, Task } from "../lib/types";
import { useAuthStore } from "../stores/auth";
import { useUnlockStore } from "../stores/unlock";
import { Checkbox } from "../components/Checkbox";
import { EmptyState } from "../components/EmptyState";
import { FocusChip } from "../components/FocusField";
import { Hollow } from "../components/Hollow";
import { PasswordDialog } from "../components/PasswordDialog";
import { Button } from "../components/ui/button";
import { pickGreeting } from "../lib/greetings";
import { compareTaskPriority, sortTasksByPriority } from "../lib/taskFocus";
import { useDailyNote } from "../lib/useDailyNote";
import { useTaskMutations } from "../lib/useTaskMutations";

/** Undated tasks fill the list up to this many rows. */
const TARGET_TASKS = 5;

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function pageRoute(p: RecentPage) {
  return `/notebooks/${p.section.notebookId}/sections/${p.section.id}/pages/${p.id}`;
}

export default function Home() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const [hello, setHello] = useState(() => pickGreeting());
  /** Each saved thought drops one tile into the Hollow. */
  const [drops, setDrops] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setHello(pickGreeting()), 60_000);
    return () => clearInterval(id);
  }, []);

  const { data: recent } = useQuery({ queryKey: ["recent-pages"], queryFn: () => fetchRecentPages(10) });
  const { data: notebooks } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const daily = useDailyNote({ viaNotebook: true });
  const firstName = user?.name?.split(" ")[0];

  return (
    <div className="page max-w-5xl">
      <div className="grid items-center gap-x-10 md:grid-cols-[1fr_20rem]">
        <Hollow pulse={drops} className="h-44 md:order-last md:h-80" />
        <div className="stagger">
          <p className="text-sm text-secondary">
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </p>
          <h1 className="mt-2 text-4xl font-medium leading-[1.08] tracking-[-0.045em] text-balance sm:text-5xl">
            {hello}
            {firstName && <span className="block text-accent">{firstName}</span>}
          </h1>
          <QuickCapture onCaptured={() => setDrops((n) => n + 1)} />
          <div className="mt-3">
            <Button onClick={() => daily.mutate()} disabled={daily.isPending}>
              <CalendarDays size={15} className="text-accent" />
              Today's note
            </Button>
            {daily.isError && (
              <p className="mt-2 text-xs text-danger">
                {(daily.error as any)?.response?.data?.error ?? "Couldn't open today's note."}
              </p>
            )}
          </div>
        </div>
      </div>

      {notebooks?.length === 0 ? (
        <EmptyState
          className="mt-12"
          icon={NotebookPen}
          title="A notebook is waiting for its first page"
          action={
            <Button variant="accent" onClick={() => navigate("/notebooks")}>
              Open notebooks
            </Button>
          }
        />
      ) : (
        <div className="mt-12 grid gap-x-14 gap-y-10 md:grid-cols-2">
          <RecentPages recent={recent} />
          <TodayTasks />
        </div>
      )}
    </div>
  );
}

function QuickCapture({ onCaptured }: { onCaptured: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [captured, setCaptured] = useState(false);

  const capture = useMutation({
    mutationFn: () => createQuickNote({ content: draft.trim() }),
    onSuccess: () => {
      setDraft("");
      setCaptured(true);
      onCaptured();
      window.setTimeout(() => setCaptured(false), 1800);
      void queryClient.invalidateQueries({ queryKey: ["quicknotes"] });
    },
  });
  const ready = !!draft.trim() && !capture.isPending;

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (ready) capture.mutate();
    }
  }

  return (
    <div className="mt-7">
      <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-1/60 p-2 pl-4 transition-shadow focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]">
        <textarea
          className="max-h-32 flex-1 resize-none self-center overflow-y-auto bg-transparent text-base leading-6 placeholder:text-secondary focus:outline-none focus-visible:shadow-none [field-sizing:content]"
          rows={1}
          placeholder={captured ? "Saved to quick notes" : "What's on your mind?"}
          aria-label="Quick note"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          title="Save to quick notes"
          aria-label="Save to quick notes"
          className={clsx(
            "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
            ready ? "bg-accent text-surface-0" : "bg-surface-2 text-secondary"
          )}
          disabled={!ready}
          onClick={() => capture.mutate()}
        >
          <ArrowUp size={17} />
        </button>
      </div>
      <p role="status" className="sr-only">
        {captured ? "Saved to quick notes" : ""}
      </p>
      {capture.isError && <p className="mt-2 text-xs text-danger">Couldn't save that. Your text is still here.</p>}
    </div>
  );
}

function RecentPages({ recent }: { recent?: RecentPage[] }) {
  const navigate = useNavigate();
  const { data: notebooks } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const sectionPasswords = useUnlockStore((s) => s.sectionPasswords);
  const notebookPasswords = useUnlockStore((s) => s.notebookPasswords);
  const unlockNotebookStore = useUnlockStore((s) => s.unlockNotebook);
  const setSectionPasswordStore = useUnlockStore((s) => s.setSectionPassword);

  const [unlockTarget, setUnlockTarget] = useState<{
    type: "notebook" | "section";
    id: string;
    title: string;
    notebookId?: string;
    page?: RecentPage;
  } | null>(null);

  // Consolidate multiple sealed pages belonging to the same encrypted notebook
  // into a single entry with a page count so the list isn't cluttered with duplicates.
  const sealedNotebookStats = new Map<string, { count: number; newestDate: string; sample: RecentPage }>();
  const consolidated: (RecentPage & { isSealed: boolean; sealedType?: "notebook" | "section"; sealedCount?: number })[] = [];
  const seenSealedNotebooks = new Set<string>();

  for (const p of recent ?? []) {
    const isNotebookLocked = Boolean((p.section as any).notebook?.isLocked && !notebookPasswords[p.section.notebookId]);

    if (isNotebookLocked) {
      const nid = p.section.notebookId;
      const existing = sealedNotebookStats.get(nid);
      if (!existing) {
        sealedNotebookStats.set(nid, { count: 1, newestDate: p.updatedAt, sample: p });
      } else {
        existing.count += 1;
        if (new Date(p.updatedAt).getTime() > new Date(existing.newestDate).getTime()) {
          existing.newestDate = p.updatedAt;
        }
      }
    }
  }

  for (const p of recent ?? []) {
    const isNotebookLocked = Boolean((p.section as any).notebook?.isLocked && !notebookPasswords[p.section.notebookId]);
    const isSectionLocked = Boolean(p.section.isLocked && !sectionPasswords[p.section.id]);

    if (isNotebookLocked) {
      const nid = p.section.notebookId;
      if (!seenSealedNotebooks.has(nid)) {
        seenSealedNotebooks.add(nid);
        const stats = sealedNotebookStats.get(nid);
        consolidated.push({
          ...p,
          updatedAt: stats?.newestDate ?? p.updatedAt,
          isSealed: true,
          sealedType: "notebook",
          sealedCount: stats?.count ?? 1,
        });
      }
    } else if (isSectionLocked) {
      consolidated.push({
        ...p,
        isSealed: true,
        sealedType: "section",
      });
    } else {
      consolidated.push({
        ...p,
        isSealed: false,
      });
    }
  }

  const list = consolidated.slice(0, 5);

  const openRecentPage = (p: RecentPage & { isSealed: boolean; sealedType?: "notebook" | "section" }, e: React.MouseEvent) => {
    if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (p.isSealed) {
        if (p.sealedType === "notebook") {
          setUnlockTarget({
            type: "notebook",
            id: p.section.notebookId,
            title: p.section.notebook.title,
          });
        } else {
          setUnlockTarget({
            type: "section",
            id: p.section.id,
            title: p.section.title,
            notebookId: p.section.notebookId,
            page: p,
          });
        }
      } else {
        window.history.pushState(null, "", `/notebooks/${p.section.notebookId}`);
        navigate(pageRoute(p));
      }
    }
  };

  async function handleUnlock(password: string) {
    if (!unlockTarget) return null;
    try {
      if (unlockTarget.type === "notebook") {
        await unlockNotebook(unlockTarget.id, password);
        const nb = (notebooks ?? []).find((n) => n.id === unlockTarget.id);
        const secIds = (nb?.sections ?? []).map((s) => s.id);
        unlockNotebookStore(unlockTarget.id, secIds, password);
        const target = unlockTarget;
        setUnlockTarget(null);
        navigate(`/notebooks/${target.id}`);
      } else {
        await unlockSection(unlockTarget.id, password);
        setSectionPasswordStore(unlockTarget.id, password);
        const target = unlockTarget;
        setUnlockTarget(null);
        if (target.page) {
          navigate(pageRoute(target.page));
        }
      }
      return null;
    } catch (err: any) {
      return err.response?.data?.error ?? "Incorrect password";
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-medium tracking-tight">Continue writing</h2>
      {recent && list.length === 0 && <p className="text-sm text-secondary">Pages you edit will show up here.</p>}
      <ul className="stagger divide-y divide-border/50">
        {list.map((p) => {
          const sealedNotebook = p.sealedType === "notebook";
          return (
            <li key={p.id}>
              <Link
                to={p.isSealed ? `/notebooks/${p.section.notebookId}` : pageRoute(p)}
                onClick={(e) => openRecentPage(p, e)}
                className="group flex items-baseline gap-4 py-3"
              >
                <span className="min-w-0 flex-1 transition-transform duration-300 group-hover:translate-x-1.5">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-primary transition-colors group-hover:text-accent">
                    <span className="truncate">{sealedNotebook ? p.section.notebook.title : p.title}</span>
                    {p.isSealed && <Lock size={11} className="shrink-0 text-accent" aria-label="Sealed" />}
                  </span>
                  <span className="block truncate text-xs text-secondary">
                    {sealedNotebook
                      ? `Encrypted notebook${(p.sealedCount ?? 1) > 1 ? ` · ${p.sealedCount} recent pages` : ""}`
                      : `${p.section.notebook.title} / ${p.section.title}`}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-secondary">{relativeTime(p.updatedAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <PasswordDialog
        open={unlockTarget !== null}
        onOpenChange={(open) => !open && setUnlockTarget(null)}
        title={unlockTarget ? `Unlock ${unlockTarget.type} “${unlockTarget.title}”` : "Unlock"}
        submitLabel="Unlock"
        onSubmit={handleUnlock}
      />
    </section>
  );
}

function TodayTasks() {
  const { data: tasks } = useQuery({ queryKey: ["tasks"], queryFn: fetchTasks });
  const { update } = useTaskMutations();
  /** Tasks playing their exit animation before the update is sent. */
  const [leaving, setLeaving] = useState<Set<string>>(new Set());

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setDate(endOfToday.getDate() + 1);

  const open = (tasks ?? []).filter((t) => {
    if (leaving.has(t.id)) return true;
    // The next occurrence of a repeat stays hidden until its day starts.
    return !t.done && !(t.repeatRule && t.dueAt && new Date(t.dueAt) >= endOfToday);
  });
  const isOverdue = (t: Task) => !!t.dueAt && new Date(t.dueAt) < startOfToday;
  const today = open.filter((t) => t.dueAt && new Date(t.dueAt) < endOfToday).sort(compareTaskPriority);
  const undated = sortTasksByPriority(open.filter((t) => !t.dueAt)).filter(
    (t, i) => i < TARGET_TASKS - today.length || leaving.has(t.id)
  );
  const overdue = today.filter((t) => isOverdue(t) && !leaving.has(t.id)).length;

  function complete(id: string) {
    setLeaving((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      // mutateAsync, because per-call mutate callbacks only fire for the latest call.
      void update
        .mutateAsync({ id, patch: { done: true } })
        .catch(() => undefined)
        .finally(() =>
          setLeaving((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          })
        );
    }, 420);
  }

  const groups = [
    { label: overdue ? `Today, ${overdue} overdue` : "Today", tasks: today, danger: overdue > 0 },
    { label: "No date", tasks: undated, danger: false },
  ].filter((g) => g.tasks.length > 0);

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-medium tracking-tight">Tasks</h2>
        <Link to="/tasks" className="text-xs text-secondary hover:text-accent">
          See all
        </Link>
      </div>
      {tasks && groups.length === 0 && (
        <p className="text-sm text-secondary">
          Nothing due.{" "}
          <Link to="/tasks" className="text-accent hover:underline">
            Add one
          </Link>
        </p>
      )}
      {groups.map((group) => (
        <div key={group.label} className="mb-4">
          <h3 className={clsx("section-label pt-1", group.danger && "section-label-danger")}>{group.label}</h3>
          <ul className="stagger">
            {group.tasks.map((task) => {
              const done = leaving.has(task.id);
              return (
                <li key={task.id}>
                  <div
                    className={clsx(
                      "flex items-center gap-3 py-2 text-sm transition-all delay-150 duration-300",
                      done && "translate-x-3 opacity-0"
                    )}
                  >
                    <Checkbox checked={done} disabled={done} onToggle={() => complete(task.id)} label="Mark complete" />
                    <span className={clsx("min-w-0 flex-1 truncate", done && "line-through")}>{task.title}</span>
                    {task.starred && <Star size={13} className="shrink-0 fill-accent text-accent" aria-label="Starred" />}
                    <FocusChip focus={task.focus} />
                    {isOverdue(task) && <span className="shrink-0 text-xs text-danger">Overdue</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
