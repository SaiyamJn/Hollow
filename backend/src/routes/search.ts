import { Router } from "express";
import { prisma } from "../lib/prisma";
import { unsealAtRest } from "../lib/encryption";
import { liveSection } from "../lib/library";
import { publicNote } from "./quicknotes";

const router = Router();
const LIMIT = 12;

/** Readable text of a page, from its BlockNote JSON. */
export function plainText(content: string): string {
  let blocks: unknown;
  try {
    blocks = JSON.parse(content);
  } catch {
    return content;
  }
  const parts: string[] = [];
  const walk = (node: any) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (node.type === "text" && typeof node.text === "string") parts.push(node.text);
    walk(node.content);
    walk(node.rows);
    walk(node.cells);
    if (Array.isArray(node.children)) {
      parts.push("\n");
      walk(node.children);
    }
  };
  walk(blocks);
  return parts.join("").replace(/\s*\n\s*/g, "\n").trim();
}

/** A short piece of text around the first match. */
function excerpt(text: string, query: string) {
  const at = text.toLowerCase().indexOf(query);
  if (at < 0) return null;
  const start = Math.max(0, at - 32);
  const piece = text.slice(start, at + query.length + 72).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${piece}${at + query.length + 72 < text.length ? "…" : ""}`;
}

// Content is encrypted at rest, so matching happens here and not in the
// database. Locked pages only match on their title.
router.get("/search", async (req, res) => {
  const query = String(req.query.q ?? "").trim().toLowerCase().slice(0, 200);
  if (query.length < 2) {
    res.json({ pages: [], notes: [], tasks: [] });
    return;
  }

  const [pages, notes, tasks] = await Promise.all([
    prisma.page.findMany({
      where: { deletedAt: null, section: liveSection(req.userId) },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        content: true,
        sectionId: true,
        section: { select: { title: true, isLocked: true, notebookId: true, notebook: { select: { title: true } } } },
      },
    }),
    prisma.quickNote.findMany({
      where: { ownerId: req.userId, deletedAt: null },
      orderBy: [{ pinned: "desc" }, { sortOrder: "desc" }],
    }),
    prisma.task.findMany({
      where: { ownerId: req.userId, deletedAt: null },
      orderBy: [{ done: "asc" }, { createdAt: "desc" }],
      select: { id: true, title: true, description: true, done: true, dueAt: true, parentTaskId: true },
    }),
  ]);

  const foundPages = pages
    .map((p) => {
      const inTitle = p.title.toLowerCase().includes(query);
      const snippet = p.section.isLocked ? null : excerpt(plainText(unsealAtRest(p.content)), query);
      if (!inTitle && !snippet) return null;
      return {
        inTitle,
        id: p.id,
        title: p.title,
        sectionId: p.sectionId,
        sectionTitle: p.section.title,
        notebookId: p.section.notebookId,
        notebookTitle: p.section.notebook.title,
        locked: p.section.isLocked,
        snippet,
      };
    })
    .filter((p) => p !== null)
    .sort((a, b) => Number(b.inTitle) - Number(a.inTitle))
    .slice(0, LIMIT)
    .map(({ inTitle: _inTitle, ...p }) => p);

  const foundNotes = notes
    .map((row) => {
      const note = publicNote(row);
      const body = [note.content, ...(note.items ?? []).map((i) => i.text)].join("\n");
      const snippet = excerpt(body, query);
      if (!note.title.toLowerCase().includes(query) && !snippet) return null;
      return { id: note.id, title: note.title, kind: note.kind, archived: note.archived, snippet: snippet ?? body.slice(0, 100) };
    })
    .filter((n) => n !== null)
    .slice(0, LIMIT);

  const foundTasks = tasks
    .map((t) => ({ ...t, title: unsealAtRest(t.title), description: unsealAtRest(t.description) }))
    .filter((t) => t.title.toLowerCase().includes(query) || t.description.toLowerCase().includes(query))
    .slice(0, LIMIT)
    .map(({ description, ...t }) => ({ ...t, snippet: excerpt(description, query) }));

  res.json({ pages: foundPages, notes: foundNotes, tasks: foundTasks });
});

export default router;
