import { Router } from "express";

export function createAuthRoutes(controller, authLimiter) {
  const router = Router();
  router.get("/csrf", controller.getCsrf);
  router.get("/me", controller.me);
  router.post("/register", authLimiter, controller.register);
  router.post("/login", authLimiter, controller.login);
  router.post("/logout", controller.logout);
  return router;
}
