// Tenant isolation: a user of agency A can never see or reach agency B data,
// whatever path they try (list, direct id, filters, RPC). "Data peek" attack.
import { describe, it, expect, beforeAll } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asUser, anonClient, adminDb, ids, emails } from "./helpers/stack";

let adminA: SupabaseClient;
let adminB: SupabaseClient;
let viewingB: string;

beforeAll(async () => {
  adminA = await asUser(emails.adminA);
  adminB = await asUser(emails.adminB);
  const db = adminDb();
  await db.connect();
  const r = await db.query("select id from viewings where agency_id = $1 limit 1", [ids.agencyB]);
  viewingB = r.rows[0].id;
  await db.end();
});

describe("tenant isolation", () => {
  it("admin A lists only agency A rows in every table", async () => {
    for (const table of ["viewings", "properties", "profiles", "working_hours", "agencies"]) {
      const { data, error } = await adminA.from(table).select("agency_id:agency_id").limit(500);
      if (table === "agencies") {
        const res = await adminA.from("agencies").select("id");
        expect(res.error).toBeNull();
        expect(res.data!.map((r) => r.id)).toEqual([ids.agencyA]);
        continue;
      }
      expect(error, table).toBeNull();
      expect(data!.length, table).toBeGreaterThan(0);
      expect(data!.every((r) => r.agency_id === ids.agencyA), table).toBe(true);
    }
  });

  it("TEST-010: fetching an agency B viewing by id from agency A returns nothing", async () => {
    const { data, error } = await adminA.from("viewings").select("*").eq("id", viewingB);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("filtering on agency B's id from agency A returns nothing", async () => {
    const { data } = await adminA.from("viewings").select("id").eq("agency_id", ids.agencyB);
    expect(data).toEqual([]);
    const props = await adminA.from("properties").select("id").eq("id", ids.propertyB1);
    expect(props.data).toEqual([]);
  });

  it("the same viewing IS visible to its own agency admin (test is not vacuous)", async () => {
    const { data } = await adminB.from("viewings").select("id").eq("id", viewingB);
    expect(data).toHaveLength(1);
  });

  it("not signed in: every table is closed", async () => {
    const anon = anonClient();
    for (const table of ["viewings", "properties", "profiles", "agencies", "audit_log", "magic_links"]) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      // Either a permission error or zero rows; never data.
      expect(data ?? [], table).toEqual([]);
      if (!error) expect(data, table).toEqual([]);
    }
  });

  it("magic_links is unreadable even for an admin", async () => {
    const { data } = await adminA.from("magic_links").select("*").limit(1);
    expect(data ?? []).toEqual([]);
  });

  it("TEST-013: the database refuses a viewing that links agency A to an agency B property", async () => {
    const db = adminDb();
    await db.connect();
    await expect(
      db.query(
        `insert into viewings (agency_id, property_id, agent_id, starts_at, ends_at, applicant_name, applicant_email)
         values ($1, $2, $3, '2026-12-21 10:00+00', '2026-12-21 10:30+00', 'Test Person', 't@example.test')`,
        [ids.agencyA, ids.propertyB1, ids.tomA],
      ),
    ).rejects.toThrow(/foreign key/);
    await db.end();
  });
});
