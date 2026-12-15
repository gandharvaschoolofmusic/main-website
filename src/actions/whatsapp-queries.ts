"use server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { saveQuery } from "@/lib/whatsapp/queries";
import { rateLimiter } from "@/lib/rate-limit";
import { updateTag } from "next/cache";

export async function editLead(data: FormData) {
  const user = (await auth())?.user;
  const { config } = cloudConfig();
  if (
    !user?.id ||
    !config ||
    !rateLimiter.check("wa-query:" + user.id, 30, 60000).success
  )
    return false;
  try {
    await saveQuery(db, user, config, {
      ...Object.fromEntries(data),
      version: Number(data.get("version")),
    });
  } catch {
    return false;
  }
  if (data.get("action") === "trial") {
    updateTag("admin-trials");
    updateTag("admin-enrollments");
    updateTag("admin-overview");
    updateTag("admin-students");
  }
  return true;
}
