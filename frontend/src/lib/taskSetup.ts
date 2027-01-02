import { toast } from "sonner";
import { errorText, saveTaskSetup } from "./api";
import { keys, queryClient } from "./query";
import type { Column, Named, TaskClasses, TaskSetup } from "./types";
import { uuid } from "./uuid";

/** Colours for classes, labels and notes, in the order they are handed out. */
export const COLORS = ["green", "blue", "purple", "orange", "teal", "pink", "yellow", "red"] as const;

const current = () => queryClient.getQueryData<TaskClasses>(keys.classes);
const newId = () => uuid().slice(0, 8);

/** One after the other, so an older arrangement can't land last. */
let queue: Promise<unknown> = Promise.resolve();

/** Shows at once, and goes back when it can't be saved. */
async function save(patch: Partial<TaskSetup>) {
  const before = current();
  if (!before) return void toast("Your lists are still loading. Try again in a moment.");
  queryClient.setQueryData<TaskClasses>(keys.classes, { ...before, ...patch });
  try {
    const sent = queue.then(() => saveTaskSetup(patch));
    queue = sent.catch(() => undefined);
    await sent;
  } catch (err) {
    queryClient.setQueryData(keys.classes, before);
    toast.error("That change wasn’t saved", { description: errorText(err) });
  }
}

const shift = <T>(list: T[], at: number, by: number) => {
  const next = [...list];
  next.splice(at + by, 0, ...next.splice(at, 1));
  return next;
};

export const columnActions = {
  add: (name: string) => void save({ columns: [...(current()?.columns ?? []), { id: newId(), name }] }),
  edit: (id: string, patch: Partial<Column>) =>
    void save({ columns: (current()?.columns ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }),
  move: (id: string, by: 1 | -1) => {
    const columns = current()?.columns ?? [];
    void save({
      columns: shift(
        columns,
        columns.findIndex((c) => c.id === id),
        by,
      ),
    });
  },
  /** Its cards go to the first column. */
  remove: (id: string) => void save({ columns: (current()?.columns ?? []).filter((c) => c.id !== id) }),
};

export const labelActions = {
  /** Gives back the id to put on a task. A name that is taken stands for the label that has it. */
  add: (name: string) => {
    const labels = current()?.labels ?? [];
    const same = labels.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (same) return same.id;
    const id = newId();
    void save({ labels: [...labels, { id, name, color: COLORS[labels.length % COLORS.length] }] });
    return id;
  },
  edit: (id: string, patch: { name?: string; color?: string }) =>
    void save({ labels: (current()?.labels ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) }),
  remove: (id: string) => void save({ labels: (current()?.labels ?? []).filter((l) => l.id !== id) }),
};

const editList = (name: string, patch: { color?: string; sections?: Named[] }) => {
  const lists = current()?.lists ?? {};
  void save({ lists: { ...lists, [name]: { ...lists[name], ...patch } } });
};
const sectionsOf = (list: string) => current()?.lists[list]?.sections ?? [];

export const listActions = {
  color: (name: string, color: string) => editList(name, { color }),
  addSection: (list: string, name: string) => editList(list, { sections: [...sectionsOf(list), { id: newId(), name }] }),
  renameSection: (list: string, id: string, name: string) =>
    editList(list, { sections: sectionsOf(list).map((s) => (s.id === id ? { id, name } : s)) }),
  moveSection: (list: string, id: string, by: 1 | -1) => {
    const sections = sectionsOf(list);
    editList(list, {
      sections: shift(
        sections,
        sections.findIndex((s) => s.id === id),
        by,
      ),
    });
  },
  /** Its tasks stay in the class. */
  removeSection: (list: string, id: string) => editList(list, { sections: sectionsOf(list).filter((s) => s.id !== id) }),
};

export const classColor = ({ classes, lists }: TaskClasses, name: string) =>
  lists[name]?.color ?? COLORS[Math.max(0, classes.indexOf(name)) % COLORS.length];
