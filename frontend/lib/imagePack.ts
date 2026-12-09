import JSZip from "jszip";
import {
  extensionForMimeType,
  inspectImageFile,
  type ImageDimensions,
} from "./imageCompress.ts";
import { computeCoverSourceRect } from "./imageResize.ts";

export const MAX_PACK_FILES = 20;
export const MAX_PACK_BYTES = 200 * 1024 * 1024;
export const MAX_PACK_OUTPUT_BYTES = 250 * 1024 * 1024;
export const PACK_STORAGE_KEY = "toolnest.image-pack.recipes.v1";

export type PackFormat = "image/jpeg" | "image/png" | "image/webp";

export interface PackSize {
  id: string;
  label: string;
  width: number;
  height: number;
}

export interface PackSettings {
  version: 1;
  sizes: PackSize[];
  fit: "contain" | "cover";
  format: PackFormat;
  quality: number;
  background: string;
  prefix: string;
  watermark: string;
}

export interface PackOutput {
  path: string;
  blob: Blob;
  width: number;
  height: number;
  sourceName: string;
  upscaled: boolean;
}

export interface PackFailure {
  name: string;
  message: string;
}

export const PACK_TEMPLATES = [
  {
    id: "shop",
    name: "Product launch",
    description: "A product image and a smaller catalog thumbnail.",
    sizes: [
      { id: "product", label: "Product", width: 1200, height: 1200 },
      { id: "thumbnail", label: "Thumbnail", width: 600, height: 600 },
    ],
  },
  {
    id: "social",
    name: "Social campaign",
    description: "Square, portrait, and vertical versions of every image.",
    sizes: [
      { id: "square", label: "Square", width: 1080, height: 1080 },
      { id: "portrait", label: "Portrait", width: 1080, height: 1350 },
      { id: "story", label: "Vertical", width: 1080, height: 1920 },
    ],
  },
  {
    id: "web",
    name: "Website assets",
    description: "A wide hero and a compact article or collection card.",
    sizes: [
      { id: "hero", label: "Hero", width: 1600, height: 900 },
      { id: "card", label: "Card", width: 800, height: 450 },
    ],
  },
] as const;

export function defaultPackSettings(templateId = "shop"): PackSettings {
  const template =
    PACK_TEMPLATES.find((entry) => entry.id === templateId) || PACK_TEMPLATES[0];
  return {
    version: 1,
    sizes: template.sizes.map((size) => ({ ...size })),
    fit: "contain",
    format: "image/jpeg",
    quality: 0.85,
    background: "#FAF9F6",
    prefix: "",
    watermark: "",
  };
}

export function validatePackSettings(value: unknown): PackSettings {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid recipe.");
  }
  const data = value as PackSettings;
  if (
    data.version !== 1 ||
    !Array.isArray(data.sizes) ||
    data.sizes.length < 1 ||
    data.sizes.length > 6
  ) {
    throw new Error("Choose between one and six output sizes.");
  }

  const seen = new Set<string>();
  for (const size of data.sizes) {
    if (
      !size ||
      typeof size.id !== "string" ||
      !/^[a-z0-9-]{1,40}$/.test(size.id) ||
      seen.has(size.id) ||
      typeof size.label !== "string" ||
      !size.label.trim() ||
      size.label.length > 60
    ) {
      throw new Error("Each output needs a unique, valid name.");
    }
    seen.add(size.id);

    if (
      ![size.width, size.height].every(
        (n) => Number.isInteger(n) && n >= 16 && n <= 4096
      ) ||
      size.width * size.height > 16_000_000
    ) {
      throw new Error(
        "Use dimensions from 16 to 4096 px, up to 16 megapixels per output."
      );
    }
  }

  if (
    !["contain", "cover"].includes(data.fit) ||
    !["image/jpeg", "image/png", "image/webp"].includes(data.format)
  ) {
    throw new Error("Choose a valid fit and image format.");
  }
  if (
    !Number.isFinite(data.quality) ||
    data.quality < 0.3 ||
    data.quality > 1 ||
    typeof data.background !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(data.background)
  ) {
    throw new Error("Invalid quality or background color.");
  }
  if (
    typeof data.prefix !== "string" ||
    data.prefix.length > 50 ||
    typeof data.watermark !== "string" ||
    data.watermark.length > 80
  ) {
    throw new Error(
      "Keep the filename prefix under 51 characters and watermark under 81."
    );
  }

  // Copy only the supported settings. File data is never part of a recipe.
  return {
    version: 1,
    sizes: data.sizes.map(({ id, label, width, height }) => ({
      id,
      label,
      width,
      height,
    })),
    fit: data.fit,
    format: data.format,
    quality: data.quality,
    background: data.background,
    prefix: data.prefix,
    watermark: data.watermark,
  };
}

export function packPlacement(
  source: ImageDimensions,
  target: ImageDimensions,
  fit: "contain" | "cover"
) {
  if (
    ![source.width, source.height, target.width, target.height].every(
      (n) => Number.isFinite(n) && n > 0
    )
  ) {
    throw new Error("Image dimensions must be positive.");
  }
  if (fit === "cover") {
    return {
      ...computeCoverSourceRect(
        source.width,
        source.height,
        target.width,
        target.height
      ),
      dx: 0,
      dy: 0,
      dw: target.width,
      dh: target.height,
    };
  }
  const scale = Math.min(
    target.width / source.width,
    target.height / source.height
  );
  const dw = Math.max(1, Math.round(source.width * scale));
  const dh = Math.max(1, Math.round(source.height * scale));
  return {
    sx: 0,
    sy: 0,
    sw: source.width,
    sh: source.height,
    dx: Math.floor((target.width - dw) / 2),
    dy: Math.floor((target.height - dh) / 2),
    dw,
    dh,
  };
}

function slug(value: string, fallback: string) {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 70) || fallback
  );
}

export function packOutputPath(
  filename: string,
  index: number,
  size: PackSize,
  settings: PackSettings,
  actualMime = settings.format
) {
  const stem = slug(filename.replace(/\.[^.]+$/, ""), "image");
  const prefix = settings.prefix.trim()
    ? `${slug(settings.prefix, "export")}-`
    : "";
  return `${size.id}/${prefix}${String(index + 1).padStart(2, "0")}-${stem}-${size.width}x${size.height}.${extensionForMimeType(actualMime)}`;
}

async function decode(
  file: File
): Promise<{ image: CanvasImageSource; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return { image: bitmap, cleanup: () => bitmap.close() };
    } catch {
      // Older browsers can still decode using an image element.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, cleanup: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function render(
  image: CanvasImageSource,
  dimensions: ImageDimensions,
  size: PackSize,
  settings: PackSettings,
  logo?: HTMLImageElement
): Promise<Blob> {
  const draw = (
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  ) => {
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const p = packPlacement(dimensions, size, settings.fit);
    ctx.drawImage(image, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh);

    if (logo) {
      const scale = Math.min(
        (size.width * 0.2) / logo.naturalWidth,
        (size.height * 0.15) / logo.naturalHeight
      );
      const width = logo.naturalWidth * scale;
      const height = logo.naturalHeight * scale;
      const pad = Math.max(
        4,
        Math.round(Math.min(size.width, size.height) * 0.03)
      );
      ctx.drawImage(logo, size.width - width - pad, pad, width, height);
    }

    if (settings.watermark.trim()) {
      const fontSize = Math.max(
        12,
        Math.round(Math.min(size.width, size.height) * 0.035)
      );
      const pad = Math.max(
        6,
        Math.round(Math.min(size.width, size.height) * 0.035)
      );
      ctx.font = `600 ${fontSize}px sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = Math.max(2, fontSize / 10);
      ctx.strokeStyle = "rgba(10,9,8,0.75)";
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.strokeText(
        settings.watermark.trim(),
        size.width - pad,
        size.height - pad,
        size.width - pad * 2
      );
      ctx.fillText(
        settings.watermark.trim(),
        size.width - pad,
        size.height - pad,
        size.width - pad * 2
      );
    }
  };

  const check = (blob: Blob | null) => {
    if (!blob?.size || blob.type !== settings.format) {
      throw new Error(
        "This browser could not encode the selected format. Try JPEG or PNG."
      );
    }
    return blob;
  };

  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(size.width, size.height);
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      draw(ctx);
      return check(
        await canvas.convertToBlob({
          type: settings.format,
          quality: settings.quality,
        })
      );
    } catch {
      // Fall back to regular Canvas.
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Your browser does not support image processing.");
    }
    draw(ctx);
    return check(
      await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, settings.format, settings.quality)
      )
    );
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function generateImagePack(
  files: File[],
  rawSettings: PackSettings,
  signal?: AbortSignal,
  onProgress?: (done: number, total: number) => void,
  logoDataUrl?: string
) {
  const settings = validatePackSettings(rawSettings);
  if (!files.length || files.length > MAX_PACK_FILES) {
    throw new Error(`Choose 1–${MAX_PACK_FILES} images per batch.`);
  }
  if (files.reduce((n, file) => n + file.size, 0) > MAX_PACK_BYTES) {
    throw new Error("Keep each batch under 200 MB.");
  }

  let logo: HTMLImageElement | undefined;
  if (logoDataUrl) {
    if (
      !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(logoDataUrl) ||
      logoDataUrl.length > 400000
    ) {
      throw new Error("Invalid brand logo.");
    }
    logo = new Image();
    logo.src = logoDataUrl;
    await logo.decode();
  }

  const outputs: PackOutput[] = [];
  const failures: PackFailure[] = [];
  const total = files.length * settings.sizes.length;
  let done = 0;
  let outputBytes = 0;

  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    let release: (() => void) | undefined;
    try {
      const { dimensions } = await inspectImageFile(file);
      if (dimensions.width * dimensions.height > 40_000_000) {
        throw new Error("Use a source image under 40 megapixels.");
      }
      const decoded = await decode(file);
      release = decoded.cleanup;

      for (const size of settings.sizes) {
        signal?.throwIfAborted();
        const blob = await render(
          decoded.image,
          dimensions,
          size,
          settings,
          logo
        );
        signal?.throwIfAborted();

        if (outputBytes + blob.size > MAX_PACK_OUTPUT_BYTES) {
          throw new Error(
            "The export reached 250 MB. Use fewer images, smaller sizes, or JPEG."
          );
        }
        outputBytes += blob.size;
        const p = packPlacement(dimensions, size, settings.fit);
        outputs.push({
          path: packOutputPath(
            file.name,
            index,
            size,
            settings,
            blob.type as PackFormat
          ),
          blob,
          width: size.width,
          height: size.height,
          sourceName: file.name,
          upscaled: p.dw > p.sw || p.dh > p.sh,
        });
        onProgress?.(++done, total);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    } catch (error) {
      signal?.throwIfAborted();
      failures.push({
        name: file.name,
        message:
          error instanceof Error
            ? error.message
            : "Unable to process this image.",
      });
      done = (index + 1) * settings.sizes.length;
      onProgress?.(done, total);
    } finally {
      release?.();
    }
  }

  return { outputs, failures };
}

function csvCell(value: string | number | boolean) {
  let text = String(value);
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export async function createImagePackZip(
  outputs: PackOutput[]
): Promise<Blob> {
  if (!outputs.length) {
    throw new Error("Generate images before downloading a pack.");
  }
  const zip = new JSZip();
  for (const item of outputs) {
    zip.file(item.path, await item.blob.arrayBuffer());
  }
  const report = [
    ["source", "output", "width", "height", "bytes", "upscaled"],
    ...outputs.map((item) => [
      item.sourceName,
      item.path,
      item.width,
      item.height,
      item.blob.size,
      item.upscaled,
    ]),
  ];
  zip.file(
    "export-report.csv",
    report.map((row) => row.map(csvCell).join(",")).join("\r\n")
  );
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}
