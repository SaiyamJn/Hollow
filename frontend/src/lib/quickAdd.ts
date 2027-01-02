import { addDays, startOfDay } from "./dates";
import { FOCUS } from "./focus";
import type { NewTask, TaskClasses } from "./types";

// What can be typed along with a task, so adding one takes one line:
//   Call Ravi #phone @kitchen !now >friday *

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function day(word: string, now: Date): Date | null {
  const today = startOfDay(now);
  if (word === "today" || word === "tod") return today;
  if (word === "tomorrow" || word === "tom" || word === "tmr") return addDays(today, 1);
  const weekday = word.length >= 3 ? DAYS.findIndex((d) => d.startsWith(word)) : -1;
  // "Friday" on a Friday is the next one.
  if (weekday >= 0) return addDays(today, (weekday - today.getDay() + 7) % 7 || 7);
  const inDays = /^(\d{1,3})d$/.exec(word);
  return inDays ? addDays(today, Number(inDays[1])) : null;
}

const starts = (name: string, word: string) => name.toLowerCase().replace(/\s+/g, "-").startsWith(word);

export interface Parsed {
  title: string;
  fields: Partial<NewTask>;
  /** Labels that don't exist yet. */
  newLabels: string[];
}

/** Words it can't make sense of stay in the title. */
export function parseTask(text: string, { classes, labels }: Pick<TaskClasses, "classes" | "labels">, now: Date): Parsed {
  const fields: Partial<NewTask> = {};
  const newLabels: string[] = [];
  const rest = text.split(/\s+/).filter((word) => {
    const value = word.slice(1).toLowerCase();
    if (word === "*") return !(fields.starred = true);
    if (!value) return true;
    if (word[0] === "#" && !/^\d+$/.test(value)) {
      const known =
        labels.find((l) => starts(l.name, value) && l.name.length === value.length) ?? labels.find((l) => starts(l.name, value));
      if (known) fields.labels = [...new Set([...(fields.labels ?? []), known.id])];
      else newLabels.push(word.slice(1).replace(/-/g, " "));
      return false;
    }
    if (word[0] === "@") {
      const name = classes.find((c) => starts(c, value));
      if (name) fields.group = name;
      return !name;
    }
    if (word[0] === "!") {
      const focus = FOCUS[Number(value) - 1] ?? FOCUS.find((f) => starts(f.label, value));
      if (focus) fields.focus = focus.id;
      return !focus;
    }
    if (word[0] === ">") {
      const due = day(value, now);
      if (due) fields.dueAt = due.toISOString();
      return !due;
    }
    return true;
  });
  return { title: rest.join(" ").trim(), fields, newLabels };
}
