BEGIN;
CREATE TABLE "WhatsAppQuery" (
 "chatKey" TEXT PRIMARY KEY REFERENCES "WhatsAppChat"("chatKey") ON DELETE CASCADE,
 "phoneId" TEXT NOT NULL, "ownerId" TEXT, "profile" TEXT, "course" TEXT,
 "trialId" TEXT UNIQUE, "followAt" TIMESTAMPTZ(6), "lost" BOOLEAN NOT NULL DEFAULT false,
 "version" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WhatsAppQuery_phoneId_createdAt_idx" ON "WhatsAppQuery"("phoneId","createdAt");
CREATE TABLE "WhatsAppPackage" (
 "trialId" TEXT PRIMARY KEY, "enrollmentId" TEXT NOT NULL UNIQUE, "ownerId" TEXT NOT NULL,
 "purchasedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "startsAt" TIMESTAMPTZ(6) NOT NULL, "expiresAt" TIMESTAMPTZ(6),
 "sessions" TEXT[] NOT NULL, "teachers" JSONB NOT NULL
);
ALTER TABLE "WhatsAppQuery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppPackage" ENABLE ROW LEVEL SECURITY;
COMMIT;
