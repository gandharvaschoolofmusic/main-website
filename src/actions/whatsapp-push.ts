"use server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { device } from "@/lib/whatsapp/push";
import { rateLimiter } from "@/lib/rate-limit";
export async function pushDevice(subscription: unknown, preferences?: unknown) {
  const user = (await auth())?.user;
  const { config } = cloudConfig();
  if (
    !config ||
    !user?.id ||
    !rateLimiter.check("wa-push:" + user.id, 30, 60000).success
  )
    throw Error("Unavailable");
  return device(db, user, config, subscription, preferences);
}
