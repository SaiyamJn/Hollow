import { create } from "zustand";
import { toast } from "sonner";
import { useAuth } from "@/stores/auth";
import {
  ApiError,
  createNote,
  createPage,
  fetchNotes,
  fetchPage,
  renamePage,
  savePage,
  updateNote,
  type NoteInput,
} from "./api";
import { copyText } from "./clipboard";
import { flushEdits } from "./flush";
import { keys, patchList, queryClient } from "./query";
import { storedEntries } from "./stored";
import type { QuickNote } from "./types";

/**
 * Edits that haven't reached the server. One per page or note, the newest wins,
 * and they are sent again once the connection is back, even after a reload.
 */
interface PageDraft {
  kind: "page";
  id: string;
  title: string;
  sectionId: string;
  /** What the page's `updatedAt` was before the first unsent edit. */
  base?: string;
  content?: string;
  rename?: string;
  /** Set for locked pages. Those drafts stay in memory: on disk they would defeat the lock. */
  password?: string;
}
export interface NoteDraft {
  kind: "note";
  id: string;
  title: string;
  base?: string;
  patch: NoteInput;
  /** Set until the server knows the note. */
  isNew?: QuickNote["kind"];
}
export type Draft = PageDraft | NoteDraft;

interface Drafts {
  drafts: Record<string, Draft>;
  /** The last attempt to send something failed. */
  stuck: boolean;
}

const inMemoryOnly = (draft: Draft) => draft.kind === "page" && draft.password !== undefined;

const stored = storedEntries<Draft>("hollow-draft:");
export const useDrafts = create<Drafts>()(() => ({
  drafts: typeof window === "undefined" ? {} : Object.fromEntries(stored.load()),
  stuck: false,
}));
useDrafts.subscribe(({ drafts }) => {
  try {
    stored.save(Object.fromEntries(Object.entries(drafts).filter(([, draft]) => !inMemoryOnly(draft))));
  } catch {
    // Storage is full. They are still in memory, and keep trying to get sent.
  }
});

const current = (id: string): Draft | undefined => useDrafts.getState().drafts[id];
const put = (draft: Draft) => useDrafts.setState(({ drafts }) => ({ drafts: { ...drafts, [draft.id]: draft } }));

export function keepDraft(draft: Draft) {
  const before = current(draft.id);
  let merged = draft;
  if (draft.kind === "note" && before?.kind === "note") {
    merged = {
      ...draft,
      base: before.base ?? draft.base,
      isNew: before.isNew ?? draft.isNew,
      patch: { ...before.patch, ...draft.patch },
    };
  } else if (draft.kind === "page" && before?.kind === "page") {
    merged = { ...before, ...draft, base: before.base ?? draft.base };
  }
  put(merged);
}

export function dropDraft(id: string) {
  if (!current(id)) return;
  useDrafts.setState((s) => ({ drafts: Object.fromEntries(Object.entries(s.drafts).filter(([key]) => key !== id)) }));
}

/** Pages open in an editor. It merges its own text, so only the rest is sent from here. */
const open = new Set<string>();
export function holdDraft(id: string) {
  open.add(id);
  return () => {
    open.delete(id);
    if (current(id)) void sendDrafts();
  };
}

const conflict = (err: unknown) => err instanceof ApiError && err.status === 409;
const keptBoth = (title: string, what: string) =>
  toast(`“${title}” also changed somewhere else`, {
    description: `What you wrote is next to it, as its own ${what}.`,
    duration: 12_000,
  });

async function sendPage({ id, title, content, rename, password, base }: PageDraft) {
  if (content !== undefined) {
    try {
      await savePage(id, content, { baseUpdatedAt: base, password });
    } catch (err) {
      if (!conflict(err)) throw err;
      // A save whose answer got lost on the way back looks like a conflict too.
      const now = await fetchPage(id, password);
      if (now.content !== content) {
        const copy = await createPage(now.section.id, `${title} (offline copy)`, password);
        await savePage(copy.id, content, { password });
        keptBoth(title, "page");
      }
    }
  }
  if (rename) await renamePage(id, rename);
}

const sameText = (note: QuickNote, { title = note.title, content = note.content, items = note.items }: NoteInput) =>
  title.trim() === note.title && content === note.content && JSON.stringify(items) === JSON.stringify(note.items);

async function sendNote({ id, title, patch, base, isNew }: NoteDraft) {
  // Lets it arrive even while the tab is closing. Browsers cap the size of these.
  const keepalive = JSON.stringify(patch).length < 60_000;
  let saved: QuickNote;
  try {
    saved = isNew
      ? await createNote({ ...patch, id, kind: isNew }, keepalive)
      : await updateNote(id, { ...patch, baseUpdatedAt: base }, keepalive);
  } catch (err) {
    if (!conflict(err)) throw err;
    const now = (await fetchNotes()).find((n) => n.id === id);
    if (!now) throw err;
    const { title: _title, content: _content, items: _items, ...look } = patch;
    if (!sameText(now, patch)) {
      const { kind, color, content, items } = { ...now, ...patch };
      await createNote({ kind, color, content, items: items ?? undefined, title: `${title} (offline copy)` });
      keptBoth(title, "note");
    }
    saved = await updateNote(id, look);
  }
  patchList<QuickNote>(keys.notes, (notes) =>
    notes.some((n) => n.id === id) ? notes.map((n) => (n.id === id ? saved : n)) : [saved, ...notes]
  );
  return saved;
}

async function send(id: string) {
  const draft = current(id);
  if (!draft) return;
  const saved = draft.kind === "note" ? await sendNote(draft) : await sendPage(draft);
  const now = current(id);
  if (now === draft) dropDraft(id);
  // Something newer was written while this was on its way. It builds on what was just saved.
  else if (now?.kind === "note" && saved) put({ ...now, base: saved.updatedAt, isNew: undefined });
  if (draft.kind === "page") void queryClient.invalidateQueries({ queryKey: ["page", id] });
}

const sendingNow = new Map<string, Promise<void>>();

/** Send one draft now, after any earlier version of it. Throws when that fails; the draft stays. */
export function sendDraft(id: string) {
  const earlier = sendingNow.get(id) ?? Promise.resolve();
  const run: Promise<void> = earlier
    .catch(() => undefined)
    .then(() => send(id))
    .finally(() => {
      if (sendingNow.get(id) === run) sendingNow.delete(id);
    });
  sendingNow.set(id, run);
  return run;
}

/** Resolves when nothing about this draft is on its way any more. */
export const settled = (id: string) => Promise.resolve(sendingNow.get(id)).catch(() => undefined);

/** A page as it is on the server, once any offline edit of ours has arrived there. */
export async function freshPage(id: string, password?: string) {
  if (!open.has(id)) await sendDraft(id).catch(() => undefined);
  return fetchPage(id, password);
}

async function sendRename(draft: PageDraft) {
  if (!draft.rename) return;
  await renamePage(draft.id, draft.rename);
  const now = current(draft.id);
  if (now?.kind !== "page" || now.rename !== draft.rename) return;
  if (now.content === undefined) dropDraft(draft.id);
  else put({ ...now, rename: undefined });
}

const textOf = (draft: Draft) =>
  draft.kind === "page"
    ? (draft.content ?? draft.rename ?? "")
    : [draft.patch.title, draft.patch.content, ...(draft.patch.items ?? []).map((i) => i.text)].filter(Boolean).join("\n");

const RETRY = 15_000;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Send a draft and deal with a refusal. False means it has to wait, and is tried again later. */
export async function deliver(id: string) {
  const draft = current(id);
  if (!draft) return true;
  try {
    if (draft.kind === "page" && open.has(id)) await sendRename(draft);
    else await sendDraft(id);
    useDrafts.setState({ stuck: false });
    return true;
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 0;
    // Signed out in the meantime: the draft waits for the next sign-in.
    if (status === 0 || status === 429 || status >= 500 || !useAuth.getState().token) {
      clearTimeout(retry);
      retry = setTimeout(sendDrafts, RETRY);
      useDrafts.setState({ stuck: true });
      return false;
    }
    // The page or note is gone or locked. Hand the text back instead of dropping it.
    dropDraft(id);
    toast.error(`An edit to “${draft.title}” couldn't be saved`, {
      description: (err as ApiError).message,
      duration: Infinity,
      action: { label: "Copy it", onClick: () => void copyText(textOf(draft)) },
    });
    return true;
  }
}

let sending: Promise<void> | null = null;

/** Send everything that is waiting. Calls while one is running share it. */
export function sendDrafts(): Promise<void> {
  clearTimeout(retry);
  sending ??= (async () => {
    for (const id of Object.keys(useDrafts.getState().drafts)) if (!(await deliver(id))) return;
  })().finally(() => (sending = null));
  return sending;
}

/** Ask before closing the tab would lose something that only exists in memory. */
export function warnBeforeLosing(e: BeforeUnloadEvent) {
  void flushEdits();
  if (Object.values(useDrafts.getState().drafts).some(inMemoryOnly)) e.preventDefault();
}
