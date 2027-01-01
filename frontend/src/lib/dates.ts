export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
};
/** Jan 31 plus one month is the last day of February, not early March. */
export function addMonths(d: Date, n: number) {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  const next = new Date(d);
  next.setFullYear(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
  return next;
}
export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** 0 = Sunday … 6 = Saturday, from the browser's region. Sunday when it can't tell. */
export const WEEK_START: number = (() => {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 7) % 7;
  } catch {
    return 0;
  }
})();
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() - WEEK_START + 7) % 7));
export const weekDays = (d: Date) => Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d), i));
/** The weeks that cover a month, as whole rows. */
export function monthGrid(d: Date) {
  const first = startOfWeek(startOfMonth(d));
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const days = Math.round((startOfWeek(last).getTime() - first.getTime()) / 86_400_000) + 7;
  return Array.from({ length: days }, (_, i) => addDays(first, i));
}

export const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const isToday = (d: Date) => sameDay(d, new Date());
/** Whole days from today: -1 yesterday, 0 today, 1 tomorrow. */
export const daysFromToday = (d: Date) =>
  Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / 86_400_000);

const pad = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD in local time. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDayKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** A due date without a time is stored as local midnight. */
export const hasTime = (d: Date) => d.getHours() !== 0 || d.getMinutes() !== 0;

/** What the arrow keys do in a month. */
export const DAY_KEYS: Record<string, (d: Date) => Date> = {
  ArrowLeft: (d) => addDays(d, -1),
  ArrowRight: (d) => addDays(d, 1),
  ArrowUp: (d) => addDays(d, -7),
  ArrowDown: (d) => addDays(d, 7),
  PageUp: (d) => addMonths(d, -1),
  PageDown: (d) => addMonths(d, 1),
};

/** Another day at the time of day of `time`. */
export const atTimeOf = (day: Date, time: Date | null) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), time?.getHours() ?? 0, time?.getMinutes() ?? 0);

const format = (options: Intl.DateTimeFormatOptions) => {
  let f: Intl.DateTimeFormat | undefined;
  return (d: Date) => (f ??= new Intl.DateTimeFormat(undefined, options)).format(d);
};
export const fmt = {
  time: format({ hour: "numeric", minute: "2-digit" }),
  day: format({ month: "short", day: "numeric" }),
  dayYear: format({ month: "short", day: "numeric", year: "numeric" }),
  weekday: format({ weekday: "short" }),
  weekdayLong: format({ weekday: "long" }),
  weekdayDay: format({ weekday: "short", month: "short", day: "numeric" }),
  full: format({ weekday: "long", month: "long", day: "numeric" }),
  month: format({ month: "long" }),
  year: format({ year: "numeric" }),
  monthYear: format({ month: "long", year: "numeric" }),
};
const range = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
/** "4 – 10 Jan" */
export const rangeLabel = (from: Date, to: Date) => range.formatRange(from, to);

/** "Today", "Tomorrow", "Fri", "12 Mar" and the time when there is one. */
export function dueLabel(due: Date) {
  const days = daysFromToday(due);
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : days === -1
          ? "Yesterday"
          : days > 1 && days < 7
            ? fmt.weekdayLong(due)
            : due.getFullYear() === new Date().getFullYear()
              ? fmt.day(due)
              : fmt.dayYear(due);
  return hasTime(due) ? `${day}, ${fmt.time(due)}` : day;
}

export function isOverdue(due: Date, now = new Date()) {
  return hasTime(due) ? due < now : startOfDay(due) < startOfDay(now);
}

/** "just now", "5 min ago", "yesterday", "12 Mar" */
export function ago(iso: string) {
  const then = new Date(iso);
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const days = -daysFromToday(then);
  if (days === 0) return `${Math.floor(minutes / 60)} h ago`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return then.getFullYear() === new Date().getFullYear() ? fmt.day(then) : fmt.dayYear(then);
}

/** Journal pages are named by date, like 2027-01-04. Shown the way people say it. */
export function pageTitle(title: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(title)) return title;
  const day = fromDayKey(title);
  return day.getFullYear() === new Date().getFullYear() ? fmt.weekdayDay(day) : fmt.dayYear(day);
}
