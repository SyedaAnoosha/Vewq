// TEST-014 · Live updates respect the same RLS as reads: a Harbour & Birch admin's
// realtime subscription never receives a Kestrel Homes change, and an agent never
// receives a colleague's. (The two-window UI test is frontend/tests/e2e/realtime.spec.ts.)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, asUser, clearViewingsOn, emails, ids } from "./helpers/stack";

const DAY = "2027-02-11"; // test-only Thursday (GMT, so UK time = UTC)

let db: pg.Client;
let adminA: SupabaseClient;
let tom: SupabaseClient;
let adminB: SupabaseClient;
const channels: [SupabaseClient, RealtimeChannel][] = [];

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [DAY]);
  [adminA, tom, adminB] = await Promise.all([
    asUser(emails.adminA),
    asUser(emails.tomA),
    asUser(emails.adminB),
  ]);
});

afterAll(async () => {
  for (const [c, ch] of channels) await c.removeChannel(ch);
  // Close the sockets too: a live subscriber makes Realtime check every later change
  // against RLS, which slows the 20-request race test that runs after this file.
  for (const c of [adminA, tom, adminB]) c?.realtime.disconnect();
  await clearViewingsOn(db, [DAY]);
  await db?.end();
});

/** Subscribe as this user; resolves once the subscription is live. Collects applicant names. */
async function listen(client: SupabaseClient, name: string): Promise<string[]> {
  const seen: string[] = [];
  const { data } = await client.auth.getSession();
  client.realtime.setAuth(data.session!.access_token);
  await new Promise<void>((resolve, reject) => {
    const ch = client
      .channel(`test-${name}-${Date.now()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "viewings" },
        (p) => {
          const row = (p.new ?? {}) as { applicant_name?: string };
          if (row.applicant_name) seen.push(row.applicant_name);
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") resolve();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
          reject(new Error(status));
      });
    channels.push([client, ch]);
  });
  return seen;
}

function book(
  client: SupabaseClient,
  property: string,
  agent: string,
  time: string,
  name: string,
) {
  return client.rpc("book_viewing", {
    p_property: property,
    p_agent: agent,
    p_starts_at: `${DAY}T${time}:00Z`,
    p_applicant_name: name,
    p_applicant_email: "live@example.test",
  });
}

const until = async (check: () => boolean, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end)
    await new Promise((r) => setTimeout(r, 100));
};

describe("TEST-014 realtime isolation", () => {
  it("each subscriber only hears about rows they are allowed to read", async () => {
    const seenByAdminA = await listen(adminA, "adminA");
    const seenByTom = await listen(tom, "tom");

    // Warm-up: on a fresh stack Realtime starts reading changes some seconds after the
    // first subscription. Touch one of Tom's viewings until both listeners hear it.
    const warm = await book(adminA, ids.propertyA1, ids.tomA, "09:00", "Warm Up");
    expect(warm.data.ok).toBe(true);
    const warmedUp = () => seenByAdminA.includes("Warm Up") && seenByTom.includes("Warm Up");
    for (let i = 0; i < 40 && !warmedUp(); i++) {
      await db.query("update public.viewings set notes = $2 where id = $1", [
        warm.data.id,
        `ping ${i}`,
      ]);
      await until(warmedUp, 1_000);
    }
    expect(warmedUp(), "Realtime never delivered the warm-up change").toBe(true);

    expect(
      (await book(adminB, ids.propertyB1, ids.liamB, "10:00", "Kestrel Secret"))
        .data.ok,
    ).toBe(true);
    expect(
      (await book(adminA, ids.propertyA1, ids.priyaA, "11:00", "Priya Private"))
        .data.ok,
    ).toBe(true);
    expect(
      (await book(adminA, ids.propertyA1, ids.tomA, "14:00", "Tom Visible"))
        .data.ok,
    ).toBe(true);

    // The test is not vacuous: the allowed events do arrive.
    await until(
      () =>
        seenByAdminA.includes("Tom Visible") &&
        seenByTom.includes("Tom Visible"),
    );
    expect(seenByAdminA).toContain("Priya Private");
    expect(seenByAdminA).toContain("Tom Visible");
    expect(seenByTom).toContain("Tom Visible");

    // Give any leak time to show up, then check none did.
    await new Promise((r) => setTimeout(r, 1500));
    expect(seenByAdminA).not.toContain("Kestrel Secret");
    expect(seenByTom).not.toContain("Kestrel Secret");
    expect(seenByTom).not.toContain("Priya Private");
  }, 90_000);
});
