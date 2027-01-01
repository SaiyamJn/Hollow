"use client";

import clsx from "clsx";
import { Minimize2 } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { IconButton } from "@/components/ui/Button";
import { currentNotebook, openJournal } from "@/features/library/actions";
import { SectionPicker } from "@/features/library/SectionPicker";
import { warnBeforeLosing } from "@/lib/drafts";
import { isTyping, shortcutFor, type ShortcutId } from "@/lib/keybinds";
import { go } from "@/lib/nav";
import { part } from "@/lib/part";
import { mapPath, type Route } from "@/lib/routes";
import { useTheme } from "@/lib/theme";
import { useUi } from "@/stores/ui";
import { DialogGuard } from "./Crash";
import { Reminders } from "./Reminders";
import { Sidebar } from "./Sidebar";
import { TabBar } from "./TabBar";
import { useLiveSync } from "./useLiveSync";

const SearchDialog = part(() => import("./Search"));
const TaskDialog = part(() => import("@/features/tasks/TaskDialog"));

const shortcuts: Record<ShortcutId, () => void> = {
  palette: () => useUi.getState().set({ searchOpen: !useUi.getState().searchOpen }),
  home: () => go("/"),
  notebooks: () => go("/notebooks"),
  quickNotes: () => go("/quick-notes"),
  tasks: () => go("/tasks"),
  graph: () => {
    const notebook = currentNotebook();
    go(notebook ? mapPath(notebook.id) : "/notebooks");
  },
  daily: () => void openJournal(),
  settings: () => go("/settings"),
  focus: () => useUi.getState().set({ focusMode: !useUi.getState().focusMode }),
  theme: () => useTheme.getState().setMode(useTheme.getState().dark ? "light" : "dark"),
};

function useShortcuts() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || document.body.dataset.recordingKeybind) return;
      if (e.key === "Escape") {
        // Dialogs and menus have already claimed the key by now.
        if (!useUi.getState().focusMode) return;
        useUi.getState().set({ focusMode: false });
        return e.preventDefault();
      }
      const id = shortcutFor(e);
      if (!id) return;
      // Plain keys belong to whoever is typing.
      if (isTyping(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) return;
      // With text selected, the same keys make it a link.
      if (id === "palette" && isTyping(e.target) && !getSelection()?.isCollapsed) return;
      if (id !== "palette" && document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      shortcuts[id]();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** The frame around every screen. */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { sidebarOpen, focusMode, searchOpen, taskDialog, set } = useUi();
  useLiveSync();
  useShortcuts();
  useEffect(() => {
    window.addEventListener("beforeunload", warnBeforeLosing);
    return () => window.removeEventListener("beforeunload", warnBeforeLosing);
  }, []);

  // Focus mode belongs to the page it was turned on for.
  useEffect(() => () => useUi.getState().set({ focusMode: false }), [route.params.pageId]);

  const framed = !focusMode;
  return (
    <div
      className={clsx(
        "flex h-dvh print:block print:h-auto",
        // On large tablets the phone's own bars lie over the frame.
        framed && "lg:pt-[var(--inset-top)] lg:pb-[var(--inset-bottom)]",
      )}
    >
      <a
        href="#content"
        className="sr-only z-50 rounded-control bg-ink px-4 py-2 text-sm text-opening focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {framed && sidebarOpen && (
        <div className="hidden lg:flex print:hidden">
          <Sidebar route={route} />
        </div>
      )}
      <div className={clsx("min-w-0 flex-1", framed && "lg:p-2.5", framed && sidebarOpen && "lg:pl-0")}>
        <main
          id="content"
          tabIndex={-1}
          className={clsx(
            "relative h-full overflow-hidden bg-opening outline-none print:overflow-visible print:rounded-none! print:bg-white print:shadow-none!",
            framed && "lg:rounded-opening lg:shadow-carve lg:[--inset-top:0px]",
          )}
        >
          {children}
          {/* The inner edge catches the light above whatever scrolls. */}
          {framed && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 z-30 rounded-opening shadow-carve max-lg:hidden print:hidden"
            />
          )}
        </main>
      </div>

      {focusMode ? (
        <IconButton
          label="Leave focus mode"
          onClick={() => set({ focusMode: false })}
          className="fixed! right-5 bottom-5 z-40 bg-raised! opacity-40 shadow-lift transition-opacity hover:opacity-100 focus-visible:opacity-100 print:hidden"
        >
          <Minimize2 />
        </IconButton>
      ) : (
        <TabBar route={route} />
      )}

      {searchOpen && (
        <DialogGuard close={() => set({ searchOpen: false })}>
          <SearchDialog />
        </DialogGuard>
      )}
      {taskDialog && (
        <DialogGuard close={() => set({ taskDialog: null })}>
          <TaskDialog />
        </DialogGuard>
      )}
      <SectionPicker />
      <Reminders />
    </div>
  );
}
