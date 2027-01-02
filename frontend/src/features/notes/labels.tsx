"use client";

import { Plus, Tag } from "lucide-react";
import { toast } from "sonner";
import { askText } from "@/components/ui/ask";
import { Menu, type MenuEntry } from "@/components/ui/Menu";
import { editNote } from "@/lib/notes";
import { keys, queryClient } from "@/lib/query";
import type { QuickNote } from "@/lib/types";

/** Every label some note has, by name. They live as long as a note uses them. */
export const allLabels = (notes: QuickNote[] | undefined) =>
  [...new Set((notes ?? []).flatMap((n) => n.labels))].sort((a, b) => a.localeCompare(b));

const askLabel = (initial?: string) =>
  askText({
    title: initial ? "Rename label" : "New label",
    label: "Name",
    placeholder: "Recipes",
    initial,
    action: initial ? "Save" : "Add",
  }).then((name) => name?.trim().slice(0, 40));

export function labelEntries(value: string[], onChange: (labels: string[]) => void): MenuEntry[] {
  const all = [...new Set([...allLabels(queryClient.getQueryData(keys.notes)), ...value])];
  return [
    ...all.map((name) => {
      const on = value.includes(name);
      return {
        label: name,
        icon: <Tag />,
        checked: on,
        stay: true,
        onSelect: () => onChange(on ? value.filter((l) => l !== name) : [...value, name]),
      };
    }),
    all.length > 0 && ("line" as const),
    {
      label: "New label…",
      icon: <Plus />,
      onSelect: () => void askLabel().then((name) => name && onChange([...new Set([...value, name])])),
    },
  ];
}

export function LabelField({ value, onChange }: { value: string[]; onChange: (labels: string[]) => void }) {
  return (
    <Menu
      align="start"
      label="Labels"
      items={labelEntries(value, onChange)}
      trigger={
        <button
          type="button"
          aria-label="Labels"
          className="flex min-h-8 max-w-full flex-wrap items-center gap-1 rounded-full px-1 text-[0.75rem] text-ink-2 hover:text-ink"
        >
          {value.length ? (
            value.map((name) => (
              <span key={name} className="max-w-full truncate rounded-full bg-well-strong px-2.5 py-0.5 font-medium">
                {name}
              </span>
            ))
          ) : (
            <span className="flex items-center gap-1.5 px-1.5">
              <Tag size={15} /> Label
            </span>
          )}
        </button>
      }
    />
  );
}

/** Renaming or deleting a label goes over the notes that have it. */
export const labelMenu = (name: string, notes: QuickNote[]): MenuEntry[] => {
  const mine = notes.filter((n) => n.labels.includes(name));
  const swap = (next?: string) =>
    mine.forEach((n) => editNote(n, { labels: [...new Set(n.labels.flatMap((l) => (l !== name ? l : (next ?? []))))] }));
  return [
    { label: "Rename…", onSelect: () => void askLabel(name).then((next) => next && next !== name && swap(next)) },
    {
      label: "Remove from all notes",
      danger: true,
      onSelect: () => {
        swap();
        toast(`The label “${name}” is gone`, {
          action: { label: "Undo", onClick: () => mine.forEach((n) => editNote(n, { labels: n.labels })) },
        });
      },
    },
  ];
};
