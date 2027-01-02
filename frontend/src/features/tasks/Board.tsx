"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowRight, Ellipsis, Gauge, Pencil, Plus, Star, Sun, Trash2 } from "lucide-react";
import { useState } from "react";
import { askText, confirm } from "@/components/ui/ask";
import { IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { Menu, RightClick, type MenuEntry } from "@/components/ui/Menu";
import { dayKey } from "@/lib/dates";
import { FOCUS, focusColor, focusLabel } from "@/lib/focus";
import { classColor, columnActions } from "@/lib/taskSetup";
import type { Column, NewTask, Task, TaskClasses, TaskPatch } from "@/lib/types";
import { taskActions, useTaskClasses } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { CellList, Cells, useTaskKeys, type Cell } from "./cells";
import { columnOf, FocusDot, labelsOf, LabelTag } from "./fields";
import { QuickAdd } from "./QuickAdd";
import { Due, useTaskMenu } from "./TaskRow";
import { Dot, type View } from "./views";

const DONE = "done";
/** How many finished cards show at first. */
const RECENT = 15;
const byOrder = (a: Task, b: Task) => b.order - a.order;

interface Lane {
  id: string;
  name: string;
  has: (t: Task) => boolean;
  patch: TaskPatch;
  mark?: React.ReactNode;
}

function lanesOf(by: "none" | "class" | "focus" | "section", view: View, setup: TaskClasses): Lane[] {
  if (by === "class" && view.kind !== "class") {
    return [...setup.classes, ""].map((name) => ({
      id: name || "-",
      name: name || "No class",
      has: (t) => t.group === name,
      patch: { group: name },
      mark: <Dot color={name ? classColor(setup, name) : undefined} />,
    }));
  }
  if (by === "focus") {
    return [...FOCUS, { id: "none" as const, label: "No focus" }].map(({ id, label }) => ({
      id,
      name: label,
      has: (t) => t.focus === id,
      patch: { focus: id },
      mark: <FocusDot focus={id} size={10} />,
    }));
  }
  const sections = view.kind === "class" ? (setup.lists[view.name]?.sections ?? []) : [];
  if (by === "section" && sections.length) {
    const known = new Set(sections.map((s) => s.id));
    return [
      ...sections.map((s) => ({ id: s.id, name: s.name, has: (t: Task) => t.section === s.id, patch: { section: s.id } })),
      { id: "-", name: "No section", has: (t) => !known.has(t.section), patch: { section: "" } },
    ];
  }
  return [{ id: "", name: "", has: () => true, patch: {} }];
}

/** Columns a task moves through, from an idea to done, with rows across them if you like. */
export function Board({ tasks, view }: { tasks: Task[]; view: View }) {
  const setup = useTaskClasses();
  const by = useUi((s) => s.taskLanes);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [limit, setLimit] = useState(RECENT);

  const columns: (Column & { patch: TaskPatch })[] = [
    ...setup.columns.map((c) => ({ ...c, patch: { status: c.id, done: false } })),
    { id: DONE, name: "Done", patch: { done: true } },
  ];
  const inColumn = (t: Task) => (t.done ? DONE : columnOf(t.status, setup).id);
  const all = lanesOf(by, view, setup);
  const lanes = all.filter((l) => all.length === 1 || tasks.some(l.has) || l.id !== "-");
  const cells = lanes.map((lane) => {
    const mine = tasks.filter(lane.has);
    return columns.map<Cell>((column) => {
      const here = mine.filter((t) => inColumn(t) === column.id);
      const done = column.id === DONE;
      return {
        id: `${lane.id}|${column.id}`,
        name: lane.name ? `${column.name}, ${lane.name}` : column.name,
        patch: { ...lane.patch, ...column.patch },
        sorted: !done,
        tasks: done ? here.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")) : here.sort(byOrder),
      };
    });
  });
  const flat = cells.flat();
  useTaskKeys(flat);

  return (
    <Cells cells={flat} face={(t) => <CardFace task={t} view={view} setup={setup} lifted />}>
      <div className="-mx-5 snap-x scroll-px-5 overflow-x-auto px-5 pb-3 sm:-mx-8 sm:scroll-px-8 sm:px-8">
        <div className="flex w-max min-w-full flex-col lg:w-auto lg:min-w-0">
          <div className="flex gap-3">
            {columns.map((column, i) => (
              <ColumnHead
                key={column.id}
                column={column}
                at={i}
                setup={setup}
                count={tasks.filter((t) => inColumn(t) === column.id).length}
              />
            ))}
            <div className="w-11 shrink-0">
              <AddColumn />
            </div>
          </div>
          {lanes.map((lane, l) => {
            const shut = folded.has(lane.id);
            return (
              <section key={lane.id} aria-label={lane.name || undefined} className="contents">
                {lane.name && (
                  <h2 className={clsx("sticky left-0 w-fit", l > 0 && "mt-4")}>
                    <button
                      type="button"
                      aria-expanded={!shut}
                      onClick={() => {
                        const next = new Set(folded);
                        if (!next.delete(lane.id)) next.add(lane.id);
                        setFolded(next);
                      }}
                      className="flex h-9 items-center gap-2.5 rounded-control px-2 text-sm font-medium text-ink-2 hover:text-ink"
                    >
                      {lane.mark}
                      {lane.name}
                      <span className="text-xs tabular opacity-70">{cells[l].reduce((n, c) => n + c.tasks.length, 0)}</span>
                    </button>
                  </h2>
                )}
                {!shut && (
                  <div data-row className="flex gap-3">
                    {cells[l].map((cell, i) => {
                      const column = columns[i];
                      const shown = column.id === DONE ? cell.tasks.slice(0, limit) : cell.tasks;
                      return (
                        <div
                          key={cell.id}
                          className={clsx(
                            "flex shrink-0 snap-start flex-col bg-well p-2 ring-1 ring-line ring-inset",
                            WIDTH,
                            lanes.length > 1 ? "rounded-card" : "rounded-b-[18px] border-t-0",
                          )}
                        >
                          <CellList
                            cell={cell}
                            tasks={shown}
                            className={clsx("flex-1 rounded-[12px]", lanes.length > 1 ? "min-h-14" : "min-h-52")}
                          >
                            {(t) => <Card task={t} view={view} setup={setup} />}
                          </CellList>
                          {cell.tasks.length > shown.length && (
                            <button
                              type="button"
                              onClick={() => setLimit(limit + 30)}
                              className="h-9 rounded-control text-[0.8125rem] text-ink-2 hover:bg-well hover:text-ink"
                            >
                              {cell.tasks.length - shown.length} more
                            </button>
                          )}
                          {column.id !== DONE && (
                            <AddCard
                              name={cell.name}
                              preset={{
                                ...view.preset,
                                ...Object.fromEntries(Object.entries(cell.patch!).filter(([key]) => key !== "done")),
                                order: cell.tasks.length ? cell.tasks.at(-1)!.order - 1 : undefined,
                              }}
                            />
                          )}
                        </div>
                      );
                    })}
                    <div className="w-11 shrink-0" />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </Cells>
  );
}

/** Heads and cells share it, so they line up. */
const WIDTH = "w-[min(17.5rem,82vw)] lg:w-auto lg:min-w-60 lg:flex-1 lg:basis-60";

function ColumnHead({ column, at, count, setup }: { column: Column; at: number; count: number; setup: TaskClasses }) {
  const last = setup.columns.length - 1;
  const over = !!column.limit && count > column.limit;
  const items: MenuEntry[] = [
    {
      label: "Rename…",
      icon: <Pencil />,
      onSelect: () =>
        void askText({ title: "Rename column", label: "Name", initial: column.name, action: "Save" }).then(
          (name) => name && columnActions.edit(column.id, { name: name.slice(0, 50) }),
        ),
    },
    {
      label: column.limit ? `Limit: ${column.limit}…` : "Set a limit…",
      icon: <Gauge />,
      onSelect: () =>
        void askText({
          title: "Limit for this column",
          label: "Most tasks at once (0 for no limit)",
          initial: String(column.limit ?? ""),
          placeholder: "5",
          action: "Save",
        }).then((text) => {
          const limit = Math.min(999, parseInt(text ?? "", 10));
          if (text !== null && !Number.isNaN(limit)) columnActions.edit(column.id, { limit: limit > 0 ? limit : undefined });
        }),
    },
    at > 0 && { label: "Move left", icon: <ArrowLeft />, onSelect: () => columnActions.move(column.id, -1) },
    at < last && { label: "Move right", icon: <ArrowRight />, onSelect: () => columnActions.move(column.id, 1) },
    last > 0 && ("line" as const),
    last > 0 && {
      label: "Delete",
      icon: <Trash2 />,
      danger: true,
      onSelect: () =>
        void (
          count
            ? confirm({
                title: `Delete the column “${column.name}”?`,
                description: `Its tasks move to “${setup.columns[at ? 0 : 1].name}”.`,
                action: "Delete",
                danger: true,
              })
            : Promise.resolve(true)
        ).then((yes) => yes && columnActions.remove(column.id)),
    },
  ];
  return (
    <header
      className={clsx(
        "flex h-11 shrink-0 items-center gap-2 rounded-t-[18px] bg-well pr-1.5 pl-4 ring-1 ring-line ring-inset",
        WIDTH,
        over && "bg-danger-wash",
      )}
    >
      {column.id === DONE && <span aria-hidden className="size-2.5 rounded-[3px] bg-accent" />}
      <h2 className="truncate text-sm font-semibold">{column.name}</h2>
      <span className={clsx("text-xs tabular", over ? "font-semibold text-danger" : "text-ink-3")}>
        {count}
        {column.limit && `/${column.limit}`}
      </span>
      {column.id !== DONE && (
        <div className="ml-auto">
          <Menu
            label={`Column ${column.name}`}
            items={items}
            trigger={
              <IconButton label={`Column ${column.name}`} size="sm">
                <Ellipsis />
              </IconButton>
            }
          />
        </div>
      )}
    </header>
  );
}

const AddColumn = () => (
  <IconButton
    label="New column"
    className="mt-1 shrink-0 ring-1 ring-line ring-inset"
    onClick={() =>
      void askText({ title: "New column", label: "Name", placeholder: "Waiting", action: "Add" }).then(
        (name) => name && columnActions.add(name.slice(0, 50)),
      )
    }
  >
    <Plus />
  </IconButton>
);

function AddCard({ name, preset }: { name: string; preset: Partial<NewTask> }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <div
        className="mt-1"
        onBlur={(e) =>
          !e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.querySelector("input")?.value && setOpen(false)
        }
      >
        <QuickAdd small group={null} preset={preset} onEscape={() => setOpen(false)} />
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Add a task to ${name}`}
      onClick={() => setOpen(true)}
      className="mt-1 flex h-9 items-center gap-2 rounded-control px-2.5 text-[0.8125rem] text-ink-3 transition-colors hover:bg-well hover:text-ink pointer-coarse:h-11"
    >
      <Plus size={15} /> Add a task
    </button>
  );
}

export function Card({ task, view, setup }: { task: Task; view: View; setup: TaskClasses }) {
  const menu = useTaskMenu(task);
  return (
    <RightClick items={menu} longPress={false}>
      <div>
        <CardFace task={task} view={view} setup={setup} />
      </div>
    </RightClick>
  );
}

export function CardFace({ task, view, setup, lifted }: { task: Task; view: View; setup: TaskClasses; lifted?: boolean }) {
  const set = useUi((s) => s.set);
  const isOpen = useUi((s) => !!s.taskDialog && "task" in s.taskDialog && s.taskDialog.task.id === task.id);
  const labels = labelsOf(task.labels, setup);
  const subtasks = task.subtasks ?? [];
  const color = focusColor(task.focus);
  return (
    <div
      style={{ "--edge": color } as React.CSSProperties}
      className={clsx(
        "group/card relative flex cursor-grab items-start gap-3 overflow-hidden rounded-[14px] bg-raised p-3 pl-3.5 select-none",
        "transition-shadow has-[[data-task]:focus-visible]:ring-2 has-[[data-task]:focus-visible]:ring-accent",
        color && "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-(--edge)",
        lifted ? "rotate-[1.5deg] cursor-grabbing shadow-raise" : "shadow-lift hover:shadow-raise",
        isOpen && "ring-2 ring-accent",
        task.done && "opacity-70",
      )}
    >
      <Check
        size={18}
        checked={task.done}
        color={color}
        label={`Complete ${task.title}`}
        onChange={() => taskActions.toggle(task)}
      />
      <button
        type="button"
        data-task={task.id}
        onClick={() => set({ taskDialog: { task } })}
        className="min-w-0 flex-1 cursor-[inherit] text-left outline-none"
      >
        {labels.length > 0 && (
          <span className="mb-1.5 flex flex-wrap gap-1">
            {labels.map((l) => (
              <LabelTag key={l.id} label={l} />
            ))}
          </span>
        )}
        <span className={clsx("block text-sm leading-snug text-pretty", task.done && "line-through decoration-ink-3/60")}>
          {task.title}
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2 empty:hidden">
          <Due task={task} />
          {task.group && view.kind !== "class" && (
            <span className="inline-flex items-center gap-1.5">
              <Dot color={classColor(setup, task.group)} />
              {task.group}
            </span>
          )}
          {subtasks.length > 0 && (
            <span className="inline-flex items-center gap-1.5 tabular" title="Subtasks">
              <span aria-hidden className="h-1 w-8 overflow-hidden rounded-full bg-well-strong">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${(subtasks.filter((s) => s.done).length / subtasks.length) * 100}%` }}
                />
              </span>
              {subtasks.filter((s) => s.done).length}/{subtasks.length}
            </span>
          )}
          {task.myDay === dayKey(new Date()) && <Sun size={13} aria-label="My Day" />}
          {color && <span className="sr-only">{focusLabel(task.focus)}</span>}
        </span>
      </button>
      {task.starred && <Star size={14} fill="currentColor" className="mt-0.5 shrink-0 text-accent-ink" aria-label="Starred" />}
    </div>
  );
}
