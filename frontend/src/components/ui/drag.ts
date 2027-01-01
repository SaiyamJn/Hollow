import {
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DndContextProps,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { tick } from "@/lib/tick";

/**
 * Mouse drags at once, touch after a short press so lists still scroll, and the
 * keyboard works too. Cards that open with Enter are picked up with space only.
 */
export function useDragSensors({
  keys = sortableKeyboardCoordinates,
  enterOpens = false,
}: { keys?: KeyboardCoordinateGetter; enterOpens?: boolean } = {}) {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: keys,
      keyboardCodes: {
        start: enterOpens ? [KeyboardCode.Space] : [KeyboardCode.Space, KeyboardCode.Enter],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space, KeyboardCode.Enter],
      },
    })
  );
}

/** Arrow keys that jump from one drop target to another. `next` gets the one underneath. */
export const jump =
  (next: (over: string | undefined, code: string) => string | undefined): KeyboardCoordinateGetter =>
  (event, { context: { over, droppableRects, collisionRect } }) => {
    if (!event.code.startsWith("Arrow")) return;
    event.preventDefault();
    const target = next(over ? String(over.id) : undefined, event.code);
    const rect = target === undefined ? undefined : droppableRects.get(target);
    if (rect && collisionRect) return { x: rect.left + (rect.width - collisionRect.width) / 2, y: rect.top + 24 };
  };

/** What screen readers say while something is being dragged. */
export const spoken = (
  name: (id: UniqueIdentifier) => string,
  place: (id: UniqueIdentifier) => string
): DndContextProps["accessibility"] => ({
  screenReaderInstructions: {
    draggable: "To move it, press space, use the arrow keys, and press space again to drop it. Escape cancels.",
  },
  announcements: {
    onDragStart: ({ active }) => {
      tick();
      return `Picked up ${name(active.id)}.`;
    },
    onDragOver: ({ active, over }) => (over ? `${name(active.id)} is at ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${name(active.id)} was dropped at ${place(over.id)}.` : undefined),
    onDragCancel: ({ active }) => `${name(active.id)} is back where it was.`,
  },
});
