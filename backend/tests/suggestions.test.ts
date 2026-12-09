// TEST-040…047 · suggest_slots: the best 3 (agent, time) pairs for a property on a day.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, asUser, clearViewingsOn, ids, emails } from "./helpers/stack";

const TUE = "2027-02-09";
const SAT = "2027-02-13";

type Suggestion = {
  agent_id: string;
  agent_name: string;
  starts_at: string;
  travel_minutes: number;
  travel_before: number | null;
  travel_after: number | null;
  day_load: number;
  score: number;
  reason: string;
};

let db: pg.Client;
let admin: SupabaseClient;
let tom: SupabaseClient;
let landlord: SupabaseClient;
let adminB: SupabaseClient;

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [TUE, SAT]);
  [admin, tom, landlord, adminB] = await Promise.all([
    asUser(emails.adminA),
    asUser(emails.tomA),
    asUser(emails.margaretA),
    asUser(emails.adminB),
  ]);
});
afterEach(() => clearViewingsOn(db, [TUE, SAT]));
afterAll(() => db?.end());

async function suggest(
  c: SupabaseClient,
  property: string,
  date: string,
  agent?: string,
) {
  const { data, error } = await c.rpc("suggest_slots", {
    p_property: property,
    p_date: date,
    p_agent: agent ?? null,
  });
  expect(error).toBeNull();
  return data as Suggestion[];
}

/** Every suggestion must be bookable on its own (book it, then undo). */
async function expectEachBookable(list: Suggestion[], property: string) {
  for (const s of list) {
    const { data } = await admin.rpc("book_viewing", {
      p_property: property,
      p_agent: s.agent_id,
      p_starts_at: s.starts_at,
      p_applicant_name: "Suggestion Check",
      p_applicant_email: "check@example.test",
    });
    expect(data, `${s.agent_name} ${s.starts_at}`).toMatchObject({ ok: true });
    await db.query("delete from public.viewings where id = $1", [data.id]);
  }
}

describe("suggest_slots", () => {
  it("TEST-040: returns 3 different, bookable options, best score first, each with a reason", async () => {
    const list = await suggest(admin, ids.propertyA1, TUE);
    expect(list).toHaveLength(3);
    const scores = list.map((s) => Number(s.score));
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    expect(new Set(list.map((s) => s.starts_at)).size).toBe(3);
    // Enough free agents on a test day: three different people (variety first).
    expect(new Set(list.map((s) => s.agent_id)).size).toBe(3);
    for (const s of list) expect(s.reason.length).toBeGreaterThan(3);
    await expectEachBookable(list, ids.propertyA1);
  });

  it("TEST-043: score = time of day, travel, workload and a clustering bonus", async () => {
    // Tom has one viewing at HB-104 (about 2 km from HB-101) ending 10:30.
    const { data } = await admin.rpc("book_viewing", {
      p_property: ids.propertyA4,
      p_agent: ids.tomA,
      p_starts_at: `${TUE}T10:00:00Z`,
      p_applicant_name: "Nearby Viewing",
      p_applicant_email: "nearby@example.test",
    });
    expect(data.ok).toBe(true);
    const list = await suggest(admin, ids.propertyA1, TUE, ids.tomA);
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      const hoursAfter9 =
        (Date.parse(s.starts_at) - Date.parse(`${TUE}T09:00:00Z`)) / 3_600_000;
      const travel = (s.travel_before ?? 0) + (s.travel_after ?? 0);
      const bonus = s.travel_before !== null && s.travel_before < 15 ? 8 : 0;
      const expected =
        100 -
        3 * Math.max(0, hoursAfter9) -
        1.5 * travel -
        4 * s.day_load +
        bonus;
      expect(Number(s.score)).toBeCloseTo(expected, 1);
      expect(s.day_load).toBe(1);
      expect(s.travel_minutes).toBe(travel);
    }
    // The option right after the HB-104 viewing explains the short trip.
    const after = list.find((s) => s.travel_before !== null);
    expect(after?.reason).toMatch(/\d+ min from HB-104/);
  });

  it("TEST-041: avoids busy agents and travel clashes", async () => {
    // Tom is busy at HB-107 across the morning.
    for (const t of ["09:00", "09:30", "10:00", "10:30"]) {
      const { data } = await admin.rpc("book_viewing", {
        p_property: ids.propertyA7,
        p_agent: ids.tomA,
        p_starts_at: `${TUE}T${t}:00Z`,
        p_applicant_name: "Busy Tom",
        p_applicant_email: "busy@example.test",
      });
      expect(data.ok).toBe(true);
    }
    const list = await suggest(admin, ids.propertyA1, TUE, ids.tomA);
    expect(list.length).toBeGreaterThan(0);
    // Earliest possible: 11:00 end + travel from HB-107, on the 15-minute grid.
    expect(
      list.every(
        (s) => Date.parse(s.starts_at) > Date.parse(`${TUE}T11:00:00Z`),
      ),
    ).toBe(true);
    await expectEachBookable(list, ids.propertyA1);
  });

  it("TEST-041b: refuses slots without time to travel to the agent's NEXT viewing", async () => {
    // Tom's only viewing: HB-107 at 12:00. HB-101 -> HB-107 needs `trip` minutes.
    const { data } = await admin.rpc("book_viewing", {
      p_property: ids.propertyA7,
      p_agent: ids.tomA,
      p_starts_at: `${TUE}T12:00:00Z`,
      p_applicant_name: "Later Viewing",
      p_applicant_email: "later@example.test",
    });
    expect(data.ok).toBe(true);
    const { rows } = await db.query(
      `select app.travel_minutes(a.lat, a.lng, b.lat, b.lng) as m
       from public.properties a, public.properties b where a.id = $1 and b.id = $2`,
      [ids.propertyA1, ids.propertyA7],
    );
    const trip: number = rows[0].m;
    expect(trip).toBeGreaterThan(0);
    const latestStart = Date.parse(`${TUE}T12:00:00Z`) - (30 + trip) * 60_000;

    const all = await suggest(admin, ids.propertyA1, TUE, ids.tomA);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) {
      const start = Date.parse(s.starts_at);
      const clashesAfter =
        start > latestStart && start < Date.parse(`${TUE}T12:00:00Z`);
      expect(
        clashesAfter,
        `${s.starts_at} leaves no time to reach HB-107`,
      ).toBe(false);
      if (start < Date.parse(`${TUE}T12:00:00Z`))
        expect(s.travel_after).toBe(trip);
    }

    // And booking the first refused start directly gives TRAVEL_GAP.
    const q = 15 * 60_000; // first start on the 15-minute grid after the last workable one
    const tooLate = new Date(Math.floor(latestStart / q) * q + q).toISOString();
    const res = await admin.rpc("book_viewing", {
      p_property: ids.propertyA1,
      p_agent: ids.tomA,
      p_starts_at: tooLate,
      p_applicant_name: "Too Late",
      p_applicant_email: "toolate@example.test",
    });
    expect(res.data).toMatchObject({ ok: false, code: "TRAVEL_GAP" });
  });

  it("TEST-042: respects the property's own viewing window", async () => {
    const list = await suggest(admin, ids.propertyA3, TUE);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((s) => s.starts_at >= `${TUE}T10:00:00`)).toBe(true);
  });

  it("TEST-044: no working hours -> no suggestions", async () => {
    expect(await suggest(admin, ids.propertyA1, SAT)).toEqual([]);
  });

  it("TEST-045: never suggests the past", async () => {
    expect(await suggest(admin, ids.propertyA1, "2025-02-04")).toEqual([]);
  });

  it("TEST-047: an agent only gets their own diary", async () => {
    const list = await suggest(tom, ids.propertyA1, TUE);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((s) => s.agent_id === ids.tomA)).toBe(true);
    expect(await suggest(tom, ids.propertyA1, TUE, ids.priyaA)).toEqual([]);
  });

  it("landlords and other agencies get nothing", async () => {
    expect(await suggest(landlord, ids.propertyA1, TUE)).toEqual([]);
    expect(await suggest(adminB, ids.propertyA1, TUE)).toEqual([]);
  });
});
