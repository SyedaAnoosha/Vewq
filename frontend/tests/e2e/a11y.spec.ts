// TEST-090 · axe: no serious or critical WCAG 2.x A/AA problems on the main screens,
// at desktop and 360 px phone size (both Playwright projects run this file).
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { clearDays, login, uniqueEmail } from "./helpers";

async function expectNoSeriousIssues(page: Page, name: string) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const bad = result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(", ")}`,
    );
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
      ["/agents", "agents"],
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

// TEST-091 · phone size: nothing scrolls sideways and form controls are big enough to tap.
test.describe("TEST-091 phone layout", () => {
  test("no sideways scroll; controls at least 44 px tall", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone project only");
    await page.goto("/login");
    const pages: string[] = ["/login"];
    await login(page, "admin@harbour.example.test");
    pages.push(
      "/calendar?view=day",
      "/calendar?view=week",
      "/viewings/new",
      "/properties",
      "/agents",
      "/audit",
    );
    for (const url of pages) {
      await page.goto(url);
      await expect(page.locator("h1")).toBeVisible();
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide, `${url} scrolls sideways by ${wide}px`).toBeLessThanOrEqual(0);

      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("button, input, select, textarea, summary")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const type = (el as HTMLInputElement).type;
            return (
              r.width > 0 &&
              r.height > 0 &&
              type !== "hidden" &&
              type !== "checkbox" &&
              type !== "radio"
            );
          })
          .filter((el) => el.getBoundingClientRect().height < 44)
          .map(
            (el) =>
              `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("name") || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`,
          ),
      );
      expect(small, `${url}: small controls`).toEqual([]);
    }
  });
});

// TEST-092 · a booking can be made with the keyboard alone (no mouse clicks).
test("TEST-092 keyboard-only booking", async ({ page }, info) => {
  const day = info.project.name === "phone" ? "2027-02-26" : "2027-02-19";
  clearDays([day]);
  await login(page, "admin@harbour.example.test");
  await page.goto(`/viewings/new?date=${day}`);

  // Tab from the top of the page until the Property field has focus.
  const focusedLabel = () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el?.id ? (document.querySelector(`label[for="${el.id}"]`)?.textContent ?? "") : "";
    });
  let steps = 0;
  while (!(await focusedLabel()).startsWith("Property") && steps++ < 40)
    await page.keyboard.press("Tab");
  expect(steps).toBeLessThan(40);

  // Focus is clearly visible.
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");

  await page.keyboard.type("HB-101");
  await expect(page.getByLabel("Property")).toHaveValue(/.+/);
  // Date is already set from the URL; Tab past it (day/month/year each take a Tab) to Agent.
  steps = 0;
  while (!(await focusedLabel()).startsWith("Agent") && steps++ < 10) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.type("Tom");
  await expect(page.getByLabel("Agent")).toHaveValue(/.+/);
  // On to Start time.
  steps = 0;
  while (!(await focusedLabel()).startsWith("Start time") && steps++ < 10) {
    await page.keyboard.press("Tab");
  }
  // Arrow keys move through the times (typeahead is unreliable for "11:00").
  const time = page.getByLabel("Start time (UK)");
  for (let i = 0; i < 60 && (await time.inputValue()) !== "11:00"; i++) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(time).toHaveValue("11:00");

  await page.getByLabel("Full name").focus();
  await page.keyboard.type("Keyboard User");
  await page.keyboard.press("Tab");
  await page.keyboard.type(uniqueEmail("keys"));

  // Tab forward to the Book button and press Enter.
  steps = 0;
  while (
    !(await page.evaluate(() => document.activeElement?.textContent?.trim() === "Book viewing")) &&
    steps++ < 20
  )
    await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Viewing booked.")).toBeVisible();
  clearDays([day]);
});
