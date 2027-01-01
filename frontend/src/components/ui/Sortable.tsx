"use client";

import { closestCenter, DndContext, type DragEndEvent, type UniqueIdentifier } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { GripVertical } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { spoken, useDragSensors } from "./drag";

interface SortableProps<T> {
  items: T[];
  label: string;
  /** What to call an item when it is read out. */
  name: (item: T) => string;
  /** Throw to put the old order back. */
  onReorder: (ids: string[]) => Promise<unknown>;
  className?: string;
  children: (item: T) => ReactNode;
}

/** A vertical list whose rows can be dragged by a `<Grip>` inside them. */
export function Sortable<T extends { id: string }>({ items, label, name, onReorder, className, children }: SortableProps<T>) {
  const sensors = useDragSensors();
  // The new order shows at once, until the server's own list arrives.
  const [order, setOrder] = useState<string[] | null>(null);
  useEffect(() => setOrder(null), [items]);
  const shown = order ? order.flatMap((id) => items.find((i) => i.id === id) ?? []) : items;
  const ids = shown.map((i) => i.id);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    setOrder(next);
    onReorder(next).catch(() => setOrder(null));
  }

  const nameOf = (id: UniqueIdentifier) => name(shown.find((i) => i.id === id) ?? shown[0]);
  const placeOf = (id: UniqueIdentifier) => `position ${ids.indexOf(String(id)) + 1} of ${ids.length}`;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={spoken(nameOf, placeOf)}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul aria-label={label} className={className}>
          {shown.map((item) => (
            <Row key={item.id} id={item.id}>
              {children(item)}
            </Row>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

type Handle = Pick<ReturnType<typeof useSortable>, "attributes" | "listeners" | "setActivatorNodeRef">;
const HandleContext = createContext<Handle | null>(null);

function Row({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <HandleContext value={{ attributes, listeners, setActivatorNodeRef }}>
      <li
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={clsx("relative", isDragging && "z-10 rounded-control bg-raised shadow-raise")}
      >
        {children}
      </li>
    </HandleContext>
  );
}

export function Grip({ label, className }: { label: string; className?: string }) {
  const handle = useContext(HandleContext);
  return (
    <button
      type="button"
      ref={handle?.setActivatorNodeRef}
      {...handle?.attributes}
      {...handle?.listeners}
      aria-label={`Reorder ${label}`}
      className={clsx(
        "grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-md text-ink-3 active:cursor-grabbing",
        "opacity-0 transition-opacity group-hover/item:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60",
        className
      )}
    >
      <GripVertical size={14} />
    </button>
  );
}
