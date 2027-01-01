// Everything that turns a section password into readable or writable content.
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { decrypt, deriveKey, encrypt, isSealedAtRest, sealAtRest, unsealAtRest } from "./encryption";
import { HttpError } from "./http";
import { prisma } from "./prisma";

export interface LockInfo {
  id: string;
  isLocked: boolean;
  passwordHash: string | null;
  salt: string | null;
}

const MAX_MISSES = 10;
const WINDOW_MS = 10 * 60 * 1000;
const misses = new Map<string, { count: number; until: number }>();

// bcrypt costs ~300 ms of CPU, and a locked page asks for it on every autosave.
// Remember only *that* a password matched (keyed by a per-process HMAC), never
// the password or the derived key.
const bootSecret = crypto.randomBytes(32);
const proven = new Map<string, number>();

/** Verify a section or notebook password, or throw. */
export async function checkPassword(lockId: string, hash: string, password: string, what: string) {
  const now = Date.now();
  const miss = misses.get(lockId);
  if (miss && miss.until > now && miss.count >= MAX_MISSES) {
    throw new HttpError(429, "Too many wrong passwords. Try again in a few minutes.");
  }

  const proof = crypto.createHmac("sha256", bootSecret).update(`${lockId}\0${hash}\0${password}`).digest("base64");
  if ((proven.get(proof) ?? 0) > now) return;

  if (!(await bcrypt.compare(password, hash))) {
    const count = miss && miss.until > now ? miss.count + 1 : 1;
    misses.set(lockId, { count, until: now + WINDOW_MS });
    throw new HttpError(401, `Incorrect ${what} password`);
  }
  misses.delete(lockId);
  for (const [key, until] of proven) if (until <= now) proven.delete(key);
  proven.set(proof, now + WINDOW_MS);
}

/** The section's content key, or null when the section isn't locked. */
export async function sectionKey(section: LockInfo, password: string | undefined): Promise<Buffer | null> {
  if (!section.isLocked) return null;
  if (!password || !section.passwordHash || !section.salt) throw new HttpError(423, "Section is locked");
  await checkPassword(section.id, section.passwordHash, password, "section");
  return deriveKey(password, section.salt);
}

export function sealContent(plain: string, key: Buffer | null): string {
  return key ? encrypt(plain, key) : sealAtRest(plain);
}

/**
 * Read stored content with a section key.
 * Older versions moved pages between locked sections without re-encrypting
 * them. When the notebook shares one password those pages can still be opened
 * with a sibling section's salt, so try that before giving up.
 */
export async function openContent(
  stored: string,
  key: Buffer | null,
  section: LockInfo & { notebookId: string },
  password: string | undefined
): Promise<string> {
  if (!key || isSealedAtRest(stored)) return unsealAtRest(stored);
  if (!stored) return "";
  try {
    return decrypt(stored, key);
  } catch {
    const siblings = await prisma.section.findMany({
      where: { notebookId: section.notebookId, id: { not: section.id }, salt: { not: null } },
      select: { salt: true },
    });
    for (const { salt } of siblings) {
      try {
        return decrypt(stored, await deriveKey(password!, salt!));
      } catch {
        // not this one
      }
    }
    throw new HttpError(422, "This page was encrypted with a different password and can't be opened with this one.");
  }
}
