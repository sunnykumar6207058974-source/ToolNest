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

    await expect(tools.locator("button")).toHaveCount(0);
    const gaps = await tools.evaluate((nav) => Array.from(nav.children, (row) => {
      const cards = Array.from(row.querySelectorAll("a"), (card) => card.getBoundingClientRect());
      return cards.slice(1).map((card, i) => card.left - cards[i].right);
    }).flat());
    // Include the gap between the last tool and the start of the next copy.
    for (const gap of gaps) expect(gap).toBeCloseTo(8, 0);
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
