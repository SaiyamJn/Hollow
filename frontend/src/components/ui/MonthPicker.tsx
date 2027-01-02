"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { addMonths, DAY_KEYS, dayKey, fmt, isToday, monthGrid, sameDay, startOfDay, weekDays } from "@/lib/dates";
import { IconButton } from "./Button";

/** A month to pick a day from. Arrow keys move by day and week, Page Up and Down by month. */
export function MonthPicker({ value, onSelect }: { value: Date | null; onSelect: (day: Date) => void }) {
  const [cursor, setCursor] = useState(() => startOfDay(value ?? new Date()));
  const grid = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent) {
    const step = DAY_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step(cursor);
    setCursor(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${dayKey(next)}"]`)?.focus());
  }

  return (
    <div>
      <div className="flex items-center justify-between pb-1 pl-2">
        <h3 aria-live="polite" className="text-sm">
          {fmt.monthYear(cursor)}
        </h3>
        <div className="flex">
          <IconButton label="Previous month" size="sm" onClick={() => setCursor(addMonths(cursor, -1))}>
            <ChevronLeft />
          </IconButton>
          <IconButton label="Next month" size="sm" onClick={() => setCursor(addMonths(cursor, 1))}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      <div ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-7">
        {weekDays(cursor).map((d) => (
          <span key={d.getDay()} aria-hidden className="grid h-7 place-items-center text-2xs text-ink-3">
            {fmt.weekday(d).slice(0, 2)}
          </span>
        ))}
        {monthGrid(cursor).map((day) => {
          const selected = !!value && sameDay(day, value);
          const today = isToday(day);
          return (
            <button
              key={dayKey(day)}
              type="button"
              data-day={dayKey(day)}
              tabIndex={sameDay(day, cursor) ? 0 : -1}
              aria-label={fmt.full(day)}
              aria-pressed={selected}
              aria-current={today ? "date" : undefined}
              onClick={() => onSelect(day)}
              className={clsx(
                "relative mx-auto grid size-9 place-items-center rounded-[10px] text-[0.8125rem] tabular transition-colors pointer-coarse:size-10",
                selected
                  ? "bg-accent font-medium text-on-accent"
                  : clsx("hover:bg-well-strong", day.getMonth() === cursor.getMonth() ? "text-ink" : "text-ink-3/60")
              )}
            >
              {day.getDate()}
              {today && <span aria-hidden className="absolute bottom-1 size-1 rounded-[1.5px] bg-accent" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
