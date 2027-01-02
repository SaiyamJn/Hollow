"use client";

import { AlarmClock, X } from "lucide-react";
import { useEffect } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { dueLabel } from "@/lib/dates";
import { focusColor } from "@/lib/focus";
import { checkReminders, useReminders } from "@/lib/reminders";
import { flatten } from "@/lib/taskCache";
import { taskActions, useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";

/** Cards for tasks that are due now. They wait at the edge and never cover what you're doing. */
export function Reminders() {
  const { data: tasks } = useTasks();
  const { enabled, active, dismiss, snooze } = useReminders();
  const set = useUi((s) => s.set);

  useEffect(() => {
    if (!tasks || !enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(look, checkReminders(tasks));
    };
    look();
    // Timers sleep with the laptop.
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [tasks, enabled, active.length]);

  const all = flatten(tasks);
  return (
    <div
      role="region"
      aria-label="Reminders"
      aria-live="polite"
      className="pointer-events-none fixed top-[calc(var(--inset-top)+12px)] right-3 left-3 z-40 flex flex-col gap-2 sm:left-auto sm:w-[340px] lg:top-auto lg:right-6 lg:bottom-6 print:hidden"
    >
      {active.slice(0, 3).map((reminder) => {
        const task = all.find((t) => t.id === reminder.taskId);
        if (!task) return null;
        return (
          <article key={task.id} className="pointer-events-auto animate-rise rounded-card bg-raised p-3.5 shadow-raise">
            <div className="flex items-start gap-3">
              <Check
                className="mt-0.5"
                checked={task.done}
                color={focusColor(task.focus)}
                label={`Complete ${task.title}`}
                onChange={() => {
                  taskActions.toggle(task);
                  dismiss(task.id);
                }}
              />
              <button type="button" onClick={() => set({ taskDialog: { task } })} className="min-w-0 flex-1 text-left">
                <span className="line-clamp-2 text-sm font-medium">{task.title}</span>
                <span className="text-[0.8125rem] text-ink-2">Due {dueLabel(new Date(reminder.dueAt))}</span>
              </button>
              <IconButton label="Dismiss" size="sm" className="-mt-1 -mr-1" onClick={() => dismiss(task.id)}>
                <X />
              </IconButton>
            </div>
            <Button
              size="sm"
              variant="ghost"
              icon={<AlarmClock size={15} />}
              onClick={() => snooze(task.id)}
              className="mt-2 -ml-1"
            >
              Remind me in an hour
            </Button>
          </article>
        );
      })}
    </div>
  );
}
