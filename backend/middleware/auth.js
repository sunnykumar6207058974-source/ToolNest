import {
  SESSION_COOKIE_NAME,
  hashSessionToken,
} from "../utils/crypto.js";

export function getSessionCookieOptions(config, expiresAtMs) {
  return {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    path: "/",
    expires: new Date(expiresAtMs),
  };
}

export function clearSessionCookie(res, config) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    path: "/",
  });
}

export function createAttachSessionMiddleware(db, config) {
  const findSessionStmt = db.prepare(`
    SELECT
      s.id AS session_id,
      s.expires_at AS expires_at,
      s.revoked_at AS revoked_at,
      u.id AS user_id,
      u.name AS user_name,
      u.email AS user_email,
      u.plan_tier AS plan_tier,
      u.created_at AS user_created_at,
      EXISTS(SELECT 1 FROM verified_emails v WHERE v.user_id=u.id AND v.email=u.email) AS verified
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
    LIMIT 1
  `);

  const touchSessionStmt = db.prepare(`
    UPDATE sessions SET last_seen_at = ? WHERE id = ?
  `);

  return async function attachSession(req, res, next) {
    req.user = null;
    req.session = null;

    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== "string") {
      return next();
    }

    const tokenHash = hashSessionToken(rawToken);
    const row = await findSessionStmt.get(tokenHash);
    if (!row) {
      clearSessionCookie(res, config);
      return next();
    }

    const nowIso = new Date().toISOString();
    if (row.revoked_at || row.expires_at <= nowIso) {
      clearSessionCookie(res, config);
      return next();
    }

    await touchSessionStmt.run(nowIso, row.session_id);

    req.user = {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email,
      emailVerified: Boolean(row.verified),
      planTier: row.plan_tier,
      createdAt: row.user_created_at,
    };
    req.session = {
      id: row.session_id,
      expiresAt: row.expires_at,
    };

    return next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: {
        code: "UNAUTHENTICATED",
        message: "Sign in to access saved presets and workspace history.",
      },
    });
  }
  return next();
}
