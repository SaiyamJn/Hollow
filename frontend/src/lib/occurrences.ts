import type { Task } from "./types";
import { atTimeOf, dayKey, hasTime, startOfDay } from "./dates";
import {
  clampInterval,
  nextDueAt,
  normalizeRepeatDays,
  normalizeRepeatEnd,
  withinRepeatBounds,
} from "./repeat";
import { compareTaskPriority } from "./focus";

export type CalendarTask = Task & {
  due: Date;
  /** A future round of a repeating task. It only exists in the calendar. */
  source?: Task;
};

export function datedTasks(tasks: Task[] | undefined): CalendarTask[] {
  if (!tasks?.length) return [];
  const out: CalendarTask[] = [];
  for (const t of tasks) {
    if (t.dueAt) {
      const due = new Date(t.dueAt);
      if (!Number.isNaN(due.getTime())) out.push({ ...t, due });
    }
    for (const s of t.subtasks ?? []) {
      if (s.dueAt) {
        const due = new Date(s.dueAt);
        if (!Number.isNaN(due.getTime())) out.push({ ...s, due });
      }
    }
  }
  return out;
}

function seriesKey(t: CalendarTask): string {
  return `${t.parentTaskId ?? ""}|${t.title.trim().toLowerCase()}|${t.repeatRule ?? ""}`;
}

export function expandForRange(
  items: CalendarTask[],
  rangeStart: Date,
  rangeEnd: Date,
  maxPerTask = 420
): CalendarTask[] {
  const start = startOfDay(rangeStart);
  const end = startOfDay(rangeEnd);
  const out: CalendarTask[] = [];
  const activeRealDays = new Set<string>();
  for (const t of items) {
    if (!t.done && t.repeatRule) {
      activeRealDays.add(`${seriesKey(t)}::${dayKey(t.due)}`);
    }
  }

  for (const t of items) {
    const dueDay = startOfDay(t.due);
    const days = t.repeatRule === "weekly" ? normalizeRepeatDays(t.repeatDays) : null;
    const interval = clampInterval(t.repeatInterval ?? 1);
    const endMode = normalizeRepeatEnd(t.repeatEnd);
    const until = t.repeatUntil ? new Date(t.repeatUntil) : null;
    const count = t.repeatCount ?? null;

    if (dueDay >= start && dueDay <= end) {
      out.push(t);
    }

    if (!t.repeatRule || t.done) continue;

    let cursor = nextDueAt(dueDay, t.repeatRule, days, interval, dueDay);
    let n = 0;
    const keyPrefix = seriesKey(t);
    while (cursor <= end && n < maxPerTask) {
      const inBounds = withinRepeatBounds(cursor, {
        end: endMode,
        until,
        count,
        occurrenceIndex: n + 1,
      });
      if (
        cursor >= start &&
        cursor.getTime() !== dueDay.getTime() &&
        inBounds &&
        !activeRealDays.has(`${keyPrefix}::${dayKey(cursor)}`)
      ) {
        out.push({
          ...t,
          id: `${t.id}__${dayKey(cursor)}`,
          due: atTimeOf(cursor, t.due),
          source: t,
          done: false,
        });
      }
      if (!inBounds) break;
      cursor = nextDueAt(cursor, t.repeatRule, days, interval, dueDay);
      n += 1;
    }
  }

  return out;
}

/** Open before done, future rounds after both, things for the whole day first, then by the clock. */
const inDayOrder = (a: CalendarTask, b: CalendarTask) =>
  Number(!!a.source) - Number(!!b.source) ||
  Number(a.done) - Number(b.done) ||
  Number(hasTime(a.due)) - Number(hasTime(b.due)) ||
  (hasTime(a.due) ? a.due.getTime() - b.due.getTime() : 0) ||
  compareTaskPriority(a, b);

export function groupByDay(items: CalendarTask[]): Map<string, CalendarTask[]> {
  const map = new Map<string, CalendarTask[]>();
  for (const t of items) {
    const key = dayKey(t.due);
    const list = map.get(key);
    if (list) list.push(t);
    else map.set(key, [t]);
  }
  for (const list of map.values()) list.sort(inDayOrder);
  return map;
}

export function tasksOnDay(byDay: Map<string, CalendarTask[]>, day: Date): CalendarTask[] {
  return byDay.get(dayKey(day)) ?? [];
}
