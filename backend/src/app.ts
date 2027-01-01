import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";
import { APP_NAME, APP_SERVICE, APP_VERSION } from "./lib/appInfo";
import { decodePasswords, errorHandler, securityHeaders } from "./lib/http";
import { prisma } from "./lib/prisma";
import { requireAuth } from "./middleware/auth";
import adminRoutes from "./routes/admin";
import authRoutes, { registrationOpen } from "./routes/auth";
import exportRoutes from "./routes/export";
import notebookRoutes from "./routes/notebooks";
import pageRoutes from "./routes/pages";
import quickNoteRoutes from "./routes/quicknotes";
import searchRoutes from "./routes/search";
import sectionRoutes from "./routes/sections";
import taskRoutes from "./routes/tasks";
import uploadRoutes from "./routes/uploads";
import { registerCollab } from "./sockets/collab";

// A page full of drawings is a few MB. Nginx caps the whole request at 20 MB.
const MAX_BODY = "15mb";

export function createServer() {
  const origins = process.env.CORS_ORIGIN?.split(",").map((s) => s.trim()).filter(Boolean);
  const allowed = origins?.length ? origins : undefined;

  const app = express();
  app.disable("x-powered-by");
  // Nginx, and a tunnel in front of it, reach us over private addresses. Trusting
  // only those makes req.ip the real visitor without believing forged headers.
  app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);
  app.use(cors({ origin: allowed ?? true }));
  app.use(securityHeaders);

  app.get("/health", async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      ok: true,
      name: APP_NAME,
      version: APP_VERSION,
      service: APP_SERVICE,
      registration: registrationOpen(),
      time: new Date().toISOString(),
    });
  });

  app.use(express.json({ limit: MAX_BODY }));
  app.use("/auth", authRoutes);
  app.use("/admin", adminRoutes);
  app.use(uploadRoutes);

  app.use(requireAuth);
  app.use(decodePasswords);
  app.use("/notebooks", notebookRoutes);
  app.use("/pages", pageRoutes);
  app.use("/quick-notes", quickNoteRoutes);
  app.use("/tasks", taskRoutes);
  app.use(sectionRoutes);
  app.use(searchRoutes);
  app.use(exportRoutes);
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: allowed ?? "*" }, maxHttpBufferSize: 16e6 });
  registerCollab(io);
  return { server, io };
}
