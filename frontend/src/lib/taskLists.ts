import { addDays, startOfDay } from "./dates";
import { compareTaskPriority } from "./focus";
import { flatten } from "./taskCache";
import type { Task } from "./types";

/** Open tasks and subtasks due today or earlier, most important first. */
export function dueToday(tasks: Task[] | undefined, now: Date): Task[] {
  const tomorrow = addDays(startOfDay(now), 1);
  return flatten(tasks)
    .filter((t) => !t.done && t.dueAt && new Date(t.dueAt) < tomorrow)
    .sort(compareTaskPriority);
}

/** What was finished today, for the day's progress. */
export function doneToday(tasks: Task[] | undefined, now: Date): Task[] {
  const today = startOfDay(now);
  return flatten(tasks).filter((t) => t.done && t.completedAt && new Date(t.completedAt) >= today);
}
