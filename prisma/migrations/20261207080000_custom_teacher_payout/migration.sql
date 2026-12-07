-- NULL keeps the teacher's existing day/night rates; zero is an explicit custom rate.
ALTER TABLE "Enrollment" ADD COLUMN IF NOT EXISTS "customTeacherPayoutMinor" INTEGER;
