import {
  compressImageToTargetSize,
  createCompressedZipBlob,
  deduplicateFilename,
  extensionForMimeType,
  formatBytes,
  inspectImageFile,
  readImageDimensions,
  type ImageDimensions,
} from "./imageCompress.ts";

export {
  createCompressedZipBlob as createResizedZipBlob,
  deduplicateFilename,
  extensionForMimeType,
  formatBytes,
  inspectImageFile,
  readImageDimensions,
  type ImageDimensions,
};

export const MIN_RESIZE_DIMENSION = 1;
export const MAX_RESIZE_DIMENSION = 10000;
export const MAX_RESIZE_AREA = 64_000_000;
export const MIN_RESIZE_PERCENTAGE = 1;
export const MAX_RESIZE_PERCENTAGE = 500;
export const DEFAULT_RESIZE_QUALITY = 0.92;
export const DEFAULT_JPEG_BACKGROUND = "#FFFFFF";

export const PERCENTAGE_PRESETS = [25, 50, 75, 100, 150, 200] as const;

export const JPEG_BACKGROUND_SWATCHES: readonly {
  label: string;
  color: string;
}[] = [
  { label: "White", color: "#FFFFFF" },
  { label: "Cream", color: "#F2ECE0" },
  { label: "Charcoal", color: "#0A0908" },
] as const;

export interface ResizeDimensionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  note: string;
}

export const RESIZE_DIMENSION_PRESETS: readonly ResizeDimensionPreset[] = [
  {
    id: "instagram-square",
    label: "Instagram Square",
    width: 1080,
    height: 1080,
    note: "1:1 feed post",
  },
  {
    id: "instagram-portrait",
    label: "Instagram Portrait",
    width: 1080,
    height: 1350,
    note: "4:5 vertical post",
  },
  {
    id: "instagram-story",
    label: "Instagram Story",
    width: 1080,
    height: 1920,
    note: "9:16 story & reel",
  },
  {
    id: "youtube-thumbnail",
    label: "YouTube Thumbnail",
    width: 1280,
    height: 720,
    note: "16:9 standard",
  },
  {
    id: "hd",
    label: "HD",
    width: 1920,
    height: 1080,
    note: "16:9 widescreen",
  },
  {
    id: "full-hd",
    label: "Full HD",
    width: 1920,
    height: 1080,
    note: "16:9 sharp 1080p",
  },
] as const;

export type ResizeMethod = "dimensions" | "percentage" | "preset";
export type AspectAnchor = "width" | "height";
export type ResizeFitMode = "exact" | "cover";
export type ResizeOutputFormat =
  | "original"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface ResizeSettings {
  method: ResizeMethod;
  width?: number;
  height?: number;
  lockAspectRatio: boolean;
  aspectAnchor?: AspectAnchor;
  fitMode?: ResizeFitMode;
  percentage?: number;
  outputFormat: ResizeOutputFormat;
  jpegBackgroundColor?: string;
  quality?: number;
  targetSizeBytes?: number;
}

export interface ResizePlan {
  width: number;
  height: number;
  sourceRect: SourceCropRect;
  resized: boolean;
}

export interface ResizeSizeDelta {
  deltaBytes: number;
  absoluteDeltaBytes: number;
  direction: "smaller" | "larger" | "same";
  percentChange: number;
}

export interface ResizedImageResult {
  blob: Blob;
  originalSize: number;
  outputSize: number;
  originalDimensions: ImageDimensions;
  outputDimensions: ImageDimensions;
  outputMimeType: string;
  sizeDelta: ResizeSizeDelta;
  targetSizeBytes?: number;
  targetReached?: boolean;
}

export function parsePositiveIntegerInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < MIN_RESIZE_DIMENSION) {
    return null;
  }
  return parsed;
}

export function parsePositiveNumberInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

export function normalizeHexColor(raw?: string): string {
  if (!raw) {
    return DEFAULT_JPEG_BACKGROUND;
  }
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return DEFAULT_JPEG_BACKGROUND;
}

export function validatePixelDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_RESIZE_DIMENSION ||
    height < MIN_RESIZE_DIMENSION
  ) {
    throw new Error(
      `Width and height must be whole numbers of at least ${MIN_RESIZE_DIMENSION} px.`
    );
  }
  if (width > MAX_RESIZE_DIMENSION || height > MAX_RESIZE_DIMENSION) {
    throw new Error(
      `Dimensions cannot exceed ${MAX_RESIZE_DIMENSION.toLocaleString()} px per side.`
    );
  }
  if (width * height > MAX_RESIZE_AREA) {
    throw new Error(
      `Target canvas exceeds safe browser memory (${width} × ${height} px).`
    );
  }
}

export function calculateLinkedDimension({
  changedAxis,
  value,
  originalWidth,
  originalHeight,
}: {
  changedAxis: AspectAnchor;
  value: number;
  originalWidth: number;
  originalHeight: number;
}): ImageDimensions | null {
  if (
    !Number.isFinite(value) ||
    value < MIN_RESIZE_DIMENSION ||
    originalWidth < 1 ||
    originalHeight < 1
  ) {
    return null;
  }

  const roundedPrimary = Math.round(value);
  if (changedAxis === "width") {
    const linkedHeight = Math.max(
      1,
      Math.round((roundedPrimary * originalHeight) / originalWidth)
    );
    return { width: roundedPrimary, height: linkedHeight };
  }

  const linkedWidth = Math.max(
    1,
    Math.round((roundedPrimary * originalWidth) / originalHeight)
  );
  return { width: linkedWidth, height: roundedPrimary };
}

export function computeCoverSourceRect(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number
): SourceCropRect {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const srcRatio = safeSrcW / safeSrcH;
  const dstRatio = Math.max(1, dstWidth) / Math.max(1, dstHeight);

  if (Math.abs(srcRatio - dstRatio) < 0.001) {
    return { sx: 0, sy: 0, sw: safeSrcW, sh: safeSrcH };
  }

  if (srcRatio > dstRatio) {
    const sw = Math.max(1, Math.round(safeSrcH * dstRatio));
    const sx = Math.max(0, Math.round((safeSrcW - sw) / 2));
    return { sx, sy: 0, sw: Math.min(sw, safeSrcW - sx), sh: safeSrcH };
  }

  const sh = Math.max(1, Math.round(safeSrcW / dstRatio));
  const sy = Math.max(0, Math.round((safeSrcH - sh) / 2));
  return { sx: 0, sy, sw: safeSrcW, sh: Math.min(sh, safeSrcH - sy) };
}

export function resolveResizePlan(
  original: ImageDimensions,
  settings: ResizeSettings
): ResizePlan {
  if (original.width < 1 || original.height < 1) {
    throw new Error("Original image dimensions must be positive.");
  }

  const fullRect: SourceCropRect = {
    sx: 0,
    sy: 0,
    sw: original.width,
    sh: original.height,
  };

  if (settings.method === "percentage") {
    const pct = settings.percentage;
    if (
      typeof pct !== "number" ||
      !Number.isFinite(pct) ||
      pct < MIN_RESIZE_PERCENTAGE ||
      pct > MAX_RESIZE_PERCENTAGE
    ) {
      throw new Error(
        `Percentage must be between ${MIN_RESIZE_PERCENTAGE}% and ${MAX_RESIZE_PERCENTAGE}%.`
      );
    }

    const scale = pct / 100;
    const width = Math.max(1, Math.round(original.width * scale));
    const height = Math.max(1, Math.round(original.height * scale));
    validatePixelDimensions(width, height);

    return {
      width,
      height,
      sourceRect: fullRect,
      resized: width !== original.width || height !== original.height,
    };
  }

  if (settings.method === "dimensions" && settings.lockAspectRatio) {
    const hasValidW =
      typeof settings.width === "number" &&
      Number.isInteger(settings.width) &&
      settings.width >= MIN_RESIZE_DIMENSION;
    const hasValidH =
      typeof settings.height === "number" &&
      Number.isInteger(settings.height) &&
      settings.height >= MIN_RESIZE_DIMENSION;

    if (!hasValidW && !hasValidH) {
      throw new Error("Enter a valid width or height in pixels.");
    }

    const useHeightAnchor =
      (settings.aspectAnchor === "height" && hasValidH) || !hasValidW;

    const linked = useHeightAnchor
      ? calculateLinkedDimension({
          changedAxis: "height",
          value: settings.height!,
          originalWidth: original.width,
          originalHeight: original.height,
        })
      : calculateLinkedDimension({
          changedAxis: "width",
          value: settings.width!,
          originalWidth: original.width,
          originalHeight: original.height,
        });

    if (!linked) {
      throw new Error("Unable to calculate proportional dimensions.");
    }

    validatePixelDimensions(linked.width, linked.height);

    return {
      width: linked.width,
      height: linked.height,
      sourceRect: fullRect,
      resized:
        linked.width !== original.width || linked.height !== original.height,
    };
  }

  const width = settings.width ?? 0;
  const height = settings.height ?? 0;
  validatePixelDimensions(width, height);

  const fitMode: ResizeFitMode = settings.fitMode ?? "exact";
  const sourceRect =
    fitMode === "cover"
      ? computeCoverSourceRect(original.width, original.height, width, height)
      : fullRect;

  return {
    width,
    height,
    sourceRect,
    resized:
      width !== original.width ||
      height !== original.height ||
      sourceRect.sw !== original.width ||
      sourceRect.sh !== original.height,
  };
}

export function resolveResizeMimeType(
  sourceMime: "image/jpeg" | "image/png" | "image/webp",
  option: ResizeOutputFormat
): "image/jpeg" | "image/png" | "image/webp" {
  if (option === "original") {
    return sourceMime;
  }
  return option;
}

export function buildResizedImageFilename(
  originalName: string,
  outputMime: string,
  dimensions: ImageDimensions
): string {
  const cleaned = originalName.trim().replace(/[\\/:*?"<>|]+/g, "-");
  const lastDot = cleaned.lastIndexOf(".");
  const stem = (lastDot > 0 ? cleaned.slice(0, lastDot) : cleaned) || "image";
  const ext = extensionForMimeType(outputMime);
  return `${stem}-${dimensions.width}x${dimensions.height}.${ext}`;
}

export function computeSizeDelta(
  originalBytes: number,
  outputBytes: number
): ResizeSizeDelta {
  const deltaBytes = outputBytes - originalBytes;
  const absoluteDeltaBytes = Math.abs(deltaBytes);
  const direction =
    deltaBytes < 0 ? "smaller" : deltaBytes > 0 ? "larger" : "same";
  const percentChange =
    originalBytes > 0
      ? Number(((absoluteDeltaBytes / originalBytes) * 100).toFixed(1))
      : 0;

  return {
    deltaBytes,
    absoluteDeltaBytes,
    direction,
    percentChange,
  };
}

async function decodeOrientedImageSource(
  file: File,
  expectedDimensions?: ImageDimensions
): Promise<{
  source: ImageBitmap | HTMLImageElement;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (
        !expectedDimensions ||
        (bitmap.width === expectedDimensions.width &&
          bitmap.height === expectedDimensions.height)
      ) {
        return {
          source: bitmap,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall through to HTMLImageElement for guaranteed EXIF orientation handling
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  try {
    img.src = objectUrl;
    await img.decode();
    return {
      source: img,
      cleanup: () => { img.removeAttribute("src"); URL.revokeObjectURL(objectUrl); },
    };
  } catch {
    img.removeAttribute("src");
    URL.revokeObjectURL(objectUrl);
    throw new Error(`Unable to decode "${file.name}". The file may be damaged or too large for this device.`);
  }
}

type DrawingSurface = OffscreenCanvas | HTMLCanvasElement;
type SurfaceContext =
  | OffscreenCanvasRenderingContext2D
  | CanvasRenderingContext2D;

function drawWithMultiStepInterpolation(
  source: ImageBitmap | HTMLImageElement,
  sourceRect: SourceCropRect,
  dstWidth: number,
  dstHeight: number,
  targetMime: "image/jpeg" | "image/png" | "image/webp",
  backgroundColor: string,
  createSurface: (width: number, height: number) => {
    canvas: DrawingSurface;
    ctx: SurfaceContext;
    release: () => void;
  }
): { canvas: DrawingSurface; release: () => void } {
  let currentSource: CanvasImageSource = source;
  let curSx = sourceRect.sx;
  let curSy = sourceRect.sy;
  let curSw = sourceRect.sw;
  let curSh = sourceRect.sh;
  const intermediateReleasers: Array<() => void> = [];

  try {
    // Progressive halving preserves sharp edges on heavy >2x downscales
    while (curSw > dstWidth * 2 && curSh > dstHeight * 2) {
      const nextW = Math.max(dstWidth, Math.round(curSw * 0.5));
      const nextH = Math.max(dstHeight, Math.round(curSh * 0.5));
      const stepSurface = createSurface(nextW, nextH);
      stepSurface.ctx.imageSmoothingEnabled = true;
      stepSurface.ctx.imageSmoothingQuality = "high";
      stepSurface.ctx.drawImage(
        currentSource,
        curSx,
        curSy,
        curSw,
        curSh,
        0,
        0,
        nextW,
        nextH
      );

      for (const release of intermediateReleasers.splice(0)) release();
      currentSource = stepSurface.canvas;
      curSx = 0;
      curSy = 0;
      curSw = nextW;
      curSh = nextH;
      intermediateReleasers.push(stepSurface.release);
    }

    const finalSurface = createSurface(dstWidth, dstHeight);
    if (targetMime === "image/jpeg") {
      finalSurface.ctx.fillStyle = backgroundColor;
      finalSurface.ctx.fillRect(0, 0, dstWidth, dstHeight);
    } else {
      finalSurface.ctx.clearRect(0, 0, dstWidth, dstHeight);
    }

    finalSurface.ctx.imageSmoothingEnabled = true;
    finalSurface.ctx.imageSmoothingQuality = "high";
    finalSurface.ctx.drawImage(
      currentSource,
      curSx,
      curSy,
      curSw,
      curSh,
      0,
      0,
      dstWidth,
      dstHeight
    );

    return {
      canvas: finalSurface.canvas,
      release: finalSurface.release,
    };
  } finally {
    for (const release of intermediateReleasers) {
      release();
    }
  }
}

async function encodeResizedSurface(
  source: ImageBitmap | HTMLImageElement,
  plan: ResizePlan,
  targetMime: "image/jpeg" | "image/png" | "image/webp",
  quality: number,
  backgroundColor: string
): Promise<Blob> {
  // Prefer OffscreenCanvas when available with HTMLCanvasElement fallback
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      const rendered = drawWithMultiStepInterpolation(
        source,
        plan.sourceRect,
        plan.width,
        plan.height,
        targetMime,
        backgroundColor,
        (width, height) => {
          const canvas = new OffscreenCanvas(width, height);
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            throw new Error("OffscreenCanvas 2D context unavailable.");
          }
          return {
            canvas,
            ctx,
            release: () => {
              canvas.width = 0;
              canvas.height = 0;
            },
          };
        }
      );

      try {
        const offscreen = rendered.canvas as OffscreenCanvas;
        const blob = await offscreen.convertToBlob({
          type: targetMime,
          quality: targetMime === "image/png" ? undefined : quality,
        });
        if (blob && blob.size > 0) {
          return blob;
        }
      } finally {
        rendered.release();
      }
    } catch {
      // Fallback to DOM HTMLCanvasElement below
    }
  }

  const rendered = drawWithMultiStepInterpolation(
    source,
    plan.sourceRect,
    plan.width,
    plan.height,
    targetMime,
    backgroundColor,
    (width, height) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Unable to initialize browser canvas for image resizing.");
      }
      return {
        canvas,
        ctx,
        release: () => {
          canvas.width = 0;
          canvas.height = 0;
        },
      };
    }
  );

  try {
    const htmlCanvas = rendered.canvas as HTMLCanvasElement;
    const blob = await new Promise<Blob | null>((resolve) => {
      htmlCanvas.toBlob(
        (result) => resolve(result),
        targetMime,
        targetMime === "image/png" ? undefined : quality
      );
    });
    if (!blob || blob.size <= 0) {
      throw new Error("Failed to encode resized image output.");
    }
    return blob;
  } finally {
    rendered.release();
  }
}

export async function resizeImageFile(
  file: File,
  sourceMime: "image/jpeg" | "image/png" | "image/webp",
  originalDimensions: ImageDimensions,
  settings: ResizeSettings,
  onProgress?: (percent: number) => void
): Promise<ResizedImageResult> {
  if (typeof window === "undefined") {
    throw new Error("Image resizing runs locally inside the browser.");
  }

  const targetBytes = settings.targetSizeBytes;
  if (targetBytes !== undefined && (!Number.isInteger(targetBytes) || targetBytes < 1024 || targetBytes > 100 * 1024 * 1024)) {
    throw new Error("Enter a maximum output size between 1 KB and 100 MB.");
  }
  const plan = resolveResizePlan(originalDimensions, settings);
  const targetMime = resolveResizeMimeType(sourceMime, settings.outputFormat);
  const backgroundColor = normalizeHexColor(settings.jpegBackgroundColor);
  const quality = settings.quality ?? DEFAULT_RESIZE_QUALITY;

  onProgress?.(20);
  const decoded = await decodeOrientedImageSource(file, originalDimensions);

  try {
    onProgress?.(55);
    let blob = await encodeResizedSurface(
      decoded.source,
      plan,
      targetMime,
      quality,
      backgroundColor
    );

    if (!blob || blob.size <= 0) {
      throw new Error(`Resize failed to produce a valid image for "${file.name}".`);
    }

    // Release the full-size decoded source before the compression pass.
    decoded.cleanup();
    onProgress?.(60);
    let actualDimensions = await readImageDimensions(blob);
    if (targetBytes !== undefined && blob.size > targetBytes) {
      const compressed = await compressImageToTargetSize(
        new File([blob], file.name, { type: blob.type || targetMime }),
        targetMime,
        actualDimensions,
        { bytes: targetBytes },
        { outputFormat: "original" },
        percent => onProgress?.(60 + Math.round(percent * 0.4))
      );
      blob = compressed.blob;
      actualDimensions = compressed.outputDimensions;
    }
    onProgress?.(100);

    return {
      blob,
      originalSize: file.size,
      outputSize: blob.size,
      originalDimensions,
      outputDimensions: actualDimensions,
      outputMimeType: blob.type || targetMime,
      sizeDelta: computeSizeDelta(file.size, blob.size),
      ...(targetBytes === undefined ? {} : {
        targetSizeBytes: targetBytes,
        targetReached: blob.size <= targetBytes,
      }),
    };
  } finally {
    decoded.cleanup();
  }
}
