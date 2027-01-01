import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError, notFound } from "../lib/http";
import { announces, idList, lockSections, ownedNotebook, title, unlockSections } from "../lib/library";
import { publicNotebook } from "../lib/sanitize";
import { destroy } from "../lib/trash";
import { checkPassword } from "../lib/vault";
import { withDocsClosed } from "../sockets/collab";

const router = Router();
router.use(announces("library:changed"));

const newLock = z.object({ password: z.string().min(8, "Password must be at least 8 characters").max(200) });
const password = z.object({ password: z.string().min(1, "Enter the password").max(200) });

router.get("/", async (req, res) => {
  const notebooks = await prisma.notebook.findMany({
    where: { ownerId: req.userId, deletedAt: null },
    select: {
      id: true,
      title: true,
      ownerId: true,
      isLocked: true,
      createdAt: true,
      sections: {
        where: { deletedAt: null },
        select: {
          id: true,
          title: true,
          notebookId: true,
          isLocked: true,
          createdAt: true,
          pages: {
            where: { deletedAt: null },
            select: { id: true, title: true, updatedAt: true },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          },
        },
        orderBy: [{ sortOrder: "desc" }, { createdAt: "asc" }],
      },
    },
    orderBy: { createdAt: "asc" },
  });
  res.json(notebooks);
});

/** Notebooks and sections in the recycle bin. */
router.get("/trash", async (req, res) => {
  const pageCount = { select: { pages: { where: { deletedAt: null } } } } as const;
  const [notebooks, sections] = await Promise.all([
    prisma.notebook.findMany({
      where: { ownerId: req.userId, deletedAt: { not: null } },
      select: { id: true, title: true, deletedAt: true, sections: { select: { _count: pageCount } } },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.section.findMany({
      where: { deletedAt: { not: null }, notebook: { ownerId: req.userId, deletedAt: null } },
      select: {
        id: true,
        title: true,
        deletedAt: true,
        notebookId: true,
        notebook: { select: { title: true } },
        _count: pageCount,
      },
      orderBy: { deletedAt: "desc" },
    }),
  ]);
  res.json({
    notebooks: notebooks.map(({ sections: inside, ...nb }) => ({
      ...nb,
      sections: inside.length,
      pages: inside.reduce((sum, s) => sum + s._count.pages, 0),
    })),
    sections: sections.map(({ notebook, _count, ...section }) => ({
      ...section,
      notebookTitle: notebook.title,
      pages: _count.pages,
    })),
  });
});

router.post("/", async (req, res) => {
  const data = z.object({ title }).parse(req.body);
  const notebook = await prisma.notebook.create({ data: { ...data, ownerId: req.userId } });
  res.status(201).json(publicNotebook(notebook));
});

router.patch("/:id", async (req, res) => {
  const data = z.object({ title }).parse(req.body);
  const notebook = await ownedNotebook(req.params.id, req.userId);
  res.json(publicNotebook(await prisma.notebook.update({ where: { id: notebook.id }, data })));
});

/** Moves to the recycle bin. Only ?permanent=true deletes for good, so a repeated request can't. */
router.delete("/:id", async (req, res) => {
  const notebook = await prisma.notebook.findFirst({ where: { id: req.params.id, ownerId: req.userId } });
  if (!notebook) throw notFound();
  const pages = { section: { notebookId: notebook.id } };
  if (req.query.permanent === "true") {
    await destroy(pages, () => prisma.notebook.delete({ where: { id: notebook.id } }));
  } else if (!notebook.deletedAt) {
    const ids = (await prisma.page.findMany({ where: pages, select: { id: true } })).map((p) => p.id);
    await withDocsClosed(ids, "deleted", () =>
      prisma.notebook.update({ where: { id: notebook.id }, data: { deletedAt: new Date() } })
    );
  }
  res.status(204).end();
});

router.post("/:id/restore", async (req, res) => {
  const { count } = await prisma.notebook.updateMany({
    where: { id: req.params.id, ownerId: req.userId, deletedAt: { not: null } },
    data: { deletedAt: null },
  });
  if (!count) throw notFound();
  res.json({ ok: true });
});

router.post("/:id/sections/reorder", async (req, res) => {
  const { ids } = idList(200).parse(req.body);
  const notebook = await ownedNotebook(req.params.id, req.userId);
  const owned = await prisma.section.count({ where: { notebookId: notebook.id, id: { in: ids }, deletedAt: null } });
  if (owned !== ids.length) throw new HttpError(400, "Invalid section ids");
  // Highest sortOrder sits on top. Seconds fit in INT4, milliseconds don't.
  const base = Math.floor(Date.now() / 1000);
  await prisma.$transaction(
    ids.map((id, index) => prisma.section.update({ where: { id }, data: { sortOrder: base - index } }))
  );
  res.json({ ok: true });
});

// Locking a notebook locks every section inside that isn't locked yet with the
// same password. The notebook keeps its own hash for the unlock prompt.
router.post("/:id/lock", async (req, res) => {
  const { password } = newLock.parse(req.body);
  const notebook = await ownedNotebook(req.params.id, req.userId);
  if (notebook.isLocked) throw new HttpError(409, "Notebook is already locked");
  const open = await prisma.section.findMany({
    where: { notebookId: notebook.id, isLocked: false },
    select: { id: true },
  });
  await lockSections(open.map((s) => s.id), password, notebook.id);
  res.json({ locked: true });
});

/** Only checks the password. Content is always decrypted page by page. */
router.post("/:id/unlock", async (req, res) => {
  const input = password.parse(req.body);
  const notebook = await ownedNotebook(req.params.id, req.userId);
  if (!notebook.isLocked || !notebook.passwordHash) throw new HttpError(409, "Notebook is not locked");
  await checkPassword(notebook.id, notebook.passwordHash, input.password, "notebook");
  res.json({ unlocked: true });
});

router.post("/:id/remove-lock", async (req, res) => {
  const input = password.parse(req.body);
  const notebook = await ownedNotebook(req.params.id, req.userId);
  if (!notebook.isLocked || !notebook.passwordHash) throw new HttpError(409, "Notebook is not locked");
  await checkPassword(notebook.id, notebook.passwordHash, input.password, "notebook");

  // A section that was locked separately, with its own password, stays locked.
  const locked = await prisma.section.findMany({ where: { notebookId: notebook.id, isLocked: true } });
  const matches = await Promise.all(locked.map((s) => bcrypt.compare(input.password, s.passwordHash ?? "")));
  await unlockSections(locked.filter((_, i) => matches[i]), input.password, notebook.id);
  res.json({ locked: false });
});

/** Every page in the notebook as a node, every link between them as an edge. */
router.get("/:id/graph", async (req, res) => {
  const notebook = await ownedNotebook(req.params.id, req.userId);
  const here = { deletedAt: null, section: { notebookId: notebook.id, deletedAt: null } };
  const [nodes, links] = await Promise.all([
    prisma.page.findMany({ where: here, select: { id: true, title: true, sectionId: true, updatedAt: true } }),
    prisma.pageLink.findMany({
      where: { sourcePage: here, targetPage: here },
      select: { sourcePageId: true, targetPageId: true },
      distinct: ["sourcePageId", "targetPageId"],
    }),
  ]);
  res.json({ nodes, edges: links.map((l) => ({ source: l.sourcePageId, target: l.targetPageId })) });
});

export default router;
