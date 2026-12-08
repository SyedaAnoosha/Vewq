// TEST-025 · Two windows: a booking made in one appears in the other without reloading.
import { test, expect } from "@playwright/test";
import { bookViaForm, clearDays, login, testDays, uniqueEmail } from "./helpers";

test.beforeEach(async ({}, info) => clearDays(testDays(info)));
test.afterAll(async ({}, info) => clearDays(testDays(info)));

test("a second window updates live", async ({ browser }, info) => {
  const [day] = testDays(info);
  const watcherCtx = await browser.newContext(info.project.use);
  const watcher = await watcherCtx.newPage();
  await login(watcher, "admin@harbour.example.test");
  await watcher.goto(`/calendar?view=day&date=${day}`);
  await expect(watcher.getByText("Live: changes appear as they happen")).toBeVisible({
    timeout: 10_000,
  });
  await expect(watcher.getByText("Realtime Person")).toHaveCount(0);

  const bookerCtx = await browser.newContext();
  const booker = await bookerCtx.newPage();
  await login(booker, "admin@harbour.example.test");
  await bookViaForm(booker, {
    property: "HB-102 · 7 Larkspur Terrace, Bristol",
    agent: "Callum Reid",
    date: day,
    time: "15:00",
    name: "Realtime Person",
    email: uniqueEmail("rt"),
  });
  await expect(booker.getByText("Viewing booked.")).toBeVisible();

  // No reload in the watcher window.
  await expect(
    watcher
      .getByRole("link", { name: /Realtime Person/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout: 5_000 });

  await watcherCtx.close();
  await bookerCtx.close();
});
