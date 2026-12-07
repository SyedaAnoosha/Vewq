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
