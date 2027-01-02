import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { sealAtRest, unsealAtRest } from "../lib/encryption";
import { HttpError, notFound } from "../lib/http";
import { announces, idList } from "../lib/library";

const router = Router();
router.use(announces("notes:changed"));

const checklistItem = z.object({ id: z.string().min(1), text: z.string(), done: z.boolean() });
type ChecklistItem = z.infer<typeof checklistItem>;

// Older clients send null for blank fields.
const text = z.string().nullish().transform((v) => v ?? "");

const labels = z.array(z.string().trim().min(1).max(40)).max(20).optional();

const createSchema = z.object({
  labels,
  /** Chosen by clients that write offline. Sending the same note twice then can't create two. */
  id: z.string().uuid().optional(),
  title: text,
  content: text,
  color: z.string().max(40).optional(),
  kind: z.enum(["note", "list"]).default("note"),
  items: z.array(checklistItem).optional(),
  archived: z.boolean().default(false),
  pinned: z.boolean().default(false),
});

const patchSchema = z.object({
  labels,
  title: z.string().optional(),
  content: z.string().optional(),
  color: z.string().max(40).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  items: z.array(checklistItem).nullable().optional(),
  /** What the writer last saw, so an edit made offline can't bury a newer one. */
  baseUpdatedAt: z.string().datetime().optional(),
});

const sealItems = (items: ChecklistItem[] | null) => (items ? sealAtRest(JSON.stringify(items)) : null);

function unsealItems(raw: string | null): ChecklistItem[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(unsealAtRest(raw));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((x) => x && typeof x.id === "string")
    .map((x) => ({ id: x.id, text: typeof x.text === "string" ? x.text : "", done: Boolean(x.done) }));
}

/** Very old clients stored a note's title as a marked first line. */
const TITLE_MARK = "\uFEFF§ ";

export function publicNote<T extends { title: string; content: string; items: string | null; kind: string }>(note: T) {
  const kind: "note" | "list" = note.kind === "list" ? "list" : "note";
  let title = unsealAtRest(note.title);
  let content = unsealAtRest(note.content);

  // Lists kept their title in `content` before the title column existed.
  if (kind === "list" && !title.trim() && content.trim()) {
    title = content.trim();
    content = "";
  }
  if (kind === "note" && !title.trim() && content.startsWith(TITLE_MARK)) {
    const [first, ...rest] = content.slice(TITLE_MARK.length).split("\n");
    title = first;
    content = rest.join("\n");
  }
  return { ...note, title, content, kind, items: kind === "list" ? unsealItems(note.items) : null };
}

async function ownedNote(id: string, ownerId: string) {
  const note = await prisma.quickNote.findFirst({ where: { id, ownerId } });
  if (!note) throw notFound();
  return note;
}

router.get("/", async (req, res) => {
  const trashed = req.query.trashed === "true";
  const notes = await prisma.quickNote.findMany({
    where: {
      ownerId: req.userId,
      deletedAt: trashed ? { not: null } : null,
      ...(trashed || req.query.archived === "true" ? {} : { archived: false }),
    },
    orderBy: trashed
      ? [{ deletedAt: "desc" }]
      : [{ pinned: "desc" }, { sortOrder: "desc" }, { createdAt: "desc" }],
  });
  res.json(notes.map(publicNote));
});

router.post("/reorder", async (req, res) => {
  const { ids } = idList(2000).parse(req.body);
  const owned = await prisma.quickNote.count({ where: { ownerId: req.userId, id: { in: ids }, deletedAt: null } });
  if (owned !== ids.length) throw new HttpError(400, "Invalid note ids");
  // Highest sortOrder sits on top. Seconds fit in INT4, milliseconds don't.
  const base = Math.floor(Date.now() / 1000);
  await prisma.$transaction(
    ids.map((id, index) => prisma.quickNote.update({ where: { id }, data: { sortOrder: base - index } }))
  );
  res.json({ ok: true });
});

router.post("/", async (req, res) => {
  const input = createSchema.parse(req.body);
  const isList = input.kind === "list";
  const title = input.title.trim() || (isList ? input.content.trim() : "");
  const data = {
    title: sealAtRest(title),
    content: sealAtRest(isList ? "" : input.content),
    color: input.color,
    kind: input.kind,
    items: isList ? sealItems(input.items ?? []) : null,
    archived: input.archived,
    pinned: input.pinned,
    labels: input.labels,
  };
  const existing = input.id ? await prisma.quickNote.findUnique({ where: { id: input.id } }) : null;
  if (existing) {
    if (existing.ownerId !== req.userId || existing.deletedAt) throw new HttpError(409, "This note already exists");
    const note = await prisma.quickNote.update({ where: { id: existing.id }, data: { ...data, updatedAt: new Date() } });
    return void res.json(publicNote(note));
  }
  const note = await prisma.quickNote.create({
    data: { ...data, id: input.id, ownerId: req.userId, sortOrder: Math.floor(Date.now() / 1000) },
  });
  res.status(201).json(publicNote(note));
});

router.patch("/:id", async (req, res) => {
  const { title, content, items, baseUpdatedAt, ...rest } = patchSchema.parse(req.body);
  const note = await ownedNote(req.params.id, req.userId);
  if (note.deletedAt) throw notFound();
  const rewritten = title !== undefined || content !== undefined || items !== undefined;
  if (rewritten && baseUpdatedAt && note.updatedAt > new Date(baseUpdatedAt)) {
    throw new HttpError(409, "This note was changed somewhere else");
  }
  const updated = await prisma.quickNote.update({
    where: { id: note.id },
    data: {
      ...rest,
      ...(rewritten ? { updatedAt: new Date() } : {}),
      ...(title !== undefined ? { title: sealAtRest(title.trim()) } : {}),
      ...(content !== undefined ? { content: sealAtRest(content) } : {}),
      ...(items !== undefined ? { items: note.kind === "list" ? sealItems(items) : null } : {}),
    },
  });
  res.json(publicNote(updated));
});

/** Moves to the recycle bin. Only ?permanent=true deletes for good, so a repeated request can't. */
router.delete("/:id", async (req, res) => {
  const note = await ownedNote(req.params.id, req.userId);
  if (req.query.permanent === "true") {
    await prisma.quickNote.delete({ where: { id: note.id } });
  } else if (!note.deletedAt) {
    await prisma.quickNote.update({ where: { id: note.id }, data: { deletedAt: new Date(), pinned: false } });
  }
  res.status(204).end();
});

router.post("/:id/restore", async (req, res) => {
  const note = await ownedNote(req.params.id, req.userId);
  if (!note.deletedAt) throw notFound();
  res.json(publicNote(await prisma.quickNote.update({ where: { id: note.id }, data: { deletedAt: null } })));
});

export default router;
