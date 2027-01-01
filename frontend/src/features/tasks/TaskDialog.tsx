"use client";

import { Plus, Star, Trash2, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { confirm } from "@/components/ui/ask";
import { Button, IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { Dialog } from "@/components/ui/Dialog";
import { compareTaskPriority, focusColor } from "@/lib/focus";
import { clampInterval, NO_REPEAT, type Repeat } from "@/lib/repeat";
import { flatten, isPending } from "@/lib/taskCache";
import type { NewTask, Task, TaskFocus } from "@/lib/types";
import { taskActions, useTaskClasses, useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { ClassField, DueField, FocusField, RepeatField } from "./fields";

interface Draft {
  title: string;
  description: string;
  /** Undefined until chosen, so the default class still applies. */
  group?: string;
  focus: TaskFocus;
  starred: boolean;
  due: Date | null;
  repeat: Repeat;
}

const toDraft = (t: Partial<Task> | Partial<NewTask>): Draft => ({
  title: t.title ?? "",
  description: t.description ?? "",
  group: t.group,
  focus: t.focus ?? "none",
  starred: t.starred ?? false,
  due: t.dueAt ? new Date(t.dueAt) : null,
  repeat: {
    repeatRule: t.repeatRule ?? null,
    repeatDays: t.repeatDays ?? null,
    repeatInterval: clampInterval(t.repeatInterval),
    repeatEnd: t.repeatEnd ?? null,
    repeatUntil: t.repeatUntil ?? null,
    repeatCount: t.repeatCount ?? null,
  },
});

/** Create or edit a task, from anywhere in the app. */
export default function TaskDialog() {
  const { taskDialog, set } = useUi();
  const close = () => set({ taskDialog: null });
  const { data: tasks } = useTasks();
  const touched = useRef(false);
  if (!taskDialog) return null;
  const given = "task" in taskDialog ? taskDialog.task : null;
  // The newest version, so subtasks added here show up.
  const task = given && (flatten(tasks).find((t) => t.id === given.id) ?? given);
  /** Escape or a click outside shouldn't quietly drop what was typed. */
  async function leave() {
    const question = {
      title: task ? "Discard your changes?" : "Discard this task?",
      description: task ? "What you changed hasn’t been saved yet." : "It hasn’t been added yet.",
      action: "Discard",
      danger: true,
    };
    if (!touched.current || (await confirm(question))) close();
  }
  return (
    <Dialog open onOpenChange={(open) => !open && void leave()} title={task ? "Edit task" : "New task"} hideTitle width="md">
      <Form
        key={given?.id ?? "new"}
        task={task}
        initial={"draft" in taskDialog ? taskDialog.draft : {}}
        close={close}
        leave={() => void leave()}
        onTouched={() => (touched.current = true)}
      />
    </Dialog>
  );
}

interface FormProps {
  task: Task | null;
  initial: Partial<NewTask>;
  close: () => void;
  /** Closes after asking, when something was changed. */
  leave: () => void;
  onTouched: () => void;
}

function Form({ task, initial, close, leave, onTouched }: FormProps) {
  const [draft, setDraft] = useState(() => toDraft(task ?? initial));
  const [error, setError] = useState("");
  const { classes, defaultClass } = useTaskClasses();
  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
    onTouched();
  };
  const group = draft.group ?? (task ? "" : defaultClass);
  const isSubtask = !!(task?.parentTaskId ?? initial.parentTaskId);

  function save() {
    if (!draft.title.trim()) return setError("Give the task a name.");
    const fields = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      group: isSubtask ? undefined : draft.group,
      focus: draft.focus,
      starred: draft.starred,
      ...(draft.due ? draft.repeat : NO_REPEAT),
    };
    if (task) taskActions.update(task.id, { ...fields, dueAt: draft.due?.toISOString() ?? null });
    else taskActions.add({ ...fields, dueAt: draft.due?.toISOString(), parentTaskId: initial.parentTaskId });
    close();
  }

  const submitOnEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    if (e.shiftKey || (e.currentTarget.id === "task-notes" && !e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    save();
  };

  return (
    <div className="-mx-1 px-1">
      <div className="flex items-start gap-2">
        <textarea
          autoFocus={!task}
          rows={1}
          aria-label="Task"
          data-title
          aria-invalid={!!error || undefined}
          placeholder="What needs doing?"
          maxLength={300}
          value={draft.title}
          onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ") })}
          onKeyDown={submitOnEnter}
          className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent pt-1 text-xl leading-snug font-medium tracking-[-0.02em] outline-none"
        />
        <IconButton
          label={draft.starred ? "Remove star" : "Star"}
          active={draft.starred}
          onClick={() => edit({ starred: !draft.starred })}
          className={draft.starred ? "text-accent-ink!" : undefined}
        >
          <Star fill={draft.starred ? "currentColor" : "none"} />
        </IconButton>
        <IconButton label="Close" onClick={leave} className="-mr-2">
          <X />
        </IconButton>
      </div>
      <textarea
        id="task-notes"
        rows={2}
        aria-label="Notes"
        placeholder="Notes"
        maxLength={10_000}
        value={draft.description}
        onChange={(e) => edit({ description: e.target.value })}
        onKeyDown={submitOnEnter}
        className="field-sizing-content mt-1.5 max-h-[34dvh] min-h-16 w-full resize-none bg-transparent text-[0.9375rem] leading-relaxed text-ink outline-none"
      />

      {task && !isSubtask && <Subtasks task={task} />}

      <div className="mt-4 flex flex-wrap gap-1.5">
        <DueField value={draft.due} onChange={(due) => edit({ due, ...(due ? {} : { repeat: NO_REPEAT }) })} />
        {!isSubtask && <RepeatField value={draft.repeat} due={draft.due} onChange={(repeat) => edit({ repeat })} />}
        <FocusField value={draft.focus} onChange={(focus) => edit({ focus })} />
        {!isSubtask && <ClassField value={group} classes={classes} onChange={(group) => edit({ group })} />}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-[0.8125rem] text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex items-center gap-2">
        {task && (
          <Button
            variant="ghost"
            icon={<Trash2 size={15} />}
            onClick={() => {
              taskActions.remove(task);
              close();
            }}
            className="-ml-2"
          >
            Delete
          </Button>
        )}
        <Button variant="ghost" onClick={close} className="ml-auto">
          Cancel
        </Button>
        <Button variant="primary" onClick={save}>
          {task ? "Save" : "Add task"}
        </Button>
      </div>
    </div>
  );
}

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
