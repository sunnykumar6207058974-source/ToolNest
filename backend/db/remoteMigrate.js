import { pathToFileURL } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { MIGRATIONS_DIR } from "./migrate.js";
import { remoteClient } from "./remote.js";

export async function migrateRemote(client) {
  await client.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const files = readdirSync(MIGRATIONS_DIR).filter(file => file.endsWith(".sql")).sort();
  const applied = [];
  for (const file of files) {
    const tx = await client.transaction("write");
    try {
      const exists = await tx.execute({ sql: "SELECT 1 FROM schema_migrations WHERE version=?", args: [file] });
      if (!exists.rows.length) {
        await tx.executeMultiple(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
        await tx.execute({ sql: "INSERT INTO schema_migrations VALUES (?,?)", args: [file, new Date().toISOString()] });
        applied.push(file);
      }
      await tx.commit();
    } finally {
      tx.close();
    }
  }
  return applied;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const client = remoteClient();
  try {
    console.log("Applied migrations", await migrateRemote(client));
  } finally {
    client.close();
  }
}
