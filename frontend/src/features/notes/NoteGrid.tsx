"use client";

import { closestCenter, DndContext, DragOverlay, pointerWithin, type DragMoveEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable } from "@dnd-kit/sortable";
import clsx from "clsx";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { spoken, useDragSensors } from "@/components/ui/drag";
import { noteName } from "@/lib/notes";
import type { QuickNote } from "@/lib/types";

const GAP = 12;
/** Height of a grid row. Cards span as many as they need. */
const ROW = 2;

/**
 * Packs cards of different heights into columns, in reading order, and lets
 * them glide to their new place whenever the order or a height changes.
 */
function useMasonry(list: RefObject<HTMLUListElement | null>) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  const width = useRef(0);

  const arrange = useCallback(() => {
    const ul = list.current;
    if (!ul) return;
    const cards = [...ul.children] as HTMLElement[];
    const heights = cards.map((c) => (c.firstElementChild as HTMLElement).offsetHeight);
    cards.forEach((c, i) => (c.style.gridRowEnd = `span ${Math.ceil((heights[i] + GAP) / ROW)}`));

    const resized = width.current !== ul.offsetWidth;
    width.current = ul.offsetWidth;
    const next = new Map<string, { x: number; y: number }>();
    for (const card of cards) {
      const now = { x: card.offsetLeft, y: card.offsetTop };
      const before = places.current.get(card.dataset.id!);
      if (before && !resized && (before.x !== now.x || before.y !== now.y)) {
        card.animate(
          [{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: "translate(0px, 0px)" }],
          {
            duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260,
            easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
            // A second move picks up where the first one is.
            composite: "add",
          },
        );
      }
      next.set(card.dataset.id!, now);
    }
    places.current = next;
  }, [list]);

  useLayoutEffect(arrange);
  const observer = useRef<ResizeObserver>(null);
  return useCallback(
    (card: HTMLElement | null) => {
      if (!card) return;
      observer.current ??= new ResizeObserver(arrange);
      observer.current.observe(card);
      return () => observer.current?.unobserve(card);
    },
    [arrange],
  );
}

type Handle = Pick<ReturnType<typeof useSortable>, "attributes" | "listeners" | "setActivatorNodeRef">;

interface NoteGridProps {
  notes: QuickNote[];
  label: string;
  /** Has to show the new order right away. */
  onReorder: (ids: string[]) => void;
  /** One below the other, for reading. */
  asList?: boolean;
  /** `handle` goes on the button that opens the card. It is missing on the copy that follows the pointer. */
  children: (note: QuickNote, handle?: Handle) => ReactNode;
}

/** Notes as cards that can be dragged into another order. */
export function NoteGrid({ notes, label, onReorder, asList, children }: NoteGridProps) {
  const list = useRef<HTMLUListElement>(null);
  const watch = useMasonry(list);
  /** The order while something is being dragged. */
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const shown = order ? order.flatMap((id) => notes.find((n) => n.id === id) ?? []) : notes;
  const ids = shown.map((n) => n.id);

  const sensors = useDragSensors({ enterOpens: true });

  // Cards differ in size, so making room can slide another card under a pointer
  // that hasn't moved. Only react once it has.
  const last = useRef({ over: "", x: 0, y: 0 });
  function rearrange({ active, over, delta }: DragMoveEvent) {
    const target = String(over?.id ?? "");
    if (!target || target === active.id) return void (last.current.over = "");
    if (target === last.current.over || Math.hypot(delta.x - last.current.x, delta.y - last.current.y) < 8) return;
    last.current = { over: target, ...delta };
    setOrder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(target)));
  }

  const overlay = dragged && notes.find((n) => n.id === dragged);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const hit = args.pointerCoordinates ? pointerWithin(args) : [];
        return hit.length ? hit : closestCenter(args);
      }}
      onDragStart={({ active }) => {
        last.current = { over: "", x: 0, y: 0 };
        setDragged(String(active.id));
      }}
      // Moving reports the card that was underneath a step earlier. Arrow keys need the newest one.
      onDragMove={rearrange}
      onDragOver={rearrange}
      accessibility={spoken(
        (id) => noteName(notes.find((n) => n.id === id)!),
        (id) => `position ${ids.indexOf(String(id)) + 1} of ${ids.length}`,
      )}
      onDragCancel={() => {
        setDragged(null);
        setOrder(null);
      }}
      onDragEnd={() => {
        setDragged(null);
        setOrder(null);
        if (order) onReorder(ids);
      }}
    >
      <SortableContext items={ids} strategy={() => null}>
        <ul
          ref={list}
          aria-label={label}
          style={{ gridAutoRows: ROW, columnGap: GAP }}
          className={clsx(
            "grid",
            asList
              ? "mx-auto max-w-2xl"
              : "grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))]",
          )}
        >
          {shown.map((note) => (
            <Cell key={note.id} id={note.id} watch={watch}>
              {(handle) => children(note, handle)}
            </Cell>
          ))}
        </ul>
      </SortableContext>
      <DragOverlay>{overlay && <div className="rotate-[1.2deg] cursor-grabbing">{children(overlay)}</div>}</DragOverlay>
    </DndContext>
  );
}

function Cell({
  id,
  watch,
  children,
}: {
  id: string;
  watch: ReturnType<typeof useMasonry>;
  children: (handle: Handle) => ReactNode;
}) {
  const { setNodeRef, isDragging, ...handle } = useSortable({ id });
  return (
    <li ref={setNodeRef} data-id={id} className={clsx("min-w-0 transition-opacity", isDragging && "opacity-25")}>
      <div ref={watch}>{children(handle)}</div>
    </li>
  );
}
