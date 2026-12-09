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
import { controlClass } from "@/components/ui/Field";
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

  const [{ rows: allRows, failed }, allAgents] = await Promise.all([
    viewingsBetween(range.from, range.to),
    bookableAgents(profile),
  ]);

  // Admin-only filter by agent. Agents see only their own diary anyway (RLS).
  const agentParam = typeof sp.agent === "string" ? sp.agent : "";
  const agentFilter = isAdmin && allAgents.some((a) => a.id === agentParam) ? agentParam : null;
  const agents = agentFilter ? allAgents.filter((a) => a.id === agentFilter) : allAgents;
  const rows = agentFilter ? allRows.filter((v) => v.agent_id === agentFilter) : allRows;
  /** Diary URL that keeps the current agent filter. */
  const diaryHref = (v: string, d?: string) =>
    `/calendar?${new URLSearchParams({ view: v, ...(d && { date: d }), ...(agentFilter && { agent: agentFilter }) })}`;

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
      href: diaryHref("day", d),
      today: d === today,
      items: rows.filter((v) => londonDate(v.starts_at) === d),
    }));
  }

  const prev = view === "day" ? day.previous : week.previous;
  const next = view === "day" ? day.next : week.next;
  const heading = isAdmin ? "Agency diary" : "My diary";
  const backHref = diaryHref(view, date);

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
          <Link href={diaryHref("day", date)} aria-current={view === "day" ? "page" : undefined}>
            Day
          </Link>
          <Link href={diaryHref("week", date)} aria-current={view === "week" ? "page" : undefined}>
            Week
          </Link>
        </nav>
        <nav
          aria-label={view === "day" ? "Day" : "Week"}
          className={`${styles.group} ${styles.nav}`}
        >
          <Link href={diaryHref(view, prev)}>‹ Previous</Link>
          <Link href={diaryHref(view)}>Today</Link>
          <Link href={diaryHref(view, next)}>Next ›</Link>
        </nav>
        {isAdmin && (
          <form method="get" action="/calendar" className={styles.filter}>
            <input type="hidden" name="view" value={view} />
            <input type="hidden" name="date" value={date} />
            <label htmlFor="agent-filter">Agent</label>
            <select
              id="agent-filter"
              name="agent"
              defaultValue={agentFilter ?? ""}
              className={controlClass}
            >
              <option value="">All agents</option>
              {allAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.filterButton}>
              Show
            </button>
          </form>
        )}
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
