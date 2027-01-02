"use client";

import clsx from "clsx";
import { ListChecks, Pin } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import type { NoteInput } from "@/lib/api";
import { isBusy, isTyping } from "@/lib/keybinds";
import { blankNote, discardNote, editNote, isBlank } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";
import { uuid } from "@/lib/uuid";
import { Checklist } from "./Checklist";
import { LabelField } from "./labels";
import { ColorPicker, noteSurface } from "./look";

/**
 * Where a note starts: one line that opens into the whole thing. What is typed
 * is kept from the first letter, and clicking anywhere else is enough to finish.
 */
export function Composer({
  notes,
  label,
  current,
  onCurrent,
}: {
  notes: QuickNote[];
  /** New notes get the label you are looking at. */
  label: string | null;
  /** The id of the note being written. */
  current: string | null;
  onCurrent: (id: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<QuickNote["kind"]>("note");
  const note = current ? (notes.find((n) => n.id === current) ?? blankNote(current, kind)) : null;
  const open = (kind: QuickNote["kind"]) => {
    setKind(kind);
    onCurrent(uuid());
  };
  const write = (patch: NoteInput) =>
    note &&
    editNote(
      note,
      { ...(label && !note.updatedAt && !note.labels.length ? { labels: [label] } : {}), ...patch },
      { typing: true },
    );
  const finish = () => {
    if (!note) return;
    if (isBlank(note)) void discardNote(note.id);
    else if (note.items?.some((i) => !i.text.trim())) editNote(note, { items: note.items.filter((i) => i.text.trim()) });
    onCurrent(null);
  };

  const outside = useEffectEvent((e: PointerEvent) => {
    const target = e.target as Element;
    // Menus of the composer open at the end of the page.
    if (
      !note ||
      box.current?.contains(target) ||
      isBusy() ||
      target.closest("[data-radix-popper-content-wrapper], [data-sonner-toaster]")
    )
      return;
    finish();
  });
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.key !== "a" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || isBusy()) return;
    e.preventDefault();
    open("note");
  });
  const leave = useEffectEvent(finish);
  useEffect(() => {
    const down = (e: PointerEvent) => outside(e);
    const press = (e: KeyboardEvent) => key(e);
    window.addEventListener("pointerdown", down);
    document.addEventListener("keydown", press);
    return () => {
      window.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", press);
      leave();
    };
  }, []);

  if (!note) {
    return (
      <div className="mx-auto flex h-13.5 max-w-xl items-center rounded-[18px] bg-raised pr-2 shadow-lift transition-shadow hover:shadow-raise">
        <button
          type="button"
          onClick={() => open("note")}
          className="h-full min-w-0 flex-1 rounded-[18px] pl-5 text-left text-base text-ink-3"
        >
          Take a note…
        </button>
        <IconButton label="New checklist" onClick={() => open("list")}>
          <ListChecks />
        </IconButton>
      </div>
    );
  }
  return (
    <div
      ref={box}
      role="group"
      aria-label="New note"
      onKeyDown={(e) => {
        if (e.defaultPrevented || !(e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey)))) return;
        e.preventDefault();
        finish();
      }}
      className={clsx("mx-auto max-w-xl rounded-[18px] px-5 pt-4 pb-3 shadow-raise transition-colors", noteSurface(note.color))}
    >
      <div className="flex items-start gap-2">
        <textarea
          data-title
          rows={1}
          aria-label="Title"
          placeholder="Title"
          value={note.title}
          onChange={(e) => write({ title: e.target.value.replace(/\n/g, " ") })}
          className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-lg leading-snug font-medium tracking-[-0.015em] outline-none"
        />
        <IconButton
          label={note.pinned ? "Unpin" : "Pin to the top"}
          size="sm"
          active={note.pinned}
          onClick={() => write({ pinned: !note.pinned })}
        >
          <Pin fill={note.pinned ? "currentColor" : "none"} />
        </IconButton>
      </div>
      <div className="mt-2 max-h-[50dvh] overflow-y-auto">
        {note.kind === "list" ? (
          <Checklist items={note.items ?? []} onChange={(items) => write({ items })} autoFocus />
        ) : (
          <textarea
            autoFocus
            rows={2}
            aria-label="Note"
            placeholder="Take a note…"
            value={note.content}
            onChange={(e) => write({ content: e.target.value })}
            className="field-sizing-content block min-h-16 w-full resize-none bg-transparent leading-relaxed outline-none"
          />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <ColorPicker value={note.color} onPick={(color) => write({ color })} />
        <LabelField value={note.labels} onChange={(labels) => write({ labels })} />
        <Button size="sm" variant="ghost" onClick={finish} className="ml-auto" title="Ctrl Enter">
          Done
        </Button>
      </div>
    </div>
  );
}
