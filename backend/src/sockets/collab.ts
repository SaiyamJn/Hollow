// Live editing and live sync over WebSockets.
//
// Each open page has one server-side Y.Doc. Clients send incremental Yjs
// updates (commutative and idempotent, so concurrent edits merge instead of
// last-write-wins). The server applies every update to its own copy, relays it
// to the page's room, and keeps an encrypted snapshot in Postgres.
//
// Rules that keep content safe:
// - A document is only stored once someone has filled it ("seeded"). An opened
//   page that was never filled must not overwrite anything.
// - Each stored history has an `epoch`. A client that comes back with offline
//   edits may only merge into the same epoch; merging two histories of one page
//   would duplicate every block.
// - Whatever changes the stored form of a page (locking, moving, deleting)
//   runs inside `withDocsClosed`, which flushes and detaches live documents first.
import { randomUUID } from "crypto";
import type { Server, Socket } from "socket.io";
import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import { HttpError } from "../lib/http";
import { prisma } from "../lib/prisma";
import { openContent, sealContent, sectionKey } from "../lib/vault";
import { renameInDoc } from "../lib/wikiLinks";
import { readSession } from "../middleware/auth";

const SAVE_DELAY_MS = 2000;
const RETRY_DELAY_MS = 10_000;
/** Keep a document in memory briefly after the last editor leaves, so a reload rejoins it. */
const LINGER_MS = 15_000;

interface LiveDoc {
  pageId: string;
  doc: Y.Doc;
  awareness: Awareness;
  /** Socket id → awareness client ids that came from it. */
  clients: Map<string, Set<number>>;
  /** AES key when the page's section is locked. */
  key: Buffer | null;
  epoch: string;
  seeded: boolean;
  /** Socket that was asked to fill an empty document. */
  seeder: string | null;
  dirty: boolean;
  closed: boolean;
  saveTimer?: NodeJS.Timeout;
  lingerTimer?: NodeJS.Timeout;
  saving: Promise<void>;
}

type Ack = (res: {
  error?: string;
  state?: string;
  awareness?: string;
  seed?: boolean;
  seeded?: boolean;
  epoch?: string;
}) => void;

const docs = new Map<string, LiveDoc>();
/** Pages whose stored form is being rewritten. Joins wait for these. */
const gates = new Map<string, Promise<void>>();
let io: Server | null = null;

const room = (pageId: string) => `collab:${pageId}`;
const toB64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const fromB64 = (text: string) => new Uint8Array(Buffer.from(text, "base64"));

export function emitToUser(userId: string, event: string, data: unknown = {}) {
  io?.to(`user:${userId}`).emit(event, data);
}

/** Tell devices their session is over, then drop their connection. */
export function endLiveSessions(sessionIds: string[]) {
  if (!io || sessionIds.length === 0) return;
  const rooms = sessionIds.map((id) => `session:${id}`);
  io.to(rooms).emit("session:ended");
  io.in(rooms).disconnectSockets(true);
}

// ── Storage ─────────────────────────────────────────────────────────────────

async function store(live: LiveDoc) {
  if (!live.seeded || !live.dirty) return;
  live.dirty = false;
  const state = sealContent(toB64(Y.encodeStateAsUpdate(live.doc)), live.key);
  try {
    await prisma.pageDocState.upsert({
      where: { pageId: live.pageId },
      create: { pageId: live.pageId, state, epoch: live.epoch },
      update: { state, epoch: live.epoch },
    });
  } catch (err: any) {
    if (err?.code === "P2003") return; // page no longer exists
    console.error(`Couldn't store document for page ${live.pageId}:`, err);
    live.dirty = true;
    scheduleSave(live, RETRY_DELAY_MS);
  }
}

/** Saves run one after another so an older snapshot can never land last. */
function save(live: LiveDoc): Promise<void> {
  clearTimeout(live.saveTimer);
  live.saving = live.saving.then(() => store(live));
  return live.saving;
}

function scheduleSave(live: LiveDoc, delay = SAVE_DELAY_MS) {
  clearTimeout(live.saveTimer);
  live.saveTimer = setTimeout(() => void save(live), delay);
}

function evict(live: LiveDoc) {
  live.closed = true;
  clearTimeout(live.saveTimer);
  clearTimeout(live.lingerTimer);
  if (docs.get(live.pageId) === live) docs.delete(live.pageId);
  live.awareness.destroy();
  live.doc.destroy();
}

function linger(live: LiveDoc) {
  clearTimeout(live.lingerTimer);
  live.lingerTimer = setTimeout(async () => {
    await save(live);
    if (live.clients.size > 0 || live.closed) return;
    if (live.seeded && live.dirty) linger(live); // storing failed: keep the only copy
    else evict(live);
  }, LINGER_MS);
}

/** Flush every open document, e.g. before the process stops. */
export async function flushDocs() {
  await Promise.all([...docs.values()].map(save));
}

// ── Used by REST routes ─────────────────────────────────────────────────────

/**
 * Run work that rewrites how pages are stored. Live documents are flushed and
 * detached first, and nobody can rejoin until the work is done.
 */
export async function withDocsClosed<T>(pageIds: string[], reason: string, work: () => Promise<T>): Promise<T> {
  for (const id of pageIds) while (gates.has(id)) await gates.get(id);
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  for (const id of pageIds) gates.set(id, gate);

  const live = pageIds.flatMap((id) => docs.get(id) ?? []);
  try {
    for (const entry of live) entry.closed = true;
    await Promise.all(live.map(save));
    return await work();
  } finally {
    for (const entry of live) {
      evict(entry);
      io?.to(room(entry.pageId)).emit("collab:closed", { pageId: entry.pageId, reason });
      io?.in(room(entry.pageId)).socketsLeave(room(entry.pageId));
    }
    for (const id of pageIds) gates.delete(id);
    open();
  }
}

/**
 * Called after a plain REST save. `fromLive` means the writer is connected to
 * the live document, so the document already has the change. Otherwise the saved
 * content is newer than any document we hold.
 */
export async function contentSaved(pageId: string, content: string, fromLive: boolean) {
  const live = docs.get(pageId);
  if (live && fromLive) return;
  if (live && live.clients.size > 0) {
    // Someone has the page open: let one of them apply it, and everyone follows.
    const [first] = live.clients.keys();
    io?.to(first).emit("collab:replace", { pageId, content });
    return;
  }
  if (live) evict(live);
  await prisma.pageDocState.deleteMany({ where: { pageId } });
}

/** Rename `[[links]]` inside a page's document, open or stored. Unlocked pages only. */
export async function renameLinksInDoc(pageId: string, from: string, to: string) {
  const live = docs.get(pageId);
  if (live) {
    const before = Y.encodeStateVector(live.doc);
    if (!renameInDoc(live.doc, from, to)) return;
    io?.to(room(pageId)).emit("collab:update", {
      pageId,
      update: toB64(Y.encodeStateAsUpdate(live.doc, before)),
    });
    live.dirty = true;
    scheduleSave(live);
    return;
  }
  const stored = await prisma.pageDocState.findUnique({
    where: { pageId },
    include: { page: { include: { section: true } } },
  });
  if (!stored || stored.page.section.isLocked) return;
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fromB64(await openContent(stored.state, null, stored.page.section, undefined)));
  } catch {
    return; // unreadable snapshot: the next open starts from the saved content
  }
  if (renameInDoc(doc, from, to)) {
    const state = sealContent(toB64(Y.encodeStateAsUpdate(doc)), null);
    await prisma.pageDocState.updateMany({ where: { pageId }, data: { state } });
  }
}

// ── Joining ─────────────────────────────────────────────────────────────────

async function openDoc(pageId: unknown, password: unknown, userId: string): Promise<LiveDoc> {
  if (typeof pageId !== "string") throw new HttpError(400, "Not found");
  for (;;) {
    while (gates.has(pageId)) await gates.get(pageId);
    const page = await prisma.page.findUnique({
      where: { id: pageId },
      include: { section: { include: { notebook: true } }, docState: true },
    });
    const section = page?.section;
    if (
      !page ||
      !section ||
      page.deletedAt ||
      section.deletedAt ||
      section.notebook.deletedAt ||
      section.notebook.ownerId !== userId
    ) {
      throw new HttpError(404, "Not found");
    }
    const secret = typeof password === "string" ? password : undefined;
    const key = await sectionKey(section, secret);

    const doc = new Y.Doc();
    let seeded = false;
    if (page.docState && !docs.has(pageId)) {
      try {
        Y.applyUpdate(doc, fromB64(await openContent(page.docState.state, key, section, secret)));
        seeded = true;
      } catch (err) {
        console.error(`Stored document for page ${pageId} is unreadable, starting from its content:`, err);
      }
    }
    // Everything above was async: start over if the page was rewritten meanwhile.
    if (gates.has(pageId)) continue;

    const existing = docs.get(pageId);
    if (existing) return existing;

    const awareness = new Awareness(doc);
    awareness.setLocalState(null); // the server isn't a collaborator
    const live: LiveDoc = {
      pageId,
      doc,
      awareness,
      clients: new Map(),
      key,
      epoch: seeded ? page.docState!.epoch : randomUUID(),
      seeded,
      seeder: null,
      dirty: false,
      closed: false,
      saving: Promise.resolve(),
    };
    awareness.on("update", ({ added }: { added: number[] }, origin: unknown) => {
      const ids = typeof origin === "string" ? live.clients.get(origin) : undefined;
      added.forEach((id) => ids?.add(id));
    });
    docs.set(pageId, live);
    return live;
  }
}

function leave(socket: Socket, pageId: string) {
  const live = docs.get(pageId);
  const awarenessIds = live?.clients.get(socket.id);
  if (!live || !awarenessIds) return;
  live.clients.delete(socket.id);
  void socket.leave(room(pageId));

  if (awarenessIds.size > 0) {
    removeAwarenessStates(live.awareness, [...awarenessIds], null);
    const update = toB64(encodeAwarenessUpdate(live.awareness, [...awarenessIds]));
    io?.to(room(pageId)).emit("collab:awareness", { pageId, update });
  }
  if (live.seeder === socket.id) {
    const [next] = live.clients.keys();
    live.seeder = next ?? null;
    if (next && !live.seeded) io?.to(next).emit("collab:seed", { pageId });
  }
  if (live.clients.size === 0) {
    void save(live);
    linger(live);
  }
}

export function registerCollab(server: Server) {
  io = server;

  // Same JWT + AuthSession check as REST, carried in the Socket.io handshake.
  server.use(async (socket, next) => {
    try {
      const { session } = await readSession(socket.handshake.auth?.token);
      if (!session) return next(new Error("Unauthorized"));
      socket.data.userId = session.userId;
      socket.data.sessionId = session.id;
      next();
    } catch (err) {
      console.error("Socket sign-in check failed:", err);
      next(new Error("Unavailable"));
    }
  });

  server.on("connection", (socket) => {
    void socket.join([`user:${socket.data.userId}`, `session:${socket.data.sessionId}`]);

    /** One bad message must never take the server down. */
    const on = (event: string, handler: (msg: any, ack?: Ack) => void | Promise<void>) => {
      socket.on(event, async (msg: unknown, ack: unknown) => {
        const reply = typeof ack === "function" ? (ack as Ack) : undefined;
        try {
          await handler(msg ?? {}, reply);
        } catch (err) {
          if (!(err instanceof HttpError)) console.error(`${event} failed:`, err);
          reply?.({ error: err instanceof HttpError ? err.message : "Couldn't open live editing" });
        }
      });
    };

    /** The live document, if this socket has joined it and it is still open. */
    const joined = (pageId: unknown) => {
      const live = typeof pageId === "string" ? docs.get(pageId) : undefined;
      return live && !live.closed && live.clients.has(socket.id) ? live : undefined;
    };

    // Joining takes a moment and leaving doesn't: run them in order, or leaving
    // right after opening a page would be missed and the page stay "open" forever.
    let turn: Promise<unknown> = Promise.resolve();
    const inTurn = (work: () => unknown) => (turn = turn.catch(() => undefined).then(work)) as Promise<void>;

    on("collab:join", ({ pageId, password }, ack) => inTurn(async () => {
      const live = await openDoc(pageId, password, socket.data.userId);
      if (!socket.connected) {
        if (live.clients.size === 0) linger(live);
        return;
      }
      clearTimeout(live.lingerTimer);
      if (!live.clients.has(socket.id)) live.clients.set(socket.id, new Set());
      if (!live.seeded && !live.seeder) live.seeder = socket.id;
      void socket.join(room(live.pageId));
      ack?.({
        state: toB64(Y.encodeStateAsUpdate(live.doc)),
        awareness: toB64(encodeAwarenessUpdate(live.awareness, [...live.awareness.getStates().keys()])),
        seed: !live.seeded && live.seeder === socket.id,
        seeded: live.seeded,
        epoch: live.epoch,
      });
    }));

    /** Sent once the asked client has filled an empty document. */
    on("collab:seeded", ({ pageId }) => {
      const live = joined(pageId);
      if (!live || live.seeded || live.seeder !== socket.id) return;
      live.seeded = true;
      live.seeder = null;
      live.dirty = true;
      socket.to(room(pageId)).emit("collab:seeded", { pageId });
      scheduleSave(live);
    });

    on("collab:update", ({ pageId, update }) => {
      const live = joined(pageId);
      if (!live || typeof update !== "string") return;
      Y.applyUpdate(live.doc, fromB64(update), socket.id);
      socket.to(room(pageId)).emit("collab:update", { pageId, update });
      live.dirty = true;
      if (live.seeded) scheduleSave(live);
    });

    // Presence: cursors, selections, names. Kept on the server for late joiners.
    on("collab:awareness", ({ pageId, update }) => {
      const live = joined(pageId);
      if (!live || typeof update !== "string") return;
      applyAwarenessUpdate(live.awareness, fromB64(update), socket.id);
      socket.to(room(pageId)).emit("collab:awareness", { pageId, update });
    });

    on("collab:leave", ({ pageId }) =>
      inTurn(() => {
        if (typeof pageId === "string") leave(socket, pageId);
      })
    );

    socket.on("disconnect", () => {
      for (const live of [...docs.values()]) leave(socket, live.pageId);
    });
  });
}
