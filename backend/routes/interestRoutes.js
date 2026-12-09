import { Router } from "express";
import rateLimit from "express-rate-limit";

export function createInterestRoutes(controller) {
  const router = Router();
  const interestLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Too many submissions. Please try again in an hour.",
      },
    },
  });

  router.post("/", interestLimiter, controller);
  return router;
}
