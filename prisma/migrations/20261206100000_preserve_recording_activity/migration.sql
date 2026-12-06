CREATE TABLE IF NOT EXISTS "LessonRecordingActivity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "lessonId" TEXT NOT NULL REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ(6) NOT NULL,
  "teacherJoinedAt" TIMESTAMPTZ(6),
  "teacherLeftAt" TIMESTAMPTZ(6),
  "studentJoinedAt" TIMESTAMPTZ(6),
  "studentLeftAt" TIMESTAMPTZ(6)
);
CREATE INDEX IF NOT EXISTS "LessonRecordingActivity_lessonId_idx" ON "LessonRecordingActivity"("lessonId");
