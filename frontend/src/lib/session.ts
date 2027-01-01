import { useAuth } from "@/stores/auth";
import type { User } from "./types";

// Tells the server which page to send first. Carries no secret (see proxy.ts).
const COOKIE = "hollow-in";

/**
 * Runs before the first paint. Someone with a session who lands outside (signed
 * in before this cookie existed, or an old bookmark of /login) goes straight in.
 */
export const sessionScript = `(function(){try{
var p=location.pathname,a=JSON.parse(localStorage.getItem("hollow-auth")||"null");
if(!a||!a.state||!a.state.token)return;
var has=function(){return /(^|; )${COOKIE}=/.test(document.cookie)};
if(!/^\\/(login|register|welcome)$/.test(p)&&(p!=="/"||has()))return;
document.cookie="${COOKIE}=1; Path=/; SameSite=Lax; Max-Age=34560000"+(location.protocol==="https:"?"; Secure":"");
var n=new URLSearchParams(location.search).get("next");
if(has())location.replace(n&&/^\\/(?![/\\\\])/.test(n)?n:"/");
}catch(e){}})()`;

export function markSignedIn(on: boolean) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${on ? 60 * 60 * 24 * 400 : 0}${secure}`;
}

/** Only ever go to a page of this app after signing in. */
export function safeNext(next: string | null | undefined) {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}

// Entering and leaving an account reloads the page. That drops every cached
// query, unlocked password and socket of the previous account in one go.

export function startSession(token: string, user: User, next?: string | null) {
  if (useAuth.getState().user?.id !== user.id) forgetAccount();
  useAuth.setState({ token, user });
  markSignedIn(true);
  location.assign(safeNext(next));
}

/** Everything in this browser that belongs to one account. */
function forgetAccount() {
  for (const key of [
    "hollow.offlineQueue", // used before version 2
    "hollow-notified-tasks",
    "hollow-notif-snooze",
    "hollow.focusColors",
    "hollow-ui",
  ]) {
    localStorage.removeItem(key);
  }
  for (const key of Object.keys(localStorage)) {
    if (/^hollow-(page-pos|draft|task-change):/.test(key)) localStorage.removeItem(key);
  }
}

let leaving = false;

/** The server no longer accepts this session. */
export function endSession() {
  if (leaving || !useAuth.getState().token) return;
  leaving = true;
  useAuth.setState({ token: null });
  markSignedIn(false);
  const here = location.pathname + location.search;
  location.assign(`/login?ended=1&next=${encodeURIComponent(here)}`);
}

export function leaveAccount() {
  leaving = true;
  forgetAccount();
  useAuth.setState({ token: null, user: null });
  markSignedIn(false);
  location.assign("/");
}
