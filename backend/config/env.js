import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, "..");

function loadEnvFileIfPresent() {
  const candidates = [
    path.join(BACKEND_ROOT, ".env"),
    path.resolve(BACKEND_ROOT, "..", ".env"),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(filePath);
      } catch {
        // Ignore malformed optional .env and validate explicit env vars below
      }
    }
  }
}

loadEnvFileIfPresent();

const devFallbackSessionSecret = crypto.randomBytes(32).toString("hex");
const devFallbackCsrfSecret = crypto.randomBytes(32).toString("hex");

function parseOriginList(raw) {
  const base = raw
    ? raw
        .split(",")
        .map((item) => {
          const trimmed = item.trim().replace(/\/+$/, "");
          if (!trimmed) return "";
          try {
            return new URL(trimmed).origin;
          } catch {
            return trimmed;
          }
        })
        .filter(Boolean)
    : ["http://localhost:3000", "http://127.0.0.1:3000"];
  return Array.from(new Set(base));
}

function parseTrustProxy(raw) {
  if (raw === "false" || raw === "0") {
    return false;
  }
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 1;
}

function parsePositiveInt(raw, fallback) {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const nodeEnv = env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";

  const sessionSecret = env.SESSION_SECRET || (isProduction ? "" : devFallbackSessionSecret);
  const csrfSecret = env.CSRF_SECRET || (isProduction ? "" : devFallbackCsrfSecret);

  if (isProduction) {
    if (sessionSecret.length < 32) {
      throw new Error(
        "Production startup aborted: SESSION_SECRET must be set and at least 32 characters long."
      );
    }
    if (csrfSecret.length < 32) {
      throw new Error(
        "Production startup aborted: CSRF_SECRET must be set and at least 32 characters long."
      );
    }
  }

  const rawSameSite = (env.COOKIE_SAME_SITE || "lax").toLowerCase();
  const cookieSameSite = ["lax", "strict", "none"].includes(rawSameSite)
    ? rawSameSite
    : "lax";

  const rawCookieSecure = (env.COOKIE_SECURE || (isProduction ? "true" : "false")).toLowerCase();
  const cookieSecure = rawCookieSecure === "true";

  const dbPathRaw = env.DATABASE_PATH || "./data/toolnest.db";
  const databasePath =
    dbPathRaw === ":memory:"
      ? ":memory:"
      : path.isAbsolute(dbPathRaw)
        ? dbPathRaw
        : path.resolve(BACKEND_ROOT, dbPathRaw);

  return {
    nodeEnv,
    isProduction,
    port: parsePositiveInt(env.PORT, 4000),
    host: env.HOST || "0.0.0.0",
    databasePath,
    sessionSecret,
    csrfSecret,
    allowedOrigins: parseOriginList(env.CORS_ORIGIN),
    cookieSecure,
    cookieSameSite,
    sessionTtlDays: parsePositiveInt(env.SESSION_TTL_DAYS, 14),
    bcryptRounds: parsePositiveInt(env.BCRYPT_ROUNDS, isProduction ? 12 : 10),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    authRateLimitMax: parsePositiveInt(env.AUTH_RATE_LIMIT_MAX, 20),
    authRateLimitWindowMs: parsePositiveInt(env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    apiRateLimitMax: parsePositiveInt(env.API_RATE_LIMIT_MAX, 300),
  };
}
