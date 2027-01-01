"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import clsx from "clsx";
import { Plus, Repeat2 } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/Button";
import { RightClick } from "@/components/ui/Menu";
import { FocusDot } from "@/features/tasks/fields";
import { TaskRow, useTaskMenu } from "@/features/tasks/TaskRow";
import { dayKey, daysFromToday, dueLabel, fmt, hasTime } from "@/lib/dates";
import { focusColor } from "@/lib/focus";
import type { CalendarTask } from "@/lib/occurrences";
import { repeatLabel } from "@/lib/repeat";
import { isPending } from "@/lib/taskCache";
import { useUi } from "@/stores/ui";

/** Opens the task, or for a future round the task that repeats. */
function openTask(t: CalendarTask) {
  const task = t.source ?? t;
  if (!isPending(task)) useUi.getState().set({ taskDialog: { task } });
}

export const addOn = (day: Date, group?: string | null) =>
  useUi.getState().set({ taskDialog: { draft: { dueAt: day.toISOString(), group: group ?? undefined } } });

/** The same task can be on screen twice, so each place gets ids of its own. */
const useDragTask = (place: string, task: CalendarTask) =>
  useDraggable({ id: `${place}:${task.id}`, data: { task }, disabled: !!task.source || isPending(task) });

export function PillFace({ task, tall, lifted }: { task: CalendarTask; tall?: boolean; lifted?: boolean }) {
  const time = hasTime(task.due) && fmt.time(task.due);
  return (
    <span
      className={clsx(
        "flex w-full min-w-0 gap-1.5 rounded-[7px] text-left text-xs transition-colors",
        tall ? "px-2 py-2" : "h-[22px] items-center px-1.5",
        lifted ? "bg-raised shadow-raise" : "bg-well hover:bg-well-strong",
        task.source && "bg-transparent ring-1 ring-line ring-inset",
        (task.done || task.source) && "text-ink-3"
      )}
    >
      <span className={clsx("flex shrink-0", tall && "pt-1")}>
        {task.source ? <Repeat2 size={11} aria-hidden /> : <FocusDot focus={task.focus} size={7} />}
      </span>
      <span className={clsx("min-w-0 flex-1", tall ? "leading-snug" : "truncate")}>
        <span className={clsx(tall && "line-clamp-3", task.done && "line-through")}>{task.title}</span>
        {tall && time && <span className="mt-0.5 block text-2xs tabular text-ink-3">{time}</span>}
      </span>
      {/* In a narrow cell the title needs the room. */}
      {!tall && time && <span className="hidden shrink-0 text-2xs tabular text-ink-3 @min-[8.5rem]:inline">{time}</span>}
    </span>
  );
}

/** A task inside a day of the month or the week. */
export function Pill({ task, tall }: { task: CalendarTask; tall?: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDragTask("pill", task);
  const menu = useTaskMenu(task.source ?? task);
  return (
    <li ref={setNodeRef} className={clsx("@container min-w-0", isDragging && "opacity-35")}>
      <RightClick items={menu} longPress={false}>
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          role="button"
          aria-disabled={undefined}
          aria-roledescription={task.source ? undefined : attributes["aria-roledescription"]}
          onClick={(e) => {
            e.stopPropagation();
            openTask(task);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className="block w-full touch-manipulation rounded-[7px] select-none"
        >
          <PillFace task={task} tall={tall} />
        </button>
      </RightClick>
    </li>
  );
}

/** A task in the list of one day. */
export function DayTask({ task }: { task: CalendarTask }) {
  const { setNodeRef, listeners, isDragging } = useDragTask("row", task);
  if (task.source) {
    return (
      <li>
        <button
          type="button"
          onClick={() => openTask(task)}
          className="-mx-2.5 flex w-[calc(100%+1.25rem)] items-start gap-3.5 rounded-[12px] px-2.5 py-2.5 text-left transition-colors hover:bg-well"
        >
          <Repeat2 size={18} className="mx-px mt-px shrink-0 text-ink-3" aria-hidden />
          <span className="min-w-0">
            <span className="block text-[0.9375rem] leading-snug text-ink-2">{task.title}</span>
            <span className="mt-1 block text-[0.8125rem] text-ink-3">
              {repeatLabel(task)}
              {hasTime(task.due) && `, ${fmt.time(task.due)}`}
            </span>
          </span>
        </button>
      </li>
    );
  }
  // The row has buttons of its own, so only the pointer picks it up. Its menu moves it from the keyboard.
  const { onKeyDown: _keys, ...pointer } = listeners ?? {};
  return (
    <li ref={setNodeRef} {...pointer} className={clsx("touch-manipulation", isDragging && "opacity-35")}>
      <TaskRow task={task} hide="day" compact longPress={false} />
    </li>
  );
}

/** "Today" and the date, or the weekday and the date. */
export const dayName = (day: Date) => (Math.abs(daysFromToday(day)) <= 1 ? dueLabel(day) : fmt.weekdayLong(day));

/** One day as a list, for the agenda and for a week on a phone. */
export function DaySection({ day, tasks, onAdd }: { day: Date; tasks: CalendarTask[]; onAdd: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey(day) });
  return (
    <section ref={setNodeRef} className={clsx("-mx-3 rounded-card px-3 pb-2 transition-colors", isOver && "bg-glow")}>
      <header className="flex items-center gap-2 border-b border-line py-1.5">
        {daysFromToday(day) === 0 && <span aria-hidden className="size-2 rounded-[2.5px] bg-accent" />}
        <h2 className="text-[0.9375rem]">{dayName(day)}</h2>
        <span className="text-sm text-ink-3">{fmt.day(day)}</span>
        <IconButton label={`Add a task for ${fmt.full(day)}`} size="sm" onClick={onAdd} className="-mr-1 ml-auto">
          <Plus />
        </IconButton>
      </header>
      {tasks.length > 0 && <DayTasks tasks={tasks} className="mt-1" />}
    </section>
  );
}

export const DayTasks = ({ tasks, className }: { tasks: CalendarTask[]; className?: string }): ReactNode => (
  <ul className={className}>
    {tasks.map((t) => (
      <DayTask key={t.id} task={t} />
    ))}
  </ul>
);

/** What is open on a day too small for words. */
export function Dots({ tasks }: { tasks: CalendarTask[] }) {
  const open = tasks.filter((t) => !t.done);
  return (
    <span aria-hidden className="flex h-1.5 justify-center gap-[3px]">
      {open.slice(0, 4).map((t) => (
        <span
          key={t.id}
          style={{ background: focusColor(t.focus) }}
          className={clsx("size-[5px] rounded-[1.5px]", t.focus === "none" && "bg-ink-3", t.source && "opacity-45")}
        />
      ))}
    </span>
  );
}
