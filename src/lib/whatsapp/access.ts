import type { Prisma, PrismaClient, WhatsAppRole } from "@prisma/client";
import { can, canChange, type Permission } from "./permissions";
import { ForbiddenError } from "../errors";

export type Identity = { id: string; whatsAppVersion?: string };

// An existing platform admin device can pick up its first WhatsApp Admin
// grant. Never use this path to replace a stale version or restore revoked access.
export async function firstAdminGrant(db: Prisma.TransactionClient, userId: string, sessionId: string) {
  const [grant] = await db.$queryRaw<{ sessionVersion: string }[]>`
    SELECT m."sessionVersion"
    FROM "AdminDeviceSession" d
    JOIN "User" u ON u.id = d."userId"
    JOIN "WhatsAppMember" m ON m."userId" = u.id
    WHERE d."sessionId" = ${sessionId} AND d."userId" = ${userId}
      AND NOT d."isRevoked" AND d."loginAt" <= m."createdAt"
      AND u."isActive" AND u."emailVerified" IS NOT NULL
      AND u.role = 'ADMIN' AND m.role = 'ADMIN'
      AND (SELECT count(*) FROM "WhatsAppAccessEvent" e
           WHERE e."subjectId" = u.id AND e.action IN ('ADMIN','EXECUTIVE','REMOVE','SIGN_OUT','BOOTSTRAP')) = 1
      AND EXISTS (SELECT 1 FROM "WhatsAppAccessEvent" e
                  WHERE e."subjectId" = u.id AND e.action = 'ADMIN'
                    AND e."previousRole" IS NULL AND e."nextRole" = 'ADMIN')
  `;
  return grant?.sessionVersion;
}

export async function authorizeWhatsApp(db: Prisma.TransactionClient, identity: Identity, permission: Permission) {
  if (!identity.id || !identity.whatsAppVersion) throw new ForbiddenError();
  const member = await db.whatsAppMember.findUnique({
    where: { userId: identity.id },
    select: { role: true, sessionVersion: true, user: { select: { isActive: true } } },
  });
  if (!member?.user.isActive || member.sessionVersion !== identity.whatsAppVersion || !can(member.role, permission)) {
    throw new ForbiddenError();
  }
  return member.role;
}

export async function bootstrapOwner(db: PrismaClient, account: string) {
  return db.$transaction(async tx => {
    const user = await tx.user.findUnique({
      where: account.includes("@") ? { email: account.toLowerCase() } : { id: account },
      select: { id: true, isActive: true, role: true },
    });
    if (!user?.isActive || user.role !== "ADMIN") throw new Error("An active platform administrator is required.");
    if (await tx.whatsAppMember.count({ where: { role: "OWNER" } })) throw new Error("An Owner already exists.");
    await tx.whatsAppMember.create({ data: { userId: user.id, role: "OWNER" } });
    await tx.whatsAppAccessEvent.create({ data: { subjectId: user.id, action: "BOOTSTRAP", nextRole: "OWNER" } });
  }, { isolationLevel: "Serializable" });
}

export async function changeAccess(db: PrismaClient, actor: Identity, command: {
  action: "ADMIN" | "EXECUTIVE" | "REMOVE" | "SIGN_OUT";
  email?: string;
  userId?: string;
}) {
  return db.$transaction(async tx => {
    const { action, email, userId } = command;
    const role = await authorizeWhatsApp(tx, actor, action === "SIGN_OUT" ? "signOut" : "manage");
    const user = await tx.user.findUnique({
      where: userId ? { id: userId } : { email },
      select: { id: true, isActive: true, emailVerified: true, whatsAppMember: { select: { role: true } } },
    });
    const previousRole = user?.whatsAppMember?.role ?? null;
    if (!user || user.id === actor.id || !canChange(role, previousRole, action)) throw new ForbiddenError();
    const where = { userId: user.id };
    let nextRole: WhatsAppRole | null = previousRole;
    if (action === "REMOVE") {
      await tx.whatsAppMember.delete({ where });
      nextRole = null;
    } else if (action === "SIGN_OUT") {
      await tx.whatsAppMember.update({ where, data: { sessionVersion: crypto.randomUUID() } });
    } else {
      if (!user.isActive || !user.emailVerified || (!!email === !!previousRole)) throw new ForbiddenError();
      nextRole = action;
      if (previousRole) {
        await tx.whatsAppMember.update({ where, data: { role: action, sessionVersion: crypto.randomUUID() } });
      } else {
        await tx.whatsAppMember.create({ data: { ...where, role: action } });
      }
    }
    await tx.whatsAppAccessEvent.create({ data: {
      actorId: actor.id, subjectId: user.id, action, previousRole, nextRole,
    } });
  }, { isolationLevel: "Serializable" });
}
