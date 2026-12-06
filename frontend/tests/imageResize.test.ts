import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import {
  DEFAULT_JPEG_BACKGROUND,
  PERCENTAGE_PRESETS,
  RESIZE_DIMENSION_PRESETS,
  buildResizedImageFilename,
  calculateLinkedDimension,
  computeCoverSourceRect,
  computeSizeDelta,
  createResizedZipBlob,
  normalizeHexColor,
  parsePositiveIntegerInput,
  parsePositiveNumberInput,
  resolveResizeMimeType,
  resolveResizePlan,
} from "../lib/imageResize.ts";

test("exposes required percentage presets and social/video dimension presets", () => {
  assert.deepEqual([...PERCENTAGE_PRESETS], [25, 50, 75, 100, 150, 200]);

  const byLabel = Object.fromEntries(
    RESIZE_DIMENSION_PRESETS.map((preset) => [
      preset.label,
      { width: preset.width, height: preset.height },
    ])
  );

  assert.deepEqual(byLabel["Instagram Square"], { width: 1080, height: 1080 });
  assert.deepEqual(byLabel["Instagram Portrait"], { width: 1080, height: 1350 });
  assert.deepEqual(byLabel["Instagram Story"], { width: 1080, height: 1920 });
  assert.deepEqual(byLabel["YouTube Thumbnail"], { width: 1280, height: 720 });
  assert.deepEqual(byLabel["HD"], { width: 1920, height: 1080 });
  assert.deepEqual(byLabel["Full HD"], { width: 1920, height: 1080 });
});

test("calculates proportional dimensions accurately when aspect ratio is locked", () => {
  const fromWidth = calculateLinkedDimension({
    changedAxis: "width",
    value: 960,
    originalWidth: 1920,
    originalHeight: 1080,
  });
  assert.deepEqual(fromWidth, { width: 960, height: 540 });

  const fromHeight = calculateLinkedDimension({
    changedAxis: "height",
    value: 1080,
    originalWidth: 4000,
    originalHeight: 3000,
  });
  assert.deepEqual(fromHeight, { width: 1440, height: 1080 });

  assert.equal(
    calculateLinkedDimension({
      changedAxis: "width",
      value: 0,
      originalWidth: 1200,
      originalHeight: 800,
    }),
    null
  );
});

test("resolves locked custom dimensions per image across multi-aspect batches", () => {
  const landscape = resolveResizePlan(
    { width: 2000, height: 1000 },
    {
      method: "dimensions",
      width: 1000,
      height: 500,
      lockAspectRatio: true,
      aspectAnchor: "width",
      outputFormat: "original",
    }
  );
  assert.equal(landscape.width, 1000);
  assert.equal(landscape.height, 500);
  assert.equal(landscape.resized, true);

  // Square image in the same batch scales proportionally to 1000x1000 without distortion
  const square = resolveResizePlan(
    { width: 1500, height: 1500 },
    {
      method: "dimensions",
      width: 1000,
      height: 500,
      lockAspectRatio: true,
      aspectAnchor: "width",
      outputFormat: "original",
    }
  );
  assert.equal(square.width, 1000);
  assert.equal(square.height, 1000);

  // Height-anchored batch preserves target height for every uploaded image
  const heightAnchored = resolveResizePlan(
    { width: 1600, height: 800 },
    {
      method: "dimensions",
      width: 500,
      height: 400,
      lockAspectRatio: true,
      aspectAnchor: "height",
      outputFormat: "original",
    }
  );
  assert.equal(heightAnchored.width, 800);
  assert.equal(heightAnchored.height, 400);
});

test("supports unlocked custom dimensions, preset exact dimensions, and center cover cropping", () => {
  const unlockedExact = resolveResizePlan(
    { width: 2000, height: 1000 },
    {
      method: "dimensions",
      width: 1080,
      height: 1080,
      lockAspectRatio: false,
      fitMode: "exact",
      outputFormat: "image/jpeg",
    }
  );
  assert.equal(unlockedExact.width, 1080);
  assert.equal(unlockedExact.height, 1080);
  assert.deepEqual(unlockedExact.sourceRect, {
    sx: 0,
    sy: 0,
    sw: 2000,
    sh: 1000,
  });

  // Cover crop on 2000x1000 -> 1080x1080 centers horizontally on a 1000x1000 square
  const presetCover = resolveResizePlan(
    { width: 2000, height: 1000 },
    {
      method: "preset",
      width: 1080,
      height: 1080,
      lockAspectRatio: false,
      fitMode: "cover",
      outputFormat: "original",
    }
  );
  assert.equal(presetCover.width, 1080);
  assert.equal(presetCover.height, 1080);
  assert.deepEqual(presetCover.sourceRect, {
    sx: 500,
    sy: 0,
    sw: 1000,
    sh: 1000,
  });

  // Portrait crop on 1000x2000 -> 1000x1000 centers vertically
  const tallCover = computeCoverSourceRect(1000, 2000, 1080, 1080);
  assert.deepEqual(tallCover, { sx: 0, sy: 500, sw: 1000, sh: 1000 });
});

test("handles percentage downscaling and upscaling plus invalid dimension guards", () => {
  const half = resolveResizePlan(
    { width: 1600, height: 900 },
    {
      method: "percentage",
      percentage: 50,
      lockAspectRatio: true,
      outputFormat: "original",
    }
  );
  assert.equal(half.width, 800);
  assert.equal(half.height, 450);

  const customPct = resolveResizePlan(
    { width: 1000, height: 600 },
    {
      method: "percentage",
      percentage: 150,
      lockAspectRatio: true,
      outputFormat: "image/webp",
    }
  );
  assert.equal(customPct.width, 1500);
  assert.equal(customPct.height, 900);

  assert.throws(
    () =>
      resolveResizePlan(
        { width: 1200, height: 800 },
        {
          method: "dimensions",
          width: 0,
          height: 800,
          lockAspectRatio: false,
          outputFormat: "original",
        }
      ),
    /whole numbers/i
  );

  assert.throws(
    () =>
      resolveResizePlan(
        { width: 1200, height: 800 },
        {
          method: "dimensions",
          width: 15000,
          height: 800,
          lockAspectRatio: false,
          outputFormat: "original",
        }
      ),
    /cannot exceed/i
  );

  assert.throws(
    () =>
      resolveResizePlan(
        { width: 1200, height: 800 },
        {
          method: "percentage",
          percentage: 600,
          lockAspectRatio: true,
          outputFormat: "original",
        }
      ),
    /between 1% and 500%/i
  );
});

test("validates numeric inputs, JPEG background colors, output MIME resolution, and filenames", () => {
  assert.equal(parsePositiveIntegerInput("1080"), 1080);
  assert.equal(parsePositiveIntegerInput("12.5"), null);
  assert.equal(parsePositiveIntegerInput("0"), null);
  assert.equal(parsePositiveNumberInput("75.5"), 75.5);
  assert.equal(parsePositiveNumberInput("-10"), null);

  assert.equal(normalizeHexColor("#a56041"), "#A56041");
  assert.equal(normalizeHexColor("invalid"), DEFAULT_JPEG_BACKGROUND);

  assert.equal(resolveResizeMimeType("image/png", "original"), "image/png");
  assert.equal(resolveResizeMimeType("image/png", "image/jpeg"), "image/jpeg");
  assert.equal(resolveResizeMimeType("image/jpeg", "image/webp"), "image/webp");
  assert.equal(resolveResizeMimeType("image/webp", "image/png"), "image/png");

  assert.equal(
    buildResizedImageFilename("hero photo.png", "image/webp", {
      width: 1280,
      height: 720,
    }),
    "hero photo-1280x720.webp"
  );

  assert.deepEqual(computeSizeDelta(1000, 400), {
    deltaBytes: -600,
    absoluteDeltaBytes: 600,
    direction: "smaller",
    percentChange: 60,
  });
  assert.deepEqual(computeSizeDelta(1000, 1250), {
    deltaBytes: 250,
    absoluteDeltaBytes: 250,
    direction: "larger",
    percentChange: 25,
  });
});

test("packages multiple resized JPG, PNG, and WebP outputs into a ZIP archive", async () => {
  const zipBlob = await createResizedZipBlob([
    {
      filename: buildResizedImageFilename("cover.jpg", "image/jpeg", {
        width: 1280,
        height: 720,
      }),
      blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], {
        type: "image/jpeg",
      }),
    },
    {
      filename: buildResizedImageFilename("logo.png", "image/png", {
        width: 1080,
        height: 1080,
      }),
      blob: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
        type: "image/png",
      }),
    },
    {
      filename: buildResizedImageFilename("banner.webp", "image/webp", {
        width: 1920,
        height: 1080,
      }),
      blob: new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])], {
        type: "image/webp",
      }),
    },
  ]);

  const loaded = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  assert.deepEqual(Object.keys(loaded.files).sort(), [
    "banner-1920x1080.webp",
    "cover-1280x720.jpg",
    "logo-1080x1080.png",
  ]);
});
