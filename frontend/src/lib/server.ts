import { onlineManager } from "@tanstack/react-query";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL?.trim() || "/api").replace(/\/$/, "");

// "Online" in Hollow means that the server answers. A phone with a perfect
// signal is still offline when it can't get to the server at home.

let looking = false;
let wake = () => {};

async function answers() {
  try {
    return (await fetch(`${API_BASE}/health`, { cache: "no-store", signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/** A request got no answer. Find out if that was a hiccup, and notice when the server is back. */
export async function lookForServer() {
  if (looking) return;
  looking = true;
  for (let wait = 1000; !(await answers()); wait = Math.min(wait * 2, 15_000)) {
    onlineManager.setOnline(false);
    await new Promise<void>((done) => {
      wake = done;
      // Nobody is waiting for it while Hollow is in the background.
      if (!document.hidden) setTimeout(done, wait);
    });
  }
  looking = false;
  onlineManager.setOnline(true);
}

/** Something says the server may be back, so don't wait for the next look. */
export const lookNow = () => wake();

if (typeof window !== "undefined") {
  window.addEventListener("online", lookNow);
  document.addEventListener("visibilitychange", lookNow);
}
