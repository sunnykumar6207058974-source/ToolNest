import { installMockRazorpay } from "./mock-razorpay.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "../../backend");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "toolnest-e2e-db-"));
const dbPath = path.join(tmpDir, "e2e.sqlite");

const { startServer } = await import(
  path.join(backendRoot, "server.js")
);

installMockRazorpay();
delete process.env.PUBLIC_APP_URL;
delete process.env.RESEND_API_KEY;
delete process.env.TEST_EMAIL_RECIPIENT;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.INVITE_FROM_EMAIL;
const instance = startServer({
  NODE_ENV: "test",
  HOST: "127.0.0.1",
  PORT: process.env.E2E_BACKEND_PORT || "4105",
  DATABASE_PATH: dbPath,
  SESSION_SECRET: "e2e-session-secret-0123456789abcdef",
  CSRF_SECRET: "e2e-csrf-secret-0123456789abcdef01",
  CORS_ORIGIN: "http://127.0.0.1:3105,http://localhost:3105",
  COOKIE_SECURE: "false",
  COOKIE_SAME_SITE: "lax",
  TRUST_PROXY: "1",
  BCRYPT_ROUNDS: "4",
  AUTH_RATE_LIMIT_MAX: "500",
  API_RATE_LIMIT_MAX: "2000",
});

function cleanupTmpDb() {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on exit
  }
}

process.on("exit", cleanupTmpDb);
process.on("SIGINT", () => {
  cleanupTmpDb();
  instance.server.close(() => process.exit(0));
});
process.on("SIGTERM", () => {
  cleanupTmpDb();
  instance.server.close(() => process.exit(0));
});
