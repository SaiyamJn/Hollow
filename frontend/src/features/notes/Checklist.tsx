"use client";

import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { Check } from "@/components/ui/Check";
import { Grip, Sortable } from "@/components/ui/Sortable";
import type { ChecklistItem } from "@/lib/types";
import { uuid } from "@/lib/uuid";

const blank = (): ChecklistItem => ({ id: uuid(), text: "", done: false });
/** Bullets, numbers and checkboxes in front of pasted lines. */
const MARKER = /^\s*(?:[-*•]\s+(?:\[[ xX]\]\s*)?|\d+[.)]\s+)/;

export function Checklist({
  items,
  onChange,
  autoFocus,
}: {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  autoFocus?: boolean;
}) {
  // The line at the end becomes an item once something is typed into it.
  const [next, setNext] = useState(blank);
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  const wanted = useRef<string | null>(autoFocus ? next.id : null);

  function focus(id: string | undefined) {
    const field = id && fields.current.get(id);
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    wanted.current = null;
  }
  // A new item can only be focused once it is on screen.
  useEffect(() => focus(wanted.current ?? undefined));

  const open = [...items.filter((i) => !i.done), next];
  const done = items.filter((i) => i.done);

  function type(item: ChecklistItem, text: string) {
    const lines = text.split(/\r?\n/);
    const [first, ...rest] = lines.length > 1 ? lines.map((l) => l.replace(MARKER, "").trim()).filter(Boolean) : lines;
    const more = rest.map((text) => ({ ...blank(), text }));
    const changed = { ...item, text: first ?? "" };
    if (more.length) wanted.current = more.at(-1)!.id;
    if (item !== next) return onChange(items.flatMap((i) => (i.id === item.id ? [changed, ...more] : [i])));
    setNext(blank());
    onChange([...items, changed, ...more]);
  }

  const row = (item: ChecklistItem) => {
    const isNext = item === next;
    const at = open.indexOf(item);
    return (
      <div className="group/item flex items-start gap-2.5">
        {isNext || item.done ? <span className="w-5 shrink-0" /> : <Grip label={item.text || "item"} className="mt-0.5" />}
        {isNext ? (
          <Plus size={18} className="mt-2.5 shrink-0 text-ink-3" aria-hidden />
        ) : (
          <Check
            size={18}
            checked={item.done}
            label={item.text || "Item"}
            onChange={() => onChange(items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)))}
            className="mt-2.5"
          />
        )}
        <textarea
          ref={(el) => {
            if (el) fields.current.set(item.id, el);
            return () => void fields.current.delete(item.id);
          }}
          rows={1}
          aria-label={isNext ? "New item" : "Item"}
          placeholder={isNext ? "Add an item" : undefined}
          value={item.text}
          onChange={(e) => type(item, e.target.value)}
          onBlur={() => !isNext && !item.text.trim() && onChange(items.filter((i) => i.id !== item.id))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              if (isNext || item.done || !item.text.trim()) return;
              if (at === open.length - 2) return focus(next.id);
              const added = blank();
              wanted.current = added.id;
              onChange(items.flatMap((i) => (i.id === item.id ? [i, added] : [i])));
            } else if (e.key === "Backspace" && !item.text && at > 0) {
              // Leaving an empty item removes it.
              e.preventDefault();
              focus(open[at - 1].id);
            }
          }}
          className={clsx(
            "field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[0.9375rem] leading-relaxed outline-none",
            item.done && "text-ink-3 line-through",
          )}
        />
        {isNext ? null : (
          <IconButton
            label={`Delete ${item.text || "item"}`}
            size="sm"
            onClick={() => onChange(items.filter((i) => i.id !== item.id))}
            className="mt-1 opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60"
          >
            <X />
          </IconButton>
        )}
      </div>
    );
  };

  return (
    <div className="-ml-5">
      <Sortable
        items={open}
        label="Items"
        name={(item) => item.text || "the empty line"}
        onReorder={async (ids) => {
          const byId = new Map(items.map((i) => [i.id, i]));
          onChange([...ids.flatMap((id) => byId.get(id) ?? []), ...done]);
        }}
      >
        {row}
      </Sortable>
      {done.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 ml-7.5 text-[0.8125rem] font-medium tracking-normal text-ink-3">{done.length} done</h3>
          <ul aria-label="Done">
            {done.map((item) => (
              <li key={item.id}>{row(item)}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
