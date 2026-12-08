// TEST-060…068 (UI) · Applicant magic link: email, confirm, move, cancel, and dead links.
import { test, expect } from "@playwright/test";
import {
  bookViaForm,
  clearDays,
  latestEmail,
  linkFrom,
  login,
  testDays,
  uniqueEmail,
} from "./helpers";

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({}, info) => clearDays(testDays(info)));
test.afterAll(async ({}, info) => clearDays(testDays(info)));

async function bookAndGetLink(
  page: import("@playwright/test").Page,
  day: string,
  time: string,
  email: string,
) {
  await login(page, "admin@harbour.example.test");
  const t0 = Date.now() - 1000;
  await bookViaForm(page, {
    property: "HB-107 · 52 Rowan Crescent, Bristol",
    agent: "Tom Whitfield",
    date: day,
    time,
    name: "Mary Shelley",
    email,
  });
  await expect(page.getByText("Viewing booked.")).toBeVisible();
  const mail = await latestEmail(email, t0);
  expect(mail.subject).toContain("Your viewing is booked");
  expect(mail.text).toContain("UK time");
  return { link: linkFrom(mail.text), adminUrl: page.url().split("?")[0] };
}

test("confirm, then move to a new time (old link dies, new link works)", async ({
  page,
  browser,
}, info) => {
  const [day] = testDays(info);
  const email = uniqueEmail("mary");
  const { link } = await bookAndGetLink(page, day, "10:00", email);

  // The applicant has no account: fresh browser, not signed in.
  const ctx = await browser.newContext(info.project.use);
  const applicant = await ctx.newPage();
  await applicant.goto(link);
  await expect(
    applicant.getByRole("heading", { name: /Hello Mary, here is your viewing/ }),
  ).toBeVisible();
  await expect(applicant.getByText(/10:00 GMT/)).toBeVisible();
  // Safe fields only.
  await expect(applicant.getByText(email)).toHaveCount(0);

  await applicant.getByRole("button", { name: "Confirm I will attend" }).click();
  await expect(applicant.getByText("Your viewing is confirmed.")).toBeVisible();
  await expect(applicant.getByText("Confirmed", { exact: true })).toBeVisible();

  await applicant.getByLabel("Day").fill(day);
  await applicant.getByRole("button", { name: "Show free times" }).click();
  const t0 = Date.now() - 1000;
  await applicant.getByRole("button", { name: "Move to 14:00" }).click();
  await expect(applicant.getByText("Your viewing has a new time.")).toBeVisible();
  await expect(applicant.getByText(/14:00 GMT/)).toBeVisible();

  const mail = await latestEmail(email, t0);
  expect(mail.subject).toContain("new time");
  const newLink = linkFrom(mail.text);
  expect(newLink).not.toBe(link);

  await applicant.goto(link);
  await expect(applicant.getByRole("heading", { name: "This link is not valid" })).toBeVisible();
  await applicant.goto(newLink);
  await expect(applicant.getByText(/14:00 GMT/)).toBeVisible();
  await ctx.close();
});

test("cancel frees the slot; the link then stops working", async ({ page, browser }, info) => {
  const [, day] = testDays(info);
  const email = uniqueEmail("cancel");
  const { link, adminUrl } = await bookAndGetLink(page, day, "11:00", email);

  const ctx = await browser.newContext(info.project.use);
  const applicant = await ctx.newPage();
  await applicant.goto(link);
  await applicant.getByText("Cancel the viewing").click();
  await applicant.getByRole("button", { name: "Cancel my viewing" }).click();
  await expect(applicant.getByRole("heading", { name: "Your viewing is cancelled" })).toBeVisible();
  await applicant.goto(link);
  await expect(applicant.getByRole("heading", { name: "This link is not valid" })).toBeVisible();
  await ctx.close();

  // Staff see it cancelled by the applicant.
  await page.goto(adminUrl);
  await expect(page.getByRole("article").getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.getByText(/Cancelled by the applicant/).first()).toBeVisible();
});

test("TEST-066: edited, random and malformed links all get the same page", async ({
  page,
}, info) => {
  const [, , day] = testDays(info);
  const { link } = await bookAndGetLink(page, day, "12:00", uniqueEmail("edit"));
  const token = link.split("/v/")[1];
  const edited = (token[0] === "A" ? "B" : "A") + token.slice(1);
  const bodies: string[] = [];
  for (const t of [edited, "x".repeat(43), "short", "abc$def", "A".repeat(44)]) {
    await page.context().clearCookies();
    await page.goto(`/v/${t}`);
    await expect(page.getByRole("heading", { name: "This link is not valid" })).toBeVisible();
    bodies.push(await page.locator("main").innerText());
  }
  expect(new Set(bodies).size).toBe(1);
});
