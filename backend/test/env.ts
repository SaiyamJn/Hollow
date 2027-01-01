// Imported first: modules read these when they load.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.JWT_SECRET ??= "test-secret-test-secret-test-secret";
process.env.ADMIN_EMAIL = "admin@example.com";
process.env.ADMIN_PASSWORD = "admin-password-1";
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "hollow-test-"));
