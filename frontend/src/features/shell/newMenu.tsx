import { BookPlus, CalendarHeart, FilePlus2, ListChecks, SquareCheck, StickyNote } from "lucide-react";
import type { MenuEntry } from "@/components/ui/Menu";
import { newNotebook, newPageAnywhere, openJournal } from "@/features/library/actions";
import { comboKeys, type KeyCombo, type ShortcutId } from "@/lib/keybinds";
import { go } from "@/lib/nav";
import { useUi } from "@/stores/ui";

export const newTask = () => useUi.getState().set({ taskDialog: { draft: {} } });
export const newNote = () => go("/quick-notes?action=new-note");
export const newList = () => go("/quick-notes?action=new-list");

/** Everything that can be created, from anywhere. */
export const newMenu = (binds: Record<ShortcutId, KeyCombo>): MenuEntry[] => {
  const hint = (id: ShortcutId) => comboKeys(binds[id]).join(" ");
  return [
    { label: "Task", icon: <SquareCheck />, hint: hint("newTask"), onSelect: newTask },
    { label: "Quick note", icon: <StickyNote />, hint: hint("newNote"), onSelect: newNote },
    { label: "Checklist", icon: <ListChecks />, hint: hint("newList"), onSelect: newList },
    "line",
    { label: "Page", icon: <FilePlus2 />, hint: hint("newPage"), onSelect: () => void newPageAnywhere() },
    { label: "Today’s journal", icon: <CalendarHeart />, hint: hint("daily"), onSelect: () => void openJournal() },
    { label: "Notebook", icon: <BookPlus />, onSelect: () => void newNotebook() },
  ];
};
