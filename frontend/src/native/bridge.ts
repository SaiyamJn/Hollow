import type { Boot, ToApp, ToPage } from "./protocol";

declare global {
  interface Window {
    hollowBoot: Boot;
    /** Called by the phone app. */
    hollowReceive: (message: ToPage) => void;
    ReactNativeWebView?: { postMessage: (text: string) => void };
  }
}

export const boot = window.hollowBoot;
export const post = (message: ToApp) => window.ReactNativeWebView?.postMessage(JSON.stringify(message));

const listeners = new Set<(message: ToPage) => void>();
window.hollowReceive = (message) => listeners.forEach((hear) => hear(message));

/** Hear one kind of message. */
export function on<T extends ToPage["type"]>(type: T, hear: (message: Extract<ToPage, { type: T }>) => void) {
  const listener = (message: ToPage) => {
    if (message.type === type) hear(message as Extract<ToPage, { type: T }>);
  };
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
