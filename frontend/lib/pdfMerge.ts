import { PDFDocument } from "pdf-lib";

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per PDF
export const MAX_TOTAL_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB combined

export interface InspectedPdf {
  pageCount: number;
}

export interface MergedPdfResult {
  blob: Blob;
  bytes: Uint8Array;
  totalPages: number;
  sizeBytes: number;
}

export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  const hasPdfMime = file.type === "application/pdf";
  const hasPdfExt = file.name.toLowerCase().endsWith(".pdf");
  if (file.type && !hasPdfMime && file.type !== "application/octet-stream") {
    return false;
  }
  return hasPdfMime || hasPdfExt;
}

export function hasPdfHeader(buffer: ArrayBuffer): boolean {
  const probeLength = Math.min(buffer.byteLength, 1024);
  if (probeLength < 5) {
    return false;
  }
  const bytes = new Uint8Array(buffer, 0, probeLength);
  const text = new TextDecoder("latin1").decode(bytes);
  return text.includes("%PDF-");
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

export function normalizePdfFilename(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]+/g, "-");
  const base = cleaned || "toolnest-merged";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

export function reorderItems<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items];
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

// File contents are immutable. Release parsed PDFs when their staged files go away.
const inspectedDocuments = new WeakMap<File, PDFDocument>();

export async function inspectPdfFile(file: File): Promise<InspectedPdf> {
  if (!isPdfFile(file)) {
    throw new Error(
      `"${file.name}" is not a PDF file. Only .pdf documents are supported.`
    );
  }
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be merged.`);
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the ${formatBytes(MAX_FILE_SIZE_BYTES)} per-file limit.`
    );
  }

  const buffer = await file.arrayBuffer();
  if (!hasPdfHeader(buffer)) {
    throw new Error(
      `"${file.name}" does not appear to be a valid PDF document.`
    );
  }

  try {
    const doc = await PDFDocument.load(buffer);
    const pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new Error(`"${file.name}" has no pages.`);
    }
    inspectedDocuments.set(file, doc);
    return { pageCount };
  } catch (err) {
    if (err instanceof Error && err.message.includes("no pages")) {
      throw err;
    }
    throw new Error(
      `Could not read "${file.name}". It may be password-protected or corrupted.`
    );
  }
}

export async function renderPdfFirstPageThumbnail(
  bytes: ArrayBuffer,
  targetWidth = 280
): Promise<string | null> {
  if (typeof window === "undefined") {
    return null;
  }

  let loadingTask: { destroy: () => Promise<void> } | null = null;

  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const dataCopy = new Uint8Array(bytes).slice();
    const task = pdfjs.getDocument({
      data: dataCopy,
      useSystemFonts: true,
    });
    loadingTask = task;

    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const unscaledViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (targetWidth / Math.max(unscaledViewport.width, 1)) * dpr;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const context = canvas.getContext("2d");
    if (!context) {
      await pdf.cleanup();
      await task.destroy();
      return null;
    }

    context.fillStyle = "#FAF8F4";
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      viewport,
    }).promise;

    const dataUrl = canvas.toDataURL("image/png");
    page.cleanup();
    await pdf.cleanup();
    await task.destroy();
    return dataUrl;
  } catch {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignore cleanup failure when rendering fallback
      }
    }
    return null;
  }
}

export async function mergePdfFiles(
  files: Array<{ file: File; name: string }>
): Promise<MergedPdfResult> {
  if (files.length < 2) {
    throw new Error("Select at least two valid PDF files to merge.");
  }

  const totalBytes = files.reduce((sum, item) => sum + item.file.size, 0);
  if (totalBytes > MAX_TOTAL_SIZE_BYTES) {
    throw new Error(
      `Combined files exceed the ${formatBytes(MAX_TOTAL_SIZE_BYTES)} total browser limit.`
    );
  }

  const mergedPdf = await PDFDocument.create();

  for (const item of files) {
    let sourceDoc: PDFDocument;
    try {
      sourceDoc = inspectedDocuments.get(item.file) ?? await PDFDocument.load(await item.file.arrayBuffer());
    } catch {
      throw new Error(
        `Failed while reading "${item.name}". Confirm the file is not encrypted or corrupted.`
      );
    }

    const copiedPages = await mergedPdf.copyPages(
      sourceDoc,
      sourceDoc.getPageIndices()
    );
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  const mergedBytes = await mergedPdf.save({ objectsPerTick: 200 });
  const blob = new Blob([mergedBytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });

  return {
    blob,
    bytes: mergedBytes,
    totalPages: mergedPdf.getPageCount(),
    sizeBytes: mergedBytes.byteLength,
  };
}
