import { usePathname, useSearchParams } from "next/navigation";
import { matchRoute } from "./routes";

// Moving between screens stays in the browser: Next follows the history API, so
// it is instant and keeps working offline.

/** Go to a path inside the app. */
export function go(href: string, { replace = false } = {}) {
  if (href === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"](null, "", href);
}

/** Back to where the person came from, or up a level when Hollow was opened right here. */
export function goBack(fallback: string) {
  if (navigated) history.back();
  else go(fallback, { replace: true });
}

let navigated = false;
/** Called when the screen changes without a page load. */
export const markNavigated = () => (navigated = true);

/** The ids in the address of the current screen. */
export const useRoute = () => matchRoute(usePathname())?.params ?? {};
export const useQueryParam = (name: string) => useSearchParams().get(name);
