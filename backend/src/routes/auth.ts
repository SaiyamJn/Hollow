import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError, notFound } from "../lib/http";
import { destroy } from "../lib/trash";
import { requireAuth } from "../middleware/auth";
import { credentialLimit, signInLimit } from "../middleware/rateLimit";
import { emitToUser, endLiveSessions } from "../sockets/collab";

const router = Router();

const SESSION_TTL = "3650d";
const MAX_PREFERENCES = 32_000;
/** Hash of a random string, compared when the account doesn't exist so both cases take equally long. */
const NOBODY = "$2a$12$YkivF4Y6PMxqwrd28/cdEO1hW3Hygw20XRdarJw3B/YuMhS9CyPKm";

export const registrationOpen = () => process.env.ALLOW_REGISTRATION?.trim().toLowerCase() !== "false";

const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(32, "Username must be at most 32 characters")
  .regex(/^[a-z0-9_]+$/, "Username may only contain letters, numbers, and underscores");
const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
const name = z.string().trim().min(1, "Display name is required").max(80, "That name is too long");
export const newPassword = z.string().min(8, "Password must be at least 8 characters").max(200, "That password is too long");

const device = {
  deviceName: z.string().max(120).optional(),
  platform: z.string().max(40).optional(),
  client: z.string().max(40).optional(),
  deviceId: z.string().max(64).optional(),
};

const registerSchema = z.object({ email, username, password: newPassword, name, ...device });

// `login` is an email or a username. Older clients send it as `email`.
const loginSchema = z
  .object({ password: z.string().min(1, "Enter your password"), login: z.string().optional(), email: z.string().optional(), ...device })
  .transform(({ login, email, ...rest }) => ({ ...rest, login: (login || email || "").trim().toLowerCase() }))
  .refine((d) => d.login, "Email or username is required");

const accountSchema = z
  .object({
    currentPassword: z.string().optional(),
    name: name.optional(),
    username: username.optional(),
    email: email.optional(),
    newPassword: newPassword.optional(),
  })
  .refine((d) => !d.newPassword || d.currentPassword, "Current password is required");

function readPreferences(raw: string | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function publicUser(user: { id: string; email: string; username: string; name: string; preferences: string | null }) {
  const { id, email, username, name } = user;
  return { id, email, username, name, preferences: readPreferences(user.preferences) };
}

/** Turn a lost race on a unique column into the same message the check gives. */
function rethrowTaken(err: any): never {
  if (err?.code === "P2002") {
    const column = String(err.meta?.target ?? "");
    throw new HttpError(409, column.includes("email") ? "Email already registered" : "Username already taken");
  }
  throw err;
}

export async function endSessions(where: { userId: string; id?: string | { not: string }; deviceId?: string }) {
  const ending = await prisma.authSession.findMany({ where: { ...where, revokedAt: null }, select: { id: true } });
  const ids = ending.map((s) => s.id);
  await prisma.authSession.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date() } });
  endLiveSessions(ids);
  return ids.length;
}

type DeviceInfo = { deviceName?: string; platform?: string; client?: string; deviceId?: string };

async function issueSession(userId: string, info: DeviceInfo, req: Request) {
  // Signing in again on the same device replaces its old entry in the list.
  if (info.deviceId) await endSessions({ userId, deviceId: info.deviceId });
  const client = info.client?.trim() || "unknown";
  const fallback = client === "hollow-web" ? "Hollow Web" : client === "hollow-mobile" ? "Hollow Mobile" : "Hollow";
  const session = await prisma.authSession.create({
    data: {
      userId,
      client,
      deviceName: info.deviceName?.trim() || fallback,
      platform: info.platform?.trim() || "unknown",
      deviceId: info.deviceId || null,
      ip: req.ip ?? null,
    },
  });
  return jwt.sign({ userId, sid: session.id }, process.env.JWT_SECRET!, { expiresIn: SESSION_TTL });
}

router.post("/register", credentialLimit, async (req, res) => {
  if (!registrationOpen()) throw new HttpError(403, "This server isn't accepting new accounts");
  const input = registerSchema.parse(req.body);
  const [byEmail, byUsername] = await Promise.all([
    prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { username: input.username }, select: { id: true } }),
  ]);
  if (byEmail) throw new HttpError(409, "Email already registered");
  if (byUsername) throw new HttpError(409, "Username already taken");

  const user = await prisma.user
    .create({
      data: {
        email: input.email,
        username: input.username,
        name: input.name,
        passwordHash: await bcrypt.hash(input.password, 12),
      },
    })
    .catch(rethrowTaken);
  res.status(201).json({ token: await issueSession(user.id, input, req), user: publicUser(user) });
});

router.post("/login", credentialLimit, signInLimit, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({
    where: input.login.includes("@") ? { email: input.login } : { username: input.login },
  });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? NOBODY);
  if (!user || !ok) throw new HttpError(401, "Invalid email/username or password");
  res.json({ token: await issueSession(user.id, input, req), user: publicUser(user) });
});

router.use(requireAuth);

/** Cheap session check for clients. */
router.get("/me", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  res.json({ user: publicUser(user) });
});

router.get("/preferences", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, select: { preferences: true } });
  res.json({ preferences: readPreferences(user.preferences) });
});

/** Merges into the stored preferences. */
router.put("/preferences", async (req, res) => {
  const input = z.object({ preferences: z.record(z.unknown()) }, { message: "Invalid preferences object" }).parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, select: { preferences: true } });
  const preferences = { ...readPreferences(user.preferences), ...input.preferences };
  const stored = JSON.stringify(preferences);
  if (stored.length > MAX_PREFERENCES) throw new HttpError(413, "Too many preferences");
  await prisma.user.update({ where: { id: req.userId }, data: { preferences: stored } });
  emitToUser(req.userId, "preferences:changed");
  res.json({ ok: true, preferences });
});

/** Devices signed in to this account. */
router.get("/sessions", async (req, res) => {
  const sessions = await prisma.authSession.findMany({
    where: { userId: req.userId, revokedAt: null },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, deviceName: true, platform: true, client: true, createdAt: true, lastSeenAt: true },
  });
  res.json({ sessions: sessions.map((s) => ({ ...s, current: s.id === req.sessionId })) });
});

router.delete("/sessions/:id", async (req, res) => {
  const session = await prisma.authSession.findFirst({ where: { id: req.params.id, userId: req.userId } });
  if (!session) throw notFound("Session not found");
  await endSessions({ userId: req.userId, id: session.id });
  res.json({ ok: true, current: session.id === req.sessionId });
});

router.post("/sessions/revoke-others", async (req, res) => {
  res.json({ ok: true, revoked: await endSessions({ userId: req.userId, id: { not: req.sessionId } }) });
});

/** Change name, username, email or password. A new password signs out every other device. */
router.patch("/account", credentialLimit, async (req, res) => {
  const input = accountSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });

  const data: { name?: string; username?: string; email?: string; passwordHash?: string } = {};
  if (input.name && input.name !== user.name) data.name = input.name;
  if (input.username && input.username !== user.username) data.username = input.username;
  if (input.email && input.email !== user.email) data.email = input.email;
  if (input.newPassword) {
    if (!(await bcrypt.compare(input.currentPassword!, user.passwordHash))) {
      throw new HttpError(401, "Current password is incorrect");
    }
    if (input.newPassword === input.currentPassword) throw new HttpError(400, "New password must be different");
    data.passwordHash = await bcrypt.hash(input.newPassword, 12);
  }
  if (Object.keys(data).length === 0) throw new HttpError(400, "Nothing to update");

  const updated = await prisma.user.update({ where: { id: user.id }, data }).catch(rethrowTaken);
  const revoked = data.passwordHash ? await endSessions({ userId: user.id, id: { not: req.sessionId } }) : 0;
  res.json({ user: publicUser(updated), revoked });
});

/** Permanently delete this account and everything in it. */
router.post("/account/delete", credentialLimit, async (req, res) => {
  const { password } = z.object({ password: z.string().min(1, "Enter your password") }).parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.userId },
    include: { authSessions: { select: { id: true } } },
  });
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, "Incorrect password");
  await destroy({ section: { notebook: { ownerId: user.id } } }, () => prisma.user.delete({ where: { id: user.id } }));
  res.status(204).end();
  endLiveSessions(user.authSessions.map((s) => s.id));
});

router.post("/logout", async (req, res) => {
  await endSessions({ userId: req.userId, id: req.sessionId });
  res.json({ ok: true });
});

export default router;
