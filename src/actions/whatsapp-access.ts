"use server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { changeAccess } from "@/lib/whatsapp/access";
import { ForbiddenError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const command = z.union([
  z.object({ action: z.enum(["ADMIN", "EXECUTIVE"]), email: z.string().trim().toLowerCase().email() }),
  z.object({ action: z.enum(["ADMIN", "EXECUTIVE", "REMOVE", "SIGN_OUT"]), userId: z.string().min(1) }),
]);

export async function updateWhatsAppAccess(_state: string, form: FormData) {
  const session = await auth();
  if (!session?.user?.id) return "Sign in again to continue.";
  const parsed = command.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Check the account and role.";
  try {
    await changeAccess(db, session.user, parsed.data);
  } catch (error) {
    if (error instanceof ForbiddenError) return "Access unchanged. Check permissions and use an active, verified account.";
    return "Could not save. Refresh the team list and retry.";
  }
  revalidatePath("/dashboard/whatsapp");
  revalidatePath("/admin/whatsapp");
  return parsed.data.action === "SIGN_OUT" ? "Executive signed out." : "Access updated. Sign in again to use a new role.";
}
