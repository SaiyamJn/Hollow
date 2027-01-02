"use client";

import clsx from "clsx";
import { CalendarDays, CornerDownLeft, Maximize2, Plus, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { dueLabel, fmt } from "@/lib/dates";
import { focusLabel } from "@/lib/focus";
import { isBusy, isTyping } from "@/lib/keybinds";
import { parseTask } from "@/lib/quickAdd";
import { classColor, labelActions } from "@/lib/taskSetup";
import type { NewTask } from "@/lib/types";
import { loadedTaskClasses, taskActions, useTaskClasses } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { DueField, FocusDot, LabelTag, labelsOf } from "./fields";
import { Dot } from "./views";

const HINTS = [
  ["#", "label"],
  ["@", "class"],
  ["!", "now"],
  [">", "friday"],
  ["*", "star"],
];

/** Type, Enter, next. The dialog is one button away when a task needs more. */
export function QuickAdd({
  group,
  day,
  preset,
  small,
  onEscape,
}: {
  group: string | null;
  /** What is added here is due on this day. */
  day?: Date;
  /** What a task added here starts with. */
  preset?: Partial<NewTask>;
  /** Inside a section or a column. */
  small?: boolean;
  onEscape?: () => void;
}) {
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Date | null>(null);
  const setup = useTaskClasses();
  const set = useUi((s) => s.set);
  const field = useRef<HTMLInputElement>(null);
  const { title, fields, newLabels } = parseTask(text, setup, new Date());
  const draftOf = (title: string, fields: Partial<NewTask>): NewTask => ({
    ...(group ? { group } : {}),
    ...(day ? { dueAt: day.toISOString() } : {}),
    ...preset,
    ...fields,
    ...(fields.labels || preset?.labels ? { labels: [...new Set([...(preset?.labels ?? []), ...(fields.labels ?? [])])] } : {}),
    ...(chosen ? { dueAt: chosen.toISOString() } : {}),
    title,
  });
  const draft = draftOf(title, fields);
  /** Read again once classes and labels are known, with the labels that have to be made first. */
  async function finished(): Promise<NewTask> {
    if (!/[#@]/.test(text)) return draft;
    const known = await loadedTaskClasses();
    if (!known) return draftOf(text.trim(), { ...fields, labels: undefined });
    const read = parseTask(text, known, new Date());
    return draftOf(read.title, {
      ...read.fields,
      ...(read.newLabels.length ? { labels: [...(read.fields.labels ?? []), ...read.newLabels.map(labelActions.add)] } : {}),
    });
  }
  const clear = () => {
    setText("");
    setChosen(null);
  };

  useEffect(() => {
    if (small) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "a" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isBusy()) return;
      e.preventDefault();
      field.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [small]);

  const where = draft.group ?? setup.defaultClass;
  const due = draft.dueAt ? new Date(draft.dueAt) : null;
  const shown = labelsOf(fields.labels ?? [], setup);
  return (
    <div className={clsx(!small && "group/add")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title) return;
          void finished().then(taskActions.add);
          clear();
        }}
        className={clsx(
          "flex items-center gap-2 bg-raised shadow-lift transition-shadow focus-within:ring-2 focus-within:ring-accent",
          small ? "min-h-11 rounded-[12px] pr-1.5 pl-3" : "min-h-13.5 rounded-[18px] pr-2 pl-4.5",
        )}
      >
        <Plus size={small ? 16 : 19} className="shrink-0 text-accent-ink" />
        <input
          ref={field}
          autoFocus={small}
          aria-label="New task"
          placeholder={small ? "Add a task" : day ? `Add to ${fmt.weekdayLong(day)}` : where ? `Add to ${where}` : "What’s next?"}
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            if (text) return clear();
            if (onEscape) onEscape();
            else e.currentTarget.blur();
          }}
          className={clsx("min-w-0 flex-1 bg-transparent px-1 outline-none", small ? "h-10 text-sm" : "h-12 text-base")}
        />
        {title && !small && (
          <div className="flex animate-fade items-center gap-1">
            <DueField value={due} onChange={setChosen} />
            <IconButton
              label="More options"
              onClick={() => {
                void finished().then((draft) => set({ taskDialog: { draft } }));
                clear();
              }}
              className="max-sm:hidden"
            >
              <Maximize2 />
            </IconButton>
          </div>
        )}
        {title && (
          <IconButton
            label="Add task"
            type="submit"
            size={small ? "sm" : "md"}
            className="bg-accent! text-on-accent! hover:bg-accent/85!"
          >
            <CornerDownLeft />
          </IconButton>
        )}
      </form>
      {/* What was understood, before it is added. */}
      {text && (Object.keys(fields).length > 0 || newLabels.length > 0) ? (
        <p aria-live="polite" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-xs text-ink-2">
          {fields.group && (
            <span className="inline-flex items-center gap-1.5">
              <Dot color={classColor(setup, fields.group)} /> {fields.group}
            </span>
          )}
          {fields.focus && (
            <span className="inline-flex items-center gap-1.5">
              <FocusDot focus={fields.focus} /> {focusLabel(fields.focus)}
            </span>
          )}
          {fields.dueAt && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={13} /> {dueLabel(new Date(fields.dueAt))}
            </span>
          )}
          {fields.starred && (
            <span className="inline-flex items-center gap-1.5">
              <Star size={13} /> Starred
            </span>
          )}
          {shown.map((l) => (
            <LabelTag key={l.id} label={l} />
          ))}
          {newLabels.map((name) => (
            <LabelTag key={name} label={{ id: name, name: `${name} (new)`, color: "green" }} />
          ))}
        </p>
      ) : (
        !small && (
          <p aria-hidden className="mt-2 hidden gap-3.5 px-2 text-xs text-ink-3 group-focus-within/add:flex">
            {HINTS.map(([sign, word]) => (
              <span key={sign}>
                <b className="font-semibold text-accent-ink">{sign}</b>
                {word}
              </span>
            ))}
          </p>
        )
      )}
    </div>
  );
}
