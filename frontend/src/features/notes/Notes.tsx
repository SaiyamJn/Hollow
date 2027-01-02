"use client";

import { Archive, ArchiveRestore, LayoutGrid, Palette, Pin, PinOff, Rows2, Search, Trash2, X } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Menu";
import { Empty, Failed } from "@/components/ui/States";
import { plural } from "@/features/library/actions";
import { Heading, Screen } from "@/features/shell/Screen";
import { aimedAt, neighbour, openMenuOf } from "@/lib/itemKeys";
import { isBusy, isTyping } from "@/lib/keybinds";
import { go, useQueryParam } from "@/lib/nav";
import { blankNote, editNote, NOTE_COLORS, sortNotes, trashNotes, useNotes } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";
import { uuid } from "@/lib/uuid";
import { useUi } from "@/stores/ui";
import { Composer } from "./Composer";
import { ColorPicker } from "./look";
import { archiveNotes, NoteCard } from "./NoteCard";
import { NoteEditor } from "./NoteEditor";
import { NoteGrid } from "./NoteGrid";
import { NoteChips, notesPath } from "./NoteRail";

type Kind = QuickNote["kind"];

export default function Notes() {
  const { notes, error, refetch } = useNotes();
  const archive = useQueryParam("view") === "archive";
  const label = useQueryParam("label");
  const { noteView, set } = useUi();
  const [text, setText] = useState("");
  /** The note being written at the top, which isn't among the others yet. */
  const [writing, setWriting] = useState<string | null>(null);
  const openId = useQueryParam("note");
  const starting = useQueryParam("new") as Kind | null;
  const action = useQueryParam("action");

  // The open note is part of the address, so the back button closes it.
  const here = (params: Record<string, string> = {}) => {
    const query = new URLSearchParams({ ...(archive ? { view: "archive" } : label ? { label } : {}), ...params }).toString();
    return "/quick-notes" + (query && `?${query}`);
  };
  const pushed = useRef(false);
  const open = (params: Record<string, string>) => {
    pushed.current = true;
    go(here(params));
  };
  const close = () => {
    if (pushed.current) history.back();
    else go(here(), { replace: true });
  };
  useEffect(() => {
    if (!openId) pushed.current = false;
  }, [openId]);

  useEffect(() => {
    if (action !== "new-note" && action !== "new-list") return;
    go(`/quick-notes?note=${uuid()}&new=${action === "new-list" ? "list" : "note"}`, { replace: true });
  }, [action]);

  const fresh = useMemo(() => (openId && starting ? blankNote(openId, starting) : undefined), [openId, starting]);
  const current = openId ? (notes?.find((n) => n.id === openId) ?? fresh) : undefined;
  // Keeps the last note on screen while its dialog closes.
  const [shown, setShown] = useState<{ note: QuickNote; isNew: boolean }>();
  if (current && current !== shown?.note) setShown({ note: current, isNew: !!starting });

  const gone = !!openId && !!notes && !current;
  useEffect(() => {
    if (!gone) return;
    toast("That note isn’t here any more.");
    history.replaceState(null, "", "/quick-notes");
  }, [gone]);

  const { pinned, others } = useMemo(() => {
    const looking = text.trim().toLowerCase();
    const inView = (notes ?? []).filter(
      (n) =>
        n.id !== writing &&
        n.archived === archive &&
        (!label || n.labels.includes(label)) &&
        (!looking ||
          [n.title, n.content, ...n.labels, ...(n.items ?? []).map((i) => i.text)].some((s) =>
            s.toLowerCase().includes(looking),
          )),
    );
    return { pinned: inView.filter((n) => n.pinned), others: inView.filter((n) => !n.pinned) };
  }, [notes, archive, label, text, writing]);
  const count = pinned.length + others.length;

  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const selection = [...pinned, ...others].filter((n) => picked.has(n.id));
  const selecting = selection.length > 0;
  const clear = () => setPicked(new Set());
  const toggle = (id: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const look = useRef<HTMLInputElement>(null);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || openId || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isBusy()) return;
    const act = (run: () => unknown) => {
      e.preventDefault();
      run();
    };
    if (e.key === "Escape") {
      if (selecting) return act(clear);
      if ((archive || label) && e.isTrusted) return act(() => go(notesPath()));
      return;
    }
    if (e.key === "/") return act(() => look.current?.focus());

    const cards = [...document.querySelectorAll<HTMLElement>("#content [data-note]")];
    const on = cards.find((c) => c === document.activeElement);
    const key = { j: "ArrowRight", k: "ArrowLeft" }[e.key] ?? e.key;
    if (key.startsWith("Arrow")) {
      // Arrows that carry a picked-up card have been claimed by now.
      if (!cards.length) return;
      if (!on)
        return document.activeElement === document.body || document.activeElement?.id === "content"
          ? act(() => cards[0].focus())
          : undefined;
      return act(() => neighbour(cards, on, key)?.focus());
    }
    const aimed = aimedAt(cards);
    const note = aimed && notes?.find((n) => n.id === aimed.dataset.note);
    const some = selecting ? selection : note ? [note] : [];
    if (!some.length) return;
    /** The card after this one has the keyboard next. */
    const moveOn = () => {
      const at = on ? cards.indexOf(on) : -1;
      if (on) (cards[at + 1] ?? cards[at - 1])?.focus();
      clear();
    };
    const color = NOTE_COLORS[Number(key) - 1];
    if (color) return act(() => some.forEach((n) => editNote(n, { color })));
    if (key === "x" && note) return act(() => toggle(note.id));
    if (key === "p") return act(() => some.forEach((n) => editNote(n, { pinned: !some.every((m) => m.pinned) })));
    if (key === "m" && aimed) return act(() => openMenuOf(aimed));
    if (key === "e") {
      moveOn();
      return act(() => archiveNotes(some, !archive));
    }
    if (key === "Delete" || key === "Backspace") {
      moveOn();
      return act(() => void trashNotes(some));
    }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);

  const grid = (list: QuickNote[], label: string) => (
    <NoteGrid notes={list} label={label} asList={noteView === "list"} onReorder={(ids) => void sortNotes(ids)}>
      {(note, handle) => (
        <NoteCard
          note={note}
          handle={handle}
          selected={picked.has(note.id)}
          selecting={selecting}
          onSelect={() => toggle(note.id)}
          onOpen={() => open({ note: note.id })}
        />
      )}
    </NoteGrid>
  );

  return (
    <Screen
      title={archive ? "Archive" : (label ?? "Quick notes")}
      quiet
      width="full"
      className="max-w-[92rem]"
      actions={
        <IconButton
          label={noteView === "grid" ? "Show as a list" : "Show as a grid"}
          onClick={() => set({ noteView: noteView === "grid" ? "list" : "grid" })}
        >
          {noteView === "grid" ? <Rows2 /> : <LayoutGrid />}
        </IconButton>
      }
      floating={selecting && !openId && <SelectionBar notes={selection} archive={archive} clear={clear} />}
    >
      <Heading
        sub={notes && (archive ? `${count} archived` : plural(count, "note"))}
        aside={
          <label className="flex h-9 w-52 items-center gap-2 rounded-full bg-well px-3.5 text-[0.8125rem] text-ink-3 ring-1 ring-line ring-inset focus-within:ring-2 focus-within:ring-accent">
            <Search size={14} className="shrink-0" />
            <input
              ref={look}
              aria-label="Look through your notes"
              placeholder="Filter"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault();
                setText("");
                e.currentTarget.blur();
              }}
              className="min-w-0 flex-1 bg-transparent text-ink outline-none"
            />
            {text && (
              <button type="button" aria-label="Clear" onClick={() => setText("")} className="hover:text-ink">
                <X size={14} />
              </button>
            )}
          </label>
        }
      >
        {archive ? "Archive" : (label ?? "Quick notes")}
      </Heading>
      <div className="mb-5 lg:hidden">
        <NoteChips />
      </div>
      {!archive && notes && (
        <div className="mb-8">
          <Composer notes={notes} label={label} current={writing} onCurrent={setWriting} />
        </div>
      )}

      {!notes ? (
        error ? (
          <Failed error={error} what="your notes" retry={() => void refetch()} />
        ) : (
          <div
            role="status"
            aria-label="Loading"
            className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))]"
          >
            {[92, 140, 76, 120].map((height, i) => (
              <div key={i} style={{ height }} className="animate-shimmer rounded-card bg-well" />
            ))}
          </div>
        )
      ) : count === 0 ? (
        text.trim() ? (
          <Empty title="Nothing found">No note here mentions “{text.trim()}”.</Empty>
        ) : archive ? (
          <Empty title="Nothing archived">Archive notes you’re done with but want to keep.</Empty>
        ) : writing ? null : (
          <Empty title="No notes yet">Shopping lists, half an idea, a phone number. Anything that doesn’t need a page.</Empty>
        )
      ) : (
        <>
          {pinned.length > 0 && (
            <section className="mb-5">
              <GroupTitle>Pinned</GroupTitle>
              {grid(pinned, "Pinned notes")}
            </section>
          )}
          {others.length > 0 && (
            <section>
              {pinned.length > 0 && <GroupTitle>Others</GroupTitle>}
              {grid(others, archive ? "Archived notes" : "Notes")}
            </section>
          )}
        </>
      )}
      {shown && <NoteEditor key={shown.note.id} note={shown.note} isNew={shown.isNew} open={!!current} onClose={close} />}
    </Screen>
  );
}

const GroupTitle = ({ children }: { children: string }) => (
  <h2 className="mb-2.5 text-[0.8125rem] tracking-normal text-ink-3">{children}</h2>
);

/** What to do with several notes at once. */
function SelectionBar({ notes, archive, clear }: { notes: QuickNote[]; archive: boolean; clear: () => void }) {
  const allPinned = notes.every((n) => n.pinned);
  const act = (run: () => void) => () => {
    run();
    clear();
  };
  return (
    <div
      role="toolbar"
      aria-label="Selected notes"
      className="flex animate-pop items-center gap-0.5 rounded-[14px] bg-raised p-1.5 shadow-raise"
    >
      <IconButton label="Clear the selection" onClick={clear}>
        <X />
      </IconButton>
      <span aria-live="polite" className="px-2 text-sm font-medium tabular whitespace-nowrap">
        {notes.length} selected
      </span>
      <IconButton
        label={allPinned ? "Unpin" : "Pin to the top"}
        onClick={act(() => notes.forEach((n) => editNote(n, { pinned: !allPinned })))}
      >
        {allPinned ? <PinOff /> : <Pin />}
      </IconButton>
      <Popover
        label="Colour"
        side="top"
        align="center"
        className="p-1.5!"
        trigger={
          <IconButton label="Colour">
            <Palette />
          </IconButton>
        }
      >
        <ColorPicker onPick={(color) => act(() => notes.forEach((n) => editNote(n, { color })))()} />
      </Popover>
      <IconButton label={archive ? "Take out of the archive" : "Archive"} onClick={act(() => archiveNotes(notes, !archive))}>
        {archive ? <ArchiveRestore /> : <Archive />}
      </IconButton>
      <IconButton label="Delete" onClick={act(() => void trashNotes(notes))} className="hover:text-danger!">
        <Trash2 />
      </IconButton>
    </div>
  );
}
