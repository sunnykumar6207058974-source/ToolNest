import crypto from "node:crypto";
import bcrypt from "bcryptjs";

export const SESSION_COOKIE_NAME = "toolnest_session";
export const CSRF_COOKIE_NAME = "toolnest_csrf";

export async function hashPassword(plainPassword, rounds = 10) {
  return bcrypt.hash(plainPassword, rounds);
}

export async function verifyPassword(plainPassword, passwordHash) {
  if (!plainPassword || !passwordHash) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function signNonce(secret, nonce) {
  return crypto.createHmac("sha256", secret).update(nonce).digest("base64url");
}

export function issueCsrfToken(secret) {
  const nonce = crypto.randomBytes(24).toString("base64url");
  const sig = signNonce(secret, nonce);
  return `${nonce}.${sig}`;
}

export function verifyCsrfToken(secret, cookieToken, headerToken) {
  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !cookieToken ||
    !headerToken
  ) {
    return false;
  }

  const cookieBuf = Buffer.from(cookieToken, "utf8");
  const headerBuf = Buffer.from(headerToken, "utf8");
  if (cookieBuf.length !== headerBuf.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(cookieBuf, headerBuf)) {
    return false;
  }

  const dotIdx = cookieToken.indexOf(".");
  if (dotIdx <= 0 || dotIdx === cookieToken.length - 1) {
    return false;
  }
  const nonce = cookieToken.slice(0, dotIdx);
  const providedSig = cookieToken.slice(dotIdx + 1);
  const expectedSig = signNonce(secret, nonce);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
