"use client";

import { catchError, type ErrorInfo } from "next/error";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { useOnline } from "@/lib/hooks";
import { queryClient } from "@/lib/query";

/** The code of a screen couldn't be fetched: no connection, or Hollow was updated after this tab was opened. */
const notFetched = (error: unknown) =>
  error instanceof Error && (error.name === "ChunkLoadError" || /load chunk|dynamically imported/i.test(error.message));

const RELOADED = "hollow-reloaded";

export function Crashed({ error, retry }: ErrorInfo) {
  const online = useOnline();
  const missing = notFetched(error);
  useEffect(() => {
    if (!missing || !online) return;
    // If that didn't help a moment ago, it won't now.
    if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    location.reload();
  }, [missing, online]);

  function again() {
    // What the screen had loaded may be what broke it.
    if (online) queryClient.removeQueries({ type: "inactive" });
    retry();
  }

  const offline = missing && !online;
  return (
    <div role="alert" className="grid h-full min-h-96 animate-fade place-content-center justify-items-center px-6 text-center">
      <Mark size={44} lit={false} className="text-ink-3/50" />
      <h1 className="mt-6 text-xl tracking-[-0.02em]">
        {offline ? "Not here without a connection" : "This screen stopped working"}
      </h1>
      <p className="mt-2 max-w-[40ch] text-sm text-pretty text-ink-2">
        {offline
          ? "You haven’t opened this screen since Hollow started. It loads as soon as you are back online."
          : "What you wrote is saved. Try again, and reload Hollow if that doesn’t help."}
      </p>
      {!offline && (
        <div className="mt-6 flex gap-2">
          {!missing && <Button onClick={again}>Try again</Button>}
          <Button variant="primary" onClick={() => location.reload()}>
            Reload
          </Button>
        </div>
      )}
    </div>
  );
}

/** Keeps a broken screen from taking the rest of Hollow with it. */
export const Guard = catchError((_: { children?: React.ReactNode }, info) => <Crashed {...info} />);

/** The same for what opens on top: it closes, and says why. */
export const DialogGuard = catchError(({ close }: { close: () => void; children?: React.ReactNode }, { error }) => (
  <Closed error={error} close={close} />
));

function Closed({ error, close }: { error: unknown; close: () => void }) {
  useEffect(() => {
    toast.error(notFetched(error) ? "That needs a connection the first time" : "That stopped working. Try again.");
    close();
  }, [error, close]);
  return null;
}
