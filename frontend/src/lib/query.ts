import { onlineManager, QueryClient, type QueryKey } from "@tanstack/react-query";
import { ApiError } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      // Without a connection, say so instead of loading forever. Coming back online asks again.
      networkMode: "always",
      refetchOnReconnect: true,
      // A refusal won't change by asking again. A hiccup might.
      retry: (count, err) =>
        count < 2 && onlineManager.isOnline() && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
  },
});

export const keys = {
  notebooks: ["notebooks"] as const,
  recent: ["recent-pages"] as const,
  page: (id: string, password?: string) => ["page", id, password ?? null] as const,
  backlinks: (id: string) => ["backlinks", id] as const,
  outlinks: (id: string) => ["outlinks", id] as const,
  graph: (notebookId: string) => ["graph", notebookId] as const,
  notes: ["quicknotes", "library"] as const,
  tasks: ["tasks"] as const,
  classes: ["task-classes"] as const,
  trash: ["trash"] as const,
  sessions: ["auth-sessions"] as const,
  health: ["health"] as const,
  adminStats: ["admin-stats"] as const,
};

/** Change a cached list. A request that started before the change would undo it, so it is dropped. */
export function patchList<T>(queryKey: QueryKey, change: (list: T[]) => T[]) {
  if (!queryClient.getQueryData(queryKey)) return;
  void queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData<T[]>(queryKey, (list) => list && change(list));
}
