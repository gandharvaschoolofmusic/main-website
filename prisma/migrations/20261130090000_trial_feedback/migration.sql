BEGIN;

CREATE TABLE "TrialFeedback" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentLevel" TEXT NOT NULL,
    "suggestedCourseId" TEXT,
    "suggestedCourseTitle" TEXT NOT NULL,
    "classesPerWeek" INTEGER NOT NULL,
    "interest" TEXT NOT NULL,
    "note" VARCHAR(150),
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrialFeedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TrialFeedback_studentLevel_check" CHECK ("studentLevel" IN ('Beginner', 'Intermediate', 'Advanced')),
    CONSTRAINT "TrialFeedback_classesPerWeek_check" CHECK ("classesPerWeek" IN (1, 2)),
    CONSTRAINT "TrialFeedback_interest_check" CHECK ("interest" IN ('High', 'Medium', 'Low'))
);

CREATE UNIQUE INDEX "TrialFeedback_lessonId_key" ON "TrialFeedback"("lessonId");
CREATE INDEX "TrialFeedback_teacherId_idx" ON "TrialFeedback"("teacherId");
CREATE INDEX "TrialFeedback_studentId_idx" ON "TrialFeedback"("studentId");
CREATE INDEX "TrialFeedback_submittedAt_idx" ON "TrialFeedback"("submittedAt");

ALTER TABLE "TrialFeedback" ADD CONSTRAINT "TrialFeedback_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrialFeedback" ADD CONSTRAINT "TrialFeedback_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrialFeedback" ADD CONSTRAINT "TrialFeedback_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrialFeedback" ADD CONSTRAINT "TrialFeedback_suggestedCourseId_fkey" FOREIGN KEY ("suggestedCourseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
