// Role permissions enforced by the database, not the UI. "Wrong role" attack.
import { describe, it, expect, beforeAll } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asUser, ids, emails } from "./helpers/stack";

let admin: SupabaseClient;
let agent: SupabaseClient;
let landlord: SupabaseClient;

beforeAll(async () => {
  admin = await asUser(emails.adminA);
  agent = await asUser(emails.tomA);
  landlord = await asUser(emails.margaretA);
});

describe("agent", () => {
  it("TEST-002: sees only their own diary", async () => {
    const { data, error } = await agent.from("viewings").select("agent_id");
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    expect(data!.every((v) => v.agent_id === ids.tomA)).toBe(true);
  });

  it("cannot read another agent's viewings, even by filter", async () => {
    const { data } = await agent.from("viewings").select("id").eq("agent_id", ids.priyaA);
    expect(data).toEqual([]);
  });

  it("sees only their own working hours", async () => {
    const { data } = await agent.from("working_hours").select("agent_id");
    expect(data!.every((w) => w.agent_id === ids.tomA)).toBe(true);
  });

  it("cannot read the audit log", async () => {
    const { data } = await agent.from("audit_log").select("*");
    expect(data).toEqual([]);
  });
});

describe("landlord", () => {
  it("sees only their own properties", async () => {
    const { data } = await landlord.from("properties").select("landlord_id");
    expect(data!.length).toBe(4);
    expect(data!.every((p) => p.landlord_id === ids.margaretA)).toBe(true);
  });

  it("cannot read the viewings table (it holds applicant personal data)", async () => {
    const { data } = await landlord.from("viewings").select("*");
    expect(data).toEqual([]);
  });

  it("gets own properties' viewings via landlord_viewings(), without applicant data", async () => {
    const { data, error } = await landlord.rpc("landlord_viewings", {
      p_from: "2026-12-01T00:00:00Z",
      p_to: "2027-12-31T00:00:00Z",
    });
    expect(error).toBeNull();
    expect(data.length).toBeGreaterThan(0);
    const keys = Object.keys(data[0]);
    expect(keys).not.toContain("applicant_name");
    expect(keys).not.toContain("applicant_email");
    expect(keys).not.toContain("applicant_phone");
    const own = new Set(["HB-101", "HB-102", "HB-103", "HB-104"]);
    expect(data.every((v: { ref_code: string }) => own.has(v.ref_code))).toBe(true);
  });

  it("sees only their own profile", async () => {
    const { data } = await landlord.from("profiles").select("id");
    expect(data).toEqual([{ id: ids.margaretA }]);
  });

  it("staff get nothing from landlord_viewings()", async () => {
    const { data } = await admin.rpc("landlord_viewings", {
      p_from: "2026-12-01T00:00:00Z",
      p_to: "2027-12-31T00:00:00Z",
    });
    expect(data).toEqual([]);
  });
});

describe("admin", () => {
  it("sees every agent's viewings in the agency", async () => {
    const { data } = await admin.from("viewings").select("agent_id");
    expect(new Set(data!.map((v) => v.agent_id)).size).toBe(3);
  });
});

describe("no direct writes for anyone (TEST-004, TEST-016)", () => {
  it("cannot insert, update or delete viewings directly", async () => {
    for (const client of [admin, agent, landlord]) {
      const ins = await client.from("viewings").insert({
        agency_id: ids.agencyA, property_id: ids.propertyA1, agent_id: ids.tomA,
        starts_at: "2026-12-21T10:00:00Z", ends_at: "2026-12-21T10:30:00Z",
        applicant_name: "X Y", applicant_email: "x@example.test",
      });
      expect(ins.error?.code).toBe("42501");
      const upd = await client.from("viewings").update({ notes: "hacked" }).eq("agency_id", ids.agencyA);
      expect(upd.error?.code).toBe("42501");
      const del = await client.from("viewings").delete().eq("agency_id", ids.agencyA);
      expect(del.error?.code).toBe("42501");
    }
  });

  it("TEST-016: nobody can change their own role or agency", async () => {
    for (const client of [agent, landlord]) {
      const { error } = await client.from("profiles").update({ role: "admin" }).eq("id", ids.tomA);
      expect(error?.code).toBe("42501");
    }
  });

  it("cannot write properties or audit log", async () => {
    const p = await landlord.from("properties").update({ town: "X" }).eq("id", ids.propertyA1);
    expect(p.error?.code).toBe("42501");
    const a = await admin.from("audit_log").insert({
      agency_id: ids.agencyA, viewing_id: ids.propertyA1, action: "created", actor_kind: "user",
    });
    expect(a.error?.code).toBe("42501");
  });
});
