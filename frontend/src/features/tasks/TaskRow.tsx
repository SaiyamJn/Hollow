"use client";

import clsx from "clsx";
import { CalendarDays, CalendarOff, ChevronRight, Ellipsis, ListPlus, Pencil, Repeat2, Star, Sun, Sunrise, Tag, Target, Trash2 } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { Menu, RightClick, type MenuEntry } from "@/components/ui/Menu";
import { addDays, atTimeOf, dueLabel, fmt, hasTime, isOverdue, startOfDay } from "@/lib/dates";
import { focusColor, focusLabel } from "@/lib/focus";
import { repeatLabel } from "@/lib/repeat";
import { isPending } from "@/lib/taskCache";
import type { Task } from "@/lib/types";
import { taskActions, useTaskClasses } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { classEntries, focusEntries } from "./fields";
import { Subtasks } from "./TaskDialog";

export function useTaskMenu(task: Task, addSubtask?: () => void): MenuEntry[] {
  const { update, remove } = taskActions;
  const { classes } = useTaskClasses();
  const set = useUi((s) => s.set);
  if (isPending(task)) return [];
  const moveTo = (day: Date) =>
    update(task.id, { dueAt: atTimeOf(day, task.dueAt ? new Date(task.dueAt) : null).toISOString() });
  const today = startOfDay(new Date());
  return [
    { label: "Edit…", icon: <Pencil />, onSelect: () => set({ taskDialog: { task } }) },
    {
      label: task.starred ? "Remove star" : "Star",
      icon: <Star />,
      onSelect: () => update(task.id, { starred: !task.starred }),
    },
    addSubtask && { label: "Add a subtask", icon: <ListPlus />, onSelect: addSubtask },
    "line",
    { label: "Due today", icon: <Sun />, onSelect: () => moveTo(today) },
    { label: "Due tomorrow", icon: <Sunrise />, onSelect: () => moveTo(addDays(today, 1)) },
    !!task.dueAt && !task.repeatRule && { label: "No date", icon: <CalendarOff />, onSelect: () => update(task.id, { dueAt: null }) },
    { label: "Focus", icon: <Target />, items: focusEntries(task.focus, (focus) => update(task.id, { focus })) },
    !task.parentTaskId && {
      label: "Class",
      icon: <Tag />,
      items: classEntries(classes, task.group, (group) => update(task.id, { group })),
    },
    "line",
    { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => remove(task) },
  ];
}

/** The date of a task, and that it repeats. Red once it has passed. */
export function Due({ task, timeOnly }: { task: Task; timeOnly?: boolean }) {
  if (!task.dueAt) return null;
  const due = new Date(task.dueAt);
  if (timeOnly && !hasTime(due) && !task.repeatRule) return null;
  return (
    <span className={clsx("inline-flex items-center gap-1.5", !task.done && isOverdue(due) ? "text-danger" : "text-ink-2")}>
      {task.repeatRule ? (
        <span title={repeatLabel(task)}>
          <Repeat2 size={13} className="shrink-0" aria-label={repeatLabel(task)} />
        </span>
      ) : (
        <CalendarDays size={13} className="shrink-0" aria-hidden />
      )}
      {timeOnly ? hasTime(due) && fmt.time(due) : dueLabel(due)}
    </span>
  );
}

interface TaskRowProps {
  task: Task;
  /** Leaves out what the surrounding list already says. */
  hide?: "day" | "class";
  compact?: boolean;
  /** Off where a long press picks the row up. */
  longPress?: boolean;
}

export function TaskRow({ task, hide, compact, longPress }: TaskRowProps) {
  const [open, setOpen] = useState<false | "list" | "add">(false);
  const { toggle, update, remove } = taskActions;
  const set = useUi((s) => s.set);
  const subtasks = task.subtasks ?? [];
  const menu = useTaskMenu(task, task.parentTaskId || compact ? undefined : () => setOpen("add"));
  const edit = () => !isPending(task) && set({ taskDialog: { task } });
  const showClass = !!task.group && hide !== "class";
  const label = focusLabel(task.focus);

  return (
    <div>
      <RightClick items={menu} longPress={longPress}>
        <div
          className="group/task -mx-2.5 flex items-start gap-3.5 rounded-[12px] px-2.5 py-2.5 transition-colors hover:bg-well"
          onKeyDown={(e) => {
            if (e.key === "Delete" && e.target instanceof HTMLButtonElement) remove(task);
          }}
        >
          <Check className="mt-px" checked={task.done} color={focusColor(task.focus)} label={`Complete ${task.title}`} onChange={() => toggle(task)} />
          <button type="button" onClick={edit} className="min-w-0 flex-1 rounded-sm text-left">
            <span
              className={clsx(
                "block text-[0.9375rem] leading-snug text-pretty transition-colors",
                task.done && "text-ink-3 line-through decoration-ink-3/50"
              )}
            >
              {task.title}
            </span>
            {!task.done && task.description && !compact && (
              <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-3">{task.description}</span>
            )}
            <span className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[0.8125rem] text-ink-2 empty:hidden">
              <Due task={task} timeOnly={hide === "day"} />
              {label && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-[2px]" style={{ background: focusColor(task.focus) }} />
                  {label}
                </span>
              )}
              {showClass && <span>{task.group}</span>}
            </span>
          </button>
          {!compact && subtasks.length > 0 && (
            <button
              type="button"
              aria-expanded={!!open}
              onClick={() => setOpen(open ? false : "list")}
              className="mt-px inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[0.8125rem] tabular text-ink-2 hover:bg-well-strong hover:text-ink"
            >
              <span className="sr-only">Subtasks, </span>
              {subtasks.filter((s) => s.done).length}/{subtasks.length}
              <ChevronRight size={13} className={clsx("transition-transform duration-200", open && "rotate-90")} />
            </button>
          )}
          <div className="-my-1 flex items-center">
            {(task.starred || !compact) && (
              <IconButton
                label={task.starred ? "Remove star" : "Star"}
                size="sm"
                onClick={() => update(task.id, { starred: !task.starred })}
                className={clsx(
                  task.starred
                    ? "text-accent-ink!"
                    : "opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden"
                )}
              >
                <Star fill={task.starred ? "currentColor" : "none"} />
              </IconButton>
            )}
            <Menu
              label={`Actions for ${task.title}`}
              items={menu}
              trigger={
                <IconButton
                  label="More"
                  size="sm"
                  className="opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-60"
                >
                  <Ellipsis />
                </IconButton>
              }
            />
          </div>
        </div>
      </RightClick>
      {open && !compact && (
        <div className="animate-rise pb-2 pl-[2.125rem]">
          <Subtasks key={open} task={task} adding={open === "add"} />
        </div>
      )}
    </div>
  );
}
