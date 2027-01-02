import { account, call, library, newPage, pw, wait } from "./setup";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { prisma } from "../src/lib/prisma";

test("moving a page between locked sections re-encrypts it", async () => {
  const { token } = await account();
  const { secs } = await library(token, 3);
  const page = await newPage(token, secs[0].id, "Secret");
  await call("PUT", `/pages/${page.id}`, token, { content: "the body" });
  await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "password-one" });
  await call("POST", `/sections/${secs[1].id}/lock`, token, { password: "password-two" });

  const move = (sectionId: string, headers = {}) => call("PATCH", `/pages/${page.id}`, token, { sectionId }, headers);
  assert.equal((await move(secs[1].id)).status, 423);
  assert.equal((await move(secs[1].id, pw("password-one"))).status, 401);
  const moved = await move(secs[1].id, { ...pw("password-one"), "x-target-section-password": "password-two" });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal((await call("GET", `/pages/${page.id}`, token, undefined, pw("password-two"))).body.content, "the body");
  assert.equal((await call("GET", `/pages/${page.id}`, token, undefined, pw("password-one"))).status, 401);

  // and back out into an open one
  assert.equal((await move(secs[2].id, pw("password-two"))).status, 200);
  assert.equal((await call("GET", `/pages/${page.id}`, token)).body.content, "the body");
});

test("pages damaged by the old move bug can be recovered with the shared password", async () => {
  const { token } = await account();
  const { nb, secs } = await library(token, 2);
  const page = await newPage(token, secs[0].id, "Stranded");
  await call("PUT", `/pages/${page.id}`, token, { content: "still here" });
  assert.equal((await call("POST", `/notebooks/${nb.id}/lock`, token, { password: "one-password" })).status, 200);
  // What the old server did: change the section, keep the ciphertext.
  await prisma.page.update({ where: { id: page.id }, data: { sectionId: secs[1].id } });
  assert.equal((await call("GET", `/pages/${page.id}`, token, undefined, pw("one-password"))).body.content, "still here");
  assert.equal((await call("POST", `/notebooks/${nb.id}/remove-lock`, token, { password: "one-password" })).status, 200);
  assert.equal((await call("GET", `/pages/${page.id}`, token)).body.content, "still here");
});

test("removing a lock changes nothing when a page can't be read", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "Broken");
  await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "password-one" });
  const cipher = Buffer.alloc(60, 7).toString("base64");
  await prisma.page.update({ where: { id: page.id }, data: { content: cipher } });
  const res = await call("POST", `/sections/${secs[0].id}/remove-lock`, token, { password: "password-one" });
  assert.equal(res.status, 422);
  const row = await prisma.page.findUniqueOrThrow({ where: { id: page.id }, include: { section: true } });
  assert.equal(row.content, cipher);
  assert.equal(row.section.isLocked, true);
});

test("locking and reordering don't count as edits", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const a = await newPage(token, secs[0].id, "A");
  const b = await newPage(token, secs[0].id, "B");
  const stamp = async () => (await prisma.page.findUniqueOrThrow({ where: { id: a.id } })).updatedAt.getTime();
  const before = await stamp();
  await call("POST", `/sections/${secs[0].id}/pages/reorder`, token, { ids: [b.id, a.id] });
  await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "password-one" });
  await call("POST", `/sections/${secs[0].id}/remove-lock`, token, { password: "password-one" });
  assert.equal(await stamp(), before);
});

test("guessing a section password is slowed down", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "password-one" });
  const guess = (password: string) => call("POST", `/sections/${secs[0].id}/unlock`, token, { password });
  for (let i = 0; i < 10; i++) assert.equal((await guess(`wrong-${i}`)).status, 401);
  assert.equal((await guess("password-one")).status, 429);
});

test("edits made offline can't bury newer ones", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const first = (await call("PUT", `/pages/${page.id}`, token, { content: "1" })).body.updatedAt;
  await wait(5);
  assert.equal((await call("PUT", `/pages/${page.id}`, token, { content: "2", baseUpdatedAt: first })).status, 200);
  const late = await call("PUT", `/pages/${page.id}`, token, { content: "old", baseUpdatedAt: first });
  assert.equal(late.status, 409);
  assert.equal((await call("GET", `/pages/${page.id}`, token)).body.content, "2");
});

test("uploads are sealed on disk, keep their name and can't run script", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  const send = async (name: string, type: string, body: string) => {
    const form = new FormData();
    form.append("file", new Blob([body], { type }), name);
    const res = await call("POST", `/pages/${page.id}/uploads`, token, form);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  };

  const text = await send("résumé ✓.txt", "text/plain", "hello range");
  assert.equal(text.filename, "résumé ✓.txt");
  const dir = join(process.env.UPLOAD_DIR!, page.id);
  assert.ok(!readFileSync(join(dir, readdirSync(dir)[0])).includes("hello range"));
  const whole = await call("GET", text.url);
  assert.equal(whole.body, "hello range");
  assert.match(whole.headers.get("content-disposition")!, /^inline; filename\*=UTF-8''r%C3%A9sum%C3%A9/);
  const part = await call("GET", text.url, undefined, undefined, { Range: "bytes=6-10" });
  assert.deepEqual([part.status, part.body, part.headers.get("content-range")], [206, "range", "bytes 6-10/11"]);

  const html = await send("x.html", "text/html", "<script>1</script>");
  const served = await call("GET", html.url);
  assert.equal(served.headers.get("content-type"), "application/octet-stream");
  assert.match(served.headers.get("content-disposition")!, /^attachment/);
  const svg = await send("x.svg", "image/svg+xml", "<svg/>");
  assert.match((await call("GET", svg.url)).headers.get("content-security-policy")!, /sandbox/);
  assert.equal((await call("GET", text.url.replace(/token=.*/, "token=nope"))).status, 401);

  assert.equal((await call("DELETE", `/sections/${secs[0].id}?permanent=true`, token)).status, 204);
  assert.ok(!readdirSync(process.env.UPLOAD_DIR!).includes(page.id));
});

test("notebooks and sections go through the recycle bin", async () => {
  const { token } = await account();
  const { nb, secs } = await library(token, 2);
  const page = await newPage(token, secs[0].id, "P");
  assert.equal((await call("DELETE", `/sections/${secs[0].id}`, token)).status, 204);
  assert.equal((await call("GET", `/pages/${page.id}`, token)).status, 404);
  assert.equal((await call("GET", "/pages/recent", token)).body.length, 0);
  let bin = (await call("GET", "/notebooks/trash", token)).body;
  assert.deepEqual(bin.sections.map((s: any) => [s.id, s.pages, s.notebookTitle]), [[secs[0].id, 1, "Book"]]);
  assert.equal((await call("POST", `/sections/${secs[0].id}/restore`, token)).status, 200);
  assert.equal((await call("GET", `/pages/${page.id}`, token)).status, 200);

  assert.equal((await call("DELETE", `/notebooks/${nb.id}`, token)).status, 204);
  assert.equal((await call("GET", "/notebooks", token)).body.length, 0);
  bin = (await call("GET", "/notebooks/trash", token)).body;
  assert.deepEqual(bin.notebooks.map((b: any) => [b.id, b.sections, b.pages]), [[nb.id, 2, 1]]);
  assert.equal((await call("DELETE", `/notebooks/${nb.id}?permanent=true`, token)).status, 204);
  assert.equal(await prisma.page.count({ where: { id: page.id } }), 0);
});

test("deleting twice, from two devices or a repeated request, still leaves it in the bin", async () => {
  const { token } = await account();
  const { nb, secs } = await library(token, 1);
  const page = await newPage(token, secs[0].id, "P");
  const note = (await call("POST", "/quick-notes", token, { content: "N" })).body;
  const task = (await call("POST", "/tasks", token, { title: "T" })).body;
  for (const path of [`/pages/${page.id}`, `/quick-notes/${note.id}`, `/tasks/${task.id}`, `/sections/${secs[0].id}`, `/notebooks/${nb.id}`]) {
    for (const _ of [1, 2]) assert.equal((await call("DELETE", path, token)).status, 204, path);
  }
  for (const path of [`/notebooks/${nb.id}`, `/sections/${secs[0].id}`, `/pages/${page.id}`, `/quick-notes/${note.id}`, `/tasks/${task.id}`]) {
    assert.equal((await call("POST", `${path}/restore`, token)).status, 200, path);
  }
});

test("a task added offline arrives once, and stays its owner's", async () => {
  const { token } = await account();
  const id = randomUUID();
  const first = await call("POST", "/tasks", token, { id, title: "Once", starred: true });
  await call("PATCH", `/tasks/${id}`, token, { title: "Once, renamed" });
  const again = await call("POST", "/tasks", token, { id, title: "Once", starred: true });
  assert.deepEqual([first.status, first.body.id, again.status, again.body.title], [201, id, 200, "Once, renamed"]);
  assert.equal((await call("GET", "/tasks", token)).body.length, 1);
  const stranger = await account();
  assert.equal((await call("POST", "/tasks", stranger.token, { id, title: "Mine now" })).status, 409);
});

test("the daily note is created once, even for two quick taps, and opens when locked", async () => {
  const { token } = await account();
  const both = await Promise.all([1, 2].map(() => call("POST", "/pages/daily", token, { date: "2027-01-01" })));
  assert.equal(both[0].body.notebookId, both[1].body.notebookId);
  await call("POST", `/sections/${both[0].body.sectionId}/lock`, token, { password: "password-one" });
  assert.equal((await call("POST", "/pages/daily", token, { date: "2027-01-02" })).status, 423);
  assert.equal((await call("POST", "/pages/daily", token, { date: "2027-01-02" }, pw("password-one"))).status, 200);
});

test("search looks inside pages, notes and tasks but not locked content", async () => {
  const { token } = await account();
  const { secs } = await library(token, 2);
  const text = (t: string) => JSON.stringify([{ type: "paragraph", content: [{ type: "text", text: t, styles: {} }] }]);
  const a = await newPage(token, secs[0].id, "Plants");
  await call("PUT", `/pages/${a.id}`, token, { content: text("The fiddle leaf fig needs light") });
  const b = await newPage(token, secs[1].id, "Locked fig");
  await call("PUT", `/pages/${b.id}`, token, { content: text("secret fiddle") });
  await call("POST", `/sections/${secs[1].id}/lock`, token, { password: "password-one" });
  await call("POST", "/quick-notes", token, { title: "Shop", kind: "list", items: [{ id: "1", text: "Fiddle strings", done: false }] });
  await call("POST", "/tasks", token, { title: "Water it", description: "the fiddle one" });

  const found = (await call("GET", "/search?q=fiddle", token)).body;
  assert.deepEqual(found.pages.map((p: any) => p.id), [a.id]);
  assert.match(found.pages[0].snippet, /fiddle leaf fig/);
  assert.deepEqual([found.notes.length, found.tasks.length], [1, 1]);
  const byTitle = (await call("GET", "/search?q=fig", token)).body.pages;
  assert.deepEqual(byTitle.map((p: any) => p.id).sort(), [a.id, b.id].sort());
});

test("a deleted subtask can be brought back, and comes back only once with its parent", async () => {
  const { token } = await account();
  const parent = (await call("POST", "/tasks", token, { title: "Parent" })).body;
  const [x, y] = await Promise.all(
    ["X", "Y"].map(async (title) => (await call("POST", "/tasks", token, { title, parentTaskId: parent.id })).body)
  );
  await call("DELETE", `/tasks/${x.id}`, token);
  await wait(5);
  await call("DELETE", `/tasks/${parent.id}`, token);
  const back = (await call("POST", `/tasks/${parent.id}/restore`, token)).body;
  assert.deepEqual(back.subtasks.map((s: any) => s.id), [y.id]);
  assert.equal((await call("POST", `/tasks/${x.id}/restore`, token)).status, 200);
});

test("a quick note written offline arrives once and can't bury a newer edit", async () => {
  const { token } = await account();
  const id = randomUUID();
  const first = await call("POST", "/quick-notes", token, { id, content: "one" });
  const again = await call("POST", "/quick-notes", token, { id, content: "one, two" });
  assert.deepEqual([first.status, again.status], [201, 200]);
  const notes = (await call("GET", "/quick-notes", token)).body;
  assert.deepEqual(notes.map((n: any) => n.content), ["one, two"]);
  const stranger = await account();
  assert.equal((await call("POST", "/quick-notes", stranger.token, { id, content: "mine now" })).status, 409);

  await wait(5);
  const seen = again.body.updatedAt;
  const pinned = await call("PATCH", `/quick-notes/${id}`, token, { pinned: true });
  assert.equal(pinned.body.updatedAt, seen, "pinning is not an edit");
  assert.equal((await call("PATCH", `/quick-notes/${id}`, token, { content: "newer", baseUpdatedAt: seen })).status, 200);
  assert.equal((await call("PATCH", `/quick-notes/${id}`, token, { content: "older", baseUpdatedAt: seen })).status, 409);
  assert.equal((await call("PATCH", `/quick-notes/${id}`, token, { color: "blue", baseUpdatedAt: seen })).status, 200);
});

test("completing a repeating task creates the next one and undoing removes it", async () => {
  const { token } = await account();
  const due = new Date(Date.now() + 3_600_000).toISOString();
  const task = (await call("POST", "/tasks", token, { title: "Water plants", dueAt: due, repeatRule: "daily" })).body;
  const done = (await call("PATCH", `/tasks/${task.id}`, token, { done: true })).body;
  assert.equal(new Date(done.spawnedTask.dueAt).getTime() - new Date(due).getTime(), 86_400_000);
  const undone = (await call("PATCH", `/tasks/${task.id}`, token, { done: false })).body;
  assert.equal(undone.rolledBackTaskId, done.spawnedTask.id);
});

test("section passwords can be in any script", async () => {
  const { token } = await account();
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "Secret");
  await call("PUT", `/pages/${page.id}`, token, { content: "the body" });
  await call("POST", `/sections/${secs[0].id}/lock`, token, { password: "मेरा पासवर्ड 🔑" });
  const read = (value: string) =>
    call("GET", `/pages/${page.id}`, token, undefined, { ...pw(value), "x-hollow-encoded": "1" });
  assert.equal((await read(encodeURIComponent("मेरा पासवर्ड 🔑"))).body.content, "the body");
  assert.equal((await read(encodeURIComponent("something else"))).status, 401);
  assert.equal((await read("%zz")).status, 400);
});

test("tasks keep their place on the board, in their class and in My Day", async () => {
  const { token } = await account();
  const first = (await call("GET", "/tasks/classes", token)).body;
  assert.deepEqual([first.columns.length, first.labels, first.lists], [3, [], {}]);
  const setup = { labels: [{ id: "l1", name: "Errand", color: "red" }], lists: { Home: { color: "blue", sections: [{ id: "s1", name: "Kitchen" }] } } };
  assert.equal((await call("PUT", "/tasks/setup", token, setup)).body.columns.length, 3);
  assert.equal((await call("PUT", "/tasks/setup", token, { columns: [] })).status, 400);

  const input = { title: "Shelf", group: "Home", section: "s1", labels: ["l1"], status: "doing", myDay: "2027-01-02", order: 5 };
  const { body: task } = await call("POST", "/tasks", token, input);
  assert.deepEqual({ ...input, ...task }, task);

  await call("POST", "/tasks/classes/rename", token, { oldName: "Home", newName: "House" });
  assert.deepEqual((await call("GET", "/tasks/classes", token)).body.lists, { House: setup.lists.Home });
  // An older app only knows the class. Its section goes with it.
  const renamed = (await call("GET", `/tasks/${task.id}`, token)).body;
  assert.deepEqual([renamed.group, renamed.section], ["House", "s1"]);
  const moved = (await call("PATCH", `/tasks/${task.id}`, token, { group: "Work" })).body;
  assert.deepEqual([moved.section, moved.labels, moved.status], ["", ["l1"], "doing"]);
  assert.equal((await call("PATCH", `/tasks/${task.id}`, token, { myDay: null })).body.myDay, null);
  await call("POST", "/tasks/classes/delete", token, { name: "House" });
  assert.deepEqual((await call("GET", "/tasks/classes", token)).body.lists, {});
});

test("labels on quick notes are kept", async () => {
  const { token } = await account();
  const note = (await call("POST", "/quick-notes", token, { content: "Milk", labels: ["Shop"] })).body;
  assert.deepEqual(note.labels, ["Shop"]);
  assert.deepEqual((await call("PATCH", `/quick-notes/${note.id}`, token, { pinned: true })).body.labels, ["Shop"]);
  assert.deepEqual((await call("PATCH", `/quick-notes/${note.id}`, token, { labels: [] })).body.labels, []);
});
