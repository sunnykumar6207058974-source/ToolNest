import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { openDatabase } from "../db/connection.js";
import { runMigrations } from "../db/migrate.js";
import { privateFiles } from "../routes/privateFiles.js";
import { fileLimit, fileType } from "../routes/privateBlobs.js";

async function setup(t) {
  const db = openDatabase(":memory:");
  runMigrations(db);
  db.exec(`
    INSERT INTO users VALUES ('a','A','a@example.test','hash','free','a','a');
    INSERT INTO users VALUES ('b','B','b@example.test','hash','free','a','a');
    INSERT INTO private_files VALUES ('old','a','old.jpg',X'FFD8FF00');
  `);
  const objects = new Map();
  const store = {
    async grant({ id }) { return { pathname: "files/" + id, token: "stub" }; },
    async verify(file) {
      const object = objects.get(file.id);
      assert.ok(object && object.length === file.size && fileType(object) === file.mime);
    },
    async read(id) { return new Blob([objects.get(id)]).stream(); },
    async remove(id) { objects.delete(id); },
  };
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    if (req.headers.user) req.user = { id: req.headers.user };
    next();
  }, privateFiles(db, store));
  app.use((err, _req, res, _next) => res.sendStatus(err.status || 500));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); db.close(); });
  await once(server, "listening");
  const call = (user, path, method = "GET", body) => fetch("http://127.0.0.1:" + server.address().port + path, {
    method, headers: { user, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return { db, call, objects };
}

test("100 MiB limit, outstanding reservations and expiry are enforced per owner", async t => {
  const { call, db } = await setup(t);
  const start = (size, owner = "a") => call("a", "/uploads", "POST", { owner, name: "file.pdf", size });
  assert.equal(fileLimit, 104857600);
  assert.equal((await start(fileLimit + 1)).status, 413);
  assert.equal((await start(fileLimit, "b")).status, 403);
  for (let i = 0; i < 10; i++) assert.equal((await start(fileLimit)).status, 201);
  assert.equal((await start(fileLimit)).status, 413);
  const { id } = db.prepare("SELECT id FROM private_uploads LIMIT 1").get();
  db.prepare("UPDATE private_uploads SET expires_at=1 WHERE id=?").run(id);
  assert.equal((await call("a", "/uploads/" + id + "/complete", "POST")).status, 404);
  assert.equal((await start(fileLimit)).status, 201);
  assert.equal((await (await call("a", "/")).json()).files.length, 1);
});

test("private uploads stay owner-only, stream unchanged and coexist with original files", async t => {
  const { call, objects } = await setup(t);
  const bytes = Buffer.from("89504e470d0a1a0a12345678", "hex");
  const { id } = await (await call("a", "/uploads", "POST", { name: "pic.png", owner: "a", size: bytes.length })).json();
  const finish = user => call(user, "/uploads/" + id + "/complete", "POST");
  objects.set(id, bytes);
  assert.equal((await call("a", "/" + id)).status, 404);
  assert.equal((await finish("b")).status, 404);
  assert.equal((await finish("a")).status, 201);
  assert.equal((await finish("a")).status, 200);
  assert.deepEqual((await (await call("a", "/")).json()).files, [
    { id, name: "pic.png", size: bytes.length }, { id: "old", name: "old.jpg", size: 4 },
  ]);
  assert.deepEqual((await (await call("b", "/")).json()).files, []);
  assert.equal((await call("", "/" + id)).status, 401);
  assert.equal((await call("b", "/" + id)).status, 404);
  await call("b", "/" + id, "DELETE");
  assert.equal(objects.size, 1);
  const preview = await call("a", "/" + id + "?preview=1");
  assert.match(preview.headers.get("content-type"), /image\/png/);
  assert.match(preview.headers.get("cache-control"), /no-store/);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), bytes);
  assert.deepEqual(Buffer.from(await (await call("a", "/" + id)).arrayBuffer()), bytes);
  assert.equal((await call("a", "/" + id, "DELETE")).status, 200);
  assert.equal(objects.size, 0);
  assert.equal((await call("a", "/" + id)).status, 404);
  assert.equal(Buffer.from(await (await call("a", "/old")).arrayBuffer()).toString("hex"), "ffd8ff00");
});
