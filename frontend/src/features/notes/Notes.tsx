"use client";

import { Archive, ArchiveRestore, Palette, Pin, PinOff, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { Popover } from "@/components/ui/Menu";
import { Empty, Failed } from "@/components/ui/States";
import { plural } from "@/features/library/actions";
import { NotesSwitch } from "@/features/library/NotesSwitch";
import { Heading, Screen } from "@/features/shell/Screen";
import { go, useQueryParam } from "@/lib/nav";
import { blankNote, editNote, sortNotes, trashNotes, useNotes } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";
import { uuid } from "@/lib/uuid";
import { Capture } from "./Capture";
import { ColorPicker } from "./look";
import { archiveNotes, NoteCard } from "./NoteCard";
import { NoteEditor } from "./NoteEditor";
import { NoteGrid } from "./NoteGrid";

type Kind = QuickNote["kind"];

export default function Notes() {
  const { notes, error, refetch } = useNotes();
  const archive = useQueryParam("view") === "archive";
  const openId = useQueryParam("note");
  const starting = useQueryParam("new") as Kind | null;
  const action = useQueryParam("action");

  // The open note is part of the address, so the back button closes it.
  const here = (params: Record<string, string> = {}) => {
    const query = new URLSearchParams({ ...(archive ? { view: "archive" } : {}), ...params }).toString();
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
    const inView = (notes ?? []).filter((n) => n.archived === archive);
    return { pinned: inView.filter((n) => n.pinned), others: inView.filter((n) => !n.pinned) };
  }, [notes, archive]);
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
  useEffect(() => {
    if (!selecting || openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting, openId]);

  const grid = (list: QuickNote[], label: string) => (
    <NoteGrid notes={list} label={label} onReorder={(ids) => void sortNotes(ids)}>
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
      title={archive ? "Archive" : "Quick notes"}
      quiet
      middle={<NotesSwitch value="quick-notes" />}
      floating={selecting && !openId && <SelectionBar notes={selection} archive={archive} clear={clear} />}
    >
      <Heading
        sub={notes && (archive ? `${count} archived` : plural(count, "note"))}
        aside={
          <Segmented
            label="Show"
            value={archive ? "archive" : "notes"}
            onChange={(view) => {
              clear();
              go(view === "archive" ? "/quick-notes?view=archive" : "/quick-notes", { replace: true });
            }}
            options={[
              { value: "notes", label: "Notes" },
              { value: "archive", label: "Archive" },
            ]}
          />
        }
      >
        Quick notes
      </Heading>
      {!archive && <Capture onNewList={() => open({ note: uuid(), new: "list" })} className="mb-8" />}

      {!notes ? (
        error ? (
          <Failed error={error} what="your notes" retry={() => void refetch()} />
        ) : (
          <div role="status" aria-label="Loading" className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))]">
            {[92, 140, 76, 120].map((height, i) => (
              <div key={i} style={{ height }} className="animate-shimmer rounded-card bg-well" />
            ))}
          </div>
        )
      ) : count === 0 ? (
        archive ? (
          <Empty title="Nothing archived">Archive notes you’re done with but want to keep.</Empty>
        ) : (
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
    <div role="toolbar" aria-label="Selected notes" className="flex animate-pop items-center gap-0.5 rounded-[14px] bg-raised p-1.5 shadow-raise">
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
      <Popover label="Colour" side="top" align="center" className="p-1.5!" trigger={<IconButton label="Colour"><Palette /></IconButton>}>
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
