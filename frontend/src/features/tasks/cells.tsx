"use client";

import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  type Collision,
  type CollisionDetection,
} from "@dnd-kit/core";
import clsx from "clsx";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { spoken, useDragSensors } from "@/components/ui/drag";
import { aimedAt, isIdle, openMenuOf } from "@/lib/itemKeys";
import { isBusy, isTyping } from "@/lib/keybinds";
import { isPending } from "@/lib/taskCache";
import type { Task, TaskPatch } from "@/lib/types";
import { taskActions } from "@/lib/useTasks";
import { dayKey } from "@/lib/dates";
import { useUi } from "@/stores/ui";

/** A place tasks can be in: a column of the board, a section of a list. */
export interface Cell {
  id: string;
  name: string;
  tasks: Task[];
  /** What a task becomes by being here. Without it nothing can be dragged in or out. */
  patch?: TaskPatch;
  /** In the order the person chose, so a place in between means something. */
  sorted?: boolean;
}

interface Place {
  cell: string;
  /** The task it would go above. None is the end. */
  before: string | null;
}

/** Puts a task into a cell. `order` counts down from the top; equal neighbours are numbered afresh. */
function put(task: Task, cell: Cell, before: string | null) {
  const list = cell.tasks.filter((t) => t.id !== task.id);
  const at = before ? list.findIndex((t) => t.id === before) : list.length;
  const above = list[at - 1]?.order;
  const below = list[at]?.order;
  if (!cell.sorted || !list.length) return taskActions.move(task, { ...cell.patch });
  if (above !== undefined && below !== undefined && !(above > below)) {
    const all = [...list.slice(0, at), task, ...list.slice(at)];
    const top = Math.max(...all.map((t) => t.order));
    all.forEach((t, i) => t !== task && taskActions.update(t.id, { order: top - i }));
    return taskActions.move(task, { ...cell.patch, order: top - at });
  }
  const order = above === undefined ? below! + 1 : below === undefined ? above - 1 : (above + below) / 2;
  taskActions.move(task, { ...cell.patch, order });
}

const Drop = createContext<Place | null>(null);

/** Cards under the pointer count before the cell behind them. */
const hits: CollisionDetection = (args) => {
  const all: Collision[] = pointerWithin(args);
  const found = all.length ? all : rectIntersection(args);
  return [...found.filter((c) => !String(c.id).startsWith("cell:")), ...found];
};

/** Lets tasks be dragged between cells and, where the order is chosen, within them. */
export function Cells({ cells, face, children }: { cells: Cell[]; face: (task: Task) => ReactNode; children: ReactNode }) {
  const [dragged, setDragged] = useState<Task | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const sensors = useDragSensors({ enterOpens: true });
  const cellOf = (id: string) => cells.find((c) => c.tasks.some((t) => t.id === id));
  const stop = () => {
    setDragged(null);
    setPlace(null);
  };
  return (
    <DndContext
      // The keyboard moves tasks with Shift and the arrows, see useTaskKeys.
      sensors={sensors.slice(0, 2)}
      collisionDetection={hits}
      accessibility={spoken(
        (id) => cells.flatMap((c) => c.tasks).find((t) => t.id === id)?.title ?? "The task",
        (id) => (cellOf(String(id)) ?? cells.find((c) => `cell:${c.id}` === id))?.name ?? "",
      )}
      onDragStart={({ active }) => setDragged(cellOf(String(active.id))?.tasks.find((t) => t.id === active.id) ?? null)}
      onDragMove={({ active, over }) => {
        if (!over) return setPlace(null);
        const id = String(over.id);
        if (id.startsWith("cell:")) return setPlace({ cell: id.slice(5), before: null });
        const cell = cellOf(id)!;
        const at = cell.tasks.findIndex((t) => t.id === id);
        const rect = active.rect.current.translated;
        const low = rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
        setPlace({ cell: cell.id, before: low ? (cell.tasks[at + 1]?.id ?? null) : id });
      }}
      onDragCancel={stop}
      onDragEnd={() => {
        const cell = place && cells.find((c) => c.id === place.cell);
        if (dragged && cell && place.before !== dragged.id && (cell.sorted || !cell.tasks.includes(dragged)))
          put(dragged, cell, place.before);
        stop();
      }}
    >
      <Drop value={dragged && place}>{children}</Drop>
      <DragOverlay dropAnimation={null}>{dragged && face(dragged)}</DragOverlay>
    </DndContext>
  );
}

const Line = () => (
  <span
    aria-hidden
    className="pointer-events-none absolute inset-x-1 -top-[5px] z-10 h-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
  />
);

/** The tasks of one cell. `children` shows one of them. */
export function CellList({
  cell,
  tasks = cell.tasks,
  className,
  gap = "pb-2",
  children,
}: {
  cell: Cell;
  /** Fewer than all. */ tasks?: Task[];
  className?: string;
  gap?: string;
  children: (task: Task) => ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: `cell:${cell.id}`, disabled: !cell.patch });
  const place = use(Drop);
  const here = place?.cell === cell.id;
  return (
    <ul
      ref={setNodeRef}
      data-cell={cell.id}
      aria-label={cell.name}
      className={clsx(
        "relative transition-[box-shadow,background-color]",
        here && "bg-accent-soft/40 ring-2 ring-accent/60",
        className,
      )}
    >
      {tasks.map((t) => (
        <Item key={t.id} task={t} fixed={!cell.patch} gap={gap} line={here && place.before === t.id}>
          {children(t)}
        </Item>
      ))}
      {here && !place.before && tasks.length > 0 && (
        <li className="relative" aria-hidden>
          <Line />
        </li>
      )}
    </ul>
  );
}

function Item({
  task,
  fixed,
  gap,
  line,
  children,
}: {
  task: Task;
  fixed: boolean;
  gap: string;
  line: boolean;
  children: ReactNode;
}) {
  const disabled = fixed || isPending(task);
  const drag = useDraggable({ id: task.id, disabled });
  const drop = useDroppable({ id: task.id, disabled });
  return (
    <li
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      // Only the pointer drags. What the card itself is stays a button.
      {...(disabled ? {} : drag.listeners)}
      className={clsx("relative touch-manipulation", gap, drag.isDragging && "opacity-35")}
    >
      {line && <Line />}
      {children}
    </li>
  );
}

// ── Keyboard ──

const ARROW: Record<string, string> = { j: "ArrowDown", k: "ArrowUp" };
const FOCUS_KEYS = ["none", "critical", "steady", "swift", "quiet"] as const;
const marked = (id: string) => document.querySelector<HTMLElement>(`#content [data-task="${CSS.escape(id)}"]`);

/** Every task on the screen can be reached and changed without a pointer. */
export function useTaskKeys(cells: Cell[]) {
  const latest = useRef(cells);
  /** Who gets the focus back once it shows up in its new place. */
  const follow = useRef<string | null>(null);
  useEffect(() => {
    latest.current = cells;
    if (!follow.current) return;
    const el = marked(follow.current);
    if (!el) return;
    follow.current = null;
    if (el === document.activeElement) return;
    el.focus();
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isBusy()) return;
      const shown = [...document.querySelectorAll<HTMLElement>("#content [data-task]")];
      const near = document.activeElement?.closest<HTMLElement>("[data-task]");
      const focused = near && shown.includes(near) ? near : null;
      const key = ARROW[e.key.toLowerCase()] ?? e.key;

      if (!focused && key.startsWith("Arrow")) {
        if (!shown.length || !(key === "ArrowDown" || key === "ArrowUp") || !(isIdle() || key !== e.key)) return;
        e.preventDefault();
        return shown[0].focus();
      }
      // Without a focus, the one under the pointer is meant.
      const on = focused ?? aimedAt(shown);
      if (!on) return;
      const id = on.dataset.task!;
      const list = latest.current;
      const all = list.flatMap((c) => c.tasks);
      const task = all.find((t) => t.id === id);
      if (!task) return;
      const act = (run: () => void) => {
        e.preventDefault();
        run();
      };

      if (key.startsWith("Arrow")) {
        e.preventDefault();
        const cell = on.closest<HTMLElement>("[data-cell]");
        const mates = cell ? [...cell.querySelectorAll<HTMLElement>("[data-task]")] : shown;
        const at = mates.indexOf(on);
        const by = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
        const sideways = key === "ArrowLeft" || key === "ArrowRight";

        if (e.shiftKey) {
          const from = list.findIndex((c) => c.tasks.includes(task));
          const here = list[from];
          if (isPending(task) || !here?.patch) return;
          follow.current = id;
          const beside = (step: number) => {
            // On the board, cells stand next to each other. In a list they follow.
            const row = cell?.closest("[data-row]");
            const next = list[from + step];
            return next?.patch && (!row || row.querySelector(`[data-cell="${CSS.escape(next.id)}"]`)) ? next : undefined;
          };
          const i = here.tasks.indexOf(task);
          const board = !!cell?.closest("[data-row]");
          if (sideways) {
            const next = board ? beside(by) : undefined;
            if (next) put(task, next, next.tasks[i]?.id ?? null);
          } else if (here.sorted && here.tasks[i + by]) {
            put(task, here, (by < 0 ? here.tasks[i - 1] : here.tasks[i + 2])?.id ?? null);
          } else if (!board) {
            const next = beside(by);
            if (next) put(task, next, by > 0 ? (next.tasks[0]?.id ?? null) : null);
          }
          return;
        }

        let to: HTMLElement | undefined;
        if (sideways) {
          const row = cell?.closest("[data-row]");
          if (!row) return;
          const columns = [...row.querySelectorAll("[data-cell]")];
          for (let c = columns.indexOf(cell!) + by; columns[c] && !to; c += by) {
            const cards = [...columns[c].querySelectorAll<HTMLElement>("[data-task]")];
            to = cards[Math.min(at, cards.length - 1)];
          }
        } else {
          to = mates[at + by] ?? (cell?.closest("[data-row]") ? undefined : shown[shown.indexOf(on) + by]);
        }
        to?.focus();
        return to?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }

      if (isPending(task) || (e.shiftKey && key !== "Delete")) return;
      if (/^[0-4]$/.test(key)) return act(() => taskActions.update(id, { focus: FOCUS_KEYS[Number(key)] }));
      const next = () => {
        if (!focused) return;
        const at = shown.indexOf(on);
        follow.current = (shown[at + 1] ?? shown[at - 1])?.dataset.task ?? null;
      };
      switch (key.toLowerCase()) {
        case "x":
          return act(() => {
            next();
            taskActions.toggle(task);
          });
        case "s":
          return act(() => taskActions.update(id, { starred: !task.starred }));
        case "t": {
          const today = dayKey(new Date());
          return act(() => taskActions.update(id, { myDay: task.myDay === today ? null : today }));
        }
        case "e":
          return act(() => useUi.getState().set({ taskDialog: { task } }));
        case "m":
          return act(() => openMenuOf(on));
        case "delete":
        case "backspace":
          return act(() => {
            next();
            taskActions.remove(task);
          });
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
