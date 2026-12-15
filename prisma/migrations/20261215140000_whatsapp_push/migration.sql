BEGIN;
CREATE TABLE "WhatsAppPush" (
 "id" TEXT PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES "WhatsAppMember"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
 "version" TEXT NOT NULL,
 "payload" TEXT NOT NULL,
 "messages" BOOLEAN NOT NULL DEFAULT false,
 "unassigned" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "WhatsAppPush_userId_idx" ON "WhatsAppPush"("userId");
ALTER TABLE "WhatsAppPush" ENABLE ROW LEVEL SECURITY;
COMMIT;
