import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { onlineManager } from "@tanstack/react-query";
import { errorText } from "./api";

const never = () => () => {};

/** False while rendering on the server and for the first client render, then true. */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false
  );

export function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
    () => false
  );
}

/** The layout with the sidebar. Matches Tailwind's `lg`. */
export const useWide = () => useMedia("(min-width: 64rem)");

export const useOnline = () =>
  useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
    () => true
  );

/** True once `on` has lasted a moment. Keeps things that are usually over at once from flashing by. */
export function useLasting(on: boolean, ms = 700) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!on) return setLasting(false);
    const timer = setTimeout(() => setLasting(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on && lasting;
}

/** The time, refreshed every minute, so "today" is right after midnight too. */
export function useNow(every = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [every]);
  return now;
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Hollow` : "Hollow";
  }, [title]);
}

/** The height of whatever element `ref` is on, kept up to date. */
export function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, height] as const;
}

/** For a form: runs it once at a time and keeps what went wrong. */
export function useSubmit(run: () => Promise<unknown> | unknown) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }
  return { busy, error, setError, onSubmit };
}
