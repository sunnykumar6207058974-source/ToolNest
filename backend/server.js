import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { openDatabase } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";

export function startServer(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = openDatabase(config.databasePath);
  const applied = runMigrations(db);

  if (applied.length > 0) {
    console.log(`Applied migrations: ${applied.join(", ")}`);
  }

  const app = createApp({ db, config });
  const server = http.createServer(app);

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down ToolNest backend...`);

    const forceTimer = setTimeout(() => {
      try {
        db.close();
      } catch {
        // Ignore DB close error on forced exit
      }
      process.exit(1);
    }, 10_000);
    forceTimer.unref?.();

    server.close(() => {
      try {
        db.close();
      } catch {
        // Ignore already-closed DB
      }
      clearTimeout(forceTimer);
      console.log("ToolNest backend closed cleanly.");
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  server.listen(config.port, config.host, () => {
    console.log(
      `ToolNest backend listening on http://${config.host}:${config.port} (${config.nodeEnv})`
    );
  });

  return { server, db, config, app };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startServer();
}
