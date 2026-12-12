import crypto from "node:crypto";
import { ensureCsrfCookie, getCsrfCookieOptions } from "../middleware/csrf.js";
import {
  clearSessionCookie,
  getSessionCookieOptions,
} from "../middleware/auth.js";
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  issueCsrfToken,
  verifyPassword,
} from "../utils/crypto.js";
import {
  HttpError,
  validateLoginInput,
  validateRegisterInput,
} from "../utils/validation.js";

// Precomputed valid bcrypt hash used to normalize timing when email is absent
const DUMMY_PASSWORD_HASH =
  "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

function formatPublicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: Boolean(row.verified),
    planTier: row.plan_tier,
    createdAt: row.created_at,
  };
}

export function createAuthController(db, config, { proAvailable = false, links } = {}) {
  const findUserByEmailStmt = db.prepare(`
    SELECT id, name, email, password_hash, plan_tier, created_at,
      EXISTS(SELECT 1 FROM verified_emails v WHERE v.user_id=users.id AND v.email=users.email) AS verified
    FROM users
    WHERE email = ?
    LIMIT 1
  `);

  const insertUserStmt = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, plan_tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'free', ?, ?)
  `);

  const insertSessionStmt = db.prepare(`
    INSERT INTO sessions (
      id, user_id, token_hash, user_agent, ip_address,
      expires_at, revoked_at, created_at, last_seen_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
  `);

  const revokeSessionByIdStmt = db.prepare(`
    UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL
  `);

  const revokeSessionByTokenHashStmt = db.prepare(`
    UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL
  `);

  async function issueSessionForUser(req, res, user) {
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + config.sessionTtlDays * 24 * 60 * 60 * 1000;
    const expiresIso = new Date(expiresAtMs).toISOString();
    const sessionId = crypto.randomUUID();

    const userAgent =
      typeof req.get("user-agent") === "string"
        ? req.get("user-agent").slice(0, 255)
        : null;
    const ipAddress = typeof req.ip === "string" ? req.ip.slice(0, 64) : null;

    await insertSessionStmt.run(
      sessionId,
      user.id,
      tokenHash,
      userAgent,
      ipAddress,
      expiresIso,
      nowIso,
      nowIso
    );

    res.cookie(
      SESSION_COOKIE_NAME,
      rawToken,
      getSessionCookieOptions(config, expiresAtMs)
    );

    // Rotate CSRF token on session establishment
    const rotatedCsrf = issueCsrfToken(config.csrfSecret);
    res.cookie(CSRF_COOKIE_NAME, rotatedCsrf, getCsrfCookieOptions(config));

    return { csrfToken: rotatedCsrf };
  }

  return {
    getCsrf(req, res) {
      const csrfToken = ensureCsrfCookie(req, res, config);
      res.status(200).json({ csrfToken });
    },

    me(req, res) {
      const csrfToken = ensureCsrfCookie(req, res, config);
      res.status(200).json({
        authenticated: Boolean(req.user),
        user: req.user,
        entitlements: {
          planTier: req.user?.planTier ?? "free",
          proAvailable: Boolean(proAvailable),
        },
        csrfToken,
      });
    },

    async register(req, res) {
      const { name, email, password } = validateRegisterInput(req.body);
      const existing = await findUserByEmailStmt.get(email);
      if (existing) {
        throw new HttpError(
          409,
          "EMAIL_IN_USE",
          "An account with this email already exists."
        );
      }

      const passwordHash = await hashPassword(password, config.bcryptRounds);
      const nowIso = new Date().toISOString();
      const userId = crypto.randomUUID();

      await insertUserStmt.run(userId, name, email, passwordHash, nowIso, nowIso);

      const user = {
        id: userId,
        name,
        email,
        emailVerified: false,
        planTier: "free",
        createdAt: nowIso,
      };

      const { csrfToken } = await issueSessionForUser(req, res, user);

      links.onSignup(user);
      res.status(201).json({
        user,
        csrfToken,
      });
    },

    async login(req, res) {
      const { email, password } = validateLoginInput(req.body);
      const userRow = await findUserByEmailStmt.get(email);

      const passwordMatches = await verifyPassword(
        password,
        userRow ? userRow.password_hash : DUMMY_PASSWORD_HASH
      );

      if (!userRow || !passwordMatches) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password."
        );
      }

      if (req.session?.id) {
        await revokeSessionByIdStmt.run(new Date().toISOString(), req.session.id);
      }

      const user = formatPublicUser(userRow);
      const { csrfToken } = await issueSessionForUser(req, res, user);

      res.status(200).json({
        user,
        csrfToken,
      });
    },

    async logout(req, res) {
      const nowIso = new Date().toISOString();
      if (req.session?.id) {
        await revokeSessionByIdStmt.run(nowIso, req.session.id);
      } else {
        const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
        if (rawToken && typeof rawToken === "string") {
          await revokeSessionByTokenHashStmt.run(nowIso, hashSessionToken(rawToken));
        }
      }

      clearSessionCookie(res, config);
      const rotatedCsrf = issueCsrfToken(config.csrfSecret);
      res.cookie(CSRF_COOKIE_NAME, rotatedCsrf, getCsrfCookieOptions(config));

      res.status(200).json({ ok: true, csrfToken: rotatedCsrf });
    },
  };
}
