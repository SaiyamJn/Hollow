import { useQuery } from "@tanstack/react-query";
import { Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { confirm } from "@/components/ui/ask";
import { Button } from "@/components/ui/Button";
import { Failed, Rows } from "@/components/ui/States";
import { plural } from "@/features/library/actions";
import { endOneSession, endOtherSessions, errorText, fetchSessions } from "@/lib/api";
import { ago } from "@/lib/dates";
import { keys, queryClient } from "@/lib/query";
import { signOut } from "@/lib/signOut";
import type { AuthSession } from "@/lib/types";
import { Part } from "./parts";

const SHORT = 5;
const isPhone = (s: AuthSession) => /android|ios|iphone/i.test(`${s.platform} ${s.deviceName}`);

export function Devices() {
  const { data, error, refetch } = useQuery({ queryKey: keys.sessions, queryFn: fetchSessions, staleTime: 10_000 });
  const sessions =
    data && [...data].sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.localeCompare(a.lastSeenAt));
  const [all, setAll] = useState(false);
  const others = sessions?.filter((s) => !s.current).length ?? 0;

  async function end(question: { title: string; description: string }, run: () => Promise<unknown>) {
    if (!(await confirm({ ...question, action: "Sign out", danger: true }))) return;
    try {
      await run();
    } catch (err) {
      toast.error(errorText(err));
    }
    await queryClient.invalidateQueries({ queryKey: keys.sessions });
  }

  return (
    <Part title="Devices" hint="Everywhere this account is signed in.">
      {!sessions ? (
        error ? (
          <Failed error={error} what="your devices" retry={() => void refetch()} />
        ) : (
          <Rows count={3} className="h-14" />
        )
      ) : (
        <>
          <ul className="-my-2">
            {sessions.slice(0, all ? undefined : SHORT).map((s) => {
              const Icon = isPhone(s) ? Smartphone : Monitor;
              return (
                <li key={s.id} className="flex items-center gap-3.5 py-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-control bg-well text-ink-2">
                    <Icon size={17} strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.9375rem]">{s.deviceName}</p>
                    <p className="flex items-center gap-1.5 text-[0.8125rem] text-ink-3">
                      {s.current ? (
                        <>
                          <span aria-hidden className="size-1.5 rounded-[2px] bg-accent" /> This device
                        </>
                      ) : (
                        `Used ${ago(s.lastSeenAt)}`
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={s.current ? "Sign out here" : `Sign out ${s.deviceName}`}
                    onClick={() =>
                      s.current
                        ? void signOut()
                        : void end(
                            { title: `Sign out ${s.deviceName}?`, description: "It needs the password to get back in." },
                            () => endOneSession(s.id),
                          )
                    }
                  >
                    Sign out
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-wrap gap-2 empty:hidden">
            {!all && sessions.length > SHORT && <Button onClick={() => setAll(true)}>Show {sessions.length - SHORT} more</Button>}
            {others > 1 && (
              <Button
                onClick={() =>
                  void end(
                    { title: `Sign out ${plural(others, "other device")}?`, description: "This one stays signed in." },
                    endOtherSessions,
                  )
                }
              >
                Sign out all others
              </Button>
            )}
          </div>
        </>
      )}
    </Part>
  );
}
