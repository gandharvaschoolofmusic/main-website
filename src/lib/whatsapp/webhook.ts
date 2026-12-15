import { createHmac, timingSafeEqual } from "node:crypto";
import type { PrismaClient, Prisma } from "@prisma/client";
import { z } from "zod";
import { chatKey, seal, type CloudConfig } from "./cloud";
import { getPhoneLookupVariations, normalizePhoneNumber } from "../phone-utils";

const timestamp = z
  .string()
  .regex(/^\d{1,11}$/)
  .transform((s) => new Date(Number(s) * 1000));
const message = z
  .object({
    id: z.string().min(1),
    from: z.string().regex(/^\d{5,20}$/),
    type: z.string(),
    timestamp,
    text: z.object({ body: z.string() }).optional(),
  })
  .passthrough();
const receipt = z.object({
  id: z.string().min(1),
  status: z.string(),
  timestamp,
  errors: z.array(z.object({ code: z.number().int() })).optional(),
});
const envelope = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      id: z.string(),
      changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
    }),
  ),
});
const event = z.object({
  messaging_product: z.literal("whatsapp"),
  metadata: z.object({ phone_number_id: z.string() }),
  contacts: z
    .array(
      z.object({
        wa_id: z.string(),
        profile: z.object({ name: z.string() }).optional(),
      }),
    )
    .optional(),
  messages: z.array(message).optional(),
  statuses: z.array(receipt).optional(),
});

function equal(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifySubscription(url: string, c: CloudConfig) {
  const q = new URL(url).searchParams;
  const challenge = q.get("hub.challenge");
  if (
    q.get("hub.mode") !== "subscribe" ||
    !challenge ||
    !equal(q.get("hub.verify_token") ?? "", c.WHATSAPP_VERIFY_TOKEN)
  ) {
    return new Response(null, { status: 403 });
  }
  return new Response(challenge, {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}

export async function receive(
  db: PrismaClient,
  req: Request,
  c: CloudConfig,
  onNew?: (keys: string[]) => void,
) {
  const signature = req.headers.get("x-hub-signature-256") ?? "";
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return 401;
  const limit = 4 * 1024 * 1024;
  if (Number(req.headers.get("content-length")) > limit) return 413;
  const reader = req.body?.getReader();
  if (!reader) return 400;
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return 413;
    }
    parts.push(value);
  }
  const raw = Buffer.concat(parts);
  const digest = createHmac("sha256", c.WHATSAPP_APP_SECRET)
    .update(raw)
    .digest("hex");
  if (!equal(signature, "sha256=" + digest)) return 401;
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const messages: Prisma.WhatsAppMessageCreateManyInput[] = [];
  const chats = new Map<string, Prisma.WhatsAppChatCreateManyInput>();
  const prospects = new Map<string, string>();
  const receipts: Prisma.WhatsAppReceiptCreateManyInput[] = [];
  const changes: Prisma.PrismaPromise<unknown>[] = [];
  try {
    for (const entry of envelope.parse(JSON.parse(raw.toString("utf8")))
      .entry) {
      if (entry.id !== c.WHATSAPP_BUSINESS_ACCOUNT_ID) continue;
      for (const change of entry.changes) {
        if (change.field === "message_template_status_update") {
          const update = z
            .object({
              event: z.string(),
              message_template_name: z.string(),
              message_template_language: z.string(),
              reason: z.string().nullish(),
            })
            .parse(change.value);
          // A status event does not contain the reviewed body. Never approve a
          // cached body from that event alone. Require a fresh sync for approval.
          if (update.event !== "APPROVED") {
            changes.push(
              db.whatsAppTemplate.updateMany({
                where: {
                  account: entry.id,
                  name: update.message_template_name,
                  language: update.message_template_language,
                },
                data: { status: update.event, reason: update.reason ?? null },
              }),
            );
          }
          continue;
        }
        if (change.field !== "messages") continue;
        const data = event.parse(change.value);
        if (data.metadata.phone_number_id !== phoneId) continue;
        for (const m of data.messages ?? []) {
          const key = chatKey(c, m.from);
          const name = data.contacts?.find(
            (contact) => contact.wa_id === m.from,
          )?.profile?.name;
          chats.set(key, {
            phoneId,
            chatKey: key,
            country: m.from.startsWith("91")
              ? "IN"
              : m.from.startsWith("44")
                ? "GB"
                : m.from.startsWith("971")
                  ? "AE"
                  : m.from.startsWith("65")
                    ? "SG"
                    : m.from.startsWith("61")
                      ? "AU"
                      : null,
            contact: seal(c, "contact:" + key, { from: m.from, name }),
          });
          const keyword = m.text?.body.trim().toUpperCase();
          if (
            !["system", "reaction", "unsupported"].includes(m.type) &&
            keyword !== "STOP" &&
            keyword !== "START"
          )
            prospects.set(key, m.from);
          messages.push({
            phoneId,
            chatKey: key,
            metaId: m.id,
            direction: "IN",
            state: "RECEIVED",
            kind: m.type,
            occurredAt: m.timestamp,
            payload: seal(c, key + ":" + m.id, m),
            consent:
              keyword === "STOP" ? false : keyword === "START" ? true : null,
          });
        }
        for (const s of data.statuses ?? []) {
          if (!["sent", "delivered", "read", "failed"].includes(s.status))
            continue;
          receipts.push({
            phoneId,
            metaId: s.id,
            status: s.status,
            occurredAt: s.timestamp,
            errorCode: s.errors?.[0]?.code,
          });
        }
      }
    }
  } catch {
    return 400;
  }
  // Acknowledge only after durable storage. Duplicate deliveries are harmless.
  if (messages.length || receipts.length || changes.length) {
    const phones = [...prospects.values()].flatMap((n) =>
      getPhoneLookupVariations("+" + n),
    );
    const users = phones.length
      ? await db.user.findMany({
          where: {
            isActive: true,
            role: { in: ["STUDENT", "TEACHER"] },
            OR: [{ phone: { in: phones } }, { guardianPhone: { in: phones } }],
          },
          select: { phone: true, guardianPhone: true },
        })
      : [];
    const known = new Set(
      users.flatMap((u) =>
        [u.phone, u.guardianPhone].map((n) => normalizePhoneNumber(n || "")),
      ),
    );
    const leads = [...prospects]
      .filter(([, n]) => !known.has("+" + n))
      .map(([chatKey]) => ({ chatKey, phoneId }));
    const [inserted] = await db.$transaction([
      db.whatsAppMessage.createManyAndReturn({
        data: messages,
        skipDuplicates: true,
        select: { chatKey: true, kind: true, consent: true },
      }),
      ...changes,
      db.whatsAppChat.createMany({
        data: [...chats.values()],
        skipDuplicates: true,
      }),
      db.whatsAppQuery.createMany({ data: leads, skipDuplicates: true }),
      db.whatsAppReceipt.createMany({ data: receipts, skipDuplicates: true }),
    ]);
    const keys = inserted
      .filter(
        (m) =>
          m.consent === null &&
          !["system", "reaction", "unsupported"].includes(m.kind),
      )
      .map((m) => m.chatKey);
    if (keys.length) onNew?.([...new Set(keys)]);
  }
  return 200;
}

export function deliveryStatus(
  receipts: { status: string }[],
  fallback: string,
) {
  return (
    ["read", "delivered", "failed", "sent"].find((status) =>
      receipts.some((r) => r.status === status),
    ) ?? fallback
  );
}
