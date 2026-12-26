import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus, Repeat } from "lucide-react";
import clsx from "clsx";
import { fetchTasks } from "../lib/api";
import { useTaskMutations } from "../lib/useTaskMutations";
import { Button } from "../components/ui/button";
import { Segmented } from "../components/Segmented";
import { useTaskEditor } from "../components/TaskEditor";
import { useTaskClasses } from "../components/useTaskClasses";
import {
  FOCUS_DOT,
  FOCUS_META,
  FOCUS_SOFT_BG,
  FOCUS_TEXT,
  formatTaskTime,
  normalizeFocus,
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

const VIEWS = [
  { id: "month", label: "Month" },
  { id: "schedule", label: "Schedule" },
  { id: "week", label: "Week" },
  { id: "day", label: "Day" },
  { id: "agenda", label: "Agenda" },
] as const;

/** TickTick-inspired month board + schedule / week / day / agenda. */
export default function CalendarPage() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const today = useMemo(() => startOfDay(new Date(nowMs)), [nowMs]);
  const [view, setView] = useState<CalView>("month");
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [expanded, setExpanded] = useState(false);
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

  const { data: tasks, isLoading } = useQuery({ queryKey: ["tasks"], queryFn: fetchTasks });
  const { classes, defaultClass, filtered, filterBar, selected: selectedClass } = useTaskClasses(tasks);
  const { update } = useTaskMutations();
  const editor = useTaskEditor({ groups: classes, defaultGroup: defaultClass });

  const dated = useMemo(() => datedTasks(filtered), [filtered]);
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

  function step(dir: -1 | 1) {
    if (view === "day") selectDay(addDays(selected, dir));
    else if (view === "week") selectDay(addDays(selected, 7 * dir));
    else shiftMonth(dir);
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
    editor.create({ group: selectedClass ?? defaultClass, due: dateOnlyDue(day) });
  }

  function onDragStart(e: React.DragEvent, task: CalendarTask) {
    if (task.virtual || task.id.startsWith("__pending__")) {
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
    if (!id || !dueAt || id.includes("__") || id.startsWith("__pending__")) return;
    const next = moveDueToDate(dueAt, day);
    if (next === dueAt) return;
    update.mutate({ id, patch: { dueAt: next } });
    selectDay(day);
  }

  function beginEdit(t: CalendarTask) {
    // Virtual occurrences edit the series they came from.
    const id = t.sourceId ?? t.id;
    if (!id.startsWith("__pending__")) editor.edit(t, id);
  }

  function toggleTask(t: CalendarTask) {
    if (t.id.startsWith("__pending__")) return;
    if (t.virtual) {
      beginEdit(t);
      return;
    }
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
                    "hidden h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors sm:flex",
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
                      "min-w-0 flex-1 overflow-hidden whitespace-nowrap text-[11px] font-medium leading-tight text-primary sm:text-ellipsis sm:pr-0.5",
                      t.done && "line-through text-secondary"
                    )}
                  >
                    {t.title}
                  </span>
                  {time && (
                    <span className={clsx("cal-pill-time hidden sm:inline", FOCUS_TEXT[focus])}>{time}</span>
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
        "mx-auto w-full px-4 sm:px-6",
        view === "month" ? "max-w-7xl pt-4 pb-2 cal-month-shell" : "max-w-3xl pt-6 pb-10"
      )}
    >
      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{headerTitle}</h1>
        <div className="mr-auto flex items-center">
          {view !== "agenda" && (
            <button type="button" aria-label="Previous" onClick={() => step(-1)} className="nav-step">
              <ChevronLeft size={18} />
            </button>
          )}
          <button type="button" onClick={jumpToday} className="nav-step px-2.5 text-xs font-medium">
            Today
          </button>
          {view !== "agenda" && (
            <button type="button" aria-label="Next" onClick={() => step(1)} className="nav-step">
              <ChevronRight size={18} />
            </button>
          )}
        </div>
        <Segmented
          label="Calendar view"
          options={VIEWS}
          value={view}
          onChange={(next) => {
            setView(next);
            if (next === "schedule") setExpanded(false);
          }}
        />
      </div>

      <div className="mb-3 shrink-0">{filterBar}</div>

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
          <div key={dayKey(cursor)} className="cal-month-grid animate-rise-in">{cells.map((day) => renderMonthCell(day))}</div>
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

      {editor.dialog}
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
