// TEST-060…069 (DB level) · Applicant magic links: the "stolen link" attack.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import { adminDb, anonClient, asUser, clearViewingsOn, ids, emails, serviceClient } from "./helpers/stack";

const WED = "2027-02-10";
const at = (t: string) => `${WED}T${t}:00Z`;

let db: pg.Client;
let admin: SupabaseClient;
let tom: SupabaseClient;
let priya: SupabaseClient;
let adminB: SupabaseClient;
let service: SupabaseClient;

const newToken = () => randomBytes(32).toString("base64url");
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

beforeAll(async () => {
  db = adminDb();
  await db.connect();
  await clearViewingsOn(db, [WED]);
  [admin, tom, priya, adminB] = await Promise.all([
    asUser(emails.adminA),
    asUser(emails.tomA),
    asUser(emails.priyaA),
    asUser(emails.adminB),
  ]);
  service = serviceClient();
});
afterEach(() => clearViewingsOn(db, [WED]));
afterAll(() => db?.end());

/** Book Tom at HB-101 and issue a link. Returns the viewing id and the raw token. */
async function bookWithLink(start = at("10:00")) {
  const { data } = await admin.rpc("book_viewing", {
    p_property: ids.propertyA1,
    p_agent: ids.tomA,
    p_starts_at: start,
    p_applicant_name: "Lena Applicant",
    p_applicant_email: "lena@example.test",
  });
  expect(data.ok).toBe(true);
  const token = newToken();
  const issued = await admin.rpc("issue_magic_link", { p_viewing: data.id, p_hash_hex: hashOf(token) });
  expect(issued.data).toMatchObject({ ok: true });
  return { id: data.id as string, token };
}

const get = (token: string) => service.rpc("applicant_get", { p_hash_hex: hashOf(token) });

describe("issuing links", () => {
  it("TEST-060: the database stores only the SHA-256 hash, never the token", async () => {
    const { id, token } = await bookWithLink();
    const { rows } = await db.query("select encode(token_hash, 'hex') as h, expires_at from public.magic_links where viewing_id = $1", [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].h).toBe(hashOf(token));
    expect(rows[0].h).not.toContain(token);
    expect(token).toHaveLength(43);
  });

  it("expires at the earlier of 72 hours or the viewing start", async () => {
    const { id } = await bookWithLink();
    const { rows } = await db.query(
      "select l.expires_at, v.starts_at from public.magic_links l join public.viewings v on v.id = l.viewing_id where l.viewing_id = $1",
      [id],
    );
    const expected = Math.min(Date.now() + 72 * 3600_000, rows[0].starts_at.getTime());
    expect(Math.abs(rows[0].expires_at.getTime() - expected)).toBeLessThan(60_000);
  });

  it("only staff who can manage the viewing can issue a link", async () => {
    const { id } = await bookWithLink();
    expect((await priya.rpc("issue_magic_link", { p_viewing: id, p_hash_hex: hashOf(newToken()) })).data).toMatchObject({ code: "NOT_FOUND" });
    expect((await adminB.rpc("issue_magic_link", { p_viewing: id, p_hash_hex: hashOf(newToken()) })).data).toMatchObject({ code: "NOT_FOUND" });
    expect((await tom.rpc("issue_magic_link", { p_viewing: id, p_hash_hex: "nothex" })).data).toMatchObject({ code: "INVALID_INPUT" });
  });

  it("a new link replaces the old one", async () => {
    const { id, token } = await bookWithLink();
    const second = newToken();
    await tom.rpc("issue_magic_link", { p_viewing: id, p_hash_hex: hashOf(second) });
    expect((await get(token)).data).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await get(second)).data).toMatchObject({ ok: true });
  });
});

describe("applicant functions are for the web server only", () => {
  it("signed-in staff and anonymous callers cannot call them", async () => {
    const { token } = await bookWithLink();
    for (const c of [admin, anonClient()]) {
      const { data, error } = await c.rpc("applicant_get", { p_hash_hex: hashOf(token) });
      expect(data).toBeNull();
      expect(error).not.toBeNull();
    }
  });
});

describe("TEST-061: a valid link shows only safe fields", () => {
  it("no ids, no email, no phone", async () => {
    const { token } = await bookWithLink();
    const { data } = await get(token);
    expect(data).toMatchObject({
      ok: true,
      status: "booked",
      applicant_first_name: "Lena",
      agent_first_name: "Tom",
      agency_name: "Harbour & Birch Lettings",
    });
    const text = JSON.stringify(data);
    expect(text).not.toContain("lena@example.test");
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); // no uuids
  });
});

describe("TEST-062…064: confirm, move, cancel", () => {
  it("confirm sets confirmed; confirming again is harmless", async () => {
    const { id, token } = await bookWithLink();
    expect((await service.rpc("applicant_confirm", { p_hash_hex: hashOf(token) })).data).toMatchObject({ ok: true });
    expect((await service.rpc("applicant_confirm", { p_hash_hex: hashOf(token) })).data).toMatchObject({ ok: true });
    const { rows } = await db.query("select status from public.viewings where id = $1", [id]);
    expect(rows[0].status).toBe("confirmed");
    const audit = await db.query("select actor_kind, actor_id from public.audit_log where viewing_id = $1 and action = 'confirmed'", [id]);
    expect(audit.rows).toEqual([{ actor_kind: "applicant", actor_id: null }]);
  });

  it("move: lists free times, moves, kills the old link, activates the new one", async () => {
    const { id, token } = await bookWithLink();
    const slots = await service.rpc("applicant_slots", { p_hash_hex: hashOf(token), p_date: WED });
    expect(slots.data.ok).toBe(true);
    expect(slots.data.slots.length).toBeGreaterThan(0);
    const target = slots.data.slots.find((s: string) => Date.parse(s) === Date.parse(at("14:00")));
    expect(target).toBeDefined();

    const next = newToken();
    const moved = await service.rpc("applicant_reschedule", {
      p_hash_hex: hashOf(token),
      p_starts_at: target,
      p_new_hash_hex: hashOf(next),
    });
    expect(moved.data).toMatchObject({ ok: true, applicant_email: "lena@example.test" });
    const { rows } = await db.query("select starts_at, status from public.viewings where id = $1", [id]);
    expect(rows[0].starts_at.toISOString()).toBe(new Date(at("14:00")).toISOString());
    expect(rows[0].status).toBe("booked");

    expect((await get(token)).data).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await get(next)).data).toMatchObject({ ok: true });
  });

  it("move into a taken time is refused", async () => {
    const { token } = await bookWithLink();
    await admin.rpc("book_viewing", {
      p_property: ids.propertyA1, p_agent: ids.tomA, p_starts_at: at("15:00"),
      p_applicant_name: "Other Person", p_applicant_email: "other@example.test",
    });
    const moved = await service.rpc("applicant_reschedule", {
      p_hash_hex: hashOf(token), p_starts_at: at("15:00"), p_new_hash_hex: hashOf(newToken()),
    });
    expect(moved.data).toMatchObject({ ok: false, code: "SLOT_TAKEN_AGENT" });
  });

  it("cancel frees the slot and kills the link", async () => {
    const { id, token } = await bookWithLink();
    expect((await service.rpc("applicant_cancel", { p_hash_hex: hashOf(token) })).data).toMatchObject({ ok: true });
    const { rows } = await db.query("select status, cancel_reason from public.viewings where id = $1", [id]);
    expect(rows[0]).toEqual({ status: "cancelled", cancel_reason: "Cancelled by the applicant" });
    expect((await get(token)).data).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await service.rpc("applicant_cancel", { p_hash_hex: hashOf(token) })).data).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("TEST-065…068: every bad link fails the same way", () => {
  it("expired (including exactly at the viewing start)", async () => {
    const { id, token } = await bookWithLink();
    await db.query("update public.magic_links set expires_at = now() where viewing_id = $1", [id]);
    expect((await get(token)).data).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("edited, random, malformed and empty tokens", async () => {
    const { token } = await bookWithLink();
    const edited = (token[0] === "A" ? "B" : "A") + token.slice(1);
    const bad = [hashOf(edited), hashOf(newToken()), "zz", "", "' or 1=1 --", hashOf(token).toUpperCase()];
    for (const h of bad) {
      expect((await service.rpc("applicant_get", { p_hash_hex: h })).data).toEqual({ ok: false, code: "NOT_FOUND" });
      expect((await service.rpc("applicant_confirm", { p_hash_hex: h })).data).toEqual({ ok: false, code: "NOT_FOUND" });
    }
  });

  it("TEST-068: dead after a staff move or a staff cancel", async () => {
    const a = await bookWithLink(at("10:00"));
    await admin.rpc("reschedule_viewing", { p_id: a.id, p_starts_at: at("11:00") });
    expect((await get(a.token)).data).toEqual({ ok: false, code: "NOT_FOUND" });

    const b = await bookWithLink(at("13:00"));
    await admin.rpc("cancel_viewing", { p_id: b.id });
    expect((await get(b.token)).data).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("TEST-067: a link only ever touches its own viewing", async () => {
    const a = await bookWithLink(at("10:00"));
    const b = await bookWithLink(at("13:00"));
    await service.rpc("applicant_cancel", { p_hash_hex: hashOf(a.token) });
    const { rows } = await db.query("select id, status from public.viewings where id = any($1::uuid[]) order by starts_at", [[a.id, b.id]]);
    expect(rows.map((r) => r.status)).toEqual(["cancelled", "booked"]);
  });
});
