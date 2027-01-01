import type { RepeatEnd, RepeatRule } from "./types";

export const WEEKDAY_OPTIONS: { value: number; short: string; label: string }[] = [
  { value: 0, short: "S", label: "Sun" },
  { value: 1, short: "M", label: "Mon" },
  { value: 2, short: "T", label: "Tue" },
  { value: 3, short: "W", label: "Wed" },
  { value: 4, short: "T", label: "Thu" },
  { value: 5, short: "F", label: "Fri" },
  { value: 6, short: "S", label: "Sat" },
];

export const UNIT_OPTIONS: { value: RepeatRule; singular: string; plural: string }[] = [
  { value: "daily", singular: "day", plural: "days" },
  { value: "weekly", singular: "week", plural: "weeks" },
  { value: "monthly", singular: "month", plural: "months" },
  { value: "yearly", singular: "year", plural: "years" },
];

export function normalizeRepeatDays(days: number[] | null | undefined): number[] | null {
  if (!days?.length) return null;
  const clean = [...new Set(days.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  return clean.length ? clean : null;
}

export function clampInterval(n: number | null | undefined): number {
  if (!n || !Number.isFinite(n)) return 1;
  return Math.min(99, Math.max(1, Math.floor(n)));
}

export function normalizeRepeatEnd(end: string | null | undefined): RepeatEnd {
  if (end === "on" || end === "after") return end;
  return "never";
}

export function defaultWeeklyDays(due: Date | null | undefined): number[] {
  return [due ? due.getDay() : new Date().getDay()];
}

/** The repeat fields of a task, or of a form that edits them. */
export interface Repeat {
  repeatRule: RepeatRule | null;
  repeatDays: number[] | null;
  repeatInterval: number;
  repeatEnd: RepeatEnd | null;
  repeatUntil: string | null;
  repeatCount: number | null;
}

export const NO_REPEAT: Repeat = {
  repeatRule: null,
  repeatDays: null,
  repeatInterval: 1,
  repeatEnd: null,
  repeatUntil: null,
  repeatCount: null,
};

/** "Every 2 weeks on Mon, Thu, until 4 Mar" */
export function repeatLabel(r: Repeat): string {
  const unit = UNIT_OPTIONS.find((u) => u.value === r.repeatRule);
  if (!unit) return "Doesn't repeat";
  const step = clampInterval(r.repeatInterval);
  let text = step === 1 ? `Every ${unit.singular}` : `Every ${step} ${unit.plural}`;
  const days = r.repeatRule === "weekly" ? normalizeRepeatDays(r.repeatDays) : null;
  if (days?.length === 7) text = step === 1 ? "Every day" : text;
  else if (days) text += ` on ${days.map((d) => WEEKDAY_OPTIONS[d].label).join(", ")}`;
  if (r.repeatEnd === "on" && r.repeatUntil) {
    text += `, until ${new Date(r.repeatUntil).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  } else if (r.repeatEnd === "after" && r.repeatCount) {
    text += `, ${r.repeatCount} more`;
  }
  return text;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfWeekDayNum(d: Date): number {
  const dayNum = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  return dayNum - d.getDay();
}

function weekIndex(day: Date, anchor: Date): number {
  return Math.floor((startOfWeekDayNum(day) - startOfWeekDayNum(anchor)) / 7);
}

function matchesWeekly(day: Date, days: number[] | null, interval: number, anchor: Date): boolean {
  const selected = days?.length ? days : [anchor.getDay()];
  if (!selected.includes(day.getDay())) return false;
  if (interval <= 1) return true;
  const idx = weekIndex(day, anchor);
  return idx >= 0 && idx % interval === 0;
}

function daysInMonthLocal(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function advanceSimple(from: Date, rule: RepeatRule, interval: number, anchor?: Date): Date {
  const next = new Date(from);
  const step = clampInterval(interval);
  const ref = anchor ?? from;
  switch (rule) {
    case "daily":
      next.setDate(next.getDate() + step);
      break;
    case "weekly":
      next.setDate(next.getDate() + 7 * step);
      break;
    case "monthly": {
      const targetIdx = next.getFullYear() * 12 + next.getMonth() + step;
      const year = Math.floor(targetIdx / 12);
      const month = targetIdx % 12;
      const day = Math.min(ref.getDate(), daysInMonthLocal(year, month));
      next.setFullYear(year, month, day);
      break;
    }
    case "yearly": {
      const year = next.getFullYear() + step;
      const month = ref.getMonth();
      const day = Math.min(ref.getDate(), daysInMonthLocal(year, month));
      next.setFullYear(year, month, day);
      break;
    }
  }
  return next;
}

export function nextDueAt(
  from: Date,
  rule: RepeatRule,
  days?: number[] | null,
  interval = 1,
  seriesAnchor?: Date | null
): Date {
  const step = clampInterval(interval);
  const anchor = seriesAnchor ? new Date(seriesAnchor) : new Date(from);

  if (rule === "weekly" && days?.length) {
    for (let i = 1; i <= 7 * step + 14; i++) {
      const cand = addDays(from, i);
      if (matchesWeekly(cand, days, step, anchor)) return cand;
    }
    return advanceSimple(from, "weekly", step, anchor);
  }

  return advanceSimple(from, rule, step, anchor);
}

export function nextFutureDueAt(
  from: Date,
  rule: RepeatRule,
  days?: number[] | null,
  interval = 1,
  seriesAnchor?: Date | null,
  after: Date = new Date()
): Date {
  const anchor = seriesAnchor ? new Date(seriesAnchor) : new Date(from);
  let cursor = nextDueAt(from, rule, days, interval, anchor);
  for (let n = 0; n < 500 && cursor.getTime() <= after.getTime(); n++) {
    cursor = nextDueAt(cursor, rule, days, interval, anchor);
  }
  return cursor;
}

export function withinRepeatBounds(
  day: Date,
  opts: {
    end?: RepeatEnd | null;
    until?: Date | string | null;
    count?: number | null;
    occurrenceIndex?: number;
  }
): boolean {
  const e = normalizeRepeatEnd(opts.end ?? null);
  if (e === "on" && opts.until) {
    const until = typeof opts.until === "string" ? new Date(opts.until) : opts.until;
    if (!Number.isNaN(until.getTime())) {
      return startOfDay(day).getTime() <= startOfDay(until).getTime();
    }
  }
  if (e === "after" && opts.count != null && opts.count > 0) {
    return (opts.occurrenceIndex ?? 0) < opts.count;
  }
  return true;
}
