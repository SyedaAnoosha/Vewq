// TEST-031/032 (UI layer) · A viewing on a UK clock-change day shows the right time for
// every user, on desktop and phone. Read-only: uses the seeded viewings, books nothing.
//   Sun 28 Mar 2027 (clocks go forward): Felix Moore, Tom, HB-102, 10:00 BST = 09:00 UTC
//   Sun 31 Oct 2027 (clocks go back):    Theo Jenkins, Tom, HB-105, 10:00 GMT = 10:00 UTC
import { test, expect, type Page } from "@playwright/test";
import { login, seededViewingId } from "./helpers";

const CASES = [
  {
    date: "2027-03-28",
    applicant: "Felix Moore",
    ref: "HB-102",
    when: "Sun 28 Mar 2027, 10:00–10:30 BST",
  },
  {
    date: "2027-10-31",
    applicant: "Theo Jenkins",
    ref: "HB-105",
    when: "Sun 31 Oct 2027, 10:00–10:30 GMT",
  },
] as const;

/** The viewing's link in the diary: a grid block on desktop, a list row on phone. */
const diaryLink = (page: Page, applicant: string) =>
  page
    .getByRole("link", { name: new RegExp(applicant) })
    .filter({ visible: true })
    .first();

for (const c of CASES) {
  test(`${c.date}: admin and agent both see ${c.applicant} at 10:00`, async ({ page }, info) => {
    const id = seededViewingId(c.applicant);

    for (const who of ["admin@harbour.example.test", "tom@harbour.example.test"]) {
      await page.context().clearCookies();
      await login(page, who);
      await page.goto(`/calendar?view=day&date=${c.date}`);
      const link = diaryLink(page, c.applicant);
      await expect(link, who).toBeVisible();
      // Desktop grid: the time is inside the block. Phone list: it sits in the same row.
      const entry =
        info.project.name === "phone" ? page.getByRole("listitem").filter({ has: link }) : link;
      await expect(entry).toContainText("10:00");
      await expect(entry).toContainText(c.ref);

      await page.goto(`/viewings/${id}`);
      await expect(page.getByText(c.when), who).toBeVisible();
    }
  });
}

test("browser in another time zone still sees UK time", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, timezoneId: "America/New_York" });
  const page = await context.newPage();
  await login(page, "admin@harbour.example.test");
  await page.goto(`/viewings/${seededViewingId("Felix Moore")}`);
  await expect(page.getByText(CASES[0].when)).toBeVisible();
  await context.close();
});
