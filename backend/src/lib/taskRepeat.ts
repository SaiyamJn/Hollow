/** Shared recurrence helpers for tasks (weekdays 0=Sun … 6=Sat). */

export type RepeatRule = "daily" | "weekly" | "monthly" | "yearly";
export type RepeatEnd = "never" | "on" | "after";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

export function clampTzOffsetMinutes(offset: number | null | undefined): number {
  if (offset == null || !Number.isFinite(offset)) return 0;
  return Math.max(-840, Math.min(840, Math.trunc(offset)));
}

export function parseRepeatDays(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const days = [...new Set(parsed.map(Number).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
    return days.length ? days : null;
  } catch {
    return null;
  }
}

export function serializeRepeatDays(days: number[] | null | undefined): string | null {
  if (!days?.length) return null;
  const clean = [...new Set(days.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  return clean.length ? JSON.stringify(clean) : null;
}

export function clampInterval(n: number | null | undefined): number {
  if (!n || !Number.isFinite(n)) return 1;
  return Math.min(99, Math.max(1, Math.floor(n)));
}

export function normalizeRepeatEnd(end: string | null | undefined): RepeatEnd {
  if (end === "on" || end === "after") return end;
  return "never";
}

/** Shift an instant into a synthetic UTC Date whose UTC getters mirror client wall-clock time. */
function toWall(d: Date, tzOffsetMinutes: number): Date {
  return new Date(d.getTime() + clampTzOffsetMinutes(tzOffsetMinutes) * MS_PER_MINUTE);
}

function fromWall(w: Date, tzOffsetMinutes: number): Date {
  return new Date(w.getTime() - clampTzOffsetMinutes(tzOffsetMinutes) * MS_PER_MINUTE);
}

function wallDayNumber(w: Date): number {
  return Math.floor(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()) / MS_PER_DAY);
}

export function wallDayKey(d: Date, tzOffsetMinutes = 0): string {
  const w = toWall(d, tzOffsetMinutes);
  const y = w.getUTCFullYear();
  const m = String(w.getUTCMonth() + 1).padStart(2, "0");
  const day = String(w.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfWeekDayNum(w: Date): number {
  return wallDayNumber(w) - w.getUTCDay();
}

function weekIndex(dayW: Date, anchorW: Date): number {
  return Math.floor((startOfWeekDayNum(dayW) - startOfWeekDayNum(anchorW)) / 7);
}

function matchesWeekly(dayW: Date, days: number[] | null, interval: number, anchorW: Date): boolean {
  const selected = days?.length ? days : [anchorW.getUTCDay()];
  if (!selected.includes(dayW.getUTCDay())) return false;
  if (interval <= 1) return true;
  const idx = weekIndex(dayW, anchorW);
  return idx >= 0 && idx % interval === 0;
}

function daysInMonthUTC(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function advanceWallSimple(fromW: Date, rule: RepeatRule, interval: number, anchorW: Date): Date {
  const step = clampInterval(interval);
  const next = new Date(fromW.getTime());
  switch (rule) {
    case "daily":
      next.setUTCDate(next.getUTCDate() + step);
      break;
    case "weekly":
      next.setUTCDate(next.getUTCDate() + 7 * step);
      break;
    case "monthly": {
      const anchorDay = anchorW.getUTCDate();
      const targetMonthIdx = next.getUTCFullYear() * 12 + next.getUTCMonth() + step;
      const year = Math.floor(targetMonthIdx / 12);
      const month = targetMonthIdx % 12;
      const day = Math.min(anchorDay, daysInMonthUTC(year, month));
      next.setUTCFullYear(year, month, day);
      break;
    }
    case "yearly": {
      const targetYear = next.getUTCFullYear() + step;
      const anchorMonth = anchorW.getUTCMonth();
      const anchorDay = anchorW.getUTCDate();
      const day = Math.min(anchorDay, daysInMonthUTC(targetYear, anchorMonth));
      next.setUTCFullYear(targetYear, anchorMonth, day);
      break;
    }
  }
  return next;
}

function nextWallDueAt(fromW: Date, rule: RepeatRule, days: number[] | null, interval: number, anchorW: Date): Date {
  const step = clampInterval(interval);
  if (rule === "weekly" && days?.length) {
    for (let i = 1; i <= 7 * step + 14; i++) {
      const cand = new Date(fromW.getTime());
      cand.setUTCDate(cand.getUTCDate() + i);
      if (matchesWeekly(cand, days, step, anchorW)) return cand;
    }
    return advanceWallSimple(fromW, "weekly", step, anchorW);
  }
  return advanceWallSimple(fromW, rule, step, anchorW);
}

/** Next due after `from` for a rule (interval, optional weekly weekdays, series anchor). */
export function nextDueAt(
  from: Date,
  rule: RepeatRule,
  days?: number[] | null,
  interval = 1,
  seriesAnchor?: Date | null,
  tzOffsetMinutes = 0
): Date {
  const fromW = toWall(from, tzOffsetMinutes);
  const anchorW = toWall(seriesAnchor ?? from, tzOffsetMinutes);
  return fromWall(nextWallDueAt(fromW, rule, days ?? null, interval, anchorW), tzOffsetMinutes);
}

/**
 * Advance until the next due is strictly after `after` (default: now).
 * Completing an overdue repeat must not spawn another already-past due.
 */
export function nextFutureDueAt(
  from: Date,
  rule: RepeatRule,
  days?: number[] | null,
  interval = 1,
  seriesAnchor?: Date | null,
  after: Date = new Date(),
  tzOffsetMinutes = 0
): Date {
  const fromW = toWall(from, tzOffsetMinutes);
  const anchorW = toWall(seriesAnchor ?? from, tzOffsetMinutes);
  const afterMs = after.getTime();
  let cursorW = nextWallDueAt(fromW, rule, days ?? null, interval, anchorW);
  for (let n = 0; n < 500 && fromWall(cursorW, tzOffsetMinutes).getTime() <= afterMs; n++) {
    cursorW = nextWallDueAt(cursorW, rule, days ?? null, interval, anchorW);
  }
  return fromWall(cursorW, tzOffsetMinutes);
}

/** Whether a generated occurrence on `day` is still within the series end rules. */
export function withinRepeatBounds(
  day: Date,
  opts: {
    end?: RepeatEnd | null;
    until?: Date | null;
    /** Remaining occurrences including the live due (for "after"). */
    count?: number | null;
    occurrenceIndex?: number;
    tzOffsetMinutes?: number;
  }
): boolean {
  const tz = opts.tzOffsetMinutes ?? 0;
  const end = normalizeRepeatEnd(opts.end ?? null);
  if (end === "on" && opts.until) {
    return wallDayNumber(toWall(day, tz)) <= wallDayNumber(toWall(opts.until, tz));
  }
  if (end === "after" && opts.count != null && opts.count > 0) {
    const idx = opts.occurrenceIndex ?? 0;
    return idx < opts.count;
  }
  return true;
}
