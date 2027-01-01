import "./env";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { isSealedAtRest, sealAtRest, sealFile, unsealAtRest, unsealFile } from "../src/lib/encryption";
import { nextFutureDueAt } from "../src/lib/taskRepeat";
import { renameInContent, renameInDoc, resolveLinks } from "../src/lib/wikiLinks";
import { plainText } from "../src/routes/search";

const block = (text: string) => ({ type: "paragraph", content: [{ type: "text", text, styles: {} }], children: [] });

test("text that only looks sealed stays text", () => {
  for (const text of ["h1.", "h1.foo", "h1. My heading", "plain", ""]) {
    assert.equal(isSealedAtRest(text), false);
    assert.equal(unsealAtRest(text), text);
    assert.equal(unsealAtRest(sealAtRest(text)), text);
  }
});

test("files are sealed on disk and old raw files still open", () => {
  const raw = Buffer.from("raw bytes from an older version");
  assert.deepEqual(unsealFile(raw), raw);
  const sealed = sealFile(raw);
  assert.ok(!sealed.includes(raw));
  assert.deepEqual(unsealFile(sealed), raw);
});

test("renaming a page keeps the JSON of linking pages valid", () => {
  const content = JSON.stringify([block('See [[Old "plan"]] and [[old "PLAN"]].')]);
  const next = renameInContent(content, 'Old "plan"', 'New $& \\ "plan"');
  assert.equal(JSON.parse(next)[0].content[0].text, 'See [[New $& \\ "plan"]] and [[New $& \\ "plan"]].');
  assert.equal(renameInContent("old text page [[A]]", "A", "B"), "old text page [[B]]");
});

test("renaming inside a live document keeps the link mark", () => {
  const doc = new Y.Doc();
  const paragraph = new Y.XmlElement("paragraph");
  const text = new Y.XmlText();
  paragraph.insert(0, [text]);
  doc.getXmlFragment("document-store").insert(0, [paragraph]);
  text.insert(0, "Go to ");
  text.insert(6, "[[Old]]", { link: { href: "/x" } });
  text.insert(13, " now", { link: null });

  assert.equal(renameInDoc(doc, "Old", "Brand new"), true);
  assert.deepEqual(text.toDelta(), [
    { insert: "Go to " },
    { insert: "[[Brand new]]", attributes: { link: { href: "/x" } } },
    { insert: " now" },
  ]);
  assert.equal(renameInDoc(doc, "Missing", "x"), false);
});

test("links resolve by title in the notebook and by id anywhere", () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const pages = [
    { id: id(1), title: "Self", sameNotebook: true },
    { id: id(2), title: 'Say "hi"', sameNotebook: true },
    { id: id(3), title: "Elsewhere", sameNotebook: false },
    { id: id(4), title: "Say hi", sameNotebook: false },
  ];
  const content = JSON.stringify([block('[[Self]] [[say "HI"]] [[Say hi]]'), { href: `/notebooks/a/sections/b/pages/${id(3)}` }]);
  assert.deepEqual(resolveLinks(content, id(1), pages), [id(2), id(3)]);
});

test("search text covers nested blocks and tables", () => {
  const nested = { ...block("parent"), children: [block("child")] };
  const table = { type: "table", content: { type: "tableContent", rows: [{ cells: [[{ type: "text", text: "cell" }]] }] }, children: [] };
  assert.equal(plainText(JSON.stringify([nested, table])), "parent\nchild\ncell");
  assert.equal(plainText("plain"), "plain");
});

test("monthly repeats survive short months", () => {
  const next = nextFutureDueAt(new Date("2026-01-31T09:00:00Z"), "monthly", null, 1, null, new Date("2026-01-31T10:00:00Z"));
  assert.equal(next.toISOString(), "2026-02-28T09:00:00.000Z");
});
