// Booking rules, enforced inside the database functions (not the UI).
// TEST-046, TEST-051…057, TEST-059 and the audit trail TEST-070/071.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import {
  adminDb,
  anonClient,
  asUser,
  cloneClient,
  clearViewingsOn,
  ids,
  emails,
} from "./helpers/stack";

// Test-only dates in February 2027 (GMT, so London time = UTC). No seed data on them.
const THU = "2027-02-04"; // Thursday: Tom works 09:00–17:30
const SAT = "2027-02-06"; // Saturday: nobody works
const at = (time: string, date = THU) => `${date}T${time}:00Z`;

let db: pg.Client;
let admin: SupabaseClient;
let tom: SupabaseClient;
let priya: SupabaseClient;
let landlord: SupabaseClient;
let adminB: SupabaseClient;

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [THU, SAT]);
  [admin, tom, priya, landlord, adminB] = await Promise.all([
    asUser(emails.adminA),
    asUser(emails.tomA),
    asUser(emails.priyaA),
    asUser(emails.margaretA),
    asUser(emails.adminB),
  ]);
});

afterEach(async () => {
  await clearViewingsOn(db, [THU, SAT]);
});

afterAll(async () => {
  await db?.end();
});

type Booking = {
  property?: string;
  agent?: string;
  start: string;
  name?: string;
  email?: string;
};

function book(client: SupabaseClient, b: Booking) {
  return client.rpc("book_viewing", {
    p_property: b.property ?? ids.propertyA1,
    p_agent: b.agent ?? ids.tomA,
    p_starts_at: b.start,
    p_applicant_name: b.name ?? "Test Applicant",
    p_applicant_email: b.email ?? "applicant@example.test",
  });
}

/** Books and expects success; returns the new viewing id. */
async function mustBook(client: SupabaseClient, b: Booking): Promise<string> {
  const { data, error } = await book(client, b);
  expect(error).toBeNull();
  expect(data).toMatchObject({ ok: true });
  return data.id as string;
}

async function codeOf(p: PromiseLike<{ data: any; error: any }>) {
  const { data, error } = await p;
  expect(error).toBeNull();
  expect(data.ok).toBe(false);
  return data.code as string;
}

async function travelMinutes(from: string, to: string): Promise<number> {
  const { rows } = await db.query(
    `select app.travel_minutes(a.lat, a.lng, b.lat, b.lng) as m
     from public.properties a, public.properties b where a.id = $1 and b.id = $2`,
    [from, to],
  );
  return rows[0].m;
}

const addMinutes = (iso: string, m: number) =>
  new Date(Date.parse(iso) + m * 60_000).toISOString();

describe("TEST-046: travel_minutes", () => {
  // 1 degree of latitude = 111.195 km on the 6371 km sphere.
  const km = (d: number) => d / 111.195;
  // ceil(km / 28 km/h * 60 + 8 min buffer)
  it.each([
    [0, 8],
    [6, 21],
    [12.4, 35],
  ])("%s km -> %s min", async (distance, expected) => {
    const { rows } = await db.query(
      "select app.travel_minutes(51, -2.6, $1::numeric, -2.6) as m",
      [51 + km(distance)],
    );
    expect(rows[0].m).toBe(expected);
  });
});

describe("book_viewing: clashes", () => {
  it("TEST-051: agent overlap is rejected", async () => {
    await mustBook(admin, { start: at("10:00") });
    expect(
      await codeOf(
        book(admin, { property: ids.propertyA4, start: at("10:15") }),
      ),
    ).toBe("SLOT_TAKEN_AGENT");
  });

  it("TEST-052: property overlap with a different agent is rejected", async () => {
    await mustBook(admin, { start: at("10:00") });
    expect(
      await codeOf(book(admin, { agent: ids.priyaA, start: at("10:15") })),
    ).toBe("SLOT_TAKEN_PROPERTY");
  });

  it("TEST-053: back-to-back viewings are allowed when no travel is needed", async () => {
    await mustBook(admin, { start: at("10:00") });
    await mustBook(admin, { start: at("10:30") }); // same agent, same property
    await mustBook(admin, { agent: ids.priyaA, start: at("11:00") }); // same property, other agent
  });

  it("TEST-054: travel gap is enforced before and after", async () => {
    const travel = await travelMinutes(ids.propertyA1, ids.propertyA7);
    expect(travel).toBeGreaterThan(0);
    await mustBook(admin, { start: at("12:00") }); // A1 12:00–12:30

    // After: A7 straight after A1 is too soon; after the travel time it is fine.
    expect(
      await codeOf(
        book(admin, { property: ids.propertyA7, start: at("12:30") }),
      ),
    ).toBe("TRAVEL_GAP");
    // Before: A7 ending at 12:00 leaves no time to reach A1.
    expect(
      await codeOf(
        book(admin, { property: ids.propertyA7, start: at("11:30") }),
      ),
    ).toBe("TRAVEL_GAP");
    const firstFine = addMinutes(at("12:30"), Math.ceil(travel / 15) * 15);
    await mustBook(admin, { property: ids.propertyA7, start: firstFine });
  });

  it("TEST-055: a cancelled slot can be booked again", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    const { data } = await admin.rpc("cancel_viewing", {
      p_id: id,
      p_reason: "Applicant changed plans",
    });
    expect(data).toMatchObject({ ok: true });
    await mustBook(admin, { start: at("10:00"), name: "Second Applicant" });
  });
});

describe("TEST-059: book_viewing input and calendar rules", () => {
  it("outside working hours", async () => {
    expect(await codeOf(book(admin, { start: at("08:30") }))).toBe(
      "OUTSIDE_HOURS",
    );
    expect(await codeOf(book(admin, { start: at("17:15") }))).toBe(
      "OUTSIDE_HOURS",
    ); // ends 17:45
    expect(await codeOf(book(admin, { start: at("10:00", SAT) }))).toBe(
      "OUTSIDE_HOURS",
    );
    await mustBook(admin, { start: at("17:00") }); // ends exactly 17:30
  });

  it("outside the property's own viewing window", async () => {
    // HB-103 only takes viewings 10:00–16:00.
    expect(
      await codeOf(
        book(admin, { property: ids.propertyA3, start: at("09:30") }),
      ),
    ).toBe("PROPERTY_UNAVAILABLE");
    await mustBook(admin, { property: ids.propertyA3, start: at("10:00") });
  });

  it("in the past", async () => {
    expect(await codeOf(book(admin, { start: "2025-02-04T10:00:00Z" }))).toBe(
      "IN_PAST",
    );
  });

  it("bad input", async () => {
    expect(await codeOf(book(admin, { start: at("10:05") }))).toBe(
      "INVALID_INPUT",
    ); // off the 15-min grid
    expect(
      await codeOf(book(admin, { start: at("10:00"), email: "not-an-email" })),
    ).toBe("INVALID_INPUT");
    expect(await codeOf(book(admin, { start: at("10:00"), name: " " }))).toBe(
      "INVALID_INPUT",
    );
    expect(await codeOf(book(admin, { start: "2030-02-04T10:00:00Z" }))).toBe(
      "INVALID_INPUT",
    ); // too far ahead
  });
});

describe("book_viewing: who may book", () => {
  it("an agent books for themself", async () => {
    await mustBook(tom, { start: at("10:00") });
  });

  it("an agent cannot book for another agent", async () => {
    expect(
      await codeOf(book(tom, { agent: ids.priyaA, start: at("10:00") })),
    ).toBe("FORBIDDEN");
  });

  it("a landlord cannot book", async () => {
    expect(await codeOf(book(landlord, { start: at("10:00") }))).toBe(
      "FORBIDDEN",
    );
  });

  it("another agency's admin gets NOT_FOUND, never a hint that the record exists", async () => {
    expect(await codeOf(book(adminB, { start: at("10:00") }))).toBe(
      "NOT_FOUND",
    );
    expect(
      await codeOf(
        book(admin, { property: ids.propertyB1, start: at("10:00") }),
      ),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(book(admin, { agent: ids.liamB, start: at("10:00") })),
    ).toBe("NOT_FOUND");
  });

  it("not signed in: the function cannot be called at all", async () => {
    const { data, error } = await book(anonClient(), { start: at("10:00") });
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });
});

describe("TEST-056: database backstop", () => {
  it("the exclusion constraint blocks an overlapping insert even without the function", async () => {
    await mustBook(admin, { start: at("10:00") });
    await expect(
      db.query(
        `insert into public.viewings (agency_id, property_id, agent_id, starts_at, ends_at,
                                      applicant_name, applicant_email)
         values ($1, $2, $3, $4, $4::timestamptz + interval '30 minutes', 'Sneaky Insert', 's@example.test')`,
        [ids.agencyA, ids.propertyA4, ids.tomA, at("10:15")],
      ),
    ).rejects.toMatchObject({ code: "23P01" });
  });
});

describe("reschedule_viewing", () => {
  it("moves a confirmed viewing, resets it to booked and bumps the version", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    await db.query(
      "update public.viewings set status = 'confirmed' where id = $1",
      [id],
    );
    const { data } = await admin.rpc("reschedule_viewing", {
      p_id: id,
      p_starts_at: at("14:00"),
    });
    expect(data).toMatchObject({ ok: true, id });
    const { rows } = await db.query(
      "select starts_at, status, version from public.viewings where id = $1",
      [id],
    );
    expect(rows[0].starts_at.toISOString()).toBe(
      new Date(at("14:00")).toISOString(),
    );
    expect(rows[0].status).toBe("booked");
    expect(rows[0].version).toBeGreaterThan(1);
  });

  it("can hand the viewing to another agent", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    const { data } = await admin.rpc("reschedule_viewing", {
      p_id: id,
      p_starts_at: at("10:00"),
      p_agent: ids.priyaA,
    });
    expect(data).toMatchObject({ ok: true });
    const { rows } = await db.query(
      "select agent_id from public.viewings where id = $1",
      [id],
    );
    expect(rows[0].agent_id).toBe(ids.priyaA);
  });

  it("does not clash with itself when moved by 15 minutes", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    const { data } = await admin.rpc("reschedule_viewing", {
      p_id: id,
      p_starts_at: at("10:15"),
    });
    expect(data).toMatchObject({ ok: true });
  });

  it("is rejected into a taken slot", async () => {
    await mustBook(admin, { start: at("10:00") });
    const id = await mustBook(admin, { start: at("11:00") });
    expect(
      await codeOf(
        admin.rpc("reschedule_viewing", { p_id: id, p_starts_at: at("10:00") }),
      ),
    ).toBe("SLOT_TAKEN_AGENT");
  });

  it("rejects a stale version (someone else changed it first)", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    expect(
      await codeOf(
        admin.rpc("reschedule_viewing", {
          p_id: id,
          p_starts_at: at("11:00"),
          p_version: 99,
        }),
      ),
    ).toBe("INVALID_STATE");
  });

  it("an agent cannot move another agent's viewing (looks missing)", async () => {
    const id = await mustBook(admin, { agent: ids.priyaA, start: at("10:00") });
    expect(
      await codeOf(
        tom.rpc("reschedule_viewing", { p_id: id, p_starts_at: at("11:00") }),
      ),
    ).toBe("NOT_FOUND");
  });

  it("an agent cannot hand their viewing to someone else", async () => {
    const id = await mustBook(tom, { start: at("10:00") });
    expect(
      await codeOf(
        tom.rpc("reschedule_viewing", {
          p_id: id,
          p_starts_at: at("10:00"),
          p_agent: ids.priyaA,
        }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("a cancelled viewing cannot be moved", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    await admin.rpc("cancel_viewing", { p_id: id });
    expect(
      await codeOf(
        admin.rpc("reschedule_viewing", { p_id: id, p_starts_at: at("11:00") }),
      ),
    ).toBe("INVALID_STATE");
  });

  it("TEST-057: two parallel moves into one slot: one wins, no deadlock", async () => {
    const a = await mustBook(admin, { start: at("09:00") });
    const b = await mustBook(admin, {
      agent: ids.priyaA,
      property: ids.propertyA4,
      start: at("09:00"),
    });
    const [c1, c2] = await Promise.all([
      cloneClient(admin),
      cloneClient(admin),
    ]);
    // Both try to move into Tom's 15:00 at HB-101.
    const results = await Promise.all([
      c1.rpc("reschedule_viewing", { p_id: a, p_starts_at: at("15:00") }),
      c2.rpc("reschedule_viewing", {
        p_id: b,
        p_starts_at: at("15:00"),
        p_agent: ids.tomA,
      }),
    ]);
    expect(results.every((r) => r.error === null)).toBe(true);
    expect(results.filter((r) => r.data.ok === true)).toHaveLength(1);
  });
});

describe("cancel_viewing", () => {
  it("cancels with a reason; cancelling twice is INVALID_STATE", async () => {
    const id = await mustBook(tom, { start: at("10:00") });
    expect(
      (await tom.rpc("cancel_viewing", { p_id: id, p_reason: "Applicant ill" }))
        .data,
    ).toMatchObject({
      ok: true,
    });
    const { rows } = await db.query(
      "select status, cancel_reason from public.viewings where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({
      status: "cancelled",
      cancel_reason: "Applicant ill",
    });
    expect(await codeOf(tom.rpc("cancel_viewing", { p_id: id }))).toBe(
      "INVALID_STATE",
    );
  });

  it("a landlord cannot cancel; another agency gets NOT_FOUND", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    expect(await codeOf(landlord.rpc("cancel_viewing", { p_id: id }))).toBe(
      "FORBIDDEN",
    );
    expect(await codeOf(adminB.rpc("cancel_viewing", { p_id: id }))).toBe(
      "NOT_FOUND",
    );
    // TEST-011: another agency cannot move it either, and learns nothing.
    expect(
      await codeOf(
        adminB.rpc("reschedule_viewing", {
          p_id: id,
          p_starts_at: at("11:00"),
        }),
      ),
    ).toBe("NOT_FOUND");
    expect(await codeOf(priya.rpc("cancel_viewing", { p_id: id }))).toBe(
      "NOT_FOUND",
    );
  });

  it("revokes the viewing's applicant links", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    await db.query(
      `insert into public.magic_links (agency_id, viewing_id, token_hash, expires_at)
       values ($1, $2::uuid, extensions.digest('test-token-' || $2::text, 'sha256'), now() + interval '1 day')`,
      [ids.agencyA, id],
    );
    await admin.rpc("cancel_viewing", { p_id: id });
    const { rows } = await db.query(
      "select revoked_at from public.magic_links where viewing_id = $1",
      [id],
    );
    expect(rows[0].revoked_at).not.toBeNull();
  });
});

describe("TEST-070/071: audit trail", () => {
  it("every change writes one row with who, what changed, and masked contact details", async () => {
    const id = await mustBook(tom, {
      start: at("10:00"),
      email: "jane.doe@example.test",
    });
    await tom.rpc("reschedule_viewing", { p_id: id, p_starts_at: at("11:00") });
    await tom.rpc("cancel_viewing", { p_id: id, p_reason: "No longer needed" });

    const { rows } = await db.query(
      "select action, actor_id, actor_kind, old_values, new_values from public.audit_log where viewing_id = $1 order by id",
      [id],
    );
    expect(rows.map((r) => r.action)).toEqual([
      "created",
      "rescheduled",
      "cancelled",
    ]);
    expect(
      rows.every((r) => r.actor_id === ids.tomA && r.actor_kind === "user"),
    ).toBe(true);

    const [created, moved, cancelled] = rows;
    expect(created.new_values.applicant_email).toBe("j***@e***.test");
    expect(JSON.stringify(rows)).not.toContain("jane.doe@example.test");
    // Only the fields that changed.
    expect(Object.keys(moved.new_values).sort()).toEqual([
      "ends_at",
      "starts_at",
    ]);
    expect(moved.old_values.starts_at).toBeDefined();
    expect(cancelled.new_values).toMatchObject({
      status: "cancelled",
      cancel_reason: "No longer needed",
    });
  });

  it("admins read the agency's audit log through RLS; nobody can edit it", async () => {
    const id = await mustBook(admin, { start: at("10:00") });
    const { data } = await admin
      .from("audit_log")
      .select("action")
      .eq("viewing_id", id);
    expect(data).toEqual([{ action: "created" }]);

    const { data: other } = await adminB
      .from("audit_log")
      .select("id")
      .eq("viewing_id", id);
    expect(other).toEqual([]);

    const upd = await admin
      .from("audit_log")
      .update({ action: "cancelled" })
      .eq("viewing_id", id);
    expect(upd.error?.code).toBe("42501");
    const del = await admin.from("audit_log").delete().eq("viewing_id", id);
    expect(del.error?.code).toBe("42501");
  });
});
