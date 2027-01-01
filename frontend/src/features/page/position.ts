import type { HollowEditor } from "./content";

/** Where someone left off in a page. Kept in this browser only. */
interface Position {
  scrollTop: number;
  blockId?: string;
  placement?: "start" | "end";
}

const key = (pageId: string) => `hollow-page-pos:${pageId}`;

export function loadPosition(pageId: string): Position | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(pageId)) ?? "null");
    return typeof saved?.scrollTop === "number" ? saved : null;
  } catch {
    return null;
  }
}

export function savePosition(pageId: string, position: Position) {
  try {
    localStorage.setItem(key(pageId), JSON.stringify(position));
  } catch {
    // Storage is full or blocked. The page just opens at the top.
  }
}

/** What scrolls the page: a panel in the app, the whole document in an embed. */
export function scrollerOf(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement as HTMLElement;
}

/**
 * Go to a scroll position and stay there while pictures load and move things
 * around, until the person scrolls or types.
 */
export function settleAt(scroller: HTMLElement, content: HTMLElement, top: number) {
  const observer = new ResizeObserver(() => (scroller.scrollTop = top));
  const events = ["wheel", "touchstart", "pointerdown", "keydown"];
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const name of events) window.removeEventListener(name, stop, true);
  };
  const timer = setTimeout(stop, 2500);
  for (const name of events) window.addEventListener(name, stop, { capture: true, passive: true });
  scroller.scrollTop = top;
  observer.observe(content);
  return stop;
}

/** The exact caret, to put back when the page is opened again under the person's hands. */
export interface Caret {
  blockId: string;
  offset: number;
  focused: boolean;
  scrollTop: number;
}

export function readCaret(editor: HollowEditor, scroller: HTMLElement): Caret | null {
  try {
    return {
      blockId: editor.getTextCursorPosition().block.id,
      offset: editor.prosemirrorState.selection.$from.parentOffset,
      focused: editor.isFocused(),
      scrollTop: scroller.scrollTop,
    };
  } catch {
    return null;
  }
}

export function restoreCaret(editor: HollowEditor, caret: Caret) {
  if (!editor.getBlock(caret.blockId)) return;
  editor.setTextCursorPosition(caret.blockId, "start");
  const { from, $from } = editor.prosemirrorState.selection;
  editor._tiptapEditor.commands.setTextSelection(Math.min(from + caret.offset, $from.end()));
  if (caret.focused) editor.focus();
}
