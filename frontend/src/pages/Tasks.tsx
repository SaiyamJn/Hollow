import { KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckSquare, ChevronRight, Pencil, Plus, Star, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Link } from "react-router-dom";
import { createTask, fetchTasks } from "../lib/api";
import { formatRepeatLabel } from "../lib/taskRepeat";
import { sortTasksByPriority } from "../lib/taskFocus";
import { shouldHandleItemDelete } from "../lib/keys";
import type { Task } from "../lib/types";
import { useTaskMutations, type TaskPatch } from "../lib/useTaskMutations";
import { Checkbox } from "../components/Checkbox";
import { EmptyState } from "../components/EmptyState";
import { FocusChip } from "../components/FocusField";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { DueChip } from "../components/DueChip";
import { EisenhowerBoard, KanbanBoard } from "../components/TaskBoards";
import { useTaskEditor } from "../components/TaskEditor";
import { useTaskClasses } from "../components/useTaskClasses";

type GroupName = "Starred" | "Overdue" | "Today" | "Upcoming" | "No date";
type TasksLayout = "list" | "matrix" | "kanban";

const LAYOUTS = [
  { id: "list", label: "List" },
  { id: "matrix", label: "Matrix" },
  { id: "kanban", label: "Board" },
] as const;

/** Next occurrence of a repeat stays off Tasks (incl. Upcoming) until its day starts.
 *  One-off future tasks still appear under Upcoming. */
function isDeferredRepeat(task: Task, endOfToday: Date) {
  if (task.done || !task.repeatRule || !task.dueAt) return false;
  return new Date(task.dueAt) >= endOfToday;
}

function groupOpenTasks(tasks: Task[]): [GroupName, Task[]][] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday);
  endOfToday.setDate(endOfToday.getDate() + 1);

  const open = tasks.filter((t) => !t.done && !isDeferredRepeat(t, endOfToday));
  const starred = sortTasksByPriority(open.filter((t) => t.starred));
  const rest = open.filter((t) => !t.starred);

  const groups: Record<Exclude<GroupName, "Starred">, Task[]> = {
    Overdue: [],
    Today: [],
    Upcoming: [],
    "No date": [],
  };
  for (const task of rest) {
    if (!task.dueAt) groups["No date"].push(task);
    else {
      const due = new Date(task.dueAt);
      if (due < startOfToday) groups.Overdue.push(task);
      else if (due < endOfToday) groups.Today.push(task);
      else groups.Upcoming.push(task);
    }
  }

  groups.Overdue = sortTasksByPriority(groups.Overdue);
  groups.Today = sortTasksByPriority(groups.Today);
  groups.Upcoming = sortTasksByPriority(groups.Upcoming);
  groups["No date"] = sortTasksByPriority(groups["No date"]);

  const ordered: [GroupName, Task[]][] = [];
  if (starred.length) ordered.push(["Starred", starred]);
  for (const name of ["Overdue", "Today", "Upcoming", "No date"] as const) {
    if (groups[name].length) ordered.push([name, groups[name]]);
  }
  return ordered;
}

export default function Tasks() {
  const [quickAdd, setQuickAdd] = useState("");
  const [layout, setLayout] = useState<TasksLayout>("list");
  const [hoverTaskId, setHoverTaskId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(["Completed"]));

  /** Board fills the viewport — lock shell scroll so only columns scroll. */
  useEffect(() => {
    if (layout !== "kanban") return;
    const main = document.querySelector("main");
    if (!(main instanceof HTMLElement)) return;
    const prev = main.style.overflowY;
    main.style.overflowY = "hidden";
    return () => {
      main.style.overflowY = prev;
    };
  }, [layout]);

  const { data: tasks } = useQuery({ queryKey: ["tasks"], queryFn: fetchTasks });
  const { classes, defaultClass, filtered, filterBar, selected } = useTaskClasses(tasks);
  const { update, remove, invalidate } = useTaskMutations();
  const createSubtask = useMutation({ mutationFn: createTask, onSuccess: invalidate });
  const editor = useTaskEditor({ groups: classes, defaultGroup: defaultClass, onCreated: () => setQuickAdd("") });

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (!shouldHandleItemDelete(e) || !hoverTaskId) return;
      e.preventDefault();
      remove.mutate(hoverTaskId);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hoverTaskId, remove]);

  const target = selected ?? defaultClass;

  function toggleSection(name: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }

  const openGroups = groupOpenTasks(filtered);
  const totalOpen = openGroups.reduce((sum, [, list]) => sum + list.length, 0);
  const finishedAt = (t: Task) => new Date(t.completedAt ?? t.createdAt).getTime();
  const completed = filtered.filter((t) => t.done).sort((a, b) => finishedAt(b) - finishedAt(a));
  const sections: [string, Task[]][] = completed.length ? [...openGroups, ["Completed", completed]] : openGroups;

  const boardTasks = useMemo(() => {
    const endOfToday = new Date();
    endOfToday.setHours(24, 0, 0, 0);
    return filtered.filter((t) => !isDeferredRepeat(t, endOfToday));
  }, [filtered]);

  const boardProps = {
    tasks: boardTasks,
    onSetFocus: (id: string, focus: TaskPatch["focus"]) => update.mutate({ id, patch: { focus } }),
    onToggle: (t: Task) => update.mutate({ id: t.id, patch: { done: !t.done } }),
    onHover: (t: Task) => setHoverTaskId(t.id),
    onEdit: (t: Task) => editor.edit(t),
  };

  return (
    <div
      className={clsx(
        "page animate-rise-in",
        layout === "list" ? "max-w-3xl" : layout === "matrix" ? "max-w-5xl" : "max-w-7xl !pb-0 !pt-6"
      )}
    >
      <PageHeader
        title="Tasks"
        subtitle={tasks && `${totalOpen} open${completed.length ? `, ${completed.length} completed` : ""}`}
      >
        <Link to="/recycle-bin?tab=tasks" className="link-quiet">
          <Trash2 size={14} /> Recycle bin
        </Link>
        <Segmented label="Layout" options={LAYOUTS} value={layout} onChange={setLayout} />
      </PageHeader>

      <div className={clsx("space-y-3", layout === "kanban" ? "mb-4 -mt-3" : "mb-8")}>
        <label className="flex items-center gap-3 rounded-2xl border border-border bg-surface-1/60 px-4 transition-shadow focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--accent-soft)]">
          <Plus size={18} className="shrink-0 text-accent" />
          <input
            className="w-full bg-transparent py-3 text-base placeholder:text-secondary focus:outline-none"
            placeholder={target ? `Add to ${target}` : "What's next?"}
            aria-label="New task"
            value={quickAdd}
            onChange={(e) => setQuickAdd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && quickAdd.trim()) editor.create({ title: quickAdd.trim(), group: target });
            }}
          />
          {quickAdd.trim() && <kbd className="shrink-0 animate-fade-in text-xs text-secondary">Enter</kbd>}
        </label>
        {filterBar}
      </div>

      {tasks && filtered.length === 0 && (
        <EmptyState
          className="mb-6"
          icon={CheckSquare}
          title={tasks.length === 0 ? "Nothing on the list yet" : `No tasks in ${selected}`}
          subtitle={tasks.length === 0 ? "Type above and press Enter to add one." : "Pick another class, or add a task here."}
        />
      )}

      {layout === "matrix" && tasks && <EisenhowerBoard {...boardProps} />}
      {layout === "kanban" && tasks && <KanbanBoard {...boardProps} />}
      {layout === "list" && (
        <div className="space-y-7">
          {sections.map(([name, list]) => {
            const open = !collapsed.has(name);
            return (
              <section key={name}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleSection(name)}
                  className="group/hdr flex w-full items-center gap-2 border-b border-border pb-2 text-left"
                >
                  <span className={clsx("section-label", name === "Overdue" && "section-label-danger")}>{name}</span>
                  <span className="flex-1 text-xs tabular-nums text-secondary/70">{list.length}</span>
                  <ChevronRight
                    size={14}
                    className={clsx(
                      "text-secondary/50 transition-transform duration-300 group-hover/hdr:text-secondary",
                      open && "rotate-90"
                    )}
                  />
                </button>
                {open && (
                  <ul className="stagger divide-y divide-border/40">
                    {list.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        onPatch={(id, patch) => update.mutate({ id, patch })}
                        onDelete={(id) => remove.mutate(id)}
                        onHover={(hovering) => setHoverTaskId(hovering ? task.id : null)}
                        onEdit={() => editor.edit(task)}
                        onAddSubtask={(title) => createSubtask.mutate({ title, parentTaskId: task.id })}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {editor.dialog}
    </div>
  );
}

function TaskRow({
  task,
  onPatch,
  onDelete,
  onEdit,
  onAddSubtask,
  onHover,
}: {
  task: Task;
  onPatch: (id: string, patch: TaskPatch) => void;
  onDelete: (id: string) => void;
  onEdit: () => void;
  onAddSubtask: (title: string) => void;
  onHover: (hovering: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const subtasks = sortTasksByPriority(task.subtasks ?? []);

  function onSubtaskKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && subtaskDraft.trim()) {
      onAddSubtask(subtaskDraft.trim());
      setSubtaskDraft("");
    }
  }

  const repeat =
    task.repeatRule &&
    formatRepeatLabel({
      rule: task.repeatRule,
      days: task.repeatDays,
      interval: task.repeatInterval,
      end: task.repeatEnd,
      until: task.repeatUntil,
      count: task.repeatCount,
    });

  return (
    <li className="py-3" onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div className="group flex items-start gap-3.5">
        <span className="pt-px">
          <Checkbox checked={task.done} onToggle={() => onPatch(task.id, { done: !task.done })} />
        </span>

        <div className="min-w-0 flex-1">
          <button type="button" onClick={onEdit} className="block w-full text-left">
            <span
              className={clsx(
                "text-sm font-medium leading-snug transition-colors duration-300",
                task.done ? "text-secondary line-through" : "text-primary group-hover:text-accent"
              )}
            >
              {task.title}
            </span>
            {task.description && !task.done && (
              <span className="mt-0.5 block truncate text-xs text-secondary">{task.description}</span>
            )}
          </button>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
            {task.dueAt && <DueChip dueAt={task.dueAt} repeat={repeat || undefined} />}
            <FocusChip focus={task.focus} />
            {task.group && <span className="text-xs text-secondary">{task.group}</span>}
            {subtasks.length > 0 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-secondary hover:text-accent"
              >
                <ChevronRight size={12} className={clsx("transition-transform duration-300", expanded && "rotate-90")} />
                {subtasks.filter((s) => s.done).length} of {subtasks.length} subtasks
              </button>
            )}
          </div>
        </div>

        <div className={clsx("row-actions flex shrink-0 items-center", task.starred && "!opacity-100")}>
          {subtasks.length === 0 && !task.done && (
            <button
              type="button"
              title="Add subtask"
              aria-label="Add subtask"
              className="rounded-lg p-1.5 text-secondary hover:text-accent"
              onClick={() => setExpanded((v) => !v)}
            >
              <Plus size={14} />
            </button>
          )}
          <button
            type="button"
            title={task.starred ? "Unstar" : "Star"}
            aria-label={task.starred ? "Unstar" : "Star"}
            className={clsx("rounded-lg p-1.5", task.starred ? "text-accent" : "text-secondary hover:text-accent")}
            onClick={() => onPatch(task.id, { starred: !task.starred })}
          >
            <Star size={14} fill={task.starred ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            title="Edit"
            aria-label="Edit"
            className="rounded-lg p-1.5 text-secondary hover:text-primary"
            onClick={onEdit}
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            title="Delete"
            aria-label="Delete"
            className="rounded-lg p-1.5 text-secondary hover:text-danger"
            onClick={() => onDelete(task.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {expanded && (
        <ul className="ml-8 mt-2 animate-rise-in space-y-0.5">
          {subtasks.map((sub) => (
            <li key={sub.id} className="group flex items-center gap-3 py-1">
              <Checkbox size={15} checked={sub.done} onToggle={() => onPatch(sub.id, { done: !sub.done })} />
              <span className={clsx("flex-1 truncate text-sm", sub.done && "text-secondary line-through")}>
                {sub.title}
              </span>
              <button
                type="button"
                title="Delete subtask"
                aria-label="Delete subtask"
                className="row-actions rounded-md p-1 text-secondary hover:text-danger"
                onClick={() => onDelete(sub.id)}
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
          <li className="flex items-center gap-3 py-1">
            <Plus size={15} className="text-secondary" />
            <input
              className="flex-1 bg-transparent text-sm placeholder:text-secondary focus:outline-none"
              placeholder="Add subtask"
              aria-label="Add subtask"
              value={subtaskDraft}
              onChange={(e) => setSubtaskDraft(e.target.value)}
              onKeyDown={onSubtaskKey}
            />
          </li>
        </ul>
      )}
    </li>
  );
}
