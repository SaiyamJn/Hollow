import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal, Plus, Repeat, Trash2 } from "lucide-react";
import clsx from "clsx";
import { createTask, deleteTask, fetchTasks, updateTask, fetchTaskClasses, updateTaskClassesOrder, renameTaskClass, deleteTaskClass } from "../lib/api";
import { dismissTaskNotification, requestReminderPermissionIfNeeded } from "../lib/notify";
import { Button } from "../components/ui/button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Dialog, DialogContent } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { DateTimePicker } from "../components/DateTimePicker";
import type { Task, TaskRepeatRule } from "../lib/types";
import { RepeatField, repeatPayload } from "../components/RepeatPanel";
import { FocusField } from "../components/FocusField";
import { GroupFilterBar, GroupSelector, ManageClassesDialog } from "../components/GroupSelector";
import type { RepeatEnd } from "../lib/taskRepeat";
import {
  FOCUS_DOT,
  FOCUS_META,
  FOCUS_SOFT_BG,
  FOCUS_TEXT,
  formatTaskTime,
  normalizeFocus,
  type TaskFocus,
} from "../lib/taskFocus";
import {
  addDays,
  addMonths,
  dateOnlyDue,
  dayKey,
  formatDayHeading,
  formatMonthTitle,
  monthGrid,
  moveDueToDate,
  parseDayKey,
  sameDay,
  startOfDay,
  startOfMonth,
  weekDays,
} from "./dateUtils";
import { datedTasks, expandForRange, groupByDay, tasksOnDay, type CalendarTask } from "./taskIndex";

type CalView = "month" | "schedule" | "week" | "day" | "agenda";
type Draft = {
  title: string;
  description: string;
  group: string;
  due: Date | null;
  focus: TaskFocus;
  repeat: TaskRepeatRule | null;
  repeatDays?: number[] | null;
  repeatInterval?: number | null;
  repeatEnd?: RepeatEnd | null;
  repeatUntil?: Date | null;
  repeatCount?: number | null;
};
type EditDraft = Draft & { id: string };

const VIEWS: { id: CalView; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "schedule", label: "Schedule" },
  { id: "week", label: "Week" },
  { id: "day", label: "Day" },
  { id: "agenda", label: "Agenda" },
];

/** TickTick-inspired month board + schedule / week / day / agenda. */
export default function CalendarPage() {
  const queryClient = useQueryClient();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const today = useMemo(() => startOfDay(new Date(nowMs)), [nowMs]);
  const [view, setView] = useState<CalView>("month");
  const [menuOpen, setMenuOpen] = useState(false);
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [confirmDeleteEdit, setConfirmDeleteEdit] = useState(false);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const pullStartY = useRef<number | null>(null);
  const swipeStartX = useRef<number | null>(null);
  const didSwipe = useRef(false);

  /** Month board is viewport-sized — lock the app shell scroll so only day cells scroll. */
  useEffect(() => {
    if (view !== "month") return;
    const main = document.querySelector("main");
    if (!(main instanceof HTMLElement)) return;
    const prev = main.style.overflowY;
    main.style.overflowY = "hidden";
    return () => {
      main.style.overflowY = prev;
    };
  }, [view]);

  const [manageClassesOpen, setManageClassesOpen] = useState(false);
  const { data: tasks, isLoading } = useQuery({ queryKey: ["tasks"], queryFn: fetchTasks });
  const { data: classesData } = useQuery({ queryKey: ["task-classes"], queryFn: fetchTaskClasses });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
  };

  const defaultClass = classesData?.defaultClass || "";

  const availableGroups = useMemo(() => {
    const configured = classesData?.classes ?? [];
    const set = new Set<string>(configured);
    const extra: string[] = [];
    (tasks ?? []).forEach((t) => {
      const g = t.group?.trim();
      if (g && !set.has(g)) {
        set.add(g);
        extra.push(g);
      }
    });
    return [...configured, ...extra];
  }, [classesData, tasks]);

  const [selectedGroup, setSelectedGroup] = useState<string>("All");

  useEffect(() => {
    if (selectedGroup !== "All" && !availableGroups.includes(selectedGroup)) {
      setSelectedGroup("All");
    }
  }, [availableGroups, selectedGroup]);

  const filteredTasks = useMemo(() => {
    if (!tasks) return [];
    if (selectedGroup === "All") return tasks;
    const target = selectedGroup.toLowerCase();
    return tasks.filter((t) => (t.group || "").trim().toLowerCase() === target);
  }, [tasks, selectedGroup]);

  const dated = useMemo(() => datedTasks(filteredTasks), [filteredTasks]);
  // Wide window so schedule indicators + agenda cover far-out repeats.
  const rangeStart = useMemo(() => addDays(startOfMonth(cursor), -40), [cursor]);
  const rangeEnd = useMemo(() => addDays(startOfMonth(addMonths(cursor, 12)), -1), [cursor]);
  const expandedTasks = useMemo(
    () => expandForRange(dated, rangeStart, rangeEnd),
    [dated, rangeStart, rangeEnd]
  );
  const byDay = useMemo(() => groupByDay(expandedTasks), [expandedTasks]);
  const cells = useMemo(() => monthGrid(cursor), [cursor]);

  const weekStrip = useMemo(() => weekDays(selected), [selected]);

  const create = useMutation({
    mutationFn: createTask,
    onSuccess: () => {
      invalidate();
      setDraft(null);
    },
  });
  const update = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: {
        title?: string;
        description?: string;
        group?: string;
        done?: boolean;
        dueAt?: string | null;
        focus?: TaskFocus;
        repeatRule?: TaskRepeatRule | null;
        repeatDays?: number[] | null;
        repeatInterval?: number | null;
        repeatEnd?: RepeatEnd | null;
        repeatUntil?: string | null;
        repeatCount?: number | null;
      };
    }) => updateTask(id, patch),
    onMutate: async ({ id, patch }) => {
      if (patch.done) dismissTaskNotification(id);
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const prev = queryClient.getQueryData<Task[]>(["tasks"]);
      queryClient.setQueryData<Task[]>(["tasks"], (old) =>
        (old ?? []).map((t) => {
          if (t.id === id) {
            return {
              ...t,
              ...(patch.done !== undefined ? { done: patch.done } : {}),
              ...(patch.dueAt !== undefined ? { dueAt: patch.dueAt } : {}),
              ...(patch.focus !== undefined ? { focus: patch.focus } : {}),
              ...(patch.title !== undefined ? { title: patch.title } : {}),
            };
          }
          if (t.subtasks?.some((s) => s.id === id)) {
            return {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === id
                  ? {
                      ...s,
                      ...(patch.done !== undefined ? { done: patch.done } : {}),
                      ...(patch.dueAt !== undefined ? { dueAt: patch.dueAt } : {}),
                      ...(patch.focus !== undefined ? { focus: patch.focus } : {}),
                      ...(patch.title !== undefined ? { title: patch.title } : {}),
                    }
                  : s
              ),
            };
          }
          return t;
        })
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["tasks"], ctx.prev);
    },
    onSettled: () => {
      invalidate();
    },
    onSuccess: () => {
      setEditing(null);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => {
      dismissTaskNotification(id);
      return deleteTask(id);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const prev = queryClient.getQueryData<Task[]>(["tasks"]);
      queryClient.setQueryData<Task[]>(["tasks"], (old) =>
        (old ?? [])
          .filter((t) => t.id !== id)
          .map((t) => ({
            ...t,
            subtasks: t.subtasks?.filter((s) => s.id !== id),
          }))
      );
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["tasks"], ctx.prev);
    },
    onSettled: invalidate,
  });

  function shiftMonth(dir: -1 | 1) {
    const next = addMonths(cursor, dir);
    setCursor(startOfMonth(next));
    const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    const day = Math.min(selected.getDate(), last);
    setSelected(new Date(next.getFullYear(), next.getMonth(), day));
  }

  function monthSwipeHandlers() {
    return {
      onPointerDown: (e: React.PointerEvent) => {
        const el = e.target as HTMLElement | null;
        if (el?.closest('[draggable="true"], button, input, textarea')) {
          swipeStartX.current = null;
          return;
        }
        swipeStartX.current = e.clientX;
        didSwipe.current = false;
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (swipeStartX.current == null) return;
        const dx = e.clientX - swipeStartX.current;
        swipeStartX.current = null;
        if (Math.abs(dx) < 64) return;
        didSwipe.current = true;
        shiftMonth(dx < 0 ? 1 : -1);
        window.setTimeout(() => {
          didSwipe.current = false;
        }, 80);
      },
      onPointerCancel: () => {
        swipeStartX.current = null;
      },
    };
  }

  function jumpToday() {
    const t = startOfDay(new Date());
    setCursor(startOfMonth(t));
    setSelected(t);
    setExpanded(false);
  }

  function selectDay(d: Date) {
    if (didSwipe.current) return;
    setSelected(startOfDay(d));
    if (d.getMonth() !== cursor.getMonth() || d.getFullYear() !== cursor.getFullYear()) {
      setCursor(startOfMonth(d));
    }
  }

  function openCreate(day: Date) {
    setDraft({
      title: "",
      description: "",
      group: selectedGroup !== "All" ? selectedGroup : defaultClass,
      due: dateOnlyDue(day),
      focus: "none",
      repeat: null,
      repeatDays: null,
      repeatInterval: 1,
      repeatEnd: null,
      repeatUntil: null,
      repeatCount: null,
    });
  }

  function onDragStart(e: React.DragEvent, task: CalendarTask) {
    if (task.virtual) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("text/task-id", task.id);
    e.dataTransfer.setData("text/due-at", task.dueAt ?? "");
    e.dataTransfer.effectAllowed = "move";
  }

  function onDropDay(e: React.DragEvent, day: Date) {
    e.preventDefault();
    setDropKey(null);
    const id = e.dataTransfer.getData("text/task-id");
    const dueAt = e.dataTransfer.getData("text/due-at");
    if (!id || !dueAt || id.includes("__")) return;
    const next = moveDueToDate(dueAt, day);
    if (next === dueAt) return;
    update.mutate({ id, patch: { dueAt: next } });
    selectDay(day);
  }

  function beginEdit(t: CalendarTask) {
    const seriesDue = t.dueAt ? new Date(t.dueAt) : t.due;
    setEditing({
      id: t.sourceId ?? t.id,
      title: t.title,
      description: t.description ?? "",
      group: t.group ?? "",
      due: seriesDue,
      focus: normalizeFocus(t.focus),
      repeat: t.repeatRule ?? null,
      repeatDays: t.repeatDays ?? null,
      repeatInterval: t.repeatInterval ?? 1,
      repeatEnd: t.repeatEnd ?? null,
      repeatUntil: t.repeatUntil ? new Date(t.repeatUntil) : null,
      repeatCount: t.repeatCount ?? null,
    });
  }

  function toggleTask(t: CalendarTask) {
    if (t.virtual) {
      beginEdit(t);
      return;
    }
    if (!t.done) dismissTaskNotification(t.id);
    update.mutate({ id: t.id, patch: { done: !t.done } });
  }

  const weekLabels = weekDays(today).map((d) => d.toLocaleDateString(undefined, { weekday: "short" }));
  const headerTitle =
    view === "agenda"
      ? "Agenda"
      : view === "day"
        ? selected.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
        : formatMonthTitle(cursor);

  const dayTasks = tasksOnDay(byDay, selected);

  function renderMonthCell(day: Date) {
    const key = dayKey(day);
    const inMonth = day.getMonth() === cursor.getMonth();
    const isToday = sameDay(day, today);
    const isSelected = sameDay(day, selected);
    const isPast = day < today;
    const isWeekend = day.getDay() === 0 || day.getDay() === 6;
    const dayList = tasksOnDay(byDay, day);
    const isDrop = dropKey === key;

    return (
      <div
        key={key}
        role="button"
        tabIndex={0}
        onClick={() => {
          selectDay(day);
          openCreate(day);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectDay(day);
            openCreate(day);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDropKey(key);
        }}
        onDragLeave={() => setDropKey((k) => (k === key ? null : k))}
        onDrop={(e) => onDropDay(e, day)}
        className={clsx(
          "cal-day-cell group cursor-pointer",
          isWeekend && inMonth && "weekend",
          isPast && inMonth && "past",
          !inMonth && "out-month",
          isToday && inMonth && "today",
          isSelected && inMonth && !isToday && "selected",
          isDrop && "drop"
        )}
        title="Click to add a task"
      >
        <div className="flex items-center justify-between gap-1 px-0.5 shrink-0 pointer-events-none">
          <span
            className={clsx(
              "inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-medium transition-colors",
              isToday && "bg-accent text-surface-0 font-semibold shadow-sm shadow-accent/30",
              !isToday && isSelected && inMonth && "bg-accent-soft text-accent font-semibold",
              !isToday && !isSelected && inMonth && "text-primary",
              !isToday && !inMonth && "text-secondary/40"
            )}
          >
            {day.getDate()}
          </span>
        </div>
        <div className="cal-day-tasks" onWheel={(e) => e.stopPropagation()}>
          {dayList.map((t) => {
            const focus = normalizeFocus(t.focus);
            const time = formatTaskTime(t.dueAt);
            return (
              <div
                key={t.id}
                draggable={!t.virtual}
                onClick={(e) => e.stopPropagation()}
                onDragStart={(e) => {
                  e.stopPropagation();
                  swipeStartX.current = null;
                  onDragStart(e, t);
                }}
                className={clsx(
                  "focus-pill w-full flex items-center gap-1 py-[3px] text-left",
                  FOCUS_SOFT_BG[focus],
                  t.virtual && "opacity-65",
                  t.done && "opacity-55"
                )}
              >
                <button
                  type="button"
                  className={clsx(
                    "h-3.5 w-3.5 shrink-0 rounded-[4px] border flex items-center justify-center transition-colors",
                    t.virtual
                      ? "border-secondary/40 bg-surface-1/40 text-secondary"
                      : t.done
                        ? "bg-accent border-accent text-surface-0"
                        : "border-secondary/50 bg-surface-1/60 hover:border-accent"
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTask(t);
                  }}
                  title={t.virtual ? "Repeating occurrence (click to edit series)" : t.done ? "Mark incomplete" : "Mark complete"}
                  aria-label={t.virtual ? "Repeating occurrence" : t.done ? "Mark incomplete" : "Mark complete"}
                >
                  {t.virtual ? (
                    <Repeat size={8} />
                  ) : t.done ? (
                    <Check size={9} strokeWidth={3} />
                  ) : null}
                </button>
                <button
                  type="button"
                  className="flex-1 min-w-0 text-left flex items-center gap-1 overflow-hidden"
                  onClick={(e) => {
                    e.stopPropagation();
                    beginEdit(t);
                  }}
                >
                  <span
                    className={clsx(
                      "min-w-0 flex-1 text-[11px] text-primary truncate leading-tight font-medium pr-0.5",
                      t.done && "line-through text-secondary"
                    )}
                  >
                    {t.title}
                  </span>
                  {time && (
                    <span className={clsx("cal-pill-time", FOCUS_TEXT[focus])}>{time}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderDayCell(day: Date) {
    const key = dayKey(day);
    const inMonth = day.getMonth() === cursor.getMonth();
    const isToday = sameDay(day, today);
    const isSelected = sameDay(day, selected);
    const open = tasksOnDay(byDay, day).filter((t) => !t.done);
    const isDrop = dropKey === key;
    return (
      <button
        key={key}
        type="button"
        onClick={() => selectDay(day)}
        onDragOver={(e) => {
          e.preventDefault();
          setDropKey(key);
        }}
        onDragLeave={() => setDropKey((k) => (k === key ? null : k))}
        onDrop={(e) => onDropDay(e, day)}
        className={clsx("flex flex-col items-center pt-0.5", isDrop && "bg-accent-soft/60 rounded-xl")}
      >
        <span
          className={clsx(
            "inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium",
            isSelected && "bg-accent text-surface-0 font-semibold shadow-sm",
            !isSelected && isToday && "border-[1.5px] border-accent font-semibold text-primary",
            !isSelected && !isToday && inMonth && "text-primary",
            !isSelected && !isToday && !inMonth && "text-secondary/40"
          )}
        >
          {day.getDate()}
        </span>
        <div className="mt-1 w-[75%] min-h-[12px] max-h-[14px] space-y-1 overflow-hidden flex flex-col items-stretch">
          {open.slice(0, 3).map((t) => {
            const focus = normalizeFocus(t.focus);
            return (
              <div
                key={t.id}
                className={clsx(
                  "h-[3.5px] w-full rounded-full shadow-sm",
                  FOCUS_DOT[focus],
                  t.virtual && "opacity-40"
                )}
              />
            );
          })}
        </div>
      </button>
    );
  }

  return (
    <div
      className={clsx(
        "mx-auto px-4",
        view === "month" ? "max-w-[1280px] pt-3 pb-2 cal-month-shell" : "max-w-2xl py-6 pb-28"
      )}
    >
      <div className="flex items-center gap-1 mb-2 shrink-0">
        {view !== "agenda" && (
          <button
            type="button"
            onClick={() => {
              if (view === "day") selectDay(addDays(selected, -1));
              else if (view === "week") selectDay(addDays(selected, -7));
              else shiftMonth(-1);
            }}
            className="p-1.5 rounded-lg hover:bg-surface-2 text-primary"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        <button type="button" onClick={jumpToday} className="flex-1 text-center text-lg font-medium text-primary truncate">
          {headerTitle}
        </button>
        {view !== "agenda" && (
          <button
            type="button"
            onClick={() => {
              if (view === "day") selectDay(addDays(selected, 1));
              else if (view === "week") selectDay(addDays(selected, 7));
              else shiftMonth(1);
            }}
            className="p-1.5 rounded-lg hover:bg-surface-2 text-primary"
          >
            <ChevronRight size={20} />
          </button>
        )}
        <button
          type="button"
          onClick={jumpToday}
          className="ml-1 px-2.5 py-1 rounded-full text-xs font-semibold border border-accent text-accent bg-accent-soft/40 hover:bg-accent-soft transition-colors"
        >
          Today
        </button>
        <div className="relative">
          <button type="button" onClick={() => setMenuOpen((v) => !v)} className="p-1.5 rounded-lg hover:bg-surface-2 text-secondary">
            <MoreHorizontal size={18} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-9 z-20 w-40 rounded-xl border border-border glass-strong p-1.5 shadow-lg">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setView(v.id);
                    setMenuOpen(false);
                    if (v.id === "schedule") setExpanded(false);
                  }}
                  className={clsx(
                    "w-full text-left px-3 py-2 rounded-lg text-sm",
                    view === v.id ? "bg-accent-soft text-accent font-medium" : "text-primary hover:bg-surface-2"
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Group / Class filter */}
      <GroupFilterBar
        groups={availableGroups}
        selected={selectedGroup}
        onSelect={setSelectedGroup}
        onManage={() => setManageClassesOpen(true)}
        defaultGroup={defaultClass}
        className="mb-3"
      />

      {isLoading && !tasks ? (
        <p className="text-sm text-secondary text-center py-16">Loading…</p>
      ) : view === "month" ? (
        <div className="cal-month-board flex-1 min-h-0" {...monthSwipeHandlers()}>
          <div className="cal-month-weekdays">
            {weekLabels.map((l, i) => (
              <div
                key={i}
                className={clsx(
                  "py-2 text-center text-[11px] font-semibold tracking-wide",
                  i === 0 || i === 6 ? "text-accent" : "text-secondary"
                )}
              >
                {l}
              </div>
            ))}
          </div>
          <div className="cal-month-grid">{cells.map((day) => renderMonthCell(day))}</div>
        </div>
      ) : view === "schedule" ? (
        <>
          {/* Collapsible month — rolls between week and full month */}
          <div className="mb-1" {...monthSwipeHandlers()}>
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-secondary mb-1">
              {weekLabels.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
            <div
              className="overflow-hidden transition-[max-height] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ maxHeight: expanded ? 360 : 64 }}
            >
              {expanded ? (
                Array.from({ length: 6 }, (_, row) => (
                  <div key={row} className="grid grid-cols-7 h-[56px]">
                    {cells.slice(row * 7, row * 7 + 7).map((day) => renderDayCell(day))}
                  </div>
                ))
              ) : (
                <div className="grid grid-cols-7 h-[56px]">
                  {weekStrip.map((day) => renderDayCell(day))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="w-full flex flex-col items-center gap-0.5 py-1 text-secondary hover:text-primary"
              aria-label={expanded ? "Collapse calendar" : "Expand calendar"}
            >
              <span className="block w-9 h-1 rounded-full bg-border" />
              <ChevronDown
                size={16}
                className={clsx("transition-transform duration-350", expanded ? "rotate-180" : "rotate-0")}
              />
            </button>
          </div>

          <div className="flex items-center gap-2 border-y border-border py-2.5 mb-3">
            <h2 className="flex-1 text-sm font-semibold text-primary">
              {sameDay(selected, today) ? "Today" : formatDayHeading(selected)}
            </h2>
            <span className="text-xs text-secondary">{dayTasks.filter((t) => !t.done).length} open</span>
            <button type="button" onClick={() => openCreate(selected)} className="p-1 text-accent">
              <Plus size={18} />
            </button>
          </div>

          <div
            className="space-y-2 min-h-[220px]"
            onPointerDown={(e) => {
              const el = e.target as HTMLElement;
              if (el.closest("button") && !el.closest("[data-day-empty]")) {
                pullStartY.current = null;
                return;
              }
              pullStartY.current = e.clientY;
            }}
            onPointerMove={(e) => {
              if (pullStartY.current == null) return;
              const dy = e.clientY - pullStartY.current;
              if (!expanded && dy > 48) {
                pullStartY.current = null;
                setExpanded(true);
              } else if (expanded && dy < -48) {
                pullStartY.current = null;
                setExpanded(false);
              }
            }}
            onPointerUp={() => {
              pullStartY.current = null;
            }}
            onPointerCancel={() => {
              pullStartY.current = null;
            }}
          >
            {dayTasks.length === 0 ? (
              <div
                data-day-empty
                className="w-full py-10 flex flex-col items-center gap-3 text-secondary select-none"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent text-xl">
                  ✦
                </span>
                <span className="text-sm font-semibold text-primary">Nothing planned</span>
                <span className="text-xs text-center px-4">
                  {expanded
                    ? "Swipe up for the week view · click to add something."
                    : "Swipe down for the full month · click to add something."}
                </span>
                <button
                  type="button"
                  onClick={() => openCreate(selected)}
                  className="text-sm text-accent font-medium hover:underline"
                >
                  Add something
                </button>
              </div>
            ) : (
              dayTasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  onDragStart={onDragStart}
                  onToggle={() => toggleTask(t)}
                  onEdit={() => beginEdit(t)}
                />
              ))
            )}
          </div>
        </>
      ) : view === "week" ? (
        <div className="space-y-2">
          {weekDays(selected).map((day) => {
            const list = tasksOnDay(byDay, day);
            const isSel = sameDay(day, selected);
            const isToday = sameDay(day, today);
            return (
              <div
                key={dayKey(day)}
                onClick={() => selectDay(day)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropKey(dayKey(day));
                }}
                onDragLeave={() => setDropKey((k) => (k === dayKey(day) ? null : k))}
                onDrop={(e) => onDropDay(e, day)}
                className={clsx(
                  "rounded-xl border p-3 cursor-pointer",
                  isSel || dropKey === dayKey(day) ? "border-accent bg-accent-soft/50" : "border-border glass"
                )}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs text-secondary w-8">
                    {day.toLocaleDateString(undefined, { weekday: "short" })}
                  </span>
                  <div className="flex flex-col items-center gap-0.5">
                    <span
                      className={clsx(
                        "inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium",
                        isToday && "bg-accent text-surface-0"
                      )}
                    >
                      {day.getDate()}
                    </span>
                    {list.filter((t) => !t.done).length > 0 && (
                      <div className="flex gap-0.5">
                        {list
                          .filter((t) => !t.done)
                          .slice(0, 3)
                          .map((t) => (
                            <span
                              key={t.id}
                              className={clsx(
                                "h-1 w-2.5 rounded-full",
                                FOCUS_DOT[normalizeFocus(t.focus)],
                                t.virtual && "opacity-40"
                              )}
                            />
                          ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ml-auto text-accent"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCreate(day);
                    }}
                  >
                    <Plus size={16} />
                  </button>
                </div>
                {list.length > 0 && (
                  <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                    {list.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        onDragStart={onDragStart}
                        onToggle={() => toggleTask(t)}
                        onEdit={() => beginEdit(t)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : view === "day" ? (
        <div className="space-y-2">
          <div className="flex items-center mb-2">
            <h2 className="flex-1 text-sm font-semibold">{formatDayHeading(selected)}</h2>
            <Button onClick={() => openCreate(selected)}>
              <Plus size={14} /> Add
            </Button>
          </div>
          {dayTasks.length === 0 ? (
            <p className="text-sm text-secondary py-8 text-center">Nothing scheduled.</p>
          ) : (
            dayTasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                onDragStart={onDragStart}
                onToggle={() => toggleTask(t)}
                onEdit={() => beginEdit(t)}
              />
            ))
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {Array.from(byDay.keys())
            .sort()
            .filter((k) => parseDayKey(k) >= addDays(today, -7))
            .map((key) => {
              const day = parseDayKey(key);
              const list = byDay.get(key) ?? [];
              return (
                <section key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      selectDay(day);
                      setView("schedule");
                      setExpanded(false);
                    }}
                    className="text-sm font-semibold text-primary mb-2"
                  >
                    {sameDay(day, today) ? "Today · " : ""}
                    {day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  </button>
                  <div className="space-y-2">
                    {list.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        onDragStart={onDragStart}
                        onToggle={() => toggleTask(t)}
                        onEdit={() => beginEdit(t)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
        </div>
      )}

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent title="New task" className="max-w-md">
          {draft && (
            <div className="space-y-3">
              <Input
                autoFocus
                placeholder="What's the plan?"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
              <textarea
                className="w-full rounded-lg border border-border glass-input px-3 py-2 text-sm text-primary placeholder:text-secondary focus:outline-none focus:border-accent resize-none min-h-[72px] max-h-[40vh] overflow-y-auto"
                placeholder="A little context, if you like"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
              <GroupSelector
                value={draft.group}
                onChange={(group) => setDraft({ ...draft, group })}
                availableGroups={availableGroups}
                defaultGroup={defaultClass}
              />
              <DateTimePicker
                value={draft.due}
                onChange={(due) =>
                  setDraft({
                    ...draft,
                    due,
                    ...(due
                      ? {}
                      : {
                          repeat: null,
                          repeatDays: null,
                          repeatInterval: 1,
                          repeatEnd: null,
                          repeatUntil: null,
                          repeatCount: null,
                        }),
                  })
                }
              />
              {draft.due ? (
                <RepeatField
                  due={draft.due}
                  value={draft}
                  onChange={(next) => setDraft({ ...draft, ...next })}
                />
              ) : (
                <RepeatField due={null} value={draft} onChange={() => {}} disabled />
              )}
              <FocusField value={draft.focus} onChange={(focus) => setDraft({ ...draft, focus })} />
              <div className="flex gap-2">
                <Button className="flex-1" variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  variant="accent"
                  disabled={!draft.title.trim() || create.isPending}
                  onClick={() => {
                    if (draft.due) requestReminderPermissionIfNeeded();
                    create.mutate({
                      title: draft.title.trim(),
                      description: draft.description.trim() || undefined,
                      group: draft.group.trim(),
                      dueAt: draft.due ? draft.due.toISOString() : undefined,
                      focus: draft.focus,
                      ...repeatPayload(draft),
                    });
                  }}
                >
                  {create.isPending ? "Adding…" : "Add task"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title="Edit task" className="max-w-md">
          {editing && (
            <div className="space-y-3">
              <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <textarea
                className="w-full rounded-lg border border-border glass-input px-3 py-2 text-sm text-primary focus:outline-none focus:border-accent resize-none min-h-[72px] max-h-[40vh] overflow-y-auto"
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              />
              <GroupSelector
                value={editing.group}
                onChange={(group) => setEditing({ ...editing, group })}
                availableGroups={availableGroups}
                defaultGroup={defaultClass}
              />
              <DateTimePicker
                value={editing.due}
                onChange={(due) =>
                  setEditing({
                    ...editing,
                    due,
                    ...(due
                      ? {}
                      : {
                          repeat: null,
                          repeatDays: null,
                          repeatInterval: 1,
                          repeatEnd: null,
                          repeatUntil: null,
                          repeatCount: null,
                        }),
                  })
                }
              />
              {editing.due ? (
                <RepeatField
                  due={editing.due}
                  value={editing}
                  onChange={(next) => setEditing({ ...editing, ...next })}
                />
              ) : (
                <RepeatField due={null} value={editing} onChange={() => {}} disabled />
              )}
              <FocusField
                value={editing.focus}
                onChange={(focus) => setEditing({ ...editing, focus })}
              />
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  title="Delete task"
                  className="p-1.5 rounded-md text-secondary hover:text-danger transition-colors"
                  onClick={() => setConfirmDeleteEdit(true)}
                >
                  <Trash2 size={14} />
                </button>
                <span className="flex-1" />
                <Button className="flex-1 max-w-[10rem]" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  variant="accent"
                  disabled={!editing.title.trim() || update.isPending}
                  onClick={() => {
                    if (editing.due) requestReminderPermissionIfNeeded();
                    update.mutate({
                      id: editing.id,
                      patch: {
                        title: editing.title.trim(),
                        description: editing.description.trim(),
                        group: editing.group.trim(),
                        dueAt: editing.due ? editing.due.toISOString() : null,
                        focus: editing.focus,
                        ...repeatPayload(editing),
                      },
                    });
                  }}
                >
                  {update.isPending ? "Saving…" : "Save"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteEdit}
        onOpenChange={setConfirmDeleteEdit}
        title="Move to recycle bin?"
        message={`Move "${editing?.title ?? ""}" to the recycle bin? You can restore it within 7 days.`}
        confirmLabel="Move"
        onConfirm={() => {
          if (!editing) return;
          remove.mutate(editing.id);
          setConfirmDeleteEdit(false);
          setEditing(null);
        }}
      />

      {/* ── Manage classes dialog ───────────────────────────────── */}
      <ManageClassesDialog
        open={manageClassesOpen}
        onOpenChange={setManageClassesOpen}
        classes={availableGroups}
        defaultClass={defaultClass}
        onSaveOrder={async (newOrder, newDef) => {
          await updateTaskClassesOrder(newOrder, newDef);
          void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
        }}
        onRenameClass={async (oldName, newName) => {
          await renameTaskClass(oldName, newName);
          void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
          void queryClient.invalidateQueries({ queryKey: ["tasks"] });
          if (selectedGroup === oldName) setSelectedGroup(newName);
        }}
        onDeleteClass={async (name) => {
          await deleteTaskClass(name);
          void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
          void queryClient.invalidateQueries({ queryKey: ["tasks"] });
          if (selectedGroup === name) setSelectedGroup("All");
        }}
      />
    </div>
  );
}

function TaskRow({
  task,
  onDragStart,
  onToggle,
  onEdit,
}: {
  task: CalendarTask;
  onDragStart: (e: React.DragEvent, task: CalendarTask) => void;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const focus = normalizeFocus(task.focus);
  const meta = FOCUS_META[focus];
  const time = formatTaskTime(task.dueAt);

  return (
    <div
      draggable={!task.virtual}
      onDragStart={(e) => onDragStart(e, task)}
      className={clsx(
        "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all duration-200 focus-pill",
        FOCUS_SOFT_BG[focus],
        task.virtual ? "cursor-pointer opacity-85" : "cursor-grab active:cursor-grabbing",
        task.done && "opacity-60"
      )}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        title={task.virtual ? "Repeating occurrence (click to edit series)" : task.done ? "Mark incomplete" : "Mark complete"}
        className={clsx(
          "h-4 w-4 shrink-0 rounded border flex items-center justify-center transition-colors",
          task.virtual
            ? "border-border bg-surface-1/40 text-secondary opacity-70"
            : task.done
              ? "bg-accent border-accent text-surface-0"
              : "border-border hover:border-accent bg-surface-1/60"
        )}
      >
        {task.virtual ? (
          <Repeat size={10} />
        ) : task.done ? (
          <Check size={11} strokeWidth={3} />
        ) : null}
      </button>
      <button type="button" onClick={onEdit} className="flex-1 min-w-0 text-left flex items-center gap-2">
        <span className={clsx("text-sm text-primary font-medium truncate flex-1", task.done && "line-through text-secondary")}>
          {task.title}
        </span>
        {task.group && (
          <span className="text-[10px] font-medium px-1.5 py-px rounded bg-surface-2 text-secondary border border-border/40 shrink-0">
            {task.group}
          </span>
        )}
        {focus !== "none" && (
          <span className={clsx("focus-chip", `focus-chip-${focus}`)}>
            <span className={clsx("h-1.5 w-1.5 rounded-full", FOCUS_DOT[focus])} />
            {meta.label}
          </span>
        )}
        {time && (
          <span className={clsx("text-xs font-semibold shrink-0", FOCUS_TEXT[focus])}>
            {time}
          </span>
        )}
      </button>
      {task.repeatRule && <Repeat size={12} className="text-secondary shrink-0" />}
    </div>
  );
}
