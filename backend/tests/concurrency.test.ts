// TEST-050 · "Double click" attack: 20 people book the same slot at the same moment.
// Exactly one may win. Every request is a separate HTTP call through the gateway to
// PostgREST, so each runs on its own database connection: real concurrency.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, asUser, cloneClient, clearViewingsOn, ids, emails } from "./helpers/stack";

// Dedicated test-only date (Wed 3 Feb 2027, GMT so London time = UTC). No seed data here.
const TEST_DATE = "2027-02-03";
const SLOT = "2027-02-03T10:00:00Z";
const RUNS = 10;

let db: pg.Client;
let clients: SupabaseClient[];

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [TEST_DATE]);
  // The admin and the agent themself both try to book Tom: 20 independent clients.
  const admin = await asUser(emails.adminA);
  const tom = await asUser(emails.tomA);
  clients = await Promise.all(
    Array.from({ length: 20 }, (_, i) => cloneClient(i % 2 === 0 ? admin : tom)),
  );
});

afterEach(async () => {
  await clearViewingsOn(db, [TEST_DATE]);
});

afterAll(async () => {
  await db?.end();
});

async function race(slot: { p_property: string; p_agent: string; p_starts_at: string }) {
  return Promise.all(
    clients.map((c, i) =>
      c.rpc("book_viewing", {
        ...slot,
        p_applicant_name: `Race Tester ${i}`,
        p_applicant_email: `race${i}@example.test`,
      }),
    ),
  );
}

describe("TEST-050: 20 simultaneous bookings for one slot", () => {
  it(`exactly 1 succeeds and 19 get SLOT_TAKEN, ${RUNS} runs in a row`, async () => {
    for (let run = 1; run <= RUNS; run++) {
      const results = await race({ p_property: ids.propertyA1, p_agent: ids.tomA, p_starts_at: SLOT });

      expect(results.every((r) => r.error === null), `run ${run}: transport errors`).toBe(true);
      const ok = results.filter((r) => r.data?.ok === true);
      const rejected = results.filter((r) => r.data?.ok === false);
      expect(ok, `run ${run}`).toHaveLength(1);
      expect(rejected, `run ${run}`).toHaveLength(19);
      expect(new Set(rejected.map((r) => r.data.code))).toEqual(new Set(["SLOT_TAKEN_AGENT"]));

      const { rows } = await db.query(
        `select count(*)::int as n from public.viewings
         where agent_id = $1 and starts_at = $2 and status <> 'cancelled'`,
        [ids.tomA, SLOT],
      );
      expect(rows[0].n, `run ${run}: rows in DB`).toBe(1);

      await clearViewingsOn(db, [TEST_DATE]);
    }
  });

  it("20 bookings of one property with different agents: exactly 1 succeeds", async () => {
    // Admin books the same property for Tom, Priya and Callum at once.
    const admin = await asUser(emails.adminA);
    const adminClients = await Promise.all(Array.from({ length: 20 }, () => cloneClient(admin)));
    const agents = [ids.tomA, ids.priyaA, ids.callumA];
    const results = await Promise.all(
      adminClients.map((c, i) =>
        c.rpc("book_viewing", {
          p_property: ids.propertyA1,
          p_agent: agents[i % 3],
          p_starts_at: SLOT,
          p_applicant_name: `Race Tester ${i}`,
          p_applicant_email: `race${i}@example.test`,
        }),
      ),
    );
    const ok = results.filter((r) => r.data?.ok === true);
    expect(ok).toHaveLength(1);
    const codes = new Set(results.filter((r) => r.data?.ok === false).map((r) => r.data.code));
    // Losers with the winner's agent see the agent clash first; others see the property clash.
    expect([...codes].every((c) => c === "SLOT_TAKEN_AGENT" || c === "SLOT_TAKEN_PROPERTY")).toBe(true);
    const { rows } = await db.query(
      `select count(*)::int as n from public.viewings
       where property_id = $1 and starts_at = $2 and status <> 'cancelled'`,
      [ids.propertyA1, SLOT],
    );
    expect(rows[0].n).toBe(1);
  });
});
