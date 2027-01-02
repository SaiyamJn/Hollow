import { useMemo } from "react";
import { hydrate, useQuery, type Mutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUi } from "@/stores/ui";
import { ApiError, createTask, deleteTask, errorText, fetchTaskClasses, fetchTasks, restoreTask, updateTask } from "./api";
import { keys, queryClient } from "./query";
import { storedEntries } from "./stored";
import { applyChange, applyResult, flatten, isPending, type TaskChange } from "./taskCache";
import type { NewTask, Task, TaskClasses, TaskPatch, TaskResult, TaskSetup } from "./types";
import { uuid } from "./uuid";

export const useTasks = () => useQuery({ queryKey: keys.tasks, queryFn: loadTasks });

const NO_SETUP: TaskSetup = { columns: [{ id: "todo", name: "To do" }], labels: [], lists: {} };

function joined(data: TaskClasses | undefined, tasks: Task[] | undefined) {
  const used = flatten(tasks).map((t) => t.group.trim()).filter(Boolean);
  return {
    ...NO_SETUP,
    ...data,
    classes: [...new Set([...(data?.classes ?? []), ...used])],
    defaultClass: data?.defaultClass ?? "",
  };
}

/** Classes in the chosen order, then any that only exist on a task. Columns, labels and sections as they were set up. */
export function useTaskClasses() {
  const { data: tasks } = useTasks();
  const { data } = useQuery({ queryKey: keys.classes, queryFn: fetchTaskClasses });
  return useMemo(() => joined(data, tasks), [data, tasks]);
}

/** The same outside a component, once it is there. Null when it can't be loaded soon. */
export async function loadedTaskClasses() {
  const loading = queryClient.ensureQueryData({ queryKey: keys.classes, queryFn: fetchTaskClasses }).catch(() => null);
  const data = await Promise.race([loading, new Promise<null>((done) => setTimeout(() => done(null), 5000))]);
  return data && joined(data, queryClient.getQueryData<Task[]>(keys.tasks));
}

// Every change to tasks is shown at once and sent in order. Without a connection
// it waits, in localStorage too, so it survives closing Hollow.

export const TASKS = ["task-change"];
const SCOPE = { id: "tasks" };

const waiting = () => queryClient.getMutationCache().findAll({ mutationKey: TASKS, status: "pending" });
/** What the server hasn't confirmed yet, oldest first. */
export const unsentTaskChanges = () => waiting().map((m) => m.state.variables as TaskChange);

/** The server's list, with what it doesn't know yet on top. */
async function loadTasks() {
  const before = unsentTaskChanges();
  const tasks = await fetchTasks();
  // Changes made or finished in the meantime may or may not be in the answer. Applying one twice does nothing.
  return [...new Set([...before, ...unsentTaskChanges()])].reduce(applyChange, tasks);
}

const patchTasks = (change: (tasks: Task[]) => Task[]) =>
  queryClient.setQueryData<Task[]>(keys.tasks, (tasks) => tasks && change(tasks));

async function send(change: TaskChange): Promise<TaskResult | void> {
  if (change.do === "create") return createTask({ ...change.input, id: change.id });
  if (change.do === "update") return updateTask(change.id, change.patch);
  try {
    await (change.do === "delete" ? deleteTask(change.id) : restoreTask(change.id));
  } catch (err) {
    // Already done, by an earlier try whose answer got lost or from another device.
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
}

queryClient.setMutationDefaults<TaskResult | void, Error, TaskChange>(TASKS, {
  scope: SCOPE,
  mutationFn: send,
  retry: (count, err) =>
    err instanceof ApiError &&
    // A session that ended is no reason to drop the change. It goes out after the next sign-in.
    (err.offline || err.status === 429 || err.status === 401 || (err.status >= 500 && count < 3)),
  retryDelay: (count) => Math.min(1000 * 2 ** count, 15_000),
  onMutate: (change) => void patchTasks((tasks) => applyChange(tasks, change)),
  onSuccess: (result, sent) => {
    if (!result) return;
    const later = unsentTaskChanges().filter((change) => change !== sent);
    patchTasks((tasks) => later.reduce(applyChange, applyResult(tasks, result)));
  },
  onError: (err, change) => {
    if (change.do !== "create") return void toast.error(errorText(err, "That change wasn't saved."));
    toast.error("The task wasn’t added", {
      description: errorText(err),
      action: { label: "Edit it", onClick: () => useUi.getState().set({ taskDialog: { draft: change.input } }) },
    });
  },
  onSettled: () => {
    // The last one of a row refetches for all of them.
    if (waiting().length > 1) return;
    void queryClient.invalidateQueries({ queryKey: keys.tasks });
    void queryClient.invalidateQueries({ queryKey: keys.classes });
  },
});

const change = (change: TaskChange) =>
  queryClient
    .getMutationCache()
    .build(queryClient, { mutationKey: TASKS })
    .execute(change)
    .then(
      () => true,
      () => false
    );

interface Stored {
  change: TaskChange;
  at: number;
}
const stored = storedEntries<Stored>("hollow-task-change:");
const storedId = (m: Mutation) => [m.state.submittedAt, m.mutationId].map((n) => String(n).padStart(15, "0")).join("-");
let resumed = false;

/** Send what an earlier visit couldn't. Called once someone is signed in. */
export function resumeTaskChanges() {
  if (resumed) return;
  resumed = true;
  const mutations = stored.load().map(([, { change, at }]) => ({
    mutationKey: TASKS,
    scope: SCOPE,
    state: {
      variables: change,
      submittedAt: at,
      status: "pending" as const,
      isPaused: true,
      context: undefined,
      data: undefined,
      error: null,
      failureCount: 0,
      failureReason: null,
    },
  }));
  hydrate(queryClient, { mutations, queries: [] });
  patchTasks((tasks) => unsentTaskChanges().reduce(applyChange, tasks));
  queryClient.getMutationCache().subscribe(() => {
    try {
      stored.save(
        Object.fromEntries(waiting().map((m) => [storedId(m), { change: m.state.variables as TaskChange, at: m.state.submittedAt }]))
      );
    } catch {
      // Storage is full. The change is still in memory and gets sent from there.
    }
  });
  void queryClient.resumePausedMutations();
}

const doneToast = (task: Task) =>
  toast(task.repeatRule ? "Done. The next one is scheduled." : "Done.", {
    id: `done-${task.id}`,
    description: task.title,
    action: { label: "Undo", onClick: () => taskActions.update(task.id, { done: false }) },
  });

export const taskActions = {
  /** Without a `group`, it goes to the default class. */
  add: (input: NewTask) => {
    const classes = queryClient.getQueryData<TaskClasses>(keys.classes);
    const group = input.group ?? (input.parentTaskId ? undefined : classes?.defaultClass);
    void change({ do: "create", id: uuid(), at: new Date().toISOString(), input: { ...input, group } });
  },
  update: (id: string, patch: TaskPatch) => void change({ do: "update", id, patch }),
  /** Somewhere else on the board or in a list. That can finish it too. */
  move: (task: Task, patch: TaskPatch) => {
    if (isPending(task)) return;
    taskActions.update(task.id, patch);
    if (patch.done && !task.done) doneToast(task);
  },
  /** Complete or reopen, with a way back. */
  toggle: (task: Task) => {
    if (isPending(task)) return;
    taskActions.update(task.id, { done: !task.done });
    if (!task.done) doneToast(task);
  },
  remove: (task: Task) => {
    if (isPending(task)) return;
    void change({ do: "delete", id: task.id });
    toast(task.parentTaskId ? "Subtask deleted" : "Moved to the recycle bin", {
      description: task.title,
      action: { label: "Undo", onClick: () => void change({ do: "restore", id: task.id, task }) },
    });
  },
};
