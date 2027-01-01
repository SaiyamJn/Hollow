import type { ErrorRequestHandler, RequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { DecryptError } from "./encryption";

/** An error whose message is safe to show to the person using the app. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export const notFound = (message = "Not found") => new HttpError(404, message);

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "cross-origin",
    // Everything here is private to one account.
    "Cache-Control": "no-store",
  });
  next();
};

/**
 * Section passwords travel in headers, which can't hold most scripts. Current
 * clients percent-encode them and say so; older ones send them as they are.
 */
export const decodePasswords: RequestHandler = (req, _res, next) => {
  if (req.header("x-hollow-encoded")) {
    for (const name of ["x-section-password", "x-target-section-password"]) {
      const value = req.header(name);
      if (!value) continue;
      try {
        req.headers[name] = decodeURIComponent(value);
      } catch {
        throw new HttpError(400, "Invalid request");
      }
    }
  }
  next();
};

const DB_DOWN = new Set(["P1000", "P1001", "P1002", "P1008", "P1017", "P2024"]);

function describe(err: any): [status: number, message: string] {
  if (err instanceof HttpError) return [err.status, err.message];
  if (err instanceof ZodError) return [400, err.issues[0]?.message ?? "Invalid request"];
  if (err instanceof MulterError) {
    return err.code === "LIMIT_FILE_SIZE" ? [413, "Files can be up to 15 MB"] : [400, "Upload failed"];
  }
  if (err instanceof DecryptError) {
    return [500, "Saved content can't be decrypted. Check that CONTENT_ENCRYPTION_KEY hasn't changed."];
  }
  if (err?.type === "entity.too.large") return [413, "That's too large to save"];
  if (err?.type === "entity.parse.failed") return [400, "Invalid JSON"];
  if (err?.code === "P2025") return [404, "Not found"];
  if (err?.code === "P2021" || err?.code === "P2022") {
    return [503, "Database is missing a recent migration. Run: npx prisma migrate deploy"];
  }
  if (err instanceof Prisma.PrismaClientInitializationError || DB_DOWN.has(err?.code)) {
    return [503, "The database is unavailable. Try again in a moment."];
  }
  return [500, "Something went wrong on the server"];
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const [status, message] = describe(err);
  if (status >= 500) console.error(`${req.method} ${req.path} failed:`, err);
  res.status(status).json({ error: message });
};
