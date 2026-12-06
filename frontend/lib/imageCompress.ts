import imageCompression from "browser-image-compression";
import JSZip from "jszip";
import { computeCompressionMetrics, type CompressionMetrics } from "./pdfCompress.ts";
import { formatBytes } from "./pdfMerge.ts";

export { formatBytes };

export const MAX_IMAGE_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per image
export const MAX_TARGET_CANVAS_SIDE = 4096;

export const QUALITY_STOPS = [30, 50, 70, 80, 90, 100] as const;
export type QualityStop = (typeof QUALITY_STOPS)[number];

export type TargetSizeUnit = "KB" | "MB";

export interface TargetSizePreset {
  value: number;
  unit: TargetSizeUnit;
  label: string;
}

export const TARGET_SIZE_PRESETS: readonly TargetSizePreset[] = [
  { value: 20, unit: "KB", label: "20 KB" },
  { value: 40, unit: "KB", label: "40 KB" },
  { value: 50, unit: "KB", label: "50 KB" },
  { value: 80, unit: "KB", label: "80 KB" },
  { value: 100, unit: "KB", label: "100 KB" },
  { value: 150, unit: "KB", label: "150 KB" },
  { value: 200, unit: "KB", label: "200 KB" },
  { value: 300, unit: "KB", label: "300 KB" },
  { value: 500, unit: "KB", label: "500 KB" },
  { value: 1, unit: "MB", label: "1 MB" },
] as const;

export const TARGET_SIZE_PRESETS_KB = TARGET_SIZE_PRESETS.map((preset) =>
  preset.unit === "MB" ? preset.value * 1024 : preset.value
);

export type CompressionMode = "quality" | "target-size";

export const MIN_ACCEPTABLE_LOSSY_QUALITY = 0.28;
export const MAX_LOSSY_QUALITY = 0.94;
export const TARGET_SCALE_STEPS = [
  1, 0.85, 0.72, 0.6, 0.5, 0.4, 0.32, 0.25, 0.2, 0.16, 0.12, 0.09, 0.06, 0.045,
] as const;

export interface ParsedTargetSize {
  value: number;
  unit: TargetSizeUnit;
  bytes: number;
  label: string;
}

export function formatTargetSizeLabel(value: number, unit: TargetSizeUnit): string {
  const normalized = Number(value.toFixed(unit === "MB" ? 2 : 1));
  return `${normalized} ${unit}`;
}

export function parseTargetSizeInput(
  raw: string | number,
  unit: TargetSizeUnit
): ParsedTargetSize | null {
  const str = typeof raw === "number" ? String(raw) : raw.trim();
  if (!str) {
    return null;
  }
  const parsed = Number(str);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const multiplier = unit === "MB" ? 1024 * 1024 : 1024;
  const bytes = Math.round(parsed * multiplier);
  if (bytes < 1024 || bytes > 100 * 1024 * 1024) {
    return null;
  }
  return {
    value: parsed,
    unit,
    bytes,
    label: formatTargetSizeLabel(parsed, unit),
  };
}

export type OutputFormatOption = "original" | "image/jpeg" | "image/webp";

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ImageCompressionSettings {
  mode?: CompressionMode;
  quality: QualityStop;
  targetSizeKb?: number;
  targetSizeBytes?: number;
  targetSizeLabel?: string;
  outputFormat: OutputFormatOption;
  maxWidth?: number;
  maxHeight?: number;
}

export interface CompressedImageResult {
  blob: Blob;
  originalSize: number;
  outputSize: number;
  outputMimeType: string;
  outputDimensions: ImageDimensions;
  metrics: CompressionMetrics;
  mode: CompressionMode;
  targetSizeKb?: number;
  targetSizeBytes?: number;
  targetSizeLabel?: string;
  targetReached?: boolean;
  attemptsUsed?: number;
}

export interface TargetSearchCandidate {
  blob: Blob;
  width: number;
  height: number;
  quality: number;
}

export type TargetCandidateEncoder = (
  width: number,
  height: number,
  quality: number
) => Promise<Blob>;

export interface TargetSearchOutcome {
  bestCandidate: TargetSearchCandidate;
  targetReached: boolean;
  attemptsUsed: number;
}

const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const SUPPORTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

export function normalizeImageMimeType(
  file: Pick<File, "name" | "type">
): "image/jpeg" | "image/png" | "image/webp" | null {
  const mime = file.type.toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return "image/jpeg";
  }
  if (mime === "image/png") {
    return "image/png";
  }
  if (mime === "image/webp") {
    return "image/webp";
  }

  if (mime && !SUPPORTED_MIME_TYPES.has(mime) && mime !== "application/octet-stream") {
    return null;
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".png")) {
    return "image/png";
  }
  if (lowerName.endsWith(".webp")) {
    return "image/webp";
  }

  return null;
}

export function isSupportedImageFile(file: Pick<File, "name" | "type">): boolean {
  return normalizeImageMimeType(file) !== null;
}

export function hasValidImageHeader(
  buffer: ArrayBuffer,
  expectedMime: "image/jpeg" | "image/png" | "image/webp"
): boolean {
  if (buffer.byteLength < 12) {
    return false;
  }
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 16));

  if (expectedMime === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (expectedMime === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (expectedMime === "image/webp") {
    const riff =
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return riff && webp;
  }

  return false;
}

export function validateImageFileMetadata(
  file: Pick<File, "name" | "type" | "size">
): "image/jpeg" | "image/png" | "image/webp" {
  const mime = normalizeImageMimeType(file);
  if (!mime) {
    throw new Error(
      `"${file.name}" is not a supported image. Use ${SUPPORTED_EXTENSIONS.join(", ").toUpperCase()}.`
    );
  }
  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be compressed.`);
  }
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the ${formatBytes(MAX_IMAGE_FILE_SIZE_BYTES)} per-image limit.`
    );
  }
  return mime;
}

export function computeBoundedDimensions(
  origWidth: number,
  origHeight: number,
  maxWidth?: number,
  maxHeight?: number
): {
  width: number;
  height: number;
  resized: boolean;
  maxWidthOrHeight?: number;
} {
  const safeW = Math.max(1, origWidth);
  const safeH = Math.max(1, origHeight);
  const validMaxW =
    typeof maxWidth === "number" && Number.isFinite(maxWidth) && maxWidth > 0
      ? maxWidth
      : undefined;
  const validMaxH =
    typeof maxHeight === "number" && Number.isFinite(maxHeight) && maxHeight > 0
      ? maxHeight
      : undefined;

  if (!validMaxW && !validMaxH) {
    return {
      width: safeW,
      height: safeH,
      resized: false,
      maxWidthOrHeight: undefined,
    };
  }

  const scaleW = validMaxW ? validMaxW / safeW : 1;
  const scaleH = validMaxH ? validMaxH / safeH : 1;
  const scale = Math.min(scaleW, scaleH, 1);

  if (scale >= 1) {
    return {
      width: safeW,
      height: safeH,
      resized: false,
      maxWidthOrHeight: undefined,
    };
  }

  const width = Math.max(1, Math.round(safeW * scale));
  const height = Math.max(1, Math.round(safeH * scale));

  return {
    width,
    height,
    resized: true,
    maxWidthOrHeight: Math.max(width, height),
  };
}

export function resolveOutputMimeType(
  sourceMime: "image/jpeg" | "image/png" | "image/webp",
  option: OutputFormatOption
): "image/jpeg" | "image/png" | "image/webp" {
  if (option === "original") {
    return sourceMime;
  }
  return option;
}

export function extensionForMimeType(
  mime: "image/jpeg" | "image/png" | "image/webp" | string
): string {
  switch (mime.toLowerCase()) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}

export function buildCompressedImageFilename(
  originalName: string,
  outputMime: string
): string {
  const cleaned = originalName.trim().replace(/[\\/:*?"<>|]+/g, "-");
  const lastDot = cleaned.lastIndexOf(".");
  const stem = (lastDot > 0 ? cleaned.slice(0, lastDot) : cleaned) || "image";
  const ext = extensionForMimeType(outputMime);
  return `${stem}-compressed.${ext}`;
}

export function deduplicateFilename(
  desiredName: string,
  usedNames: Set<string>
): string {
  if (!usedNames.has(desiredName)) {
    usedNames.add(desiredName);
    return desiredName;
  }

  const lastDot = desiredName.lastIndexOf(".");
  const stem = lastDot > 0 ? desiredName.slice(0, lastDot) : desiredName;
  const ext = lastDot > 0 ? desiredName.slice(lastDot) : "";

  let counter = 2;
  while (usedNames.has(`${stem} (${counter})${ext}`)) {
    counter += 1;
  }
  const unique = `${stem} (${counter})${ext}`;
  usedNames.add(unique);
  return unique;
}

export async function readImageDimensions(
  blob: Blob
): Promise<ImageDimensions> {
  if (typeof window === "undefined") {
    throw new Error("Image dimension reading requires a browser environment.");
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const dimensions = await new Promise<ImageDimensions>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth < 1 || img.naturalHeight < 1) {
          reject(new Error("Image has invalid dimensions."));
          return;
        }
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => reject(new Error("Unable to decode image file."));
      img.src = objectUrl;
    });
    return dimensions;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function inspectImageFile(file: File): Promise<{
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  dimensions: ImageDimensions;
}> {
  const mimeType = validateImageFileMetadata(file);
  const headerSlice = await file.slice(0, 16).arrayBuffer();
  if (!hasValidImageHeader(headerSlice, mimeType)) {
    throw new Error(
      `"${file.name}" does not appear to be a valid ${extensionForMimeType(mimeType).toUpperCase()} image.`
    );
  }

  const dimensions = await readImageDimensions(file);
  return { mimeType, dimensions };
}

export async function searchTargetSizeCandidate({
  startWidth,
  startHeight,
  targetBytes,
  targetMime,
  encodeAttempt,
  onProgress,
}: {
  startWidth: number;
  startHeight: number;
  targetBytes: number;
  targetMime: "image/jpeg" | "image/png" | "image/webp";
  encodeAttempt: TargetCandidateEncoder;
  onProgress?: (percent: number) => void;
}): Promise<TargetSearchOutcome> {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("Target file size must be greater than 0 KB.");
  }

  const safeStartW = Math.max(1, startWidth);
  const safeStartH = Math.max(1, startHeight);
  const startLongest = Math.max(safeStartW, safeStartH);
  const minLongestFloor = startLongest >= 160 ? 160 : Math.min(startLongest, 48);

  let attemptsUsed = 0;
  let smallestOverall: TargetSearchCandidate | null = null;
  let bestMeetingTarget: TargetSearchCandidate | null = null;

  const tryEncode = async (
    width: number,
    height: number,
    quality: number
  ): Promise<TargetSearchCandidate> => {
    const roundedQ = Number(quality.toFixed(3));
    const blob = await encodeAttempt(width, height, roundedQ);
    attemptsUsed += 1;
    const candidate: TargetSearchCandidate = {
      blob,
      width,
      height,
      quality: roundedQ,
    };

    if (!smallestOverall || blob.size < smallestOverall.blob.size) {
      smallestOverall = candidate;
    }
    if (
      blob.size <= targetBytes &&
      (!bestMeetingTarget ||
        width > bestMeetingTarget.width ||
        (width === bestMeetingTarget.width && roundedQ > bestMeetingTarget.quality))
    ) {
      bestMeetingTarget = candidate;
    }
    return candidate;
  };

  const isPng = targetMime === "image/png";
  const minQuality = isPng ? 0.3 : MIN_ACCEPTABLE_LOSSY_QUALITY;
  const maxQuality = isPng ? 0.9 : MAX_LOSSY_QUALITY;

  for (let stepIdx = 0; stepIdx < TARGET_SCALE_STEPS.length; stepIdx += 1) {
    const scale = TARGET_SCALE_STEPS[stepIdx];
    const width = Math.max(1, Math.round(safeStartW * scale));
    const height = Math.max(1, Math.round(safeStartH * scale));

    if (stepIdx > 0 && Math.max(width, height) < minLongestFloor) {
      break;
    }

    onProgress?.(
      Math.min(
        92,
        Math.round(((stepIdx + 0.25) / TARGET_SCALE_STEPS.length) * 85) + 8
      )
    );

    if (isPng) {
      // Probe quantized PNG levels at current dimensions
      const pngQualities = [0.85, 0.6, 0.4, 0.3];
      for (const q of pngQualities) {
        const probe = await tryEncode(width, height, q);
        if (probe.blob.size <= targetBytes) {
          onProgress?.(100);
          return {
            bestCandidate: bestMeetingTarget ?? probe,
            targetReached: true,
            attemptsUsed,
          };
        }
      }
      continue;
    }

    // Check high quality first only on the first dimension step
    if (stepIdx === 0) {
      const highProbe = await tryEncode(width, height, maxQuality);
      if (highProbe.blob.size <= targetBytes) {
        onProgress?.(100);
        return {
          bestCandidate: highProbe,
          targetReached: true,
          attemptsUsed,
        };
      }
    }

    // Probe minimum acceptable quality at this scale before spending binary search steps
    const floorProbe = await tryEncode(width, height, minQuality);
    if (floorProbe.blob.size > targetBytes) {
      continue;
    }

    // Binary search quality in [minQuality, maxQuality] to maximize clarity under targetBytes
    let low = minQuality;
    let high = maxQuality;
    for (let iter = 0; iter < 6; iter += 1) {
      const mid = (low + high) / 2;
      if (high - low < 0.02) {
        break;
      }
      const midProbe = await tryEncode(width, height, mid);
      if (midProbe.blob.size <= targetBytes) {
        low = mid;
      } else {
        high = mid;
      }
    }

    onProgress?.(100);
    return {
      bestCandidate: bestMeetingTarget ?? floorProbe,
      targetReached: true,
      attemptsUsed,
    };
  }

  onProgress?.(100);
  if (!smallestOverall) {
    throw new Error("Unable to encode image candidate.");
  }

  return {
    bestCandidate: bestMeetingTarget ?? smallestOverall,
    targetReached: bestMeetingTarget !== null,
    attemptsUsed,
  };
}

async function decodeImageForCanvas(
  file: File,
  resizeTo?: ImageDimensions
): Promise<{
  source: ImageBitmap | HTMLImageElement;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = resizeTo
        ? await createImageBitmap(file, {
            resizeWidth: resizeTo.width,
            resizeHeight: resizeTo.height,
            resizeQuality: "high",
          })
        : await createImageBitmap(file);
      return {
        source: bitmap,
        cleanup: () => bitmap.close(),
      };
    } catch {
      if (resizeTo) {
        try {
          const bitmap = await createImageBitmap(file);
          return {
            source: bitmap,
            cleanup: () => bitmap.close(),
          };
        } catch {
          // Fallback to HTMLImageElement below
        }
      }
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error(`Unable to decode "${file.name}".`));
    element.src = objectUrl;
  });

  return {
    source: img,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

async function encodeImageOnCanvas(
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  targetMime: "image/jpeg" | "image/png" | "image/webp",
  quality: number,
  sourceName: string,
  lastModified: number
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize browser canvas for image encoding.");
  }

  if (targetMime === "image/jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);

  try {
    if (targetMime === "image/png") {
      const quantizedFile = await imageCompression.canvasToFile(
        canvas,
        "image/png",
        sourceName,
        lastModified,
        quality
      );
      return new Blob([quantizedFile], { type: "image/png" });
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), targetMime, quality);
    });
    if (blob && blob.size > 0) {
      return blob;
    }

    const fallbackFile = await imageCompression.canvasToFile(
      canvas,
      targetMime,
      sourceName,
      lastModified,
      quality
    );
    return new Blob([fallbackFile], { type: targetMime });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function compressImageToTargetSize(
  file: File,
  sourceMime: "image/jpeg" | "image/png" | "image/webp",
  originalDimensions: ImageDimensions,
  targetSpec: number | { bytes: number; label?: string },
  settings: Omit<
    ImageCompressionSettings,
    "quality" | "mode" | "targetSizeKb" | "targetSizeBytes" | "targetSizeLabel"
  >,
  onProgress?: (percent: number) => void
): Promise<CompressedImageResult> {
  if (typeof window === "undefined") {
    throw new Error("Image compression runs locally inside the browser.");
  }

  const targetBytes =
    typeof targetSpec === "number"
      ? Math.round(targetSpec * 1024)
      : Math.round(targetSpec.bytes);
  if (!Number.isFinite(targetBytes) || targetBytes < 1024) {
    throw new Error("Enter a valid target size of at least 1 KB.");
  }

  const targetSizeKb = Number((targetBytes / 1024).toFixed(2));
  const targetSizeLabel =
    typeof targetSpec === "object" && targetSpec.label
      ? targetSpec.label
      : targetBytes >= 1024 * 1024
        ? formatTargetSizeLabel(targetBytes / (1024 * 1024), "MB")
        : formatTargetSizeLabel(targetBytes / 1024, "KB");

  const targetMime = resolveOutputMimeType(sourceMime, settings.outputFormat);
  const bounds = computeBoundedDimensions(
    originalDimensions.width,
    originalDimensions.height,
    settings.maxWidth,
    settings.maxHeight
  );

  // If the file already meets the maximum target without conversion or resizing, keep original untouched
  if (
    file.size <= targetBytes &&
    settings.outputFormat === "original" &&
    !bounds.resized
  ) {
    onProgress?.(100);
    return {
      blob: file,
      originalSize: file.size,
      outputSize: file.size,
      outputMimeType: sourceMime,
      outputDimensions: originalDimensions,
      metrics: computeCompressionMetrics(file.size, file.size),
      mode: "target-size",
      targetSizeKb,
      targetSizeBytes: targetBytes,
      targetSizeLabel,
      targetReached: true,
      attemptsUsed: 0,
    };
  }

  // Cap huge canvas dimensions safely (preserving aspect ratio) so 10-50 MB images do not OOM browser canvases
  const canvasSafe = computeBoundedDimensions(
    bounds.width,
    bounds.height,
    MAX_TARGET_CANVAS_SIDE,
    MAX_TARGET_CANVAS_SIDE
  );
  const decoded = await decodeImageForCanvas(
    file,
    canvasSafe.resized
      ? { width: canvasSafe.width, height: canvasSafe.height }
      : undefined
  );

  try {
    const outcome = await searchTargetSizeCandidate({
      startWidth: canvasSafe.width,
      startHeight: canvasSafe.height,
      targetBytes,
      targetMime,
      onProgress,
      encodeAttempt: (width, height, quality) =>
        encodeImageOnCanvas(
          decoded.source,
          width,
          height,
          targetMime,
          quality,
          file.name,
          file.lastModified
        ),
    });

    const resultBlob = outcome.bestCandidate.blob;
    if (!resultBlob || resultBlob.size <= 0) {
      throw new Error(`Compression failed to produce a valid output for "${file.name}".`);
    }

    const metrics = computeCompressionMetrics(file.size, resultBlob.size);

    return {
      blob: resultBlob,
      originalSize: file.size,
      outputSize: resultBlob.size,
      outputMimeType: resultBlob.type || targetMime,
      outputDimensions: {
        width: outcome.bestCandidate.width,
        height: outcome.bestCandidate.height,
      },
      metrics,
      mode: "target-size",
      targetSizeKb,
      targetSizeBytes: targetBytes,
      targetSizeLabel,
      targetReached: outcome.targetReached,
      attemptsUsed: outcome.attemptsUsed,
    };
  } finally {
    decoded.cleanup();
  }
}

export async function compressImageFile(
  file: File,
  sourceMime: "image/jpeg" | "image/png" | "image/webp",
  originalDimensions: ImageDimensions,
  settings: ImageCompressionSettings,
  onProgress?: (percent: number) => void
): Promise<CompressedImageResult> {
  if (typeof window === "undefined") {
    throw new Error("Image compression runs locally inside the browser.");
  }

  if (settings.mode === "target-size") {
    const targetBytes =
      typeof settings.targetSizeBytes === "number" &&
      Number.isFinite(settings.targetSizeBytes) &&
      settings.targetSizeBytes >= 1024
        ? Math.round(settings.targetSizeBytes)
        : Math.round((settings.targetSizeKb ?? 100) * 1024);

    return compressImageToTargetSize(
      file,
      sourceMime,
      originalDimensions,
      {
        bytes: targetBytes,
        label: settings.targetSizeLabel,
      },
      {
        outputFormat: settings.outputFormat,
        maxWidth: settings.maxWidth,
        maxHeight: settings.maxHeight,
      },
      onProgress
    );
  }

  const targetMime = resolveOutputMimeType(sourceMime, settings.outputFormat);
  const bounds = computeBoundedDimensions(
    originalDimensions.width,
    originalDimensions.height,
    settings.maxWidth,
    settings.maxHeight
  );

  const outputFile = await imageCompression(file, {
    initialQuality: settings.quality / 100,
    fileType: targetMime,
    useWebWorker: true,
    libURL: "/browser-image-compression.js",
    alwaysKeepResolution: !bounds.resized,
    maxWidthOrHeight: bounds.maxWidthOrHeight,
    maxIteration: 10,
    preserveExif: false,
    onProgress: (percent) => {
      onProgress?.(Math.min(100, Math.max(0, Math.round(percent))));
    },
  });

  if (!outputFile || outputFile.size <= 0) {
    throw new Error(`Compression failed to produce a valid output for "${file.name}".`);
  }

  const blob = new Blob([outputFile], {
    type: outputFile.type || targetMime,
  });

  if (blob.size <= 0) {
    throw new Error(`Compressed image "${file.name}" was empty.`);
  }

  const outputDimensions = await readImageDimensions(blob);
  const metrics = computeCompressionMetrics(file.size, blob.size);

  return {
    blob,
    originalSize: file.size,
    outputSize: blob.size,
    outputMimeType: blob.type || targetMime,
    outputDimensions,
    metrics,
    mode: "quality",
  };
}

export async function createCompressedZipBlob(
  entries: Array<{ filename: string; blob: Blob }>
): Promise<Blob> {
  if (entries.length === 0) {
    throw new Error("No compressed images are available to package into a ZIP.");
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const entry of entries) {
    if (entry.blob.size <= 0) {
      continue;
    }
    const uniqueName = deduplicateFilename(entry.filename, usedNames);
    zip.file(uniqueName, entry.blob);
  }

  const zipBlob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  if (zipBlob.size <= 0) {
    throw new Error("Failed to generate ZIP archive.");
  }

  return zipBlob;
}
