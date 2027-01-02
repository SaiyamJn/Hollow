"use client";

import { Star, Sun, Trash2, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { ago, dayKey, fmt } from "@/lib/dates";
import { focusColor } from "@/lib/focus";
import { onFlush } from "@/lib/flush";
import { NO_REPEAT } from "@/lib/repeat";
import { isPending } from "@/lib/taskCache";
import type { Task, TaskPatch } from "@/lib/types";
import { taskActions, useTaskClasses } from "@/lib/useTasks";
import { Chip, ClassField, ColumnField, DueField, FocusField, LabelField, RepeatField, SectionField } from "./fields";
import { Subtasks } from "./Subtasks";

type Text = Pick<Task, "title" | "description">;
const PAUSE = 700;

/** Everything about one task. Changes are kept right away, so there is nothing to save. */
export function TaskDetails({ task, close }: { task: Task; close: () => void }) {
  const setup = useTaskClasses();
  const [text, setText] = useState<Partial<Text>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const deleted = useRef(false);
  const sent = useRef("");
  const edit = (patch: TaskPatch) => taskActions.update(task.id, patch);

  /** Send what was typed. A task always keeps a name. */
  const send = () => {
    clearTimeout(timer.current);
    if (deleted.current) return;
    const title = text.title?.trim();
    const patch = {
      ...(title && title !== task.title ? { title } : {}),
      ...(text.description !== undefined && text.description.trim() !== task.description
        ? { description: text.description.trim() }
        : {}),
    };
    // Leaving a field and closing can come in one go, before the task shows the first.
    const same = JSON.stringify(patch);
    if (same === "{}" || same === sent.current) return;
    sent.current = same;
    edit(patch);
  };
  const commit = useEffectEvent(send);
  /** From here on the fields follow the task again. */
  const settle = () => {
    send();
    setText({});
  };
  const pause = useEffectEvent(send);
  const type = (patch: Partial<Text>) => {
    sent.current = "";
    setText((t) => ({ ...t, ...patch }));
    clearTimeout(timer.current);
    timer.current = setTimeout(pause, PAUSE);
  };
  useEffect(() => {
    const off = onFlush(async () => commit());
    return () => {
      off?.();
      commit();
    };
  }, []);

  const today = dayKey(new Date());
  const due = task.dueAt ? new Date(task.dueAt) : null;
  const isSubtask = !!task.parentTaskId;
  return (
    <div className="-mx-1 flex min-h-full flex-col px-1">
      <div className="flex items-start gap-3">
        <Check
          className="mt-1.5"
          size={22}
          checked={task.done}
          color={focusColor(task.focus)}
          label={`Complete ${task.title}`}
          onChange={() => taskActions.toggle(task)}
        />
        <textarea
          rows={1}
          aria-label="Task"
          data-title
          maxLength={300}
          value={text.title ?? task.title}
          onChange={(e) => type({ title: e.target.value.replace(/\n/g, " ") })}
          onBlur={settle}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.blur();
          }}
          className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent pt-0.5 text-xl leading-snug font-medium tracking-[-0.02em] outline-none"
        />
        <IconButton
          label={task.starred ? "Remove star" : "Star"}
          active={task.starred}
          onClick={() => edit({ starred: !task.starred })}
          className={task.starred ? "text-accent-ink!" : undefined}
        >
          <Star fill={task.starred ? "currentColor" : "none"} />
        </IconButton>
        <IconButton label="Close" onClick={close} className="-mr-2 -ml-2">
          <X />
        </IconButton>
      </div>

      {!isSubtask && (
        <div className="mt-2 border-b border-line pb-3 pl-0.5">
          <Subtasks task={task} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {!isSubtask && (
          <Chip
            icon={<Sun />}
            set={task.myDay === today}
            aria-pressed={task.myDay === today}
            onClick={() => edit({ myDay: task.myDay === today ? null : today })}
            className={task.myDay === today ? "bg-accent-soft text-accent-ink!" : undefined}
          >
            {task.myDay === today ? "In My Day" : "Add to My Day"}
          </Chip>
        )}
        <DueField value={due} onChange={(due) => edit({ dueAt: due?.toISOString() ?? null, ...(due ? {} : NO_REPEAT) })} />
        {!isSubtask && (
          <RepeatField
            value={{
              repeatRule: task.repeatRule,
              repeatDays: task.repeatDays,
              repeatInterval: task.repeatInterval,
              repeatEnd: task.repeatEnd,
              repeatUntil: task.repeatUntil,
              repeatCount: task.repeatCount,
            }}
            due={due}
            onChange={edit}
          />
        )}
        <FocusField value={task.focus} onChange={(focus) => edit({ focus })} />
        {!isSubtask && (
          <>
            <ClassField value={task.group} setup={setup} onChange={(group) => edit({ group })} />
            <SectionField group={task.group} value={task.section} setup={setup} onChange={(section) => edit({ section })} />
            <LabelField value={task.labels} setup={setup} onChange={(labels) => edit({ labels })} />
            {!task.done && <ColumnField value={task.status} setup={setup} onChange={(status) => edit({ status })} />}
          </>
        )}
      </div>

      <textarea
        id="task-notes"
        rows={4}
        aria-label="Notes"
        placeholder="Notes"
        maxLength={10_000}
        value={text.description ?? task.description}
        onChange={(e) => type({ description: e.target.value })}
        onBlur={settle}
        className="field-sizing-content mt-4 min-h-28 w-full resize-none rounded-card bg-well px-3.5 py-3 text-[0.9375rem] leading-relaxed text-ink outline-none focus:ring-2 focus:ring-accent"
      />

      <footer className="mt-auto flex items-center justify-between pt-5 text-xs text-ink-3">
        <span>
          {task.done && task.completedAt
            ? `Done ${ago(task.completedAt)}`
            : task.createdAt && `Added ${fmt.full(new Date(task.createdAt))}`}
        </span>
        {!isPending(task) && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={14} />}
            onClick={() => {
              deleted.current = true;
              close();
              taskActions.remove(task);
            }}
          >
            Delete
          </Button>
        )}
      </footer>
    </div>
  );
}
