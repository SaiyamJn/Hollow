import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useAuth } from "../contexts/auth";
import { fetchTasks } from "../lib/api";
import { getSocket } from "../lib/socket";
import type { Task } from "../lib/types";
import {
  completeTask,
  dismissTaskNotifications,
  emitReminderPrompt,
  ensureNotificationPermissions,
  handleNotificationResponse,
  promptFromNotification,
  snoozeTaskReminder,
  subscribeReminderClear,
  subscribeReminderPrompt,
  subscribeTaskChange,
  syncTaskReminders,
  type ReminderPrompt,
} from "../lib/notifications";
import { TaskReminderModal } from "./TaskReminderModal";

export function ReminderHost() {
  const { status } = useAuth();
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<ReminderPrompt[]>([]);
  const [busy, setBusy] = useState(false);

  const { data: tasks } = useQuery({
    queryKey: ["tasks"],
    queryFn: fetchTasks,
    enabled: status === "signedIn",
    staleTime: 30_000,
  });

  const tasksRef = useRef<Task[] | undefined>(tasks);
  tasksRef.current = tasks;

  const enqueuePrompt = useCallback((next: ReminderPrompt) => {
    setQueue((cur) => {
      const idx = cur.findIndex((p) => p.taskId === next.taskId);
      if (idx >= 0) {
        const copy = cur.slice();
        copy[idx] = next;
        return copy;
      }
      return [...cur, next];
    });
  }, []);

  const clearPromptId = useCallback((taskId: string) => {
    setQueue((cur) => cur.filter((p) => p.taskId !== taskId));
  }, []);

  // Real-time task synchronization across Web and Mobile
  useEffect(() => {
    if (status !== "signedIn") return;
    const socket = getSocket();
    const onTasksChanged = () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
    };
    const onTaskDone = ({ taskId, done }: { taskId: string; done: boolean }) => {
      if (done) {
        void dismissTaskNotifications(taskId);
        clearPromptId(taskId);
      }
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    };

    socket.on("tasks:changed", onTasksChanged);
    socket.on("tasks:done", onTaskDone);

    return () => {
      socket.off("tasks:changed", onTasksChanged);
      socket.off("tasks:done", onTaskDone);
    };
  }, [status, queryClient, clearPromptId]);

  useEffect(() => {
    if (status !== "signedIn") return;
    void ensureNotificationPermissions().then((enabled) => {
      if (enabled && tasksRef.current) void syncTaskReminders(tasksRef.current);
    });
  }, [status]);

  useEffect(() => {
    if (status === "signedIn" && tasks) {
      void syncTaskReminders(tasks);
    }
  }, [status, tasks]);

  // Periodic sweep while foregrounded so tasks becoming due without a refetch still trigger.
  useEffect(() => {
    if (status !== "signedIn") return;
    const id = setInterval(() => {
      if (AppState.currentState === "active" && tasksRef.current) {
        void syncTaskReminders(tasksRef.current);
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => subscribeReminderPrompt(enqueuePrompt), [enqueuePrompt]);
  useEffect(() => subscribeReminderClear(clearPromptId), [clearPromptId]);

  useEffect(() => {
    return subscribeTaskChange(() => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    });
  }, [queryClient]);

  useEffect(() => {
    if (status !== "signedIn") return;

    const received = Notifications.addNotificationReceivedListener((notification) => {
      if (AppState.currentState !== "active") return;
      const next = promptFromNotification(
        notification.request.content,
        notification.request.identifier
      );
      if (next) emitReminderPrompt(next);
    });

    const responded = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(response, () => {
        void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      });
    });

    const flushLast = () => {
      void Notifications.getLastNotificationResponseAsync().then((response) => {
        if (!response) return;
        void handleNotificationResponse(response, () => {
          void queryClient.invalidateQueries({ queryKey: ["tasks"] });
        });
      });
    };
    flushLast();

    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        flushLast();
        void queryClient.invalidateQueries({ queryKey: ["tasks"] });
        if (tasksRef.current) void syncTaskReminders(tasksRef.current);
      }
    });

    return () => {
      received.remove();
      responded.remove();
      appState.remove();
    };
  }, [status, queryClient]);

  const prompt = queue[0] ?? null;

  async function onComplete() {
    if (!prompt) return;
    const taskId = prompt.taskId;
    setBusy(true);
    try {
      queryClient.setQueryData<Task[]>(["tasks"], (old) =>
        (old ?? []).map((t) => (t.id === taskId ? { ...t, done: true } : t))
      );
      await completeTask(taskId);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch {
      await dismissTaskNotifications(taskId);
    } finally {
      clearPromptId(taskId);
      setBusy(false);
    }
  }

  async function onSnooze() {
    if (!prompt) return;
    const target = prompt;
    setBusy(true);
    try {
      await snoozeTaskReminder(target.taskId, target.title, target.kind);
    } finally {
      clearPromptId(target.taskId);
      setBusy(false);
    }
  }

  return (
    <TaskReminderModal
      prompt={prompt}
      busy={busy}
      onComplete={() => void onComplete()}
      onSnooze={() => void onSnooze()}
      onDismiss={() => prompt && clearPromptId(prompt.taskId)}
    />
  );
}
