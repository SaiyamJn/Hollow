import { create } from "zustand";
import { flatten } from "@/lib/taskCache";
import type { Task } from "@/lib/types";
import { boot, on, post } from "../bridge";
import type { DueTask, ReminderSettings } from "../protocol";

// In the phone app the phone reminds, whether Hollow is open or not. The page
// tells it what is due, and shows a card for a reminder that was tapped.

export interface Reminder {
  taskId: string;
  title: string;
  dueAt: string;
}

export const REMINDER_HINT = "Your phone reminds you, also while Hollow is closed.";
export const REMINDER_NOTE = {
  granted: "You can complete a task or put it off right from its notification.",
  default: "Your phone doesn’t let Hollow send notifications yet.",
};

interface ReminderState {
  enabled: boolean;
  permission: keyof typeof REMINDER_NOTE;
  active: Reminder[];
  dismiss: (taskId: string) => void;
  snooze: (taskId: string) => void;
  setEnabled: (on: boolean) => void;
}

const stateOf = ({ enabled, allowed }: ReminderSettings) => ({ enabled, permission: allowed ? "granted" : "default" }) as const;

/** What the phone was last told. At the start it may still know something older. */
let due: DueTask[] | undefined;

export const useReminders = create<ReminderState>()((set, get) => ({
  ...stateOf(boot.reminders),
  active: [],
  dismiss: (taskId) => set((s) => ({ active: s.active.filter((r) => r.taskId !== taskId) })),
  snooze: (taskId) => {
    const task = due?.find((t) => t.id === taskId);
    if (task) post({ type: "snooze", task });
    get().dismiss(taskId);
  },
  setEnabled: (on) => {
    set({ enabled: on });
    post({ type: "remind", on });
  },
}));

on("reminders", ({ reminders }) => useReminders.setState(stateOf(reminders)));

/** Tell the phone what is due. It looks after the rest. */
export function checkReminders(tasks: Task[]): number {
  const open = flatten(tasks).filter((t) => !t.done && !t.deletedAt && t.dueAt);
  const next = open.map(({ id, title, dueAt }) => ({ id, title, dueAt: dueAt! }));
  if (JSON.stringify(next) !== JSON.stringify(due)) post({ type: "due", tasks: (due = next) });
  showTapped();
  return 60 * 60_000;
}

let tapped = "";
function showTapped() {
  const task = due?.find((t) => t.id === tapped);
  if (!task) return;
  tapped = "";
  useReminders.setState((s) => ({
    active: [{ taskId: task.id, title: task.title, dueAt: task.dueAt }, ...s.active.filter((r) => r.taskId !== task.id)],
  }));
}

on("reminder", ({ taskId }) => {
  tapped = taskId;
  // Right after the start the tasks are still on their way.
  showTapped();
});
