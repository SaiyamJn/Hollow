// JWT auth: login/register mint a token with `{ userId, sid }`. Every request
// verifies the signature and checks that the AuthSession row is still active.
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      userId: string;
      sessionId: string;
    }
  }
}

/** The signed-in session behind a token, or null. Database errors propagate. */
export async function readSession(token: string | undefined) {
  let payload: { userId?: string; sid?: string };
  try {
    payload = jwt.verify(token ?? "", process.env.JWT_SECRET!) as typeof payload;
  } catch {
    return { error: "Invalid or expired token" as const };
  }
  if (!payload.userId || !payload.sid) return { error: "Invalid or expired token" as const };
  const session = await prisma.authSession.findUnique({ where: { id: payload.sid } });
  if (!session || session.userId !== payload.userId || session.revokedAt) {
    return { error: "Session ended. Please sign in again." as const };
  }
  return { session };
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing token" });
    return;
  }
  const { session, error } = await readSession(header.slice(7));
  if (!session) {
    res.status(401).json({ error });
    return;
  }

  req.userId = session.userId;
  req.sessionId = session.id;
  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS) {
    void prisma.authSession
      .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }
  next();
};
