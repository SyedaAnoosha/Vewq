import Link from "next/link";
import type { DiaryViewing } from "@/lib/data/viewings";
import { dayLabel, londonDate, londonTime } from "@/lib/time";
import { StatusMark } from "@/components/StatusMark";
import styles from "@/app/(staff)/page.module.css";

/** Day-by-day list. The phone view of the diary, and the full list on any screen. */
export function AgendaList({
  days,
  rows,
  today,
  showAgent,
  backHref,
}: {
  days: string[];
  rows: DiaryViewing[];
  today: string;
  showAgent: boolean;
  backHref: string;
}) {
  const byDay = new Map(days.map((d) => [d, [] as DiaryViewing[]]));
  for (const row of rows) byDay.get(londonDate(row.starts_at))?.push(row);

  return (
    <>
      {days.map((day) => {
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
                    <Link
                      href={`/viewings/${v.id}?back=${encodeURIComponent(backHref)}`}
                      className={styles.what}
                    >
                      <span>
                        {v.property?.address_line1}, {v.property?.town}
                      </span>
                      <span className={styles.meta}>
                        {v.property?.ref_code} · {v.applicant_name}
                        {showAgent && v.agent ? ` · with ${v.agent.full_name}` : ""}
                      </span>
                    </Link>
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
