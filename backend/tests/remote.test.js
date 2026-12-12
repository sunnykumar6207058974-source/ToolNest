import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { openDatabase } from "../db/connection.js";
import { runMigrations } from "../db/migrate.js";
import { migrateRemote } from "../db/remoteMigrate.js";
import { remoteDatabase, writeTransaction } from "../db/remote.js";
import { importSnapshot } from "../db/importSnapshot.js";

test("libSQL preserves pass expiry and file bytes, refuses overwrites and rolls back failed writes", async t => {
  const root = mkdtempSync(join(tmpdir(), "toolnest-import-"));
  const source = join(root, "backup.sqlite");
  const dest = "file:" + join(root, "remote.sqlite");
  const local = openDatabase(source);
  const client = createClient({ url: dest });
  t.after(() => {
    client.close();
    rmSync(root, { recursive: true, force: true });
  });
  const versions = runMigrations(local);
  local.exec(`
    INSERT INTO users VALUES ('u','Owner','owner@example.test','hash','free','a','a');
    INSERT INTO sessions VALUES ('s','u','secret',NULL,NULL,'2099',NULL,'a','a');
    INSERT INTO pro_workspaces VALUES ('w','u','Test');
    INSERT INTO pro_members VALUES ('w','u','owner');
    INSERT INTO pro_billing VALUES ('w',NULL,'active',1900000000,0);
    INSERT INTO private_files VALUES ('f','u','scan.pdf',X'0025FF00');
  `);
  local.close();
  assert.deepEqual(await migrateRemote(client), versions);
  assert.deepEqual(await migrateRemote(client), []);
  await client.execute("INSERT INTO users VALUES ('qa','QA','qa@example.test','hash','free','before','before')");
  await assert.rejects(importSnapshot(client, source), /not empty/);
  assert.equal((await importSnapshot(client, source, { append: true })).users, 1);
  await assert.rejects(importSnapshot(client, source, { append: true }), /UNIQUE/);
  assert.equal((await client.execute("SELECT count(*) AS n FROM users")).rows[0].n, 2);
  assert.equal((await client.execute("SELECT created_at FROM users WHERE id='qa'")).rows[0].created_at, "before");
  await assert.rejects(importSnapshot(client, source), /not empty/);
  const db = remoteDatabase(client);
  assert.ok((await db.prepare("SELECT revoked_at FROM sessions").get()).revoked_at);
  assert.equal(Buffer.from((await db.prepare("SELECT content FROM private_files").get()).content).toString("hex"), "0025ff00");
  await assert.rejects(writeTransaction(db, async tx => {
    await tx.prepare("UPDATE pro_billing SET current_end=? WHERE workspace_id=?").run(0, "w");
    throw new Error("abort");
  }), /abort/);
  assert.equal((await db.prepare("SELECT * FROM pro_billing").get()).current_end, 1900000000);
  assert.deepEqual((await db.prepare("SELECT role FROM pro_members").all()).map(x => x.role), ["owner"]);
  const result = await writeTransaction(db, tx => tx.prepare("INSERT INTO pro_webhook_events VALUES (?,?)").run("evt", "now"));
  assert.equal(result.changes, 1);
});
