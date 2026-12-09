import "server-only";
import { createClient } from "@/lib/supabase/server";
import { londonDateTime } from "@/lib/time";

// Audit history, read as the signed-in user. RLS returns rows to agency admins only,
// so anyone else simply gets an empty list.

type Raw = {
  id: number;
  viewing_id: string;
  action: string;
  actor_kind: string;
  actor_id: string | null;
  created_at: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
};

export type Change = { field: string; from: string | null; to: string | null };

export type AuditEntry = {
  id: number;
  viewingId: string;
  /** False when the viewing row is gone (removed by a test or a reset); the audit row stays. */
  viewingExists: boolean;
  action: string;
  actionLabel: string;
  by: string;
  at: string;
  changes: Change[];
};

const ACTION_LABEL: Record<string, string> = {
  created: "Booked",
  rescheduled: "Moved",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  updated: "Updated",
};

// Order and wording of the fields we show. ends_at is left out: it always follows starts_at.
const FIELDS: [key: string, label: string][] = [
  ["starts_at", "Time"],
  ["agent_id", "Agent"],
  ["property_id", "Property"],
  ["status", "Status"],
  ["applicant_name", "Applicant"],
  ["applicant_email", "Email"],
  ["applicant_phone", "Phone"],
  ["notes", "Notes"],
  ["cancel_reason", "Reason"],
];

const STATUS: Record<string, string> = {
  booked: "Booked",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

export type AuditFilter = {
  viewingId?: string;
  limit?: number;
  /** created | rescheduled | confirmed | cancelled | updated */
  action?: string;
  /** Only changes to this agent's viewings. */
  agentId?: string;
  /** Instants (ISO) bounding created_at: from inclusive, to exclusive. */
  from?: string;
  to?: string;
  /** Paging: only rows older than this audit id. */
  beforeId?: number;
};

export async function auditEntries(opts: AuditFilter = {}): Promise<AuditEntry[]> {
  const supabase = await createClient();
  let q = supabase
    .from("audit_log")
    .select("id, viewing_id, action, actor_kind, actor_id, created_at, old_values, new_values");
  if (opts.viewingId) q = q.eq("viewing_id", opts.viewingId).order("id");
  else {
    if (opts.action) q = q.eq("action", opts.action);
    if (opts.from) q = q.gte("created_at", opts.from);
    if (opts.to) q = q.lt("created_at", opts.to);
    if (opts.beforeId) q = q.lt("id", opts.beforeId);
    if (opts.agentId) {
      const { data: mine } = await supabase
        .from("viewings")
        .select("id")
        .eq("agent_id", opts.agentId);
      q = q.in(
        "viewing_id",
        (mine ?? []).map((v) => v.id).concat(["00000000-0000-0000-0000-000000000000"]),
      );
    }
    q = q.order("id", { ascending: false }).limit(opts.limit ?? 50);
  }
  const { data } = await q;
  const rows = (data ?? []) as Raw[];

  // Resolve ids to names in two small queries (audit_log has no foreign keys to embed).
  const people = new Set<string>();
  const props = new Set<string>();
  for (const r of rows) {
    if (r.actor_id) people.add(r.actor_id);
    for (const v of [r.old_values, r.new_values]) {
      if (typeof v?.agent_id === "string") people.add(v.agent_id);
      if (typeof v?.property_id === "string") props.add(v.property_id);
    }
  }
  const names = new Map<string, string>();
  const refs = new Map<string, string>();
  const live = new Set<string>();
  const viewingIds = [...new Set(rows.map((r) => r.viewing_id))];
  await Promise.all([
    viewingIds.length
      ? supabase
          .from("viewings")
          .select("id")
          .in("id", viewingIds)
          .then(({ data: d }) => d?.forEach((v) => live.add(v.id)))
      : null,
    people.size
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", [...people])
          .then(({ data: d }) => d?.forEach((p) => names.set(p.id, p.full_name)))
      : null,
    props.size
      ? supabase
          .from("properties")
          .select("id, ref_code, address_line1")
          .in("id", [...props])
          .then(({ data: d }) =>
            d?.forEach((p) => refs.set(p.id, `${p.ref_code} · ${p.address_line1}`)),
          )
      : null,
  ]);

  const show = (key: string, v: unknown): string | null => {
    if (v === null || v === undefined || v === "") return null;
    const s = String(v);
    if (key === "starts_at") return londonDateTime(s);
    if (key === "agent_id") return names.get(s) ?? "another agent";
    if (key === "property_id") return refs.get(s) ?? "another property";
    if (key === "status") return STATUS[s] ?? s;
    return s;
  };

  return rows.map((r) => {
    const changes: Change[] = [];
    for (const [key, field] of FIELDS) {
      const inOld = !!r.old_values && key in r.old_values;
      const inNew = !!r.new_values && key in r.new_values;
      if (!inOld && !inNew) continue;
      // For a new booking, list the key facts only (not every applicant detail).
      if (
        r.action === "created" &&
        !["starts_at", "agent_id", "property_id", "applicant_name"].includes(key)
      )
        continue;
      changes.push({
        field,
        from: inOld ? show(key, r.old_values![key]) : null,
        to: inNew ? show(key, r.new_values![key]) : null,
      });
    }
    return {
      id: r.id,
      viewingId: r.viewing_id,
      viewingExists: live.has(r.viewing_id),
      action: r.action,
      actionLabel: ACTION_LABEL[r.action] ?? r.action,
      by:
        r.actor_kind === "applicant"
          ? "The applicant"
          : r.actor_kind === "system"
            ? "System (demo data)"
            : (names.get(r.actor_id ?? "") ?? "Staff"),
      at: r.created_at,
      changes,
    };
  });
}
