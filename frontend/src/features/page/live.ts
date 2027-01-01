import { onlineManager } from "@tanstack/react-query";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import { getSocket } from "@/lib/socket";

const JOIN_TIMEOUT = 4000;
/** Origin of changes that came from the server, so they aren't sent back. */
export const REMOTE = "remote";

function toBase64(bytes: Uint8Array) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

interface Joined {
  error?: string;
  state: string;
  awareness: string;
  /** Nobody has filled this document yet: we should. */
  seed: boolean;
  seeded: boolean;
  /** Names the document's history. Only edits from the same history can be merged. */
  epoch: string;
}

interface Handlers {
  /** Fill the empty document with the page's saved content. */
  fill: (doc: Y.Doc) => Promise<void>;
  /** Something that isn't connected, like an old phone app, rewrote the page. */
  replace: (content: string) => void;
  /** Edits flow in both directions again, and nothing was lost in between. */
  caughtUp: () => void;
  /** The connection is gone. Edits stay here for now. */
  lost: () => void;
  /** This document can't be merged with the server's any more: open the page again. */
  outdated: () => void;
  /** The page was locked, moved or deleted. The server has everything typed so far. */
  closed: () => void;
}

/**
 * opening: waiting for the document.
 * live: edits are relayed as they happen.
 * away: was live, and will merge when the connection is back.
 * alone: opened without a connection, from the last saved content.
 */
type State = "opening" | "live" | "away" | "alone";

export type Live = ReturnType<typeof openLive>;

/** The shared document behind one open page. */
export function openLive(pageId: string, password: string | undefined, on: Handlers) {
  const socket = getSocket();
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  let state: State = "opening";
  let epoch = "";
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let opened!: () => void;
  let failed!: (err: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => {
    opened = resolve;
    failed = reject;
  });

  const wait = (ms: number, then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, ms);
  };

  function goLive() {
    clearTimeout(timer);
    state = "live";
    // Also tells the server about our cursor again after a lost connection.
    awareness.setLocalState(awareness.getLocalState());
    opened();
  }

  async function goAlone() {
    clearTimeout(timer);
    if (state !== "opening" || closed) return;
    state = "alone";
    socket.emit("collab:leave", { pageId });
    try {
      await on.fill(doc);
      opened();
    } catch (err) {
      failed(err);
    }
    // The server was there but didn't answer in time: try again later.
    wait(15_000, () => socket.connected && on.outdated());
  }

  async function seed(joinedEpoch: string) {
    epoch = joinedEpoch;
    clearTimeout(timer);
    try {
      await on.fill(doc);
    } catch (err) {
      failed(err);
      return;
    }
    if (closed || state !== "opening") return;
    socket.emit("collab:update", { pageId, update: toBase64(Y.encodeStateAsUpdate(doc)) });
    socket.emit("collab:seeded", { pageId });
    goLive();
  }

  function join() {
    socket
      .timeout(JOIN_TIMEOUT)
      .emit("collab:join", { pageId, password }, (err: Error | null, res: Joined) => {
        if (closed) return;
        if (state === "opening") {
          if (err || res.error) return void goAlone();
          applyAwareness(res.awareness);
          if (res.seed) return void seed(res.epoch);
          Y.applyUpdate(doc, fromBase64(res.state), REMOTE);
          epoch = res.epoch;
          if (res.seeded) goLive();
          // Another device is filling the page this very moment.
          else wait(6000, goAlone);
        } else if (state === "away") {
          if (err) return wait(5000, () => socket.connected && join());
          if (res.error || !res.seeded || res.epoch !== epoch) return on.outdated();
          const theirs = fromBase64(res.state);
          Y.applyUpdate(doc, theirs, REMOTE);
          applyAwareness(res.awareness);
          const missing = Y.encodeStateAsUpdate(doc, Y.encodeStateVectorFromUpdate(theirs));
          socket.emit("collab:update", { pageId, update: toBase64(missing) });
          goLive();
          on.caughtUp();
        }
      });
  }

  const applyAwareness = (update: string) => applyAwarenessUpdate(awareness, fromBase64(update), REMOTE);

  const mine = <T extends { pageId: string }>(handler: (msg: T) => void) => (msg: T) => {
    if (msg.pageId === pageId && !closed) handler(msg);
  };
  const handlers = {
    connect: () => {
      if (state === "opening" || state === "away") join();
      else if (state === "alone") on.outdated();
    },
    disconnect: () => {
      if (state !== "live") return;
      state = "away";
      const others = [...awareness.getStates().keys()].filter((id) => id !== doc.clientID);
      removeAwarenessStates(awareness, others, REMOTE);
      on.lost();
    },
    "collab:update": mine<{ pageId: string; update: string }>(({ update }) => {
      if (state !== "alone") Y.applyUpdate(doc, fromBase64(update), REMOTE);
    }),
    "collab:awareness": mine<{ pageId: string; update: string }>(({ update }) => {
      if (state !== "alone") applyAwareness(update);
    }),
    "collab:seed": mine(() => void (state === "opening" && seed(epoch))),
    "collab:seeded": mine(() => state === "opening" && goLive()),
    "collab:replace": mine<{ pageId: string; content: string }>(({ content }) => state === "live" && on.replace(content)),
    "collab:closed": mine(() => on.closed()),
  };
  for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler as () => void);

  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin !== REMOTE && state === "live") socket.emit("collab:update", { pageId, update: toBase64(update) });
  });
  awareness.on("update", (changes: Record<"added" | "updated" | "removed", number[]>, origin: unknown) => {
    if (origin === REMOTE || state !== "live") return;
    const changed = [...changes.added, ...changes.updated, ...changes.removed];
    socket.emit("collab:awareness", { pageId, update: toBase64(encodeAwarenessUpdate(awareness, changed)) });
  });

  if (socket.connected) join();
  else if (onlineManager.isOnline()) {
    socket.connect();
    wait(JOIN_TIMEOUT, goAlone);
  } else void goAlone();

  return {
    doc,
    awareness,
    ready,
    get state() {
      return state;
    },
    close() {
      closed = true;
      clearTimeout(timer);
      for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler as () => void);
      if (socket.connected) socket.emit("collab:leave", { pageId });
      awareness.destroy();
      doc.destroy();
    },
  };
}
