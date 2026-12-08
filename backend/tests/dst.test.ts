// TEST-031, TEST-032 · UK clock change. Working hours are stored as London wall-clock times, so the
// same "10:00" must map to a different UTC instant either side of a change.
// Tom works Sundays 10:00–16:00 (seed), so we can book on the change days themselves.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, asUser, clearViewingsOn, ids, emails } from "./helpers/stack";

const SPRING = "2027-03-28"; // Sun: 01:00 GMT -> 02:00 BST (UTC+1 after)
const AUTUMN = "2027-10-31"; // Sun: 02:00 BST -> 01:00 GMT (UTC+0 after)
const MON_BST = "2027-03-29"; // Mon after spring change: Tom works 09:00–17:30 BST

let db: pg.Client;
let admin: SupabaseClient;

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [SPRING, AUTUMN, MON_BST]);
  admin = await asUser(emails.adminA);
});
afterEach(() => clearViewingsOn(db, [SPRING, AUTUMN, MON_BST]));
afterAll(() => db?.end());

function book(start: string) {
  return admin.rpc("book_viewing", {
    p_property: ids.propertyA1,
    p_agent: ids.tomA,
    p_starts_at: start,
    p_applicant_name: "Clock Change",
    p_applicant_email: "clock@example.test",
  });
}

/** Stored times as London wall clock + the real length in minutes. */
async function stored(id: string) {
  const { rows } = await db.query(
    `select to_char(starts_at at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as start_local,
            to_char(ends_at at time zone 'Europe/London', 'HH24:MI') as end_local,
            extract(epoch from ends_at - starts_at) / 60 as minutes
     from public.viewings where id = $1`,
    [id],
  );
  return rows[0] as { start_local: string; end_local: string; minutes: number };
}

describe("TEST-031: spring forward (BST starts)", () => {
  it("10:00 London on the change day is 09:00 UTC, lasts 30 real minutes", async () => {
    const { data, error } = await book(`${SPRING}T09:00:00Z`);
    expect(error).toBeNull();
    expect(data).toMatchObject({ ok: true });
    const v = await stored(data.id);
    expect(v.start_local).toBe(`${SPRING} 10:00`);
    expect(v.end_local).toBe("10:30");
    expect(Number(v.minutes)).toBe(30);
  });

  it("09:00 GMT-thinking (08:00 UTC = 09:00 BST) is before Tom's 10:00 start", async () => {
    const { data } = await book(`${SPRING}T08:45:00Z`); // 09:45 BST
    expect(data).toMatchObject({ ok: false, code: "OUTSIDE_HOURS" });
  });

  it("last slot is 15:30 BST; 15:45 BST runs past 16:00", async () => {
    const ok = await book(`${SPRING}T14:30:00Z`);
    expect(ok.data).toMatchObject({ ok: true });
    const late = await book(`${SPRING}T14:45:00Z`);
    expect(late.data).toMatchObject({ ok: false, code: "OUTSIDE_HOURS" });
  });

  it("the Monday after: 09:00 BST = 08:00 UTC is bookable", async () => {
    const { data } = await book(`${MON_BST}T08:00:00Z`);
    expect(data).toMatchObject({ ok: true });
    expect((await stored(data.id)).start_local).toBe(`${MON_BST} 09:00`);
  });

  it("suggestions on the change day sit inside 10:00–15:30 London, on the 15-minute grid", async () => {
    const { data, error } = await admin.rpc("suggest_slots", {
      p_property: ids.propertyA1,
      p_date: SPRING,
      p_agent: ids.tomA,
    });
    expect(error).toBeNull();
    expect(data.length).toBeGreaterThan(0);
    for (const s of data as { starts_at: string }[]) {
      const { rows } = await db.query(
        `select to_char($1::timestamptz at time zone 'Europe/London', 'HH24:MI') as t`,
        [s.starts_at],
      );
      const [h, m] = rows[0].t.split(":").map(Number);
      const mins = h * 60 + m;
      expect(mins).toBeGreaterThanOrEqual(10 * 60);
      expect(mins).toBeLessThanOrEqual(15 * 60 + 30);
      expect(m % 15).toBe(0);
    }
  });
});

describe("TEST-032: fall back (GMT returns)", () => {
  it("10:00 London on the change day is 10:00 UTC", async () => {
    const { data } = await book(`${AUTUMN}T10:00:00Z`);
    expect(data).toMatchObject({ ok: true });
    const v = await stored(data.id);
    expect(v.start_local).toBe(`${AUTUMN} 10:00`);
    expect(Number(v.minutes)).toBe(30);
  });

  it("09:00 UTC is 09:00 GMT, before Tom starts", async () => {
    const { data } = await book(`${AUTUMN}T09:00:00Z`);
    expect(data).toMatchObject({ ok: false, code: "OUTSIDE_HOURS" });
  });
});
