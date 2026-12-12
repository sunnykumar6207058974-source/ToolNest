import fs from "node:fs";
import path from "node:path";
import { expect, test, type Download, type Page } from "@playwright/test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import {
  makeHeavyImagePdfBuffer,
  makePdfBuffer,
  makePngBuffer,
} from "./fixtures";

async function readDownloadBuffer(download: Download): Promise<Buffer> {
  const targetPath = await download.path();
  if (!targetPath) {
    throw new Error("Download path was empty.");
  }
  return fs.readFileSync(targetPath);
}

async function inspectImageDimensionsAndCornerPixel(
  page: Page,
  imageBytes: Buffer,
  mimeType: string
): Promise<{
  width: number;
  height: number;
  cornerPixel: [number, number, number, number];
}> {
  const base64 = imageBytes.toString("base64");
  return page.evaluate(
    async ({ b64, mime }) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        arr[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([arr], { type: mime });
      const url = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Decoded image failed to load."));
          el.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const pixel = ctx.getImageData(0, 0, 1, 1).data;
        return {
          width: img.naturalWidth,
          height: img.naturalHeight,
          cornerPixel: [pixel[0], pixel[1], pixel[2], pixel[3]] as [
            number,
            number,
            number,
            number,
          ],
        };
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    { b64: base64, mime: mimeType }
  );
}

test.describe("ToolNest Full-Stack E2E", () => {
  test("Public SEO metadata, private routes, pricing and guest tool access", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain("/tools/pdf-maker");
    expect(sitemapText).toContain("/tools/image-pack");
    expect(sitemapText).toContain("/tools/pdf-merger");
    expect(sitemapText).toContain("/tools/image-resizer");
    expect(sitemapText).toContain("/tools/word-counter");
    expect(sitemapText).not.toContain("/dashboard");
    expect(sitemapText).not.toContain("/login");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain("Disallow: /dashboard");
    expect(robotsText).toContain("Disallow: /login");

    await page.goto("/");
    const site = JSON.parse(await page.locator('script[type="application/ld+json"]').first().innerText());
    expect(site).toMatchObject({ "@type": "WebSite", name: "ToolNest" });
    expect(sitemapText).toContain("<loc>" + site.url + "</loc>");
    expect(robotsText).toContain("Sitemap: " + site.url + "sitemap.xml");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(new URL(site.url).origin);

    for (const privateRoute of ["/dashboard", "/login", "/signup", "/pro"]) {
      await page.goto(privateRoute);
      const robotsMeta = page.locator('meta[name="robots"]');
      await expect(robotsMeta).toHaveAttribute("content", /noindex/i);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }

    await page.goto("/pricing");
    await expect(page.getByText(/Razorpay Test Mode/)).toBeVisible();
    await expect(page.getByText(/Pay ₹100 once for 30 days without renewal/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Upgrade to Pro/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Register interest in Pro" })).toBeVisible();

    for (const toolRoute of [
      "/tools",
      "/tools/pdf-maker",
      "/tools/image-pack",
      "/tools/pdf-merger",
      "/tools/pdf-compressor",
      "/tools/image-compressor",
      "/tools/image-resizer",
      "/tools/word-counter",
    ]) {
      await page.goto(toolRoute);
      await expect(page.locator("h1")).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });

  test("PDF Merger: renders thumbnails, reorders files, merges, and produces valid multi-page PDF download", async ({
    page,
  }) => {
    const pdfA = await makePdfBuffer({
      label: "First Doc",
      pageCount: 2,
      pageWidth: 500,
      pageHeight: 700,
    });
    const pdfB = await makePdfBuffer({
      label: "Second Doc",
      pageCount: 1,
      pageWidth: 420,
      pageHeight: 420,
    });

    await page.goto("/tools/pdf-merger");
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles([
      { name: "alpha.pdf", mimeType: "application/pdf", buffer: pdfA },
      { name: "beta.pdf", mimeType: "application/pdf", buffer: pdfB },
    ]);

    await expect(page.getByTitle("alpha.pdf")).toBeVisible();
    await expect(page.getByTitle("beta.pdf")).toBeVisible();
    await expect(
      page.locator('img[alt*="First page preview of alpha.pdf"]')
    ).toBeVisible();

    // Move beta.pdf above alpha.pdf
    await page
      .getByRole("button", { name: /Move beta\.pdf up/i })
      .click();

    await page.getByRole("button", { name: /^Merge PDF$/i }).click();

    const downloadLink = page.getByRole("link", { name: /Download Merged PDF/i });
    await expect(downloadLink).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      downloadLink.click(),
    ]);
    const mergedBytes = await readDownloadBuffer(download);
    const mergedDoc = await PDFDocument.load(mergedBytes);

    expect(mergedDoc.getPageCount()).toBe(3);
    // Page 0 must come from reordered beta.pdf (420x420)
    const p0Size = mergedDoc.getPage(0).getSize();
    expect(Math.round(p0Size.width)).toBe(420);
    expect(Math.round(p0Size.height)).toBe(420);
  });

  test("PDF Compressor: shrinks image-heavy PDF and keeps already-optimized tiny PDF untouched", async ({
    page,
  }) => {
    const heavyPdf = await makeHeavyImagePdfBuffer();
    const tinyPdf = await makePdfBuffer({ label: "Tiny text", pageCount: 1 });

    await page.goto("/tools/pdf-compressor");
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "scanned-heavy.pdf",
      mimeType: "application/pdf",
      buffer: heavyPdf,
    });

    await expect(page.getByText("scanned-heavy.pdf")).toBeVisible();
    await page.getByRole("radio", { name: /Strong Compression/i }).check();
    await page.getByRole("button", { name: /^Compress PDF$/i }).click();

    const downloadCompressed = page.getByRole("link", {
      name: /Download Compressed PDF/i,
    });
    await expect(downloadCompressed).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      downloadCompressed.click(),
    ]);
    const compressedBytes = await readDownloadBuffer(download);
    const loadedCompressed = await PDFDocument.load(compressedBytes);
    expect(loadedCompressed.getPageCount()).toBe(1);
    expect(compressedBytes.byteLength).toBeLessThan(heavyPdf.byteLength);

    // Reset and upload tiny text PDF
    await page.getByRole("button", { name: /Try Another PDF/i }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "small-text.pdf",
      mimeType: "application/pdf",
      buffer: tinyPdf,
    });
    await page.getByRole("button", { name: /^Compress PDF$/i }).click();
    await expect(
      page.getByText(/Your PDF is already well optimized!/i)
    ).toBeVisible();
  });

  test("Image Compressor: compresses batch under custom KB target and generates valid ZIP", async ({
    page,
  }) => {
    const noisyLargePng = makePngBuffer({
      width: 640,
      height: 480,
      noisy: true,
    });
    const noisyPortraitPng = makePngBuffer({
      width: 360,
      height: 540,
      noisy: true,
    });

    await page.goto("/tools/image-compressor");
    await page.locator('input[type="file"]').setInputFiles([
      { name: "photo-one.png", mimeType: "image/png", buffer: noisyLargePng },
      { name: "photo-two.png", mimeType: "image/png", buffer: noisyPortraitPng },
    ]);

    await expect(page.getByText("photo-one.png")).toBeVisible();
    await expect(page.getByText("photo-two.png")).toBeVisible();

    await page.getByRole("tab", { name: /Target File Size/i }).click();
    await expect(
      page.getByRole("heading", { name: /Compress to your desired size/i })
    ).toBeVisible();

    const sizeInput = page.locator("#target-size-value");
    await sizeInput.fill("40");
    await page
      .getByRole("group", { name: "Output format" })
      .getByText("WebP", { exact: true })
      .click();

    await page.getByRole("button", { name: /Compress All ≤ 40 KB/i }).click();

    const zipBtn = page.getByRole("button", { name: /Download All as ZIP/i });
    await expect(zipBtn).toBeVisible({ timeout: 30_000 });

    const [zipDownload] = await Promise.all([
      page.waitForEvent("download"),
      zipBtn.click(),
    ]);
    const zipBuffer = await readDownloadBuffer(zipDownload);
    const loadedZip = await JSZip.loadAsync(zipBuffer);
    const zipEntries = Object.keys(loadedZip.files).sort();

    expect(zipEntries).toEqual([
      "photo-one-compressed.webp",
      "photo-two-compressed.webp",
    ]);

    for (const entryName of zipEntries) {
      const content = await loadedZip.file(entryName)!.async("nodebuffer");
      expect(content.byteLength).toBeGreaterThan(0);
      expect(content.byteLength).toBeLessThanOrEqual(40 * 1024);
    }
  });

  test("Image Resizer: resizes via OffscreenCanvas and HTMLCanvasElement fallback with transparency & JPEG fill", async ({
    page,
  }) => {
    const transparentPng = makePngBuffer({
      width: 400,
      height: 200,
      transparentBorder: true,
      noisy: true,
    });

    await page.goto("/tools/image-resizer");
    await page.locator('input[type="file"]').setInputFiles({
      name: "banner.png",
      mimeType: "image/png",
      buffer: transparentPng,
    });

    // Verify locked aspect ratio auto-updates height from 400x200 -> 200x100
    await page.locator("#resize-width-input").fill("200");
    await expect(page.locator("#resize-height-input")).toHaveValue("100");

    // Switch to Presets -> Instagram Square (1080x1080) with JPEG cream background
    await page.getByRole("tab", { name: /Presets/i }).click();
    await page.getByRole("button", { name: /Instagram Square/i }).click();
    await page.getByText("JPEG", { exact: true }).click();
    await page.getByRole("button", { name: /Cream/i }).click();

    await page.getByRole("button", { name: /^Resize Image$/i }).click();
    const downloadLink = page
      .getByRole("link", { name: /Download Resized Image/i })
      .first();
    await expect(downloadLink).toBeVisible();

    await page.getByRole("button", { name: "Preview image" }).click();
    const preview = page.getByRole("dialog", { name: "Image preview" });
    await expect(preview.getByRole("img")).toHaveAttribute("src", (await downloadLink.getAttribute("href"))!);
    await preview.getByRole("button", { name: "Close preview" }).click();

    const [dl1] = await Promise.all([
      page.waitForEvent("download"),
      downloadLink.click(),
    ]);
    const jpegBytes = await readDownloadBuffer(dl1);
    const jpegInfo = await inspectImageDimensionsAndCornerPixel(
      page,
      jpegBytes,
      "image/jpeg"
    );
    expect(jpegInfo.width).toBe(1080);
    expect(jpegInfo.height).toBe(1080);
    // Cream #F2ECE0 ~= rgb(242, 236, 224) within JPEG tolerances
    expect(jpegInfo.cornerPixel[0]).toBeGreaterThan(225);
    expect(jpegInfo.cornerPixel[1]).toBeGreaterThan(220);
    expect(jpegInfo.cornerPixel[2]).toBeGreaterThan(205);

    // Fallback test with OffscreenCanvas disabled -> verify HTMLCanvasElement preserves PNG transparency & 50% scale
    await page.addInitScript(() => {
      (window as unknown as { OffscreenCanvas?: unknown }).OffscreenCanvas =
        undefined;
    });
    await page.goto("/tools/image-resizer");
    await page.locator('input[type="file"]').setInputFiles({
      name: "alpha.png",
      mimeType: "image/png",
      buffer: transparentPng,
    });

    await page.getByRole("tab", { name: /Percentage/i }).click();
    await page.getByRole("button", { name: "50%", exact: true }).click();
    await page.getByRole("button", { name: /^Resize Image$/i }).click();

    const dlFallbackLink = page
      .getByRole("link", { name: /Download Resized Image/i })
      .first();
    await expect(dlFallbackLink).toBeVisible();

    const [dl2] = await Promise.all([
      page.waitForEvent("download"),
      dlFallbackLink.click(),
    ]);
    const pngBytes = await readDownloadBuffer(dl2);
    const pngInfo = await inspectImageDimensionsAndCornerPixel(
      page,
      pngBytes,
      "image/png"
    );
    expect(pngInfo.width).toBe(200);
    expect(pngInfo.height).toBe(100);
    expect(pngInfo.cornerPixel[3]).toBe(0);
  });

  test("Word Counter: live metrics, stop words, reading pace, clipboard fallback, and TXT download", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tools/word-counter");

    const editor = page.locator("#word-counter-input");
    const sampleText =
      "ToolNest keeps the analysis quick and the workspace calm.\n\nOrder 42 costs $19.95 in 2026!";
    await editor.fill(sampleText);

    await expect(page.getByText("15 words ·")).toBeVisible();
    await expect(page.getByText("2 paragraphs")).toBeVisible();

    // Stop words ignored by default -> toggle "Include common stop words" shows "the" (2x, 13.3%)
    await expect(page.getByText("13.3%")).toHaveCount(0);
    await page.getByLabel(/Include common stop words/i).check();
    await expect(page.getByText("2× (13.3%)").first()).toBeVisible();

    // Copy & TXT download
    await page.getByRole("button", { name: /Copy Text/i }).click();
    await expect(page.getByRole("button", { name: /^Copied$/i })).toBeVisible();

    const [txtDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download TXT/i }).click(),
    ]);
    const txtContents = (await readDownloadBuffer(txtDl)).toString("utf8");
    expect(txtContents).toBe(sampleText);

    // Clear & Paste back from clipboard
    await page.getByRole("button", { name: /Clear Text/i }).click();
    await expect(editor).toHaveValue("");
    await page.getByRole("button", { name: /^Paste$/i }).click();
    await expect(editor).toHaveValue(sampleText);

    // Clipboard fallback when browser rejects writeText
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error("Permission denied")),
          readText: () => Promise.reject(new Error("Permission denied")),
        },
      });
    });
    await page.getByRole("button", { name: /Copy Text/i }).click();
    await expect(
      page.getByText(/Clipboard access unavailable/i)
    ).toBeVisible();
  });

  test("Auth persistence, saved presets, dashboard launches, privacy-safe history, and authorization boundaries", async ({
    page,
    browser,
  }) => {
    const emailA = `e2e-a-${Date.now()}@example.com`;
    const emailB = `e2e-b-${Date.now()}@example.com`;

    // Signup with safe returnTo into Image Compressor
    await page.goto("/signup?next=%2Ftools%2Fimage-compressor");
    await page.locator("#signup-name").fill("Clara Vance");
    await page.locator("#signup-email").fill(emailA);
    await page.locator("#signup-password").fill("SecurePass123!");
    await page.getByRole("button", { name: /Create Account/i }).click();

    await page.waitForURL(/\/tools\/image-compressor/);
    await expect(
      page.getByRole("banner").getByRole("link", { name: /Clara Vance/i })
    ).toBeVisible();

    // Verify localStorage does NOT store session tokens
    const localStorageKeys = await page.evaluate(() =>
      Object.keys(window.localStorage)
    );
    expect(
      localStorageKeys.some((k) => k.toLowerCase().includes("session"))
    ).toBe(false);

    // Configure target size and save Image Compressor preset
    await page.getByRole("tab", { name: /Target File Size/i }).click();
    await page.locator("#target-size-value").fill("55");
    await page
      .getByRole("group", { name: "Output format" })
      .getByText("WebP", { exact: true })
      .click();
    await page.locator("#new-preset-image-compressor").fill("Web 55 KB");
    await page.getByRole("button", { name: /^Save$/i }).click();
    await expect(page.getByText(/Saved preset "Web 55 KB"/i)).toBeVisible();

    // Process an image with distinctive filename -> verify filename NEVER stored in history
    const secretFilename = "confidential-passport-scan-007.png";
    const sampleImg = makePngBuffer({ width: 320, height: 240, noisy: true });
    await page.locator('input[type="file"]').setInputFiles({
      name: secretFilename,
      mimeType: "image/png",
      buffer: sampleImg,
    });
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/api/history") &&
          res.request().method() === "POST"
      ),
      page.getByRole("button", { name: /Compress ≤ 55 KB/i }).click(),
    ]);
    await expect(
      page.getByRole("link", { name: /Download Image/i }).first()
    ).toBeVisible();

    // Refresh browser -> session cookie persists
    await page.reload();
    await expect(
      page.getByRole("banner").getByRole("link", { name: /Clara Vance/i })
    ).toBeVisible();

    await page.goto("/dashboard");
    const savedOutput = page.locator('a[download][href^="/api/files/"]').first();
    await expect(savedOutput).toBeVisible();
    const filePath = (await savedOutput.getAttribute("href"))!;
    expect((await page.request.get(filePath)).ok()).toBe(true);

    // Save an Image Resizer preset as well
    await page.goto("/tools/image-resizer");
    await page.locator("#resize-width-input").fill("640");
    await page.locator("#new-preset-image-resizer").fill("Blog 640px");
    await page.getByRole("button", { name: /^Save$/i }).click();
    await expect(page.getByText(/Saved preset "Blog 640px"/i)).toBeVisible();

    // Capture created resizer preset ID cleanly via API
    const presetsResp = await page.request.get(
      "/api/presets?toolId=image-resizer"
    );
    const presetsJson = await presetsResp.json();
    const resizerPresetId = presetsJson.presets[0].id as string;

    // Open Dashboard -> inspect Saved Presets & History privacy
    await page.goto("/dashboard");
    await expect(page.getByText("Web 55 KB").first()).toBeVisible();
    await expect(page.getByText("Blog 640px").first()).toBeVisible();
    const dashboardBody = await page.locator("body").innerText();
    await expect(page.getByLabel("Workspace history")).not.toContainText(secretFilename);
    expect(dashboardBody).toContain("Compressed 1 image");

    // Launch Resizer preset from Dashboard -> applies 640px without auto-processing
    const blogRow = page.locator("li", { hasText: "Blog 640px" }).first();
    await blogRow.getByRole("link", { name: /Launch/i }).click();
    await page.waitForURL(new RegExp(`preset=${resizerPresetId}`));
    await expect(page.locator("#resize-width-input")).toHaveValue("640");
    await expect(page.getByText(/Loaded preset "Blog 640px"/i)).toBeVisible();

    // Missing preset handled cleanly
    await page.goto("/tools/image-resizer?preset=non-existent-preset-id");
    await expect(
      page.getByText(/Requested preset was not found/i)
    ).toBeVisible();

    // Logout & verify authorization isolation using User B in separate context
    await page.getByRole("button", { name: /Log out/i }).click();
    await page.reload();
    await expect(
      page.getByRole("banner").getByRole("link", { name: /^Login$/i })
    ).toBeVisible();

    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await pageB.goto("/signup");
    await pageB.locator("#signup-name").fill("Marcus Reed");
    await pageB.locator("#signup-email").fill(emailB);
    await pageB.locator("#signup-password").fill("AnotherPass123!");
    await pageB.getByRole("button", { name: /Create Account/i }).click();
    await pageB.waitForURL(/\/dashboard/);

    expect((await pageB.request.get(filePath)).status()).toBe(404);
    const forbiddenAttempt = await pageB.request.get(
      `/api/presets/${resizerPresetId}`
    );
    expect(forbiddenAttempt.status()).toBe(403);

    await pageB.goto(`/tools/image-resizer?preset=${resizerPresetId}`);
    await expect(
      pageB.getByText(/You do not have permission to open that preset/i)
    ).toBeVisible();
    await ctxB.close();
  });

  test("Responsive mobile & desktop viewports have zero horizontal overflow and working mobile navigation", async ({
    page,
  }) => {
    const outDir = path.join(process.cwd(), ".e2e-screenshots");
    fs.mkdirSync(outDir, { recursive: true });

    // Desktop inspection
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of ["/", "/tools/image-resizer", "/dashboard", "/pricing"]) {
      await page.goto(route);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
    }
    await page.screenshot({ path: path.join(outDir, "desktop-resizer.png") });
    await page.goto("/");
    await page.screenshot({ path: path.join(outDir, "desktop-home.png") });

    // Mobile inspection
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /Open navigation menu/i }).click();
    await expect(
      page.getByRole("navigation", { name: /Mobile navigation/i })
    ).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "mobile-nav.png") });
    await page.getByRole("button", { name: /Close navigation menu/i }).click();

    for (const route of [
      "/",
      "/tools",
      "/pricing",
      "/dashboard",
      "/login",
      "/tools/pdf-merger",
      "/tools/image-compressor",
      "/tools/image-resizer",
      "/tools/word-counter",
    ]) {
      await page.goto(route);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
    }
    await page.goto("/tools/word-counter");
    await page.screenshot({ path: path.join(outDir, "mobile-word-counter.png") });
  });
});
