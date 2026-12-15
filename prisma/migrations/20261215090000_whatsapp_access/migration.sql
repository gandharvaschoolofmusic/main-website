BEGIN;
CREATE TYPE "WhatsAppRole" AS ENUM ('OWNER', 'ADMIN', 'EXECUTIVE');
CREATE TABLE "WhatsAppMember" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "role" "WhatsAppRole" NOT NULL,
  "sessionVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "WhatsAppAccessEvent" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT,
  "subjectId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previousRole" "WhatsAppRole",
  "nextRole" "WhatsAppRole",
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WhatsAppAccessEvent_createdAt_idx" ON "WhatsAppAccessEvent"("createdAt");
ALTER TABLE "WhatsAppMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppAccessEvent" ENABLE ROW LEVEL SECURITY;
COMMIT;
