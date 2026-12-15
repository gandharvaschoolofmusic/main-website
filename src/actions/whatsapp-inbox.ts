"use server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { editChat, inbox, type InboxCommand } from "@/lib/whatsapp/inbox";
import { z } from "zod";
import { rateLimiter } from "@/lib/rate-limit";

export async function fetchInbox(
  selected: string | null,
  limit: number,
  depth: number,
) {
  const session = await auth();
  const { config } = cloudConfig();
  if (!session?.user?.id || !config) throw new Error("Inbox unavailable");
  return inbox(
    db,
    session.user,
    config,
    z.string().length(64).nullable().parse(selected),
    z.number().int().min(1).max(1000).parse(limit),
    z.number().int().min(1).max(2000).parse(depth),
  );
}

export async function changeChat(input: InboxCommand) {
  const session = await auth();
  const { config } = cloudConfig();
  if (!session?.user?.id || !config) throw new Error("Inbox unavailable");
  if (!rateLimiter.check("chat:" + session.user.id, 90, 60000).success)
    throw new Error("Please wait");
  return editChat(db, session.user, config, input);
}
