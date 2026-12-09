import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { auditEntries } from "@/lib/data/audit";
import { bookableAgents } from "@/lib/data/viewings";
import { londonDateTime, londonToUtc } from "@/lib/time";
import { isId } from "@/lib/ids";
import { ChangeList } from "@/components/viewing/ChangeList";
import { controlClass } from "@/components/ui/Field";
import styles from "../page.module.css";

export const metadata = { title: "Audit · Vewq" };

const PAGE = 50;
const ACTIONS = [
  ["created", "Booked"],
  ["rescheduled", "Moved"],
  ["confirmed", "Confirmed"],
  ["cancelled", "Cancelled"],
  ["updated", "Updated"],
] as const;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

// Admins only. Anyone else gets the same 404 as a page that does not exist.
// RLS also limits audit_log to the admin's own agency.
export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const profile = await requireProfile();
  if (profile.role !== "admin") notFound();

  const sp = await searchParams;
  const action = ACTIONS.some(([k]) => k === one(sp.action)) ? one(sp.action) : "";
  const agent = isId(one(sp.agent)) ? one(sp.agent) : "";
  const from = isDate(one(sp.from)) ? one(sp.from) : "";
  const to = isDate(one(sp.to)) ? one(sp.to) : "";
  const before = /^\d+$/.test(one(sp.before)) ? Number(one(sp.before)) : undefined;

  // Dates are UK days: from 00:00 on `from` up to 00:00 the day after `to`.
  const dayAfter = (d: string) => {
    const t = new Date(`${d}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + 1);
    return t.toISOString().slice(0, 10);
  };
  const [rows, agents] = await Promise.all([
    auditEntries({
      limit: PAGE + 1,
      action: action || undefined,
      agentId: agent || undefined,
      from: from ? (londonToUtc(from, "00:00") ?? undefined) : undefined,
      to: to ? (londonToUtc(dayAfter(to), "00:00") ?? undefined) : undefined,
      beforeId: before,
    }),
    bookableAgents(profile),
  ]);
  const shown = rows.slice(0, PAGE);
  const more = rows.length > PAGE;
  const filters = new URLSearchParams({
    ...(action && { action }),
    ...(agent && { agent }),
    ...(from && { from }),
    ...(to && { to }),
  });
  const olderHref = `/audit?${new URLSearchParams([...filters, ["before", String(shown.at(-1)?.id ?? "")]])}`;
  const filtered = filters.size > 0;

  return (
    <>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={styles.title}>Audit log</h1>
          <p className={styles.sub}>
            Who created, moved or cancelled each viewing, and what changed. Newest first, {PAGE} per
            page.
          </p>
        </div>
      </div>

      <form
        method="get"
        action="/audit"
        className={styles.filters}
        aria-label="Filter the audit log"
      >
        <label>
          Action
          <select name="action" defaultValue={action} className={controlClass}>
            <option value="">All actions</option>
            {ACTIONS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Agent
          <select name="agent" defaultValue={agent} className={controlClass}>
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          From (UK date)
          <input type="date" name="from" defaultValue={from} className={controlClass} />
        </label>
        <label>
          To (UK date)
          <input type="date" name="to" defaultValue={to} className={controlClass} />
        </label>
        <div className={styles.filterActions}>
          <button type="submit" className={styles.filterButton}>
            Apply
          </button>
          {filtered && <Link href="/audit">Clear</Link>}
        </div>
      </form>

      {shown.length === 0 ? (
        <p className={styles.empty}>
          {filtered || before ? "No changes match these filters." : "No changes recorded yet."}
        </p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">When (UK time)</th>
              <th scope="col">Action</th>
              <th scope="col">By</th>
              <th scope="col">What changed</th>
              <th scope="col">Viewing</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td data-label="When">{londonDateTime(r.at)}</td>
                <td data-label="Action">{r.actionLabel}</td>
                <td data-label="By">{r.by}</td>
                <td data-label="Changed">
                  <ChangeList changes={r.changes} />
                </td>
                <td data-label="Viewing">
                  {r.viewingExists ? (
                    <Link href={`/viewings/${r.viewingId}`}>Open</Link>
                  ) : (
                    <span className={styles.muted}>Removed</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {(more || before) && (
        <nav className={styles.pager} aria-label="Audit pages">
          {before && <Link href={`/audit?${filters}`}>« Newest</Link>}
          {more && <Link href={olderHref}>Older changes ›</Link>}
        </nav>
      )}
    </>
  );
}
