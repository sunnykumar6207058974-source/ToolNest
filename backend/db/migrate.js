import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../config/env.js";
import { openDatabase } from "./connection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.join(__dirname, "migrations");

export function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  const getApplied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ? LIMIT 1"
  );
  const recordApplied = db.prepare(
    "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)"
  );

  const newlyApplied = [];

  for (const file of files) {
    if (getApplied.get(file)) {
      continue;
    }

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    db.exec("BEGIN IMMEDIATE;");
    try {
      db.exec(sql);
      recordApplied.run(file, new Date().toISOString());
      db.exec("COMMIT;");
      newlyApplied.push(file);
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }

  return newlyApplied;
}

export function getAppliedMigrations(db) {
  try {
    return db
      .prepare("SELECT version, applied_at FROM schema_migrations ORDER BY version ASC")
      .all();
  } catch {
    return [];
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const config = loadConfig();
  const db = openDatabase(config.databasePath);
  try {
    const applied = runMigrations(db);
    if (applied.length === 0) {
      console.log(`Database up to date (${config.databasePath}).`);
    } else {
      console.log(`Applied migrations (${config.databasePath}): ${applied.join(", ")}`);
    }
  } finally {
    db.close();
  }
}
