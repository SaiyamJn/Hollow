import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError, notFound } from "../lib/http";
import {
  announces,
  idList,
  lockSections,
  nextPageOrder,
  ownedNotebook,
  ownedSection,
  title,
  unlockSections,
} from "../lib/library";
import { publicSection } from "../lib/sanitize";
import { destroy } from "../lib/trash";
import { checkPassword, sealContent, sectionKey } from "../lib/vault";
import { withDocsClosed } from "../sockets/collab";

const router = Router();
router.use(["/sections", "/notebooks/:notebookId/sections"], announces("library:changed"));

const newLock = z.object({ password: z.string().min(8, "Password must be at least 8 characters").max(200) });
const password = z.object({ password: z.string().min(1, "Enter the password").max(200) });

router.post("/notebooks/:notebookId/sections", async (req, res) => {
  const data = z.object({ title }).parse(req.body);
  const notebook = await ownedNotebook(req.params.notebookId, req.userId);

  // New sections in a locked notebook are encrypted with the notebook's password.
  const secret = req.header("x-section-password");
  if (notebook.isLocked) {
    if (!secret || !notebook.passwordHash) {
      throw new HttpError(423, "Notebook is locked. Unlock it to add a section.");
    }
    await checkPassword(notebook.id, notebook.passwordHash, secret, "notebook");
  }

  const { _max } = await prisma.section.aggregate({
    where: { notebookId: notebook.id, deletedAt: null },
    _max: { sortOrder: true },
  });
  const section = await prisma.section.create({
    data: { ...data, notebookId: notebook.id, sortOrder: (_max.sortOrder ?? 0) + 1 },
  });
  if (notebook.isLocked) {
    await lockSections([section.id], secret!).catch(async (err) => {
      await prisma.section.delete({ where: { id: section.id } });
      throw err;
    });
  }
  res.status(201).json({ ...publicSection(section), isLocked: notebook.isLocked, pages: [] });
});

router.patch("/sections/:id", async (req, res) => {
  const data = z.object({ title }).parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  res.json(publicSection(await prisma.section.update({ where: { id: section.id }, data })));
});

/** Moves to the recycle bin. Only ?permanent=true deletes for good, so a repeated request can't. */
router.delete("/sections/:id", async (req, res) => {
  const section = await prisma.section.findFirst({
    where: { id: req.params.id, notebook: { ownerId: req.userId } },
  });
  if (!section) throw notFound();
  const pages = { sectionId: section.id };
  if (req.query.permanent === "true") {
    await destroy(pages, () => prisma.section.delete({ where: { id: section.id } }));
  } else if (!section.deletedAt) {
    const ids = (await prisma.page.findMany({ where: pages, select: { id: true } })).map((p) => p.id);
    await withDocsClosed(ids, "deleted", () =>
      prisma.section.update({ where: { id: section.id }, data: { deletedAt: new Date() } })
    );
  }
  res.status(204).end();
});

router.post("/sections/:id/restore", async (req, res) => {
  const { count } = await prisma.section.updateMany({
    where: {
      id: req.params.id,
      deletedAt: { not: null },
      notebook: { ownerId: req.userId, deletedAt: null },
    },
    data: { deletedAt: null },
  });
  if (!count) throw notFound();
  res.json({ ok: true });
});

router.post("/sections/:id/lock", async (req, res) => {
  const { password } = newLock.parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  if (section.isLocked) throw new HttpError(409, "Section is already locked");
  await lockSections([section.id], password);
  res.json({ locked: true });
});

/** Only checks the password. Content is always decrypted page by page. */
router.post("/sections/:id/unlock", async (req, res) => {
  const input = password.parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  if (!section.isLocked || !section.passwordHash) throw new HttpError(409, "Section is not locked");
  await checkPassword(section.id, section.passwordHash, input.password, "section");
  res.json({ unlocked: true });
});

router.post("/sections/:id/remove-lock", async (req, res) => {
  const input = password.parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  if (!section.isLocked || !section.passwordHash) throw new HttpError(409, "Section is not locked");
  await checkPassword(section.id, section.passwordHash, input.password, "section");
  await unlockSections([section], input.password);
  res.json({ locked: false });
});

router.post("/sections/:id/pages/reorder", async (req, res) => {
  const { ids } = idList(500).parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  const owned = await prisma.page.count({ where: { sectionId: section.id, id: { in: ids }, deletedAt: null } });
  if (owned !== ids.length) throw new HttpError(400, "Invalid page ids");
  const base = Math.floor(Date.now() / 1000);
  await prisma.$transaction(
    ids.map((id, index) => prisma.page.update({ where: { id }, data: { sortOrder: base + index } }))
  );
  res.json({ ok: true });
});

router.post("/sections/:id/pages", async (req, res) => {
  const data = z.object({ title }).parse(req.body);
  const section = await ownedSection(req.params.id, req.userId);
  const key = await sectionKey(section, req.header("x-section-password"));
  const page = await prisma.page.create({
    data: {
      ...data,
      sectionId: section.id,
      content: sealContent("", key),
      sortOrder: await nextPageOrder(section.id),
    },
  });
  res.status(201).json({
    id: page.id,
    title: page.title,
    sectionId: page.sectionId,
    notebookId: section.notebookId,
    updatedAt: page.updatedAt,
    content: "",
  });
});

export default router;
