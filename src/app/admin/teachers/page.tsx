import { FacultySectionNav } from "@/components/admin/FacultySectionNav";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { getResilientData, getLastKnownGood } from "@/lib/db-resilience";
import { AdminTeachersManager, TeacherRecord } from "./AdminTeachersManager";
import { resolveProfileCountry } from "@/lib/timezone";

export const metadata = {
  title: "Teachers | Admin Portal | Gandharva School of Music",
  description: "Faculty accreditation, master credentials, remuneration control, and verified teaching timeline.",
};

const getCachedAdminTeachersData = unstable_cache(
  async () => {
    return getResilientData("admin-teachers-v4", async () => {
      // Run both queries in parallel
      const [dbUsers, dbEnrollments, completedCounts] = await Promise.all([
    // Query teacher users with trimmed relational profiles
    db.user.findMany({
      where: { role: Role.TEACHER },
      include: {
        teacherProfile: {
          include: {
            lessonsAsTeacher: {
              omit: { attendanceLogs: true, chatLogs: true },
              include: {
                student: {
                  select: { id: true, name: true, email: true, phone: true },
                },
              },
              orderBy: { startsAt: "desc" },
              take: 30, // Reduced from 100 — older lessons rarely needed on initial load
            },
            availabilityRules: {
              select: { id: true },
            },
          },
        },
        courseTeachers: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                instrument: true,
                level: true,
                sessionCount: true,
                syllabusSummary: true,
                priceMinorUnits: true,
              },
            },
          },
        },
        resourcesUploaded: {
          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            fileName: true,
            fileUrl: true,
            fileSizeBytes: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 20, // Reduced from 50
        },
        allottedTrialsAsTeacher: {
          select: {
            id: true,
            instrument: true,
            status: true,
            requestedStartsAt: true,
            isConverted: true,
          },
          orderBy: { requestedStartsAt: "desc" },
          take: 10, // Reduced from 20
        },
        // Only load conversation metadata — messages loaded on-demand
        conversationsAsTeacher: {
          include: {
            student: {
              select: { id: true, name: true, email: true, phone: true },
            },
            _count: {
              select: { messages: true },
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 10, // Only recent conversations
        },
      },
      orderBy: { createdAt: "desc" },
    }),

    // Query enrollments assigned to teachers
    db.enrollment.findMany({
      where: {
        teacherId: { not: null },
      },
      include: {
        student: {
          select: { id: true, name: true, email: true, phone: true },
        },
        course: {
          select: {
            id: true,
            title: true,
            instrument: true,
            level: true,
            sessionCount: true,
          },
        },
      },
      orderBy: { startedAt: "desc" },
    }),
    db.lesson.groupBy({
      by: ["teacherId", "studentId"],
      where: { status: "COMPLETED" },
      _count: { _all: true },
    }),
  ]);

  const completedByPair = new Map(completedCounts.map(row => [
    row.teacherId + ":" + row.studentId, row._count._all,
  ]));
  const teacherUserIds = new Set(dbUsers.map((u) => u.id));

  // Map into TeacherRecord format without dummy data
  const formattedTeachers: TeacherRecord[] = dbUsers.map((u) => {
    const profile = u.teacherProfile;
    const lessons = profile?.lessonsAsTeacher || [];

    // Combine allotted students from enrollments and conducted lessons
    const teacherEnrollments = dbEnrollments.filter((e) => e.teacherId === u.id);
    const studentMap = new Map<
      string,
      {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        enrolledCourseTitle: string | null;
        instrument: string | null;
        courseLevel: string | null;
        sessionsRemaining: number;
        totalSessions: number;
        enrollmentStatus: string;
        startedAt: string | null;
        completedLessonsCount: number;
        upcomingLessonsCount: number;
      }
    >();

    teacherEnrollments.forEach((e) => {
      if (e.student) {
        studentMap.set(e.student.id, {
          id: e.student.id,
          name: e.student.name || "Student",
          email: e.student.email,
          phone: e.student.phone,
          enrolledCourseTitle: e.course?.title || null,
          instrument: e.course?.instrument || null,
          courseLevel: e.course?.level || null,
          sessionsRemaining: e.sessionsRemaining,
          totalSessions: e.course?.sessionCount || 0,
          enrollmentStatus: e.status,
          startedAt: e.startedAt.toISOString(),
          completedLessonsCount: 0,
          upcomingLessonsCount: 0,
        });
      }
    });

    lessons.forEach((l) => {
      if (l.student) {
        let entry = studentMap.get(l.student.id);
        if (!entry) {
          entry = {
            id: l.student.id,
            name: l.student.name || "Student",
            email: l.student.email,
            phone: l.student.phone,
            enrolledCourseTitle: null,
            instrument: l.instrument,
            courseLevel: null,
            sessionsRemaining: 0,
            totalSessions: 0,
            enrollmentStatus: "ACTIVE",
            startedAt: null,
            completedLessonsCount: 0,
            upcomingLessonsCount: 0,
          };
          studentMap.set(l.student.id, entry);
        }
        if (l.status === "SCHEDULED") {
          entry.upcomingLessonsCount += 1;
        }
      }
    });

    const allottedStudents = Array.from(studentMap.values(), student => ({
      ...student,
      completedLessonsCount: completedByPair.get(u.id + ":" + student.id) ?? 0,
    }));

    return {
      id: profile?.id || u.id,
      userId: u.id,
      termsAcceptedAt: u.teacherTermsAcceptedAt?.toISOString() || null,
      termsVersion: u.teacherTermsVersion || null,
      customId: u.customId || null,
      name: u.name || "Faculty Applicant",
      email: u.email,
      phone: u.phone,
      phoneVerified: !!u.phoneVerified,
      image: u.image,
      timezone: u.timezone || "UTC",
      country: resolveProfileCountry(u.country, u.timezone),
      createdAt: u.createdAt.toISOString(),
      isActive: u.isActive,
      bio: profile?.bio || "",
      instruments: profile?.instruments || [],
      expertInstruments: profile?.expertInstruments || [],
      moderateInstruments: profile?.moderateInstruments || [],
      languages: profile?.languages || ["English"],
      yearsTeaching: profile?.yearsTeaching || 0,
      hourlyRate: profile?.hourlyRate || 0,
      payoutPerSession: profile?.payoutPerSession || 50000,
      payoutDayRate: profile?.payoutDayRate ?? 30000,
      payoutNightRate: profile?.payoutNightRate ?? 50000,
      upiId: profile?.upiId || null,
      isPublished: !!profile?.isPublished,
      approvalStatus: profile?.approvalStatus || "PENDING",
      approvedAt: profile?.approvedAt ? profile.approvedAt.toISOString() : null,
      rejectedAt: profile?.rejectedAt ? profile.rejectedAt.toISOString() : null,
      rejectionReason: profile?.rejectionReason || null,
      adminNotes: profile?.adminNotes || null,
      lessons: lessons.map((l) => ({
        id: l.id,
        instrument: l.instrument,
        startsAt: l.startsAt.toISOString(),
        durationMinutes: l.durationMinutes,
        status: l.status,
        studentId: l.student?.id || null,
        studentName: l.student?.name || null,
        studentEmail: l.student?.email || null,
        studentPhone: l.student?.phone || null,
        trackingCode: l.trackingCode,
        recordingUrl: l.recordingUrl,
        payoutStatus: l.payoutStatus,
        payoutAmountMinor: l.payoutAmountMinor,
        payoutPaidAt: l.payoutPaidAt ? l.payoutPaidAt.toISOString() : null,
        payoutTransactionId: l.payoutTransactionId,
        payoutNotes: l.payoutNotes,
      })),
      allottedStudents,
      courses: u.courseTeachers.map((ct) => ({
        id: ct.course.id,
        title: ct.course.title,
        instrument: ct.course.instrument,
        level: ct.course.level,
        sessionCount: ct.course.sessionCount,
        syllabusSummary: ct.course.syllabusSummary,
        priceMinorUnits: ct.course.priceMinorUnits,
      })),
      resources: u.resourcesUploaded.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        category: r.category,
        fileName: r.fileName,
        fileUrl: r.fileUrl,
        fileSizeBytes: r.fileSizeBytes,
        createdAt: r.createdAt.toISOString(),
      })),
      trials: u.allottedTrialsAsTeacher.map((t) => ({
        id: t.id,
        instrument: t.instrument,
        status: t.status,
        startsAt: t.requestedStartsAt.toISOString(),
        isConverted: t.isConverted,
      })),
      conversations: (u.conversationsAsTeacher || []).map((c: any) => ({
        id: c.id,
        studentId: c.studentId,
        studentName: c.student?.name || "Student",
        studentEmail: c.student?.email || "",
        studentPhone: c.student?.phone || null,
        instrument: c.instrument,
        isActive: c.isActive,
        updatedAt: c.updatedAt.toISOString(),
        messageCount: c._count?.messages || 0,
        messages: [], // Messages loaded on-demand via API to reduce initial payload
      })),
      availabilitySlotsCount: profile?.availabilityRules.length || 0,
    };
  });

    return formattedTeachers;
    });
  },
  ["admin-teachers-data-v4"],
  { revalidate: 30, tags: ["admin-teachers", "teachers"] }
);

export default async function AdminTeachersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const pendingOnly = (await searchParams).status === "PENDING";
  await requireRole(Role.ADMIN);

  let formattedTeachers: TeacherRecord[] = [];
  try {
    formattedTeachers = await getCachedAdminTeachersData();
  } catch (err) {
    console.error("[AdminTeachersPage] Failed to load cached teachers data, using fallback:", err);
    const fallback = getLastKnownGood<TeacherRecord[]>("admin-teachers-v4");
    if (fallback) formattedTeachers = fallback;
  }

  // Safety net: if formattedTeachers is empty, check resilient cache for last known good data
  if (!formattedTeachers || formattedTeachers.length === 0) {
    const fallback = getLastKnownGood<TeacherRecord[]>("admin-teachers-v4");
    if (fallback && fallback.length > 0) {
      formattedTeachers = fallback;
    }
  }

  return <div className="space-y-6"><FacultySectionNav /><AdminTeachersManager key={pendingOnly ? "pending" : "all"} initialTeachers={formattedTeachers} initialStatusFilter={pendingOnly ? "PENDING" : "ALL"} /></div>;
}
