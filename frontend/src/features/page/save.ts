import { ApiError, savePage } from "@/lib/api";
import { dropDraft, keepDraft, sendDraft, sendDrafts } from "@/lib/drafts";
import { keys, queryClient } from "@/lib/query";
import type { Page } from "@/lib/types";
import type { Live } from "./live";

export type SaveState =
  | { kind: "saved" }
  | { kind: "saving" }
  /** Not on the server yet, but safe on this device. */
  | { kind: "kept" }
  | { kind: "failed"; message: string };

/** Always the same object, so typing doesn't redraw the header with every key. */
const SAVING: SaveState = { kind: "saving" };
const DELAY = 800;
/** Someone who never pauses is still saved this often. */
const LONGEST = 6000;
const RETRY = 8000;
/** Browsers refuse larger requests from a page that is closing. */
const CLOSING_LIMIT = 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const linksIn = (content: string) => content.match(/\/pages\/[\w-]+|\[\[.+?\]\]/g)?.join() ?? "";

export type Saver = ReturnType<typeof createSaver>;

/**
 * Saves a page's readable content while it is edited. The shared document is
 * what editors open; this copy feeds search, exports and older phone apps.
 */
export function createSaver({
  page,
  base,
  password,
  live,
  read,
  onState,
  onConflict,
}: {
  page: Page;
  /** `updatedAt` of the content the document was filled with. */
  base: string;
  password?: string;
  live: Live;
  read: () => string;
  onState: (state: SaveState) => void;
  /** The page changed elsewhere while we weren't connected to it. */
  onConflict: () => void;
}) {
  let dirty = false;
  let handingOver = false;
  let gone = false;
  let lastEdit = 0;
  let firstEdit = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = Promise.resolve();
  let links = linksIn(page.content);

  const remember = (content: string, updatedAt?: string) =>
    queryClient.setQueryData<Page>(keys.page(page.id, password), (p) => p && { ...p, content, updatedAt: updatedAt ?? p.updatedAt });

  function keep(content: string) {
    dirty = true;
    keepDraft({ kind: "page", id: page.id, title: page.title, sectionId: page.section.id, base, content, password });
    remember(content);
    onState({ kind: "kept" });
  }

  async function put(content: string, closing: boolean) {
    const how = live.state === "live" ? { live: true } : { baseUpdatedAt: base };
    try {
      const saved = await savePage(page.id, content, { password, keepalive: closing && content.length < CLOSING_LIMIT, ...how });
      base = saved.updatedAt;
      remember(content, base);
      if (!dirty) {
        dropDraft(page.id);
        onState({ kind: "saved" });
      }
      if (links !== (links = linksIn(content))) {
        for (const key of ["outlinks", "backlinks", "graph"]) void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 409) {
        keep(content);
        if (gone) void sendDrafts();
        else onConflict();
      } else if (status === 0 || status >= 500) {
        keep(content);
        clearTimeout(timer);
        // With the editor closed, it is an ordinary draft.
        timer = setTimeout(gone ? sendDrafts : save, RETRY);
      } else {
        dirty = true;
        onState({ kind: "failed", message: err instanceof ApiError ? err.message : "" });
      }
    }
  }

  function save(closing: boolean | Event = false): Promise<void> {
    clearTimeout(timer);
    if (!dirty || handingOver) return running;
    const content = read();
    if (live.state === "away") {
      keep(content);
      return running;
    }
    dirty = false;
    onState(SAVING);
    running = running.then(() => put(content, closing === true));
    return running;
  }

  return {
    enter: () => void (gone = false),
    /** Something was edited here. */
    touch() {
      lastEdit = Date.now();
      if (!dirty) firstEdit = lastEdit;
      dirty = true;
      onState(SAVING);
      clearTimeout(timer);
      timer = setTimeout(save, lastEdit - firstEdit > LONGEST ? 0 : DELAY);
    },
    save: () => save(),
    /** The editor is going away, or (`closing`) the whole tab is, unless it comes back. */
    leave(closing = false) {
      if (!closing) {
        clearTimeout(timer);
        gone = true;
      }
      if (!dirty || handingOver) return;
      // While live, the server already has every edit in the shared document.
      if (live.state === "live") void save(closing);
      else keep(read());
    },
    /**
     * Get everything to the server on its own, so the page can be opened afresh.
     * If it changed there meanwhile, both versions are kept. Throws when offline.
     */
    async handOver() {
      // Don't take the page away from someone in the middle of a sentence.
      while (Date.now() - lastEdit < 1500) await sleep(300);
      handingOver = true;
      clearTimeout(timer);
      try {
        do {
          await running;
          if (dirty) keep(read());
          dirty = false;
          // Also picks up what an earlier, offline visit left behind.
          await sendDraft(page.id);
        } while (dirty);
      } catch (err) {
        dirty = true;
        throw err;
      } finally {
        handingOver = false;
      }
    },
  };
}
