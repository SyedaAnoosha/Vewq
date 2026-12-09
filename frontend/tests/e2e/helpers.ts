import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";

export const PASSWORD = "Vewq-demo-2026";
const repoRoot = join(__dirname, "..", "..", "..");

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
}

/**
 * Test-only weekdays in Feb 2027 (GMT, so UK time = UTC). Desktop and phone runs use
 * different weeks so they never touch each other's data.
 */
export function testDays(info: TestInfo) {
  const week =
    info.project.name === "phone"
      ? ["2027-02-22", "2027-02-23", "2027-02-24", "2027-02-25"]
      : ["2027-02-15", "2027-02-16", "2027-02-17", "2027-02-18"];
  return week;
}

/** Delete viewings (and their history) on the given London dates. Uses the DB container. */
export function clearDays(days: string[]) {
  const list = days.map((d) => `'${d}'`).join(",");
  execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "db",
      "psql",
      "-U",
      "postgres",
      "-q",
      "-c",
      `with gone as (delete from public.viewings where (starts_at at time zone 'Europe/London')::date in (${list}) returning id)
       delete from public.audit_log where viewing_id in (select id from gone)`,
    ],
    { cwd: repoRoot, stdio: "pipe" },
  );
}

/** Run one read-only SQL query in the DB container and return the first column of the first row. */
export function sqlValue(query: string): string {
  return execFileSync(
    "docker",
    ["compose", "exec", "-T", "db", "psql", "-U", "postgres", "-At", "-c", query],
    { cwd: repoRoot, stdio: "pipe", encoding: "utf8" },
  )
    .split(/\r?\n/)[0]
    .trim();
}

/** Id of a seeded viewing, found by applicant name (seed names are unique). */
export function seededViewingId(applicant: string): string {
  const id = sqlValue(
    `select id from public.viewings where applicant_name = '${applicant.replace(/'/g, "''")}' limit 1`,
  );
  if (!id)
    throw new Error(
      `Seed viewing for ${applicant} not found. Reset the stack (docker compose down -v).`,
    );
  return id;
}

/** Latest email to `to` in Mailpit, as plain text. Waits until it arrives. */
export async function latestEmail(
  to: string,
  after = 0,
): Promise<{ text: string; subject: string }> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(
      `http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const body = (await res.json()) as {
      messages: { ID: string; Subject: string; Created: string }[];
    };
    const fresh = body.messages.filter((m) => Date.parse(m.Created) > after);
    if (fresh.length > 0) {
      const msg = await (await fetch(`http://localhost:8025/api/v1/message/${fresh[0].ID}`)).json();
      return { text: msg.Text as string, subject: fresh[0].Subject };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email to ${to}`);
}

export function linkFrom(text: string): string {
  const m = text.match(/http:\/\/localhost:3000\/v\/[A-Za-z0-9_-]{43}/);
  if (!m) throw new Error("no link in email");
  return m[0];
}

/** Fill the booking form's manual fields and book. */
export async function bookViaForm(
  page: Page,
  o: { property: string; agent?: string; date: string; time: string; name: string; email: string },
) {
  await page.goto(`/viewings/new?date=${o.date}`);
  await page.getByLabel("Property").selectOption({ label: o.property });
  await page.getByLabel("Date").fill(o.date);
  if (o.agent) await page.getByLabel("Agent").selectOption({ label: o.agent });
  await page.getByLabel("Start time (UK)").selectOption(o.time);
  await page.getByLabel("Full name").fill(o.name);
  await page.getByLabel("Email").fill(o.email);
  await page.getByRole("button", { name: "Book viewing" }).click();
}

export const uniqueEmail = (tag: string) =>
  `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
