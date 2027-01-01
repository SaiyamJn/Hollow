import { useMemo, useSyncExternalStore } from "react";
import { onMove } from "../browser";

// Stands in for `next/navigation` in the phone app.

export const usePathname = () => useSyncExternalStore(onMove, () => location.pathname);

export function useSearchParams() {
  const search = useSyncExternalStore(onMove, () => location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

const router = {
  push: (href: string) => history.pushState(null, "", href),
  replace: (href: string) => history.replaceState(null, "", href),
};
export const useRouter = () => router;
