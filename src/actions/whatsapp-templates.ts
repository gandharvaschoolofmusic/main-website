"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimiter } from "@/lib/rate-limit";
import { authorizeWhatsApp } from "@/lib/whatsapp/access";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import {
  sendTemplate,
  setRule,
  syncTemplates,
  submitTemplate,
} from "@/lib/whatsapp/templates";
import { scheduleNotice } from "@/lib/whatsapp/scheduler";
import { revalidatePath } from "next/cache";

async function context(admin = false) {
  const session = await auth();
  const { config } = cloudConfig();
  if (!session?.user?.id || !config) throw Error("Unavailable");
  const actor = session.user;
  await authorizeWhatsApp(db, actor, admin ? "automation" : "sendTemplate");
  return { actor, config };
}
export async function templateOptions() {
  const { config } = await context();
  return db.whatsAppTemplate.findMany({
    where: { account: config.WHATSAPP_BUSINESS_ACCOUNT_ID },
    orderBy: { name: "asc" },
    select: {
      id: true,
      body: true,
      name: true,
      language: true,
      status: true,
      category: true,
      supported: true,
      reason: true,
    },
  });
}
export async function sendApproved(input: unknown) {
  try {
    const { actor, config } = await context();
    if (!rateLimiter.check("wa-reply:" + actor.id, 30, 60000).success)
      return "RATE_LIMITED";
    return await sendTemplate(db, config, { actor }, input);
  } catch {
    return "UNCONFIRMED";
  }
}
export async function manageTemplates(_previous: string, form: FormData) {
  try {
    const { actor, config } = await context(true);
    if (!rateLimiter.check("wa-admin:" + actor.id, 30, 60000).success)
      return "Please wait a minute.";
    const data = Object.fromEntries(form);
    let message = "Changes saved.";
    switch (data.op) {
      case "sync":
        message =
          (await syncTemplates(db, config, actor)) + " templates synced.";
        break;
      case "enable":
      case "disable":
        await setRule(
          db,
          config,
          actor,
          z.string().parse(data.trigger),
          z.string().parse(data.templateId),
          data.op === "enable",
        );
        break;
      case "schedule":
        await scheduleNotice(db, config, actor, data);
        message = "Reminder scheduled.";
        break;
      case "cancel": {
        const result = await db.whatsAppJob.updateMany({
          where: {
            id: z.string().parse(data.id),
            phoneId: config.WHATSAPP_PHONE_NUMBER_ID,
            state: "READY",
          },
          data: { state: "CANCELLED" },
        });
        message = result.count
          ? "Reminder cancelled."
          : "This reminder is no longer pending.";
        break;
      }
      case "submit":
        await submitTemplate(db, config, actor, {
          ...data,
          examples: form.getAll("example"),
        });
        message = "Submitted to Meta. Sync to check approval.";
        break;
      default:
        return "Unknown action.";
    }
    revalidatePath("/admin/whatsapp");
    revalidatePath("/dashboard/whatsapp");
    return message;
  } catch {
    return form.get("op") === "schedule"
      ? "Could not schedule. Check the record ID, date, active rule and any duplicate reminder."
      : "Could not complete this action. Check your access, template fields and Meta settings.";
  }
}
