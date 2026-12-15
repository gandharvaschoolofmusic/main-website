BEGIN;
CREATE TABLE "WhatsAppMessage" (
  "id" TEXT PRIMARY KEY,
  "phoneId" TEXT NOT NULL,
  "chatKey" TEXT NOT NULL,
  "metaId" TEXT UNIQUE,
  "direction" TEXT NOT NULL CHECK ("direction" IN ('IN','OUT')),
  "kind" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "consent" BOOLEAN,
  "staffId" TEXT,
  "state" TEXT NOT NULL CHECK ("state" IN ('RECEIVED','SENDING','ACCEPTED','FAILED','UNKNOWN')),
  "errorCode" INTEGER,
  "occurredAt" TIMESTAMPTZ(6) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WhatsAppMessage_phoneId_chatKey_occurredAt_idx" ON "WhatsAppMessage"("phoneId","chatKey","occurredAt");
CREATE INDEX "WhatsAppMessage_phoneId_createdAt_idx" ON "WhatsAppMessage"("phoneId","createdAt");
CREATE TABLE "WhatsAppReceipt" (
  "phoneId" TEXT NOT NULL,
  "metaId" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('sent','delivered','read','failed')),
  "occurredAt" TIMESTAMPTZ(6) NOT NULL,
  "errorCode" INTEGER,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("phoneId","metaId","status")
);
CREATE INDEX "WhatsAppReceipt_phoneId_createdAt_idx" ON "WhatsAppReceipt"("phoneId","createdAt");
ALTER TABLE "WhatsAppMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppReceipt" ENABLE ROW LEVEL SECURITY;
COMMIT;
