"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { compareTaskPriority, focusColor } from "@/lib/focus";
import { isPending } from "@/lib/taskCache";
import type { Task } from "@/lib/types";
import { taskActions } from "@/lib/useTasks";

/** With `adding`, the cursor starts in the field for a new one. */
export function Subtasks({ task, adding }: { task: Task; adding?: boolean }) {
  const [title, setTitle] = useState("");
  const subtasks = [...(task.subtasks ?? [])].sort(compareTaskPriority);
  return (
    <ul aria-label={`Subtasks of ${task.title}`} className="mt-2 space-y-0.5">
      {subtasks.map((sub) => (
        <li key={sub.id} className="group/sub flex min-h-8 items-center gap-3">
          <Check
            size={17}
            checked={sub.done}
            color={focusColor(sub.focus)}
            label={sub.title}
            onChange={() => taskActions.toggle(sub)}
          />
          <span
            className={sub.done ? "min-w-0 flex-1 truncate text-sm text-ink-3 line-through" : "min-w-0 flex-1 truncate text-sm"}
          >
            {sub.title}
          </span>
          <IconButton
            label={`Delete ${sub.title}`}
            size="sm"
            onClick={() => taskActions.remove(sub)}
            className="opacity-0 group-hover/sub:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          >
            <X />
          </IconButton>
        </li>
      ))}
      {!isPending(task) && (
        <li className="flex min-h-8 items-center gap-3">
          <Plus size={17} className="text-ink-3" />
          <input
            autoFocus={adding}
            aria-label="New subtask"
            placeholder="Add a subtask"
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing || !title.trim()) return;
              e.preventDefault();
              taskActions.add({ title: title.trim(), parentTaskId: task.id });
              setTitle("");
            }}
            className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </li>
      )}
    </ul>
  );
}
