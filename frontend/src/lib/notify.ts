import type { Task } from "./types";

// Browser notifications for due tasks. The web app can only notify while a
// tab is open, so AppShell runs notifyDueTasks on updates, visibility, and a regular tick.
const PREF_KEY = "hollow-task-reminders";
const SENT_KEY = "hollow-notified-tasks";
const SNOOZE_KEY = "hollow-notif-snooze";
const SNOOZE_MS = 60 * 60 * 1000;
const OVERDUE_GRACE_MS = 6 * 60 * 60 * 1000;

export type ReminderPrompt = {
  taskId: string;
  title: string;
  kind: "due" | "overdue" | "reminder";
};

type PromptListener = (prompt: ReminderPrompt) => void;
type ClearListener = (taskId: string) => void;
let promptListener: PromptListener | null = null;
let clearListener: ClearListener | null = null;
const openNotifications = new Map<string, Notification>();
const snoozeTimers = new Map<string, number>();
const upcomingTimers = new Map<string, { timer: number; dueMs: number }>();
const pendingPrompts = new Map<string, ReminderPrompt>();

function emitPrompt(prompt: ReminderPrompt) {
  if (typeof document !== "undefined" && document.visibilityState === "visible" && promptListener) {
    promptListener(prompt);
  } else {
    pendingPrompts.set(prompt.taskId, prompt);
  }
}

function flushPendingPrompts() {
  if (typeof document !== "undefined" && document.visibilityState === "visible" && promptListener) {
    for (const next of pendingPrompts.values()) {
      promptListener(next);
    }
    pendingPrompts.clear();
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    flushPendingPrompts();
  });
}

export function subscribeReminderPrompt(listener: PromptListener) {
  promptListener = listener;
  flushPendingPrompts();
  return () => {
    if (promptListener === listener) promptListener = null;
  };
}

export function subscribeReminderClear(listener: ClearListener) {
  clearListener = listener;
  return () => {
    if (clearListener === listener) clearListener = null;
  };
}

export function remindersPref(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(PREF_KEY) !== "false";
}

function getSnoozes(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function setSnoozes(map: Record<string, number>) {
  localStorage.setItem(SNOOZE_KEY, JSON.stringify(map));
}

/** Prompt for browser notification permission on user gesture when reminders are enabled. */
export function requestReminderPermissionIfNeeded() {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (!remindersPref()) return;
  if (Notification.permission === "default") {
    void Notification.requestPermission().catch(() => undefined);
  }
}

/** Returns the effective state (false if explicitly disabled). */
export async function setRemindersEnabled(on: boolean): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!on) {
    localStorage.setItem(PREF_KEY, "false");
    for (const entry of upcomingTimers.values()) window.clearTimeout(entry.timer);
    upcomingTimers.clear();
    for (const timer of snoozeTimers.values()) window.clearTimeout(timer);
    snoozeTimers.clear();
    for (const n of openNotifications.values()) n.close();
    openNotifications.clear();
    pendingPrompts.clear();
    return false;
  }
  localStorage.setItem(PREF_KEY, "true");
  if ("Notification" in window && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      // ignore
    }
  }
  return true;
}

export function dismissTaskNotification(taskId: string) {
  pendingPrompts.delete(taskId);
  const upcoming = upcomingTimers.get(taskId);
  if (upcoming) {
    window.clearTimeout(upcoming.timer);
    upcomingTimers.delete(taskId);
  }
  const timer = snoozeTimers.get(taskId);
  if (timer) {
    window.clearTimeout(timer);
    snoozeTimers.delete(taskId);
  }
  closeSystemNotification(taskId);
  clearListener?.(taskId);
}

function closeSystemNotification(taskId: string) {
  const existing = openNotifications.get(taskId);
  existing?.close();
  openNotifications.delete(taskId);
}

export function snoozeTaskReminder(
  taskId: string,
  title = "Task",
  kind: ReminderPrompt["kind"] = "reminder"
) {
  dismissTaskNotification(taskId);
  const snoozes = getSnoozes();
  snoozes[taskId] = Date.now() + SNOOZE_MS;
  setSnoozes(snoozes);
  try {
    const sent = new Set<string>(JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]"));
    for (const key of [...sent]) {
      if (key.startsWith(`${taskId}:`)) sent.delete(key);
    }
    localStorage.setItem(SENT_KEY, JSON.stringify([...sent]));
  } catch {
    // ignore
  }
  const timer = window.setTimeout(() => {
    snoozeTimers.delete(taskId);
    const current = getSnoozes();
    if (!current[taskId] || current[taskId] > Date.now() + 2_000) return;
    delete current[taskId];
    setSnoozes(current);
    emitPrompt({ taskId, title, kind });
    showSystemNotification(taskId, title, kind);
  }, SNOOZE_MS);
  snoozeTimers.set(taskId, timer);
}

function showSystemNotification(taskId: string, title: string, kind: ReminderPrompt["kind"]) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    const heading =
      kind === "overdue" ? "Task overdue" : kind === "due" ? "Task due" : "Task reminder";
    closeSystemNotification(taskId);
    const n = new Notification(heading, {
      body: title,
      tag: `hollow-task-${taskId}`,
      requireInteraction: true,
    });
    openNotifications.set(taskId, n);
    n.onclick = () => {
      window.focus();
      openNotifications.delete(taskId);
      n.close();
      emitPrompt({ taskId, title, kind });
    };
  } catch {
    // Non-secure context or browser restrictions
  }
}

/** Date-only tasks (stored at midnight local) remind at 9:00 AM local, matching mobile. */
function reminderMs(dueAtIso: string): number {
  const d = new Date(dueAtIso);
  if (Number.isNaN(d.getTime())) return NaN;
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) {
    d.setHours(9, 0, 0, 0);
  }
  return d.getTime();
}

export function notifyDueTasks(tasks: Task[]) {
  if (!remindersPref()) return;
  const sent = new Set<string>(JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]"));
  const snoozes = getSnoozes();
  const now = Date.now();
  let changed = false;
  const openDatedIds = new Set<string>();
  const openIds = new Set<string>();

  for (const task of tasks) {
    if (task.done || task.deletedAt) {
      dismissTaskNotification(task.id);
      if (snoozes[task.id]) {
        delete snoozes[task.id];
        changed = true;
      }
      continue;
    }
    if (task.parentTaskId) continue;
    openIds.add(task.id);
    if (!task.dueAt) continue;

    const due = reminderMs(task.dueAt);
    if (Number.isNaN(due)) continue;
    openDatedIds.add(task.id);

    const snoozeUntil = snoozes[task.id];
    if (snoozeUntil && snoozeUntil > now) {
      const existing = upcomingTimers.get(task.id);
      if (existing) {
        window.clearTimeout(existing.timer);
        upcomingTimers.delete(task.id);
      }
      if (!snoozeTimers.has(task.id)) {
        const timer = window.setTimeout(() => {
          snoozeTimers.delete(task.id);
          const current = getSnoozes();
          if (!current[task.id] || current[task.id] > Date.now() + 2_000) return;
          delete current[task.id];
          setSnoozes(current);
          emitPrompt({ taskId: task.id, title: task.title, kind: "reminder" });
          showSystemNotification(task.id, task.title, "reminder");
        }, snoozeUntil - now);
        snoozeTimers.set(task.id, timer);
      }
      continue;
    }
    if (snoozeUntil) delete snoozes[task.id];

    if (due > now) {
      const ms = due - now;
      const existing = upcomingTimers.get(task.id);
      if (existing && existing.dueMs !== due) {
        window.clearTimeout(existing.timer);
        upcomingTimers.delete(task.id);
      }
      if (ms <= 24 * 60 * 60 * 1000 && !upcomingTimers.has(task.id)) {
        const timer = window.setTimeout(async () => {
          upcomingTimers.delete(task.id);
          try {
            const { fetchTask } = await import("./api");
            const fresh = await fetchTask(task.id);
            if (fresh && !fresh.done && !fresh.deletedAt) {
              notifyDueTasks([fresh]);
            } else {
              dismissTaskNotification(task.id);
            }
          } catch {
            // If offline, fire using known task data rather than silently skipping.
            notifyDueTasks([task]);
          }
        }, ms);
        upcomingTimers.set(task.id, { timer, dueMs: due });
      }
      continue;
    }

    // Clear any stale future timer if dueAt was moved to the past.
    const staleUpcoming = upcomingTimers.get(task.id);
    if (staleUpcoming) {
      window.clearTimeout(staleUpcoming.timer);
      upcomingTimers.delete(task.id);
    }

    if (now - due > OVERDUE_GRACE_MS && !snoozeUntil) continue;
    const key = `${task.id}:${due}`;
    if (sent.has(key) && !snoozeUntil) continue;

    const kind: ReminderPrompt["kind"] = now - due > 60_000 ? "overdue" : "due";
    const prompt = { taskId: task.id, title: task.title, kind };
    emitPrompt(prompt);
    showSystemNotification(task.id, task.title, kind);
    sent.add(key);
    changed = true;
  }

  // Cancel timers for tasks that were removed or had their dueAt cleared.
  for (const [id, entry] of upcomingTimers.entries()) {
    if (!openDatedIds.has(id)) {
      window.clearTimeout(entry.timer);
      upcomingTimers.delete(id);
    }
  }
  for (const id of Object.keys(snoozes)) {
    if (!openIds.has(id)) delete snoozes[id];
  }
  setSnoozes(snoozes);
  if (changed) localStorage.setItem(SENT_KEY, JSON.stringify([...sent].slice(-300)));
}
