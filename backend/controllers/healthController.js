import { getAppliedMigrations } from "../db/migrate.js";

export function createHealthController(db) {
  return {
    liveness(_req, res) {
      res.status(200).json({
        status: "ok",
        service: "toolnest-backend",
        timestamp: new Date().toISOString(),
      });
    },

    async readiness(_req, res) {
      try {
        const probe = await db.prepare("SELECT 1 AS ok").get();
        const migrations = await getAppliedMigrations(db);
        if (!probe || probe.ok !== 1 || migrations.length === 0) {
          return res.status(503).json({
            status: "not_ready",
            database: "unmigrated",
          });
        }
        return res.status(200).json({
          status: "ready",
          database: "connected",
          migrationsCount: migrations.length,
          timestamp: new Date().toISOString(),
        });
      } catch {
        return res.status(503).json({
          status: "not_ready",
          database: "error",
        });
      }
    },
  };
}
