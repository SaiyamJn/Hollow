import { Router, type RequestHandler } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError, notFound } from "../lib/http";
import { destroy } from "../lib/trash";
import { credentialLimit, signInLimit } from "../middleware/rateLimit";
import { endLiveSessions } from "../sockets/collab";
import { endSessions, newPassword } from "./auth";

const router = Router();

function adminCredentials() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || password.length < 8) throw new HttpError(403, "Admin access is not configured");
  return { email, password };
}

/** Compare hashes so neither the length nor the content leaks through timing. */
function same(a: string, b: string) {
  const digest = (s: string) => crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

const loginSchema = z.object({ email: z.string(), password: z.string() });

/** Separate from user accounts: credentials come only from the environment. */
router.post("/login", credentialLimit, signInLimit, (req, res) => {
  const admin = adminCredentials();
  const parsed = loginSchema.safeParse(req.body);
  const emailOk = same(parsed.data?.email.trim().toLowerCase() ?? "", admin.email);
  const passwordOk = same(parsed.data?.password ?? "", admin.password);
  if (!emailOk || !passwordOk) throw new HttpError(401, "Invalid email or password");
  const token = jwt.sign({ role: "admin", email: admin.email }, process.env.JWT_SECRET!, { expiresIn: "12h" });
  res.json({ token, email: admin.email });
});

const requireAdmin: RequestHandler = (req, _res, next) => {
  const { email } = adminCredentials();
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw new HttpError(401, "Missing token");
  let payload: { role?: string; email?: string };
  try {
    payload = jwt.verify(header.slice(7), process.env.JWT_SECRET!) as typeof payload;
  } catch {
    throw new HttpError(401, "Invalid or expired token");
  }
  // A token for a previous admin address stops working when the address changes.
  if (payload.role !== "admin" || payload.email !== email) throw new HttpError(403, "Admin access required");
  next();
};

router.use(requireAdmin);

interface UserRow {
  id: string;
  name: string;
  username: string;
  email: string;
  joinedAt: Date;
  notebooks: number;
  sections: number;
  lockedSections: number;
  pages: number;
  quickNotes: number;
  tasks: number;
  tasksDone: number;
  contentBytes: number;
  lastActive: Date | null;
}

// Counts per account. Never returns content or titles.
router.get("/stats", async (_req, res) => {
  const users = await prisma.$queryRaw<UserRow[]>`
    SELECT u."id", u."name", u."username", u."email", u."createdAt" AS "joinedAt",
      (SELECT COUNT(*)::int FROM "Notebook" n WHERE n."ownerId" = u."id") AS "notebooks",
      COALESCE(lib."sections", 0)::int AS "sections",
      COALESCE(lib."lockedSections", 0)::int AS "lockedSections",
      COALESCE(lib."pages", 0)::int AS "pages",
      (SELECT COUNT(*)::int FROM "QuickNote" q WHERE q."ownerId" = u."id") AS "quickNotes",
      COALESCE(t."tasks", 0)::int AS "tasks",
      COALESCE(t."done", 0)::int AS "tasksDone",
      (COALESCE(lib."bytes", 0) + COALESCE(f."bytes", 0))::float AS "contentBytes",
      GREATEST(lib."edited", t."created", a."seen") AS "lastActive"
    FROM "User" u
    LEFT JOIN (
      SELECT n."ownerId", COUNT(DISTINCT s."id") AS "sections",
        COUNT(DISTINCT s."id") FILTER (WHERE s."isLocked") AS "lockedSections",
        COUNT(p."id") AS "pages", SUM(LENGTH(p."content")) AS "bytes", MAX(p."updatedAt") AS "edited"
      FROM "Notebook" n JOIN "Section" s ON s."notebookId" = n."id" LEFT JOIN "Page" p ON p."sectionId" = s."id"
      GROUP BY n."ownerId"
    ) lib ON lib."ownerId" = u."id"
    LEFT JOIN (
      SELECT n."ownerId", SUM(up."size") AS "bytes"
      FROM "PageUpload" up JOIN "Page" p ON p."id" = up."pageId"
      JOIN "Section" s ON s."id" = p."sectionId" JOIN "Notebook" n ON n."id" = s."notebookId"
      GROUP BY n."ownerId"
    ) f ON f."ownerId" = u."id"
    LEFT JOIN (
      SELECT "ownerId", COUNT(*) AS "tasks", COUNT(*) FILTER (WHERE "done") AS "done", MAX("createdAt") AS "created"
      FROM "Task" GROUP BY "ownerId"
    ) t ON t."ownerId" = u."id"
    LEFT JOIN (
      SELECT "userId", MAX("lastSeenAt") AS "seen" FROM "AuthSession" WHERE "revokedAt" IS NULL GROUP BY "userId"
    ) a ON a."userId" = u."id"
    ORDER BY u."createdAt" DESC`;

  const sum = (pick: (u: UserRow) => number) => users.reduce((total, u) => total + pick(u), 0);
  res.json({
    totals: {
      users: users.length,
      notebooks: sum((u) => u.notebooks),
      sections: sum((u) => u.sections),
      pages: sum((u) => u.pages),
      quickNotes: sum((u) => u.quickNotes),
      tasks: sum((u) => u.tasks),
      links: await prisma.pageLink.count(),
    },
    users,
  });
});

/** For someone who forgot theirs. Signs them out everywhere. Locked sections keep their own passwords. */
router.post("/users/:id/password", async (req, res) => {
  const { password } = z.object({ password: newPassword }).parse(req.body);
  const { count } = await prisma.user.updateMany({
    where: { id: req.params.id },
    data: { passwordHash: await bcrypt.hash(password, 12) },
  });
  if (!count) throw notFound("User not found");
  res.json({ signedOut: await endSessions({ userId: req.params.id }) });
});

/** Permanently delete an account and everything in it. */
router.delete("/users/:id", async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: { id: true, authSessions: { select: { id: true } } },
  });
  if (!user) throw notFound("User not found");
  await destroy({ section: { notebook: { ownerId: user.id } } }, () => prisma.user.delete({ where: { id: user.id } }));
  endLiveSessions(user.authSessions.map((s) => s.id));
  res.status(204).end();
});

export default router;
