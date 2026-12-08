// TEST-040…047 · suggest_slots: the best 3 (agent, time) pairs for a property on a day.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, asUser, clearViewingsOn, ids, emails } from "./helpers/stack";

const TUE = "2027-02-09";
const SAT = "2027-02-13";

type Suggestion = { agent_id: string; agent_name: string; starts_at: string; travel_minutes: number };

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

async function suggest(c: SupabaseClient, property: string, date: string, agent?: string) {
  const { data, error } = await c.rpc("suggest_slots", { p_property: property, p_date: date, p_agent: agent ?? null });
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
  it("TEST-040: returns up to 3 different, bookable options, earliest first", async () => {
    const list = await suggest(admin, ids.propertyA1, TUE);
    expect(list).toHaveLength(3);
    const starts = list.map((s) => Date.parse(s.starts_at));
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(new Set(starts).size).toBe(3);
    await expectEachBookable(list, ids.propertyA1);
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
    expect(list.every((s) => Date.parse(s.starts_at) > Date.parse(`${TUE}T11:00:00Z`))).toBe(true);
    await expectEachBookable(list, ids.propertyA1);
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
