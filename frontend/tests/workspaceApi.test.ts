import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeReturnTo } from "../lib/api.ts";
import {
  describeHistoryEntry,
  describePresetSummary,
  parseImageCompressorPresetSettings,
  parseImageResizerPresetSettings,
} from "../lib/workspaceApi.ts";

test("sanitizeReturnTo accepts safe internal routes and blocks open redirects", () => {
  assert.equal(sanitizeReturnTo("/dashboard"), "/dashboard");
  assert.equal(sanitizeReturnTo("/tools/image-resizer?preset=123"), "/tools/image-resizer?preset=123");
  assert.equal(sanitizeReturnTo("//evil.example/phish"), "/dashboard");
  assert.equal(sanitizeReturnTo("https://evil.example"), "/dashboard");
  assert.equal(sanitizeReturnTo("/\\evil.example"), "/dashboard");
  assert.equal(sanitizeReturnTo("/login"), "/dashboard");
  assert.equal(sanitizeReturnTo("/signup"), "/dashboard");
  assert.equal(sanitizeReturnTo(null, "/tools"), "/tools");
});

test("validates versioned image-compressor and image-resizer preset settings schemas", () => {
  const validCompress = parseImageCompressorPresetSettings({
    mode: "target-size",
    quality: 80,
    targetSizeValue: 1.5,
    targetSizeUnit: "MB",
    outputFormat: "image/webp",
    maxWidth: 1920,
    maxHeight: null,
  });
  assert.ok(validCompress);
  assert.equal(validCompress.targetSizeUnit, "MB");

  assert.equal(
    parseImageCompressorPresetSettings({
      mode: "target-size",
      quality: 99,
      targetSizeValue: 100,
      targetSizeUnit: "KB",
      outputFormat: "original",
    }),
    null
  );

  const validResize = parseImageResizerPresetSettings({
    method: "preset",
    width: 1080,
    height: 1080,
    lockAspectRatio: false,
    aspectAnchor: "width",
    fitMode: "cover",
    percentage: null,
    presetId: "instagram-square",
    outputFormat: "image/jpeg",
    jpegBackgroundColor: "#f2ece0",
  });
  assert.ok(validResize);
  assert.equal(validResize.jpegBackgroundColor, "#F2ECE0");
  assert.equal(validResize.targetSizeBytes, undefined);
  const limitedResize = { ...validResize, targetSizeBytes: 100 * 1024 };
  assert.equal(parseImageResizerPresetSettings(limitedResize)?.targetSizeBytes, 100 * 1024);
  for (const targetSizeBytes of [0, -1, 10.5, 101 * 1024 * 1024, "100", NaN]) {
    assert.equal(parseImageResizerPresetSettings({ ...validResize, targetSizeBytes }), null);
  }

  assert.equal(
    parseImageResizerPresetSettings({
      method: "dimensions",
      width: 20000,
      height: 500,
      lockAspectRatio: false,
      outputFormat: "original",
    }),
    null
  );
});

test("formats preset and workspace history descriptions without sensitive fields", () => {
  const summary = describePresetSummary({
    id: "p1",
    toolId: "image-compressor",
    name: "Avatar limit",
    schemaVersion: 1,
    settings: {
      mode: "target-size",
      quality: 80,
      targetSizeValue: 75,
      targetSizeUnit: "KB",
      outputFormat: "image/webp",
      maxWidth: null,
      maxHeight: null,
    },
    lastUsedAt: null,
    useCount: 0,
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  });
  assert.equal(summary, "Max 75 KB · WEBP");

  const histLabel = describeHistoryEntry({
    id: "h1",
    toolId: "word-counter",
    action: "export-txt",
    itemCount: 1,
    summary: { wordCount: 420, characterCount: 2500, readingWpm: 200 },
    presetId: null,
    presetName: null,
    createdAt: "2026-12-02T00:00:00.000Z",
  });
  assert.equal(histLabel, "420 words · 2500 chars (200 WPM)");
});
