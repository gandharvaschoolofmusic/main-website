import { createHash } from "node:crypto";
import { sendNotification } from "web-push";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { authorizeWhatsApp, type Identity } from "./access";
import { seal, unseal, type CloudConfig } from "./cloud";

export function pushKey() {
  return (
    (process.env.WHATSAPP_VAPID_PRIVATE_KEY &&
      process.env.WHATSAPP_VAPID_PUBLIC_KEY) ||
    ""
  );
}
const endpoint = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)$/.test(
        url.hostname,
      )
    );
  });
const sub = z.object({
  endpoint,
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^[\w-]{87}$/),
  }),
});
const options = z.object({ messages: z.boolean(), unassigned: z.boolean() });
export async function device(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
  raw: unknown,
  preferences?: unknown,
) {
  const subscription = sub.parse(raw);
  const id = createHash("sha256").update(subscription.endpoint).digest("hex");
  return db.$transaction(async (tx) => {
    await authorizeWhatsApp(tx, actor, "chat");
    const where = { id, userId: actor.id, version: actor.whatsAppVersion! };
    if (preferences === undefined)
      return tx.whatsAppPush.findFirst({
        where,
        select: { messages: true, unassigned: true },
      });
    const prefs = options.parse(preferences);
    if (!prefs.messages && !prefs.unassigned) {
      await tx.whatsAppPush.deleteMany({ where: { id, userId: actor.id } });
      return null;
    }
    if (!pushKey()) throw Error("Push unavailable");
    const data = {
      ...where,
      ...prefs,
      payload: seal(c, "push:" + id, subscription),
    };
    await tx.whatsAppPush.upsert({ where: { id }, create: data, update: data });
    return prefs;
  });
}

export async function notifyStaff(
  db: PrismaClient,
  c: CloudConfig,
  keys: string[],
  send = sendNotification,
) {
  const publicKey = pushKey();
  if (!publicKey || !keys.length) return;
  const [devices, unassigned] = await Promise.all([
    db.whatsAppPush.findMany({
      where: { member: { user: { isActive: true } } },
      include: { member: { select: { sessionVersion: true } } },
    }),
    db.whatsAppQuery.findFirst({
      where: {
        phoneId: c.WHATSAPP_PHONE_NUMBER_ID,
        chatKey: { in: keys },
        ownerId: null,
        lost: false,
      },
      select: { chatKey: true },
    }),
  ]);
  for (let i = 0; i < devices.length; i += 8)
    await Promise.all(
      devices.slice(i, i + 8).map(async (d) => {
        if (
          d.version !== d.member.sessionVersion ||
          !(d.messages || (d.unassigned && unassigned))
        )
          return;
        try {
          const subscription = sub.parse(unseal(c, "push:" + d.id, d.payload));
          await send(
            subscription,
            JSON.stringify({ unassigned: !!unassigned && d.unassigned }),
            {
              TTL: 300,
              timeout: 6000,
              vapidDetails: {
                subject: "https://www.gandharvaschoolofmusic.com",
                publicKey,
                privateKey: process.env.WHATSAPP_VAPID_PRIVATE_KEY!,
              },
            },
          );
        } catch (error) {
          if (
            error &&
            typeof error === "object" &&
            "statusCode" in error &&
            (error.statusCode === 410 || error.statusCode === 404)
          )
            await db.whatsAppPush.deleteMany({
              where: { id: d.id, payload: d.payload },
            });
        }
      }),
    );
}
