"use client";

import { useIsMutating } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import clsx from "clsx";
import { useDrafts } from "@/lib/drafts";
import { useLasting, useOnline } from "@/lib/hooks";

/** Only there when something is waiting: offline, or edits still to send. */
export function Connection({ className }: { className?: string }) {
  const online = useOnline();
  const drafts = useDrafts((s) => Object.keys(s.drafts).length);
  const stuck = useDrafts((s) => s.stuck);
  const paused = useIsMutating({ predicate: (m) => m.state.isPaused });
  const waiting = drafts + paused;
  const sending = useLasting(online && waiting > 0 && (stuck || paused > 0));
  if (online && !sending) return null;
  return (
    <p
      role="status"
      className={clsx("mx-3 flex items-center gap-2.5 rounded-control bg-well px-3 py-2 text-[0.8125rem] text-ink-2", className)}
    >
      <WifiOff size={14} className="shrink-0 text-ink-3" />
      {online
        ? `Sending ${waiting} ${waiting === 1 ? "change" : "changes"}…`
        : waiting
          ? `Offline. ${waiting} ${waiting === 1 ? "change is" : "changes are"} kept here.`
          : "Offline. Edits are kept here."}
    </p>
  );
}
