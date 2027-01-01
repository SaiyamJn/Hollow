"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Loading, Mark } from "@/components/ui/Mark";
import { useHydrated } from "@/lib/hooks";
import { markNavigated } from "@/lib/nav";
import { loadParts, part } from "@/lib/part";
import { matchRoute, type ScreenName } from "@/lib/routes";
import { markSignedIn } from "@/lib/session";
import { useAuth } from "@/stores/auth";
import { Guard } from "./shell/Crash";
import { Shell } from "./shell/Shell";

export const screens = {
  home: part(() => import("./home/Home"), <Loading />),
  notebooks: part(() => import("./library/Notebooks"), <Loading />),
  notebook: part(() => import("./library/Notebook"), <Loading />),
  map: part(() => import("./map/Map"), <Loading />),
  page: part(() => import("./page/Page"), <Loading />),
  notes: part(() => import("./notes/Notes"), <Loading />),
  tasks: part(() => import("./tasks/Tasks"), <Loading />),
  calendar: part(() => import("./calendar/Calendar"), <Loading />),
  bin: part(() => import("./bin/Bin"), <Loading />),
  settings: part(() => import("./settings/Settings"), <Loading />),
} satisfies Record<ScreenName, unknown>;

/**
 * Everything behind the sign-in. It is private to one account and the browser
 * holds the session, so it renders there and moves between screens by itself.
 */
export function App() {
  const ready = useHydrated();
  return ready ? <SignedIn /> : <Boot />;
}

const Boot = () => (
  <div className="grid h-dvh place-items-center">
    <Mark size={36} busy className="text-ink/20" />
  </div>
);

function SignedIn() {
  const pathname = usePathname();
  const signedIn = useAuth((s) => !!s.token && !!s.user);
  const route = matchRoute(pathname);

  useEffect(() => {
    const timer = setTimeout(loadParts, 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (signedIn) return;
    markSignedIn(false);
    location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }, [signedIn]);

  useEffect(() => {
    const here = pathname;
    return () => {
      if (location.pathname !== here) markNavigated();
    };
  }, [pathname]);

  if (!signedIn || !route) return <Boot />;
  const Current = screens[route.screen];
  return (
    <Shell route={route}>
      <Guard key={route.screen}>
        <Current />
      </Guard>
    </Shell>
  );
}
