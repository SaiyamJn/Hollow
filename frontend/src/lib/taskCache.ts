import { nextFutureDueAt, withinRepeatBounds } from "./repeat";
import type { NewTask, Task, TaskPatch, TaskResult } from "./types";

/** Something done to a task. Plain data, so it can wait in storage until there is a connection. */
export type TaskChange =
  | { do: "create"; id: string; at: string; input: NewTask }
  | { do: "update"; id: string; patch: TaskPatch }
  | { do: "delete"; id: string }
  /** Carries the task, to show it again right away. */
  | { do: "restore"; id: string; task: Task };

const PENDING = "pending:";
/** A next occurrence we expect the server to create. It can't be edited until it has a real id. */
export const isPending = (task: { id: string }) => task.id.startsWith(PENDING);

function nextOccurrence(task: Task): Task | null {
  if (!task.repeatRule || !task.dueAt) return null;
  const due = new Date(task.dueAt);
  const next = nextFutureDueAt(due, task.repeatRule, task.repeatDays, task.repeatInterval, due);
  const counted = task.repeatEnd === "after";
  const left = counted && task.repeatCount != null ? task.repeatCount - 1 : null;
  if (counted && (left ?? 0) < 1) return null;
  if (!withinRepeatBounds(next, { end: task.repeatEnd, until: task.repeatUntil })) return null;
  return {
    ...task,
    id: PENDING + task.id,
    done: false,
    completedAt: null,
    spawnedTaskId: null,
    status: "",
    myDay: null,
    dueAt: next.toISOString(),
    repeatCount: left,
    subtasks: [],
  };
}

/** Show a change right away, including what completing or reopening a repeating task does. */
function applyPatch(tasks: Task[], id: string, patch: TaskPatch): Task[] {
  const current = tasks.find((t) => t.id === id);
  if (!current) {
    return tasks.map((t) =>
      t.subtasks?.some((s) => s.id === id) ? { ...t, subtasks: applyPatch(t.subtasks, id, patch) } : t
    );
  }
  const next: Task = { ...current, ...patch };
  // A section belongs to its class.
  if (patch.group !== undefined && patch.group !== current.group) next.section = patch.section ?? "";
  if (patch.done !== undefined) next.completedAt = patch.done ? new Date().toISOString() : null;

  let others = tasks;
  let spawned: Task | null = null;
  if (patch.done === true && !current.done && !current.spawnedTaskId) {
    spawned = nextOccurrence(next);
    if (spawned) next.spawnedTaskId = spawned.id;
  } else if (patch.done === false && current.done && current.spawnedTaskId) {
    const follow = tasks.find((t) => t.id === current.spawnedTaskId);
    if (!follow?.done) {
      others = tasks.filter((t) => t.id !== current.spawnedTaskId);
      next.spawnedTaskId = null;
    }
  }
  return [...others.map((t) => (t.id === id ? next : t)), ...(spawned ? [spawned] : [])];
}

const blank: Omit<Task, "id" | "createdAt"> = {
  title: "",
  description: "",
  group: "",
  done: false,
  completedAt: null,
  starred: false,
  focus: "none",
  dueAt: null,
  repeatRule: null,
  repeatDays: null,
  repeatInterval: 1,
  repeatEnd: null,
  repeatUntil: null,
  repeatCount: null,
  spawnedTaskId: null,
  parentTaskId: null,
  status: "",
  section: "",
  labels: [],
  myDay: null,
  order: 0,
  subtasks: [],
  deletedAt: null,
};

function insert(tasks: Task[], task: Task): Task[] {
  if (flatten(tasks).some((t) => t.id === task.id)) return tasks;
  if (!task.parentTaskId) return [task, ...tasks];
  return tasks.map((t) => (t.id === task.parentTaskId ? { ...t, subtasks: [...(t.subtasks ?? []), task] } : t));
}

/** Show a change before the server has it. Doing it again changes nothing. */
export function applyChange(tasks: Task[], change: TaskChange): Task[] {
  switch (change.do) {
    case "create": {
      const given = Object.fromEntries(Object.entries(change.input).filter(([, value]) => value !== undefined));
      return insert(tasks, { ...blank, order: Date.parse(change.at) / 1000, ...given, id: change.id, createdAt: change.at });
    }
    case "update":
      return applyPatch(tasks, change.id, change.patch);
    case "delete":
      return removeFrom(tasks, change.id);
    case "restore":
      return insert(tasks, change.task);
  }
}

/** Replace our guess with what the server actually did. */
export function applyResult(tasks: Task[], result: TaskResult, parentId: string | null = null): Task[] {
  const { spawnedTask, rolledBackTaskId, ...task } = result;
  const list = tasks
    .filter((t) => t.id !== PENDING + task.id && t.id !== rolledBackTaskId && t.id !== spawnedTask?.id)
    .map((t) => {
      if (t.id === task.id) return { ...t, ...task };
      return t.subtasks?.length ? { ...t, subtasks: applyResult(t.subtasks, result, t.id) } : t;
    });
  return spawnedTask && spawnedTask.parentTaskId === parentId ? [...list, spawnedTask] : list;
}

const removeFrom = (tasks: Task[], id: string): Task[] =>
  tasks.filter((t) => t.id !== id).map((t) => ({ ...t, subtasks: t.subtasks?.filter((s) => s.id !== id) }));

/** Tasks and their subtasks in one list. */
export const flatten = (tasks: Task[] | undefined): Task[] =>
  (tasks ?? []).flatMap((t) => [t, ...(t.subtasks ?? [])]);
