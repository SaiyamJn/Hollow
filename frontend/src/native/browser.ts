import { boot, post } from "./bridge";

// The page inside the phone app has no address bar, no history and no storage
// it could rely on. The build puts these in place of the browser's own
// `location`, `history` and `localStorage`, so the rest of Hollow needn't know.

const { api, version } = boot;
const server = new URL(api);
let signedIn = !!boot.session.token;

/** Screens of the dock. Back leads from each of them to the first, like in other apps. */
const TABS = ["/", "/notebooks", "/quick-notes", "/calendar", "/tasks"];

function after(before: string[], path: string) {
  if (!signedIn) return path.startsWith("/register") ? ["/login", path] : [path.startsWith("/login") ? path : "/login"];
  if (path === "/") return ["/"];
  return TABS.includes(path) ? ["/", path] : [...before, path];
}

let stack = after(["/"], boot.path);
const moved = new Set<() => void>();
function show(next: string[]) {
  stack = next;
  post({ type: "at", path: next.at(-1)! });
  moved.forEach((tell) => tell());
}
export const onMove = (tell: () => void) => {
  moved.add(tell);
  return () => void moved.delete(tell);
};

const appHistory = {
  pushState(_state: unknown, _title: string, path: string) {
    // The admin page is for the browser.
    if (path.startsWith("/admin")) post({ type: "open", url: server.origin + path });
    else show(after(stack, path));
  },
  replaceState: (_state: unknown, _title: string, path: string) => show([...stack.slice(0, -1), path]),
  back: () => (stack.length > 1 ? show(stack.slice(0, -1)) : post({ type: "exit" })),
};

let leaving = false;
function restart(path: string) {
  if (!leaving) post({ type: "restart", path });
  leaving = true;
}

const at = () => new URL(stack.at(-1)!, server.origin);
/** Entering an account shows its first screen. Leaving one starts over, so nothing of it stays in memory. */
const load = (path: string) => (signedIn ? show(after(["/"], path)) : restart(path));

const appLocation = {
  origin: server.origin,
  protocol: server.protocol,
  host: server.host,
  hostname: server.hostname,
  port: server.port,
  get href() {
    return at().href;
  },
  get pathname() {
    return at().pathname;
  },
  get search() {
    return at().search;
  },
  assign: load,
  replace: load,
  reload: () => restart(stack.at(-1)!),
};

const AUTH = "hollow-auth";
/** The phone can't read back an entry of more than 2 MB. */
const LIMIT = 1_500_000;
const tooLarge = (text: string) => text.length > LIMIT / 3 && new Blob([text]).size > LIMIT;

/** Entries are plain properties, like in a browser's localStorage, so `Object.keys` lists them. */
const appStorage: Storage = Object.assign(
  Object.create({
    getItem(this: Record<string, string>, key: string) {
      return Object.hasOwn(this, key) ? this[key] : null;
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      if (tooLarge(value)) throw new DOMException("Too large", "QuotaExceededError");
      this[key] = value;
      if (key !== AUTH) return post({ type: "store", key, value });
      // The phone keeps the token in its keystore.
      const { token, user } = JSON.parse(value).state;
      signedIn = !!token;
      post({ type: "session", session: { token, user } });
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key];
      post({ type: "store", key, value: null });
    },
  }),
  boot.stored,
  { [AUTH]: JSON.stringify({ state: boot.session, version: 0 }) },
);

window.open = (url) => {
  post({ type: "open", url: new URL(url ?? "", server.origin).href });
  return null;
};

export {
  api as "process.env.NEXT_PUBLIC_API_URL",
  version as "process.env.NEXT_PUBLIC_VERSION",
  appHistory as history,
  appHistory as "window.history",
  appLocation as location,
  appLocation as "window.location",
  appStorage as localStorage,
  appStorage as "window.localStorage",
};
