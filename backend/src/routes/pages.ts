import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { sealAtRest, unsealAtRest } from "../lib/encryption";
import { HttpError, notFound } from "../lib/http";
import { announces, liveSection, nextPageOrder, ownedPage, title } from "../lib/library";
import { signUploadToken } from "../lib/mediaToken";
import { publicPage } from "../lib/sanitize";
import { destroy } from "../lib/trash";
import { writeUpload } from "../lib/uploadStorage";
import { openContent, sealContent, sectionKey } from "../lib/vault";
import { renameInContent, resolveLinks } from "../lib/wikiLinks";
import { pageUpload } from "../middleware/pageUpload";
import { contentSaved, renameLinksInDoc, withDocsClosed } from "../sockets/collab";

const router = Router();
router.use(announces("library:changed"));

const trashedSelect = {
  id: true,
  title: true,
  deletedAt: true,
  sectionId: true,
  updatedAt: true,
  section: { select: { title: true, notebookId: true, notebook: { select: { title: true } } } },
} as const;

function trashedPage({
  section,
  ...page
}: {
  id: string;
  title: string;
  deletedAt: Date | null;
  sectionId: string;
  updatedAt: Date;
  section: { title: string; notebookId: string; notebook: { title: string } };
}) {
  return {
    ...page,
    sectionTitle: section.title,
    notebookId: section.notebookId,
    notebookTitle: section.notebook.title,
  };
}

// Static paths must be registered before "/:id" or Express treats them as ids.

/** Recently edited pages across every notebook. */
router.get("/recent", async (req, res) => {
  const pages = await prisma.page.findMany({
    where: { deletedAt: null, section: liveSection(req.userId) },
    orderBy: { updatedAt: "desc" },
    take: Math.min(Number(req.query.limit) || 8, 25),
    select: {
      id: true,
      title: true,
      updatedAt: true,
      createdAt: true,
      section: {
        select: {
          id: true,
          title: true,
          isLocked: true,
          notebookId: true,
          notebook: { select: { title: true, isLocked: true } },
        },
      },
    },
  });
  res.json(pages);
});

router.get("/trash", async (req, res) => {
  const pages = await prisma.page.findMany({
    where: { deletedAt: { not: null }, section: liveSection(req.userId) },
    orderBy: { deletedAt: "desc" },
    select: trashedSelect,
  });
  res.json(pages.map(trashedPage));
});

// Find or create the note for a day. The client sends its own date, because the
// day starts at the user's midnight and not the server's.
router.post("/daily", async (req, res) => {
  const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date") }).parse(req.body);

  const section = await prisma.$transaction(async (tx) => {
    // Two quick taps must not create two journals.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.userId}))`;
    const journal =
      (await tx.notebook.findFirst({ where: { ownerId: req.userId, title: "Journal", deletedAt: null } })) ??
      (await tx.notebook.create({ data: { title: "Journal", ownerId: req.userId } }));
    return (
      (await tx.section.findFirst({ where: { notebookId: journal.id, title: "Daily notes", deletedAt: null } })) ??
      (await tx.section.create({ data: { title: "Daily notes", notebookId: journal.id } }))
    );
  });

  const inDaily = { sectionId: section.id, title: date };
  let page = await prisma.page.findFirst({ where: { ...inDaily, deletedAt: null } });
  let created = false;
  if (!page) {
    const sortOrder = await nextPageOrder(section.id);
    const trashed = await prisma.page.findFirst({ where: { ...inDaily, deletedAt: { not: null } } });
    if (trashed) {
      page = await prisma.page.update({ where: { id: trashed.id }, data: { deletedAt: null, sortOrder } });
    } else {
      const key = await sectionKey(section, req.header("x-section-password"));
      page = await prisma.page.create({ data: { ...inDaily, content: sealContent("", key), sortOrder } });
      created = true;
    }
  }
  res.json({ id: page.id, title: page.title, sectionId: section.id, notebookId: section.notebookId, created });
});

// Embedded files: stored on disk, referenced by a signed URL in the page content.
router.post("/:id/uploads", pageUpload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "No file uploaded");
  const page = await ownedPage(req.params.id as string, req.userId);
  await sectionKey(page.section, req.header("x-section-password"));

  const { uploadId, storageKey } = await writeUpload(page.id, file.buffer);
  const upload = await prisma.pageUpload.create({
    data: {
      id: uploadId,
      pageId: page.id,
      filename: file.originalname.slice(0, 255) || "file",
      mimeType: file.mimetype || "application/octet-stream",
      size: file.size,
      storageKey,
    },
  });
  res.status(201).json({
    url: `/pages/uploads/${upload.id}?pageId=${page.id}&token=${signUploadToken(upload.id, page.id)}`,
    id: upload.id,
    filename: upload.filename,
    mimeType: upload.mimeType,
    size: upload.size,
  });
});

router.get("/:id", async (req, res) => {
  const page = await ownedPage(req.params.id, req.userId);
  const password = req.header("x-section-password");
  const key = await sectionKey(page.section, password);
  const content = await openContent(page.content, key, page.section, password);
  res.json(publicPage({ ...page, content }));
});

router.put("/:id", async (req, res) => {
  const { content, baseUpdatedAt } = z
    .object({
      content: z.string(),
      /** What the writer last saw. Sent for edits made offline, so they can't bury newer ones. */
      baseUpdatedAt: z.string().datetime().optional(),
    })
    .parse(req.body);
  const page = await ownedPage(req.params.id, req.userId);
  const key = await sectionKey(page.section, req.header("x-section-password"));
  if (baseUpdatedAt && page.updatedAt > new Date(baseUpdatedAt)) {
    throw new HttpError(409, "This page was changed somewhere else");
  }

  const pages = await prisma.page.findMany({
    where: { deletedAt: null, section: liveSection(req.userId) },
    select: { id: true, title: true, section: { select: { notebookId: true } } },
  });
  const targets = resolveLinks(
    content,
    page.id,
    pages.map((p) => ({ id: p.id, title: p.title, sameNotebook: p.section.notebookId === page.section.notebookId }))
  );

  const stored = sealContent(content, key);
  const updated = await prisma.$transaction(async (tx) => {
    // Wait for a lock change in progress, then make sure our key still fits.
    const [section] = await tx.$queryRaw<{ id: string; salt: string | null }[]>`
      SELECT s."id", s."salt" FROM "Section" s JOIN "Page" p ON p."sectionId" = s."id"
      WHERE p."id" = ${page.id} FOR SHARE OF s`;
    if (!section || section.id !== page.sectionId || section.salt !== page.section.salt) {
      throw new HttpError(423, "Section is locked");
    }
    await tx.pageLink.deleteMany({ where: { sourcePageId: page.id } });
    await tx.pageLink.createMany({ data: targets.map((id) => ({ sourcePageId: page.id, targetPageId: id })) });
    return tx.page.update({ where: { id: page.id }, data: { content: stored, updatedAt: new Date() } });
  });
  await contentSaved(page.id, content, req.header("x-hollow-collab") === "1");
  res.json(publicPage({ ...updated, content }));
});

/** Pages that link here. */
router.get("/:id/backlinks", async (req, res) => {
  const page = await ownedPage(req.params.id, req.userId);
  const links = await prisma.pageLink.findMany({
    where: { targetPageId: page.id, sourcePage: { deletedAt: null, section: liveSection(req.userId) } },
    distinct: ["sourcePageId"],
    select: {
      sourcePage: {
        select: { id: true, title: true, sectionId: true, updatedAt: true, section: { select: { notebookId: true } } },
      },
    },
  });
  res.json(links.map(({ sourcePage: { section, ...p } }) => ({ ...p, notebookId: section.notebookId })));
});

/** Pages this one links to. */
router.get("/:id/outlinks", async (req, res) => {
  const page = await ownedPage(req.params.id, req.userId);
  const links = await prisma.pageLink.findMany({
    where: { sourcePageId: page.id, targetPage: { deletedAt: null, section: liveSection(req.userId) } },
    distinct: ["targetPageId"],
    select: {
      targetPage: {
        select: { id: true, title: true, sectionId: true, updatedAt: true, section: { select: { notebookId: true } } },
      },
    },
  });
  res.json(links.map(({ targetPage: { section, ...p } }) => ({ ...p, notebookId: section.notebookId })));
});

/** Rename a page, move it to another section, or both. */
router.patch("/:id", async (req, res) => {
  const input = z
    .object({ title: title.optional(), sectionId: z.string().uuid().optional() })
    .refine((d) => d.title !== undefined || d.sectionId !== undefined, "Nothing to update")
    .parse(req.body);
  const page = await ownedPage(req.params.id, req.userId);
  const renamed = input.title !== undefined && input.title !== page.title;

  if (input.sectionId && input.sectionId !== page.sectionId) {
    const target = await prisma.section.findFirst({
      where: { id: input.sectionId, ...liveSection(req.userId) },
    });
    if (!target) throw new HttpError(400, "Invalid section");
    const move = { sectionId: target.id, sortOrder: await nextPageOrder(target.id) };

    if (!page.section.isLocked && !target.isLocked) {
      await prisma.page.update({ where: { id: page.id }, data: move });
    } else {
      // Every locked section has its own key, so the content is re-encrypted on the way.
      const from = req.header("x-section-password");
      const fromKey = await sectionKey(page.section, from);
      const toKey = await sectionKey(target, req.header("x-target-section-password") ?? from).catch((err) => {
        if (err instanceof HttpError && err.status === 423) {
          throw new HttpError(423, "The section you're moving to is locked");
        }
        throw err;
      });
      await withDocsClosed([page.id], "moved", async () => {
        const fresh = await prisma.page.findUniqueOrThrow({ where: { id: page.id }, include: { docState: true } });
        const content = await openContent(fresh.content, fromKey, page.section, from);
        const state = fresh.docState
          ? await openContent(fresh.docState.state, fromKey, page.section, from).catch(() => null)
          : null;
        await prisma.$transaction([
          prisma.page.update({
            where: { id: page.id },
            data: { ...move, content: sealContent(content, toKey) },
          }),
          state === null
            ? prisma.pageDocState.deleteMany({ where: { pageId: page.id } })
            : prisma.pageDocState.update({ where: { pageId: page.id }, data: { state: sealContent(state, toKey) } }),
        ]);
      });
    }
  }

  if (renamed) {
    await prisma.page.update({ where: { id: page.id }, data: { title: input.title, updatedAt: new Date() } });
    await renameLinks(page.id, page.section.notebookId, page.title, input.title!);
  }

  const updated = await prisma.page.findUniqueOrThrow({
    where: { id: page.id },
    select: { id: true, title: true, sectionId: true, updatedAt: true, section: { select: { notebookId: true } } },
  });
  const { section, ...rest } = updated;
  res.json({ ...rest, notebookId: section.notebookId });
});

/**
 * Keep `[[links]]` in other pages readable after a rename. Locked pages can't be
 * rewritten without their password; their links keep working because they carry the page id.
 */
async function renameLinks(pageId: string, notebookId: string, from: string, to: string) {
  const siblings = await prisma.page.findMany({
    where: { id: { not: pageId }, section: { notebookId, isLocked: false } },
    select: { id: true, content: true },
  });
  for (const sibling of siblings) {
    const plain = unsealAtRest(sibling.content);
    if (!plain.includes("[[")) continue;
    const next = renameInContent(plain, from, to);
    if (next === plain) continue;
    await prisma.page.update({ where: { id: sibling.id }, data: { content: sealAtRest(next) } });
    await renameLinksInDoc(sibling.id, from, to);
  }
}

/** Moves to the recycle bin. Only ?permanent=true deletes for good, so a repeated request can't. */
router.delete("/:id", async (req, res) => {
  const page = await prisma.page.findFirst({
    where: { id: req.params.id, section: { notebook: { ownerId: req.userId } } },
  });
  if (!page) throw notFound();
  if (req.query.permanent === "true") {
    await destroy({ id: page.id }, () => prisma.page.delete({ where: { id: page.id } }));
  } else if (!page.deletedAt) {
    await withDocsClosed([page.id], "deleted", () =>
      prisma.page.update({ where: { id: page.id }, data: { deletedAt: new Date() } })
    );
  }
  res.status(204).end();
});

router.post("/:id/restore", async (req, res) => {
  const page = await prisma.page.findFirst({
    where: { id: req.params.id, deletedAt: { not: null }, section: liveSection(req.userId) },
  });
  if (!page) throw notFound();
  const restored = await prisma.page.update({
    where: { id: page.id },
    data: { deletedAt: null, sortOrder: await nextPageOrder(page.sectionId) },
    select: trashedSelect,
  });
  res.json(trashedPage(restored));
});

const tagName = z.object({ name: z.string().trim().min(1, "Type a tag name").max(50, "That tag is too long") });

router.post("/:id/tags", async (req, res) => {
  const { name } = tagName.parse(req.body);
  const page = await ownedPage(req.params.id, req.userId);
  const connect = { pages: { connect: { id: page.id } } };
  const tag = await prisma.tag.upsert({ where: { name }, create: { name, ...connect }, update: connect });
  res.status(201).json(tag);
});

router.delete("/:id/tags/:tagId", async (req, res) => {
  const page = await ownedPage(req.params.id, req.userId);
  await prisma.page.update({
    where: { id: page.id },
    data: { tags: { disconnect: { id: req.params.tagId } } },
  });
  res.status(204).end();
});

export default router;
