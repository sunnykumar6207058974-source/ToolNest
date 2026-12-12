import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { writeTransaction } from "../db/remote.js";
import { HttpError } from "../utils/validation.js";
import { fileLimit, fileType, privateBlobs } from "./privateBlobs.js";

const media = new Map([
  ["pdf", "application/pdf"], ["png", "image/png"], ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"], ["webp", "image/webp"], ["zip", "application/zip"],
]);

function validName(name) {
  return typeof name === "string" && name.trim() && name.length <= 512 && !/[\r\n/\\]/.test(name);
}

// A single conditional insert counts pending reservations as well as saved files.
// This prevents simultaneous tabs from both spending the same remaining space.
const enoughSpace = `
  (SELECT COALESCE(SUM(length(content)), 0) FROM private_files WHERE owner=?) +
  (SELECT COALESCE(SUM(size), 0) FROM private_uploads WHERE owner=? AND
    (expires_at IS NULL OR expires_at > ?)) + ? <= 1073741824`;

function checkSpace(result) {
  if (!result.changes) throw new HttpError(413, "STORAGE_FULL",
    "Private storage is full. Delete older files from your dashboard.");
}

export function privateFiles(db, store = process.env.BLOB_READ_WRITE_TOKEN ? privateBlobs : null) {
  const router = express.Router();
  router.use(requireAuth);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  router.get("/", async (req, res) => {
    const files = await db.prepare(`SELECT f.id, f.name, COALESCE(u.size, length(f.content)) AS size
      FROM private_files f LEFT JOIN private_uploads u ON u.id=f.id AND u.owner=f.owner
      WHERE f.owner=? ORDER BY f.rowid DESC`).all(req.user.id);
    res.json({ files });
  });

  // Legacy downloads and small results still work, including local SQLite development.
  router.post("/", express.raw({ type: "application/octet-stream", limit: fileLimit }), async (req, res) => {
    const { name, owner } = req.query;
    if (owner !== req.user.id) return res.sendStatus(403);
    if (!validName(name) || !Buffer.isBuffer(req.body) || !req.body.length) return res.sendStatus(400);
    const id = randomUUID();
    checkSpace(await db.prepare(`INSERT INTO private_files(id,owner,name,content)
      SELECT ?,?,?,? WHERE ${enoughSpace}`).run(
      id, owner, name, req.body, owner, owner, Date.now(), req.body.length));
    res.status(201).json({ id });
  });

  router.post("/uploads", async (req, res) => {
    const { owner, name, size } = req.body ?? {};
    if (owner !== req.user.id) return res.sendStatus(403);
    if (!validName(name) || !Number.isSafeInteger(size) || size < 1) return res.sendStatus(400);
    if (size > fileLimit) throw new HttpError(413, "FILE_TOO_LARGE", "Choose a file up to 100 MB.");
    const mime = media.get(name.split(".").pop().toLowerCase());
    if (!mime) return res.sendStatus(415);
    if (!store) {
      if (!db.client) return res.json({ local: true });
      throw new HttpError(503, "STORAGE_OFFLINE", "Private cloud storage is unavailable.");
    }
    const id = randomUUID();
    const now = Date.now();
    const expires = now + 60 * 60 * 1000;
    const grant = await store.grant({ id, size, mime, expires_at: expires });
    await db.prepare("DELETE FROM private_uploads WHERE expires_at <= ?").run(now);
    checkSpace(await db.prepare(`INSERT INTO private_uploads(id,owner,name,size,mime,expires_at)
      SELECT ?,?,?,?,?,? WHERE ${enoughSpace}`).run(
      id, owner, name, size, mime, expires, owner, owner, now, size));
    res.status(201).json({ id, mime, ...grant });
  });

  router.post("/uploads/:id/complete", async (req, res) => {
    const { id } = req.params;
    const owner = req.user.id;
    const file = await db.prepare("SELECT * FROM private_uploads WHERE id=? AND owner=?").get(id, owner);
    if (!file || (file.expires_at && file.expires_at <= Date.now())) return res.sendStatus(404);
    if (file.expires_at === null) return res.json({ id });
    if (!store) return res.sendStatus(503);
    await store.verify(file);
    await writeTransaction(db, async tx => {
      const result = await tx.prepare(`UPDATE private_uploads SET expires_at=NULL
        WHERE id=? AND owner=? AND expires_at > ?`).run(id, owner, Date.now());
      if (result.changes) {
        await tx.prepare("INSERT INTO private_files(id,owner,name,content) VALUES (?,?,?,X'')")
          .run(id, owner, file.name);
      } else if (!await tx.prepare("SELECT id FROM private_files WHERE owner=? AND id=?").get(owner, id)) {
        throw new HttpError(409, "UPLOAD_EXPIRED", "Please retry the upload.");
      }
    });
    res.status(201).json({ id });
  });

  router.get("/:id", async (req, res) => {
    const file = await db.prepare(`SELECT f.id,f.content,u.mime FROM private_files f
      LEFT JOIN private_uploads u ON u.id=f.id AND u.owner=f.owner
      WHERE f.id=? AND f.owner=?`).get(req.params.id, req.user.id);
    if (!file) return res.sendStatus(404);
    const bytes = file.mime ? null : Buffer.from(file.content);
    const type = file.mime ?? fileType(bytes);
    if (req.query.preview === "1") {
      if (!type?.startsWith("image/")) return res.sendStatus(415);
      res.type(type);
    } else res.type("application/octet-stream");
    if (!file.mime) return res.send(bytes);
    if (!store) return res.sendStatus(503);
    const stream = await store.read(file.id);
    if (!stream) return res.sendStatus(404);
    await pipeline(stream, res);
  });

  router.delete("/:id", async (req, res) => {
    const args = [req.params.id, req.user.id];
    const object = await db.prepare("SELECT id FROM private_uploads WHERE id=? AND owner=? AND expires_at IS NULL").get(...args);
    if (object) {
      if (!store) return res.sendStatus(503);
      await store.remove(object.id);
    }
    await writeTransaction(db, async tx => {
      await tx.prepare("DELETE FROM private_files WHERE id=? AND owner=?").run(...args);
      if (object) await tx.prepare("DELETE FROM private_uploads WHERE id=? AND owner=?").run(...args);
    });
    res.json({ ok: true });
  });
  return router;
}
