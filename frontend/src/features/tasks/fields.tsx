"use client";

import clsx from "clsx";
import { CalendarDays, Clock, Columns3, FolderOpen, Minus, Plus, Repeat2, Rows3, Tag, Target, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { askText } from "@/components/ui/ask";
import { Button } from "@/components/ui/Button";
import { inputClass, Segmented } from "@/components/ui/Field";
import { Menu, Popover } from "@/components/ui/Menu";
import { MonthPicker } from "@/components/ui/MonthPicker";
import { addDays, addMonths, atTimeOf, dueLabel, fmt, hasTime, sameDay, startOfDay, startOfWeek } from "@/lib/dates";
import { FOCUS, focusColor, focusLabel } from "@/lib/focus";
import {
  clampInterval,
  defaultWeeklyDays,
  NO_REPEAT,
  normalizeRepeatDays,
  repeatLabel,
  UNIT_OPTIONS,
  WEEKDAY_OPTIONS,
  type Repeat,
} from "@/lib/repeat";
import { classColor, listActions } from "@/lib/taskSetup";
import type { Label, RepeatRule, TaskClasses, TaskFocus } from "@/lib/types";
import { newLabel } from "./listMenus";
import { Dot } from "./views";

/** A property of a task: an icon and its value, or what it's for when there is none. */
export function Chip({ icon, set, children, className, ...props }: ComponentProps<"button"> & { icon: ReactNode; set: boolean }) {
  return (
    <button
      type="button"
      className={clsx(
        "inline-flex h-8 max-w-full items-center gap-2 rounded-[9px] px-2.5 text-[0.8125rem] transition-colors pointer-coarse:h-10",
        "ring-1 ring-line ring-inset hover:bg-well hover:ring-line-strong disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-well-strong [&>svg]:size-3.5 [&>svg]:shrink-0",
        set ? "text-ink" : "text-ink-2",
        className,
      )}
      {...props}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}

/** A task's focus, as the mark's core in its colour. */
export const FocusDot = ({ focus, size = 8 }: { focus: TaskFocus; size?: number }) => (
  <span
    aria-hidden
    style={{ width: size, height: size, background: focusColor(focus) ?? "transparent" }}
    className={clsx("inline-block shrink-0 rounded-[28%]", focus === "none" && "ring-1 ring-ink-3 ring-inset")}
  />
);

export function DuePicker({ value, onChange }: { value: Date | null; onChange: (due: Date | null) => void }) {
  const today = startOfDay(new Date());
  const quick: [string, Date][] = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["Next week", addDays(startOfWeek(today), 7)],
  ];
  const time = value && hasTime(value) ? value.toTimeString().slice(0, 5) : "";
  return (
    <div className="w-[17.5rem] space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        {quick.map(([label, day]) => (
          <Button
            key={label}
            size="sm"
            variant={value && sameDay(value, day) ? "primary" : "secondary"}
            onClick={() => onChange(atTimeOf(day, value))}
            className="px-0"
          >
            {label}
          </Button>
        ))}
      </div>
      <MonthPicker key={value ? fmt.monthYear(value) : "none"} value={value} onSelect={(day) => onChange(atTimeOf(day, value))} />
      <div className="flex items-center gap-2 border-t border-line pt-3">
        <Clock size={15} className="text-ink-3" />
        <input
          type="time"
          aria-label="Time"
          value={time}
          onChange={(e) => {
            const [h, m] = e.target.value.split(":").map(Number);
            const day = startOfDay(value ?? today);
            if (e.target.value) day.setHours(h, m);
            onChange(day);
          }}
          className={clsx(inputClass, "h-9! flex-1 text-sm!", !time && "text-ink-3")}
        />
        {value && (
          <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
            No date
          </Button>
        )}
      </div>
    </div>
  );
}

export function DueField({ value, onChange }: { value: Date | null; onChange: (due: Date | null) => void }) {
  return (
    <Popover
      label="Due date"
      trigger={
        <Chip icon={<CalendarDays />} set={!!value}>
          {value ? dueLabel(value) : "Due date"}
        </Chip>
      }
    >
      <DuePicker value={value} onChange={onChange} />
    </Popover>
  );
}

function Stepper({ value, onChange, label, max }: { value: number; onChange: (n: number) => void; label: string; max: number }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(1, Math.floor(n) || 1)));
  return (
    <div className="flex items-center rounded-control ring-1 ring-line ring-inset">
      <button
        type="button"
        aria-label="Less"
        onClick={() => set(value - 1)}
        className="grid size-8 place-items-center text-ink-2 hover:text-ink"
      >
        <Minus size={14} />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => set(Number(e.target.value.replace(/\D/g, "").slice(-3)))}
        onFocus={(e) => e.target.select()}
        className="w-9 bg-transparent text-center text-sm tabular outline-none"
      />
      <button
        type="button"
        aria-label="More"
        onClick={() => set(value + 1)}
        className="grid size-8 place-items-center text-ink-2 hover:text-ink"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function RepeatPicker({ value, due, onChange }: { value: Repeat; due: Date; onChange: (next: Repeat) => void }) {
  const rule = value.repeatRule;
  const days = normalizeRepeatDays(value.repeatDays) ?? defaultWeeklyDays(due);
  const unit = UNIT_OPTIONS.find((u) => u.value === rule);
  const end = value.repeatEnd ?? "never";
  const set = (patch: Partial<Repeat>) => onChange({ ...value, ...patch });

  return (
    <div className="w-[18.5rem] space-y-4">
      <Segmented
        label="Repeat"
        className="flex w-full [&>button]:px-0"
        value={rule ?? "off"}
        onChange={(next) =>
          next === "off"
            ? onChange(NO_REPEAT)
            : set({ repeatRule: next as RepeatRule, repeatDays: next === "weekly" ? days : null, repeatEnd: end })
        }
        options={[
          { value: "off", label: "Off" },
          ...UNIT_OPTIONS.map((u) => ({
            value: u.value as string,
            label: `${u.singular[0].toUpperCase()}${u.singular.slice(1)}`,
          })),
        ]}
      />
      {unit && (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-2">Every</span>
            <div className="flex items-center gap-2.5">
              <Stepper
                label="Interval"
                max={99}
                value={clampInterval(value.repeatInterval)}
                onChange={(n) => set({ repeatInterval: n })}
              />
              <span className="w-14">{clampInterval(value.repeatInterval) === 1 ? unit.singular : unit.plural}</span>
            </div>
          </div>
          {rule === "weekly" && (
            <div role="group" aria-label="Weekdays" className="flex justify-between">
              {WEEKDAY_OPTIONS.map((d) => {
                const on = days.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-label={d.label}
                    aria-pressed={on}
                    onClick={() => {
                      const next = on ? days.filter((x) => x !== d.value) : [...days, d.value].sort((a, b) => a - b);
                      if (next.length) set({ repeatDays: next });
                    }}
                    className={clsx(
                      "grid size-9 place-items-center rounded-[10px] text-[0.8125rem] transition-colors",
                      on ? "bg-accent font-medium text-on-accent" : "text-ink-2 ring-1 ring-line ring-inset hover:bg-well",
                    )}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          )}
          <div className="space-y-3 border-t border-line pt-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-ink-2">Ends</span>
              <Segmented
                label="Ends"
                value={end}
                onChange={(next) =>
                  set({
                    repeatEnd: next,
                    repeatUntil: next === "on" ? (value.repeatUntil ?? addMonths(due, 1).toISOString()) : null,
                    repeatCount: next === "after" ? (value.repeatCount ?? 10) : null,
                  })
                }
                options={[
                  { value: "never", label: "Never" },
                  { value: "on", label: "On a day" },
                  { value: "after", label: "After" },
                ]}
              />
            </div>
            {end === "on" && (
              <MonthPicker
                value={value.repeatUntil ? new Date(value.repeatUntil) : null}
                onSelect={(day) => set({ repeatUntil: day.toISOString() })}
              />
            )}
            {end === "after" && (
              <div className="flex items-center justify-end gap-2.5 text-sm">
                <Stepper label="Times" max={999} value={value.repeatCount ?? 10} onChange={(n) => set({ repeatCount: n })} />
                <span className="w-14">{value.repeatCount === 1 ? "time" : "times"}</span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function RepeatField({ value, due, onChange }: { value: Repeat; due: Date | null; onChange: (next: Repeat) => void }) {
  return (
    <Popover
      label="Repeat"
      trigger={
        <Chip icon={<Repeat2 />} set={!!value.repeatRule} disabled={!due} title={due ? undefined : "Pick a due date first"}>
          {value.repeatRule ? repeatLabel(value) : "Repeat"}
        </Chip>
      }
    >
      {due && <RepeatPicker value={value} due={due} onChange={onChange} />}
    </Popover>
  );
}

export function FocusField({ value, onChange }: { value: TaskFocus; onChange: (focus: TaskFocus) => void }) {
  return (
    <Menu
      align="start"
      label="Focus"
      trigger={
        <Chip icon={value === "none" ? <Target /> : <FocusDot focus={value} />} set={value !== "none"}>
          {focusLabel(value) ?? "Focus"}
        </Chip>
      }
      items={focusEntries(value, onChange)}
    />
  );
}

export const focusEntries = (value: TaskFocus, onChange: (focus: TaskFocus) => void) => [
  ...FOCUS.map((f) => ({
    label: f.label,
    hint: f.hint,
    icon: <FocusDot focus={f.id} />,
    checked: f.id === value,
    onSelect: () => onChange(f.id),
  })),
  "line" as const,
  { label: "None", icon: <FocusDot focus="none" />, checked: value === "none", onSelect: () => onChange("none") },
];

export const classEntries = (setup: TaskClasses, value: string, onChange: (name: string) => void) => [
  ...setup.classes.map((c) => ({
    label: c,
    icon: <Dot color={classColor(setup, c)} />,
    checked: c === value,
    onSelect: () => onChange(c),
  })),
  setup.classes.length > 0 && ("line" as const),
  !!value && { label: "No class", icon: <X />, onSelect: () => onChange("") },
  {
    label: "New class…",
    icon: <Plus />,
    onSelect: () =>
      void askText({ title: "New class", label: "Name", placeholder: "Work", action: "Add" }).then(
        (name) => name && onChange(name),
      ),
  },
];

export function ClassField({ value, setup, onChange }: { value: string; setup: TaskClasses; onChange: (name: string) => void }) {
  return (
    <Menu
      align="start"
      label="Class"
      trigger={
        <Chip icon={value ? <Dot color={classColor(setup, value)} /> : <FolderOpen />} set={!!value}>
          {value || "Class"}
        </Chip>
      }
      items={classEntries(setup, value, onChange)}
    />
  );
}

export const LabelTag = ({ label }: { label: Label }) => (
  <span
    data-color={label.color}
    className="inline-flex h-5 max-w-40 items-center rounded-full px-2 text-[0.6875rem] font-medium tag"
  >
    <span className="truncate">{label.name}</span>
  </span>
);

/** The labels of a task that still exist, in the order they were made. */
export const labelsOf = (ids: string[], setup: TaskClasses) => setup.labels.filter((l) => ids.includes(l.id));

export const labelEntries = (setup: TaskClasses, value: string[], onChange: (ids: string[]) => void) => [
  ...setup.labels.map((l) => {
    const on = value.includes(l.id);
    return {
      label: l.name,
      icon: <Dot color={l.color} />,
      checked: on,
      stay: true,
      onSelect: () => onChange(on ? value.filter((id) => id !== l.id) : [...value, l.id]),
    };
  }),
  setup.labels.length > 0 && ("line" as const),
  {
    label: "New label…",
    icon: <Plus />,
    onSelect: () => void newLabel().then((id) => id && onChange([...new Set([...value, id])])),
  },
];

export function LabelField({
  value,
  setup,
  onChange,
}: {
  value: string[];
  setup: TaskClasses;
  onChange: (ids: string[]) => void;
}) {
  const on = labelsOf(value, setup);
  return (
    <Menu
      align="start"
      label="Labels"
      trigger={
        <Chip icon={<Tag />} set={on.length > 0}>
          {on.length ? on.map((l) => l.name).join(", ") : "Labels"}
        </Chip>
      }
      items={labelEntries(setup, value, onChange)}
    />
  );
}

export const newSection = (group: string) =>
  askText({
    title: group ? `New section in ${group}` : "New section",
    label: "Name",
    placeholder: "Next up",
    action: "Add",
  }).then((name) => void (name && listActions.addSection(group, name)));

export function SectionField({
  group,
  value,
  setup,
  onChange,
}: {
  group: string;
  value: string;
  setup: TaskClasses;
  onChange: (id: string) => void;
}) {
  const sections = setup.lists[group]?.sections ?? [];
  if (!sections.length) return null;
  const current = sections.find((s) => s.id === value);
  return (
    <Menu
      align="start"
      label="Section"
      trigger={
        <Chip icon={<Rows3 />} set={!!current}>
          {current?.name ?? "Section"}
        </Chip>
      }
      items={[
        ...sections.map((s) => ({ label: s.name, checked: s.id === value, onSelect: () => onChange(s.id) })),
        !!current && ("line" as const),
        !!current && { label: "No section", icon: <X />, onSelect: () => onChange("") },
      ]}
    />
  );
}

export const columnEntries = (setup: TaskClasses, value: string, onChange: (id: string) => void) =>
  setup.columns.map((c) => ({ label: c.name, checked: c.id === value, onSelect: () => onChange(c.id) }));

/** The column a task stands in. One that was deleted leaves its tasks in the first. */
export const columnOf = (status: string, setup: TaskClasses) => setup.columns.find((c) => c.id === status) ?? setup.columns[0];

export function ColumnField({ value, setup, onChange }: { value: string; setup: TaskClasses; onChange: (id: string) => void }) {
  const column = columnOf(value, setup);
  return (
    <Menu
      align="start"
      label="Column"
      trigger={
        <Chip icon={<Columns3 />} set>
          {column.name}
        </Chip>
      }
      items={columnEntries(setup, column.id, onChange)}
    />
  );
}
