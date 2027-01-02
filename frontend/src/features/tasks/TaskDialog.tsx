"use client";

import { Star, Sun, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { confirm } from "@/components/ui/ask";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { dayKey } from "@/lib/dates";
import { NO_REPEAT, type Repeat } from "@/lib/repeat";
import { flatten } from "@/lib/taskCache";
import type { NewTask } from "@/lib/types";
import { taskActions, useTaskClasses, useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { Chip, ClassField, ColumnField, DueField, FocusField, LabelField, RepeatField, SectionField } from "./fields";
import { TaskDetails } from "./TaskDetails";

/** A new task, or an existing one where there is no room beside the list. */
export default function TaskDialog() {
  const { taskDialog, set } = useUi();
  const close = () => set({ taskDialog: null });
  const { data: tasks } = useTasks();
  const touched = useRef(false);
  if (!taskDialog) return null;
  if ("task" in taskDialog) {
    const { task } = taskDialog;
    return (
      <Dialog open onOpenChange={(open) => !open && close()} title="Edit task" hideTitle width="md">
        {/* The newest version, so what changes here shows. */}
        <TaskDetails key={task.id} task={flatten(tasks).find((t) => t.id === task.id) ?? task} close={close} />
      </Dialog>
    );
  }
  /** Escape or a click outside shouldn't quietly drop what was typed. */
  async function leave() {
    const question = { title: "Discard this task?", description: "It hasn’t been added yet.", action: "Discard", danger: true };
    if (!touched.current || (await confirm(question))) close();
  }
  return (
    <Dialog open onOpenChange={(open) => !open && void leave()} title="New task" hideTitle width="md">
      <Form initial={taskDialog.draft} close={close} leave={() => void leave()} onTouched={() => (touched.current = true)} />
    </Dialog>
  );
}

interface FormProps {
  initial: Partial<NewTask>;
  close: () => void;
  /** Closes after asking, when something was typed. */
  leave: () => void;
  onTouched: () => void;
}

function Form({ initial, close, leave, onTouched }: FormProps) {
  const [draft, setDraft] = useState<Partial<NewTask>>(initial);
  const [error, setError] = useState("");
  const setup = useTaskClasses();
  const edit = (patch: Partial<NewTask>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
    onTouched();
  };
  // Undefined until chosen, so the default class still applies.
  const group = draft.group ?? setup.defaultClass;
  const due = draft.dueAt ? new Date(draft.dueAt) : null;
  const repeat: Repeat = {
    ...NO_REPEAT,
    ...Object.fromEntries(Object.keys(NO_REPEAT).flatMap((k) => (k in draft ? [[k, draft[k as keyof NewTask]]] : []))),
  };
  const today = dayKey(new Date());
  const isSubtask = !!initial.parentTaskId;

  function save() {
    const title = draft.title?.trim();
    if (!title) return setError("Give the task a name.");
    taskActions.add({ ...draft, title, description: draft.description?.trim() });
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
          autoFocus
          rows={1}
          aria-label="Task"
          data-title
          aria-invalid={!!error || undefined}
          placeholder="What needs doing?"
          maxLength={300}
          value={draft.title ?? ""}
          onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ") })}
          onKeyDown={submitOnEnter}
          className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent pt-1 text-xl leading-snug font-medium tracking-[-0.02em] outline-none"
        />
        <IconButton
          label={draft.starred ? "Remove star" : "Star"}
          active={!!draft.starred}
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
        value={draft.description ?? ""}
        onChange={(e) => edit({ description: e.target.value })}
        onKeyDown={submitOnEnter}
        className="field-sizing-content mt-1.5 max-h-[34dvh] min-h-16 w-full resize-none bg-transparent text-[0.9375rem] leading-relaxed text-ink outline-none"
      />
      <div className="mt-4 flex flex-wrap gap-1.5">
        {!isSubtask && (
          <Chip
            icon={<Sun />}
            set={draft.myDay === today}
            aria-pressed={draft.myDay === today}
            onClick={() => edit({ myDay: draft.myDay ? null : today })}
          >
            My Day
          </Chip>
        )}
        <DueField value={due} onChange={(due) => edit({ dueAt: due?.toISOString(), ...(due ? {} : NO_REPEAT) })} />
        {!isSubtask && <RepeatField value={repeat} due={due} onChange={edit} />}
        <FocusField value={draft.focus ?? "none"} onChange={(focus) => edit({ focus })} />
        {!isSubtask && (
          <>
            <ClassField value={group} setup={setup} onChange={(group) => edit({ group, section: "" })} />
            <SectionField
              group={group}
              value={draft.section ?? ""}
              setup={setup}
              onChange={(section) => edit({ group, section })}
            />
            <LabelField value={draft.labels ?? []} setup={setup} onChange={(labels) => edit({ labels })} />
            <ColumnField value={draft.status ?? ""} setup={setup} onChange={(status) => edit({ status })} />
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[0.8125rem] text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save}>
          Add task
        </Button>
      </div>
    </div>
  );
}
