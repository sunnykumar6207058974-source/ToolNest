import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  MAX_FILE_SIZE_BYTES,
  formatBytes,
  inspectPdfFile,
  mergePdfFiles,
  normalizePdfFilename,
  reorderItems,
} from "../lib/pdfMerge.ts";

async function makePdfFile(
  name: string,
  pageSizes: Array<[number, number]>
): Promise<File> {
  const doc = await PDFDocument.create();
  for (const [width, height] of pageSizes) {
    doc.addPage([width, height]);
  }
  const bytes = await doc.save();
  const copy = new Uint8Array(bytes);
  return new File([copy.buffer], name, { type: "application/pdf" });
}

test("inspects valid PDFs and returns accurate page counts", async () => {
  const fileA = await makePdfFile("first.pdf", [[200, 300]]);
  const fileB = await makePdfFile("second.pdf", [
    [400, 500],
    [420, 520],
  ]);

  const infoA = await inspectPdfFile(fileA);
  const infoB = await inspectPdfFile(fileB);

  assert.equal(infoA.pageCount, 1);
  assert.equal(infoB.pageCount, 2);
});

test("merges two PDFs and produces a valid combined PDF", async () => {
  const fileA = await makePdfFile("doc-a.pdf", [[210, 297]]);
  const fileB = await makePdfFile("doc-b.pdf", [
    [300, 400],
    [350, 450],
  ]);

  const result = await mergePdfFiles([
    { file: fileA, name: fileA.name },
    { file: fileB, name: fileB.name },
  ]);

  assert.equal(result.totalPages, 3);
  assert.equal(result.blob.type, "application/pdf");
  assert.ok(result.sizeBytes > 0);

  const reloaded = await PDFDocument.load(result.bytes);
  assert.equal(reloaded.getPageCount(), 3);
  assert.deepEqual(reloaded.getPage(0).getSize(), { width: 210, height: 297 });
  assert.deepEqual(reloaded.getPage(1).getSize(), { width: 300, height: 400 });
  assert.deepEqual(reloaded.getPage(2).getSize(), { width: 350, height: 450 });
});

test("merges multiple PDFs and preserves reordered sequence", async () => {
  const file1 = await makePdfFile("one.pdf", [[100, 100]]);
  const file2 = await makePdfFile("two.pdf", [[200, 200]]);
  const file3 = await makePdfFile("three.pdf", [[300, 300]]);

  const initial = [
    { file: file1, name: file1.name },
    { file: file2, name: file2.name },
    { file: file3, name: file3.name },
  ];

  // Move third document to first position, and remove the middle item
  const reordered = reorderItems(initial, 2, 0);
  assert.deepEqual(
    reordered.map((item) => item.name),
    ["three.pdf", "one.pdf", "two.pdf"]
  );

  const mergedReordered = await mergePdfFiles(reordered);
  const reloadedReordered = await PDFDocument.load(mergedReordered.bytes);
  assert.equal(reloadedReordered.getPageCount(), 3);
  assert.deepEqual(reloadedReordered.getPage(0).getSize(), {
    width: 300,
    height: 300,
  });
  assert.deepEqual(reloadedReordered.getPage(1).getSize(), {
    width: 100,
    height: 100,
  });
  assert.deepEqual(reloadedReordered.getPage(2).getSize(), {
    width: 200,
    height: 200,
  });

  // Remove one document ("one.pdf") and merge remaining 2
  const afterRemove = reordered.filter((item) => item.name !== "one.pdf");
  const mergedAfterRemove = await mergePdfFiles(afterRemove);
  const reloadedAfterRemove = await PDFDocument.load(mergedAfterRemove.bytes);
  assert.equal(reloadedAfterRemove.getPageCount(), 2);
  assert.deepEqual(reloadedAfterRemove.getPage(0).getSize(), {
    width: 300,
    height: 300,
  });
  assert.deepEqual(reloadedAfterRemove.getPage(1).getSize(), {
    width: 200,
    height: 200,
  });
});

test("rejects fewer than two PDFs when merging (empty or single)", async () => {
  const onlyOne = await makePdfFile("single.pdf", [[200, 200]]);

  await assert.rejects(() => mergePdfFiles([]), /at least two valid PDF/i);
  await assert.rejects(
    () => mergePdfFiles([{ file: onlyOne, name: onlyOne.name }]),
    /at least two valid PDF/i
  );
});

test("rejects non-PDF, empty, fake-header, corrupted, and oversized files", async () => {
  const pngFile = new File([new Uint8Array([137, 80, 78, 71])], "image.png", {
    type: "image/png",
  });
  await assert.rejects(() => inspectPdfFile(pngFile), /not a PDF file/i);

  const emptyPdf = new File([], "empty.pdf", { type: "application/pdf" });
  await assert.rejects(() => inspectPdfFile(emptyPdf), /empty/i);

  const fakePdf = new File(["plain text masquerading as pdf"], "fake.pdf", {
    type: "application/pdf",
  });
  await assert.rejects(() => inspectPdfFile(fakePdf), /valid PDF document/i);

  const corruptPdf = new File(["%PDF-1.7\ncorrupted-body"], "corrupt.pdf", {
    type: "application/pdf",
  });
  await assert.rejects(
    () => inspectPdfFile(corruptPdf),
    /password-protected or corrupted/i
  );

  const oversizedLike = {
    name: "huge.pdf",
    type: "application/pdf",
    size: MAX_FILE_SIZE_BYTES + 1,
  } as File;
  await assert.rejects(() => inspectPdfFile(oversizedLike), /exceeds the/i);
});

test("normalizes filenames and formats byte sizes cleanly", () => {
  assert.equal(normalizePdfFilename("  quarterly/report "), "quarterly-report.pdf");
  assert.equal(normalizePdfFilename("merged.PDF"), "merged.PDF");
  assert.equal(normalizePdfFilename(""), "toolnest-merged.pdf");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.00 MB");
});
