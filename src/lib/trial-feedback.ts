import { z } from "zod";

export const TRIAL_STUDENT_LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export const TRIAL_INTEREST_LEVELS = ["High", "Medium", "Low"] as const;

export const TrialFeedbackSchema = z.object({
  lessonId: z.string().trim().min(1).max(100),
  studentLevel: z.enum(TRIAL_STUDENT_LEVELS),
  suggestedCourseId: z.string().trim().min(1, "Please select a course.").max(100),
  classesPerWeek: z.union([z.literal(1), z.literal(2)]),
  interest: z.enum(TRIAL_INTEREST_LEVELS),
  note: z.string().trim().max(150, "Quick note must be 150 characters or fewer.").default(""),
});

export function canSubmitTrialFeedback(
  lesson: { lessonSource?: string | null; status: string; startsAt: Date | string; durationMinutes: number },
  now = Date.now(),
) {
  const startsAt = new Date(lesson.startsAt).getTime();
  const endsAt = startsAt + lesson.durationMinutes * 60_000;
  return lesson.lessonSource === "TRIAL" && startsAt <= now && (
    lesson.status === "COMPLETED" ||
    ((lesson.status === "SCHEDULED" || lesson.status === "RESCHEDULED") && endsAt <= now)
  );
}
