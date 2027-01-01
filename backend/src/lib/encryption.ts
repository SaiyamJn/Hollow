// Encryption for Hollow content at rest.
//
// 1) Locked sections (the user's own password):
//    PBKDF2 (100k, SHA-256) → 32-byte key + AES-256-GCM.
//    The key is derived per request and never stored.
//
// 2) Everything else (unlocked pages, quick notes, tasks, Yjs snapshots, files):
//    AES-256-GCM with a server CONTENT_ENCRYPTION_KEY (or a key derived from
//    JWT_SECRET). Text is stored as `h1.<base64>` so legacy plaintext still reads.
//
// Payload layout for both: [12-byte IV][16-byte auth tag][ciphertext].
import crypto from "crypto";
import { promisify } from "util";

const pbkdf2 = promisify(crypto.pbkdf2);
const ITERATIONS = 100_000;
const KEY_LENGTH = 32;
const AT_REST_PREFIX = "h1.";
// Prefix plus at least IV + tag, so a note that merely starts with "h1." stays text.
const SEALED_TEXT = /^h1\.[A-Za-z0-9+/]{38,}={0,2}$/;
const SEALED_FILE = Buffer.from("HLWF1");

export class DecryptError extends Error {}

export function generateSalt(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function deriveKey(password: string, salt: string): Promise<Buffer> {
  return pbkdf2(password, salt, ITERATIONS, KEY_LENGTH, "sha256");
}

function encryptBytes(plain: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

function decryptBytes(payload: Buffer, key: Buffer): Buffer {
  if (payload.length < 28) throw new DecryptError("Invalid ciphertext");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  try {
    return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
  } catch {
    throw new DecryptError("Wrong key or damaged ciphertext");
  }
}

export function encrypt(plainText: string, key: Buffer): string {
  return encryptBytes(Buffer.from(plainText, "utf8"), key).toString("base64");
}

export function decrypt(payload: string, key: Buffer): string {
  return decryptBytes(Buffer.from(payload, "base64"), key).toString("utf8");
}

let cachedAtRestKey: Buffer | null = null;

/**
 * 32-byte AES key for server-side at-rest encryption.
 * Prefer CONTENT_ENCRYPTION_KEY (64-char hex). Falls back to a stable hash of
 * JWT_SECRET so existing installs without a dedicated key keep working.
 */
function getAtRestKey(): Buffer {
  if (cachedAtRestKey) return cachedAtRestKey;
  const raw = process.env.CONTENT_ENCRYPTION_KEY?.trim();
  if (!raw) {
    cachedAtRestKey = crypto.createHash("sha256").update(`hollow-at-rest:${process.env.JWT_SECRET!.trim()}`).digest();
  } else if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    cachedAtRestKey = Buffer.from(raw, "hex");
  } else {
    const b64 = Buffer.from(raw, "base64");
    cachedAtRestKey = b64.length === 32 ? b64 : crypto.createHash("sha256").update(raw).digest();
  }
  return cachedAtRestKey;
}

/** Call once at startup so a misconfigured server stops before the first write. */
export function assertSecretsConfigured(): void {
  const jwt = process.env.JWT_SECRET?.trim();
  if (!jwt) {
    throw new Error("JWT_SECRET is required. Add JWT_SECRET=$(openssl rand -hex 32) to .env and restart.");
  }
  if (jwt.length < 16) {
    console.warn("[hollow] JWT_SECRET is shorter than 16 characters. Use `openssl rand -hex 32`.");
  }
  if (!process.env.CONTENT_ENCRYPTION_KEY?.trim()) {
    console.warn(
      "[hollow] CONTENT_ENCRYPTION_KEY is unset, so the content key comes from JWT_SECRET. " +
        "Changing JWT_SECRET would make saved content unreadable."
    );
  }
}

export function isSealedAtRest(value: string): boolean {
  return SEALED_TEXT.test(value);
}

export function sealAtRest(plainText: string): string {
  return AT_REST_PREFIX + encrypt(plainText, getAtRestKey());
}

/** Legacy plaintext passes through unchanged until the next write seals it. */
export function unsealAtRest(stored: string): string {
  return isSealedAtRest(stored) ? decrypt(stored.slice(AT_REST_PREFIX.length), getAtRestKey()) : stored;
}

export function sealFile(plain: Buffer): Buffer {
  return Buffer.concat([SEALED_FILE, encryptBytes(plain, getAtRestKey())]);
}

/** Files uploaded before sealing existed are returned as they are. */
export function unsealFile(stored: Buffer): Buffer {
  if (!stored.subarray(0, SEALED_FILE.length).equals(SEALED_FILE)) return stored;
  return decryptBytes(stored.subarray(SEALED_FILE.length), getAtRestKey());
}
