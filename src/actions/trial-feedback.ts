"use server";

import { Role, NotificationType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { TrialFeedbackSchema, canSubmitTrialFeedback } from "@/lib/trial-feedback";

export async function getTrialFeedbackCourses() {
  const user = await getCurrentUser();
  if (!user?.id || user.role !== Role.TEACHER) {
    return { success: false as const, error: "Only teachers can submit trial feedback." };
  }
  try {
    const courses = await db.course.findMany({
      where: { isPublished: true },
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    });
    return { success: true as const, courses };
  } catch {
    return { success: false as const, error: "Could not load courses. Please try again." };
  }
}

export async function submitTrialFeedback(input: unknown) {
  const user = await getCurrentUser();
  if (!user?.id || user.role !== Role.TEACHER) {
    return { success: false, error: "Only teachers can submit trial feedback." };
  }
  const parsed = TrialFeedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Please check the feedback fields." };
  }

  try {
    const result = await db.$transaction(async (tx) => {
      // Check ownership on the server; never accept teacher/student IDs from the form.
      const lesson = await tx.lesson.findFirst({
        where: { id: parsed.data.lessonId, teacherId: user.id },
        select: {
          id: true, studentId: true, lessonSource: true, status: true,
          startsAt: true, durationMinutes: true,
          student: { select: { name: true } },
          trialFeedback: { select: { id: true } },
        },
      });
      if (!lesson || !canSubmitTrialFeedback(lesson)) {
        return { success: false, error: "Feedback is available only after your trial session has ended." };
      }
      // A retry must not overwrite a submitted assessment or send duplicate alerts.
      if (lesson.trialFeedback) return { success: true };

      const course = await tx.course.findFirst({
        where: { id: parsed.data.suggestedCourseId, isPublished: true },
        select: { id: true, title: true },
      });
      if (!course) return { success: false, error: "Please select an available course." };

      const feedback = await tx.trialFeedback.create({
        data: {
          lessonId: lesson.id,
          teacherId: user.id,
          studentId: lesson.studentId,
          studentLevel: parsed.data.studentLevel,
          suggestedCourseId: course.id,
          suggestedCourseTitle: course.title,
          classesPerWeek: parsed.data.classesPerWeek,
          interest: parsed.data.interest,
          note: parsed.data.note || null,
        },
        select: { id: true },
      });
      const admins = await tx.user.findMany({
        where: { role: Role.ADMIN, isActive: true }, select: { id: true },
      });
      if (admins.length) {
        await tx.notification.createMany({
          data: admins.map((admin) => ({
            userId: admin.id,
            type: NotificationType.SYSTEM,
            title: "New trial feedback",
            body: `${user.name || "A teacher"} submitted trial feedback for ${lesson.student.name || "a student"}.`,
            link: `/admin/trials/feedback#feedback-${feedback.id}`,
          })),
        });
      }
      return { success: true };
    });

    if (result.success) {
      revalidatePath("/teacher/dashboard");
      revalidatePath("/admin/trials/feedback");
    }
    return result;
  } catch (error) {
    // The unique lesson constraint also protects against concurrent double-submits.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: true };
    }
    console.error("Failed to submit trial feedback", error);
    return { success: false, error: "Could not submit feedback. Please try again." };
  }
}
