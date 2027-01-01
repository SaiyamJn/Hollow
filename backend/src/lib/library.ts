// Ownership lookups and lock changes shared by the notebook, section and page routes.
import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { decrypt, deriveKey, encrypt, generateSalt, isSealedAtRest, sealAtRest, unsealAtRest } from "./encryption";
import { HttpError, notFound } from "./http";
import { prisma } from "./prisma";
import { openContent } from "./vault";
import { emitToUser, withDocsClosed } from "../sockets/collab";

export const title = z.string().trim().min(1, "Give it a name").max(300, "That name is too long");
export const idList = (max: number) => z.object({ ids: z.array(z.string().uuid()).min(1).max(max) });

/** A section that is reachable: owned, and not in the recycle bin. */
export const liveSection = (ownerId: string) =>
  ({ deletedAt: null, notebook: { ownerId, deletedAt: null } }) satisfies Prisma.SectionWhereInput;

export async function ownedNotebook(id: string, ownerId: string) {
  const notebook = await prisma.notebook.findFirst({ where: { id, ownerId, deletedAt: null } });
  if (!notebook) throw notFound();
  return notebook;
}

export async function ownedSection(id: string, ownerId: string) {
  const section = await prisma.section.findFirst({
    where: { id, ...liveSection(ownerId) },
    include: { notebook: true },
  });
  if (!section) throw notFound();
  return section;
}

export async function ownedPage(id: string, ownerId: string) {
  const page = await prisma.page.findFirst({
    where: { id, deletedAt: null, section: liveSection(ownerId) },
    include: { section: { include: { notebook: true } }, tags: { orderBy: { name: "asc" } } },
  });
  if (!page) throw notFound();
  return page;
}

/** Next free position at the bottom of a section. */
export async function nextPageOrder(sectionId: string) {
  const { _max } = await prisma.page.aggregate({
    where: { sectionId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? 0) + 1;
}

/** Tell this person's other devices to refresh after a successful change. */
export const announces =
  (event: string): RequestHandler =>
  (req, res, next) => {
    // Content saves (PUT) happen every few seconds while typing and don't change any list.
    if (["POST", "PATCH", "DELETE"].includes(req.method)) {
      res.on("finish", () => {
        if (res.statusCode < 400) emitToUser(req.userId, event);
      });
    }
    next();
  };

const LOCK_TX = { maxWait: 15_000, timeout: 120_000 };

/** Page saves take a share lock on their section, so they can't slip in between our read and write. */
async function holdSections(tx: Prisma.TransactionClient, ids: string[]) {
  await tx.$queryRaw`SELECT "id" FROM "Section" WHERE "id" IN (${Prisma.join(ids)}) FOR UPDATE`;
}

const pageIdsIn = async (sectionIds: string[]) =>
  (await prisma.page.findMany({ where: { sectionId: { in: sectionIds } }, select: { id: true } })).map((p) => p.id);

/** Encrypt sections with a password, all or nothing. Also marks the notebook when given. */
export async function lockSections(sectionIds: string[], password: string, notebookId?: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  await withDocsClosed(await pageIdsIn(sectionIds), "locked", () =>
    prisma.$transaction(async (tx) => {
      if (sectionIds.length > 0) await holdSections(tx, sectionIds);
      for (const sectionId of sectionIds) {
        const salt = generateSalt();
        const key = await deriveKey(password, salt);
        const pages = await tx.page.findMany({ where: { sectionId }, include: { docState: true } });
        for (const page of pages) {
          await tx.page.update({
            where: { id: page.id },
            data: { content: encrypt(unsealAtRest(page.content), key) },
          });
          if (page.docState) {
            await tx.pageDocState.update({
              where: { pageId: page.id },
              data: { state: encrypt(unsealAtRest(page.docState.state), key) },
            });
          }
        }
        await tx.section.update({ where: { id: sectionId }, data: { isLocked: true, passwordHash, salt } });
      }
      if (notebookId) {
        await tx.notebook.update({
          where: { id: notebookId },
          data: { isLocked: true, passwordHash, salt: generateSalt() },
        });
      }
    }, LOCK_TX)
  );
}

/**
 * Decrypt sections and drop their lock, all or nothing. The password must already
 * be checked. Stops without changing anything if a page can't be read, rather
 * than storing something unreadable. Also unmarks the notebook when given.
 */
export async function unlockSections(
  sections: Prisma.SectionGetPayload<object>[],
  password: string,
  notebookId?: string
) {
  const open = { isLocked: false, passwordHash: null, salt: null };
  const ids = sections.map((s) => s.id);
  await withDocsClosed(await pageIdsIn(ids), "unlocked", () =>
    prisma.$transaction(async (tx) => {
      if (ids.length > 0) await holdSections(tx, ids);
      for (const section of sections) {
        const key = await deriveKey(password, section.salt!);
        const pages = await tx.page.findMany({ where: { sectionId: section.id }, include: { docState: true } });
        for (const page of pages) {
          const plain = await openContent(page.content, key, section, password).catch(() => {
            throw new HttpError(
              422,
              `“${page.title}” was encrypted with a different password, so nothing was changed.`
            );
          });
          await tx.page.update({ where: { id: page.id }, data: { content: sealAtRest(plain) } });
          if (!page.docState) continue;
          try {
            const state = page.docState.state;
            const doc = isSealedAtRest(state) ? unsealAtRest(state) : decrypt(state, key);
            await tx.pageDocState.update({ where: { pageId: page.id }, data: { state: sealAtRest(doc) } });
          } catch {
            // The page content above is good; the next open starts a fresh document from it.
            await tx.pageDocState.delete({ where: { pageId: page.id } });
          }
        }
        await tx.section.update({ where: { id: section.id }, data: open });
      }
      if (notebookId) await tx.notebook.update({ where: { id: notebookId }, data: open });
    }, LOCK_TX)
  );
}
