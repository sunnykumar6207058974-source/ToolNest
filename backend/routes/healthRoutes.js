import { Router } from "express";

export function createHealthRoutes(controller) {
  const router = Router();
  router.get("/health", controller.liveness);
  router.get("/ready", controller.readiness);
  return router;
}
