import { formatInViewerTimezone, formatToIST } from "@/lib/timezone";

export type StudentSessionSlot = {
  ist: string;
  studentLocal: string | null;
  nextDateIst: string;
};

/** Each booked weekday/time pair, with its next occurrence (including DST changes). */
export function getStudentSessionSchedule(
  lessons: { startsAt: Date | string; status: string }[],
  studentTimezone: string | null | undefined,
  now = new Date(),
): StudentSessionSlot[] {
  let timezone = studentTimezone;
  try {
    if (timezone) new Intl.DateTimeFormat("en", { timeZone: timezone }).format(now);
  } catch {
    timezone = null;
  }

  const upcoming = lessons
    .filter((lesson) => ["SCHEDULED", "RESCHEDULED"].includes(lesson.status))
    .map((lesson) => new Date(lesson.startsAt))
    .filter((date) => Number.isFinite(date.getTime()) && date >= now)
    .sort((a, b) => a.getTime() - b.getTime());
  const slots = new Map<string, StudentSessionSlot>();
  for (const date of upcoming) {
    const ist = formatToIST(date, "EEEE, h:mm a 'IST'");
    const studentLocal = timezone
      ? formatInViewerTimezone(date, timezone, "EEEE, h:mm a zzz")
      : null;
    const key = `${ist}|${studentLocal}`;
    if (!slots.has(key)) {
      slots.set(key, {
        ist,
        studentLocal,
        nextDateIst: formatToIST(date, "MMM d, yyyy"),
      });
    }
  }
  return [...slots.values()];
}
