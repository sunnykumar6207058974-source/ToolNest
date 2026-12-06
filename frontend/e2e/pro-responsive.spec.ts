import { expect, test } from "@playwright/test";

const workspaceName = "W".repeat(60);
const recipeName = "R".repeat(60);
const memberEmail = "member-" + "m".repeat(48) + "@example.test";

for (const width of [280, 320, 375, 768, 1280]) {
  test(`Pro workspace content fits its containers at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const responses: Record<string, object> = {
      "/api/auth/me": {
        authenticated: true,
        user: { id: "owner", name: "Layout Test", email: "owner@example.test", planTier: "free" },
        entitlements: { planTier: "free", proAvailable: true },
      },
      "/api/pro/workspaces": { enabled: true, workspaces: [{
        id: "layout", name: workspaceName, role: "owner", pro: true, status: "active",
        current_end: 1800000000, cancel_scheduled: 0,
      }] },
      "/api/pro/layout/assets": { assets: [{ id: "recipe", name: recipeName, kind: "recipe", data: {} }] },
      "/api/pro/layout/members": {
        members: [{ id: "member", name: "Member", email: memberEmail, role: "member" }],
        invites: [],
      },
    };
    await page.route("**/api/**", route => {
      const body = responses[new URL(route.request().url()).pathname];
      return route.fulfill({ status: body ? 200 : 404, json: body ?? {} });
    });
    await page.goto("/pro");
    const workspace = page.locator("section").filter({ has: page.getByRole("heading", { name: "Pro workspace", exact: true }) });
    await expect(workspace.getByRole("button", { name: workspaceName })).toBeVisible();
    await expect(workspace.getByText(recipeName, { exact: false })).toBeVisible();
    await expect(workspace.getByText(memberEmail, { exact: false })).toBeVisible();
    await expect(workspace.getByRole("button", { name: /Pay once/ })).toBeVisible();
    await expect(workspace.getByLabel("Asset name")).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const overflow = await workspace.evaluate(root => {
      const issues: string[] = [];
      const tolerance = 1; // Allow subpixel rounding in browser geometry.
      const outside = (child: DOMRect, box: DOMRect) =>
        child.left < box.left - tolerance || child.right > box.right + tolerance;
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + tolerance) {
        issues.push("Page requires horizontal scrolling");
      }
      for (const element of root.querySelectorAll<HTMLElement>("*")) {
        const box = element.getBoundingClientRect();
        if (!box.width || !element.parentElement) continue;
        const label = element.tagName + " " + (element.textContent ?? "").trim().slice(0, 40);
        if (outside(box, element.parentElement.getBoundingClientRect())) {
          issues.push(label + " extends beyond its parent");
        }
        // Text can spill out even when the element's border still fits the card.
        for (const node of element.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          if (Array.from(range.getClientRects()).some(rect => outside(rect, box))) {
            issues.push(label + " has overflowing text");
          }
        }
      }
      return issues;
    });
    expect(overflow, `Horizontal overflow at ${width}px`).toEqual([]);
  });
}
