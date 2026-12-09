import Link from "next/link";
import { notFound } from "next/navigation";
import { addDays } from "date-fns";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import styles from "../page.module.css";

export const metadata = { title: "Agents · Vewq" };

type Agent = { id: string; full_name: string; email: string; active: boolean };
type Hours = { agent_id: string; weekday: number; start_local: string; end_local: string };

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hhmm = (t: string) => t.slice(0, 5);

/** "Mon–Fri 09:00–17:30 · Sun 10:00–16:00": consecutive days with the same hours are joined. */
function hoursText(rows: Hours[]): string {
  const sorted = [...rows].sort((a, b) => a.weekday - b.weekday);
  const groups: { from: number; to: number; time: string }[] = [];
  for (const r of sorted) {
    const time = `${hhmm(r.start_local)}–${hhmm(r.end_local)}`;
    const last = groups.at(-1);
    if (last && last.time === time && last.to === r.weekday - 1) last.to = r.weekday;
    else groups.push({ from: r.weekday, to: r.weekday, time });
  }
  if (groups.length === 0) return "No working hours set";
  return groups
    .map((g) => `${g.from === g.to ? DAY[g.from] : `${DAY[g.from]}–${DAY[g.to]}`} ${g.time}`)
    .join(" · ");
}

// Admins only; agents and landlords get the same 404 as a page that does not exist.
// Every read runs as the signed-in admin, so RLS keeps it to their own agency.
export default async function AgentsPage() {
  const profile = await requireProfile();
  if (profile.role !== "admin") notFound();

  const supabase = await createClient();
  const now = new Date();
  const [agentsRes, hoursRes, viewingsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, active")
      .eq("role", "agent")
      .order("full_name"),
    supabase.from("working_hours").select("agent_id, weekday, start_local, end_local"),
    supabase
      .from("viewings")
      .select("agent_id")
      .neq("status", "cancelled")
      .gte("starts_at", now.toISOString())
      .lt("starts_at", addDays(now, 14).toISOString()),
  ]);
  const agents = (agentsRes.data ?? []) as Agent[];
  const hours = (hoursRes.data ?? []) as Hours[];
  const upcoming = new Map<string, number>();
  for (const v of viewingsRes.data ?? [])
    upcoming.set(v.agent_id, (upcoming.get(v.agent_id) ?? 0) + 1);

  return (
    <>
      <div className={styles.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={styles.title}>Agents</h1>
          <p className={styles.sub}>{agents.length} agents · working hours in UK time</p>
        </div>
      </div>

      {agents.length === 0 ? (
        <p className={styles.empty}>No agents in this agency yet.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Working hours</th>
              <th scope="col">Next 14 days</th>
            </tr>
          </thead>
          <tbody>
            {agents.map((a) => {
              const n = upcoming.get(a.id) ?? 0;
              return (
                <tr key={a.id}>
                  <td data-label="Name">
                    <Link href={`/calendar?view=week&agent=${a.id}`}>{a.full_name}</Link>
                    {!a.active && <span className={styles.sub}> (inactive)</span>}
                  </td>
                  <td data-label="Email">{a.email}</td>
                  <td data-label="Hours">{hoursText(hours.filter((h) => h.agent_id === a.id))}</td>
                  <td data-label="Next 14 days">
                    {n} {n === 1 ? "viewing" : "viewings"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
