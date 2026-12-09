// All times are stored in UTC and shown in UK time (Europe/London, GMT/BST).
import { addDays, format, parseISO, startOfISOWeek } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { TIME_ZONE } from "@/lib/constants";

/** Today's date in London, as YYYY-MM-DD. */
export function londonToday(now: Date = new Date()): string {
  return formatInTimeZone(now, TIME_ZONE, "yyyy-MM-dd");
}

/** Accepts only a real YYYY-MM-DD date; anything else falls back to today. */
export function parseDateParam(value: string | undefined, now: Date = new Date()): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime())) {
    return value;
  }
  return londonToday(now);
}

/** Monday–Sunday London week containing `date`, as UTC instants [from, to). */
export function londonWeek(date: string) {
  const monday = startOfISOWeek(parseISO(date));
  const days = Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), "yyyy-MM-dd"));
  return {
    days,
    from: fromZonedTime(`${days[0]}T00:00:00`, TIME_ZONE),
    to: fromZonedTime(`${format(addDays(monday, 7), "yyyy-MM-dd")}T00:00:00`, TIME_ZONE),
    previous: format(addDays(monday, -7), "yyyy-MM-dd"),
    next: format(addDays(monday, 7), "yyyy-MM-dd"),
  };
}

/** "14:30" in London time. */
export function londonTime(iso: string): string {
  return formatInTimeZone(iso, TIME_ZONE, "HH:mm");
}

/** London calendar date of an instant, YYYY-MM-DD. */
export function londonDate(iso: string): string {
  return formatInTimeZone(iso, TIME_ZONE, "yyyy-MM-dd");
}

/** "Thu 10 Dec" for a YYYY-MM-DD date. */
export function dayLabel(date: string): string {
  return format(parseISO(date), "EEE d MMM");
}

/** "Mon 7 Dec – Sun 13 Dec 2026" */
export function weekLabel(days: string[]): string {
  return `${format(parseISO(days[0]), "EEE d MMM")} – ${format(parseISO(days[6]), "EEE d MMM yyyy")}`;
}

/** "10 Dec 2026, 14:30" in London time. */
export function londonDateTime(iso: string): string {
  return formatInTimeZone(iso, TIME_ZONE, "d MMM yyyy, HH:mm");
}

/** One London day as UTC instants [from, to). 23 or 25 hours long on clock-change days. */
export function londonDay(date: string) {
  return {
    from: fromZonedTime(`${date}T00:00:00`, TIME_ZONE),
    to: fromZonedTime(`${format(addDays(parseISO(date), 1), "yyyy-MM-dd")}T00:00:00`, TIME_ZONE),
    previous: format(addDays(parseISO(date), -1), "yyyy-MM-dd"),
    next: format(addDays(parseISO(date), 1), "yyyy-MM-dd"),
  };
}

/**
 * London wall-clock date + time -> UTC ISO string. Returns null for a time that does
 * not exist (e.g. 01:30 on the day clocks go forward) or for malformed input.
 */
export function londonToUtc(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const instant = fromZonedTime(`${date}T${time}:00`, TIME_ZONE);
  if (Number.isNaN(instant.getTime())) return null;
  // Round trip: a skipped wall-clock time comes back different.
  if (formatInTimeZone(instant, TIME_ZONE, "yyyy-MM-dd HH:mm") !== `${date} ${time}`) return null;
  // A repeated wall-clock time (clocks go back, 01:00–01:59 happens twice): take the
  // first one, still in BST, so the earlier moment is never skipped.
  const hourBefore = new Date(instant.getTime() - 3_600_000);
  if (formatInTimeZone(hourBefore, TIME_ZONE, "yyyy-MM-dd HH:mm") === `${date} ${time}`) {
    return hourBefore.toISOString();
  }
  return instant.toISOString();
}

/** "GMT" or "BST" for an instant. */
export function zoneLabel(iso: string): string {
  return formatInTimeZone(iso, TIME_ZONE, "zzz") === "GMT" ? "GMT" : "BST";
}

/** Minutes after local midnight in London (for placing blocks on a grid). */
export function londonMinutes(iso: string): number {
  const [h, m] = formatInTimeZone(iso, TIME_ZONE, "HH:mm").split(":").map(Number);
  return h * 60 + m;
}

/** "Wednesday 10 February 2027" for a YYYY-MM-DD date. */
export function longDayLabel(date: string): string {
  return format(parseISO(date), "EEEE d MMMM yyyy");
}

/** "Wed 10 Feb 2027, 14:30 GMT" in London time; with an end: "Wed 10 Feb 2027, 14:30–15:00 GMT". */
export function londonWhen(iso: string, endIso?: string): string {
  const end = endIso ? `–${formatInTimeZone(endIso, TIME_ZONE, "HH:mm")}` : "";
  return `${formatInTimeZone(iso, TIME_ZONE, "EEE d MMM yyyy, HH:mm")}${end} ${zoneLabel(iso)}`;
}

/** Quarter-hour times between two hours, e.g. ["08:00", "08:15", ...]. */
export function quarterHours(fromHour = 7, toHour = 20): string[] {
  const out: string[] = [];
  for (let h = fromHour; h < toHour; h++) {
    for (const m of ["00", "15", "30", "45"]) out.push(`${String(h).padStart(2, "0")}:${m}`);
  }
  return out;
}

/** True if the instant is still ahead of now. */
export function isFuture(iso: string, now: Date = new Date()): boolean {
  return Date.parse(iso) > now.getTime();
}

/** London minutes after midnight, right now. */
export function londonNowMinutes(now: Date = new Date()): number {
  return londonMinutes(now.toISOString());
}

/** Only diary URLs are accepted as a "back" target (no open redirects). */
export function safeDiaryHref(value: unknown, fallbackDate: string): string {
  if (
    typeof value === "string" &&
    /^\/calendar(\?(view=(day|week)&)?date=\d{4}-\d{2}-\d{2}|\?view=(day|week))?$/.test(value)
  ) {
    return value;
  }
  return `/calendar?view=week&date=${fallbackDate}`;
}
