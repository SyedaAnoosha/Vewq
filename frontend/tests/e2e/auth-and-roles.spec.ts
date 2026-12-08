import { test, expect, type Page } from "@playwright/test";

const PASSWORD = "Vewq-demo-2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login\?next=%2Fcalendar/);
});

test("wrong password gets one generic message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@harbour.example.test");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(/Email or password is not right/)).toBeVisible();
});

test("admin lands on the agency diary and sees only their agency", async ({ page }) => {
  await login(page, "admin@harbour.example.test");
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.getByRole("heading", { name: "Agency diary" })).toBeVisible();
  await expect(page.getByText("Harbour & Birch Lettings").first()).toBeVisible();
  // Grid on desktop, list on phone: agency A properties are on screen either way.
  await expect(
    page
      .getByText(/HB-10\d/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  // Kestrel Homes (agency B) data never appears.
  await expect(page.getByText("Heron Street")).toHaveCount(0);
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
});

test("agent sees only their own diary and cannot open the audit log", async ({ page }) => {
  await login(page, "tom@harbour.example.test");
  await expect(page.getByRole("heading", { name: "My diary" })).toBeVisible();
  await expect(page.getByText(/with Priya/)).toHaveCount(0);
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("landlord lands on own properties, has no diary, sees no applicant names", async ({
  page,
}) => {
  await login(page, "margaret@landlord.example.test");
  await expect(page).toHaveURL(/\/properties/);
  await expect(page.getByRole("heading", { name: "My properties" })).toBeVisible();
  await expect(page.getByText("HB-101").first()).toBeVisible();
  await expect(page.getByText("HB-105")).toHaveCount(0); // another landlord's property
  await expect(page.getByText("Jordan Blake")).toHaveCount(0); // applicant name never shown
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/properties/);
});

test("sign out ends the session", async ({ page }) => {
  await login(page, "admin@kestrel.example.test");
  await expect(page).toHaveURL(/\/calendar/);
  await page.locator("summary", { hasText: "Account menu for Grace Okafor" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login/);
});
