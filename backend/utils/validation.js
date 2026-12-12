export const PRESET_SCHEMA_VERSION = 1;

export const ALLOWED_PRESET_TOOLS = new Set([
  "image-compressor",
  "image-resizer",
]);

export const ALLOWED_HISTORY_TOOLS = new Set([
  "pdf-merger",
  "pdf-compressor",
  "image-compressor",
  "image-resizer",
  "word-counter",
]);

const COMPRESSOR_QUALITY_STOPS = new Set([30, 50, 70, 80, 90, 100]);
const COMPRESSOR_FORMATS = new Set(["original", "image/jpeg", "image/webp"]);
const RESIZER_FORMATS = new Set([
  "original",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const RESIZER_PRESET_IDS = new Set([
  "instagram-square",
  "instagram-portrait",
  "instagram-story",
  "youtube-thumbnail",
  "hd",
  "full-hd",
]);

const SENSITIVE_HISTORY_KEYS = new Set([
  "filename",
  "filenames",
  "file",
  "files",
  "name",
  "names",
  "text",
  "content",
  "contents",
  "blob",
  "dataurl",
  "body",
  "prompt",
  "title",
]);

export class HttpError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function normalizeEmail(raw) {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function validateRegisterInput(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "VALIDATION_ERROR", "Request body is required.");
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (name.length < 2 || name.length > 80) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Name must be between 2 and 80 characters."
    );
  }

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Enter a valid email address."
    );
  }

  validateNewPassword(password);
  return { name, email, password };
}

export function validateNewPassword(password) {
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Password must be between 8 and 128 characters."
    );
  }

  if (Buffer.byteLength(password) > 72) {
    throw new HttpError(400, "VALIDATION_ERROR", "Choose a password up to 72 UTF-8 bytes.");
  }
  return password;
}

export function validateLoginInput(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "VALIDATION_ERROR", "Request body is required.");
  }

  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Email and password are required."
    );
  }

  return { email, password };
}

function validateOptionalInt(val, min, max, field) {
  if (val === undefined || val === null || val === "") {
    return null;
  }
  if (typeof val !== "number" || !Number.isInteger(val) || val < min || val > max) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      `${field} must be an integer between ${min} and ${max}.`
    );
  }
  return val;
}

export function validatePresetSettings(toolId, settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Preset settings object is required."
    );
  }

  if (toolId === "image-compressor") {
    const mode = settings.mode === "target-size" ? "target-size" : settings.mode === "quality" ? "quality" : null;
    if (!mode) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid compression mode.");
    }

    const quality = settings.quality;
    if (typeof quality !== "number" || !COMPRESSOR_QUALITY_STOPS.has(quality)) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Quality must be one of 30, 50, 70, 80, 90, or 100."
      );
    }

    const targetSizeUnit =
      settings.targetSizeUnit === "MB"
        ? "MB"
        : settings.targetSizeUnit === "KB"
          ? "KB"
          : null;
    if (!targetSizeUnit) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Target size unit must be KB or MB."
      );
    }

    const targetSizeValue = settings.targetSizeValue;
    if (
      typeof targetSizeValue !== "number" ||
      !Number.isFinite(targetSizeValue) ||
      targetSizeValue <= 0
    ) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Target size value must be a positive number."
      );
    }
    const targetBytes = Math.round(
      targetSizeValue * (targetSizeUnit === "MB" ? 1024 * 1024 : 1024)
    );
    if (targetBytes < 1024 || targetBytes > 100 * 1024 * 1024) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Target size must be between 1 KB and 100 MB."
      );
    }

    if (!COMPRESSOR_FORMATS.has(settings.outputFormat)) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid output format.");
    }

    const maxWidth = validateOptionalInt(settings.maxWidth, 1, 20000, "maxWidth");
    const maxHeight = validateOptionalInt(settings.maxHeight, 1, 20000, "maxHeight");

    return {
      mode,
      quality,
      targetSizeValue: Number(targetSizeValue.toFixed(targetSizeUnit === "MB" ? 2 : 1)),
      targetSizeUnit,
      outputFormat: settings.outputFormat,
      maxWidth,
      maxHeight,
    };
  }

  if (toolId === "image-resizer") {
    const method = settings.method;
    if (method !== "dimensions" && method !== "percentage" && method !== "preset") {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid resize method.");
    }

    if (typeof settings.lockAspectRatio !== "boolean") {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "lockAspectRatio must be a boolean."
      );
    }

    const aspectAnchor = settings.aspectAnchor === "height" ? "height" : "width";
    const fitMode = settings.fitMode === "exact" ? "exact" : "cover";

    const width = validateOptionalInt(settings.width, 1, 10000, "width");
    const height = validateOptionalInt(settings.height, 1, 10000, "height");

    let percentage = null;
    if (settings.percentage !== undefined && settings.percentage !== null) {
      if (
        typeof settings.percentage !== "number" ||
        !Number.isFinite(settings.percentage) ||
        settings.percentage < 1 ||
        settings.percentage > 500
      ) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "percentage must be between 1 and 500."
        );
      }
      percentage = Number(settings.percentage.toFixed(2));
    }

    if (method === "percentage" && percentage === null) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "percentage is required for percentage resize presets."
      );
    }

    if (method === "dimensions") {
      if (settings.lockAspectRatio && width === null && height === null) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Width or height is required for locked dimension presets."
        );
      }
      if (!settings.lockAspectRatio && (width === null || height === null)) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Both width and height are required when aspect ratio is unlocked."
        );
      }
    }

    let presetId = null;
    if (settings.presetId !== undefined && settings.presetId !== null && settings.presetId !== "") {
      if (typeof settings.presetId !== "string" || !RESIZER_PRESET_IDS.has(settings.presetId)) {
        throw new HttpError(400, "VALIDATION_ERROR", "Invalid presetId.");
      }
      presetId = settings.presetId;
    }

    if (method === "preset" && !presetId && (width === null || height === null)) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "presetId or dimensions required for preset resize mode."
      );
    }

    if (!RESIZER_FORMATS.has(settings.outputFormat)) {
      throw new HttpError(400, "VALIDATION_ERROR", "Invalid output format.");
    }

    const targetSizeBytes = settings.targetSizeBytes;
    if (targetSizeBytes !== undefined &&
        (!Number.isInteger(targetSizeBytes) || targetSizeBytes < 1024 || targetSizeBytes > 100 * 1024 * 1024)) {
      throw new HttpError(400, "VALIDATION_ERROR", "Maximum output size must be between 1 KB and 100 MB.");
    }

    const rawBg =
      typeof settings.jpegBackgroundColor === "string"
        ? settings.jpegBackgroundColor.trim()
        : "#FFFFFF";
    if (!/^#[0-9A-Fa-f]{6}$/.test(rawBg)) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "jpegBackgroundColor must be a #RRGGBB hex color."
      );
    }

    return {
      method,
      width,
      height,
      lockAspectRatio: settings.lockAspectRatio,
      aspectAnchor,
      fitMode,
      percentage,
      presetId,
      outputFormat: settings.outputFormat,
      jpegBackgroundColor: rawBg.toUpperCase(),
      ...(targetSizeBytes === undefined ? {} : { targetSizeBytes }),
    };
  }

  throw new HttpError(400, "VALIDATION_ERROR", "Unsupported toolId for presets.");
}

export function validateCreatePresetInput(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "VALIDATION_ERROR", "Request body is required.");
  }

  const toolId = typeof body.toolId === "string" ? body.toolId.trim() : "";
  if (!ALLOWED_PRESET_TOOLS.has(toolId)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "toolId must be image-compressor or image-resizer."
    );
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 60) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Preset name must be between 1 and 60 characters."
    );
  }

  const schemaVersion =
    body.schemaVersion === undefined ? PRESET_SCHEMA_VERSION : body.schemaVersion;
  if (schemaVersion !== PRESET_SCHEMA_VERSION) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      `Unsupported preset schemaVersion. Expected ${PRESET_SCHEMA_VERSION}.`
    );
  }

  const normalizedSettings = validatePresetSettings(toolId, body.settings);
  return {
    toolId,
    name,
    schemaVersion: PRESET_SCHEMA_VERSION,
    settings: normalizedSettings,
  };
}

export function validateUpdatePresetInput(existingToolId, body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "VALIDATION_ERROR", "Request body is required.");
  }

  const result = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 60) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Preset name must be between 1 and 60 characters."
      );
    }
    result.name = name;
  }

  if (body.schemaVersion !== undefined && body.schemaVersion !== PRESET_SCHEMA_VERSION) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      `Unsupported preset schemaVersion. Expected ${PRESET_SCHEMA_VERSION}.`
    );
  }

  if (body.settings !== undefined) {
    result.settings = validatePresetSettings(existingToolId, body.settings);
    result.schemaVersion = PRESET_SCHEMA_VERSION;
  }

  if (result.name === undefined && result.settings === undefined) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Provide a preset name or settings to update."
    );
  }

  return result;
}

function assertNoSensitiveKeys(obj) {
  for (const [key, val] of Object.entries(obj)) {
    if (SENSITIVE_HISTORY_KEYS.has(key.toLowerCase())) {
      throw new HttpError(
        400,
        "PRIVACY_VIOLATION",
        `History metadata cannot contain "${key}".`
      );
    }
    if (val && typeof val === "object") {
      assertNoSensitiveKeys(val);
    }
  }
}

function safeNonNegInt(val) {
  return typeof val === "number" && Number.isFinite(val) && val >= 0
    ? Math.round(val)
    : undefined;
}

function safePercent(val) {
  return typeof val === "number" && Number.isFinite(val) && val >= 0 && val <= 100
    ? Number(val.toFixed(1))
    : undefined;
}

export function validateHistoryInput(body) {
  if (!body || typeof body !== "object") {
    throw new HttpError(400, "VALIDATION_ERROR", "Request body is required.");
  }

  assertNoSensitiveKeys(body);

  const toolId = typeof body.toolId === "string" ? body.toolId.trim() : "";
  if (!ALLOWED_HISTORY_TOOLS.has(toolId)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Invalid toolId for history.");
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (!action || action.length > 40 || !/^[a-z0-9-]+$/.test(action)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Invalid history action.");
  }

  const itemCount = validateOptionalInt(body.itemCount ?? 1, 1, 200, "itemCount") ?? 1;
  const presetId =
    typeof body.presetId === "string" && body.presetId.trim().length > 0
      ? body.presetId.trim()
      : null;

  const rawSummary =
    body.summary && typeof body.summary === "object" && !Array.isArray(body.summary)
      ? body.summary
      : {};

  const sanitizedSummary = {};

  if (toolId === "pdf-merger") {
    const totalPages = safeNonNegInt(rawSummary.totalPages);
    const totalInputBytes = safeNonNegInt(rawSummary.totalInputBytes);
    const outputBytes = safeNonNegInt(rawSummary.outputBytes);
    if (totalPages !== undefined) sanitizedSummary.totalPages = totalPages;
    if (totalInputBytes !== undefined) sanitizedSummary.totalInputBytes = totalInputBytes;
    if (outputBytes !== undefined) sanitizedSummary.outputBytes = outputBytes;
  } else if (toolId === "pdf-compressor") {
    if (
      rawSummary.level === "light" ||
      rawSummary.level === "recommended" ||
      rawSummary.level === "strong"
    ) {
      sanitizedSummary.level = rawSummary.level;
    }
    const pageCount = safeNonNegInt(rawSummary.pageCount);
    const originalBytes = safeNonNegInt(rawSummary.originalBytes);
    const outputBytes = safeNonNegInt(rawSummary.outputBytes);
    const reductionPercent = safePercent(rawSummary.reductionPercent);
    if (pageCount !== undefined) sanitizedSummary.pageCount = pageCount;
    if (originalBytes !== undefined) sanitizedSummary.originalBytes = originalBytes;
    if (outputBytes !== undefined) sanitizedSummary.outputBytes = outputBytes;
    if (reductionPercent !== undefined) sanitizedSummary.reductionPercent = reductionPercent;
    if (typeof rawSummary.keptOriginal === "boolean") {
      sanitizedSummary.keptOriginal = rawSummary.keptOriginal;
    }
  } else if (toolId === "image-compressor") {
    if (rawSummary.mode === "quality" || rawSummary.mode === "target-size") {
      sanitizedSummary.mode = rawSummary.mode;
    }
    if (
      rawSummary.outputFormat === "original" ||
      rawSummary.outputFormat === "image/jpeg" ||
      rawSummary.outputFormat === "image/webp" ||
      rawSummary.outputFormat === "mixed"
    ) {
      sanitizedSummary.outputFormat = rawSummary.outputFormat;
    }
    if (
      typeof rawSummary.targetLabel === "string" &&
      /^\d+(?:\.\d{1,2})?\s?(?:KB|MB)$/i.test(rawSummary.targetLabel.trim())
    ) {
      sanitizedSummary.targetLabel = rawSummary.targetLabel.trim();
    }
    const totalOriginalBytes = safeNonNegInt(rawSummary.totalOriginalBytes);
    const totalOutputBytes = safeNonNegInt(rawSummary.totalOutputBytes);
    const reductionPercent = safePercent(rawSummary.reductionPercent);
    if (totalOriginalBytes !== undefined) sanitizedSummary.totalOriginalBytes = totalOriginalBytes;
    if (totalOutputBytes !== undefined) sanitizedSummary.totalOutputBytes = totalOutputBytes;
    if (reductionPercent !== undefined) sanitizedSummary.reductionPercent = reductionPercent;
  } else if (toolId === "image-resizer") {
    if (
      rawSummary.method === "dimensions" ||
      rawSummary.method === "percentage" ||
      rawSummary.method === "preset"
    ) {
      sanitizedSummary.method = rawSummary.method;
    }
    if (RESIZER_FORMATS.has(rawSummary.outputFormat)) {
      sanitizedSummary.outputFormat = rawSummary.outputFormat;
    }
    const targetWidth = validateOptionalInt(rawSummary.targetWidth, 1, 10000, "targetWidth");
    const targetHeight = validateOptionalInt(rawSummary.targetHeight, 1, 10000, "targetHeight");
    if (targetWidth !== null) sanitizedSummary.targetWidth = targetWidth;
    if (targetHeight !== null) sanitizedSummary.targetHeight = targetHeight;
    const totalOriginalBytes = safeNonNegInt(rawSummary.totalOriginalBytes);
    const totalOutputBytes = safeNonNegInt(rawSummary.totalOutputBytes);
    if (totalOriginalBytes !== undefined) sanitizedSummary.totalOriginalBytes = totalOriginalBytes;
    if (totalOutputBytes !== undefined) sanitizedSummary.totalOutputBytes = totalOutputBytes;
  } else if (toolId === "word-counter") {
    const wordCount = safeNonNegInt(rawSummary.wordCount);
    const characterCount = safeNonNegInt(rawSummary.characterCount);
    const readingWpm = validateOptionalInt(rawSummary.readingWpm, 50, 1000, "readingWpm");
    const speakingWpm = validateOptionalInt(rawSummary.speakingWpm, 50, 600, "speakingWpm");
    if (wordCount !== undefined) sanitizedSummary.wordCount = wordCount;
    if (characterCount !== undefined) sanitizedSummary.characterCount = characterCount;
    if (readingWpm !== null) sanitizedSummary.readingWpm = readingWpm;
    if (speakingWpm !== null) sanitizedSummary.speakingWpm = speakingWpm;
  }

  return {
    toolId,
    action,
    itemCount,
    presetId,
    summary: sanitizedSummary,
  };
}
