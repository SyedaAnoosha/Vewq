import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { londonDateTime } from "@/lib/time";
import styles from "../page.module.css";

export const metadata = { title: "Audit · Vewq" };

type AuditRow = {
  id: number;
  created_at: string;
  action: string;
  actor_kind: string;
  viewing_id: string;
};

// Admins only. Anyone else gets the same 404 as a page that does not exist.
export default async function AuditPage() {
  const profile = await requireProfile();
  if (profile.role !== "admin") notFound();

  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_log")
    .select("id, created_at, action, actor_kind, viewing_id")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as AuditRow[];

  return (
    <>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={styles.title}>Audit log</h1>
          <p className={styles.sub}>Who created, moved or cancelled each viewing. Newest first.</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>No changes recorded yet.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">When (UK time)</th>
              <th scope="col">Action</th>
              <th scope="col">By</th>
              <th scope="col">Viewing</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td data-label="When">{londonDateTime(r.created_at)}</td>
                <td data-label="Action">{r.action}</td>
                <td data-label="By">{r.actor_kind}</td>
                <td data-label="Viewing">{r.viewing_id.slice(0, 8)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
