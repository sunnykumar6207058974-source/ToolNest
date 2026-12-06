import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import {
  MAX_IMAGE_FILE_SIZE_BYTES,
  QUALITY_STOPS,
  TARGET_SIZE_PRESETS,
  TARGET_SIZE_PRESETS_KB,
  buildCompressedImageFilename,
  computeBoundedDimensions,
  createCompressedZipBlob,
  deduplicateFilename,
  formatTargetSizeLabel,
  hasValidImageHeader,
  isSupportedImageFile,
  normalizeImageMimeType,
  parseTargetSizeInput,
  resolveOutputMimeType,
  searchTargetSizeCandidate,
  validateImageFileMetadata,
} from "../lib/imageCompress.ts";
import { computeCompressionMetrics } from "../lib/pdfCompress.ts";

function makeHeaderBuffer(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

test("supports JPG, JPEG, PNG, and WebP formats and rejects unsupported types", () => {
  assert.equal(
    normalizeImageMimeType({ name: "photo.jpg", type: "image/jpeg" }),
    "image/jpeg"
  );
  assert.equal(
    normalizeImageMimeType({ name: "photo.JPEG", type: "" }),
    "image/jpeg"
  );
  assert.equal(
    normalizeImageMimeType({ name: "logo.png", type: "image/png" }),
    "image/png"
  );
  assert.equal(
    normalizeImageMimeType({ name: "hero.webp", type: "image/webp" }),
    "image/webp"
  );
  assert.equal(
    isSupportedImageFile({ name: "vector.svg", type: "image/svg+xml" }),
    false
  );
  assert.equal(
    isSupportedImageFile({ name: "notes.txt", type: "text/plain" }),
    false
  );
});

test("validates JPEG, PNG, and WebP magic-byte headers and rejects spoofed files", () => {
  const jpegHeader = makeHeaderBuffer([
    0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1,
  ]);
  const pngHeader = makeHeaderBuffer([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
  ]);
  const webpHeader = makeHeaderBuffer([
    0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  const textHeader = new TextEncoder().encode("not an image file").buffer;

  assert.equal(hasValidImageHeader(jpegHeader, "image/jpeg"), true);
  assert.equal(hasValidImageHeader(pngHeader, "image/png"), true);
  assert.equal(hasValidImageHeader(webpHeader, "image/webp"), true);

  // Spoofed headers must fail
  assert.equal(hasValidImageHeader(pngHeader, "image/jpeg"), false);
  assert.equal(hasValidImageHeader(textHeader, "image/png"), false);
  assert.equal(hasValidImageHeader(textHeader, "image/webp"), false);
});

test("rejects empty, oversized, and unsupported image metadata", () => {
  assert.throws(
    () =>
      validateImageFileMetadata({
        name: "empty.jpg",
        type: "image/jpeg",
        size: 0,
      }),
    /empty/i
  );

  assert.throws(
    () =>
      validateImageFileMetadata({
        name: "huge.png",
        type: "image/png",
        size: MAX_IMAGE_FILE_SIZE_BYTES + 1,
      }),
    /exceeds/i
  );

  assert.throws(
    () =>
      validateImageFileMetadata({
        name: "anim.gif",
        type: "image/gif",
        size: 1024,
      }),
    /not a supported image/i
  );
});

test("exposes expected quality stops and output format resolution", () => {
  assert.deepEqual([...QUALITY_STOPS], [30, 50, 70, 80, 90, 100]);

  assert.equal(resolveOutputMimeType("image/png", "original"), "image/png");
  assert.equal(resolveOutputMimeType("image/jpeg", "original"), "image/jpeg");
  assert.equal(resolveOutputMimeType("image/webp", "original"), "image/webp");
  assert.equal(resolveOutputMimeType("image/png", "image/jpeg"), "image/jpeg");
  assert.equal(resolveOutputMimeType("image/png", "image/webp"), "image/webp");
});

test("computeBoundedDimensions preserves dimensions by default and resizes proportionally without upscaling", () => {
  const untouched = computeBoundedDimensions(2400, 1600);
  assert.deepEqual(untouched, {
    width: 2400,
    height: 1600,
    resized: false,
    maxWidthOrHeight: undefined,
  });

  const noUpscale = computeBoundedDimensions(800, 600, 1920, 1080);
  assert.deepEqual(noUpscale, {
    width: 800,
    height: 600,
    resized: false,
    maxWidthOrHeight: undefined,
  });

  const widthBound = computeBoundedDimensions(2400, 1200, 1200, undefined);
  assert.deepEqual(widthBound, {
    width: 1200,
    height: 600,
    resized: true,
    maxWidthOrHeight: 1200,
  });

  const heightBound = computeBoundedDimensions(2000, 2000, 1600, 1000);
  assert.deepEqual(heightBound, {
    width: 1000,
    height: 1000,
    resized: true,
    maxWidthOrHeight: 1000,
  });
});

test("formats compressed filenames and deduplicates batch ZIP entries", () => {
  assert.equal(
    buildCompressedImageFilename("portrait.png", "image/png"),
    "portrait-compressed.png"
  );
  assert.equal(
    buildCompressedImageFilename("portrait.png", "image/jpeg"),
    "portrait-compressed.jpg"
  );
  assert.equal(
    buildCompressedImageFilename("cover.jpeg", "image/webp"),
    "cover-compressed.webp"
  );

  const used = new Set<string>();
  assert.equal(deduplicateFilename("photo.jpg", used), "photo.jpg");
  assert.equal(deduplicateFilename("photo.jpg", used), "photo (2).jpg");
  assert.equal(deduplicateFilename("photo.jpg", used), "photo (3).jpg");
});

test("createCompressedZipBlob packages multiple images cleanly into a readable ZIP archive", async () => {
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 4, 5, 6]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 7, 8, 9]);

  const zipBlob = await createCompressedZipBlob([
    { filename: "photo-compressed.jpg", blob: new Blob([jpgBytes]) },
    { filename: "logo-compressed.png", blob: new Blob([pngBytes]) },
    { filename: "logo-compressed.png", blob: new Blob([webpBytes]) },
  ]);

  assert.ok(zipBlob.size > 0);
  const loadedZip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const names = Object.keys(loadedZip.files).sort();

  assert.deepEqual(names, [
    "logo-compressed (2).png",
    "logo-compressed.png",
    "photo-compressed.jpg",
  ]);

  const extractedJpg = await loadedZip
    .file("photo-compressed.jpg")!
    .async("uint8array");
  assert.deepEqual(Array.from(extractedJpg), Array.from(jpgBytes));
});

function makeSizedEncoder({
  baseBytes,
  startWidth,
  startHeight,
  mimeType,
  qualityExponent = 1.6,
  minFloorBytes = 8_000,
}: {
  baseBytes: number;
  startWidth: number;
  startHeight: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  qualityExponent?: number;
  minFloorBytes?: number;
}) {
  const startPixels = startWidth * startHeight;
  return async (width: number, height: number, quality: number): Promise<Blob> => {
    const areaRatio = (width * height) / startPixels;
    const effectiveFactor =
      mimeType === "image/png"
        ? Math.max(0.45, 0.55 + quality * 0.45)
        : Math.pow(quality, qualityExponent);
    const estimatedBytes = Math.max(
      minFloorBytes,
      Math.round(baseBytes * areaRatio * effectiveFactor)
    );
    return new Blob([new Uint8Array(estimatedBytes)], { type: mimeType });
  };
}

test("exposes all 10 target size presets across KB and MB", () => {
  assert.deepEqual(
    TARGET_SIZE_PRESETS.map((preset) => preset.label),
    [
      "20 KB",
      "40 KB",
      "50 KB",
      "80 KB",
      "100 KB",
      "150 KB",
      "200 KB",
      "300 KB",
      "500 KB",
      "1 MB",
    ]
  );
  assert.deepEqual(
    [...TARGET_SIZE_PRESETS_KB],
    [20, 40, 50, 80, 100, 150, 200, 300, 500, 1024]
  );
});

test("parses arbitrary custom target sizes in KB and MB and rejects invalid inputs", () => {
  assert.equal(formatTargetSizeLabel(1.5, "MB"), "1.5 MB");
  assert.equal(formatTargetSizeLabel(35, "KB"), "35 KB");

  assert.deepEqual(parseTargetSizeInput("35", "KB"), {
    value: 35,
    unit: "KB",
    bytes: 35 * 1024,
    label: "35 KB",
  });
  assert.deepEqual(parseTargetSizeInput("75", "KB"), {
    value: 75,
    unit: "KB",
    bytes: 75 * 1024,
    label: "75 KB",
  });
  assert.deepEqual(parseTargetSizeInput("120", "KB"), {
    value: 120,
    unit: "KB",
    bytes: 120 * 1024,
    label: "120 KB",
  });
  assert.deepEqual(parseTargetSizeInput("250", "KB"), {
    value: 250,
    unit: "KB",
    bytes: 250 * 1024,
    label: "250 KB",
  });
  assert.deepEqual(parseTargetSizeInput("1", "MB"), {
    value: 1,
    unit: "MB",
    bytes: 1024 * 1024,
    label: "1 MB",
  });
  assert.deepEqual(parseTargetSizeInput(" 2 ", "MB"), {
    value: 2,
    unit: "MB",
    bytes: 2 * 1024 * 1024,
    label: "2 MB",
  });
  assert.deepEqual(parseTargetSizeInput("1.5", "MB"), {
    value: 1.5,
    unit: "MB",
    bytes: Math.round(1.5 * 1024 * 1024),
    label: "1.5 MB",
  });

  // Invalid values
  assert.equal(parseTargetSizeInput("", "KB"), null);
  assert.equal(parseTargetSizeInput("0", "KB"), null);
  assert.equal(parseTargetSizeInput("-25", "KB"), null);
  assert.equal(parseTargetSizeInput("abc", "MB"), null);
  assert.equal(parseTargetSizeInput("0.5", "KB"), null); // < 1024 bytes
  assert.equal(parseTargetSizeInput("150", "MB"), null); // > 100 MB
});

test("compresses 1 MB JPEG image to 50 KB target using quality + dimension search", async () => {
  const oneMb = 1_048_576;
  const targetBytes = 50 * 1024;
  const outcome = await searchTargetSizeCandidate({
    startWidth: 2400,
    startHeight: 1600,
    targetBytes,
    targetMime: "image/jpeg",
    encodeAttempt: makeSizedEncoder({
      baseBytes: oneMb,
      startWidth: 2400,
      startHeight: 1600,
      mimeType: "image/jpeg",
    }),
  });

  assert.equal(outcome.targetReached, true);
  assert.ok(outcome.bestCandidate.blob.size <= targetBytes);
  const metrics = computeCompressionMetrics(
    oneMb,
    outcome.bestCandidate.blob.size
  );
  assert.equal(metrics.isSmaller, true);
  assert.ok(metrics.reductionPercent > 95);
});

test("compresses 2 MB image to 80 KB target and 500 KB image to 100 KB target", async () => {
  const twoMb = 2 * 1024 * 1024;
  const target80 = 80 * 1024;
  const res2Mb = await searchTargetSizeCandidate({
    startWidth: 3000,
    startHeight: 2000,
    targetBytes: target80,
    targetMime: "image/webp",
    encodeAttempt: makeSizedEncoder({
      baseBytes: twoMb,
      startWidth: 3000,
      startHeight: 2000,
      mimeType: "image/webp",
    }),
  });

  assert.equal(res2Mb.targetReached, true);
  assert.ok(res2Mb.bestCandidate.blob.size <= target80);

  const fiveHundredKb = 500 * 1024;
  const target100 = 100 * 1024;
  const res500Kb = await searchTargetSizeCandidate({
    startWidth: 1600,
    startHeight: 1200,
    targetBytes: target100,
    targetMime: "image/jpeg",
    encodeAttempt: makeSizedEncoder({
      baseBytes: fiveHundredKb,
      startWidth: 1600,
      startHeight: 1200,
      mimeType: "image/jpeg",
    }),
  });

  assert.equal(res500Kb.targetReached, true);
  assert.ok(res500Kb.bestCandidate.blob.size <= target100);
  // Quality search at full resolution (1600x1200) should suffice for 500 KB -> 100 KB
  assert.equal(res500Kb.bestCandidate.width, 1600);
  assert.equal(res500Kb.bestCandidate.height, 1200);
});

test("handles transparent PNG and impossible/very-small target sizes honestly", async () => {
  // PNG retaining PNG format cannot reach an impossibly small 10 KB target
  const pngOriginalSize = 900 * 1024;
  const impossiblePng = await searchTargetSizeCandidate({
    startWidth: 1200,
    startHeight: 900,
    targetBytes: 10 * 1024,
    targetMime: "image/png",
    encodeAttempt: makeSizedEncoder({
      baseBytes: pngOriginalSize,
      startWidth: 1200,
      startHeight: 900,
      mimeType: "image/png",
      minFloorBytes: 42_000,
    }),
  });

  assert.equal(impossiblePng.targetReached, false);
  assert.ok(impossiblePng.bestCandidate.blob.size > 10 * 1024);
  assert.ok(impossiblePng.bestCandidate.width >= 160);

  // Same dimensions targeting a tiny 20 KB JPEG when floor is 25 KB
  const impossibleJpg = await searchTargetSizeCandidate({
    startWidth: 1200,
    startHeight: 900,
    targetBytes: 20 * 1024,
    targetMime: "image/jpeg",
    encodeAttempt: makeSizedEncoder({
      baseBytes: 1_500_000,
      startWidth: 1200,
      startHeight: 900,
      mimeType: "image/jpeg",
      minFloorBytes: 25_000,
    }),
  });

  assert.equal(impossibleJpg.targetReached, false);
  assert.ok(impossibleJpg.attemptsUsed > 0);
});

test("supports batch target-size compression and ZIP export across JPG, PNG, and WebP", async () => {
  const inputs = [
    { name: "photo.jpg", mime: "image/jpeg" as const, bytes: 1_048_576, targetKb: 80 },
    { name: "graphic.png", mime: "image/png" as const, bytes: 320_000, targetKb: 80 },
    { name: "banner.webp", mime: "image/webp" as const, bytes: 600_000, targetKb: 80 },
  ];

  const zipEntries: Array<{ filename: string; blob: Blob }> = [];
  for (const item of inputs) {
    const outcome = await searchTargetSizeCandidate({
      startWidth: 1600,
      startHeight: 1200,
      targetBytes: item.targetKb * 1024,
      targetMime: item.mime,
      encodeAttempt: makeSizedEncoder({
        baseBytes: item.bytes,
        startWidth: 1600,
        startHeight: 1200,
        mimeType: item.mime,
        minFloorBytes: 18_000,
      }),
    });

    assert.equal(outcome.targetReached, true);
    zipEntries.push({
      filename: buildCompressedImageFilename(item.name, item.mime),
      blob: outcome.bestCandidate.blob,
    });
  }

  const zipBlob = await createCompressedZipBlob(zipEntries);
  const loaded = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  assert.deepEqual(Object.keys(loaded.files).sort(), [
    "banner-compressed.webp",
    "graphic-compressed.png",
    "photo-compressed.jpg",
  ]);
});

test("supports 10 MB and 15 MB+ images under custom KB/MB maximum limits while preserving aspect ratio", async () => {
  assert.equal(
    validateImageFileMetadata({
      name: "large-dslr.jpg",
      type: "image/jpeg",
      size: 15 * 1024 * 1024,
    }),
    "image/jpeg"
  );

  // 10 MB photo (4096 x 3072, 4:3) targeting custom 250 KB max limit
  const tenMb = 10 * 1024 * 1024;
  const target250Kb = parseTargetSizeInput("250", "KB")!;
  const res10MbTo250Kb = await searchTargetSizeCandidate({
    startWidth: 4096,
    startHeight: 3072,
    targetBytes: target250Kb.bytes,
    targetMime: "image/jpeg",
    encodeAttempt: makeSizedEncoder({
      baseBytes: tenMb,
      startWidth: 4096,
      startHeight: 3072,
      mimeType: "image/jpeg",
    }),
  });

  assert.equal(res10MbTo250Kb.targetReached, true);
  assert.ok(res10MbTo250Kb.bestCandidate.blob.size <= target250Kb.bytes);
  const ratio10 =
    res10MbTo250Kb.bestCandidate.width / res10MbTo250Kb.bestCandidate.height;
  assert.ok(Math.abs(ratio10 - 4096 / 3072) < 0.02);

  // 15 MB photo (4096 x 2731, ~3:2) targeting custom 2 MB max limit and custom 120 KB limit
  const fifteenMb = 15 * 1024 * 1024;
  const target2Mb = parseTargetSizeInput("2", "MB")!;
  const res15MbTo2Mb = await searchTargetSizeCandidate({
    startWidth: 4096,
    startHeight: 2731,
    targetBytes: target2Mb.bytes,
    targetMime: "image/webp",
    encodeAttempt: makeSizedEncoder({
      baseBytes: fifteenMb,
      startWidth: 4096,
      startHeight: 2731,
      mimeType: "image/webp",
    }),
  });

  assert.equal(res15MbTo2Mb.targetReached, true);
  assert.ok(res15MbTo2Mb.bestCandidate.blob.size <= target2Mb.bytes);
  assert.equal(res15MbTo2Mb.bestCandidate.width, 4096);
  assert.equal(res15MbTo2Mb.bestCandidate.height, 2731);

  const target120Kb = parseTargetSizeInput("120", "KB")!;
  const res15MbTo120Kb = await searchTargetSizeCandidate({
    startWidth: 4096,
    startHeight: 2731,
    targetBytes: target120Kb.bytes,
    targetMime: "image/jpeg",
    encodeAttempt: makeSizedEncoder({
      baseBytes: fifteenMb,
      startWidth: 4096,
      startHeight: 2731,
      mimeType: "image/jpeg",
    }),
  });

  assert.equal(res15MbTo120Kb.targetReached, true);
  assert.ok(res15MbTo120Kb.bestCandidate.blob.size <= target120Kb.bytes);
  const ratio15 =
    res15MbTo120Kb.bestCandidate.width / res15MbTo120Kb.bestCandidate.height;
  assert.ok(Math.abs(ratio15 - 4096 / 2731) < 0.02);
});
