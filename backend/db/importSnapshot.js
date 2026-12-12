import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { remoteClient } from "./remote.js";

// Parent rows must be inserted before child rows. This list also prevents
// arbitrary table names in a snapshot from becoming executable SQL.
const originalTables = [
  "users", "sessions", "saved_presets", "workspace_history", "pro_interest",
  "pro_workspaces", "pro_members", "pro_assets", "pro_invites", "pro_billing",
  "pro_webhook_events", "pro_orders", "private_files",
];

function digest(rows, keys) {
  const hash = createHash("sha256");
  for (const row of rows) {
    hash.update(JSON.stringify(keys.map(key => {
      const v = row[key];
      return v instanceof ArrayBuffer || ArrayBuffer.isView(v)
        ? { blob: createHash("sha256").update(Buffer.from(v)).digest("hex") }
        : v;
    })));
  }
  return hash.digest("hex");
}

// Import only a consistent SQLite backup into a migrated
// database. Do not replay development browser sessions on a public host.
export async function importSnapshot(client, filename, { append = false } = {}) {
  if (!filename) throw new Error("Provide a SQLite backup path.");
  const source = new DatabaseSync(filename, { readOnly: true });
  try {
    if (source.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
        source.prepare("PRAGMA foreign_key_check").all().length) {
      throw new Error("Snapshot integrity checks failed.");
    }
    const names = source.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    const hasUploads = names.some(row => row.name === "private_uploads");
    const tables = hasUploads ? [...originalTables, "private_uploads"] : originalTables;
    const hasLinks = names.some(row => row.name === "account_links");
    if (hasLinks && !hasUploads) throw new Error("Unexpected snapshot schema.");
    if (hasLinks) tables.push("verified_emails", "account_links");
    const expected = [...tables, "schema_migrations"];
    if (names.length !== expected.length || names.some(row => !expected.includes(row.name))) {
      throw new Error("Unexpected snapshot schema.");
    }
    const versions = "SELECT version FROM schema_migrations ORDER BY version";
    const migrations = source.prepare(versions).all().map(row => row.version);
    const remote = (await client.execute(versions)).rows.map(row => row.version);
    // Older snapshots can omit only the known additive migrations.
    const compatible = remote.slice();
    if (!hasLinks && compatible.at(-1) === "007_account_links.sql") compatible.pop();
    if (!hasUploads && compatible.at(-1) === "006_private_uploads.sql") compatible.pop();
    if (JSON.stringify(migrations) !== JSON.stringify(compatible)) throw new Error("Migration mismatch.");

    const now = new Date().toISOString();
    const data = tables.map(table => {
      const keys = source.prepare("PRAGMA table_info(" + table + ")").all().map(col => col.name);
      if (keys.some(key => !/^[a-z_]+$/.test(key))) throw new Error("Unexpected column.");
      const select = "SELECT " + keys.join(",") + " FROM " + table + " ORDER BY rowid";
      // Do not reactivate recovery links from a backup.
      const rows = table === "account_links" ? [] : source.prepare(select).all();
      if (table === "sessions") for (const row of rows) row.revoked_at ??= now;
      const sql = "INSERT INTO " + table + "(" + keys.join(",") + ") VALUES (" + keys.map(() => "?").join(",") + ")";
      const writes = rows.map(row => ({ sql, args: keys.map(key => row[key] instanceof Uint8Array ? Buffer.from(row[key]) : row[key]) }));
      return { table, select, keys, writes, hash: digest(rows, keys) };
    });
    const tx = await client.transaction("write");
    try {
      // App tables use text IDs and ordinary rowids. With the writer lock,
      // new rows follow these high-water marks. Never update or replace an
      // existing record, even during an explicitly requested append.
      const maxima = await tx.batch(tables.map(table => "SELECT max(rowid) AS last FROM " + table));
      if (!append && maxima.some(result => result.rows[0].last !== null)) {
        throw new Error("Destination is not empty. Refusing to overwrite data.");
      }
      const writes = data.flatMap(item => item.writes);
      if (writes.length) await tx.batch(writes);
      const reads = data.map(({ select }, i) => ({
        sql: select.replace(" ORDER BY rowid", " WHERE rowid > ? ORDER BY rowid"),
        args: [maxima[i].rows[0].last ?? 0],
      }));
      const results = await tx.batch([...reads, "PRAGMA foreign_key_check"]);
      if (results.pop().rows.length) throw new Error("Destination foreign key check failed.");
      for (const [index, { table, keys, hash }] of data.entries()) {
        if (digest(results[index].rows, keys) !== hash) throw new Error("Data mismatch in " + table);
      }
      await tx.commit();
      return Object.fromEntries(data.map(item => [item.table, item.writes.length]));
    } catch (err) {
      if (!tx.closed) await tx.rollback();
      throw err;
    } finally {
      tx.close();
    }
  } finally {
    source.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const client = remoteClient();
  try {
    console.log("Verified records:", await importSnapshot(client, process.argv[2], { append: process.argv[3] === "--append" }));
  } finally {
    client.close();
  }
}
