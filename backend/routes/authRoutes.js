import { Router } from "express";

import { requireAuth } from "../middleware/auth.js";

export function createAuthRoutes(controller, authLimiter, links) {
  const router = Router();
  router.get("/csrf", controller.getCsrf);
  router.get("/me", controller.me);
  router.post("/register", authLimiter, controller.register);
  router.post("/login", authLimiter, controller.login);
  router.post("/forgot-password", authLimiter, links.forgot);
  router.post("/reset-password", authLimiter, links.reset);
  router.post("/verify-email", requireAuth, authLimiter, links.verify);
  router.post("/resend-verification", requireAuth, authLimiter, links.resend);
  router.post("/logout", controller.logout);
  return router;
}
