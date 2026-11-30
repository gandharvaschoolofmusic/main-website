import { getTimezoneDayBounds, getLocalDateString, IST_TIMEZONE } from "./timezone";

export function getCollectionWeek(now: Date) {
  const today = getTimezoneDayBounds(now, IST_TIMEZONE).start;
  const weekday = new Date(`${getLocalDateString(now, IST_TIMEZONE)}T00:00:00Z`).getUTCDay();
  const dayIndex = (weekday + 6) % 7;
  const start = new Date(today.getTime() - dayIndex * 86400000);
  return { start, priorStart: new Date(start.getTime() - 7 * 86400000), dayIndex };
}

export function getCollectionBars(payments: { createdAt: Date | string; amountMinorUnits: number }[], now: Date) {
  const { start, dayIndex } = getCollectionWeek(now);
  const buckets = ["M", "T", "W", "T", "F", "S", "S"].map((day) => ({ day, minor: 0 }));
  for (const payment of payments) {
    const time = new Date(payment.createdAt).getTime();
    const index = Math.floor((time - start.getTime()) / 86400000);
    if (index >= 0 && index < 7 && time <= now.getTime()) buckets[index].minor += payment.amountMinorUnits;
  }
  const max = Math.max(...buckets.map(b => b.minor), 0);
  return buckets.map((b, i) => ({ day: b.day, amountRupees: b.minor / 100,
    heightPct: max > 0 && b.minor > 0 ? Math.max(Math.round(b.minor / max * 100), 20) : 0,
    isPeakOrCurrent: i === 6 || (i === dayIndex && b.minor > 0) }));
}

export function getOverviewLessonStatus(lesson: { status: string; startsAt: Date | string; durationMinutes: number }, now: Date) {
  if (lesson.status === "CANCELLED" || lesson.status === "COMPLETED") return lesson.status;
  const start = new Date(lesson.startsAt).getTime();
  if (now.getTime() >= start + (lesson.durationMinutes || 60) * 60000) return "ENDED";
  if (now.getTime() >= start) return "IN_PROGRESS";
  if (start - now.getTime() <= 30 * 60000) return "JOIN_OPENS";
  return "SCHEDULED";
}
