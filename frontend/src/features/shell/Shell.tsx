"use client";

import clsx from "clsx";
import { Minimize2 } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { IconButton } from "@/components/ui/Button";
import { newPageAnywhere, openJournal } from "@/features/library/actions";
import { SectionPicker } from "@/features/library/SectionPicker";
import { warnBeforeLosing } from "@/lib/drafts";
import { editorNeedsEscape, isBusy, isTyping, shortcutFor, type ShortcutId } from "@/lib/keybinds";
import { useMedia } from "@/lib/hooks";
import { go } from "@/lib/nav";
import { part } from "@/lib/part";
import { matchRoute, notebookPath, type Route } from "@/lib/routes";
import { useTheme } from "@/lib/theme";
import { useUi } from "@/stores/ui";
import { DialogGuard } from "./Crash";
import { Dock } from "./Dock";
import { newList, newNote, newTask } from "./newMenu";
import { Reminders } from "./Reminders";
import { Sidebar } from "./Sidebar";
import { useLiveSync } from "./useLiveSync";

const SearchDialog = part(() => import("./Search"));
const TaskDialog = part(() => import("@/features/tasks/TaskDialog"));
const Help = part(() => import("./Help"));

/** Out of focus mode, or one level up in the notebooks. */
function back() {
  const { focusMode, set } = useUi.getState();
  if (focusMode) return set({ focusMode: false });
  const route = matchRoute(location.pathname);
  if (route?.screen === "page") go(notebookPath(route.params.notebookId!));
  else if (route?.screen === "notebook") go("/notebooks");
}

const shortcuts: Record<ShortcutId, () => void> = {
  palette: () => useUi.getState().set({ searchOpen: !useUi.getState().searchOpen }),
  home: () => go("/"),
  notebooks: () => go("/notebooks"),
  quickNotes: () => go("/quick-notes"),
  tasks: () => go("/tasks"),
  calendar: () => go("/calendar"),
  daily: () => void openJournal(),
  settings: () => go("/settings"),
  focus: () => useUi.getState().set({ focusMode: !useUi.getState().focusMode }),
  theme: () => useTheme.getState().setMode(useTheme.getState().dark ? "light" : "dark"),
  escape: back,
  create: () => useUi.getState().set({ createOpen: true }),
  newTask,
  newNote,
  newList,
  newPage: () => void newPageAnywhere(),
  sidebar: () => useUi.getState().set({ sidebarOpen: !useUi.getState().sidebarOpen }),
  help: () => useUi.getState().set({ helpOpen: true }),
};

function useShortcuts() {
  useEffect(() => {
    // Asked before the editor hears it, because by then its menu is gone.
    let leaving = false;
    function before(e: KeyboardEvent) {
      leaving = e.key === "Escape" && e.target instanceof Element && !!e.target.closest(".bn-editor") && !editorNeedsEscape();
    }
    function onKey(e: KeyboardEvent) {
      if ((e.defaultPrevented && !leaving) || document.body.dataset.recordingKeybind) return;
      const id = shortcutFor(e) ?? (e.key === "/" ? "palette" : null);
      if (!id) return;
      if (id === "escape") {
        // Dialogs and menus claim the key for themselves.
        if (isBusy()) return;
        // Out of a field first. The page itself is not one: leaving it saves it.
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return e.target.blur();
        // The phone's back button asks with an Esc of its own, and knows the way back better.
        if (e.isTrusted) return back();
        if (useUi.getState().focusMode) {
          e.preventDefault();
          back();
        }
        return;
      }
      // Plain keys belong to whoever is typing.
      if (isTyping(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) return;
      // With text selected, the same keys make it a link.
      if (id === "palette" && isTyping(e.target) && !getSelection()?.isCollapsed) return;
      if (isBusy() && !(id === "palette" && useUi.getState().searchOpen)) return;
      e.preventDefault();
      shortcuts[id]();
    }
    window.addEventListener("keydown", before, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", before, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}

/** The frame around every screen. */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { sidebarOpen, focusMode, searchOpen, helpOpen, taskDialog, set } = useUi();
  // Beside the list there is room for the task that is open.
  const beside = useMedia("(min-width: 64rem)") && route.screen === "tasks" && !!taskDialog && "task" in taskDialog;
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
        "flex h-dvh glowing print:block print:h-auto",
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
      <div className={clsx("relative min-w-0 flex-1", framed && "lg:p-2.5", framed && sidebarOpen && "lg:pl-0")}>
        <main
          id="content"
          tabIndex={-1}
          className={clsx(
            "relative h-full overflow-hidden bg-opening outline-none glowing print:overflow-visible print:rounded-none! print:bg-white print:shadow-none!",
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
        {framed && (
          <div className="absolute inset-0 pointer-events-none lg:inset-2.5">
            <Dock route={route} />
          </div>
        )}
      </div>

      {focusMode && (
        <IconButton
          label="Leave focus mode"
          onClick={() => set({ focusMode: false })}
          className="fixed! right-5 bottom-5 z-40 bg-raised! opacity-40 shadow-lift transition-opacity hover:opacity-100 focus-visible:opacity-100 print:hidden"
        >
          <Minimize2 />
        </IconButton>
      )}

      {searchOpen && (
        <DialogGuard close={() => set({ searchOpen: false })}>
          <SearchDialog />
        </DialogGuard>
      )}
      {helpOpen && (
        <DialogGuard close={() => set({ helpOpen: false })}>
          <Help />
        </DialogGuard>
      )}
      {taskDialog && !beside && (
        <DialogGuard close={() => set({ taskDialog: null })}>
          <TaskDialog />
        </DialogGuard>
      )}
      <SectionPicker />
      <Reminders />
    </div>
  );
}
