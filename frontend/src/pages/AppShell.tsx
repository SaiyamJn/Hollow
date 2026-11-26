import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Minimize2, Moon, Search, Settings as SettingsIcon, Sun, LogOut, WifiOff, RefreshCw } from "lucide-react";
import { useTheme } from "../theme/ThemeProvider";
import { useAuthStore } from "../stores/auth";
import { useUnlockStore } from "../stores/unlock";
import { useUiStore } from "../stores/ui";
import { disconnectSocket, getSocket } from "../lib/socket";
import { fetchNotebooks, fetchTasks, logoutAuthSession, openDailyNote, initOfflineSync } from "../lib/api";
import { subscribeOfflineStatus } from "../lib/offlineQueue";
import { dismissTaskNotification, notifyDueTasks } from "../lib/notify";
import { TaskReminderDialog } from "../components/TaskReminderDialog";
import { formatCombo, matchesCombo, useKeybindsStore, type KeybindId } from "../lib/keybinds";
import { Sidebar } from "../components/Sidebar";
import { CommandPalette } from "../components/CommandPalette";
import { QuickCreate } from "../components/QuickCreate";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/ui/button";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** True while a modal/dialog is on screen (checked in capture, before Radix dismisses it). */
function hasOpenDialog() {
  return !!(
    document.querySelector("[data-hollow-dialog]") ||
    document.querySelector('[role="dialog"][data-state="open"]') ||
    document.querySelector('[role="alertdialog"][data-state="open"]') ||
    document.querySelector('[aria-modal="true"]')
  );
}

/** Notebook hierarchy: page/graph → notebook → list. (List does not jump to home.) */
function notebookBackPath(pathname: string): string | null {
  const page = pathname.match(/^\/notebooks\/([^/]+)\/sections\/[^/]+\/pages\/[^/]+/);
  if (page) return `/notebooks/${page[1]}`;
  const graph = pathname.match(/^\/notebooks\/([^/]+)\/graph\/?$/);
  if (graph) return `/notebooks/${graph[1]}`;
  const notebook = pathname.match(/^\/notebooks\/([^/]+)\/?$/);
  if (notebook) return "/notebooks";
  return null;
}

export default function AppShell() {
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const logout = useAuthStore((s) => s.logout);
  const clearUnlocks = useUnlockStore((s) => s.clearAll);
  const focusMode = useUiStore((s) => s.focusMode);
  const setFocusMode = useUiStore((s) => s.setFocusMode);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const binds = useKeybindsStore((s) => s.binds);

  const [offlineInfo, setOfflineInfo] = useState<{ isOnline: boolean; pendingCount: number; isSyncing: boolean }>({
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
    pendingCount: 0,
    isSyncing: false,
  });

  useEffect(() => {
    const unsubSync = initOfflineSync();
    const unsubStatus = subscribeOfflineStatus((count, syncing) => {
      setOfflineInfo((prev) => ({
        ...prev,
        isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
        pendingCount: count,
        isSyncing: syncing,
      }));
    });
    const handleOnline = () => setOfflineInfo((prev) => ({ ...prev, isOnline: true }));
    const handleOffline = () => setOfflineInfo((prev) => ({ ...prev, isOnline: false }));
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      unsubSync();
      unsubStatus();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Don't compete with Home/notebooks on first paint — start task polling after idle.
  const [taskPollReady, setTaskPollReady] = useState(false);
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(() => setTaskPollReady(true), { timeout: 2500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setTaskPollReady(true), 1500);
    return () => window.clearTimeout(t);
  }, []);

  const { data: tasks } = useQuery({
    queryKey: ["tasks"],
    queryFn: fetchTasks,
    enabled: taskPollReady,
    refetchInterval: 60_000,
  });
  useEffect(() => {
    if (!tasks) return;
    notifyDueTasks(tasks);
    const id = window.setInterval(() => notifyDueTasks(tasks), 15_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") notifyDueTasks(tasks);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tasks]);

  // Real-time task synchronization across Web and Mobile
  useEffect(() => {
    const socket = getSocket();
    const onTasksChanged = () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["task-classes"] });
    };
    const onTaskDone = ({ taskId, done }: { taskId: string; done: boolean }) => {
      if (done) {
        dismissTaskNotification(taskId);
      }
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    };

    socket.on("tasks:changed", onTasksChanged);
    socket.on("tasks:done", onTaskDone);

    return () => {
      socket.off("tasks:changed", onTasksChanged);
      socket.off("tasks:done", onTaskDone);
    };
  }, [queryClient]);

  useEffect(() => {
    async function openDaily() {
      try {
        const note = await openDailyNote();
        queryClient.invalidateQueries({ queryKey: ["notebooks"] });
        navigate(`/notebooks/${note.notebookId}/sections/${note.sectionId}/pages/${note.id}`);
      } catch {
        // ignore
      }
    }

    async function openGraph() {
      const active = useUiStore.getState().activeNotebookId;
      if (active) {
        navigate(`/notebooks/${active}/graph`);
        return;
      }
      try {
        const notebooks = await queryClient.fetchQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
        if (notebooks[0]) navigate(`/notebooks/${notebooks[0].id}/graph`);
      } catch {
        // ignore
      }
    }

    const actions: Record<KeybindId, () => void> = {
      palette: () => setPaletteOpen(!useUiStore.getState().paletteOpen),
      home: () => navigate("/"),
      notebooks: () => navigate("/notebooks"),
      tasks: () => navigate("/tasks"),
      quickNotes: () => navigate("/quick-notes"),
      daily: () => void openDaily(),
      graph: () => void openGraph(),
      settings: () => navigate("/settings"),
      focus: () => setFocusMode(!useUiStore.getState().focusMode),
      theme: () => toggle(),
      escape: () => {
        // Close the active overlay/action first (everywhere).
        if (useUiStore.getState().paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (useUiStore.getState().focusMode) {
          setFocusMode(false);
          return;
        }
        // Never navigate while a dialog is still mounted.
        if (hasOpenDialog()) return;
        // Notebooks only: walk back up the hierarchy.
        const back = notebookBackPath(location.pathname);
        if (back) navigate(back);
      },
    };

    function onKey(e: KeyboardEvent) {
      // Don't steal keys while the user is remapping a shortcut in Settings.
      if (document.body.dataset.recordingKeybind === "1") return;

      const typing = isTypingTarget(e.target);
      const paletteOpen = useUiStore.getState().paletteOpen;
      const current = useKeybindsStore.getState().binds;

      // Match in a stable order so always-available binds win when needed.
      const order: KeybindId[] = [
        "escape",
        "palette",
        "home",
        "notebooks",
        "tasks",
        "quickNotes",
        "graph",
        "daily",
        "settings",
        "focus",
        "theme",
      ];

      for (const id of order) {
        const combo = current[id];
        if (!matchesCombo(e, combo)) continue;

        // Palette / escape always fire; others skip while typing or when palette is open.
        const always = id === "palette" || id === "escape";
        if (!always && (typing || paletteOpen)) continue;

        if (id === "escape") {
          // Capture-phase: dialog is still open here. Bail so Radix can close it —
          // do NOT navigate (bubble-phase used to run after dismiss and jump home).
          if (hasOpenDialog()) return;

          const inNotebooks = location.pathname.startsWith("/notebooks");
          const canCloseAction = paletteOpen || useUiStore.getState().focusMode;
          // Outside notebooks: only close palette / focus mode.
          if (!canCloseAction && !inNotebooks) return;
        }

        e.preventDefault();
        actions[id]();
        return;
      }
    }

    // Capture so we see dialogs before Radix unmounts them on Esc.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [navigate, location.pathname, queryClient, setFocusMode, setPaletteOpen, toggle, binds]);

  async function onLogout() {
    try {
      await logoutAuthSession();
    } catch {
      // still clear local session
    }
    clearUnlocks();
    disconnectSocket();
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell flex flex-col text-primary">
      <div className="flex-1 flex flex-col min-h-0 min-w-0 relative">
        {!focusMode && (
          <header className="shrink-0 z-20 h-12 glass-strong border-b border-border flex items-center justify-between px-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                title="Hollow"
                onClick={() => navigate("/")}
                className="flex items-center pl-0.5"
              >
                <BrandMark size="sm" wordmark />
              </button>
              <button
                className="flex items-center gap-2 rounded-xl border border-border glass-input px-3 py-1.5 text-xs
                           text-secondary hover:text-primary hover:border-accent/40 transition-colors"
                onClick={() => setPaletteOpen(true)}
              >
                <Search size={13} className="text-accent" />
                <span>Search or jump to…</span>
                <kbd className="border border-border rounded-md px-1.5 py-px text-[10px] bg-surface-2/60 text-secondary">
                  {formatCombo(binds.palette)}
                </kbd>
              </button>
            </div>
            <div className="flex items-center gap-2">
              {(!offlineInfo.isOnline || offlineInfo.pendingCount > 0 || offlineInfo.isSyncing) && (
                <div
                  className={clsx(
                    "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all",
                    !offlineInfo.isOnline
                      ? "bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400"
                      : offlineInfo.isSyncing
                      ? "bg-sky-500/15 border-sky-500/30 text-sky-600 dark:text-sky-400"
                      : "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                  )}
                  title={
                    !offlineInfo.isOnline
                      ? `Offline mode: ${offlineInfo.pendingCount} action(s) queued locally`
                      : offlineInfo.isSyncing
                      ? "Syncing queued changes to server..."
                      : `${offlineInfo.pendingCount} action(s) queued`
                  }
                >
                  {!offlineInfo.isOnline ? (
                    <WifiOff size={13} className="animate-pulse" />
                  ) : offlineInfo.isSyncing ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                  <span>
                    {!offlineInfo.isOnline
                      ? offlineInfo.pendingCount > 0
                        ? `Offline (${offlineInfo.pendingCount})`
                        : "Offline"
                      : offlineInfo.isSyncing
                      ? "Syncing…"
                      : `${offlineInfo.pendingCount} queued`}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1">
                <Button variant="ghost" onClick={toggle} title={`Toggle theme (${formatCombo(binds.theme)})`}>
                  {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => navigate("/settings")}
                  title={`Settings (${formatCombo(binds.settings)})`}
                >
                  <SettingsIcon size={16} />
                </Button>
                <Button variant="ghost" onClick={onLogout} title="Log out">
                  <LogOut size={16} />
                </Button>
              </div>
            </div>
          </header>
        )}
        <main
          className={clsx(
            "flex-1 min-h-0 overflow-y-auto overscroll-none",
            !focusMode && "pb-28"
          )}
        >
          <Outlet />
        </main>
      </div>
      {!focusMode && <Sidebar />}
      {!focusMode && <QuickCreate />}
      {focusMode && (
        <button
          title={`Exit focus mode (${formatCombo(binds.escape)})`}
          className="fixed bottom-5 right-5 z-40 rounded-full border border-border glass p-2.5
                     text-secondary hover:text-primary shadow-card transition-colors animate-fade-in"
          onClick={() => setFocusMode(false)}
        >
          <Minimize2 size={15} />
        </button>
      )}
      <CommandPalette />
      <TaskReminderDialog />
    </div>
  );
}
