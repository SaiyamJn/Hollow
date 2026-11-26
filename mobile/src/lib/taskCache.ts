import type { Task } from "./types";
import type { TaskMutationResult } from "./api";
import { nextFutureDueAt, withinRepeatBounds } from "./taskRepeat";

function pendingSpawnId(taskId: string) {
  return `__pending__${taskId}`;
}

function patchFields(t: Task, patch: Partial<Task>): Task {
  return {
    ...t,
    ...patch,
    ...(patch.done !== undefined
      ? { completedAt: patch.done ? new Date().toISOString() : null }
      : {}),
  };
}

/**
 * Optimistically apply a task update (including repeating-task completion & rollback)
 * so Calendar and Tasks lists don't drop future occurrences or show duplicates.
 */
export function optimisticTaskUpdate(
  old: Task[] | undefined,
  id: string,
  patch: Partial<Task>
): Task[] {
  if (!old) return [];

  let nextSpawnForTop: Task | null = null;
  let removeId: string | null = null;

  const updated = old.map((t) => {
    if (t.id === id) {
      let nextTask = patchFields(t, patch);
      if (patch.done === true && !t.done && nextTask.repeatRule && nextTask.dueAt && !t.spawnedTaskId) {
        const due = new Date(nextTask.dueAt);
        const nextDue = nextFutureDueAt(
          due,
          nextTask.repeatRule,
          nextTask.repeatDays ?? null,
          nextTask.repeatInterval ?? 1,
          due
        );
        const remaining =
          nextTask.repeatEnd === "after" && nextTask.repeatCount != null
            ? nextTask.repeatCount - 1
            : nextTask.repeatCount ?? null;
        const ok = withinRepeatBounds(nextDue, {
          end: nextTask.repeatEnd ?? null,
          until: nextTask.repeatUntil ?? null,
          count: nextTask.repeatEnd === "after" ? (nextTask.repeatCount ?? 0) : null,
          occurrenceIndex: 1,
        });
        const afterOk = nextTask.repeatEnd !== "after" || (remaining != null && remaining >= 1);
        if (ok && afterOk) {
          const tempId = pendingSpawnId(t.id);
          nextTask = { ...nextTask, spawnedTaskId: tempId };
          nextSpawnForTop = {
            ...nextTask,
            id: tempId,
            done: false,
            completedAt: null,
            spawnedTaskId: null,
            dueAt: nextDue.toISOString(),
            repeatCount: nextTask.repeatEnd === "after" ? remaining : null,
            subtasks: [],
          };
        }
      } else if (patch.done === false && t.done && t.spawnedTaskId) {
        const linked = old.find((x) => x.id === t.spawnedTaskId);
        if (!linked || !linked.done) {
          removeId = t.spawnedTaskId;
          nextTask = { ...nextTask, spawnedTaskId: null };
        }
      }
      return nextTask;
    }

    if (t.subtasks?.some((s) => s.id === id)) {
      let nextSubtasks = t.subtasks.map((s) => (s.id === id ? patchFields(s, patch) : s));
      const target = t.subtasks.find((s) => s.id === id)!;
      const merged = patchFields(target, patch);
      if (patch.done === true && !target.done && merged.repeatRule && merged.dueAt && !target.spawnedTaskId) {
        const due = new Date(merged.dueAt);
        const nextDue = nextFutureDueAt(
          due,
          merged.repeatRule,
          merged.repeatDays ?? null,
          merged.repeatInterval ?? 1,
          due
        );
        const remaining =
          merged.repeatEnd === "after" && merged.repeatCount != null
            ? merged.repeatCount - 1
            : merged.repeatCount ?? null;
        const ok = withinRepeatBounds(nextDue, {
          end: merged.repeatEnd ?? null,
          until: merged.repeatUntil ?? null,
          count: merged.repeatEnd === "after" ? (merged.repeatCount ?? 0) : null,
          occurrenceIndex: 1,
        });
        const afterOk = merged.repeatEnd !== "after" || (remaining != null && remaining >= 1);
        if (ok && afterOk) {
          const tempId = pendingSpawnId(target.id);
          nextSubtasks = nextSubtasks
            .map((s) => (s.id === id ? { ...s, spawnedTaskId: tempId } : s))
            .concat({
              ...merged,
              id: tempId,
              done: false,
              completedAt: null,
              spawnedTaskId: null,
              dueAt: nextDue.toISOString(),
              repeatCount: merged.repeatEnd === "after" ? remaining : null,
              subtasks: [],
            });
        }
      } else if (patch.done === false && target.done && target.spawnedTaskId) {
        const linkedSub = t.subtasks.find((s) => s.id === target.spawnedTaskId);
        if (!linkedSub || !linkedSub.done) {
          nextSubtasks = nextSubtasks
            .filter((s) => s.id !== target.spawnedTaskId)
            .map((s) => (s.id === id ? { ...s, spawnedTaskId: null } : s));
        }
      }
      return { ...t, subtasks: nextSubtasks };
    }

    return t;
  });

  let final = removeId ? updated.filter((t) => t.id !== removeId) : updated;
  if (nextSpawnForTop) {
    final = [...final.filter((t) => t.id !== nextSpawnForTop!.id), nextSpawnForTop];
  }
  return final;
}

/** Reconcile server mutation response (`spawnedTask`, `rolledBackTaskId`) cleanly into cache. */
export function reconcileTaskMutation(old: Task[] | undefined, result: TaskMutationResult): Task[] {
  const { spawnedTask, rolledBackTaskId, ...cleanTask } = result;
  const tempId = pendingSpawnId(cleanTask.id);
  const removeIds = new Set<string>([tempId]);
  if (rolledBackTaskId) removeIds.add(rolledBackTaskId);

  let next = (old ?? [])
    .filter((t) => !removeIds.has(t.id))
    .map((t) => {
      let row = t.id === cleanTask.id ? { ...t, ...cleanTask } : t;
      if (row.subtasks) {
        let subs = row.subtasks
          .filter((s) => !removeIds.has(s.id))
          .map((s) => (s.id === cleanTask.id ? { ...s, ...cleanTask } : s));
        if (spawnedTask && spawnedTask.parentTaskId === row.id) {
          subs = [...subs.filter((s) => s.id !== spawnedTask.id), spawnedTask];
        }
        row = { ...row, subtasks: subs };
      }
      return row;
    });

  if (spawnedTask && !spawnedTask.parentTaskId) {
    next = [...next.filter((t) => t.id !== spawnedTask.id), spawnedTask];
  }
  return next;
}
