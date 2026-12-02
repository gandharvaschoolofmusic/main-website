import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { TeacherStudentsList, StudentItem } from "@/components/dashboard/TeacherStudentsList";
import { getStudentSessionSchedule } from "@/lib/student-session-schedule";
import { SplitHeading } from "@/components/ui/SplitHeading";

export const metadata = {
  title: "My Students | Teacher Studio | Gandharva School of Music",
  description: "View enrolled and trial students, curriculum progress, and private teaching notes.",
};

import { unstable_cache } from "next/cache";

async function loadTeacherStudentsData(userId: string) {
  return Promise.all([
    db.enrollment.findMany({
      where: { teacherId: userId },
      include: {
        student: { select: { id: true, name: true, timezone: true } },
        course: { select: { title: true, sessionCount: true, instrument: true } },
        lessons: {
          where: { teacherId: userId },
          select: { status: true, startsAt: true },
          orderBy: { startsAt: "asc" },
        },
      },
      orderBy: { startedAt: "desc" },
    }),
    db.lesson.findMany({
      where: { teacherId: userId, lessonSource: "TRIAL" },
      select: {
        studentId: true, status: true, startsAt: true, instrument: true,
        student: { select: { id: true, name: true, timezone: true } },
      },
      orderBy: { startsAt: "desc" },
    }),
  ]);
}

const getCachedTeacherStudentsData = unstable_cache(
  loadTeacherStudentsData,
  ["teacher-students-data-v2"],
  { revalidate: 30, tags: ["teacher-students", "student-enrollments", "teacher-lessons"] },
);

export default async function TeacherStudentsPage() {
  const user = await requireRole(Role.TEACHER);
  const [enrollments, trialLessons] = await getCachedTeacherStudentsData(user.id)
    .catch((err) => {
      console.error("Failed to load cached teacher students data:", err);
      return loadTeacherStudentsData(user.id);
    });
  const now = new Date();
  const studentMap = new Map<string, StudentItem>();

  for (const enr of enrollments) {
    const key = `${enr.studentId}-${enr.courseId}`;
    studentMap.set(key, {
      studentId: enr.studentId,
      studentName: enr.student?.name || "Student",
      studentTimezone: enr.student?.timezone || null,
      courseTitle: enr.course?.title || "Music Course",
      type: "COURSE",
      sessionsCompleted: enr.lessons.filter((lesson) => lesson.status === "COMPLETED").length,
      sessionsTotal: enr.course?.sessionCount || 0,
      schedule: getStudentSessionSchedule(enr.lessons, enr.student?.timezone, now),
      instrument: enr.course?.instrument || "Music",
    });
  }

  for (const tl of trialLessons) {
    const key = `${tl.studentId}-trial`;
    if (!studentMap.has(key)) {
      studentMap.set(key, {
        studentId: tl.studentId,
        studentName: tl.student?.name || "Student",
        studentTimezone: tl.student?.timezone || null,
        courseTitle: "Free Trial Lesson",
        type: "TRIAL",
        sessionsCompleted: tl.status === "COMPLETED" ? 1 : 0,
        sessionsTotal: 1,
        schedule: getStudentSessionSchedule(
          trialLessons.filter((lesson) => lesson.studentId === tl.studentId),
          tl.student?.timezone,
          now,
        ),
        instrument: tl.instrument,
      });
    }
  }

  const studentsList: StudentItem[] = Array.from(studentMap.values());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-accent font-sans">
            Studio Roster
          </span>
          <SplitHeading
            firstClause="My Students &"
            accentClause="Learning Progress"
            as="h1"
            size="lg"
          />
          <p className="text-xs text-body mt-1 max-w-2xl">
            Track enrolled course students and trial attendees, monitor session completion, and maintain private lesson notes.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl bg-white border border-border-default shadow-xs text-body">
          <span>Total Active Roster:</span>
          <span className="text-primary font-bold font-numeric text-sm">{studentsList.length}</span>
        </div>
      </div>

      <TeacherStudentsList students={studentsList} teacherId={user.id} />
    </div>
  );
}
