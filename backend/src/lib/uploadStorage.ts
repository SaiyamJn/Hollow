// Files embedded in pages, sealed on disk with the server key.
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { sealFile, unsealFile } from "./encryption";

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");

export async function writeUpload(pageId: string, data: Buffer): Promise<{ uploadId: string; storageKey: string }> {
  const uploadId = randomUUID();
  const storageKey = path.posix.join(pageId, uploadId);
  await fs.mkdir(path.join(UPLOAD_DIR, pageId), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, storageKey), sealFile(data));
  return { uploadId, storageKey };
}

export async function readUpload(storageKey: string): Promise<Buffer> {
  return unsealFile(await fs.readFile(path.join(UPLOAD_DIR, storageKey)));
}

/** Remove everything uploaded to these pages. Missing folders are fine. */
export async function deletePageFiles(pageIds: string[]) {
  for (const id of pageIds) {
    await fs
      .rm(path.join(UPLOAD_DIR, id), { recursive: true, force: true })
      .catch((err) => console.error(`Couldn't delete files of page ${id}:`, err));
  }
}
