// Diary, booking, suggestions, move and cancel through the real UI (TEST-020…024, TEST-003).
import { test, expect } from "@playwright/test";
import { bookViaForm, clearDays, login, testDays, uniqueEmail } from "./helpers";

const HB101 = "HB-101 · Flat 2, 14 Quayside Row, Bristol";
const HB104 = "HB-104 · Flat 9, Orchard House, Bristol";

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({}, info) => clearDays(testDays(info)));
test.afterAll(async ({}, info) => clearDays(testDays(info)));

test("admin books a viewing and sees it in the day diary", async ({ page }, info) => {
  const [day] = testDays(info);
  await login(page, "admin@harbour.example.test");
  await bookViaForm(page, {
    property: HB101,
    agent: "Tom Whitfield",
    date: day,
    time: "10:00",
    name: "Ada Lovelace",
    email: uniqueEmail("ada"),
  });

  await expect(page.getByText("Viewing booked.")).toBeVisible();
  await expect(page.getByText(/10:00–10:30 GMT/)).toBeVisible();
  await expect(page.getByRole("article").getByText("Booked", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "‹ Back to the diary" }).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/calendar" && url.searchParams.get("date") === day,
  );
  // Grid on desktop, list on phone: either way the viewing is there.
  await expect(
    page
      .getByRole("link", { name: /Ada Lovelace/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test("a clash is refused with a clear message", async ({ page }, info) => {
  const [day] = testDays(info);
  await login(page, "admin@harbour.example.test");
  await bookViaForm(page, {
    property: HB101,
    agent: "Tom Whitfield",
    date: day,
    time: "11:00",
    name: "First Person",
    email: uniqueEmail("first"),
  });
  await expect(page.getByText("Viewing booked.")).toBeVisible();

  await bookViaForm(page, {
    property: HB104,
    agent: "Tom Whitfield",
    date: day,
    time: "11:15",
    name: "Second Person",
    email: uniqueEmail("second"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "This agent already has a viewing at that time" }),
  ).toBeVisible();
  // The form keeps what was typed, and offers other times.
  await expect(page.getByLabel("Full name")).toHaveValue("Second Person");
  await expect(page.getByText(/Best times on/)).toBeVisible();
});

test("suggestions: find the best 3 and book one in one click", async ({ page }, info) => {
  const [, day] = testDays(info);
  await login(page, "admin@harbour.example.test");
  await page.goto(`/viewings/new?date=${day}`);
  await page.getByLabel("Property").selectOption({ label: HB101 });
  await page.getByLabel("Date").fill(day);
  await page.getByLabel("Full name").fill("Grace Hopper");
  await page.getByLabel("Email").fill(uniqueEmail("grace"));
  await page.getByRole("button", { name: "Find best times" }).click();

  const picks = page.getByRole("button", { name: /^Book \d\d:\d\d$/ });
  await expect(picks).toHaveCount(3);
  // Each suggestion names the agent, the time and the property (spec 5.3).
  const cards = page.getByRole("listitem").filter({ has: picks });
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) {
    await expect(card).toContainText(/\d\d:\d\d with .+ at HB-101 · Flat 2, 14 Quayside Row/);
  }
  await expect(page.getByLabel("Full name")).toHaveValue("Grace Hopper"); // not cleared
  await picks.first().click();
  await expect(page.getByText("Viewing booked.")).toBeVisible();
});

test("move and cancel from the viewing page", async ({ page }, info) => {
  const [, , day] = testDays(info);
  await login(page, "admin@harbour.example.test");
  await bookViaForm(page, {
    property: HB101,
    agent: "Priya Nair",
    date: day,
    time: "09:30",
    name: "Alan Turing",
    email: uniqueEmail("alan"),
  });
  await expect(page.getByText("Viewing booked.")).toBeVisible();

  await page.getByRole("link", { name: "Move" }).click();
  await page.getByLabel("Start time (UK)").selectOption("13:00");
  await page.getByRole("button", { name: "Move viewing" }).click();
  await expect(page.getByText("Viewing moved.")).toBeVisible();
  await expect(page.getByText(/13:00–13:30 GMT/)).toBeVisible();

  await page.getByText("Cancel viewing", { exact: true }).click();
  await page.getByLabel("Reason (optional)").fill("Applicant found a flat");
  await page.getByRole("button", { name: "Yes, cancel this viewing" }).click();
  await expect(page.getByText("Viewing cancelled.")).toBeVisible();
  await expect(page.getByRole("article").getByText("Cancelled", { exact: true })).toBeVisible();
  // History shows each step (admins only).
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByText(/Moved by Grace|Moved by/).first()).toBeVisible();
});

test("TEST-003: an agent cannot open another agent's viewing", async ({ page, browser }, info) => {
  const [, , , day] = testDays(info);
  await login(page, "admin@harbour.example.test");
  await bookViaForm(page, {
    property: HB101,
    agent: "Priya Nair",
    date: day,
    time: "10:00",
    name: "Private Person",
    email: uniqueEmail("private"),
  });
  await expect(page.getByText("Viewing booked.")).toBeVisible();
  const url = page.url().split("?")[0];

  const tomCtx = await browser.newContext();
  const tom = await tomCtx.newPage();
  await login(tom, "tom@harbour.example.test");
  await tom.goto(url);
  await expect(tom.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(tom.getByText("Private Person")).toHaveCount(0);
  await tomCtx.close();

  const otherAgency = await browser.newContext();
  const b = await otherAgency.newPage();
  await login(b, "admin@kestrel.example.test");
  await b.goto(url);
  await expect(b.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await otherAgency.close();
});

test("an agent books only for themself", async ({ page }, info) => {
  const [day] = testDays(info);
  await login(page, "tom@harbour.example.test");
  await page.goto(`/viewings/new?date=${day}`);
  await expect(page.getByLabel("Agent")).toHaveValue("Tom Whitfield");
  await expect(page.getByLabel("Agent")).toHaveAttribute("readonly", "");
});

// TEST-026 · empty and "nothing possible" states say so plainly instead of showing a blank.
test("empty states: a free day and a day with no free times", async ({ page }, info) => {
  const [day] = testDays(info);
  await login(page, "admin@harbour.example.test");

  await page.goto(`/calendar?view=day&date=${day}`);
  if (info.project.name === "phone") {
    await expect(page.getByText(/^No viewings on /).first()).toBeVisible();
  } else {
    await expect(page.getByText("Free", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Book \d\d:\d\d/ }).first()).toBeVisible();
  }

  // Saturday: nobody works, so suggestions explain that instead of an empty list.
  await page.goto(`/viewings/new?date=2027-02-20`);
  await page.getByLabel("Property").selectOption({ label: HB101 });
  await page.getByLabel("Date").fill("2027-02-20");
  await page.getByRole("button", { name: "Find best times" }).click();
  await expect(page.getByText(/No free times on Saturday 20 February/)).toBeVisible();
});
