import { differenceInCalendarDays, format, isSameYear } from "date-fns";

/** Consecutive items that happened on one calendar day, in the viewer's timezone. */
export type HistoryDay<T> = { key: string; label: string; items: T[] };

/** "Today", "Yesterday", "Tuesday, December 8" — the year only once it isn't this one. */
export const dayLabel = (date: Date, now: Date = new Date()): string => {
  const daysAgo = differenceInCalendarDays(now, date);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return format(date, isSameYear(date, now) ? "EEEE, MMMM d" : "MMMM d, yyyy");
};

/**
 * Splits a list already sorted by date into days, keeping its order (docs/quiz/user-stats-history.md,
 * "The dashboard's rows"). Only for a list in date order: sorted by anything else, one day would
 * come up as several headings.
 */
export function groupByDay<T>(items: T[], dateOf: (item: T) => string, now: Date = new Date()): HistoryDay<T>[] {
  const days: HistoryDay<T>[] = [];
  for (const item of items) {
    const date = new Date(dateOf(item));
    const key = format(date, "yyyy-MM-dd");
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(item);
    else days.push({ key, label: dayLabel(date, now), items: [item] });
  }
  return days;
}
