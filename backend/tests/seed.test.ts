// TEST-081 · The demo data that `docker compose up` loads: two separate agencies,
// every role, clock-change viewings, and only made-up example.test contact details.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type pg from "pg";
import { adminDb } from "./helpers/stack";

let db: pg.Client;
beforeAll(async () => {
  db = adminDb();
  await db.connect();
});
afterAll(() => db?.end());

describe("TEST-081 seed data", () => {
  it("has exactly two agencies, each with 1 admin, 5 agents and 4 landlords", async () => {
    const { rows } = await db.query(
      `select a.name, p.role::text as role, count(*)::int as n
       from public.profiles p join public.agencies a on a.id = p.agency_id
       group by 1, 2 order by 1, 2`,
    );
    expect(rows).toEqual([
      { name: "Harbour & Birch Lettings", role: "admin", n: 1 },
      { name: "Harbour & Birch Lettings", role: "agent", n: 5 },
      { name: "Harbour & Birch Lettings", role: "landlord", n: 4 },
      { name: "Kestrel Homes", role: "admin", n: 1 },
      { name: "Kestrel Homes", role: "agent", n: 5 },
      { name: "Kestrel Homes", role: "landlord", n: 4 },
    ]);
  });

  it("gives each agency its own 12 properties, with a location for travel time", async () => {
    const { rows } = await db.query(
      `select agency_id, count(*)::int as n, count(*) filter (where lat is null or lng is null)::int as no_loc
       from public.properties group by 1`,
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toMatchObject({ n: 12, no_loc: 0 });
  });

  it("every property's landlord and every viewing's agent belong to the same agency", async () => {
    const { rows } = await db.query(
      `select
         (select count(*)::int from public.properties pr join public.profiles l on l.id = pr.landlord_id
          where l.agency_id <> pr.agency_id or l.role <> 'landlord') as bad_landlords,
         (select count(*)::int from public.viewings v join public.profiles g on g.id = v.agent_id
          where g.agency_id <> v.agency_id or g.role <> 'agent') as bad_agents`,
    );
    expect(rows[0]).toEqual({ bad_landlords: 0, bad_agents: 0 });
  });

  it("includes viewings on both 2027 clock-change days, for both agencies", async () => {
    const { rows } = await db.query(
      `select (starts_at at time zone 'Europe/London')::date::text as day, count(distinct agency_id)::int as agencies
       from public.viewings
       where (starts_at at time zone 'Europe/London')::date in ('2027-03-28', '2027-10-31')
       group by 1 order by 1`,
    );
    expect(rows).toEqual([
      { day: "2027-03-28", agencies: 2 },
      { day: "2027-10-31", agencies: 2 },
    ]);
  });

  it("uses only example.test addresses (no real people)", async () => {
    const { rows } = await db.query(
      `select
         (select count(*)::int from auth.users where email not like '%@%example.test') as users,
         (select count(*)::int from public.profiles where email not like '%@%example.test') as profiles,
         (select count(*)::int from public.viewings where applicant_email not like '%@%example.test') as applicants`,
    );
    expect(rows[0]).toEqual({ users: 0, profiles: 0, applicants: 0 });
  });

  it("starts with an audit row for every seeded viewing", async () => {
    const { rows } = await db.query(
      `select count(*)::int as missing from public.viewings v
       where not exists (select 1 from public.audit_log a where a.viewing_id = v.id and a.action = 'created')`,
    );
    expect(rows[0].missing).toBe(0);
  });
});
