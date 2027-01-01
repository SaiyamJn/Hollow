"use client";

import { useDroppable } from "@dnd-kit/core";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { DAY_KEYS, dayKey, fmt, monthGrid, sameDay, weekDays } from "@/lib/dates";
import { useHeight } from "@/lib/hooks";
import type { CalendarTask } from "@/lib/occurrences";
import { addOn, Dots, Pill } from "./parts";

interface MonthProps {
  /** The chosen day. Its month is on screen. */
  day: Date;
  today: Date;
  tasksOn: (day: Date) => CalendarTask[];
  onPick: (day: Date) => void;
  group: string | null;
}

export function Month({ day, today, tasksOn, onPick, group }: MonthProps) {
  const root = useRef<HTMLDivElement>(null);
  const [grid, height] = useHeight();
  const days = monthGrid(day);
  const weeks = days.length / 7;
  // Lines that fit under the date.
  const room = Math.max(1, Math.floor((height / weeks - 44) / 25));

  function onKeyDown(e: KeyboardEvent) {
    const step = DAY_KEYS[e.key];
    if (!step || !(e.target as HTMLElement).dataset.day) return;
    e.preventDefault();
    const next = step(day);
    onPick(next);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-day="${dayKey(next)}"]`)?.focus());
  }

  return (
    <div ref={root} className="flex min-h-0 flex-col">
      <div aria-hidden className="grid grid-cols-7 gap-1 pb-1.5 sm:gap-1.5">
        {weekDays(day).map((d) => (
          <span key={d.getDay()} className="truncate text-center text-xs text-ink-3 sm:px-2.5 sm:text-left">
            {fmt.weekday(d)}
          </span>
        ))}
      </div>
      <div
        ref={grid}
        key={fmt.monthYear(day)}
        role="group"
        aria-label={fmt.monthYear(day)}
        onKeyDown={onKeyDown}
        className="grid min-h-0 flex-1 animate-fade auto-rows-[3.25rem] grid-cols-7 gap-1 sm:auto-rows-[minmax(6rem,1fr)] sm:gap-1.5"
      >
        {days.map((d) => (
          <Day
            key={dayKey(d)}
            day={d}
            tasks={tasksOn(d)}
            room={room}
            outside={d.getMonth() !== day.getMonth()}
            isToday={sameDay(d, today)}
            selected={sameDay(d, day)}
            onPick={() => onPick(d)}
            onAdd={() => addOn(d, group)}
          />
        ))}
      </div>
    </div>
  );
}

interface DayProps {
  day: Date;
  tasks: CalendarTask[];
  room: number;
  outside: boolean;
  isToday: boolean;
  selected: boolean;
  onPick: () => void;
  onAdd: () => void;
}

/** Each day is an opening of its own. Today is the lit one. */
function Day({ day, tasks, room, outside, isToday, selected, onPick, onAdd }: DayProps) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey(day) });
  const shown = tasks.length > room ? tasks.slice(0, room - 1) : tasks;
  const open = tasks.filter((t) => !t.done).length;
  return (
    <div
      ref={setNodeRef}
      onClick={onPick}
      onDoubleClick={onAdd}
      className={clsx(
        "group/day relative flex min-w-0 flex-col items-center gap-1 rounded-[11px] p-1 transition-[background-color,box-shadow] sm:items-stretch sm:rounded-[13px] sm:p-1.5",
        !outside && "bg-well",
        selected ? "ring-[1.5px] ring-ink-3 ring-inset" : "hover:bg-well-strong",
        isOver && "bg-glow! ring-2 ring-accent ring-inset"
      )}
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          data-day={dayKey(day)}
          tabIndex={selected ? 0 : -1}
          aria-label={`${fmt.full(day)}${open ? `, ${open} open` : ""}`}
          aria-current={isToday ? "date" : undefined}
          aria-pressed={selected}
          className={clsx(
            "grid size-6.5 place-items-center rounded-[8px] text-[0.8125rem] tabular after:absolute after:inset-0 after:rounded-[inherit] sm:after:hidden",
            isToday ? "bg-accent font-medium text-on-accent" : outside ? "text-ink-3/60" : selected ? "font-medium text-ink" : "text-ink-2"
          )}
        >
          {day.getDate()}
        </button>
        <button
          type="button"
          aria-label={`Add a task for ${fmt.full(day)}`}
          tabIndex={selected ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          className="hidden size-6 place-items-center rounded-[7px] text-ink-3 opacity-0 transition-opacity group-hover/day:opacity-100 hover:bg-well-strong hover:text-ink focus-visible:opacity-100 sm:grid"
        >
          <Plus size={14} />
        </button>
      </div>
      <span className="sm:hidden">
        <Dots tasks={tasks} />
      </span>
      <ul className={clsx("hidden min-h-0 flex-col gap-[3px] overflow-hidden sm:flex", outside && "opacity-50")}>
        {shown.map((t) => (
          <Pill key={t.id} task={t} />
        ))}
        {tasks.length > shown.length && <li className="px-1.5 text-2xs leading-5 text-ink-3">{tasks.length - shown.length} more</li>}
      </ul>
    </div>
  );
}
