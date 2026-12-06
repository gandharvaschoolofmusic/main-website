CREATE TABLE IF NOT EXISTS "FacultyJobApplication" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "gender" TEXT,
  "qualification" TEXT,
  "experience" TEXT,
  "english" TEXT,
  "certificates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "setup" TEXT,
  "legacySummary" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "FacultyJobApplication_createdAt_idx" ON "FacultyJobApplication"("createdAt");
CREATE INDEX IF NOT EXISTS "FacultyJobApplication_email_idx" ON "FacultyJobApplication"("email");

-- The old form stored only a summary in each administrator's notification.
-- Retain that evidence once per identical summary, without inventing missing fields.
INSERT INTO "FacultyJobApplication" ("id", "name", "email", "phone", "legacySummary", "createdAt")
SELECT 'legacy-faculty-' || md5("body"),
  split_part("body", ' applied for Gandharva online faculty', 1),
  substring("body" from 'Contact: ([^,]+),'),
  substring("body" from 'Contact: [^,]+, (.*)\.$'),
  "body", min("createdAt")
FROM "Notification"
WHERE "title" = 'New Faculty Job Application' AND "link" = '/admin/teachers'
GROUP BY "body"
ON CONFLICT ("id") DO NOTHING;

-- Qualification and experience are also present in the original notification template.
UPDATE "FacultyJobApplication"
SET "qualification" = substring("legacySummary" from ' applied for Gandharva online faculty \((.*), .* exp\)\. Contact:'),
    "experience" = substring("legacySummary" from ' applied for Gandharva online faculty \(.*, (.*) exp\)\. Contact:')
WHERE "legacySummary" IS NOT NULL AND "qualification" IS NULL AND "experience" IS NULL;

UPDATE "Notification" AS n
SET "link" = '/admin/teachers/applications/' || a."id"
FROM "FacultyJobApplication" AS a
WHERE n."title" = 'New Faculty Job Application'
  AND n."link" = '/admin/teachers'
  AND a."legacySummary" = n."body";
