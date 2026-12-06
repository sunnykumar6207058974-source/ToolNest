import rateLimit from "express-rate-limit";

export function createAuthRateLimiter(config) {
  return rateLimit({
    windowMs: config.authRateLimitWindowMs,
    max: config.authRateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message:
          "Too many authentication attempts. Please wait before trying again.",
      },
    },
  });
}

export function createApiRateLimiter(config) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.apiRateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests from this client. Please try again shortly.",
      },
    },
  });
}
