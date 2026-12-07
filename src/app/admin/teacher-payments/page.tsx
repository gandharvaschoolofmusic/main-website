import { Suspense } from "react";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { Role, LessonStatus, LessonSource } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { getResilientData, getLastKnownGood } from "@/lib/db-resilience";
import { formatInViewerTimezone } from "@/lib/timezone";
import { getLessonTrackingId } from "@/lib/lesson-tracking";
import { calculateLessonPayoutMinor, getPayoutTierInfo } from "@/lib/teacher-payout";
import {
  AdminTeacherPaymentsManager,
  AdminSessionPayoutItem,
} from "./AdminTeacherPaymentsManager";

export const metadata = {
  title: "Teacher Payments | Institutional Administration | Gandharva",
  description:
    "Manage teacher session payouts, disburse remuneration via UPI ID, and track completed session payment status.",
};

async function getAdminTeacherPaymentsData(adminTimezone: string) {
  return getResilientData(`admin-teacher-payments-${adminTimezone}`, async () => {
    // Only completed enrolled course sessions qualify for teacher remuneration (Free trials have NO payout)
    const lessons = await db.lesson.findMany({
      where: {
        status: LessonStatus.COMPLETED,
        enrollmentId: { not: null },
        lessonSource: { not: LessonSource.TRIAL },
        trialRequest: null,
      },
      include: {
        teacher: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        teacherProfile: {
          select: {
            payoutPerSession: true,
            payoutDayRate: true,
            payoutNightRate: true,
            upiId: true,
          },
        },
        student: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        enrollment: {
          include: {
            course: true,
          },
        },
      },
      orderBy: { startsAt: "asc" },
    });

    const formattedSessions: AdminSessionPayoutItem[] = lessons.map((l) => {
      const isPaid = l.payoutStatus === "PAID";
      const computedMinor = calculateLessonPayoutMinor(l.startsAt, l.teacherProfile, l.lessonSource, l.enrollment?.customTeacherPayoutMinor);
      const rateRupees = computedMinor / 100;
      const amountRupees = (l.payoutAmountMinor ?? computedMinor) / 100;

      return {
        id: l.id,
        trackingCode: getLessonTrackingId(l),
        startsAt: l.startsAt.toISOString(),
        dateFormatted: formatInViewerTimezone(
          l.startsAt,
          adminTimezone,
          "MMM d, yyyy 'at' h:mm a",
        ),
        durationMinutes: l.durationMinutes,
        lessonStatus: l.status,
        lessonSource: l.lessonSource,
        courseTitle: l.enrollment?.course?.title || "1:1 Private Course Lesson",
        studentId: l.student.id,
        studentName: l.student.name || "Student",
        studentEmail: l.student.email,
        teacherId: l.teacher.id,
        teacherName: l.teacher.name || "Faculty Instructor",
        teacherEmail: l.teacher.email,
        teacherUpiId: l.teacherProfile?.upiId,
        payoutRateRupees: rateRupees,
        payoutStatus: isPaid ? "PAID" : "UNPAID",
        payoutPaidAtFormatted: l.payoutPaidAt
          ? formatInViewerTimezone(l.payoutPaidAt, adminTimezone, "MMM d, yyyy")
          : null,
        payoutTransactionId: l.payoutTransactionId,
        payoutNotes: l.payoutNotes,
        payoutAmountRupees: amountRupees,
      };
    });

    return formattedSessions;
  });
}

export default async function AdminTeacherPaymentsPage() {
  const admin = await requireRole(Role.ADMIN);
  const adminTimezone = admin.timezone || "Asia/Kolkata";

  let formattedSessions: AdminSessionPayoutItem[] = [];
  try {
    formattedSessions = await getAdminTeacherPaymentsData(adminTimezone);
  } catch (err) {
    console.error("[AdminTeacherPaymentsPage] Failed to load teacher payments, using fallback:", err);
  }

  if (formattedSessions.length === 0) {
    const fallback = getLastKnownGood<AdminSessionPayoutItem[]>(`admin-teacher-payments-${adminTimezone}`);
    if (fallback && fallback.length > 0) {
      formattedSessions = fallback;
    }
  }

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-body animate-pulse">
          Loading faculty session payments ledger...
        </div>
      }
    >
      <AdminTeacherPaymentsManager initialSessions={formattedSessions} />
    </Suspense>
  );
}
