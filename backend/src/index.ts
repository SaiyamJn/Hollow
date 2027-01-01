import "dotenv/config";
import { createServer } from "./app";
import { assertSecretsConfigured } from "./lib/encryption";
import { prisma } from "./lib/prisma";
import { purgeExpired } from "./lib/trash";
import { flushDocs } from "./sockets/collab";

const PURGE_EVERY_MS = 60 * 60 * 1000;

assertSecretsConfigured();
const { server, io } = createServer();

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`API listening on port ${PORT}`);
  const purge = () => purgeExpired().catch((err) => console.error("Recycle bin purge failed:", err));
  void purge();
  setInterval(purge, PURGE_EVERY_MS);
});

process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));

// Docker sends SIGTERM and waits 10 s: enough to store every open document.
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    void io.close(); // not awaited: idle keep-alive connections would hold it open
    await flushDocs();
    await prisma.$disconnect();
    process.exit(0);
  });
}
