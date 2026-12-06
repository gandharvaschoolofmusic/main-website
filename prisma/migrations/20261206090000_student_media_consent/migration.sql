ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "studentMediaConsent" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "studentMediaConsentUpdatedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "studentMediaConsentVersion" TEXT;
