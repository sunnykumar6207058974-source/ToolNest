import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { makePngBuffer } from "./fixtures";
import { capturedEvent, deliver, openCheckout } from "./pro-checkout";

test("a member accepts an owner's invite and exports with the shared recipe and logo", async ({
  page: owner, browser, baseURL,
}) => {
  const email = randomUUID() + "@example.test";
  await deliver(owner, capturedEvent(await openCheckout(owner)));
  await owner.goto("/tools/image-pack");
  await expect(owner.getByText(/^Pro active · owner/)).toBeVisible();

  await owner.getByLabel(/Filename prefix/).fill("team-launch");
  await owner.getByRole("radio", { name: "PNG", exact: true }).check();
  await owner.getByLabel("Asset name").fill("Launch recipe");
  await owner.getByRole("button", { name: "Save current recipe to workspace" }).click();
  await expect(owner.getByText("Launch recipe · recipe")).toBeVisible();

  await owner.getByLabel("Asset name").fill("Studio mark");
  await owner.getByLabel("Logo file").setInputFiles({
    name: "studio.png", mimeType: "image/png", buffer: makePngBuffer({ width: 32, height: 32 }),
  });
  await owner.getByRole("checkbox", { name: /share it with all workspace members/ }).check();
  await owner.getByRole("button", { name: "Upload logo kit" }).click();
  await expect(owner.getByText("Studio mark · brand")).toBeVisible();

  await owner.getByLabel("Invite email").fill(email);
  await owner.getByRole("button", { name: "Create invitation link" }).click();
  const link = owner.getByLabel("Link to send to your teammate");
  await expect(link).toHaveValue(/\/pro#invite=.+/);

  // Independent cookies and local storage ensure the member cannot inherit the owner's assets.
  const memberContext = await browser.newContext({ baseURL });
  try {
    const member = await memberContext.newPage();
    const csrf = await (await member.request.get("/api/auth/csrf")).json();
    const registration = await member.request.post("/api/auth/register", {
      headers: { "x-csrf-token": csrf.csrfToken },
      data: { name: "Studio Member", email, password: "Workspace-test-123!" },
    });
    expect(registration.status()).toBe(201);
    await member.goto(await link.inputValue());
    await member.getByRole("button", { name: "Accept invitation" }).click();
    await expect(member.getByText(/^Pro active · member/)).toBeVisible();
    await member.locator("article").filter({ hasText: "Launch recipe" }).getByRole("link", { name: "Use in studio" }).click();
    await expect(member).toHaveURL(/\/tools\/image-pack$/);
    await expect(member.getByRole("button", { name: "Delete asset" })).toHaveCount(0);

    await member.locator("article").filter({ hasText: "Launch recipe" }).getByRole("button", { name: "Apply recipe" }).click();
    await expect(member.getByLabel(/Filename prefix/)).toHaveValue("team-launch");
    await expect(member.getByRole("radio", { name: "PNG", exact: true })).toBeChecked();
    await member.locator("article").filter({ hasText: "Studio mark" }).getByRole("button", { name: "Use logo" }).click();
    await member.getByRole("button", { name: "Try a sample image" }).click();
    await member.getByRole("button", { name: "Generate image pack" }).click();

    const preview = member.getByRole("img", { name: /Export preview: .*team-launch-.*\.png$/ }).first();
    await expect(preview).toBeVisible();
    const logoPixel = await preview.evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      // Sample inside the top-right logo, away from the product in the sample source.
      ctx.drawImage(element, Math.floor(element.naturalWidth * 0.92),
        Math.floor(element.naturalHeight * 0.08), 1, 1, 0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    });
    expect(logoPixel).toEqual([165, 96, 65, 255]);
    const logoutCsrf = await (await member.request.get("/api/auth/csrf")).json();
    expect((await member.request.post("/api/auth/logout", { headers: {"x-csrf-token":logoutCsrf.csrfToken} })).ok()).toBe(true);
    const loginCsrf = await (await member.request.get("/api/auth/csrf")).json();
    expect((await member.request.post("/api/auth/login", { headers: {"x-csrf-token":loginCsrf.csrfToken},
      data:{email,password:"Workspace-test-123!"} })).ok()).toBe(true);
    await member.goto("/dashboard");
    const card = member.getByRole("article", { name: /team-launch-.*-600x600\.png$/ });
    const saved = card.getByRole("link", { name: /Download/ });
    await expect(saved).toBeVisible();
    await card.getByRole("button", { name: "Preview" }).click();
    const dialog = member.getByRole("dialog", { name: "Private file preview" });
    await expect.poll(() => dialog.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(600);
    await member.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    const savedPath = (await saved.getAttribute("href"))!;
    const restored = await member.request.get(savedPath);
    expect((await restored.body()).subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
    expect((await owner.request.get(savedPath)).status()).toBe(404);
    await owner.reload();
    await expect(owner.getByText(`Studio Member · ${email} · member`, { exact: true })).toBeVisible();
  } finally {
    await memberContext.close();
  }
});
