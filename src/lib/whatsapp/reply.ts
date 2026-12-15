import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { authorizeWhatsApp, type Identity } from "./access";
import { chatKey, graph, seal, unseal, type CloudConfig } from "./cloud";

const input = z
  .object({
    requestId: z.string().uuid(),
    chatKey: z.string().regex(/^[a-f0-9]{64}$/),
    text: z.string().trim().min(1).max(4096),
  })
  .strict();
const result = z.object({
  messages: z.array(z.object({ id: z.string().min(1) })).optional(),
  error: z.object({ code: z.number().int() }).optional(),
});

export async function sendReply(
  db: PrismaClient,
  identity: Identity,
  c: CloudConfig,
  request: unknown,
) {
  const { requestId: id, chatKey: key, text } = input.parse(request);
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const where = { phoneId, chatKey: key, direction: "IN" };
  const reservation = await db.$transaction(async (tx) => {
    await authorizeWhatsApp(tx, identity, "chat");
    if (process.env.WHATSAPP_SEND_ENABLED !== "true")
      return { state: "DISABLED" } as const;
    const chat = await tx.whatsAppChat.findUnique({
      where: { chatKey: key },
      select: { phoneId: true, blocked: true },
    });
    if (!chat || chat.phoneId !== phoneId || chat.blocked)
      return { state: "BLOCKED" };
    const existing = await tx.whatsAppMessage.findUnique({
      where: { id },
      select: { staffId: true, chatKey: true, state: true },
    });
    if (existing) {
      return {
        state:
          existing.staffId === identity.id && existing.chatKey === key
            ? existing.state
            : "CONFLICT",
      };
    }
    const latest = await tx.whatsAppMessage.findFirst({
      where: {
        ...where,
        occurredAt: { lte: new Date() },
        kind: { notIn: ["system", "reaction", "unsupported"] },
      },
      orderBy: { occurredAt: "desc" },
    });
    if (!latest?.metaId || Date.now() - latest.occurredAt.getTime() >= 86400000)
      return { state: "CLOSED" };
    const choice = await tx.whatsAppMessage.findFirst({
      where: { ...where, consent: { not: null } },
      orderBy: [{ occurredAt: "desc" }, { consent: "asc" }],
      select: { consent: true },
    });
    if (choice?.consent === false) return { state: "OPTED_OUT" };
    const { from } = z
      .object({ from: z.string().regex(/^\d{5,20}$/) })
      .parse(unseal(c, key + ":" + latest.metaId, latest.payload));
    if (chatKey(c, from) !== key) return { state: "CONFLICT" };
    const inserted = await tx.whatsAppMessage.createMany({
      data: [
        {
          id,
          phoneId,
          chatKey: key,
          staffId: identity.id,
          state: "SENDING",
          direction: "OUT",
          occurredAt: new Date(),
          kind: "text",
          payload: seal(c, key + ":" + id, { text }),
        },
      ],
      skipDuplicates: true,
    });
    return inserted.count ? { to: from } : { state: "CONFLICT" };
  });
  if (!reservation.to) return reservation.state;
  return deliver(db, c, id, reservation.to, {
    type: "text",
    text: { body: text, preview_url: false },
  });
}

export async function deliver(
  db: PrismaClient,
  c: CloudConfig,
  id: string,
  to: string,
  message: Record<string, unknown>,
) {
  // A timeout may mean Meta accepted the message. Never blindly retry a send.
  let state = "UNKNOWN";
  let metaId: string | undefined;
  let errorCode: number | undefined;
  try {
    const response = await graph(c, "/messages", {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      ...message,
    });
    const data = result.parse(await response.json());
    if (response.ok && data.messages?.[0]?.id) {
      metaId = data.messages[0].id;
      state = "ACCEPTED";
    } else if (response.status >= 400 && response.status < 500 && data.error) {
      state = "FAILED";
      if (response.status === 429) state = "THROTTLED";
      errorCode = data.error.code;
    }
  } catch {
    state = "UNKNOWN";
  }
  await db.whatsAppMessage.update({
    where: { id },
    data: {
      state: state === "THROTTLED" ? "FAILED" : state,
      metaId,
      errorCode,
    },
  });
  return state;
}
