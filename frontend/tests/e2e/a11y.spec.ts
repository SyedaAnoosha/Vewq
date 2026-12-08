// TEST-090 · axe: no serious or critical WCAG 2.x A/AA problems on the main screens,
// at desktop and 360 px phone size (both Playwright projects run this file).
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { login } from "./helpers";

async function expectNoSeriousIssues(page: Page, name: string) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const bad = result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`);
  expect(bad, `${name}\n${bad.join("\n")}`).toEqual([]);
}

test.describe("TEST-090 accessibility", () => {
  test("public pages", async ({ page }) => {
    await page.goto("/login");
    await expectNoSeriousIssues(page, "login");

    await page.goto("/v/not-a-real-link-but-the-right-length-abcdefg");
    await expect(page.getByRole("heading", { name: /not valid/i })).toBeVisible();
    await expectNoSeriousIssues(page, "invalid magic link");
  });

  test("admin screens", async ({ page }) => {
    await login(page, "admin@harbour.example.test");

    for (const [url, name] of [
      ["/calendar?view=day", "diary day"],
      ["/calendar?view=week", "diary week"],
      ["/viewings/new", "new viewing"],
      ["/properties", "properties"],
      ["/audit", "audit log"],
    ] as const) {
      await page.goto(url);
      await expect(page.locator("h1")).toBeVisible();
      await expectNoSeriousIssues(page, name);
    }

    // A property page, then a viewing page reached from the diary.
    await page.goto("/properties");
    await page.getByRole("link", { name: "HB-101" }).click();
    await expect(page.getByRole("heading", { name: "Upcoming viewings" })).toBeVisible();
    await expectNoSeriousIssues(page, "property detail");

    await page.goto("/calendar?view=week");
    const block = page.locator('a[href^="/viewings/"]:not([href^="/viewings/new"])').first();
    if (await block.count()) {
      await page.goto((await block.getAttribute("href"))!);
      await expect(page.locator("h1")).toBeVisible();
      await expectNoSeriousIssues(page, "viewing detail");
    }
  });

  test("dark theme diary", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "vewq-theme", value: "dark", url: baseURL! }]);
    await login(page, "tom@harbour.example.test");
    await page.goto("/calendar?view=day");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectNoSeriousIssues(page, "diary (dark)");
  });

  test("landlord screens", async ({ page }) => {
    await login(page, "margaret@landlord.example.test");
    await page.goto("/properties");
    await expectNoSeriousIssues(page, "landlord properties");
    await page.getByRole("link", { name: "HB-101" }).click();
    await expect(page.getByRole("heading", { name: "Upcoming viewings" })).toBeVisible();
    await expectNoSeriousIssues(page, "landlord property detail");
  });
});
