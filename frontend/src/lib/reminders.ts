import { create } from "zustand";
import { hasTime } from "./dates";
import { flatten } from "./taskCache";
import type { Task } from "./types";

// Reminders for due tasks. A web page can only remind while it is open; the
// phone app covers the rest.
const PREF = "hollow-task-reminders";
const SENT = "hollow-notified-tasks";
const SNOOZED = "hollow-notif-snooze";
const SNOOZE_MS = 60 * 60_000;
/** Opening Hollow shouldn't bring up everything that was ever due. */
const LATE_MS = 6 * 60 * 60_000;
const MAX_WAIT_MS = 60 * 60_000;

export interface Reminder {
  taskId: string;
  title: string;
  dueAt: string;
}

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

export const REMINDER_HINT = "While Hollow is closed, the phone app reminds you.";
export const REMINDER_NOTE = {
  granted: "Shown by your browser too, when Hollow is open in another tab.",
  default: "Shown inside Hollow. Your browser can show them too, when Hollow is open in another tab.",
  denied: "Shown inside Hollow. Notifications from this site are blocked; you can allow them in your browser’s settings for it.",
  unsupported: "Shown inside Hollow. This browser can’t show them outside the page.",
};

const notificationState = (): keyof typeof REMINDER_NOTE =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission;

interface ReminderState {
  enabled: boolean;
  /** Whether the browser may show them too. */
  permission: keyof typeof REMINDER_NOTE;
  active: Reminder[];
  dismiss: (taskId: string) => void;
  snooze: (taskId: string) => void;
  /** Turning on also asks for system notifications. Reminders still show inside Hollow without them. */
  setEnabled: (on: boolean) => Promise<void>;
}

const shown = new Map<string, Notification>();

export const useReminders = create<ReminderState>()((set) => {
  const dismiss = (taskId: string) => {
    shown.get(taskId)?.close();
    shown.delete(taskId);
    set((s) => ({ active: s.active.filter((r) => r.taskId !== taskId) }));
  };
  return {
    enabled: typeof window !== "undefined" && localStorage.getItem(PREF) !== "false",
    permission: notificationState(),
    active: [],
    dismiss,
    snooze: (taskId) => {
      write(SNOOZED, { ...read<Record<string, number>>(SNOOZED, {}), [taskId]: Date.now() + SNOOZE_MS });
      dismiss(taskId);
    },
    setEnabled: async (on) => {
      localStorage.setItem(PREF, String(on));
      set(on ? { enabled: true } : { enabled: false, active: [] });
      if (on && notificationState() === "default") await Notification.requestPermission().catch(() => undefined);
      set({ permission: notificationState() });
    },
  };
});

/** When a task is due. Days without a time remind at 9 in the morning. */
function remindAt(dueAt: string) {
  const due = new Date(dueAt);
  if (!hasTime(due)) due.setHours(9);
  return due.getTime();
}

/** Show what is due now. Returns how long to wait before looking again. */
export function checkReminders(tasks: Task[], now = Date.now()): number {
  const sent = new Set(read<string[]>(SENT, []));
  const snoozed = read<Record<string, number>>(SNOOZED, {});
  const open = flatten(tasks).filter((t) => !t.done && !t.deletedAt && t.dueAt);
  const due: Reminder[] = [];
  let next = now + MAX_WAIT_MS;

  for (const task of open) {
    const at = snoozed[task.id] ?? remindAt(task.dueAt!);
    if (at > now) {
      next = Math.min(next, at);
      continue;
    }
    const key = `${task.id}:${at}`;
    if (sent.has(key) || (now - at > LATE_MS && !snoozed[task.id])) continue;
    sent.add(key);
    delete snoozed[task.id];
    due.push({ taskId: task.id, title: task.title, dueAt: task.dueAt! });
  }

  const ids = new Set(open.map((t) => t.id));
  write(SENT, [...sent].slice(-300));
  write(SNOOZED, Object.fromEntries(Object.entries(snoozed).filter(([id]) => ids.has(id))));
  useReminders.setState((s) => ({
    active: [
      // Completed, deleted or rescheduled tasks take their reminder with them.
      ...s.active.filter((r) => open.some((t) => t.id === r.taskId && t.dueAt === r.dueAt)),
      ...due.filter((r) => !s.active.some((a) => a.taskId === r.taskId)),
    ],
  }));
  if (document.hidden) due.forEach(notify);
  return Math.max(1000, next - now);
}

function notify({ taskId, title }: Reminder) {
  if (notificationState() !== "granted") return;
  try {
    const n = new Notification(title, { body: "Due now", tag: `hollow-task-${taskId}`, icon: "/icon-192.png" });
    n.onclick = () => {
      window.focus();
      n.close();
    };
    shown.set(taskId, n);
  } catch {
    // Chrome on Android only allows these from a service worker.
  }
}
