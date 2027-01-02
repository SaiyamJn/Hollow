import { onlineManager, type Query } from "@tanstack/react-query";
import { freshPage } from "@/lib/drafts";
import { keys, queryClient } from "@/lib/query";
import type { Notebook, Page, PageMeta } from "@/lib/types";

// The phone keeps what it has seen, so Hollow opens at once and can be read
// without a connection. Nothing of a locked section is ever kept.

const NAME = "hollow";
const LISTS = ["notebooks", "recent-pages", "quicknotes", "tasks", "task-classes", "backlinks", "outlinks"];
/** How many pages are fetched ahead, the latest first. */
const AHEAD = 50;
const SOON = 10_000;

type Store = "lists" | "pages";
interface Kept<T = unknown> {
  key: readonly unknown[];
  data: T;
  at: number;
}

const storeOf = ({ queryKey: [kind, , password] }: Query): Store | null =>
  LISTS.includes(kind as string) ? "lists" : kind === "page" && password === null ? "pages" : null;
/** Pages are kept under their id. */
const nameOf = ({ queryKey, queryHash }: Query) => (queryKey[0] === "page" ? (queryKey[1] as string) : queryHash);

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let db: IDBDatabase | undefined;
async function use<T>(store: Store, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  try {
    if (!db) {
      const request = indexedDB.open(NAME, 2);
      request.onupgradeneeded = () => {
        // What an older version kept lacks fields of this one. The server has all of it.
        for (const store of [...request.result.objectStoreNames]) request.result.deleteObjectStore(store);
        request.result.createObjectStore("lists");
        request.result.createObjectStore("pages");
      };
      db = await done(request);
    }
    return await done(run(db.transaction(store, mode).objectStore(store)));
  } catch {
    // No room, or iOS closed the database while Hollow was in the background.
    // The next try opens it again, and until then the server has everything.
    db = undefined;
  }
}
const read = <T>(store: Store, name: string) => use<Kept<T> | undefined>(store, "readonly", (s) => s.get(name));
const forget = (store: Store, name: string) => use(store, "readwrite", (s) => s.delete(name));

let restoring = false;
function restore({ key, data, at }: Kept) {
  restoring = true;
  queryClient.setQueryData(key, data, { updatedAt: at });
  restoring = false;
}

/** Bring back what was kept, and keep what comes in from now on. */
export async function openOffline() {
  queryClient.getQueryCache().subscribe((event) => {
    const { type, query } = event;
    const store = storeOf(query);
    if (!store) return;
    if (type === "added") {
      // It stays until something removes it on purpose, and then goes from here too.
      query.setOptions({ ...query.options, gcTime: Infinity });
      if (store === "pages") {
        void read(store, nameOf(query)).then((kept) => kept && query.state.data === undefined && restore(kept));
      }
    } else if (type === "removed") {
      void forget(store, nameOf(query));
    } else if (type === "updated" && event.action.type === "success" && !restoring) {
      const { data, dataUpdatedAt: at } = query.state;
      if (store === "pages" && (data as Page).section.isLocked) return void forget(store, nameOf(query));
      void use(store, "readwrite", (s) => s.put({ key: query.queryKey, data, at } satisfies Kept, nameOf(query)));
      if (query.queryKey[0] === keys.notebooks[0]) void follow(data as Notebook[]);
    }
  });
  for (const kept of (await use("lists", "readonly", (s) => s.getAll())) ?? []) restore(kept);
}

let latest: PageMeta[] = [];
let waiting = false;

/** The library changed: drop pages that are gone or now locked, and soon fetch those that are new. */
async function follow(notebooks: Notebook[]) {
  const pages = notebooks
    .filter((nb) => !nb.isLocked)
    .flatMap((nb) => nb.sections.filter((s) => !s.isLocked).flatMap((s) => s.pages))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  latest = pages.slice(0, AHEAD);
  // Not put off by further changes, which may keep coming from another device.
  if (!waiting) {
    setTimeout(() => {
      waiting = false;
      void fetchAhead(latest);
    }, SOON);
  }
  waiting = true;
  const here = new Set<IDBValidKey>(pages.map((p) => p.id));
  for (const id of (await use("pages", "readonly", (s) => s.getAllKeys())) ?? []) {
    if (!here.has(id)) void forget("pages", id as string);
  }
}

async function fetchAhead(pages: PageMeta[]) {
  for (const { id, updatedAt } of pages) {
    if (!onlineManager.isOnline() || document.hidden) return;
    if (((await read<Page>("pages", id))?.data.updatedAt ?? "") >= updatedAt) continue;
    await queryClient.prefetchQuery({ queryKey: keys.page(id), queryFn: () => freshPage(id), retry: false });
  }
}

/** Nothing of an account stays behind when it leaves the phone. */
export const clearOffline = () => void indexedDB.deleteDatabase(NAME);
