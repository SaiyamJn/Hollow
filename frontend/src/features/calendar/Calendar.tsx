"use client";

import { DndContext, DragOverlay, pointerWithin, rectIntersection, type DragEndEvent } from "@dnd-kit/core";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { jump, spoken, useDragSensors } from "@/components/ui/drag";
import { Segmented } from "@/components/ui/Field";
import { Empty, Failed } from "@/components/ui/States";
import { plural } from "@/features/library/actions";
import { Screen } from "@/features/shell/Screen";
import { ClassFilter, useClassFilter } from "@/features/tasks/ClassFilter";
import { QuickAdd } from "@/features/tasks/QuickAdd";
import {
  addDays,
  addMonths,
  atTimeOf,
  DAY_KEYS,
  dayKey,
  daysFromToday,
  fmt,
  fromDayKey,
  monthGrid,
  rangeLabel,
  sameDay,
  startOfDay,
  weekDays,
} from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { isBusy, isTyping } from "@/lib/keybinds";
import { datedTasks, expandForRange, groupByDay, tasksOnDay, type CalendarTask } from "@/lib/occurrences";
import { taskActions, useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { Month } from "./Month";
import { addOn, dayName, DaySection, DayTasks, PillFace } from "./parts";
import { Week } from "./Week";

const MONTHS_AHEAD = 2;

export default function Calendar() {
  const now = useNow();
  const today = startOfDay(now);
  const { data, error, refetch } = useTasks();
  const { calendarView: view, set } = useUi();
  const filter = useClassFilter();
  const { group } = filter;
  const [day, setDay] = useState(today);
  const [ahead, setAhead] = useState(MONTHS_AHEAD);
  const [dragged, setDragged] = useState<CalendarTask | null>(null);

  const week = weekDays(day);
  const month = monthGrid(day);
  const [from, to] =
    view === "month" ? [month[0], month.at(-1)!] : view === "week" ? [week[0], week[6]] : [today, addMonths(today, ahead)];
  const dated = useMemo(() => datedTasks(data?.filter((t) => !group || t.group === group)), [data, group]);
  const byDay = useMemo(
    () => groupByDay(expandForRange(dated, new Date(from.getTime()), new Date(to.getTime()))),
    [dated, from.getTime(), to.getTime()] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tasksOn = (d: Date) => tasksOnDay(byDay, d);

  const step = (by: 1 | -1) => setDay(view === "week" ? addDays(day, 7 * by) : addMonths(day, by));
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isTyping(e.target) || isBusy()) return;
    const shown = ({ m: "month", w: "week", a: "agenda" } as const)[e.key];
    const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    // On the buttons that choose a view, arrows go through those.
    if (by && (view === "agenda" || (e.target instanceof Element && e.target.closest('[role="radiogroup"]')))) return;
    if (!shown && !by && e.key !== "t") return;
    e.preventDefault();
    if (shown) set({ calendarView: shown });
    else if (by) step(by);
    else setDay(today);
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const sensors = useDragSensors({
    enterOpens: true,
    keys: jump((over, code) => {
      const at = over ? fromDayKey(over) : dragged?.due;
      return at && dayKey(DAY_KEYS[code](at));
    }),
  });
  function onDragEnd({ over }: DragEndEvent) {
    const task = dragged;
    setDragged(null);
    if (!task || !over) return;
    const target = fromDayKey(String(over.id));
    if (sameDay(target, task.due)) return;
    taskActions.update(task.id, { dueAt: atTimeOf(target, task.due).toISOString() });
    toast(`Moved to ${fmt.weekdayDay(target)}`, {
      description: task.title,
      action: { label: "Undo", onClick: () => taskActions.update(task.id, { dueAt: task.dueAt }) },
    });
  }

  const title =
    view === "month" ? (
      <>
        {fmt.month(day)} <span className="text-ink-3">{fmt.year(day)}</span>
      </>
    ) : view === "week" ? (
      rangeLabel(week[0], week[6])
    ) : (
      "Agenda"
    );

  return (
    <Screen
      title="Calendar"
      quiet
      width={view === "agenda" ? "narrow" : "full"}
      className={clsx(
        view !== "agenda" && "lg:flex lg:h-[calc(100%-var(--topbar))] lg:flex-col lg:pb-[calc(var(--tabbar)+0.75rem)]",
        view === "month" && "lg:min-h-[43rem]"
      )}
      actions={
        <Segmented
          label="View"
          value={view}
          onChange={(calendarView) => set({ calendarView })}
          options={[
            { value: "month", label: "Month" },
            { value: "week", label: "Week" },
            { value: "agenda", label: "Agenda" },
          ]}
        />
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 aria-live="polite" className="text-[1.75rem] leading-tight tracking-[-0.035em] sm:text-[2.125rem]">
          {title}
        </h1>
        {view !== "agenda" && (
          <div className="flex items-center">
            <IconButton label={view === "week" ? "Previous week" : "Previous month"} onClick={() => step(-1)}>
              <ChevronLeft />
            </IconButton>
            <Button size="sm" variant="ghost" onClick={() => setDay(today)}>
              Today
            </Button>
            <IconButton label={view === "week" ? "Next week" : "Next month"} onClick={() => step(1)}>
              <ChevronRight />
            </IconButton>
          </div>
        )}
        {filter.classes.length > 0 && (
          <div className="sm:ml-auto">
            <ClassFilter {...filter} />
          </div>
        )}
      </div>

      {!data && error ? (
        <Failed error={error} what="your tasks" retry={() => void refetch()} />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={(args) => {
            const hit = pointerWithin(args);
            return hit.length ? hit : rectIntersection(args);
          }}
          accessibility={spoken(
            () => dragged?.title ?? "The task",
            (id) => fmt.full(fromDayKey(String(id)))
          )}
          onDragStart={({ active }) => setDragged(active.data.current?.task ?? null)}
          onDragCancel={() => setDragged(null)}
          onDragEnd={(e) => void onDragEnd(e)}
        >
          <div
            className="contents"
            onTouchStart={(e) => {
              swipe.current = e.touches.length > 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }}
            onTouchEnd={(e) => {
              const start = swipe.current;
              const end = e.changedTouches[0];
              if (!start || dragged || view === "agenda") return;
              const x = end.clientX - start.x;
              if (Math.abs(x) > 56 && Math.abs(x) > 1.6 * Math.abs(end.clientY - start.y)) step(x < 0 ? 1 : -1);
            }}
          >
            {view === "month" && (
              <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_19.5rem] lg:gap-9">
                <Month day={day} today={today} tasksOn={tasksOn} onPick={setDay} group={group} />
                <DayPanel day={day} tasks={tasksOn(day)} group={group} loading={!data} />
              </div>
            )}
            {view === "week" && <Week day={day} today={today} tasksOn={tasksOn} group={group} />}
            {view === "agenda" && (
              <Agenda
                today={today}
                overdue={dated.filter((t) => !t.done && t.due < today)}
                byDay={byDay}
                group={group}
                until={to}
                onMore={ahead < 12 ? () => setAhead(ahead + 5) : undefined}
              />
            )}
          </div>
          <DragOverlay dropAnimation={null}>{dragged && <PillFace task={dragged} tall lifted />}</DragOverlay>
        </DndContext>
      )}
    </Screen>
  );
}

/** Everything on the chosen day, next to the month. */
function DayPanel({ day, tasks, group, loading }: { day: Date; tasks: CalendarTask[]; group: string | null; loading: boolean }) {
  const open = tasks.filter((t) => !t.done).length;
  return (
    <section aria-label={fmt.full(day)} className="flex min-h-0 flex-col max-lg:mt-8 lg:-mr-2.5 lg:pr-2.5">
      <h2 className="text-xl">{dayName(day)}</h2>
      <p className="mt-0.5 mb-4 text-sm text-ink-2">
        {Math.abs(daysFromToday(day)) <= 1 ? fmt.full(day) : fmt.dayYear(day)}
        {open > 0 && `, ${open} open`}
      </p>
      <QuickAdd key={dayKey(day)} day={day} group={group} />
      <div className="mt-3 min-h-0 flex-1 overflow-x-clip lg:no-scrollbar lg:overflow-y-auto lg:px-2.5 lg:-mx-2.5">
        {tasks.length > 0 ? (
          <DayTasks tasks={tasks} />
        ) : (
          !loading && <p className="py-3 text-sm text-ink-3">Nothing planned.</p>
        )}
      </div>
    </section>
  );
}

function Agenda({
  today,
  overdue,
  byDay,
  group,
  until,
  onMore,
}: {
  today: Date;
  overdue: CalendarTask[];
  byDay: Map<string, CalendarTask[]>;
  group: string | null;
  until: Date;
  onMore?: () => void;
}) {
  const days = [...byDay.keys()].sort();
  if (!days.includes(dayKey(today))) days.unshift(dayKey(today));
  return (
    <div className="space-y-6">
      {overdue.length > 0 && (
        <section>
          <h2 className="border-b border-line py-2 text-[0.9375rem] text-danger">{plural(overdue.length, "task")} overdue</h2>
          <DayTasks tasks={overdue} className="mt-1" />
        </section>
      )}
      {days.map((key) => {
        const day = fromDayKey(key);
        return <DaySection key={key} day={day} tasks={byDay.get(key) ?? []} onAdd={() => addOn(day, group)} />;
      })}
      {byDay.size === 0 && <Empty title="Nothing ahead">Tasks with a date show up here, day by day.</Empty>}
      <p className="flex items-center gap-3 pt-2 text-sm text-ink-3">
        Until {fmt.dayYear(until)}
        {onMore && (
          <Button size="sm" onClick={onMore}>
            Look further ahead
          </Button>
        )}
      </p>
    </div>
  );
}
