"use client";

import { useDroppable } from "@dnd-kit/core";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { dayKey, fmt, sameDay, weekDays } from "@/lib/dates";
import { useMedia } from "@/lib/hooks";
import type { CalendarTask } from "@/lib/occurrences";
import { addOn, DaySection, Pill } from "./parts";

/** Seven columns side by side, or one day under the other where that is too tight. */
export function Week({
  day,
  today,
  tasksOn,
  group,
}: {
  day: Date;
  today: Date;
  tasksOn: (day: Date) => CalendarTask[];
  group: string | null;
}) {
  const roomy = useMedia("(min-width: 48rem)");
  const days = weekDays(day);
  const key = dayKey(days[0]);
  if (!roomy) {
    return (
      <div key={key} className="animate-fade space-y-4">
        {days.map((d) => (
          <DaySection key={dayKey(d)} day={d} tasks={tasksOn(d)} onAdd={() => addOn(d, group)} />
        ))}
      </div>
    );
  }
  return (
    <div key={key} className="grid min-h-0 flex-1 animate-fade grid-cols-7 gap-1.5 md:min-h-96">
      {days.map((d) => (
        <Column key={dayKey(d)} day={d} isToday={sameDay(d, today)} tasks={tasksOn(d)} onAdd={() => addOn(d, group)} />
      ))}
    </div>
  );
}

function Column({ day, isToday, tasks, onAdd }: { day: Date; isToday: boolean; tasks: CalendarTask[]; onAdd: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey(day) });
  return (
    <section
      ref={setNodeRef}
      aria-label={fmt.full(day)}
      onDoubleClick={onAdd}
      className={clsx(
        "group/day flex min-h-0 min-w-0 flex-col rounded-[14px] bg-well p-1.5 transition-[background-color,box-shadow]",
        isOver && "bg-glow! ring-2 ring-accent ring-inset"
      )}
    >
      <header className="flex items-center gap-2 px-1 pt-1 pb-2.5">
        <span
          className={clsx(
            "grid size-7 place-items-center rounded-[8px] text-sm tabular",
            isToday ? "bg-accent font-medium text-on-accent" : "text-ink"
          )}
        >
          {day.getDate()}
        </span>
        <h2 className="truncate text-xs font-normal tracking-normal text-ink-3">{fmt.weekday(day)}</h2>
        <IconButton
          label={`Add a task for ${fmt.full(day)}`}
          size="sm"
          onClick={onAdd}
          className="ml-auto opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60"
        >
          <Plus />
        </IconButton>
      </header>
      <ul className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto">
        {tasks.map((t) => (
          <Pill key={t.id} task={t} tall />
        ))}
      </ul>
    </section>
  );
}
