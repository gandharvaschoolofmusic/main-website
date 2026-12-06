"use server";

import { Role } from "@prisma/client";
import { revalidatePath, updateTag } from "next/cache";
import { requireRole } from "@/lib/auth-helpers";
import { db } from "@/lib/db";
import { studentTermsVersion } from "@/lib/student-terms";

export async function acceptStudentTerms(version: string) {
  const user = await requireRole(Role.STUDENT);
  if (version !== studentTermsVersion) throw new Error("The policy has changed. Refresh and read the latest version before agreeing.");
  // One-way, atomic acceptance: repeated requests never replace the first date.
  await db.user.updateMany({
    where: { id: user.id, role: Role.STUDENT, studentTermsAcceptedAt: null },
    data: { studentTermsAcceptedAt: new Date(), studentTermsVersion },
  });
  const saved = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { studentTermsAcceptedAt: true } });
  updateTag("admin-students");
  revalidatePath("/admin/students");
  revalidatePath("/student/dashboard", "layout");
  return { acceptedAt: saved.studentTermsAcceptedAt!.toISOString() };
}

export async function saveStudentMediaConsent(version: string, consent: boolean) {
  const user = await requireRole(Role.STUDENT);
  if (version !== studentTermsVersion) throw new Error("The policy has changed. Refresh and read the latest version.");
  if (typeof consent !== "boolean") throw new Error("Choose whether to give consent.");
  const saved = await db.user.update({
    where: { id: user.id, role: Role.STUDENT },
    data: {
      studentMediaConsent: consent,
      studentMediaConsentUpdatedAt: new Date(),
      studentMediaConsentVersion: version,
    },
    select: { studentMediaConsent: true, studentMediaConsentUpdatedAt: true },
  });
  updateTag("admin-students");
  revalidatePath("/admin/students");
  revalidatePath("/student/dashboard/terms");
  return { consent: saved.studentMediaConsent!, updatedAt: saved.studentMediaConsentUpdatedAt!.toISOString() };
}
