import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NewTask, Task } from "@/lib/types";

/** What the app-wide task dialog is showing. */
export type TaskDialogState = { task: Task } | { draft: Partial<NewTask> } | null;

interface UiState {
  sidebarOpen: boolean;
  /** Notebooks and sections folded open in the sidebar. */
  expanded: Record<string, boolean>;
  /** Hides everything but the page being written. */
  focusMode: boolean;
  searchOpen: boolean;
  /** What to look for when search opens. */
  searchFor: string;
  createOpen: boolean;
  helpOpen: boolean;
  taskDialog: TaskDialogState;
  taskLayout: "list" | "matrix" | "board";
  /** What the list is divided by. "auto" is dates, or the sections inside a class. */
  taskGroups: "auto" | "date" | "class" | "focus" | "none";
  /** Rows across the board. */
  taskLanes: "none" | "class" | "focus" | "section";
  noteView: "grid" | "list";
  calendarView: "month" | "week" | "agenda";
  set: (patch: Partial<Omit<UiState, "set" | "toggleExpanded">>) => void;
  toggleExpanded: (id: string, open?: boolean) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      expanded: {},
      focusMode: false,
      searchOpen: false,
      searchFor: "",
      createOpen: false,
      helpOpen: false,
      taskDialog: null,
      taskLayout: "list",
      taskGroups: "auto",
      taskLanes: "none",
      noteView: "grid",
      calendarView: "month",
      set: (patch) => set(patch),
      toggleExpanded: (id, open) => set((s) => ({ expanded: { ...s.expanded, [id]: open ?? !s.expanded[id] } })),
    }),
    { name: "hollow-ui", partialize: ({ sidebarOpen, expanded, taskLayout, taskGroups, taskLanes, noteView, calendarView }) => ({
        sidebarOpen,
        expanded,
        taskLayout,
        taskGroups,
        taskLanes,
        noteView,
        calendarView,
      }),
    }
  )
);
