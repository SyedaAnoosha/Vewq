import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dayLabel, londonDate, londonTime, londonToday, londonWeek, parseDateParam, weekLabel } from "@/lib/time";
import { StatusMark, type ViewingStatus } from "@/components/StatusMark";
import styles from "../page.module.css";

export const metadata = { title: "Diary · Vewq" };

type Row = {
  id: string;
  starts_at: string;
  status: ViewingStatus;
  applicant_name: string;
  property: { ref_code: string; address_line1: string; town: string } | null;
  agent: { full_name: string } | null;
};

// Initial diary: the week as an agenda list. (Day/week grids and booking come in PH-006.)
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const profile = await requireProfile(["admin", "agent"]);
  const { date } = await searchParams;
  const week = londonWeek(parseDateParam(typeof date === "string" ? date : undefined));
  const today = londonToday();

  // RLS decides what comes back: admin = whole agency, agent = own diary only.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("viewings")
    .select(
      "id, starts_at, status, applicant_name, property:properties(ref_code, address_line1, town), agent:profiles(full_name)",
    )
    .gte("starts_at", week.from.toISOString())
    .lt("starts_at", week.to.toISOString())
    .order("starts_at");

  const rows = (data ?? []) as unknown as Row[];
  const byDay = new Map(week.days.map((d) => [d, [] as Row[]]));
  for (const row of rows) byDay.get(londonDate(row.starts_at))?.push(row);

  return (
    <>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{profile.role === "admin" ? "Agency diary" : "My diary"}</h1>
          <p className={styles.sub}>{weekLabel(week.days)} · UK time</p>
        </div>
        <nav aria-label="Week" className={styles.weekNav}>
          <Link href={`/calendar?date=${week.previous}`}>‹ Previous</Link>
          <Link href="/calendar">This week</Link>
          <Link href={`/calendar?date=${week.next}`}>Next ›</Link>
        </nav>
      </div>

      {error && (
        <p role="alert" className={styles.empty}>
          The diary could not be loaded. Refresh the page to try again.
        </p>
      )}

      {week.days.map((day) => {
        const items = byDay.get(day) ?? [];
        return (
          <section key={day} className={styles.day} aria-labelledby={`d-${day}`}>
            <h2 id={`d-${day}`} className={styles.dayHeading} data-today={day === today}>
              {dayLabel(day)}
              {day === today && " · Today"}
            </h2>
            {items.length === 0 ? (
              <p className={styles.empty}>No viewings on {dayLabel(day)}.</p>
            ) : (
              <ul className={styles.list}>
                {items.map((v) => (
                  <li key={v.id} className={styles.row} data-status={v.status}>
                    <span className={styles.time}>{londonTime(v.starts_at)}</span>
                    <span className={styles.what}>
                      <span>
                        {v.property?.address_line1}, {v.property?.town}
                      </span>
                      <span className={styles.meta}>
                        {v.property?.ref_code} · {v.applicant_name}
                        {profile.role === "admin" && v.agent ? ` · with ${v.agent.full_name}` : ""}
                      </span>
                    </span>
                    <StatusMark status={v.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
