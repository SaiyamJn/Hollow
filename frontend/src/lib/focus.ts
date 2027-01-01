import type { Task, TaskFocus } from "./types";

/** Important × urgent, in the app's own words. Ids are stored on the server. */
export const FOCUS: { id: Exclude<TaskFocus, "none">; label: string; hint: string }[] = [
  { id: "critical", label: "Now", hint: "Important and urgent" },
  { id: "steady", label: "Anchor", hint: "Important, not urgent" },
  { id: "swift", label: "Nudge", hint: "Urgent, not important" },
  { id: "quiet", label: "Later", hint: "Neither, whenever" },
];

export const focusColor = (focus: TaskFocus | undefined) =>
  focus && focus !== "none" ? `var(--focus-${focus})` : undefined;
export const focusLabel = (focus: TaskFocus | undefined) => FOCUS.find((f) => f.id === focus)?.label;

const RANK: Record<TaskFocus, number> = { critical: 4, steady: 3, swift: 2, quiet: 1, none: 0 };
const time = (iso: string | null | undefined, missing: number) => (iso ? new Date(iso).getTime() : missing);

/** Open first, then starred, then focus, then soonest due, then newest. */
export function compareTaskPriority(a: Task, b: Task): number {
  return (
    Number(a.done) - Number(b.done) ||
    Number(b.starred) - Number(a.starred) ||
    (RANK[b.focus] ?? 0) - (RANK[a.focus] ?? 0) ||
    Math.sign(time(a.dueAt, 8.64e15) - time(b.dueAt, 8.64e15)) ||
    time(b.createdAt, 0) - time(a.createdAt, 0)
  );
}
