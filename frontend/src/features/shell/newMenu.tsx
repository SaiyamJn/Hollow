import { BookPlus, CalendarHeart, FilePlus2, ListChecks, SquareCheck, StickyNote } from "lucide-react";
import type { MenuEntry } from "@/components/ui/Menu";
import { newNotebook, newPageAnywhere, openJournal } from "@/features/library/actions";
import { go } from "@/lib/nav";
import { useUi } from "@/stores/ui";

export const newTask = () => useUi.getState().set({ taskDialog: { draft: {} } });

/** Everything that can be created, from anywhere. */
export const newMenu = (): MenuEntry[] => [
  { label: "Task", icon: <SquareCheck />, onSelect: newTask },
  { label: "Quick note", icon: <StickyNote />, onSelect: () => go("/quick-notes?action=new-note") },
  { label: "Checklist", icon: <ListChecks />, onSelect: () => go("/quick-notes?action=new-list") },
  "line",
  { label: "Page", icon: <FilePlus2 />, onSelect: () => void newPageAnywhere() },
  { label: "Today’s journal", icon: <CalendarHeart />, onSelect: () => void openJournal() },
  { label: "Notebook", icon: <BookPlus />, onSelect: () => void newNotebook() },
];
