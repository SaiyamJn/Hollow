// End-to-end checks against a real Postgres. Needs DATABASE_URL to point at a
// database that can be written to; every run uses its own throwaway accounts.
import "./env";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before } from "node:test";
import { io as connect, type Socket } from "socket.io-client";
import * as Y from "yjs";
import { createServer } from "../src/app";
import { prisma } from "../src/lib/prisma";

const { server, io } = createServer();
const sockets: Socket[] = [];
let base = "";

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  for (const s of sockets) s.disconnect();
  await prisma.user.deleteMany({ where: { username: { startsWith: `t${run}` } } });
  await io.close();
  await prisma.$disconnect();
});

type Res = { status: number; body: any; headers: Headers };

export async function call(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const form = body instanceof FormData;
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined && !form ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : form ? body : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: any = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed, headers: res.headers };
}

let n = 0;
const run = `${process.pid.toString(36)}${Date.now().toString(36)}`;
export async function account(extra: object = {}) {
  const id = `t${run}${n++}`;
  const res = await call("POST", "/auth/register", undefined, {
    email: `${id}@hollow.test`,
    username: id,
    password: "correct horse",
    name: "Test",
    ...extra,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { id, token: res.body.token as string, userId: res.body.user.id as string };
}

export async function library(token: string, sections = 1) {
  const nb = (await call("POST", "/notebooks", token, { title: "Book" })).body;
  const secs = [];
  for (let i = 0; i < sections; i++) {
    secs.push((await call("POST", `/notebooks/${nb.id}/sections`, token, { title: `S${i}` })).body);
  }
  return { nb, secs };
}

export const newPage = async (token: string, sectionId: string, title: string, headers = {}) =>
  (await call("POST", `/sections/${sectionId}/pages`, token, { title }, headers)).body;

export const pw = (password: string) => ({ "x-section-password": password });

export function live(token: string): Promise<Socket> {
  const socket = connect(base, { auth: { token }, transports: ["websocket"], forceNew: true });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
  });
}

export const join_ = (s: Socket, pageId: string, password?: string): Promise<any> =>
  new Promise((resolve) => s.emit("collab:join", { pageId, password }, resolve));
export const next = (s: Socket, event: string): Promise<any> => new Promise((resolve) => s.once(event, resolve));
export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

export function docWith(text: string) {
  const doc = new Y.Doc();
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(text)]);
  doc.getXmlFragment("document-store").insert(0, [p]);
  return doc;
}
export const textOf = (state: string) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(Buffer.from(state, "base64")));
  return doc.getXmlFragment("document-store").toString();
};
