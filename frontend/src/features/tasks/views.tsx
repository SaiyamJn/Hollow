import { CalendarRange, CircleCheckBig, Inbox, Star, Sun, Tag } from "lucide-react";
import type { ReactNode } from "react";
import { addDays, dayKey, fmt, startOfDay } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { useQueryParam } from "@/lib/nav";
import { classColor } from "@/lib/taskSetup";
import type { NewTask, Task } from "@/lib/types";
import { useTaskClasses, useTasks } from "@/lib/useTasks";

/** One way to look at the tasks: a smart list, a class or a label. */
export interface View {
  /** What is in the address. Empty for all tasks. */
  id: string;
  name: string;
  icon: ReactNode;
  kind: "smart" | "class" | "label";
  has: (t: Task) => boolean;
  /** What a task added here starts with, so it shows up here. */
  preset: Partial<NewTask>;
  sub?: string;
  empty: string;
}

export const viewPath = (id: string) => (id ? `/tasks?list=${encodeURIComponent(id)}` : "/tasks");

/** A class or a label, in its colour. */
export const Dot = ({ color, round }: { color?: string; round?: boolean }) => (
  <span
    aria-hidden
    data-color={color}
    className={`size-2.5 shrink-0 bg-(--shade,var(--ink-3)) ${round ? "rounded-full" : "rounded-[3px]"}`}
  />
);

export const isForToday = (t: Task, now: Date) =>
  t.myDay === dayKey(now) || (!!t.dueAt && new Date(t.dueAt) < addDays(startOfDay(now), 1));

export function useTaskViews() {
  const now = useNow();
  const { data: tasks } = useTasks();
  const setup = useTaskClasses();
  const wanted = useQueryParam("list") ?? "";
  const today = startOfDay(now);

  const smart: View[] = [
    {
      id: "my-day",
      name: "My Day",
      icon: <Sun />,
      kind: "smart",
      has: (t) => isForToday(t, now) || (t.done && !!t.completedAt && new Date(t.completedAt) >= today),
      preset: { myDay: dayKey(now) },
      sub: fmt.full(now),
      empty: "Pick what today is about. Tasks due today are here already.",
    },
    {
      id: "important",
      name: "Important",
      icon: <Star />,
      kind: "smart",
      has: (t) => t.starred,
      preset: { starred: true },
      empty: "Star a task to keep it in sight.",
    },
    {
      id: "planned",
      name: "Planned",
      icon: <CalendarRange />,
      kind: "smart",
      has: (t) => !!t.dueAt,
      preset: { dueAt: today.toISOString() },
      empty: "Tasks with a date gather here.",
    },
    {
      id: "",
      name: "All tasks",
      icon: <Inbox />,
      kind: "smart",
      has: () => true,
      preset: {},
      empty: "Write down what needs doing above and press Enter.",
    },
    {
      id: "completed",
      name: "Completed",
      icon: <CircleCheckBig />,
      kind: "smart",
      has: (t) => t.done,
      preset: {},
      empty: "What you finish gathers here.",
    },
  ];
  const classes = setup.classes.map<View>((name) => ({
    id: `class:${name}`,
    name,
    icon: <Dot color={classColor(setup, name)} />,
    kind: "class",
    has: (t) => t.group === name,
    preset: { group: name },
    empty: "Nothing here yet. Add the first task above.",
  }));
  const labels = setup.labels.map<View>((l) => ({
    id: `label:${l.id}`,
    name: l.name,
    icon: <Tag data-color={l.color} className="text-(--shade)" />,
    kind: "label",
    has: (t) => t.labels.includes(l.id),
    preset: { labels: [l.id] },
    empty: "No task has this label yet.",
  }));

  const views = [...smart, ...classes, ...labels];
  // A class that was renamed or deleted elsewhere leaves you with all tasks.
  const view = views.find((v) => v.id === wanted) ?? smart[3];
  const open = (tasks ?? []).filter((t) => !t.done);
  const count = (v: View) => (v.id === "completed" ? 0 : open.filter(v.has).length);
  return { now, tasks, setup, smart, classes, labels, view, count };
}
