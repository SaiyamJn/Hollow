import { account, b64, call, docWith, join_, library, live, newPage, next, textOf, wait } from "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { prisma } from "../src/lib/prisma";
import { flushDocs } from "../src/sockets/collab";

test("a page that was opened but never filled can't blank the content", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  await call("PUT", `/pages/${page.id}`, token, { content: "kept" });
  const a = await live(token);
  const first = await join_(a, page.id);
  assert.deepEqual([first.seed, first.seeded], [true, false]);
  a.emit("collab:leave", { pageId: page.id });
  await wait(50);
  await flushDocs();
  assert.equal(await prisma.pageDocState.count({ where: { pageId: page.id } }), 0);
  assert.equal((await join_(await live(token), page.id)).seed, true);
});

test("if the first client leaves before filling the page, the next one is asked", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const [a, b] = [await live(token), await live(token)];
  assert.equal((await join_(a, page.id)).seed, true);
  assert.equal((await join_(b, page.id)).seed, false);
  const asked = next(b, "collab:seed");
  a.disconnect();
  assert.equal((await asked).pageId, page.id);
});

test("a page left before it finished opening doesn't stay open", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const [a, b] = [await live(token), await live(token)];
  const joining = join_(a, page.id);
  a.emit("collab:leave", { pageId: page.id });
  await joining;
  await wait(30);
  assert.equal((await join_(b, page.id)).seed, true);

  // Leaving and coming straight back ends up inside.
  const again = join_(b, page.id);
  b.emit("collab:leave", { pageId: page.id });
  const back = join_(b, page.id);
  await Promise.all([again, back]);
  assert.equal((await back).seed, true);
  assert.equal((await join_(a, page.id)).seed, false);
});

test("edits reach other clients and survive everyone leaving", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const [a, b] = [await live(token), await live(token)];
  const joined = await join_(a, page.id);
  await join_(b, page.id);
  const relayed = next(b, "collab:update");
  const told = next(b, "collab:seeded");
  a.emit("collab:update", { pageId: page.id, update: b64(Y.encodeStateAsUpdate(docWith("hello"))) });
  a.emit("collab:seeded", { pageId: page.id });
  await Promise.all([relayed, told]);
  a.disconnect();
  b.disconnect();
  await wait(50);
  await flushDocs();

  const stored = await prisma.pageDocState.findUniqueOrThrow({ where: { pageId: page.id } });
  assert.ok(stored.state.startsWith("h1."));
  assert.equal(stored.epoch, joined.epoch);
  const again = await join_(await live(token), page.id);
  assert.deepEqual([again.seed, again.seeded, again.epoch], [false, true, joined.epoch]);
  assert.match(textOf(again.state), /hello/);
});

test("malformed live messages don't take the server down", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const a = await live(token);
  await join_(a, page.id);
  for (const event of ["collab:update", "collab:awareness", "collab:leave", "collab:seeded", "collab:join"]) {
    a.emit(event);
    a.emit(event, null);
    a.emit(event, { pageId: 5, update: {} });
    a.emit(event, { pageId: page.id, update: "AAECAwQFBgcICQ==" });
  }
  await wait(100);
  assert.equal((await call("GET", "/health")).status, 200);
  assert.equal(a.connected, true);
});

test("a plain save while the page is open elsewhere reaches the open editor", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const a = await live(token);
  await join_(a, page.id);
  a.emit("collab:update", { pageId: page.id, update: b64(Y.encodeStateAsUpdate(docWith("web"))) });
  a.emit("collab:seeded", { pageId: page.id });
  await wait(30);

  let replaced: any = null;
  a.on("collab:replace", (msg) => (replaced = msg));
  await call("PUT", `/pages/${page.id}`, token, { content: "from web" }, { "x-hollow-collab": "1" });
  await wait(30);
  assert.equal(replaced, null);
  await call("PUT", `/pages/${page.id}`, token, { content: "from phone" });
  await wait(30);
  assert.deepEqual(replaced, { pageId: page.id, content: "from phone" });

  // With nobody connected, the saved content wins over the stored document.
  a.disconnect();
  await wait(50);
  await flushDocs();
  assert.equal(await prisma.pageDocState.count({ where: { pageId: page.id } }), 1);
  await call("PUT", `/pages/${page.id}`, token, { content: "from phone again" });
  assert.equal(await prisma.pageDocState.count({ where: { pageId: page.id } }), 0);
  assert.equal((await join_(await live(token), page.id)).seed, true);
});

test("locking a section while a page is open stores the document under the new key", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const a = await live(token);
  await join_(a, page.id);
  a.emit("collab:update", { pageId: page.id, update: b64(Y.encodeStateAsUpdate(docWith("private words"))) });
  a.emit("collab:seeded", { pageId: page.id });
  await wait(30);
  const closed = next(a, "collab:closed");
  assert.equal((await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "password-one" })).status, 200);
  assert.deepEqual(await closed, { pageId: page.id, reason: "locked" });

  const stored = await prisma.pageDocState.findUniqueOrThrow({ where: { pageId: page.id } });
  assert.ok(!stored.state.startsWith("h1."));
  assert.match((await join_(a, page.id)).error, /locked/);
  assert.match(textOf((await join_(a, page.id, "password-one")).state), /private words/);
});

test("renaming a page updates links in saved content, open documents and stored ones", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const target = await newPage(token, secs[0].id, "Target");
  const open = await newPage(token, secs[0].id, "Open");
  const content = JSON.stringify([{ type: "paragraph", content: [{ type: "text", text: "see [[Target]]", styles: {} }] }]);
  await call("PUT", `/pages/${open.id}`, token, { content });
  const a = await live(token);
  await join_(a, open.id);
  a.emit("collab:update", { pageId: open.id, update: b64(Y.encodeStateAsUpdate(docWith("see [[Target]]"))) });
  a.emit("collab:seeded", { pageId: open.id });
  await wait(30);

  const pushed = next(a, "collab:update");
  assert.equal((await call("PATCH", `/pages/${target.id}`, token, { title: 'New "name"' })).status, 200);
  await pushed;
  const saved = JSON.parse((await call("GET", `/pages/${open.id}`, token)).body.content);
  assert.equal(saved[0].content[0].text, 'see [[New "name"]]');

  a.disconnect();
  await wait(50);
  await flushDocs();
  const again = await join_(await live(token), open.id);
  assert.match(textOf(again.state), /\[\[New "name"\]\]/);
  const back = await call("GET", `/pages/${target.id}/backlinks`, token);
  assert.deepEqual(back.body.map((p: any) => p.id), [open.id]);
});
