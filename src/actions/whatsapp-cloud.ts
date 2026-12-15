"use server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimiter } from "@/lib/rate-limit";
import { authorizeWhatsApp } from "@/lib/whatsapp/access";
import { cloudConfig, graph } from "@/lib/whatsapp/cloud";
import { sendReply } from "@/lib/whatsapp/reply";

export async function replyToWhatsApp(request: { requestId: string; chatKey: string; text: string }) {
  const session = await auth();
  if (!session?.user?.id) return "UNAUTHORIZED";
  const { config } = cloudConfig();
  if (!config) return "DISABLED";
  if (!rateLimiter.check("wa-reply:" + session.user.id, 30, 60000).success) return "RATE_LIMITED";
  try {
    return await sendReply(db, session.user, config, request);
  } catch {
    return "UNCONFIRMED";
  }
}

export async function checkWhatsAppConnection() {
  const session = await auth();
  if (!session?.user?.id) return "Sign in again.";
  await authorizeWhatsApp(db, session.user, "settings");
  const { config } = cloudConfig();
  if (!config) return "Complete the server configuration first.";
  if (!rateLimiter.check("wa-check:" + session.user.id, 5, 60000).success) return "Try again in a minute.";
  try {
    const response = await graph(config, "?fields=id");
    if (response.ok && (await response.json()).id === config.WHATSAPP_PHONE_NUMBER_ID) {
      return "Meta confirmed access to this phone ID. Webhook delivery is checked separately.";
    }
    return "Meta could not verify the phone ID. Check the token, version and permissions.";
  } catch {
    return "Could not reach Meta. Try again later.";
  }
}
