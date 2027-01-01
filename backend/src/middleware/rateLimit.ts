import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const WINDOW_MS = 15 * 60 * 1000;

/** Failed sign-ins for one account from one address. */
export const signInLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) =>
    `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.login ?? req.body?.email ?? "").trim().toLowerCase().slice(0, 120)}`,
  message: { error: "Too many attempts. Try again in 15 minutes." },
});

/** Everything that creates accounts or guesses credentials, per address. */
export const credentialLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in 15 minutes." },
});
