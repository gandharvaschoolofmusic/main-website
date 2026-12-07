import { getCollectionWeek } from "./admin-overview-metrics";
import { calculateLessonPayoutMinor } from "./teacher-payout";

export interface PayoutReadinessLesson {
  startsAt: Date | string;
  status: string;
  lessonSource: string | null;
  enrollmentId: string | null;
  trialRequest: { id: string } | null;
  teacherId: string;
  payoutStatus: string;
  payoutAmountMinor: number | null;
  teacherProfile: {
    upiId?: string | null;
    payoutDayRate?: number | null;
    payoutNightRate?: number | null;
  } | null;
  enrollment: { customTeacherPayoutMinor: number | null } | null;
}

export function getPayoutPeriod(now: Date) {
  const { start: endExclusive, priorStart: start } = getCollectionWeek(now);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  });
  return { start, endExclusive,
    label: `${formatter.format(start)} – ${formatter.format(new Date(endExclusive.getTime() - 1))} · IST` };
}

export function getPayoutReadiness(lessons: PayoutReadinessLesson[], now: Date) {
  const period = getPayoutPeriod(now);
  let pendingMinor = 0, ready = 0, missingUpi = 0, paid = 0;
  const teachers = new Set<string>();
  for (const lesson of lessons) {
    const startsAt = new Date(lesson.startsAt);
    if (lesson.status !== "COMPLETED" || !lesson.enrollmentId ||
        lesson.lessonSource === "TRIAL" || lesson.trialRequest ||
        startsAt < period.start || startsAt >= period.endExclusive) continue;
    if (lesson.payoutStatus === "PAID") { paid++; continue; }
    const amount = lesson.payoutAmountMinor ?? calculateLessonPayoutMinor(
      startsAt, lesson.teacherProfile, lesson.lessonSource, lesson.enrollment?.customTeacherPayoutMinor,
    );
    if (amount <= 0) continue;
    pendingMinor += amount;
    teachers.add(lesson.teacherId);
    if (lesson.teacherProfile?.upiId?.trim()) ready++;
    else missingUpi++;
  }
  const pending = ready + missingUpi;
  return { periodLabel: period.label, pendingMinor, ready, missingUpi, paid,
    pendingTeachers: teachers.size,
    readinessPct: pending > 0 ? Math.round(ready / pending * 100) : 0 };
}
