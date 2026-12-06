import { PDFDocument } from "pdf-lib";
import { inspectPdfFile } from "./pdfMerge.ts";

export type CompressionLevel = "light" | "recommended" | "strong";

export interface CompressionPreset {
  id: CompressionLevel;
  label: string;
  subtitle: string;
  detail: string;
  renderScale: number;
  jpegQuality: number;
}

export const COMPRESSION_PRESETS: Record<CompressionLevel, CompressionPreset> = {
  light: {
    id: "light",
    label: "Light Compression",
    subtitle: "Prioritize visual quality",
    detail: "Higher resolution (~130 DPI) for detailed diagrams and crisp layouts.",
    renderScale: 1.8,
    jpegQuality: 0.85,
  },
  recommended: {
    id: "recommended",
    label: "Recommended",
    subtitle: "Balance file size and quality",
    detail: "Balanced resolution (~97 DPI) suited for everyday sharing and uploads.",
    renderScale: 1.35,
    jpegQuality: 0.7,
  },
  strong: {
    id: "strong",
    label: "Strong Compression",
    subtitle: "Prioritize smaller output size",
    detail: "Compact resolution (~72 DPI) for maximum reduction; fine text may soften.",
    renderScale: 1.0,
    jpegQuality: 0.5,
  },
};

export interface CompressionProgress {
  currentPage: number;
  totalPages: number;
  percent: number;
}

export interface CompressionMetrics {
  isSmaller: boolean;
  savedBytes: number;
  reductionPercent: number;
}

export interface CompressedPdfResult {
  blob: Blob;
  bytes: Uint8Array;
  originalSize: number;
  outputSize: number;
  pageCount: number;
  level: CompressionLevel;
  metrics: CompressionMetrics;
}

export function computeCompressionMetrics(
  originalBytes: number,
  outputBytes: number
): CompressionMetrics {
  if (originalBytes <= 0) {
    return { isSmaller: false, savedBytes: 0, reductionPercent: 0 };
  }
  const savedBytes = Math.max(0, originalBytes - outputBytes);
  const isSmaller = outputBytes < originalBytes;
  const reductionPercent = isSmaller
    ? Number(((savedBytes / originalBytes) * 100).toFixed(1))
    : 0;

  return { isSmaller, savedBytes, reductionPercent };
}

export function buildCompressedFilename(originalName: string): string {
  const cleaned = originalName.trim().replace(/[\\/:*?"<>|]+/g, "-");
  if (!cleaned) {
    return "toolnest-compressed.pdf";
  }
  if (cleaned.toLowerCase().endsWith(".pdf")) {
    const stem = cleaned.slice(0, -4) || "document";
    return `${stem}-compressed.pdf`;
  }
  return `${cleaned}-compressed.pdf`;
}

export function computeTargetRenderDimensions(
  pointWidth: number,
  pointHeight: number,
  desiredScale: number,
  maxDimensionPx = 2200
): { scale: number; pixelWidth: number; pixelHeight: number } {
  const safeWidth = Math.max(1, pointWidth);
  const safeHeight = Math.max(1, pointHeight);
  const longestPointEdge = Math.max(safeWidth, safeHeight);
  const maxAllowedScale = maxDimensionPx / longestPointEdge;
  const scale = Math.min(desiredScale, maxAllowedScale);

  return {
    scale,
    pixelWidth: Math.max(1, Math.round(safeWidth * scale)),
    pixelHeight: Math.max(1, Math.round(safeHeight * scale)),
  };
}

async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), "image/jpeg", quality);
  });

  if (blob) {
    const buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  }

  // Fallback for environments where canvas.toBlob returns null
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = dataUrl.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function compressPdfFile(
  file: File,
  level: CompressionLevel,
  onProgress?: (progress: CompressionProgress) => void
): Promise<CompressedPdfResult> {
  if (typeof window === "undefined") {
    throw new Error("PDF compression runs locally inside the browser.");
  }

  await inspectPdfFile(file);
  const preset = COMPRESSION_PRESETS[level];
  const sourceBuffer = await file.arrayBuffer();

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(sourceBuffer).slice(),
    useSystemFonts: true,
  });

  const sourcePdf = await loadingTask.promise;
  const totalPages = sourcePdf.numPages;

  if (totalPages < 1) {
    await sourcePdf.cleanup();
    await loadingTask.destroy();
    throw new Error(`"${file.name}" has no pages to compress.`);
  }

  const outPdf = await PDFDocument.create();

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await sourcePdf.getPage(pageNumber);
      const unscaledViewport = page.getViewport({ scale: 1 });
      const { scale, pixelWidth, pixelHeight } = computeTargetRenderDimensions(
        unscaledViewport.width,
        unscaledViewport.height,
        preset.renderScale
      );
      const renderViewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;

      const context = canvas.getContext("2d");
      if (!context) {
        page.cleanup();
        throw new Error("Unable to initialize browser canvas for page optimization.");
      }

      context.fillStyle = "#FFFFFF";
      context.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        viewport: renderViewport,
      }).promise;

      const jpegBytes = await canvasToJpegBytes(canvas, preset.jpegQuality);
      const embeddedImage = await outPdf.embedJpg(jpegBytes);

      const newPage = outPdf.addPage([
        unscaledViewport.width,
        unscaledViewport.height,
      ]);
      newPage.drawImage(embeddedImage, {
        x: 0,
        y: 0,
        width: unscaledViewport.width,
        height: unscaledViewport.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;

      onProgress?.({
        currentPage: pageNumber,
        totalPages,
        percent: Math.round((pageNumber / totalPages) * 100),
      });
    }

    const compressedBytes = await outPdf.save({ useObjectStreams: true });
    const safeCopy = new Uint8Array(compressedBytes);
    const blob = new Blob([safeCopy.buffer], { type: "application/pdf" });
    if (blob.size === 0) {
      throw new Error("Compression produced an empty output file.");
    }
    const originalSize = file.size;
    const outputSize = blob.size;
    const metrics = computeCompressionMetrics(originalSize, outputSize);

    return {
      blob,
      bytes: safeCopy,
      originalSize,
      outputSize,
      pageCount: totalPages,
      level,
      metrics,
    };
  } finally {
    await sourcePdf.cleanup();
    await loadingTask.destroy();
  }
}
