import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";

export function createPresetRoutes(controller) {
  const router = Router();
  router.use(requireAuth);
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.get("/:id", controller.getOne);
  router.patch("/:id", controller.update);
  router.put("/:id", controller.update);
  router.post("/:id/use", controller.markUsed);
  router.delete("/:id", controller.remove);
  return router;
}
