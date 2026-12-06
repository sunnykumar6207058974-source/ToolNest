import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";

export function createHistoryRoutes(controller) {
  const router = Router();
  router.use(requireAuth);
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.delete("/", controller.clearAll);
  router.delete("/:id", controller.remove);
  return router;
}
