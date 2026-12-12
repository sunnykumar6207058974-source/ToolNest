import { randomUUID } from "node:crypto";
import express from "express";
import { requireAuth } from "../middleware/auth.js";

export function privateFiles(db) {
  const router = express.Router();
  router.use(requireAuth);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/", async (req, res) => {
    const files = await db.prepare("SELECT id,name FROM private_files WHERE owner=? ORDER BY rowid DESC").all(req.user.id);
    res.json({ files });
  });
  router.post("/", express.raw({ type: "application/octet-stream", limit: "100mb" }), async (req, res) => {
    const { name, owner } = req.query;
    if (owner !== req.user.id) return res.sendStatus(403);
    if (typeof name !== "string" || !name.trim() || name.length > 512 || !Buffer.isBuffer(req.body) || !req.body.length) return res.sendStatus(400);
    const used = await db.prepare("SELECT COALESCE(SUM(length(content)),0) AS bytes FROM private_files WHERE owner=?").get(owner);
    if (used.bytes + req.body.length > 1024 ** 3) return res.status(413).json({error:{message:"Private storage is full. Delete older files from your dashboard."}});
    const id = randomUUID();
    await db.prepare("INSERT INTO private_files(id,owner,name,content) VALUES (?,?,?,?)").run(id, owner, name, req.body);
    res.status(201).json({ id });
  });
  router.get("/:id", async (req, res) => {
    const file = await db.prepare("SELECT content FROM private_files WHERE id=? AND owner=?").get(req.params.id, req.user.id);
    if (!file) return res.sendStatus(404);
    const bytes = Buffer.from(file.content);
    if (req.query.preview === "1") {
      const type = bytes.subarray(0,8).toString("hex") === "89504e470d0a1a0a" ? "image/png"
        : bytes.subarray(0,3).toString("hex") === "ffd8ff" ? "image/jpeg"
        : bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP" ? "image/webp" : "";
      if (!type) return res.sendStatus(415);
      return res.type(type).send(bytes);
    }
    res.type("application/octet-stream").send(bytes);
  });
  router.delete("/:id", async (req, res) => {
    await db.prepare("DELETE FROM private_files WHERE id=? AND owner=?").run(req.params.id, req.user.id);
    res.json({ok:true});
  });
  return router;
}
