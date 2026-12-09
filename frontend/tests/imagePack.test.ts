import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import {
  createImagePackZip,
  defaultPackSettings,
  packOutputPath,
  packPlacement,
  validatePackSettings,
} from "../lib/imagePack.ts";

test("contain preserves the full source and cover fills a centered crop", () => {
  assert.deepEqual(
    packPlacement(
      { width: 1200, height: 600 },
      { width: 600, height: 600 },
      "contain"
    ),
    { sx: 0, sy: 0, sw: 1200, sh: 600, dx: 0, dy: 150, dw: 600, dh: 300 }
  );
  assert.deepEqual(
    packPlacement(
      { width: 1200, height: 600 },
      { width: 600, height: 600 },
      "cover"
    ),
    { sx: 300, sy: 0, sw: 600, sh: 600, dx: 0, dy: 0, dw: 600, dh: 600 }
  );
  assert.throws(
    () =>
      packPlacement(
        { width: 0, height: 2 },
        { width: 50, height: 50 },
        "contain"
      ),
    /positive/
  );
});

test("recipes reject corrupt, excessive, unsafe or unsupported settings", () => {
  const valid = defaultPackSettings();
  assert.deepEqual(validatePackSettings(valid), valid);

  const invalidCases = [
    null,
    { ...valid, version: 2 },
    { ...valid, sizes: [] },
    { ...valid, sizes: [...valid.sizes, valid.sizes[0]] },
    { ...valid, sizes: [{ ...valid.sizes[0], id: "../../outside" }] },
    { ...valid, sizes: [{ ...valid.sizes[0], width: 5000 }] },
    { ...valid, sizes: [{ ...valid.sizes[0], height: NaN }] },
    { ...valid, format: "image/svg+xml" },
    { ...valid, quality: Infinity },
    { ...valid, background: "red" },
    { ...valid, watermark: "a".repeat(81) },
  ];

  for (const invalid of invalidCases) {
    assert.throws(() => validatePackSettings(invalid));
  }
  assert.equal(
    "files" in validatePackSettings({ ...valid, files: ["private.png"] }),
    false
  );
});

test("output paths cannot escape folders and colliding source names stay unique", () => {
  const settings = { ...defaultPackSettings(), prefix: "../../Summer sale" };
  const first = packOutputPath("../../product.png", 0, settings.sizes[0], settings);
  const second = packOutputPath(
    "../../product.png",
    1,
    settings.sizes[0],
    settings
  );

  assert.equal(first, "product/summer-sale-01-product-1200x1200.jpg");
  assert.notEqual(first, second);
  assert.equal(first.includes(".."), false);
});

test("ZIP includes output bytes and a quoted CSV report with formula neutralization", async () => {
  const zipBlob = await createImagePackZip([
    {
      path: "product/image.png",
      sourceName: '=HYPERLINK("bad")\n.png',
      width: 600,
      height: 600,
      upscaled: false,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
    },
  ]);

  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  assert.deepEqual(
    [...(await zip.file("product/image.png")!.async("uint8array"))],
    [1, 2, 3]
  );

  const csv = await zip.file("export-report.csv")!.async("string");
  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")\n.png"'));
  assert.ok(csv.includes('"600","600","3","false"'));
  await assert.rejects(() => createImagePackZip([]), /Generate images/);
});
