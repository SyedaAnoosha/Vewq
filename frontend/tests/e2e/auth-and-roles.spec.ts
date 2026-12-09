import { seededViewingId, sqlValue } from "./helpers";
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

// ── Spec §3 required test, frontend layer: agency A typing agency B's URLs ──────────
// (API and direct-DB layers: backend/tests/isolation.test.ts, backend/scripts/demo-isolation.sh)
test.describe("cross-agency URLs (TEST-010, frontend)", () => {
  const KESTREL_PROPERTY = "b4000000-0000-4000-8000-000000000001"; // KH-201, 19 Heron Street

  test("Harbour admin cannot open a Kestrel property or viewing", async ({ page }) => {
    const kestrelViewing = seededViewingId("Aisha Rahman"); // Kestrel, 28 Mar 2027
    await login(page, "admin@harbour.example.test");
    await expect(page).toHaveURL(/\/calendar/);

    for (const url of [
      `/properties/${KESTREL_PROPERTY}`,
      `/viewings/${kestrelViewing}`,
      `/viewings/${kestrelViewing}/move`,
    ]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Page not found" }), url).toBeVisible();
      await expect(page.getByText("Heron Street")).toHaveCount(0);
      await expect(page.getByText("Aisha Rahman")).toHaveCount(0);
    }
  });

  test("Harbour agent cannot open a colleague's viewing", async ({ page }) => {
    const priyaViewing = sqlValue(
      `select id from public.viewings where agent_id = 'a2000000-0000-4000-8000-000000000002' and status <> 'cancelled' limit 1`,
    );
    expect(priyaViewing).not.toBe("");
    await login(page, "tom@harbour.example.test");
    await expect(page).toHaveURL(/\/calendar/);
    await page.goto(`/viewings/${priyaViewing}`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});

// ── Spec §2.3 / §11: landlord cannot change viewings, through the UI ─────────────────
test.describe("landlord is read-only (TEST-005, frontend)", () => {
  test("no booking form, no move page, no action buttons", async ({ page }) => {
    const felix = seededViewingId("Felix Moore"); // HB-102, Margaret's property
    await login(page, "margaret@landlord.example.test");
    await expect(page).toHaveURL(/\/properties/);

    await page.goto("/viewings/new");
    await expect(page).toHaveURL(/\/properties$/);
    await expect(page.getByRole("button", { name: /Book/ })).toHaveCount(0);

    for (const url of [`/viewings/${felix}`, `/viewings/${felix}/move`]) {
      await page.goto(url);
      await expect(page, url).toHaveURL(/\/properties$/);
      await expect(page.getByText("Felix Moore")).toHaveCount(0);
    }

    await page.goto("/properties");
    await page.getByRole("link", { name: "HB-102" }).click();
    await expect(page.getByRole("heading", { name: "Upcoming viewings" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Book a viewing/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Move|Cancel|Book/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Move|Cancel/ })).toHaveCount(0);
  });
});

// ── Spec §2.1: admin sees all agency agents ───────────────────────────────────────
test("admin sees the agency's agents; agents and landlords get 404", async ({ page }) => {
  await login(page, "admin@harbour.example.test");
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/agents");
  await expect(page.getByRole("heading", { name: "Agents" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Tom Whitfield" })).toBeVisible();
  await expect(page.getByText("Mon–Fri 09:00–17:30 · Sun 10:00–16:00").first()).toBeVisible();
  await expect(page.getByText(/Liam|kestrel\.example/)).toHaveCount(0); // other agency
});

for (const email of ["tom@harbour.example.test", "margaret@landlord.example.test"]) {
  test(`/agents is not found for ${email.split("@")[0]}`, async ({ page }) => {
    await login(page, email);
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/agents");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
}

// Admin filters: one agent's diary, and the audit log by action.
test("admin filters the diary by agent and the audit log by action", async ({ page }) => {
  await login(page, "admin@harbour.example.test");
  await expect(page).toHaveURL(/\/calendar\?view=week/); // admins land on the week
  await page.goto("/agents");
  await page.getByRole("link", { name: "Priya Nair" }).click();
  await expect(page).toHaveURL(/agent=a2000000-0000-4000-8000-000000000002/);
  await expect(page.getByLabel("Agent")).toHaveValue("a2000000-0000-4000-8000-000000000002");
  // Week grid (desktop) or list (phone) names Priya on every visible viewing, never Tom.
  await expect(page.getByText(/with Tom Whitfield|Tom · /).filter({ visible: true })).toHaveCount(
    0,
  );

  await page.goto("/audit?action=created");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  const actions = page.locator('td[data-label="Action"]');
  await expect(actions.first()).toBeVisible();
  for (const text of await actions.allTextContents()) expect(text).toBe("Booked");
});
