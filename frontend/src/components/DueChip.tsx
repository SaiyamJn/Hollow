import clsx from "clsx";
import { formatDueLabel } from "./DateTimePicker";

function classifyDue(iso: string): "overdue" | "today" | "upcoming" {
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return "upcoming";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  if (due < start) return "overdue";
  if (due < end) return "today";
  return "upcoming";
}

/** Due date, colored by urgency. */
export function DueChip({
  dueAt,
  repeat,
}: {
  dueAt: string;
  /** Repeat summary, shown after the date. */
  repeat?: string;
}) {
  const kind = classifyDue(dueAt);
  return (
    <span
      className={clsx(
        "text-xs",
        kind === "overdue" ? "text-danger" : kind === "today" ? "text-accent" : "text-secondary"
      )}
    >
      {kind === "overdue" && "Overdue · "}
      {formatDueLabel(dueAt)}
      {repeat && ` · ${repeat}`}
    </span>
  );
}
