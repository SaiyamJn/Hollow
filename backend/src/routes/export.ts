import { Router } from "express";
import { prisma } from "../lib/prisma";
import { unsealAtRest } from "../lib/encryption";
import { publicNote } from "./quicknotes";

const router = Router();

/** Everything in the account as one JSON file. Locked pages are listed without their content. */
router.get("/export", async (req, res) => {
  const mine = { ownerId: req.userId, deletedAt: null };
  const [user, notebooks, notes, tasks] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: req.userId },
      select: { name: true, username: true, email: true, createdAt: true },
    }),
    prisma.notebook.findMany({
      where: mine,
      orderBy: { createdAt: "asc" },
      include: {
        sections: {
          where: { deletedAt: null },
          orderBy: [{ sortOrder: "desc" }, { createdAt: "asc" }],
          include: {
            pages: {
              where: { deletedAt: null },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
              include: { tags: { select: { name: true } } },
            },
          },
        },
      },
    }),
    prisma.quickNote.findMany({ where: mine, orderBy: { createdAt: "asc" } }),
    prisma.task.findMany({ where: mine, orderBy: { createdAt: "asc" } }),
  ]);

  const readBlocks = (content: string) => {
    const plain = unsealAtRest(content);
    try {
      return JSON.parse(plain);
    } catch {
      return plain;
    }
  };

  res.set("Content-Disposition", `attachment; filename="hollow-export-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({
    exportedAt: new Date(),
    account: user,
    notebooks: notebooks.map((nb) => ({
      title: nb.title,
      createdAt: nb.createdAt,
      sections: nb.sections.map((s) => ({
        title: s.title,
        locked: s.isLocked,
        pages: s.pages.map((p) => ({
          title: p.title,
          tags: p.tags.map((t) => t.name),
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          ...(s.isLocked ? { locked: true } : { content: readBlocks(p.content) }),
        })),
      })),
    })),
    quickNotes: notes.map(publicNote).map(({ title, content, kind, items, pinned, archived, createdAt }) => ({
      title,
      ...(kind === "list" ? { items } : { content }),
      pinned,
      archived,
      createdAt,
    })),
    tasks: tasks.map((t) => ({
      id: t.id,
      parentTaskId: t.parentTaskId,
      title: unsealAtRest(t.title),
      description: unsealAtRest(t.description),
      class: t.group,
      focus: t.focus,
      starred: t.starred,
      done: t.done,
      dueAt: t.dueAt,
      repeat: t.repeatRule,
      completedAt: t.completedAt,
      createdAt: t.createdAt,
    })),
  });
});

export default router;
