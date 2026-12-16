import { Suspense } from "react";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { getResilientData, getLastKnownGood } from "@/lib/db-resilience";
import {
  AdminEnrollmentsManager,
  EnrollmentRecord,
  CourseCatalogOption,
  FacultyOption,
  StudentOption,
  TrialLeadOption,
  AdminCourseEnrollmentRequestItem,
} from "./AdminEnrollmentsManager";

export const metadata = {
  title: "Create Enrollment & 1:1 Scheduling | Admin Portal | Gandharva School of Music",
  description: "Convert qualified trials into scheduled billable learning plans, allot faculty, and manage 1-on-1 timetables.",
};

const getCachedAdminEnrollmentsData = unstable_cache(
  async () => {
    return getResilientData("admin-enrollments-v7", async () => {
      // Run ALL queries in parallel — cuts total time from sum(all) to max(slowest)
      const [dbCourses, dbTeachers, dbStudents, dbTrialLeads, dbEnrollments, dbCourseRequests] =
        await Promise.all([
          // 1. Fetch catalog
          db.course.findMany({
            where: { isPublished: true },
            select: {
              id: true,
              title: true,
              instrument: true,
              level: true,
              sessionCount: true,
              priceMinorUnits: true,
              durationWeeks: true,
            },
            orderBy: { title: "asc" },
          }),

          // 2. Fetch faculty teachers
          db.user.findMany({
            where: { role: Role.TEACHER },
            include: {
              teacherProfile: {
                select: {
                  instruments: true,
                  payoutPerSession: true,
                  payoutDayRate: true,
                  payoutNightRate: true,
                },
              },
            },
            orderBy: { name: "asc" },
          }),

          // 3. Fetch students roster — all registered students
          db.user.findMany({
            where: {
              role: Role.STUDENT,
            },
            select: {
              id: true,
              customId: true,
              name: true,
              email: true,
              phone: true,
              timezone: true,
              guardianName: true,
              guardianPhone: true,
              country: true,
              age: true,
            },
            orderBy: { name: "asc" },
          }),

          // 4. Fetch converted trial leads (capped at 50)
          db.trialRequest.findMany({
            where: { isConverted: true },
            select: {
              id: true,
              customId: true,
              studentId: true,
              studentName: true,
              studentEmail: true,
              instrument: true,
              status: true,
              isConverted: true,
              preferredTimeSlot: true,
              allottedTeacherId: true,
            },
            orderBy: { convertedAt: "desc" },
            take: 50,
          }),

          // 5. Fetch every lesson so the enrollment schedule includes the full course.
          db.enrollment.findMany({
            include: {
              student: {
                select: {
                  id: true,
                  customId: true,
                  name: true,
                  email: true,
                  phone: true,
                  timezone: true,
                  guardianName: true,
                  guardianPhone: true,
                  country: true,
                  age: true,
                },
              },
              course: {
                select: {
                  id: true,
                  title: true,
                  instrument: true,
                  level: true,
                  sessionCount: true,
                  priceMinorUnits: true,
                  durationWeeks: true,
                },
              },
              lessons: {
                select: {
                  id: true,
                  trackingCode: true,
                  groupRoomId: true,
                  payoutAmountMinor: true,
                  startsAt: true,
                  durationMinutes: true,
                  status: true,
                  teacherId: true,
                },
                orderBy: { startsAt: "asc" },
              },
              payment: {
                select: {
                  id: true,
                  customId: true,
                  amountMinorUnits: true,
                  status: true,
                  gatewayPaymentId: true,
                },
              },
              payments: {
                orderBy: { createdAt: "asc" },
                select: {
                  id: true,
                  customId: true,
                  amountMinorUnits: true,
                  currency: true,
                  gateway: true,
                  gatewayPaymentId: true,
                  gatewayOrderId: true,
                  status: true,
                  notes: true,
                  createdAt: true,
                },
              },
            },
            orderBy: { startedAt: "desc" },
          }),

          // 6. Fetch course admission requests
          db.courseEnrollmentRequest.findMany({
            include: {
              student: {
                select: {
                  id: true,
                  customId: true,
                  name: true,
                  email: true,
                },
              },
              course: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  discipline: true,
                  instrument: true,
                  level: true,
                  sessionCount: true,
                  priceMinorUnits: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
          }),
        ]);

      const teacherMap = new Map<string, { name: string; payoutRupees: number }>();
      for (const t of dbTeachers) {
        teacherMap.set(t.id, {
          name: t.name || "Faculty Teacher",
          payoutRupees: Math.round((t.teacherProfile?.payoutDayRate || t.teacherProfile?.payoutPerSession || 30000) / 100),
        });
      }

      const formattedEnrollments: EnrollmentRecord[] = dbEnrollments.map((e: any) => {
        const assignedFaculty = e.teacherId ? teacherMap.get(e.teacherId) : null;

        return {
          id: e.id,
          studentId: e.studentId,
          studentCustomId: e.student?.customId || null,
          studentName: e.student?.name || "Student",
          studentEmail: e.student?.email || "",
          studentPhone: e.student?.phone || null,
          studentTimezone: e.student?.timezone || "Asia/Kolkata",
          studentGuardianName: e.student?.guardianName || null,
          studentGuardianPhone: e.student?.guardianPhone || null,
          studentCountry: e.student?.country || null,
          studentAge: e.student?.age || null,
          courseId: e.courseId,
          courseTitle: e.course?.title || "Course",
          courseInstrument: e.course?.instrument || "Music",
          courseLevel: e.course?.level || "Standard",
          courseSessionCount: e.course?.sessionCount || 0,
          coursePriceMinorUnits: e.customFeeMinorUnits ?? e.course?.priceMinorUnits ?? 0,
          courseDurationWeeks: e.course?.durationWeeks || 4,
          teacherId: e.teacherId,
          teacherName: assignedFaculty?.name || null,
          customTeacherPayoutMinor: e.customTeacherPayoutMinor,
          teacherPayoutRupees: e.customTeacherPayoutMinor != null ? e.customTeacherPayoutMinor / 100 : assignedFaculty?.payoutRupees ?? 800,
          sessionsRemaining: e.sessionsRemaining,
          sessionsTotal: e.course?.sessionCount || e.sessionsRemaining || 0,
          status: e.status,
          startedAt: (e.startedAt ? new Date(e.startedAt) : new Date()).toISOString(),
          adminNotes: e.adminNotes,
          lessons: (e.lessons || []).map((l: any) => ({
            id: l.id,
            trackingCode: l.trackingCode || l.id,
            isGroup: Boolean(l.groupRoomId),
            startsAt: l.startsAt.toISOString(),
            durationMinutes: l.durationMinutes,
            status: l.status,
            teacherId: l.teacherId,
            teacherName: (l.teacherId ? teacherMap.get(l.teacherId)?.name : null) || assignedFaculty?.name || "Assigned Faculty",
            payoutRupees: l.payoutAmountMinor != null ? l.payoutAmountMinor / 100 : e.customTeacherPayoutMinor != null ? e.customTeacherPayoutMinor / 100 : (l.teacherId ? teacherMap.get(l.teacherId)?.payoutRupees : null) ?? assignedFaculty?.payoutRupees ?? 800,
          })),
          payment: e.payment ? {
            id: e.payment.id,
            customId: e.payment.customId || null,
            amountMinorUnits: e.payment.amountMinorUnits,
            status: e.payment.status,
            gatewayPaymentId: e.payment.gatewayPaymentId,
          } : null,
          payments: (e.payments && e.payments.length > 0)
            ? e.payments.map((p: any) => ({
              id: p.id,
              customId: p.customId || null,
              amountMinorUnits: p.amountMinorUnits,
              currency: p.currency,
              gateway: p.gateway,
              gatewayPaymentId: p.gatewayPaymentId,
              gatewayOrderId: p.gatewayOrderId,
              status: p.status,
              notes: p.notes,
              createdAt: p.createdAt.toISOString(),
            }))
            : e.payment
              ? [
                {
                  id: e.payment.id,
                  customId: e.payment.customId || null,
                  amountMinorUnits: e.payment.amountMinorUnits,
                  currency: "INR",
                  gateway: "manual",
                  gatewayPaymentId: e.payment.gatewayPaymentId || e.payment.customId || "PAYID000001",
                  gatewayOrderId: null,
                  status: e.payment.status,
                  notes: "Initial admission payment tranche",
                  createdAt: e.startedAt.toISOString(),
                },
              ]
              : [],
        };
      });

      const formattedCourses: CourseCatalogOption[] = dbCourses.map((c) => ({
        id: c.id,
        title: c.title,
        instrument: c.instrument,
        level: c.level,
        sessionCount: c.sessionCount,
        priceMinorUnits: c.priceMinorUnits,
        durationWeeks: c.durationWeeks,
      }));

      const formattedTeachers: FacultyOption[] = dbTeachers.map((t) => ({
        id: t.id,
        name: t.name || "Faculty Teacher",
        email: t.email,
        instruments: t.teacherProfile?.instruments || [],
        payoutRupees: Math.round((t.teacherProfile?.payoutDayRate || t.teacherProfile?.payoutPerSession || 30000) / 100),
      }));

      const formattedStudents: StudentOption[] = dbStudents.map((s) => ({
        id: s.id,
        customId: s.customId || null,
        name: s.name || "Student",
        email: s.email,
        timezone: s.timezone || "Asia/Kolkata",
        guardianName: s.guardianName,
        age: s.age,
        phone: s.phone,
        country: s.country,
      }));

      const formattedTrialLeads: TrialLeadOption[] = dbTrialLeads.map((t) => ({
        id: t.id,
        customId: t.customId || null,
        studentId: t.studentId,
        studentName: t.studentName,
        studentEmail: t.studentEmail,
        instrument: t.instrument,
        status: t.status,
        isConverted: t.isConverted,
        preferredTimeSlot: t.preferredTimeSlot,
        allottedTeacherId: t.allottedTeacherId,
      }));

      const formattedCourseRequests: AdminCourseEnrollmentRequestItem[] = dbCourseRequests.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentCustomId: r.student?.customId || null,
        studentName: r.student?.name || "Student",
        studentEmail: r.student?.email || "",
        courseId: r.courseId,
        courseTitle: r.course?.title || "Course",
        courseSlug: r.course?.slug || "",
        courseDiscipline: r.course?.discipline || "Music",
        courseInstrument: r.course?.instrument || "Music",
        courseLevel: r.course?.level || "Beginner",
        courseSessionCount: r.course?.sessionCount || 0,
        coursePriceMinorUnits: r.course?.priceMinorUnits || 0,
        paymentPlan: r.paymentPlan,
        status: r.status,
        studentNotes: r.studentNotes,
        preferredSchedule: r.preferredSchedule,
        createdAt: (r.createdAt ? new Date(r.createdAt) : new Date()).toISOString(),
      }));

      return {
        formattedEnrollments,
        formattedCourses,
        formattedTeachers,
        formattedStudents,
        formattedTrialLeads,
        formattedCourseRequests,
      };
    });
  },
  ["admin-enrollments-data-v7"],
  { revalidate: 30, tags: ["admin-enrollments", "enrollments"] }
);

export default async function AdminEnrollmentsPage(props: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireRole(Role.ADMIN);

  const rawParams = props.searchParams ? await props.searchParams : {};
  const initialStudentId = typeof rawParams?.studentId === "string" ? rawParams.studentId : undefined;
  const initialEnrollmentId = typeof rawParams?.enrollmentId === "string" ? rawParams.enrollmentId : (typeof rawParams?.schedule === "string" ? rawParams.schedule : undefined);
  const initialTrialId = typeof rawParams?.trialId === "string" ? rawParams.trialId : undefined;
  const initialDirect = rawParams?.direct === "true" || Boolean(initialStudentId);

  let data = {
    formattedEnrollments: [] as EnrollmentRecord[],
    formattedCourses: [] as CourseCatalogOption[],
    formattedTeachers: [] as FacultyOption[],
    formattedStudents: [] as StudentOption[],
    formattedTrialLeads: [] as TrialLeadOption[],
    formattedCourseRequests: [] as AdminCourseEnrollmentRequestItem[],
  };

  try {
    data = await getCachedAdminEnrollmentsData();
  } catch (err) {
    console.error("[AdminEnrollmentsPage] Failed to load cached enrollments data, using fallback:", err);
    const fallback = getLastKnownGood<typeof data>("admin-enrollments-v7");
    if (fallback) data = fallback;
  }

  // Safety net: if students array is empty, check resilient cache for last known good data
  if (!data.formattedStudents || data.formattedStudents.length === 0) {
    const fallback = getLastKnownGood<typeof data>("admin-enrollments-v7");
    if (fallback && fallback.formattedStudents.length > 0) {
      data = fallback;
    }
  }

  // Ensure target student is present in students list even if cache was slightly stale
  if (initialStudentId && !data.formattedStudents.some((s) => s.id === initialStudentId)) {
    try {
      const student = await db.user.findUnique({
        where: { id: initialStudentId },
        select: {
          id: true,
          customId: true,
          name: true,
          email: true,
          phone: true,
          timezone: true,
          guardianName: true,
          guardianPhone: true,
          country: true,
          age: true,
        },
      });
      if (student) {
        data.formattedStudents.unshift({
          id: student.id,
          customId: student.customId,
          name: student.name || "Student",
          email: student.email,
          timezone: student.timezone || "Asia/Kolkata",
          guardianName: student.guardianName,
          age: student.age,
          phone: student.phone,
          country: student.country,
        });
      }
    } catch (err) {
      console.error("[AdminEnrollmentsPage] Failed to fetch direct target student:", err);
    }
  }

  // An assigned WhatsApp trial can start conversion in the planner itself.
  if (initialTrialId && !data.formattedTrialLeads.some((trial) => trial.id === initialTrialId)) {
    try {
      const prospect = await db.whatsAppQuery.findFirst({
        where: { trialId: initialTrialId, ownerId: { not: null }, lost: false },
        select: { chatKey: true },
      });
      const trial = await db.trialRequest.findFirst({
        where: { id: initialTrialId, ...(prospect ? {} : { isConverted: true }), status: { notIn: ["NOT_CONVERTED", "CANCELLED"] } },
        select: {
          id: true,
          customId: true,
          studentId: true,
          studentName: true,
          studentEmail: true,
          instrument: true,
          status: true,
          isConverted: true,
          preferredTimeSlot: true,
          allottedTeacherId: true,
          student: {
            select: {
              id: true,
              customId: true,
              name: true,
              email: true,
              phone: true,
              timezone: true,
              guardianName: true,
              country: true,
              age: true,
            },
          },
        },
      });

      if (trial) {
        data.formattedTrialLeads.unshift({
          id: trial.id,
          customId: trial.customId,
          studentId: trial.studentId,
          studentName: trial.studentName,
          studentEmail: trial.studentEmail,
          instrument: trial.instrument,
          status: trial.status,
          isConverted: trial.isConverted,
          preferredTimeSlot: trial.preferredTimeSlot,
          allottedTeacherId: trial.allottedTeacherId,
        });

        if (!data.formattedStudents.some((student) => student.id === trial.student.id)) {
          data.formattedStudents.unshift({
            id: trial.student.id,
            customId: trial.student.customId,
            name: trial.student.name || trial.studentName || "Student",
            email: trial.student.email,
            timezone: trial.student.timezone || "Asia/Kolkata",
            guardianName: trial.student.guardianName,
            age: trial.student.age,
            phone: trial.student.phone,
            country: trial.student.country,
          });
        }
      }
    } catch (err) {
      console.error("[AdminEnrollmentsPage] Failed to fetch selected converted trial:", err);
    }
  }

  return (
    <Suspense fallback={<div className="p-12 text-center text-xs text-body">Loading enrollment planner...</div>}>
      <AdminEnrollmentsManager
        initialEnrollments={data.formattedEnrollments}
        courses={data.formattedCourses}
        teachers={data.formattedTeachers}
        students={data.formattedStudents}
        trialLeads={data.formattedTrialLeads}
        initialCourseRequests={data.formattedCourseRequests}
        initialStudentId={initialStudentId}
        initialEnrollmentId={initialEnrollmentId}
        initialTrialId={initialTrialId}
        initialDirect={initialDirect}
      />
    </Suspense>
  );
}
