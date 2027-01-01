"use client";

import clsx from "clsx";
import { ChevronRight, Columns3, Grid2x2, List, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { Empty, Failed, Rows } from "@/components/ui/States";
import { Heading, Screen } from "@/features/shell/Screen";
import { addDays, startOfDay } from "@/lib/dates";
import { compareTaskPriority } from "@/lib/focus";
import { useNow } from "@/lib/hooks";
import type { Task } from "@/lib/types";
import { useTasks } from "@/lib/useTasks";
import { useUi } from "@/stores/ui";
import { Boards } from "./Boards";
import { ClassesDialog } from "./ClassesDialog";
import { ClassFilter, useClassFilter } from "./ClassFilter";
import { QuickAdd } from "./QuickAdd";
import { TaskRow } from "./TaskRow";

/** The next round of a repeating task stays out of the way until its day. */
const isWaiting = (t: Task, tomorrow: Date) => !t.done && !!t.repeatRule && !!t.dueAt && new Date(t.dueAt) >= tomorrow;

function groupOpen(tasks: Task[], now: Date): { name: string; tasks: Task[] }[] {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const groups: Record<string, Task[]> = { Starred: [], Overdue: [], Today: [], Upcoming: [], "No date": [] };
  for (const t of tasks) {
    if (t.done || isWaiting(t, tomorrow)) continue;
    const due = t.dueAt ? new Date(t.dueAt) : null;
    const name = t.starred ? "Starred" : !due ? "No date" : due < today ? "Overdue" : due < tomorrow ? "Today" : "Upcoming";
    groups[name].push(t);
  }
  groups.Upcoming.sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
  return Object.entries(groups)
    .filter(([, list]) => list.length)
    .map(([name, list]) => ({ name, tasks: name === "Upcoming" ? list : list.sort(compareTaskPriority) }));
}

export default function Tasks() {
  const now = useNow();
  const { data: tasks, error, refetch } = useTasks();
  const { taskLayout: layout, set } = useUi();
  const filter = useClassFilter();
  const { group } = filter;
  const [managing, setManaging] = useState(false);

  const shown = (tasks ?? []).filter((t) => !group || t.group === group);
  const groups = groupOpen(shown, now);
  const tomorrow = addDays(startOfDay(now), 1);
  const waiting = shown.filter((t) => isWaiting(t, tomorrow));
  const openCount = groups.reduce((n, g) => n + g.tasks.length, 0);
  const done = shown
    .filter((t) => t.done)
    .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt));

  return (
    <Screen
      title="Tasks"
      quiet
      width={layout === "list" ? "narrow" : layout === "matrix" ? "wide" : "full"}
      actions={
        <Segmented
          label="Layout"
          value={layout}
          onChange={(taskLayout) => set({ taskLayout })}
          className="[&>button]:px-2.5"
          options={[
            { value: "list", label: <List size={16} />, title: "List" },
            { value: "matrix", label: <Grid2x2 size={16} />, title: "Matrix" },
            { value: "board", label: <Columns3 size={16} />, title: "Board" },
          ]}
        />
      }
    >
      <Heading sub={tasks && (openCount ? `${openCount} open` : "Nothing open")}>Tasks</Heading>
      <QuickAdd group={group} />

      <div className="mt-4 mb-7">
        <ClassFilter {...filter}>
          <Button size="sm" variant="ghost" icon={<SlidersHorizontal size={14} />} onClick={() => setManaging(true)}>
            {filter.classes.length ? "Edit classes" : "Add classes"}
          </Button>
        </ClassFilter>
      </div>

      {!tasks ? (
        error ? (
          <Failed error={error} what="your tasks" retry={() => void refetch()} />
        ) : (
          <Rows count={6} />
        )
      ) : layout !== "list" ? (
        <Boards layout={layout} tasks={shown.filter((t) => !isWaiting(t, tomorrow))} />
      ) : (
        <div className="space-y-8">
          {!openCount && (
            <Empty title={group ? `Nothing open in ${group}` : tasks.length ? "All done" : "A clear list"}>
              {done.length
                ? "Everything here is finished. Add what comes next above."
                : "Write down what needs doing above and press Enter."}
            </Empty>
          )}
          {groups.map((g) => (
            <Group key={g.name} name={g.name} tasks={g.tasks} hideClass={!!group} />
          ))}
          {waiting.length > 0 && <Group name="Comes back later" tasks={waiting} hideClass={!!group} folded />}
          {done.length > 0 && <Group name="Completed" tasks={done} hideClass={!!group} folded />}
        </div>
      )}
      <ClassesDialog open={managing} onOpenChange={setManaging} />
    </Screen>
  );
}

/** Long lists of finished tasks open a bit at a time. */
const STEP = 40;

function Group({ name, tasks, hideClass, folded }: { name: string; tasks: Task[]; hideClass: boolean; folded?: boolean }) {
  const [open, setOpen] = useState(!folded);
  const [limit, setLimit] = useState(STEP);
  return (
    <section>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={clsx(
            "mb-1 flex w-full items-center gap-2 text-[0.8125rem] font-medium tracking-normal",
            name === "Overdue" ? "text-danger" : "text-ink-2 hover:text-ink"
          )}
        >
          {name}
          <span className="tabular opacity-60">{tasks.length}</span>
          <ChevronRight size={13} className={clsx("opacity-60 transition-transform duration-200", open && "rotate-90")} />
        </button>
      </h2>
      {open && (
        <ul>
          {tasks.slice(0, limit).map((t) => (
            <li key={t.id}>
              <TaskRow task={t} hide={hideClass ? "class" : undefined} />
            </li>
          ))}
        </ul>
      )}
      {open && tasks.length > limit && (
        <Button size="sm" variant="ghost" onClick={() => setLimit(limit + STEP * 2)} className="mt-1">
          Show more
        </Button>
      )}
    </section>
  );
}
