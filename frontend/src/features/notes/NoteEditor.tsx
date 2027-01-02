"use client";

import clsx from "clsx";
import { Ellipsis, Pin, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Menu } from "@/components/ui/Menu";
import type { NoteInput } from "@/lib/api";
import { ago } from "@/lib/dates";
import { useDrafts } from "@/lib/drafts";
import { useOnline } from "@/lib/hooks";
import { discardNote, editNote, isBlank, noteName, trashNotes } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";
import { Checklist } from "./Checklist";
import { ColorPicker, noteSurface } from "./look";
import { LabelField } from "./labels";
import { archiveNotes, noteMenu } from "./NoteCard";

interface NoteEditorProps {
  note: QuickNote;
  open: boolean;
  /** Just started: it is only kept once it has text. */
  isNew: boolean;
  onClose: () => void;
}

/** One quick note, large. Everything typed is kept right away. */
export function NoteEditor({ note, open, isNew, onClose }: NoteEditorProps) {
  const before = useRef(note);
  const finished = useRef(false);

  const begin = useEffectEvent(() => {
    before.current = note;
    finished.current = false;
  });
  /** Tidy up once. Closing, the back button and leaving the screen all end here. */
  const finish = useEffectEvent(() => {
    if (finished.current || note === before.current) return;
    finished.current = true;
    if (isBlank(note)) {
      if (isNew) return void discardNote(note.id);
      // Someone emptied it: it goes to the bin with the text it had.
      const { title, content, items } = before.current;
      editNote(note, { title, content, ...(items ? { items } : {}) });
      return void trashNotes([{ ...note, title, content, items }]);
    }
    const items = note.items?.filter((i) => i.text.trim());
    if (items && items.length < note.items!.length) editNote(note, { items });
  });
  useEffect(() => {
    if (!open) return;
    begin();
    return () => finish();
  }, [open]);

  const write = (patch: NoteInput) => editNote(note, patch, { typing: true });
  const menu = noteMenu(note, {
    onArchive: () => {
      onClose();
      archiveNotes([note], !note.archived);
    },
    onDelete: () => {
      finished.current = true;
      onClose();
      void (isNew && isBlank(note) ? discardNote(note.id) : trashNotes([note]));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={noteName(note)}
      hideTitle
      width="md"
      className={clsx(noteSurface(note.color), "max-sm:h-[92dvh]")}
      onOpenAutoFocus={(e) => {
        // Reading comes first. Only a new note brings up the keyboard.
        e.preventDefault();
        if (!isNew) (e.currentTarget as HTMLElement).focus();
      }}
      footer={
        <>
          <ColorPicker value={note.color} onPick={(color) => editNote(note, { color })} />
          <Status note={note} />
          <Button size="sm" variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-1">
        <textarea
          data-title
          rows={1}
          aria-label="Title"
          placeholder="Title"
          value={note.title}
          onChange={(e) => write({ title: e.target.value.replace(/\n/g, " ") })}
          className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent pt-1 text-xl leading-snug font-medium tracking-[-0.02em] outline-none"
        />
        <IconButton
          label={note.pinned ? "Unpin" : "Pin to the top"}
          active={note.pinned}
          onClick={() => editNote(note, { pinned: !note.pinned })}
          className={note.pinned ? "text-accent-ink!" : undefined}
        >
          <Pin fill={note.pinned ? "currentColor" : "none"} />
        </IconButton>
        <Menu
          label="Note actions"
          items={menu}
          trigger={
            <IconButton label="More">
              <Ellipsis />
            </IconButton>
          }
        />
        <IconButton label="Close" onClick={onClose} className="-mr-2">
          <X />
        </IconButton>
      </div>
      <div className="mt-3">
        {note.labels.length > 0 && (
          <div className="mb-3">
            <LabelField value={note.labels} onChange={(labels) => editNote(note, { labels })} />
          </div>
        )}
        {note.kind === "list" ? (
          <Checklist items={note.items ?? []} onChange={(items) => write({ items })} autoFocus={isNew && open} />
        ) : (
          <textarea
            autoFocus={isNew}
            rows={8}
            aria-label="Note"
            placeholder="Write something"
            value={note.content}
            onChange={(e) => write({ content: e.target.value })}
            className="field-sizing-content block min-h-44 w-full resize-none bg-transparent leading-relaxed outline-none"
          />
        )}
      </div>
    </Dialog>
  );
}

function Status({ note }: { note: QuickNote }) {
  const unsent = useDrafts((s) => !!s.drafts[note.id]);
  const online = useOnline();
  return (
    <span role="status" className="ml-auto truncate pl-2 text-xs text-ink-3">
      {unsent ? (online ? "Saving…" : "Kept on this device") : note.updatedAt && `Edited ${ago(note.updatedAt)}`}
    </span>
  );
}
