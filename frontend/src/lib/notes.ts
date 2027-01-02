import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, deleteNote, errorText, fetchNotes, reorderNotes, restoreNote, updateNote, type NoteInput } from "./api";
import { deliver, dropDraft, keepDraft, settled, useDrafts, type Draft } from "./drafts";
import { onFlush } from "./flush";
import { keys, patchList, queryClient } from "./query";
import type { QuickNote } from "./types";

export const NOTE_COLORS = ["gray", "yellow", "orange", "red", "pink", "purple", "blue", "teal", "green"] as const;

export const blankNote = (id: string, kind: QuickNote["kind"]): QuickNote => ({
  id,
  kind,
  title: "",
  content: "",
  items: kind === "list" ? [] : null,
  color: "gray",
  pinned: false,
  archived: false,
  labels: [],
  // Sits on top until the server has given it a place.
  sortOrder: Number.MAX_SAFE_INTEGER,
  deletedAt: null,
  createdAt: "",
  updatedAt: "",
});

export const isBlank = (n: QuickNote) => !n.title.trim() && !n.content.trim() && !n.items?.some((i) => i.text.trim());

/** What to call a note that may not have a title. */
export const noteName = (n: QuickNote) =>
  n.title.trim() ||
  (n.content.trim().split("\n")[0] || n.items?.find((i) => i.text.trim())?.text.trim() || "").slice(0, 80) ||
  (n.kind === "list" ? "Untitled list" : "Untitled note");

const inOrder = (a: QuickNote, b: QuickNote) =>
  Number(b.pinned) - Number(a.pinned) || b.sortOrder - a.sortOrder || b.createdAt.localeCompare(a.createdAt);

function withDrafts(notes: QuickNote[], drafts: Record<string, Draft>) {
  const known = new Set(notes.map((n) => n.id));
  const unsent = Object.values(drafts).flatMap((d) =>
    d.kind === "note" && d.isNew && !known.has(d.id) ? [{ ...blankNote(d.id, d.isNew), ...d.patch }] : []
  );
  const merged = notes.map((n) => {
    const draft = drafts[n.id];
    return draft?.kind === "note" ? { ...n, ...draft.patch } : n;
  });
  return [...unsent.reverse(), ...merged].sort(inOrder);
}

/** All quick notes, with edits the server doesn't have yet already applied. */
export function useNotes() {
  const { data, error, refetch } = useQuery({ queryKey: keys.notes, queryFn: fetchNotes });
  const drafts = useDrafts((s) => s.drafts);
  const notes = useMemo(() => data && withDrafts(data, drafts), [data, drafts]);
  return { notes, error, refetch };
}

const cached = () => queryClient.getQueryData<QuickNote[]>(keys.notes);
const without = (ids: string[]) => patchList<QuickNote>(keys.notes, (notes) => notes.filter((n) => !ids.includes(n.id)));

// Typing waits for a pause before it is sent.
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function push(id: string) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  return deliver(id);
}
onFlush(async () => {
  await Promise.all([...timers.keys()].map(push));
});

/** Change a note, or write a new one. It shows and is kept on this device at once, then it is sent. */
export function editNote(note: QuickNote, patch: NoteInput, { typing = false } = {}) {
  const isNew = !cached()?.some((n) => n.id === note.id) && !note.updatedAt;
  keepDraft({
    kind: "note",
    id: note.id,
    title: noteName({ ...note, ...patch }),
    base: note.updatedAt || undefined,
    isNew: isNew ? note.kind : undefined,
    patch,
  });
  clearTimeout(timers.get(note.id));
  timers.set(note.id, setTimeout(() => void push(note.id), typing ? 600 : 0));
}

/** Forget a note that never got any text. */
export async function discardNote(id: string) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  await settled(id);
  dropDraft(id);
  if (!cached()?.some((n) => n.id === id)) return;
  without([id]);
  await deleteNote(id, true).catch(() => undefined);
}

/** Move notes to the recycle bin, with a way back. */
export async function trashNotes(notes: QuickNote[]) {
  const ids = notes.map((n) => n.id);
  const failed = (err: unknown) => {
    toast.error(errorText(err));
    void queryClient.invalidateQueries({ queryKey: keys.notes });
  };
  // What was typed last goes to the bin as well.
  const sent = await Promise.all(ids.map(push));
  if (sent.includes(false)) return failed(new ApiError(0, "Can't reach Hollow right now, so nothing was deleted."));
  without(ids);
  const results = await Promise.allSettled(ids.map((id) => deleteNote(id)));
  const refused = results.find((r) => r.status === "rejected");
  if (refused) return failed(refused.reason);
  void queryClient.invalidateQueries({ queryKey: keys.trash });

  const undo = async () => {
    // The bin forgets that a note was pinned.
    await Promise.all(
      notes.map(async (n) => {
        await restoreNote(n.id);
        if (n.pinned) await updateNote(n.id, { pinned: true });
      })
    );
    await queryClient.invalidateQueries({ queryKey: keys.notes });
  };
  toast(notes.length === 1 ? "Note moved to the recycle bin" : `${notes.length} notes moved to the recycle bin`, {
    description: notes.length === 1 ? noteName(notes[0]) : undefined,
    duration: 8000,
    action: { label: "Undo", onClick: () => void undo().catch(failed) },
  });
}

/** Save a new order, top first. */
export async function sortNotes(ids: string[]) {
  const before = cached();
  const top = Math.floor(Date.now() / 1000);
  const place = new Map(ids.map((id, i) => [id, top - i]));
  patchList<QuickNote>(keys.notes, (notes) =>
    notes.map((n) => ({ ...n, sortOrder: place.get(n.id) ?? n.sortOrder })).sort(inOrder)
  );
  try {
    // The server can only sort what it knows.
    await Promise.all(ids.map(push));
    await reorderNotes(ids);
  } catch (err) {
    toast.error("The new order wasn't saved", { description: errorText(err) });
    queryClient.setQueryData(keys.notes, before);
    void queryClient.invalidateQueries({ queryKey: keys.notes });
  }
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const noteMarkdown = (n: QuickNote) =>
  [
    n.title.trim() && `# ${n.title.trim()}\n`,
    n.kind === "list" ? (n.items ?? []).map((i) => `- [${i.done ? "x" : " "}] ${i.text.trim()}`).join("\n") : n.content.trim(),
  ]
    .filter(Boolean)
    .join("\n") + "\n";

export const noteHtml = (n: QuickNote) =>
  n.kind === "list"
    ? `<ul style="list-style:none;padding:0">${(n.items ?? []).map((i) => `<li>${i.done ? "☑" : "☐"} ${escape(i.text.trim())}</li>`).join("")}</ul>`
    : n.content
        .trim()
        .split(/\n{2,}/)
        .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
        .join("");
