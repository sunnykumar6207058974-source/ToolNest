import crypto from "node:crypto";
import {
  ALLOWED_PRESET_TOOLS,
  HttpError,
  validateCreatePresetInput,
  validateUpdatePresetInput,
} from "../utils/validation.js";

function serializePreset(row) {
  return {
    id: row.id,
    toolId: row.tool_id,
    name: row.name,
    schemaVersion: row.schema_version,
    settings: JSON.parse(row.settings_json),
    lastUsedAt: row.last_used_at,
    useCount: row.use_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createPresetsController(db) {
  const selectAllByUserStmt = db.prepare(`
    SELECT id, user_id, tool_id, name, schema_version, settings_json,
           last_used_at, use_count, created_at, updated_at
    FROM saved_presets
    WHERE user_id = ?
    ORDER BY updated_at DESC
    LIMIT ?
  `);

  const selectByUserAndToolStmt = db.prepare(`
    SELECT id, user_id, tool_id, name, schema_version, settings_json,
           last_used_at, use_count, created_at, updated_at
    FROM saved_presets
    WHERE user_id = ? AND tool_id = ?
    ORDER BY updated_at DESC
    LIMIT ?
  `);

  const selectRecentByUserStmt = db.prepare(`
    SELECT id, user_id, tool_id, name, schema_version, settings_json,
           last_used_at, use_count, created_at, updated_at
    FROM saved_presets
    WHERE user_id = ? AND last_used_at IS NOT NULL
    ORDER BY last_used_at DESC
    LIMIT ?
  `);

  const findByIdStmt = db.prepare(`
    SELECT id, user_id, tool_id, name, schema_version, settings_json,
           last_used_at, use_count, created_at, updated_at
    FROM saved_presets
    WHERE id = ?
    LIMIT 1
  `);

  const insertPresetStmt = db.prepare(`
    INSERT INTO saved_presets (
      id, user_id, tool_id, name, schema_version, settings_json,
      last_used_at, use_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)
  `);

  const updatePresetStmt = db.prepare(`
    UPDATE saved_presets
    SET name = ?, schema_version = ?, settings_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `);

  const markUsedStmt = db.prepare(`
    UPDATE saved_presets
    SET last_used_at = ?, use_count = use_count + 1
    WHERE id = ? AND user_id = ?
  `);

  const deletePresetStmt = db.prepare(`
    DELETE FROM saved_presets WHERE id = ? AND user_id = ?
  `);

  async function loadOwnedPreset(presetId, userId) {
    const row = await findByIdStmt.get(presetId);
    if (!row) {
      throw new HttpError(404, "PRESET_NOT_FOUND", "Saved preset not found.");
    }
    if (row.user_id !== userId) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "You do not have permission to access this preset."
      );
    }
    return row;
  }

  return {
    async list(req, res) {
      const toolId =
        typeof req.query.toolId === "string" ? req.query.toolId.trim() : "";
      const sort =
        typeof req.query.sort === "string" ? req.query.sort.trim() : "";
      const rawLimit = Number.parseInt(String(req.query.limit || "50"), 10);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(100, Math.max(1, rawLimit))
        : 50;

      if (toolId && !ALLOWED_PRESET_TOOLS.has(toolId)) {
        throw new HttpError(400, "VALIDATION_ERROR", "Invalid toolId filter.");
      }

      let rows;
      if (sort === "recent" && !toolId) {
        rows = await selectRecentByUserStmt.all(req.user.id, limit);
      } else if (toolId) {
        rows = await selectByUserAndToolStmt.all(req.user.id, toolId, limit);
      } else {
        rows = await selectAllByUserStmt.all(req.user.id, limit);
      }

      res.status(200).json({ presets: rows.map(serializePreset) });
    },

    async getOne(req, res) {
      const row = await loadOwnedPreset(req.params.id, req.user.id);
      res.status(200).json({ preset: serializePreset(row) });
    },

    async create(req, res) {
      const validated = validateCreatePresetInput(req.body);
      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await insertPresetStmt.run(
        id,
        req.user.id,
        validated.toolId,
        validated.name,
        validated.schemaVersion,
        JSON.stringify(validated.settings),
        nowIso,
        nowIso
      );

      const created = await findByIdStmt.get(id);
      res.status(201).json({ preset: serializePreset(created) });
    },

    async update(req, res) {
      const existing = await loadOwnedPreset(req.params.id, req.user.id);
      const patch = validateUpdatePresetInput(existing.tool_id, req.body);

      const nextName = patch.name ?? existing.name;
      const nextSchemaVersion = patch.schemaVersion ?? existing.schema_version;
      const nextSettingsJson = patch.settings
        ? JSON.stringify(patch.settings)
        : existing.settings_json;
      const nowIso = new Date().toISOString();

      await updatePresetStmt.run(
        nextName,
        nextSchemaVersion,
        nextSettingsJson,
        nowIso,
        existing.id,
        req.user.id
      );

      const updated = await findByIdStmt.get(existing.id);
      res.status(200).json({ preset: serializePreset(updated) });
    },

    async markUsed(req, res) {
      const existing = await loadOwnedPreset(req.params.id, req.user.id);
      const nowIso = new Date().toISOString();
      await markUsedStmt.run(nowIso, existing.id, req.user.id);
      const updated = await findByIdStmt.get(existing.id);
      res.status(200).json({ preset: serializePreset(updated) });
    },

    async remove(req, res) {
      const existing = await loadOwnedPreset(req.params.id, req.user.id);
      await deletePresetStmt.run(existing.id, req.user.id);
      res.status(200).json({ ok: true, id: existing.id });
    },
  };
}
