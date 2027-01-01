"use client";

import { DndContext, DragOverlay, pointerWithin, rectIntersection, useDraggable, useDroppable } from "@dnd-kit/core";
import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { Check } from "@/components/ui/Check";
import { jump, spoken, useDragSensors } from "@/components/ui/drag";
import { RightClick } from "@/components/ui/Menu";
import { compareTaskPriority, FOCUS, focusColor } from "@/lib/focus";
import type { Task, TaskFocus } from "@/lib/types";
import { taskActions } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { FocusDot } from "./fields";
import { Due, useTaskMenu } from "./TaskRow";

const UNSORTED = { id: "none" as const, label: "Unsorted", hint: "No focus yet" };
const COLUMNS = [...FOCUS, UNSORTED];

/** Tasks by focus, as a 2×2 of important and urgent or as columns. Dragging a card changes its focus. */
export function Boards({ tasks, layout }: { tasks: Task[]; layout: "matrix" | "board" }) {
  const { update } = taskActions;
  const [dragged, setDragged] = useState<Task | null>(null);
  const sensors = useDragSensors({
    enterOpens: true,
    keys: jump((over, code) => {
      const at = COLUMNS.findIndex((f) => f.id === (over ?? dragged?.focus));
      return COLUMNS[at + (code === "ArrowRight" || code === "ArrowDown" ? 1 : -1)]?.id;
    }),
  });
  const open = tasks.filter((t) => !t.done).sort(compareTaskPriority);
  const column = (f: { id: TaskFocus; label: string; hint: string }, className?: string) => (
    <Column key={f.id} focus={f.id} label={f.label} hint={f.hint} className={className}>
      {open
        .filter((t) => t.focus === f.id)
        .map((t) => (
          <Card key={t.id} task={t} />
        ))}
    </Column>
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const hit = pointerWithin(args);
        return hit.length ? hit : rectIntersection(args);
      }}
      accessibility={spoken(
        (id) => open.find((t) => t.id === id)?.title ?? "The task",
        (id) => COLUMNS.find((f) => f.id === id)?.label ?? ""
      )}
      onDragStart={({ active }) => setDragged(open.find((t) => t.id === active.id) ?? null)}
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ active, over }) => {
        setDragged(null);
        const focus = over?.id as TaskFocus | undefined;
        if (focus && open.find((t) => t.id === active.id)?.focus !== focus) update(String(active.id), { focus });
      }}
    >
      {layout === "matrix" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {FOCUS.map((f) => column(f, "md:min-h-56"))}
          {column(UNSORTED, "md:col-span-2")}
        </div>
      ) : (
        <div className="-mx-5 flex snap-x scroll-px-5 items-start gap-3 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:scroll-px-8 sm:px-8">
          {COLUMNS.map((f) => column(f, "min-h-80 w-[17rem] shrink-0 snap-start xl:w-0 xl:min-w-0 xl:flex-1"))}
        </div>
      )}
      <DragOverlay dropAnimation={null}>{dragged && <CardFace task={dragged} lifted />}</DragOverlay>
    </DndContext>
  );
}

function Column({
  focus,
  label,
  hint,
  className,
  children,
}: {
  focus: TaskFocus;
  label: string;
  hint: string;
  className?: string;
  children: ReactNode[];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: focus });
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      className={clsx(
        "flex flex-col rounded-card bg-well p-2 shadow-[inset_0_1px_2px_rgb(0_0_0/0.05)] transition-[background-color,box-shadow]",
        isOver && "bg-well-strong ring-2 ring-accent",
        className
      )}
    >
      <header className="flex items-center gap-2 px-2 pt-1.5 pb-2.5">
        <FocusDot focus={focus} />
        <h2 className="text-sm">{label}</h2>
        <span className="truncate text-xs text-ink-3">{hint}</span>
        <span className="ml-auto text-xs tabular text-ink-3">{children.length || ""}</span>
      </header>
      <ul className="space-y-1.5">{children}</ul>
      {children.length === 0 && <p className="m-auto px-4 py-6 text-center text-[0.8125rem] text-ink-3">Drag a task here</p>}
    </section>
  );
}

function Card({ task }: { task: Task }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: task.id });
  const menu = useTaskMenu(task);
  return (
    <li ref={setNodeRef} className={clsx("touch-manipulation", isDragging && "opacity-35")}>
      <RightClick items={menu} longPress={false}>
        <div {...listeners}>
          <CardFace task={task} handle={{ ...attributes, ref: setActivatorNodeRef }} />
        </div>
      </RightClick>
    </li>
  );
}

function CardFace({ task, lifted, handle }: { task: Task; lifted?: boolean; handle?: object }) {
  const { toggle } = taskActions;
  const set = useUi((s) => s.set);
  const subtasks = task.subtasks ?? [];
  return (
    <div
      className={clsx(
        "flex cursor-grab items-start gap-3 rounded-[11px] bg-raised p-3 select-none",
        lifted ? "cursor-grabbing shadow-raise" : "shadow-lift"
      )}
    >
      <Check size={18} checked={task.done} color={focusColor(task.focus)} label={`Complete ${task.title}`} onChange={() => toggle(task)} />
      <button type="button" {...handle} role="button" onClick={() => set({ taskDialog: { task } })} className="min-w-0 flex-1 cursor-[inherit] text-left">
        <span className="block text-sm leading-snug text-pretty">{task.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-2 empty:hidden">
          <Due task={task} />
          {task.group && <span>{task.group}</span>}
          {subtasks.length > 0 && (
            <span className="tabular">
              {subtasks.filter((s) => s.done).length}/{subtasks.length}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
