import { useEffect, useEffectEvent } from "react";
import { isBusy, isTyping } from "./keybinds";

/** What a key is meant for: the item with the focus, or else the one under the pointer. */
export function aimedAt(items: HTMLElement[]) {
  return (
    items.find((item) => item === document.activeElement) ??
    (isIdle() ? items.find((item) => (item.closest("[data-aim], li") ?? item).matches(":hover")) : undefined)
  );
}

/** Nothing in particular has the keyboard. */
export const isIdle = () => document.activeElement === document.body || document.activeElement?.id === "content";

/** The neighbour in a grid, by where things are on the screen. */
export function neighbour(items: HTMLElement[], on: HTMLElement, key: string) {
  const at = items.indexOf(on);
  if (key === "ArrowRight") return items[at + 1];
  if (key === "ArrowLeft") return items[at - 1];
  const from = on.getBoundingClientRect();
  const down = key === "ArrowDown";
  const middle = from.left + from.width / 2;
  return items
    .map((item) => ({ item, r: item.getBoundingClientRect() }))
    .filter(({ r }) => r.left <= middle && r.right >= middle && (down ? r.top >= from.bottom - 1 : r.bottom <= from.top + 1))
    .sort((a, b) => (down ? a.r.top - b.r.top : b.r.top - a.r.top))[0]?.item;
}

/** Opens the menu that a right click would. */
export function openMenuOf(item: HTMLElement) {
  const { left, top } = item.getBoundingClientRect();
  item.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 24, clientY: top + 24 }));
}

/** Keys for a screen full of `[data-item]`: arrows or J and K go through them, M opens the menu, Delete and others act. */
export function useItemKeys(actions: { delete?: (id: string) => void } & Record<string, (id: string) => void>) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isTyping(e.target) || isBusy()) return;
    const items = [...document.querySelectorAll<HTMLElement>("#content [data-item]")];
    const key = { j: "ArrowDown", k: "ArrowUp", Backspace: "Delete" }[e.key] ?? e.key;
    if (key.startsWith("Arrow")) {
      const on = items.find((item) => item === document.activeElement);
      if (!on && !isIdle()) return;
      const to = on ? neighbour(items, on, key) : items[0];
      if (!to) return;
      e.preventDefault();
      to.focus();
      return to.scrollIntoView({ block: "nearest" });
    }
    const on = aimedAt(items);
    const act = key === "m" && on ? () => openMenuOf(on) : actions[key.toLowerCase()];
    if (!on || !act || e.repeat) return;
    e.preventDefault();
    act(on.dataset.item!);
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);
}
