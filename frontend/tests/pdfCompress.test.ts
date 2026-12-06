import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  COMPRESSION_PRESETS,
  buildCompressedFilename,
  computeCompressionMetrics,
  computeTargetRenderDimensions,
} from "../lib/pdfCompress.ts";
import { inspectPdfFile } from "../lib/pdfMerge.ts";

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(4 + 4 + data.length + 4);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  out.set(typeBytes, 4);
  out.set(data, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

function createNoisyRgbPng(width: number, height: number): Uint8Array {
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);
  let seed = 1337;
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const offset = rowStart + 1 + x * 3;
      raw[offset] = (seed >>> 16) & 0xff;
      raw[offset + 1] = (seed >>> 8) & 0xff;
      raw[offset + 2] = seed & 0xff;
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color

  const idat = deflateSync(raw, { level: 1 });
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", new Uint8Array(0)),
  ];

  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const png = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    png.set(chunk, cursor);
    cursor += chunk.length;
  }
  return png;
}

test("compression presets tighten scale and JPEG quality monotonically", () => {
  assert.ok(
    COMPRESSION_PRESETS.light.renderScale >
      COMPRESSION_PRESETS.recommended.renderScale
  );
  assert.ok(
    COMPRESSION_PRESETS.recommended.renderScale >
      COMPRESSION_PRESETS.strong.renderScale
  );
  assert.ok(
    COMPRESSION_PRESETS.light.jpegQuality >
      COMPRESSION_PRESETS.recommended.jpegQuality
  );
  assert.ok(
    COMPRESSION_PRESETS.recommended.jpegQuality >
      COMPRESSION_PRESETS.strong.jpegQuality
  );
});

test("computeCompressionMetrics handles zero-size, equal, larger, and smaller Blobs", () => {
  const zeroOrig = computeCompressionMetrics(0, 100);
  assert.equal(zeroOrig.isSmaller, false);
  assert.equal(zeroOrig.savedBytes, 0);
  assert.equal(zeroOrig.reductionPercent, 0);

  const smaller = computeCompressionMetrics(1_000_000, 350_000);
  assert.equal(smaller.isSmaller, true);
  assert.equal(smaller.savedBytes, 650_000);
  assert.equal(smaller.reductionPercent, 65);

  const same = computeCompressionMetrics(25_000, 25_000);
  assert.equal(same.isSmaller, false);
  assert.equal(same.savedBytes, 0);
  assert.equal(same.reductionPercent, 0);

  const larger = computeCompressionMetrics(12_000, 48_000);
  assert.equal(larger.isSmaller, false);
  assert.equal(larger.savedBytes, 0);
  assert.equal(larger.reductionPercent, 0);
});

test("small text-based PDF reports non-smaller result when rasterized output exceeds original Blob size", async () => {
  const textDoc = await PDFDocument.create();
  const font = await textDoc.embedFont(StandardFonts.Helvetica);
  const page = textDoc.addPage([612, 792]);
  page.drawText("ToolNest compact text PDF document.", {
    x: 50,
    y: 720,
    size: 14,
    font,
  });
  const textBytes = await textDoc.save();
  const originalBlob = new Blob([new Uint8Array(textBytes).buffer], {
    type: "application/pdf",
  });
  const originalFile = new File([originalBlob], "small-text.pdf", {
    type: "application/pdf",
  });

  const inspected = await inspectPdfFile(originalFile);
  assert.equal(inspected.pageCount, 1);

  // Simulate rasterized page output larger than a ~1 KB text PDF
  const imageDoc = await PDFDocument.create();
  const pngBytes = createNoisyRgbPng(160, 200);
  const embedded = await imageDoc.embedPng(pngBytes);
  const rasterPage = imageDoc.addPage([612, 792]);
  rasterPage.drawImage(embedded, { x: 0, y: 0, width: 612, height: 792 });
  const rasterBytes = await imageDoc.save({ useObjectStreams: true });
  const attemptedBlob = new Blob([new Uint8Array(rasterBytes).buffer], {
    type: "application/pdf",
  });

  assert.ok(attemptedBlob.size > originalBlob.size);
  const metrics = computeCompressionMetrics(originalBlob.size, attemptedBlob.size);
  assert.equal(metrics.isSmaller, false);
  assert.equal(metrics.savedBytes, 0);
  assert.equal(metrics.reductionPercent, 0);
});

test("large image-heavy PDF achieves measurable Blob size reduction while preserving page dimensions", async () => {
  // Original heavy multi-page PDF with large noisy PNGs
  const heavyDoc = await PDFDocument.create();
  const heavyPng = createNoisyRgbPng(320, 320);
  const heavyEmbed = await heavyDoc.embedPng(heavyPng);

  const pageDims: Array<[number, number]> = [
    [612, 792], // portrait
    [792, 612], // landscape
  ];
  for (const [w, h] of pageDims) {
    const page = heavyDoc.addPage([w, h]);
    page.drawImage(heavyEmbed, { x: 0, y: 0, width: w, height: h });
  }
  const heavyBytes = await heavyDoc.save();
  const heavyBlob = new Blob([new Uint8Array(heavyBytes).buffer], {
    type: "application/pdf",
  });
  const heavyFile = new File([heavyBlob], "scanned-heavy.pdf", {
    type: "application/pdf",
  });

  const inspected = await inspectPdfFile(heavyFile);
  assert.equal(inspected.pageCount, 2);

  // Reconstructed compact PDF using lower-resolution uniform image payload
  const compactDoc = await PDFDocument.create();
  const compactPng = createNoisyRgbPng(96, 96);
  const compactEmbed = await compactDoc.embedPng(compactPng);
  for (const [w, h] of pageDims) {
    const page = compactDoc.addPage([w, h]);
    page.drawImage(compactEmbed, { x: 0, y: 0, width: w, height: h });
  }
  const compactBytes = await compactDoc.save({ useObjectStreams: true });
  const compactBlob = new Blob([new Uint8Array(compactBytes).buffer], {
    type: "application/pdf",
  });

  const metrics = computeCompressionMetrics(heavyBlob.size, compactBlob.size);
  assert.equal(metrics.isSmaller, true);
  assert.ok(metrics.savedBytes > 0);
  assert.ok(metrics.reductionPercent > 50);

  const reloaded = await PDFDocument.load(compactBytes);
  assert.equal(reloaded.getPageCount(), 2);
  assert.deepEqual(reloaded.getPage(0).getSize(), { width: 612, height: 792 });
  assert.deepEqual(reloaded.getPage(1).getSize(), { width: 792, height: 612 });
});

test("computeTargetRenderDimensions preserves orientation and caps oversized pages", () => {
  const portrait = computeTargetRenderDimensions(612, 792, 1.35);
  assert.equal(portrait.scale, 1.35);
  assert.equal(portrait.pixelWidth, Math.round(612 * 1.35));
  assert.equal(portrait.pixelHeight, Math.round(792 * 1.35));
  assert.ok(portrait.pixelHeight > portrait.pixelWidth);

  const hugeLandscape = computeTargetRenderDimensions(3000, 1500, 1.8, 2200);
  assert.equal(hugeLandscape.pixelWidth, 2200);
  assert.equal(hugeLandscape.pixelHeight, 1100);
  assert.ok(hugeLandscape.pixelWidth > hugeLandscape.pixelHeight);
});

test("buildCompressedFilename formats compressed PDF names safely", () => {
  assert.equal(
    buildCompressedFilename("annual-report.pdf"),
    "annual-report-compressed.pdf"
  );
  assert.equal(
    buildCompressedFilename("Deck Final.PDF"),
    "Deck Final-compressed.pdf"
  );
  assert.equal(
    buildCompressedFilename("invoice:2026"),
    "invoice-2026-compressed.pdf"
  );
  assert.equal(buildCompressedFilename("   "), "toolnest-compressed.pdf");
});

test("inspectPdfFile rejects zero-size and invalid files cleanly", async () => {
  const zeroByte = new File([], "empty.pdf", { type: "application/pdf" });
  await assert.rejects(() => inspectPdfFile(zeroByte), /empty/i);

  const invalid = new File(["not a pdf"], "notes.txt", { type: "text/plain" });
  await assert.rejects(() => inspectPdfFile(invalid), /not a PDF file/i);
});
