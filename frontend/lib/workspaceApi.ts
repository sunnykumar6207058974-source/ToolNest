import {
  ApiError,
  apiFetch,
  type HistoryToolId,
  type ImageCompressorPresetSettings,
  type ImageResizerPresetSettings,
  type PresetSettings,
  type PresetToolId,
  type SavedPresetRecord,
  type WorkspaceHistoryEntry,
} from "./api.ts";

export const CLIENT_PRESET_SCHEMA_VERSION = 1;

const VALID_COMPRESSOR_QUALITIES = new Set([30, 50, 70, 80, 90, 100]);
const VALID_COMPRESSOR_FORMATS = new Set([
  "original",
  "image/jpeg",
  "image/webp",
]);
const VALID_RESIZER_FORMATS = new Set([
  "original",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const VALID_RESIZER_PRESET_IDS = new Set([
  "instagram-square",
  "instagram-portrait",
  "instagram-story",
  "youtube-thumbnail",
  "hd",
  "full-hd",
]);

export function parseImageCompressorPresetSettings(
  raw: unknown
): ImageCompressorPresetSettings | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const s = raw as Record<string, unknown>;
  const mode =
    s.mode === "target-size" || s.mode === "quality" ? s.mode : null;
  if (!mode) return null;

  if (
    typeof s.quality !== "number" ||
    !VALID_COMPRESSOR_QUALITIES.has(s.quality)
  ) {
    return null;
  }

  const unit =
    s.targetSizeUnit === "MB" || s.targetSizeUnit === "KB"
      ? s.targetSizeUnit
      : null;
  if (!unit) return null;

  if (
    typeof s.targetSizeValue !== "number" ||
    !Number.isFinite(s.targetSizeValue) ||
    s.targetSizeValue <= 0
  ) {
    return null;
  }

  if (
    typeof s.outputFormat !== "string" ||
    !VALID_COMPRESSOR_FORMATS.has(s.outputFormat)
  ) {
    return null;
  }

  const maxWidth =
    s.maxWidth === null || s.maxWidth === undefined
      ? null
      : typeof s.maxWidth === "number" &&
          Number.isInteger(s.maxWidth) &&
          s.maxWidth > 0 &&
          s.maxWidth <= 20000
        ? s.maxWidth
        : undefined;
  const maxHeight =
    s.maxHeight === null || s.maxHeight === undefined
      ? null
      : typeof s.maxHeight === "number" &&
          Number.isInteger(s.maxHeight) &&
          s.maxHeight > 0 &&
          s.maxHeight <= 20000
        ? s.maxHeight
        : undefined;

  if (maxWidth === undefined || maxHeight === undefined) {
    return null;
  }

  return {
    mode,
    quality: s.quality as ImageCompressorPresetSettings["quality"],
    targetSizeValue: s.targetSizeValue,
    targetSizeUnit: unit,
    outputFormat:
      s.outputFormat as ImageCompressorPresetSettings["outputFormat"],
    maxWidth,
    maxHeight,
  };
}

export function parseImageResizerPresetSettings(
  raw: unknown
): ImageResizerPresetSettings | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const s = raw as Record<string, unknown>;
  if (
    s.method !== "dimensions" &&
    s.method !== "percentage" &&
    s.method !== "preset"
  ) {
    return null;
  }
  if (typeof s.lockAspectRatio !== "boolean") {
    return null;
  }

  const aspectAnchor = s.aspectAnchor === "height" ? "height" : "width";
  const fitMode = s.fitMode === "exact" ? "exact" : "cover";

  const width =
    s.width === null || s.width === undefined
      ? null
      : typeof s.width === "number" &&
          Number.isInteger(s.width) &&
          s.width >= 1 &&
          s.width <= 10000
        ? s.width
        : undefined;
  const height =
    s.height === null || s.height === undefined
      ? null
      : typeof s.height === "number" &&
          Number.isInteger(s.height) &&
          s.height >= 1 &&
          s.height <= 10000
        ? s.height
        : undefined;
  if (width === undefined || height === undefined) {
    return null;
  }

  const percentage =
    s.percentage === null || s.percentage === undefined
      ? null
      : typeof s.percentage === "number" &&
          Number.isFinite(s.percentage) &&
          s.percentage >= 1 &&
          s.percentage <= 500
        ? s.percentage
        : undefined;
  if (percentage === undefined) {
    return null;
  }

  const presetId =
    s.presetId === null || s.presetId === undefined
      ? null
      : typeof s.presetId === "string" && VALID_RESIZER_PRESET_IDS.has(s.presetId)
        ? s.presetId
        : undefined;
  if (presetId === undefined) {
    return null;
  }

  if (
    typeof s.outputFormat !== "string" ||
    !VALID_RESIZER_FORMATS.has(s.outputFormat)
  ) {
    return null;
  }

  const targetSizeBytes = s.targetSizeBytes;
  if (targetSizeBytes !== undefined &&
      (typeof targetSizeBytes !== "number" || !Number.isInteger(targetSizeBytes) ||
       targetSizeBytes < 1024 || targetSizeBytes > 100 * 1024 * 1024)) return null;

  const bg =
    typeof s.jpegBackgroundColor === "string" &&
    /^#[0-9A-Fa-f]{6}$/.test(s.jpegBackgroundColor.trim())
      ? s.jpegBackgroundColor.trim().toUpperCase()
      : "#FFFFFF";

  return {
    method: s.method,
    width,
    height,
    lockAspectRatio: s.lockAspectRatio,
    aspectAnchor,
    fitMode,
    percentage,
    presetId,
    outputFormat: s.outputFormat as ImageResizerPresetSettings["outputFormat"],
    jpegBackgroundColor: bg,
    ...(targetSizeBytes === undefined ? {} : { targetSizeBytes }),
  };
}

export async function listPresets(options?: {
  toolId?: PresetToolId;
  sort?: "recent" | "updated";
  limit?: number;
}): Promise<SavedPresetRecord[]> {
  const params = new URLSearchParams();
  if (options?.toolId) params.set("toolId", options.toolId);
  if (options?.sort) params.set("sort", options.sort);
  if (options?.limit) params.set("limit", String(options.limit));
  const qs = params.toString();
  const res = await apiFetch<{ presets: SavedPresetRecord[] }>(
    `/api/presets${qs ? `?${qs}` : ""}`
  );
  return res.presets;
}

export async function getPresetById(id: string): Promise<SavedPresetRecord> {
  const res = await apiFetch<{ preset: SavedPresetRecord }>(
    `/api/presets/${encodeURIComponent(id)}`
  );
  return res.preset;
}

export async function createPreset(input: {
  toolId: PresetToolId;
  name: string;
  settings: PresetSettings;
}): Promise<SavedPresetRecord> {
  const res = await apiFetch<{ preset: SavedPresetRecord }>("/api/presets", {
    method: "POST",
    body: {
      ...input,
      schemaVersion: CLIENT_PRESET_SCHEMA_VERSION,
    },
  });
  return res.preset;
}

export async function updatePreset(
  id: string,
  patch: { name?: string; settings?: PresetSettings }
): Promise<SavedPresetRecord> {
  const res = await apiFetch<{ preset: SavedPresetRecord }>(
    `/api/presets/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: {
        ...patch,
        ...(patch.settings ? { schemaVersion: CLIENT_PRESET_SCHEMA_VERSION } : {}),
      },
    }
  );
  return res.preset;
}

export async function markPresetUsed(id: string): Promise<SavedPresetRecord> {
  const res = await apiFetch<{ preset: SavedPresetRecord }>(
    `/api/presets/${encodeURIComponent(id)}/use`,
    {
      method: "POST",
      body: {},
    }
  );
  return res.preset;
}

export async function deletePreset(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/presets/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function listHistory(
  limit = 30
): Promise<WorkspaceHistoryEntry[]> {
  const res = await apiFetch<{ history: WorkspaceHistoryEntry[] }>(
    `/api/history?limit=${limit}`
  );
  return res.history;
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/history/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function clearHistory(): Promise<void> {
  await apiFetch<{ ok: boolean }>("/api/history", {
    method: "DELETE",
  });
}

/**
 * Best-effort minimal metadata logger for authenticated users.
 * Never throws so tool processing and browser downloads remain unaffected.
 */
export async function recordToolHistorySafe(input: {
  toolId: HistoryToolId;
  action: string;
  itemCount: number;
  summary: Record<string, string | number | boolean | null | undefined>;
  presetId?: string | null;
}): Promise<void> {
  try {
    const cleanSummary: Record<string, string | number | boolean> = {};
    for (const [key, val] of Object.entries(input.summary)) {
      if (val !== null && val !== undefined) {
        cleanSummary[key] = val;
      }
    }

    await apiFetch("/api/history", {
      method: "POST",
      body: {
        toolId: input.toolId,
        action: input.action,
        itemCount: Math.max(1, Math.min(200, Math.round(input.itemCount))),
        ...(input.presetId ? { presetId: input.presetId } : {}),
        summary: cleanSummary,
      },
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return;
    }
    // Intentionally swallow transient history recording errors
  }
}

export function describePresetSummary(preset: SavedPresetRecord): string {
  if (preset.toolId === "image-compressor") {
    const parsed = parseImageCompressorPresetSettings(preset.settings);
    if (!parsed) return "Custom compression configuration";
    const base =
      parsed.mode === "target-size"
        ? `Max ${parsed.targetSizeValue} ${parsed.targetSizeUnit}`
        : `Quality ${parsed.quality}%`;
    const fmt =
      parsed.outputFormat === "original"
        ? "Original format"
        : parsed.outputFormat.replace("image/", "").toUpperCase();
    return `${base} · ${fmt}`;
  }

  const parsed = parseImageResizerPresetSettings(preset.settings);
  if (!parsed) return "Custom resize configuration";
  const fmt =
    parsed.outputFormat === "original"
      ? "Original"
      : parsed.outputFormat.replace("image/", "").toUpperCase();
  if (parsed.method === "percentage") {
    return `${parsed.percentage ?? 100}% scale · ${fmt}`;
  }
  const dims =
    parsed.width && parsed.height
      ? `${parsed.width} × ${parsed.height} px`
      : parsed.width
        ? `${parsed.width} px wide`
        : `${parsed.height ?? "?"} px tall`;
  return `${dims} · ${fmt}`;
}

export function describeHistoryEntry(entry: WorkspaceHistoryEntry): string {
  const s = entry.summary || {};
  switch (entry.toolId) {
    case "pdf-merger":
      return `Merged ${entry.itemCount} PDFs · ${s.totalPages ?? "?"} pages`;
    case "pdf-compressor":
      return s.keptOriginal
        ? `Checked PDF · kept original (${s.level ?? "balanced"})`
        : `Compressed PDF · -${s.reductionPercent ?? 0}% (${s.level ?? "balanced"})`;
    case "image-compressor":
      return s.mode === "target-size"
        ? `Compressed ${entry.itemCount} ${entry.itemCount === 1 ? "image" : "images"} · limit ${s.targetLabel ?? "custom"}`
        : `Compressed ${entry.itemCount} ${entry.itemCount === 1 ? "image" : "images"} · -${s.reductionPercent ?? 0}%`;
    case "image-resizer":
      return s.targetWidth && s.targetHeight
        ? `Resized ${entry.itemCount} ${entry.itemCount === 1 ? "image" : "images"} → ${s.targetWidth} × ${s.targetHeight} px`
        : `Resized ${entry.itemCount} ${entry.itemCount === 1 ? "image" : "images"}`;
    case "word-counter":
      return `${s.wordCount ?? 0} words · ${s.characterCount ?? 0} chars (${s.readingWpm ?? 200} WPM)`;
    default:
      return `${entry.action} (${entry.itemCount})`;
  }
}
