import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`homepage tool rows scroll in opposite directions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const tools = page.getByRole("navigation", { name: "Quick tools" });
    const links = tools.getByRole("link");
    await expect(links).toHaveCount(14);
    await page.evaluate(() => document.fonts.ready);

    const positions = () => links.evaluateAll((items) =>
      [items[0], items[7]].map((link) => link.getBoundingClientRect().left)
    );
    const [top, bottom] = await positions();
    await expect.poll(async () => {
      const [left, right] = await positions();
      return left < top - 5 && right > bottom + 5;
    }).toBe(true);

    await tools.getByRole("button", { name: "Pause tool scrolling" }).click();
    const resume = tools.getByRole("button", { name: "Resume tool scrolling" });
    await expect(resume).toBeVisible();
    await expect.poll(() => tools.evaluate((nav) =>
      nav.getAnimations({ subtree: true }).every((animation) => animation.playState === "paused")
    )).toBe(true);
    const [pausedTop] = await positions();
    await resume.click();
    await expect.poll(async () => (await positions())[0]).toBeLessThan(pausedTop - 5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("reduced motion keeps every tool still and reachable on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const tools = page.getByRole("navigation", { name: "Quick tools" });
  await expect(tools.getByRole("button")).toBeHidden();
  await expect(tools.getByRole("link")).toHaveCount(14);
  expect(await tools.evaluate((nav) => nav.getAnimations({ subtree: true }).length)).toBe(0);
  await tools.getByRole("link", { name: "Make PDF" }).click();
  await expect(page).toHaveURL(/\/tools\/pdf-maker$/);
});
