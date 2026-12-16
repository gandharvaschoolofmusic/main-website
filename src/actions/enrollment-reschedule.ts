"use server";

import { after } from "next/server";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth-helpers";
import {
  moveEnrollmentSeries,
  ScheduleError,
  type SeriesRequest,
} from "@/lib/enrollment-reschedule";
import { formatInViewerTimezone } from "@/lib/timezone";
import { sendMail } from "@/lib/email";
import { logger } from "@/lib/logger";

const schedule = z.object({
  lessonId: z.string().min(1),
  enrollmentId: z.string().min(1),
  startsAt: z.iso.datetime(),
  expected: z
    .array(z.object({ id: z.string().min(1), startsAt: z.iso.datetime() }))
    .min(2),
});

export async function rescheduleFollowingLessons(input: SeriesRequest) {
  await requireRole("ADMIN");
  const parsed = schedule.safeParse(input);
  if (!parsed.success)
    return { error: "Check the new time and refresh the schedule." };

  let result;
  try {
    result = await moveEnrollmentSeries(db, parsed.data);
  } catch (error) {
    if (error instanceof ScheduleError) return { error: error.message };
    logger.error(
      { error, lessonId: input.lessonId },
      "Enrollment reschedule failed",
    );
    return {
      error:
        "Could not save the schedule. Refresh the enrollment and try again.",
    };
  }

  const { recipients, updates } = result;
  after(async () => {
    for (const { person, changes } of recipients) {
      const format = (date: Date) =>
        formatInViewerTimezone(
          date,
          person.timezone || "Asia/Kolkata",
          "EEE, d MMM yyyy, h:mm a zzz",
        );
      const rows = changes
        .map(
          (c) =>
            `<li><s>${format(c.previous)}</s> → <b>${format(c.next)}</b> (${c.minutes} min)</li>`,
        )
        .join("");
      const ok = await sendMail({
        to: person.email,
        subject: "Gandharva · Updated lesson schedule",
        html: `<h2>Your lesson schedule has changed</h2><p>Academy Administration has updated the following times.</p><ul>${rows}</ul><p>Open your dashboard calendar for lesson links.</p>`,
      });
      if (!ok)
        logger.warn(
          { userId: person.id },
          "Could not email updated lesson schedule",
        );
    }
  });
  updateTag("admin-enrollments");
  updateTag("admin-lessons");
  updateTag("lessons");
  for (const path of [
    "/admin/enrollments",
    "/admin/lessons",
    "/admin",
    "/student/dashboard",
    "/teacher/dashboard",
    "/student/dashboard/calendar",
    "/teacher/dashboard/calendar",
  ]) {
    revalidatePath(path);
  }
  return { updates };
}
