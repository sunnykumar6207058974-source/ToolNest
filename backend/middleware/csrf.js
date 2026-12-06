import {
  CSRF_COOKIE_NAME,
  issueCsrfToken,
  verifyCsrfToken,
} from "../utils/crypto.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function getCsrfCookieOptions(config) {
  return {
    httpOnly: false,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    path: "/",
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  };
}

export function ensureCsrfCookie(req, res, config) {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  if (
    typeof existing === "string" &&
    verifyCsrfToken(config.csrfSecret, existing, existing)
  ) {
    return existing;
  }

  const fresh = issueCsrfToken(config.csrfSecret);
  res.cookie(CSRF_COOKIE_NAME, fresh, getCsrfCookieOptions(config));
  return fresh;
}

export function createCsrfMiddleware(config) {
  const allowedOriginSet = new Set(config.allowedOrigins);

  return function csrfMiddleware(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const origin = req.get("origin");
    if (origin && !allowedOriginSet.has(origin)) {
      return res.status(403).json({
        error: {
          code: "ORIGIN_FORBIDDEN",
          message: "Cross-origin state-changing request rejected.",
        },
      });
    }

    if (!origin) {
      const referer = req.get("referer");
      if (referer) {
        try {
          const refOrigin = new URL(referer).origin;
          if (!allowedOriginSet.has(refOrigin)) {
            return res.status(403).json({
              error: {
                code: "ORIGIN_FORBIDDEN",
                message: "Cross-origin referer rejected.",
              },
            });
          }
        } catch {
          return res.status(403).json({
            error: {
              code: "ORIGIN_FORBIDDEN",
              message: "Invalid referer header.",
            },
          });
        }
      }
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.get("x-csrf-token");

    if (!verifyCsrfToken(config.csrfSecret, cookieToken, headerToken)) {
      return res.status(403).json({
        error: {
          code: "CSRF_INVALID",
          message: "Invalid or missing CSRF token.",
        },
      });
    }

    return next();
  };
}
