import { useEffect } from "react";
import { onlineManager } from "@tanstack/react-query";
import { fetchPreferences } from "@/lib/api";
import { sendDrafts } from "@/lib/drafts";
import { useFocusColors } from "@/lib/focusColors";
import { keys, queryClient } from "@/lib/query";
import { lookForServer, lookNow } from "@/lib/server";
import { endSession } from "@/lib/session";
import { getSocket } from "@/lib/socket";
import { resumeTaskChanges, TASKS } from "@/lib/useTasks";

const LIBRARY = [keys.notebooks, keys.recent, keys.trash, ["graph"], ["backlinks"], ["outlinks"]];
const TASK_DATA = [keys.tasks, keys.classes, keys.trash];

/** Keeps this tab in step with the person's other devices. */
export function useLiveSync() {
  useEffect(() => {
    const socket = getSocket();
    const due = new Map<string, readonly unknown[]>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    // One action often announces itself several times in a row.
    const refetch = (list: readonly (readonly unknown[])[]) => () => {
      for (const key of list) due.set(JSON.stringify(key), key);
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Our own change is still on its way and will refetch when it lands.
        const busy = queryClient.isMutating({ mutationKey: TASKS }) > 0;
        for (const key of due.values()) {
          if (busy && (key === keys.tasks || key === keys.classes)) continue;
          void queryClient.invalidateQueries({ queryKey: key });
        }
        due.clear();
      }, 300);
    };
    const loadPreferences = () =>
      fetchPreferences()
        .then((p) => useFocusColors.getState().load(p.focusColors))
        .catch(() => undefined);

    let connectedBefore = false;
    const handlers: Record<string, () => void> = {
      connect_error: () => void lookForServer(),
      "tasks:changed": refetch(TASK_DATA),
      "tasks:done": refetch(TASK_DATA),
      "library:changed": refetch(LIBRARY),
      "notes:changed": refetch([keys.notes, keys.trash]),
      "preferences:changed": () => void loadPreferences(),
      "session:ended": endSession,
      connect: () => {
        lookNow();
        void sendDrafts();
        // Whatever happened while we were away was never announced to us.
        if (connectedBefore) void queryClient.invalidateQueries({ type: "active" });
        connectedBefore = true;
      },
    };
    for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler);
    socket.connect();
    resumeTaskChanges();
    void loadPreferences();
    void sendDrafts();
    const offOnline = onlineManager.subscribe((online) => online && void sendDrafts());
    // Its own next try can be ten seconds away.
    const back = () => !document.hidden && !socket.connected && socket.disconnect().connect();
    window.addEventListener("online", back);
    document.addEventListener("visibilitychange", back);

    return () => {
      clearTimeout(timer);
      offOnline();
      window.removeEventListener("online", back);
      document.removeEventListener("visibilitychange", back);
      for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler);
    };
  }, []);
}
