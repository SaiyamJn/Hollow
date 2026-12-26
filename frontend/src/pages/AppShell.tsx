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
import { fetchNotebooks, fetchTasks, logoutAuthSession, initOfflineSync } from "../lib/api";
import { subscribeOfflineStatus } from "../lib/offlineQueue";
import { dismissTaskNotification, notifyDueTasks } from "../lib/notify";
import { TaskReminderDialog } from "../components/TaskReminderDialog";
import { hasOpenDialog, isTypingTarget } from "../lib/keys";
import { useDailyNote } from "../lib/useDailyNote";
import { formatCombo, matchesCombo, useKeybindsStore, type KeybindId } from "../lib/keybinds";
import { Dock } from "../components/Dock";
import { CommandPalette } from "../components/CommandPalette";
import { BrandMark } from "../components/BrandMark";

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
  const { mutate: openDaily } = useDailyNote();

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
      daily: () => openDaily(),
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
  }, [navigate, location.pathname, queryClient, setFocusMode, setPaletteOpen, toggle, binds, openDaily]);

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

  const { isOnline, isSyncing, pendingCount } = offlineInfo;
  const headerActions = [
    { label: `Toggle theme (${formatCombo(binds.theme)})`, icon: theme === "dark" ? Sun : Moon, onClick: toggle },
    {
      label: `Settings (${formatCombo(binds.settings)})`,
      icon: SettingsIcon,
      onClick: () => navigate("/settings"),
    },
    { label: "Log out", icon: LogOut, onClick: onLogout },
  ];

  return (
    <div className="app-shell flex flex-col text-primary">
      {!focusMode && (
        <header className="z-20 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6">
          <button type="button" aria-label="Hollow home" onClick={() => navigate("/")} className="justify-self-start">
            <BrandMark size="sm" wordmark />
          </button>
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-full border border-border px-3.5 py-1.5 text-xs text-secondary
                       hover:border-accent/50 hover:text-primary sm:w-72"
            onClick={() => setPaletteOpen(true)}
          >
            <Search size={14} className="text-accent" />
            <span className="flex-1 text-left">
              Search<span className="hidden sm:inline"> or jump to…</span>
            </span>
            <kbd className="hidden text-[10px] sm:inline">{formatCombo(binds.palette)}</kbd>
          </button>
          <div className="flex items-center justify-self-end">
            {(!isOnline || pendingCount > 0 || isSyncing) && (
              <span
                role="status"
                className={clsx("status-chip mr-1.5", isOnline ? "status-chip-accent" : "status-chip-warn")}
                title={
                  !isOnline
                    ? `Offline: ${pendingCount} change(s) saved on this device`
                    : isSyncing
                      ? "Sending saved changes to the server"
                      : `${pendingCount} change(s) waiting to sync`
                }
              >
                {isOnline ? <RefreshCw size={12} className={clsx(isSyncing && "animate-spin")} /> : <WifiOff size={12} />}
                <span className="hidden sm:inline">
                  {!isOnline ? "Offline" : isSyncing ? "Syncing" : "Queued"}
                </span>
                {pendingCount > 0 && pendingCount}
              </span>
            )}
            {headerActions.map(({ label, icon: Icon, onClick }) => (
              <button
                key={label}
                type="button"
                title={label}
                aria-label={label}
                onClick={onClick}
                className="rounded-full p-2 text-secondary hover:bg-accent-soft hover:text-primary"
              >
                <Icon size={16} />
              </button>
            ))}
          </div>
        </header>
      )}
      <main className={clsx("relative min-h-0 flex-1 overflow-y-auto overscroll-none", !focusMode && "pb-28")}>
        <Outlet />
      </main>
      {focusMode ? (
        <button
          type="button"
          title={`Exit focus mode (${formatCombo(binds.escape)})`}
          aria-label="Exit focus mode"
          className="glass fixed bottom-5 right-5 z-40 animate-fade-in rounded-full border border-border p-2.5
                     text-secondary hover:text-primary"
          onClick={() => setFocusMode(false)}
        >
          <Minimize2 size={15} />
        </button>
      ) : (
        <Dock />
      )}
      <CommandPalette />
      <TaskReminderDialog />
    </div>
  );
}
