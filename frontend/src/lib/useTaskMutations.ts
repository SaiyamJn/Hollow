import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteTask, updateTask } from "./api";
import { dismissTaskNotification } from "./notify";
import { optimisticTaskUpdate, reconcileTaskMutation } from "./taskCache";
import type { Task } from "./types";

export type TaskPatch = Parameters<typeof updateTask>[1];

/** Optimistic task update and delete, shared by every task surface. */
export function useTaskMutations() {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
  };
  /** Applies `change` to the cached list and returns the previous list for rollback. */
  async function apply(change: (tasks: Task[] | undefined) => Task[] | undefined) {
    await queryClient.cancelQueries({ queryKey: ["tasks"] });
    const prev = queryClient.getQueryData<Task[]>(["tasks"]);
    queryClient.setQueryData<Task[]>(["tasks"], change);
    return { prev };
  }
  const rollback = (_error: unknown, _vars: unknown, context?: { prev?: Task[] }) => {
    if (context?.prev) queryClient.setQueryData(["tasks"], context.prev);
  };

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TaskPatch }) => updateTask(id, patch),
    onMutate: ({ id, patch }): Promise<{ prev?: Task[] }> | { prev?: Task[] } => {
      if (id.startsWith("__pending__")) return {};
      if (patch.done) dismissTaskNotification(id);
      return apply((old) => optimisticTaskUpdate(old, id, patch));
    },
    onSuccess: (data) => {
      queryClient.setQueryData<Task[]>(["tasks"], (old) => reconcileTaskMutation(old, data));
    },
    onError: rollback,
    onSettled: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => {
      dismissTaskNotification(id);
      return deleteTask(id);
    },
    onMutate: (id) =>
      apply((old) =>
        (old ?? [])
          .filter((t) => t.id !== id)
          .map((t) => ({ ...t, subtasks: t.subtasks?.filter((s) => s.id !== id) }))
      ),
    onError: rollback,
    onSettled: invalidate,
  });

  return { update, remove, invalidate };
}
