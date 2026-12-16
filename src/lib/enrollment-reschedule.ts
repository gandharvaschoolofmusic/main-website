import type { PrismaClient } from "@prisma/client";
import { calculateLessonPayoutMinor } from "./teacher-payout";
import { formatToIST } from "./timezone";

export class ScheduleError extends Error {}

export type SeriesRequest = {
  lessonId: string;
  enrollmentId: string;
  startsAt: string;
  expected: { id: string; startsAt: string }[];
};

const stale =
  "The schedule changed. Refresh the enrollment and review the lessons again.";

export async function moveEnrollmentSeries(
  db: PrismaClient,
  request: SeriesRequest,
) {
  const target = new Date(request.startsAt);
  if (!Number.isFinite(target.getTime()) || target.getTime() <= Date.now()) {
    throw new ScheduleError("Choose a future date and time.");
  }
  return db.$transaction(
    async (tx) => {
      const anchor = await tx.lesson.findFirst({
        where: {
          id: request.lessonId,
          enrollmentId: request.enrollmentId,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          groupRoomId: null,
          startsAt: { gt: new Date() },
        },
        select: { studentId: true, startsAt: true },
      });
      if (!anchor) throw new ScheduleError(stale);
      const shift = target.getTime() - anchor.startsAt.getTime();
      if (!shift) throw new ScheduleError("Choose a different date or time.");

      const contact = {
        select: { id: true, name: true, email: true, timezone: true },
      };
      const lessons = await tx.lesson.findMany({
        where: {
          enrollmentId: request.enrollmentId,
          studentId: anchor.studentId,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          groupRoomId: null,
          OR: [{ id: request.lessonId }, { startsAt: { gt: anchor.startsAt } }],
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          startsAt: true,
          durationMinutes: true,
          teacherId: true,
          lessonSource: true,
          payoutStatus: true,
          payoutAmountMinor: true,
          instrument: true,
          student: contact,
          teacher: contact,
          teacherProfile: {
            select: { payoutDayRate: true, payoutNightRate: true },
          },
          enrollment: { select: { customTeacherPayoutMinor: true } },
        },
      });
      // Derive the scope from the database. The preview only guards against stale edits.
      const expected = new Map(
        request.expected.map((l) => [l.id, Date.parse(l.startsAt)]),
      );
      if (
        lessons.length < 2 ||
        lessons.length !== expected.size ||
        lessons.some((l) => expected.get(l.id) !== l.startsAt.getTime())
      ) {
        throw new ScheduleError(stale);
      }
      const moves = lessons.map((l, i) => {
        const start = new Date(l.startsAt.getTime() + shift);
        if (
          i &&
          lessons[i - 1].startsAt.getTime() +
            lessons[i - 1].durationMinutes * 60000 >
            l.startsAt.getTime()
        ) {
          throw new ScheduleError(
            "Two lessons in this enrollment overlap. Resolve them individually first.",
          );
        }
        return {
          id: l.id,
          start,
          teacher: l.teacherId,
          minutes: l.durationMinutes,
          payout:
            l.payoutStatus === "PAID"
              ? l.payoutAmountMinor
              : calculateLessonPayoutMinor(
                  start,
                  l.teacherProfile,
                  l.lessonSource,
                  l.enrollment?.customTeacherPayoutMinor,
                ),
        };
      });
      // Compare half-open intervals so adjacent lessons and vacated slots are allowed.
      const payload = JSON.stringify(moves);
      const [conflict] = await tx.$queryRaw<{ at: Date; student: boolean }[]>`
      WITH moves AS (
        SELECT * FROM jsonb_to_recordset(${payload}::jsonb)
          AS m(id text, start timestamptz, teacher text, minutes int)
      )
      SELECT m.start AS "at", l."studentId" = ${anchor.studentId} AS student
      FROM moves m JOIN "Lesson" l ON
        (l."studentId" = ${anchor.studentId} OR l."teacherId" = m.teacher)
        AND l."startsAt" < m.start + m.minutes * interval '1 minute'
        AND l."startsAt" + l."durationMinutes" * interval '1 minute' > m.start
      WHERE l.status IN ('SCHEDULED', 'RESCHEDULED')
        AND NOT EXISTS (SELECT 1 FROM moves other WHERE other.id = l.id)
      ORDER BY m.start LIMIT 1`;
      if (conflict) {
        throw new ScheduleError(
          `The ${conflict.student ? "student" : "teacher"} has another lesson overlapping ${formatToIST(conflict.at)}. No lessons were moved.`,
        );
      }

      // One write for the entire series, preserving attendance and resetting reminders.
      const count = await tx.$executeRaw`
      UPDATE "Lesson" l SET "startsAt" = m.start, status = 'RESCHEDULED',
        "payoutAmountMinor" = m.payout,
        "attendanceLogs" = (CASE jsonb_typeof(l."attendanceLogs")
          WHEN 'object' THEN l."attendanceLogs"
          WHEN 'array' THEN jsonb_build_object('sessions', l."attendanceLogs")
          ELSE '{}'::jsonb END) || '{"reminderLogs":[]}'::jsonb
      FROM jsonb_to_recordset(${payload}::jsonb) AS m(id text, start timestamptz, payout int)
      WHERE l.id = m.id AND l."enrollmentId" = ${request.enrollmentId}
        AND l."startsAt" > now() AND m.start > now()`;
      if (count !== moves.length) throw new ScheduleError(stale);

      // Each participant gets one summary with only their own classes.
      const summaries = new Map<
        string,
        {
          person: (typeof lessons)[number]["student"];
          link: string;
          changes: { previous: Date; next: Date; minutes: number }[];
        }
      >();
      lessons.forEach((l, i) => {
        for (const [person, link] of [
          [l.student, "/student/dashboard/calendar"],
          [l.teacher, "/teacher/dashboard/calendar"],
        ] as const) {
          const entry = summaries.get(person.id) ?? {
            person,
            link,
            changes: [],
          };
          entry.changes.push({
            previous: l.startsAt,
            next: moves[i].start,
            minutes: l.durationMinutes,
          });
          summaries.set(person.id, entry);
        }
      });
      const recipients = [...summaries.values()];
      await tx.notification.createMany({
        data: recipients.map(({ person, link, changes }) => ({
          userId: person.id,
          link,
          type: "LESSON_RESCHEDULED",
          title:
            changes.length === 1 ? "Class rescheduled" : "Classes rescheduled",
          body: `${changes.length} ${lessons[0].instrument} ${changes.length === 1 ? "lesson has" : "lessons have"} moved. Check your calendar for the new times.`,
        })),
      });
      return {
        recipients,
        updates: moves.map((m) => ({
          id: m.id,
          startsAt: m.start.toISOString(),
          payoutMinor: m.payout,
        })),
      };
    },
    { isolationLevel: "Serializable", timeout: 15000 },
  );
}
