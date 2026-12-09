// TEST-093 headers + cookies · TEST-094 stored XSS · TEST-095 no secrets in the client bundle.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { bookViaForm, clearDays, login, uniqueEmail } from "./helpers";

const repoRoot = join(__dirname, "..", "..", "..");

/** The stack's generated secrets (never in the repo; read from the secrets volume). */
function stackSecrets(): Record<string, string> {
  const text = execFileSync("docker", ["compose", "exec", "-T", "db", "cat", "/secrets/env"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^export (\w+)='(.*)'$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

test.describe("TEST-093 headers and cookies", () => {
  for (const path of ["/login", "/v/some-link-that-does-not-exist-000000000000"]) {
    test(`security headers on ${path}`, async ({ request }) => {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(h["content-security-policy"]).toContain("default-src 'self'");
      expect(h["x-frame-options"]).toBe("DENY");
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["referrer-policy"]).toBe("same-origin");
      expect(h["x-powered-by"]).toBeUndefined();
    });
  }

  test("session cookie is SameSite=Lax and scoped to the site", async ({ page, context }) => {
    await login(page, "admin@harbour.example.test");
    const auth = (await context.cookies()).filter((c) => c.name.startsWith("sb-vewq-auth-token"));
    expect(auth.length).toBeGreaterThan(0);
    for (const c of auth) {
      expect(c.sameSite).toBe("Lax"); // not sent on cross-site POSTs (CSRF)
      expect(c.path).toBe("/");
    }
  });
});

test.describe("TEST-094 applicant name is shown as text, never run as HTML", () => {
  const XSS = `<img src=x onerror="window.__xss=1">`;

  test("in the booking result, viewing page, diary and audit log", async ({ page }, info) => {
    const day = info.project.name === "phone" ? "2027-02-26" : "2027-02-19";
    clearDays([day]);
    let dialog = false;
    page.on("dialog", (d) => {
      dialog = true;
      return d.dismiss();
    });

    await login(page, "admin@harbour.example.test");
    await bookViaForm(page, {
      property: "HB-101 · Flat 2, 14 Quayside Row, Bristol",
      agent: "Tom Whitfield",
      date: day,
      time: "10:00",
      name: XSS,
      email: uniqueEmail("xss"),
    });
    await expect(page.getByText("Viewing booked.")).toBeVisible();

    const check = async (p: Page, where: string) => {
      await expect(p.getByText(XSS).filter({ visible: true }).first(), where).toBeVisible();
      expect(
        await p.evaluate(() => (window as unknown as { __xss?: number }).__xss),
        where,
      ).toBeUndefined();
      expect(await p.locator('img[src="x"]').count(), where).toBe(0);
    };
    await check(page, "viewing page");
    await page.goto(`/calendar?view=day&date=${day}`);
    await check(page, "diary");
    await page.goto("/audit");
    await check(page, "audit log");
    expect(dialog).toBe(false);
    clearDays([day]);
  });
});

test("TEST-095 the browser bundle holds no server secret", async ({ page, request }) => {
  const s = stackSecrets();
  const secrets = Object.entries(s).filter(
    ([k, v]) => v.length >= 16 && k !== "ANON_KEY" && /KEY|SECRET|PASSWORD/.test(k),
  );
  expect(secrets.length).toBeGreaterThan(0); // the check is not vacuous

  // Every script the login page and the diary load.
  const urls = new Set<string>();
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") urls.add(r.url());
  });
  await page.goto("/login");
  await login(page, "admin@harbour.example.test");
  await page.goto("/viewings/new");
  expect(urls.size).toBeGreaterThan(0);

  for (const url of urls) {
    const body = await (await request.get(url)).text();
    for (const [name, value] of secrets) {
      expect(body.includes(value), `${name} found in ${url}`).toBe(false);
    }
    expect(body.includes("service_role"), `"service_role" in ${url}`).toBe(false);
  }
});
