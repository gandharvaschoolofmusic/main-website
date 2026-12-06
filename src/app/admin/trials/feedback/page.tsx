import Link from "next/link";
import { Role } from "@prisma/client";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { formatInViewerTimezone } from "@/lib/timezone";
import { AdminTrialFeedbackList } from "./AdminTrialFeedbackList";

export const metadata = {
  description: "Review teachers’ trial assessments, student levels, suggested courses and interest in continuing after a trial lesson.", title: "Trial Feedback | Admin Portal | Gandharva School of Music" };

export default async function AdminTrialFeedbackPage() {
  // Authorize before reading any assessment. Students and teachers cannot access this list.
  const user = await requireRole(Role.ADMIN);
  const feedback = await db.trialFeedback.findMany({
    include: {
      teacher: { select: { name: true, customId: true } },
      student: { select: { name: true, customId: true } },
      lesson: { select: { instrument: true, startsAt: true, trackingCode: true } },
    },
    orderBy: { submittedAt: "desc" },
  });
  const timezone = user.timezone || "Asia/Kolkata";
  return (
    <div className="space-y-6">
      <Link href="/admin/trials" className="inline-block text-sm font-semibold text-primary hover:underline">← Trial bookings</Link>
      <div>
        <h1 className="font-serif text-3xl font-bold text-heading">Trial feedback</h1>
        <p className="mt-2 text-sm text-body">Teacher assessments for all trial students. Only admins can view these submissions.</p>
        <p className="mt-1 text-xs text-body-muted">Times shown in {timezone}.</p>
      </div>
      <AdminTrialFeedbackList feedback={feedback.map((item) => ({
        id: item.id,
        teacherName: item.teacher.name || "Teacher",
        teacherCode: item.teacher.customId,
        studentName: item.student.name || "Student",
        studentCode: item.student.customId,
        instrument: item.lesson.instrument,
        trackingCode: item.lesson.trackingCode,
        sessionTime: formatInViewerTimezone(item.lesson.startsAt, timezone, "MMM d, yyyy 'at' h:mm a"),
        submittedTime: formatInViewerTimezone(item.submittedAt, timezone, "MMM d, yyyy 'at' h:mm a"),
        studentLevel: item.studentLevel,
        suggestedCourseTitle: item.suggestedCourseTitle,
        classesPerWeek: item.classesPerWeek,
        interest: item.interest,
        note: item.note,
      }))} />
    </div>
  );
}
