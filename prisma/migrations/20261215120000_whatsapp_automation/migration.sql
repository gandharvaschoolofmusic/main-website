BEGIN;
CREATE TABLE "WhatsAppTemplate" (
  "id" TEXT PRIMARY KEY, "account" TEXT NOT NULL, "name" TEXT NOT NULL,
  "language" TEXT NOT NULL, "category" TEXT NOT NULL, "status" TEXT NOT NULL,
  "body" TEXT NOT NULL, "reason" TEXT, "supported" BOOLEAN NOT NULL,
  "syncedAt" TIMESTAMPTZ(6) NOT NULL
);
CREATE INDEX "WhatsAppTemplate_account_name_idx" ON "WhatsAppTemplate" ("account","name");
CREATE TABLE "WhatsAppRule" (
  "phoneId" TEXT NOT NULL, "trigger" TEXT NOT NULL, "templateId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false, "changedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "changedBy" TEXT NOT NULL, PRIMARY KEY ("phoneId","trigger")
);
CREATE TABLE "WhatsAppJob" (
  "id" TEXT PRIMARY KEY, "phoneId" TEXT NOT NULL, "trigger" TEXT NOT NULL,
  "templateId" TEXT NOT NULL, "recordId" TEXT NOT NULL, "audience" TEXT NOT NULL,
  "eventAt" TIMESTAMPTZ(6) NOT NULL, "runAt" TIMESTAMPTZ(6) NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL, "state" TEXT NOT NULL DEFAULT 'READY',
  "attempts" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMPTZ(6) NOT NULL
);
CREATE INDEX "WhatsAppJob_phoneId_state_runAt_idx" ON "WhatsAppJob" ("phoneId","state","runAt");
ALTER TABLE "WhatsAppTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppJob" ENABLE ROW LEVEL SECURITY;
COMMIT;
