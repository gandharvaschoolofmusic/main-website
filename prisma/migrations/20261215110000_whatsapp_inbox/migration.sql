BEGIN;
CREATE TABLE "WhatsAppChat" (
  "chatKey" TEXT PRIMARY KEY,
  "phoneId" TEXT NOT NULL,
  "contact" TEXT NOT NULL,
  "label" TEXT,
  "country" TEXT,
  "blocked" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WhatsAppChat_phoneId_createdAt_idx" ON "WhatsAppChat"("phoneId","createdAt");
CREATE TABLE "WhatsAppView" (
  "chatKey" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "pinned" BOOLEAN NOT NULL DEFAULT false,
  "readAt" TIMESTAMPTZ(6),
  "markedUnread" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("staffId","chatKey")
);
CREATE TABLE "WhatsAppNote" (
  "id" TEXT PRIMARY KEY,
  "chatKey" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WhatsAppNote_chatKey_createdAt_idx" ON "WhatsAppNote"("chatKey","createdAt");
ALTER TABLE "WhatsAppChat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppView" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppNote" ENABLE ROW LEVEL SECURITY;
COMMIT;
