// Permanent deletion. Rows cascade in the database; files and live documents
// have to be cleaned up by hand.
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { deletePageFiles } from "./uploadStorage";
import { withDocsClosed } from "../sockets/collab";

const TRASH_MS = 7 * 24 * 60 * 60 * 1000;

/** Delete rows that own pages, along with those pages' documents and files. */
export async function destroy(pages: Prisma.PageWhereInput, remove: () => Promise<unknown>) {
  const ids = (await prisma.page.findMany({ where: pages, select: { id: true } })).map((p) => p.id);
  await withDocsClosed(ids, "deleted", remove);
  await deletePageFiles(ids);
}

/** Empty everything that has sat in the recycle bin longer than 7 days. */
export async function purgeExpired() {
  const expired = { deletedAt: { lt: new Date(Date.now() - TRASH_MS) } };
  await prisma.quickNote.deleteMany({ where: expired });
  await prisma.task.deleteMany({ where: expired });
  await prisma.authSession.deleteMany({ where: { revokedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } });
  await destroy({ section: { notebook: expired } }, () => prisma.notebook.deleteMany({ where: expired }));
  await destroy({ section: expired }, () => prisma.section.deleteMany({ where: expired }));
  await destroy(expired, () => prisma.page.deleteMany({ where: expired }));
}
