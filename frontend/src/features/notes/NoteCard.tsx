"use client";

import clsx from "clsx";
import { Archive, ArchiveRestore, Ellipsis, FileDown, Palette, Pin, PinOff, Printer, SquareCheck, Trash2 } from "lucide-react";
import type { ComponentProps } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { Menu, RightClick, type MenuEntry } from "@/components/ui/Menu";
import { downloadText, printHtml } from "@/lib/download";
import { editNote, NOTE_COLORS, noteHtml, noteMarkdown, noteName, trashNotes } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";
import { colorName, noteSurface, Swatch } from "./look";

export function archiveNotes(notes: QuickNote[], archived: boolean) {
  for (const n of notes) editNote(n, { archived });
  toast(archived ? "Archived" : "Back in your notes", {
    description: notes.length === 1 ? noteName(notes[0]) : `${notes.length} notes`,
    action: { label: "Undo", onClick: () => notes.forEach((n) => editNote(n, { archived: !archived })) },
  });
}

/** What can be done with one note, the same on its card and while it is open. */
export const noteMenu = (
  note: QuickNote,
  { onSelect, onArchive, onDelete }: { onSelect?: () => void; onArchive?: () => void; onDelete?: () => void } = {},
): MenuEntry[] => [
  {
    label: note.pinned ? "Unpin" : "Pin to the top",
    icon: note.pinned ? <PinOff /> : <Pin />,
    onSelect: () => editNote(note, { pinned: !note.pinned }),
  },
  {
    label: "Colour",
    icon: <Palette />,
    items: NOTE_COLORS.map((color) => ({
      label: colorName(color),
      icon: <Swatch color={color} />,
      checked: note.color === color,
      onSelect: () => editNote(note, { color }),
    })),
  },
  onSelect && { label: "Select", icon: <SquareCheck />, onSelect },
  {
    label: note.archived ? "Take out of the archive" : "Archive",
    icon: note.archived ? <ArchiveRestore /> : <Archive />,
    onSelect: onArchive ?? (() => archiveNotes([note], !note.archived)),
  },
  "line",
  {
    label: "Export as Markdown",
    icon: <FileDown />,
    onSelect: () => void downloadText(noteName(note), "md", noteMarkdown(note), "text/markdown"),
  },
  { label: "Print or save as PDF", icon: <Printer />, onSelect: () => void printHtml(noteName(note), noteHtml(note)) },
  "line",
  { label: "Delete", icon: <Trash2 />, danger: true, onSelect: onDelete ?? (() => void trashNotes([note])) },
];

const SHOWN = 8;

export function NoteCard({
  note,
  selected,
  selecting,
  onOpen,
  onSelect,
  handle,
}: {
  note: QuickNote;
  selected: boolean;
  /** Some note is selected, so a click adds to the selection. */
  selecting: boolean;
  onOpen: () => void;
  onSelect: () => void;
  /** From the grid: makes the card draggable. */
  handle?: { attributes: object; listeners?: Record<string, unknown>; setActivatorNodeRef: (el: HTMLElement | null) => void };
}) {
  const name = noteName(note);
  const menu = noteMenu(note, { onSelect });
  const title = note.title.trim();
  const text = note.content.trim();
  const items = (note.items ?? []).filter((i) => i.text.trim()).sort((a, b) => Number(a.done) - Number(b.done));
  const listeners = handle?.listeners as ComponentProps<"button"> | undefined;

  return (
    <RightClick items={menu} longPress={false}>
      <article
        className={clsx(
          "group/note relative min-h-14 rounded-card px-4 py-3.5 shadow-lift transition-shadow duration-200 select-none hover:shadow-raise",
          noteSurface(note.color),
          selected && "ring-2 ring-accent",
        )}
      >
        <button
          type="button"
          ref={handle?.setActivatorNodeRef}
          {...handle?.attributes}
          {...listeners}
          aria-label={selecting ? `Select ${name}` : `Open ${name}`}
          aria-pressed={selecting ? selected : undefined}
          onClick={selecting ? onSelect : onOpen}
          onKeyDown={(e) => {
            if (e.key === "Delete" || e.key === "Backspace") void trashNotes([note]);
            else listeners?.onKeyDown?.(e);
          }}
          className="absolute inset-0 rounded-card [-webkit-touch-callout:none]"
        />
        {/* On touch screens the menu button is always there, so the first line leaves room for it. */}
        <div className="pointer-events-none relative pointer-coarse:[&>*:first-child]:pr-6">
          {title && <h3 className="line-clamp-3 text-[0.9375rem] leading-snug tracking-[-0.01em] break-words">{title}</h3>}
          {text && (
            <p
              className={clsx(
                "line-clamp-[12] break-words whitespace-pre-wrap",
                title && "mt-1",
                // A few words on their own can speak up.
                !title && text.length < 60
                  ? "text-[1.0625rem] leading-snug tracking-[-0.01em]"
                  : "text-[0.84375rem] leading-relaxed text-ink-2",
              )}
            >
              {text}
            </p>
          )}
          {items.length > 0 && (
            <ul className={clsx("space-y-1", title && "mt-2")}>
              {items.slice(0, SHOWN).map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 text-[0.84375rem] leading-snug">
                  <Check
                    size={15}
                    checked={item.done}
                    label={item.text}
                    onChange={() =>
                      editNote(note, { items: note.items!.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)) })
                    }
                    className="pointer-events-auto mt-px after:-inset-1.5! pointer-coarse:after:-inset-2!"
                  />
                  <span
                    className={clsx("line-clamp-2 min-w-0 break-words", item.done ? "text-ink-3 line-through" : "text-ink-2")}
                  >
                    {item.text}
                  </span>
                </li>
              ))}
              {items.length > SHOWN && <li className="pl-6.5 text-xs text-ink-3">{items.length - SHOWN} more</li>}
            </ul>
          )}
          {!title && !text && !items.length && (
            <p className="text-sm text-ink-3">{note.kind === "list" ? "Empty list" : "Empty note"}</p>
          )}
        </div>

        {handle && (
          <>
            <Check
              size={19}
              checked={selected}
              label={`Select ${name}`}
              onChange={onSelect}
              className={clsx(
                "absolute! -top-1.5 -left-1.5 bg-raised shadow-lift",
                !selecting && "opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden",
              )}
            />
            {!selecting && (
              <Menu
                label={`${name} actions`}
                items={menu}
                trigger={
                  <IconButton
                    label="More"
                    size="sm"
                    className={clsx(
                      "absolute! top-1.5 right-1.5 opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
                      "pointer-coarse:opacity-60",
                      noteSurface(note.color),
                    )}
                  >
                    <Ellipsis />
                  </IconButton>
                }
              />
            )}
          </>
        )}
      </article>
    </RightClick>
  );
}
