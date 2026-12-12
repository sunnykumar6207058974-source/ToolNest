import crypto from "node:crypto";
import { HttpError, validateHistoryInput } from "../utils/validation.js";

function serializeHistory(row) {
  return {
    id: row.id,
    toolId: row.tool_id,
    action: row.action,
    itemCount: row.item_count,
    summary: JSON.parse(row.summary_json),
    presetId: row.preset_id,
    presetName: row.preset_name ?? null,
    createdAt: row.created_at,
  };
}

export function createHistoryController(db) {
  const listHistoryStmt = db.prepare(`
    SELECT
      h.id, h.tool_id, h.action, h.item_count, h.summary_json,
      h.preset_id, h.created_at, p.name AS preset_name
    FROM workspace_history h
    LEFT JOIN saved_presets p ON p.id = h.preset_id
    WHERE h.user_id = ?
    ORDER BY h.created_at DESC
    LIMIT ?
  `);

  const findPresetOwnerStmt = db.prepare(`
    SELECT id, user_id FROM saved_presets WHERE id = ? LIMIT 1
  `);

  const findHistoryByIdStmt = db.prepare(`
    SELECT id, user_id FROM workspace_history WHERE id = ? LIMIT 1
  `);

  const findHistoryJoinedStmt = db.prepare(`
    SELECT
      h.id, h.tool_id, h.action, h.item_count, h.summary_json,
      h.preset_id, h.created_at, p.name AS preset_name
    FROM workspace_history h
    LEFT JOIN saved_presets p ON p.id = h.preset_id
    WHERE h.id = ?
    LIMIT 1
  `);

  const insertHistoryStmt = db.prepare(`
    INSERT INTO workspace_history (
      id, user_id, tool_id, action, item_count, summary_json, preset_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const deleteHistoryStmt = db.prepare(`
    DELETE FROM workspace_history WHERE id = ? AND user_id = ?
  `);

  const clearHistoryStmt = db.prepare(`
    DELETE FROM workspace_history WHERE user_id = ?
  `);

  return {
    async list(req, res) {
      const rawLimit = Number.parseInt(String(req.query.limit || "25"), 10);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(100, Math.max(1, rawLimit))
        : 25;
      const rows = await listHistoryStmt.all(req.user.id, limit);
      res.status(200).json({ history: rows.map(serializeHistory) });
    },

    async create(req, res) {
      const validated = validateHistoryInput(req.body);
      let resolvedPresetId = null;

      if (validated.presetId) {
        const preset = await findPresetOwnerStmt.get(validated.presetId);
        if (!preset || preset.user_id !== req.user.id) {
          throw new HttpError(
            403,
            "FORBIDDEN",
            "Referenced preset does not belong to your workspace."
          );
        }
        resolvedPresetId = preset.id;
      }

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await insertHistoryStmt.run(
        id,
        req.user.id,
        validated.toolId,
        validated.action,
        validated.itemCount,
        JSON.stringify(validated.summary),
        resolvedPresetId,
        nowIso
      );

      const created = await findHistoryJoinedStmt.get(id);
      res.status(201).json({ entry: serializeHistory(created) });
    },

    async remove(req, res) {
      const existing = await findHistoryByIdStmt.get(req.params.id);
      if (!existing) {
        throw new HttpError(404, "HISTORY_NOT_FOUND", "History entry not found.");
      }
      if (existing.user_id !== req.user.id) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "You do not have permission to delete this entry."
        );
      }
      await deleteHistoryStmt.run(existing.id, req.user.id);
      res.status(200).json({ ok: true, id: existing.id });
    },

    async clearAll(req, res) {
      await clearHistoryStmt.run(req.user.id);
      res.status(200).json({ ok: true });
    },
  };
}
