import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { bookableAgents, viewingsBetween } from "@/lib/data/viewings";
import {
  dayLabel,
  isFuture,
  londonTime,
  londonDate,
  londonDay,
  londonNowMinutes,
  londonToday,
  londonWeek,
  longDayLabel,
  parseDateParam,
  weekLabel,
} from "@/lib/time";
import { DiaryGrid, type GridColumn } from "@/components/calendar/DiaryGrid";
import { AgendaList } from "@/components/calendar/AgendaList";
import { RealtimeRefresher } from "@/components/calendar/RealtimeRefresher";
import { FormAlert } from "@/components/ui/FormAlert";
import { buttonClass } from "@/components/ui/Button";
import page from "../page.module.css";
import styles from "@/components/calendar/calendar.module.css";

export const metadata = { title: "Diary · Vewq" };

const newHref = (q: Record<string, string>) => `/viewings/new?${new URLSearchParams(q)}`;

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const profile = await requireProfile(["admin", "agent"]);
  const sp = await searchParams;
  const view = sp.view === "day" ? "day" : "week";
  const date = parseDateParam(typeof sp.date === "string" ? sp.date : undefined);
  const today = londonToday();
  const isAdmin = profile.role === "admin";

  const week = londonWeek(date);
  const day = londonDay(date);
  const range = view === "day" ? day : week;
  const days = view === "day" ? [date] : week.days;

  const [{ rows, failed }, agents] = await Promise.all([
    viewingsBetween(range.from, range.to),
    bookableAgents(profile),
  ]);

  let columns: GridColumn[];
  if (view === "day") {
    // One column per agent (admins see the whole team; an agent sees their own column).
    columns = agents.map((a) => ({
      key: a.id,
      label: a.full_name,
      items: rows.filter((v) => v.agent_id === a.id),
      slotHref: (time) => newHref({ date, time, agent: a.id }),
      slotLabel: (time) => `Book ${time} with ${a.full_name}`,
      today: date === today,
    }));
  } else {
    columns = week.days.map((d) => ({
      key: d,
      label: dayLabel(d),
      href: `/calendar?view=day&date=${d}`,
      today: d === today,
      items: rows.filter((v) => londonDate(v.starts_at) === d),
    }));
  }

  const prev = view === "day" ? day.previous : week.previous;
  const next = view === "day" ? day.next : week.next;
  const heading = isAdmin ? "Agency diary" : "My diary";
  const backHref = `/calendar?view=${view}&date=${date}`;

  // Summary for the range on screen.
  const live = rows.filter((v) => v.status !== "cancelled");
  const stats = [
    { label: view === "day" ? "Viewings today" : "Viewings this week", value: live.length },
    {
      label: "Confirmed",
      value: live.filter((v) => v.status === "confirmed").length,
      tone: "success",
    },
    {
      label: "Awaiting reply",
      value: live.filter((v) => v.status === "booked").length,
      tone: "info",
    },
    { label: "Cancelled", value: rows.length - live.length, tone: "muted" },
  ];
  const nextUp = live.find((v) => isFuture(v.starts_at));

  return (
    <>
      <div className={page.header}>
        <div>
          <span className="eyebrow">{profile.agencyName}</span>
          <h1 className={page.title}>{heading}</h1>
          <p className={page.sub}>
            {view === "day" ? longDayLabel(date) : weekLabel(week.days)} · UK time
          </p>
        </div>
        <Link href={newHref({ date: date < today ? today : date })} className={buttonClass}>
          New viewing
        </Link>
      </div>

      <section className={styles.stats} aria-label="Summary">
        {stats.map((st) => (
          <div key={st.label} className={styles.stat} data-tone={st.tone}>
            <span className={styles.statValue}>{st.value}</span>
            <span className={styles.statLabel}>{st.label}</span>
          </div>
        ))}
        <div className={`${styles.stat} ${styles.nextUp}`}>
          <span className={styles.statLabel}>Next up</span>
          {nextUp ? (
            <Link href={`/viewings/${nextUp.id}?back=${encodeURIComponent(backHref)}`}>
              <strong>{londonTime(nextUp.starts_at)}</strong>{" "}
              {dayLabel(londonDate(nextUp.starts_at))} · {nextUp.property?.ref_code} ·{" "}
              {nextUp.applicant_name}
            </Link>
          ) : (
            <span>Nothing else in this {view === "day" ? "day" : "week"}</span>
          )}
        </div>
      </section>

      <div className={styles.toolbar}>
        <nav aria-label="View" className={styles.seg}>
          <Link
            href={`/calendar?view=day&date=${date}`}
            aria-current={view === "day" ? "page" : undefined}
          >
            Day
          </Link>
          <Link
            href={`/calendar?view=week&date=${date}`}
            aria-current={view === "week" ? "page" : undefined}
          >
            Week
          </Link>
        </nav>
        <nav
          aria-label={view === "day" ? "Day" : "Week"}
          className={`${styles.group} ${styles.nav}`}
        >
          <Link href={`/calendar?view=${view}&date=${prev}`}>‹ Previous</Link>
          <Link href={`/calendar?view=${view}`}>Today</Link>
          <Link href={`/calendar?view=${view}&date=${next}`}>Next ›</Link>
        </nav>
      </div>

      <RealtimeRefresher supabaseUrl={serverEnv.publicSupabaseUrl} anonKey={serverEnv.anonKey} />

      {failed && (
        <FormAlert>The diary could not be loaded. Refresh the page to try again.</FormAlert>
      )}

      {view === "day" && columns.length === 0 ? (
        <p className={page.empty}>No agents to show.</p>
      ) : (
        <DiaryGrid
          columns={columns}
          nowMinutes={londonNowMinutes()}
          backHref={backHref}
          showAgent={isAdmin && view === "week"}
          label={
            view === "day" ? `Diary for ${longDayLabel(date)}` : `Diary for ${weekLabel(week.days)}`
          }
        />
      )}

      <div className={styles.agenda}>
        <AgendaList days={days} rows={rows} today={today} showAgent={isAdmin} backHref={backHref} />
      </div>
    </>
  );
}
