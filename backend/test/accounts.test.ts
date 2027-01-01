import { account, call, join_, library, live, newPage, next } from "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { prisma } from "../src/lib/prisma";

test("bad input gets a clear answer instead of hanging", async () => {
  const { token } = await account();
  assert.equal((await call("GET", "/nowhere", token)).status, 404);
  assert.equal((await call("GET", "/notebooks")).status, 401);
  const broken = await call("POST", "/notebooks", token, "{nope");
  assert.deepEqual([broken.status, broken.body.error], [400, "Invalid JSON"]);
  const blank = await call("POST", "/notebooks", token, { title: "   " });
  assert.deepEqual([blank.status, blank.body.error], [400, "Give it a name"]);
  const { secs } = await library(token);
  const page = await newPage(token, secs[0].id, "P");
  assert.equal((await call("PUT", `/pages/${page.id}`, token, {})).status, 400);
  assert.equal((await call("GET", "/health")).headers.get("x-content-type-options"), "nosniff");
});

test("accounts can't reach each other's things", async () => {
  const a = await account();
  const b = await account();
  const { nb, secs } = await library(a.token);
  const page = await newPage(a.token, secs[0].id, "Mine");
  for (const [method, path, body] of [
    ["GET", `/pages/${page.id}`],
    ["PUT", `/pages/${page.id}`, { content: "x" }],
    ["PATCH", `/pages/${page.id}`, { title: "x" }],
    ["DELETE", `/pages/${page.id}`],
    ["DELETE", `/sections/${secs[0].id}`],
    ["DELETE", `/notebooks/${nb.id}`],
    ["GET", `/notebooks/${nb.id}/graph`],
  ] as const) {
    assert.equal((await call(method, path, b.token, body)).status, 404, `${method} ${path}`);
  }
  assert.match((await join_(await live(b.token), page.id)).error, /Not found/);
  const mine = await newPage(b.token, (await library(b.token)).secs[0].id, "Theirs");
  assert.equal((await call("PATCH", `/pages/${mine.id}`, b.token, { sectionId: secs[0].id })).status, 400);
});

test("two devices with the same name stay signed in, and revoked ones are cut off", async () => {
  const device = { deviceName: "Chrome on Windows", client: "hollow-web", platform: "web" };
  const a = await account({ ...device, deviceId: "pc-1" });
  const login = (deviceId?: string) =>
    call("POST", "/auth/login", undefined, { login: a.id, password: "correct horse", ...device, deviceId });
  const b = (await login("pc-2")).body.token;
  assert.equal((await call("GET", "/auth/me", a.token)).status, 200);
  assert.equal((await call("GET", "/auth/sessions", b)).body.sessions.length, 2);

  const b2 = (await login("pc-2")).body.token;
  assert.equal((await call("GET", "/auth/me", b)).body.error, "Session ended. Please sign in again.");

  const socket = await live(a.token);
  const ended = next(socket, "session:ended");
  const dropped = next(socket, "disconnect");
  const changed = await call("PATCH", "/auth/account", b2, { currentPassword: "correct horse", newPassword: "another horse" });
  assert.deepEqual([changed.status, changed.body.revoked], [200, 1]);
  await Promise.all([ended, dropped]);
  assert.equal((await call("PATCH", "/auth/account", b2, { name: "Renamed" })).body.revoked, 0);
});

test("accounts can be exported and deleted by their owner", async () => {
  const { token, userId } = await account();
  const { secs } = await library(token, 2);
  const open = await newPage(token, secs[0].id, "Open");
  await call("PUT", `/pages/${open.id}`, token, { content: '[{"type":"paragraph"}]' });
  await newPage(token, secs[1].id, "Hidden");
  await call("POST", `/sections/${secs[1].id}/lock`, token, { password: "password-one" });
  await call("POST", "/tasks", token, { title: "h1.not sealed" });
  await call("POST", "/quick-notes", token, { content: "note" });

  const out = (await call("GET", "/export", token)).body;
  const pages = out.notebooks[0].sections.flatMap((s: any) => s.pages);
  assert.deepEqual(pages.find((p: any) => p.title === "Open").content, [{ type: "paragraph" }]);
  assert.equal(pages.find((p: any) => p.title === "Hidden").content, undefined);
  assert.deepEqual([out.tasks[0].title, out.quickNotes[0].content], ["h1.not sealed", "note"]);

  assert.equal((await call("POST", "/auth/account/delete", token, { password: "nope" })).status, 401);
  assert.equal((await call("POST", "/auth/account/delete", token, { password: "correct horse" })).status, 204);
  assert.equal(await prisma.user.count({ where: { id: userId } }), 0);
  assert.equal((await call("GET", "/auth/me", token)).status, 401);
});

test("the admin sees counts, never content, and can remove an account", async () => {
  const { token, userId } = await account();
  const { secs } = await library(token);
  await newPage(token, secs[0].id, "Private title");
  assert.equal((await call("POST", "/admin/login", undefined, { email: "admin@example.com", password: "wrong" })).status, 401);
  const admin = (await call("POST", "/admin/login", undefined, { email: "ADMIN@example.com", password: "admin-password-1" })).body.token;
  assert.equal((await call("GET", "/admin/stats", token)).status, 403);
  const stats = await call("GET", "/admin/stats", admin);
  const row = stats.body.users.find((u: any) => u.id === userId);
  assert.deepEqual([row.notebooks, row.sections, row.pages, row.tasks], [1, 1, 1, 0]);
  assert.ok(!JSON.stringify(stats.body).includes("Private title"));
  assert.equal((await call("DELETE", `/admin/users/${userId}`, admin)).status, 204);
  assert.equal((await call("GET", "/auth/me", token)).status, 401);
});

test("the admin can set a new password for someone who forgot theirs", async () => {
  const { id, token, userId } = await account();
  const admin = (await call("POST", "/admin/login", undefined, { email: "admin@example.com", password: "admin-password-1" })).body.token;
  const set = (who: string, password: string, as = admin) => call("POST", `/admin/users/${who}/password`, as, { password });
  assert.equal((await set(userId, "a new password", token)).status, 403);
  assert.equal((await set(userId, "short")).status, 400);
  assert.equal((await set("nobody", "a new password")).status, 404);
  assert.equal((await call("GET", "/auth/me", token)).status, 200);

  const done = await set(userId, "a new password");
  assert.deepEqual([done.status, done.body.signedOut], [200, 1]);
  assert.equal((await call("GET", "/auth/me", token)).status, 401);
  const login = (password: string) => call("POST", "/auth/login", undefined, { login: id, password });
  assert.equal((await login("correct horse")).status, 401);
  assert.equal((await login("a new password")).status, 200);
});

test("repeated wrong passwords are blocked without locking out other accounts", async () => {
  const a = await account();
  const b = await account();
  const login = (login: string, password: string) => call("POST", "/auth/login", undefined, { login, password });
  for (let i = 0; i < 10; i++) assert.equal((await login(a.id, "wrong")).status, 401);
  assert.equal((await login(a.id, "correct horse")).status, 429);
  assert.equal((await login(b.id, "correct horse")).status, 200);
});
