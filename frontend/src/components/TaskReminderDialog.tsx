import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { updateTask } from "../lib/api";
import {
  dismissTaskNotification,
  snoozeTaskReminder,
  subscribeReminderClear,
  subscribeReminderPrompt,
  type ReminderPrompt,
} from "../lib/notify";
import type { Task } from "../lib/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";

export function TaskReminderDialog() {
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<ReminderPrompt[]>([]);
  const [busy, setBusy] = useState(false);

  const enqueue = useCallback((next: ReminderPrompt) => {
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

  const clearId = useCallback((taskId: string) => {
    setQueue((cur) => cur.filter((p) => p.taskId !== taskId));
  }, []);

  useEffect(() => subscribeReminderPrompt(enqueue), [enqueue]);
  useEffect(() => subscribeReminderClear(clearId), [clearId]);

  const prompt = queue[0] ?? null;

  async function onComplete() {
    if (!prompt) return;
    const taskId = prompt.taskId;
    setBusy(true);
    try {
      queryClient.setQueryData<Task[]>(["tasks"], (old) =>
        (old ?? []).map((t) => (t.id === taskId ? { ...t, done: true } : t))
      );
      await updateTask(taskId, { done: true });
      dismissTaskNotification(taskId);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    } catch {
      dismissTaskNotification(taskId);
    } finally {
      clearId(taskId);
      setBusy(false);
    }
  }

  function onSnooze() {
    if (!prompt) return;
    const target = prompt;
    try {
      snoozeTaskReminder(target.taskId, target.title, target.kind);
    } finally {
      clearId(target.taskId);
    }
  }

  if (!prompt) return null;

  const heading =
    prompt.kind === "overdue" ? "Task overdue" : prompt.kind === "due" ? "Task due" : "Reminder";

  return (
    <Dialog open onOpenChange={(open) => !open && clearId(prompt.taskId)}>
      <DialogContent title={heading}>
        <p className="text-sm text-primary text-center font-medium">{prompt.title}</p>
        <p className="text-xs text-secondary text-center mt-2">
          Complete it now, or I’ll nudge you again in an hour.
        </p>
        <div className="flex gap-2 mt-5">
          <Button className="flex-1" onClick={onSnooze} disabled={busy}>
            Remind later
          </Button>
          <Button className="flex-1" variant="accent" onClick={() => void onComplete()} disabled={busy}>
            {busy ? "…" : "Complete"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
