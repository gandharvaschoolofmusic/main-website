import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

export async function recordPackage(
  tx: Prisma.TransactionClient,
  trialId: string,
  enrollment: {
    id: string;
    studentId: string;
    teacherId: string | null;
    sessionsRemaining: number;
  },
) {
  const query = await tx.whatsAppQuery.findUnique({ where: { trialId } });
  if (!query) return;
  const trial = await tx.trialRequest.findUniqueOrThrow({
    where: { id: trialId },
    select: { studentId: true, status: true },
  });
  if (
    !query.ownerId ||
    query.lost ||
    trial.status === "CANCELLED" ||
    trial.status === "NOT_CONVERTED" ||
    trial.studentId !== enrollment.studentId ||
    enrollment.sessionsRemaining < 1 ||
    enrollment.sessionsRemaining > 10000
  )
    throw Error("Check the trial, owner and session count");
  const purchasedAt = new Date();
  await tx.whatsAppPackage.create({
    data: {
      trialId,
      enrollmentId: enrollment.id,
      ownerId: query.ownerId,
      purchasedAt,
      startsAt: new Date(purchasedAt.getTime() + 7 * 86400000),
      sessions: Array.from({ length: enrollment.sessionsRemaining }, () =>
        randomUUID(),
      ),
      teachers: [
        {
          teacherId: enrollment.teacherId,
          at: purchasedAt.toISOString(),
          remaining: enrollment.sessionsRemaining,
        },
      ],
    },
  });
}

export async function recordTeacher(
  tx: Prisma.TransactionClient,
  enrollmentId: string,
  teacherId: string | null,
) {
  const pkg = await tx.whatsAppPackage.findUnique({ where: { enrollmentId } });
  if (!pkg || !Array.isArray(pkg.teachers)) return;
  const enrollment = await tx.enrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    select: { sessionsRemaining: true },
  });
  await tx.whatsAppPackage.update({
    where: { enrollmentId },
    data: {
      teachers: [
        ...pkg.teachers,
        {
          teacherId,
          at: new Date().toISOString(),
          remaining: enrollment.sessionsRemaining,
        },
      ],
    },
  });
}
