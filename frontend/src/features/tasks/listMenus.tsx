import { Palette, Pencil, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { askText, confirm } from "@/components/ui/ask";
import type { MenuEntry } from "@/components/ui/Menu";
import { deleteTaskClass, errorText, renameTaskClass, saveTaskClasses } from "@/lib/api";
import { go } from "@/lib/nav";
import { keys, queryClient } from "@/lib/query";
import { classColor, COLORS, labelActions, listActions } from "@/lib/taskSetup";
import type { Label, TaskClasses } from "@/lib/types";
import { Dot, viewPath } from "./views";

export const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.classes }),
    queryClient.invalidateQueries({ queryKey: keys.tasks }),
  ]);

/** Order and default of the classes. Throws when it can't be saved, after saying so. */
export async function saveClasses(classes: string[], defaultClass?: string) {
  try {
    const saved = await saveTaskClasses(classes, defaultClass);
    queryClient.setQueryData<TaskClasses>(keys.classes, (old) => old && { ...old, ...saved });
  } catch (err) {
    toast.error(errorText(err));
    throw err;
  }
}

export async function newClass(classes: string[]) {
  const name = await askText({ title: "New class", label: "Name", placeholder: "Work", action: "Add" });
  if (!name) return;
  const same = classes.find((c) => c.toLowerCase() === name.toLowerCase());
  if (!same) await saveClasses([...classes, name]);
  go(viewPath(`class:${same ?? name}`));
}

export async function newLabel() {
  const name = await askText({ title: "New label", label: "Name", placeholder: "Waiting", action: "Add" });
  return name ? labelActions.add(name) : undefined;
}

const colorEntry = (value: string, onPick: (color: string) => void): MenuEntry => ({
  label: "Colour",
  icon: <Palette />,
  items: COLORS.map((color) => ({
    label: color[0].toUpperCase() + color.slice(1),
    icon: <Dot color={color} />,
    checked: color === value,
    onSelect: () => onPick(color),
  })),
});

export function classMenu(name: string, setup: TaskClasses): MenuEntry[] {
  const { classes, defaultClass } = setup;
  return [
    {
      label: "Rename…",
      icon: <Pencil />,
      onSelect: () =>
        void askText({
          title: "Rename class",
          label: "Name",
          initial: name,
          action: "Save",
          submit: (next) => (next === name ? Promise.resolve() : renameTaskClass(name, next)),
        }).then(async (next) => {
          if (!next || next === name) return;
          await refresh();
          if (new URLSearchParams(location.search).get("list") === `class:${name}`)
            go(viewPath(`class:${next}`), { replace: true });
        }),
    },
    colorEntry(classColor(setup, name), (color) => listActions.color(name, color)),
    {
      label: defaultClass === name ? "Stop using it for new tasks" : "Use it for new tasks",
      icon: <Star />,
      onSelect: () => void saveClasses(classes, defaultClass === name ? "" : name).catch(() => undefined),
    },
    "line",
    {
      label: "Delete",
      icon: <Trash2 />,
      danger: true,
      onSelect: () =>
        void confirm({
          title: `Delete the class “${name}”?`,
          description: "Its tasks stay, without a class.",
          action: "Delete",
          danger: true,
        }).then(async (yes) => {
          if (!yes) return;
          await deleteTaskClass(name).catch((err) => toast.error(errorText(err)));
          await refresh();
        }),
    },
  ];
}

export const labelMenu = ({ id, name, color }: Label): MenuEntry[] => [
  {
    label: "Rename…",
    icon: <Pencil />,
    onSelect: () =>
      void askText({ title: "Rename label", label: "Name", initial: name, action: "Save" }).then(
        (next) => next && labelActions.edit(id, { name: next }),
      ),
  },
  colorEntry(color, (color) => labelActions.edit(id, { color })),
  "line",
  {
    label: "Delete",
    icon: <Trash2 />,
    danger: true,
    onSelect: () =>
      void confirm({
        title: `Delete the label “${name}”?`,
        description: "It comes off every task that has it.",
        action: "Delete",
        danger: true,
      }).then((yes) => yes && labelActions.remove(id)),
  },
];
