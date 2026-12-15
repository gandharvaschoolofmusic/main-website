import { z } from "zod";
import type { PrismaClient, WhatsAppTemplate } from "@prisma/client";
import { graph, seal, type CloudConfig } from "./cloud";
import { authorizeWhatsApp, type Identity } from "./access";
import { eligible, matches, slots, renderTemplate } from "./catalog";
import { decode } from "./inbox";
import { deliver } from "./reply";

const page = z.object({
  data: z.array(
    z.object({
      id: z.string().regex(/^\d+$/),
      name: z.string(),
      language: z.string(),
      category: z.string(),
      status: z.string(),
      rejected_reason: z.string().nullish(),
      components: z
        .array(z.object({ type: z.string(), text: z.string().optional() }))
        .default([]),
    }),
  ),
  paging: z
    .object({
      next: z.string().optional(),
      cursors: z.object({ after: z.string().optional() }).optional(),
    })
    .optional(),
});
export async function syncTemplates(
  db: PrismaClient,
  c: CloudConfig,
  actor: Identity,
) {
  await authorizeWhatsApp(db, actor, "automation");
  const account = c.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const entries: WhatsAppTemplate[] = [];
  const syncedAt = new Date();
  let after = "";
  const visited = new Set<string>();
  do {
    if (visited.has(after) || visited.size >= 50)
      throw Error("Incomplete template list");
    visited.add(after);
    const query = new URLSearchParams({
      fields: "id,name,language,status,category,components,rejected_reason",
      limit: "100",
    });
    if (after) query.set("after", after);
    const res = await graph(
      c,
      "/message_templates?" + query,
      undefined,
      account,
    );
    if (!res.ok) throw Error("Template sync failed");
    const data = page.parse(await res.json());
    for (const { components, rejected_reason, ...t } of data.data) {
      const body = components.find((x) => x.type === "BODY")?.text || "";
      entries.push({
        ...t,
        body,
        account,
        syncedAt,
        reason: rejected_reason ?? null,
        supported: !!body && components.length === 1 && slots(body) >= 0,
      });
    }
    after = data.paging?.next ? data.paging.cursors?.after || "" : "";
    if (data.paging?.next && !after) throw Error("Missing cursor");
  } while (after);
  await db.$transaction(
    async (tx) => {
      await authorizeWhatsApp(tx, actor, "automation");
      const previous = await tx.whatsAppTemplate.findMany({
        where: { account },
      });
      const active = await tx.whatsAppRule.findMany({
        where: { phoneId, enabled: true },
      });
      for (const rule of active) {
        const next = entries.find((t) => t.id === rule.templateId);
        const old = previous.find((t) => t.id === rule.templateId);
        if (
          !next ||
          !matches(next, rule.trigger) ||
          next.body !== old?.body ||
          next.language !== old.language
        ) {
          await tx.whatsAppRule.updateMany({
            where: { phoneId, trigger: rule.trigger },
            data: { enabled: false },
          });
          await tx.whatsAppJob.updateMany({
            where: { phoneId, trigger: rule.trigger, state: "READY" },
            data: { state: "CANCELLED" },
          });
        }
      }
      await tx.whatsAppTemplate.deleteMany({ where: { account } });
      if (entries.length)
        await tx.whatsAppTemplate.createMany({ data: entries });
    },
    { isolationLevel: "Serializable" },
  );
  return entries.length;
}

export async function submitTemplate(
  db: PrismaClient,
  c: CloudConfig,
  actor: Identity,
  input: unknown,
) {
  await authorizeWhatsApp(db, actor, "automation");
  const { name, language, body, examples, id } = z
    .object({
      name: z.string().regex(/^[a-z][a-z0-9_]{1,100}$/),
      language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/),
      body: z.string().trim().min(1).max(1024),
      examples: z.array(z.string().trim().min(1).max(200)).max(20),
      id: z.string().regex(/^\d+$/).optional(),
    })
    .parse(input);
  if (slots(body) !== examples.length) throw Error("Invalid example count");
  const components = [
    {
      type: "BODY",
      text: body,
      ...(examples.length ? { example: { body_text: [examples] } } : {}),
    },
  ];
  if (id)
    await db.whatsAppTemplate.findFirstOrThrow({
      where: {
        id,
        account: c.WHATSAPP_BUSINESS_ACCOUNT_ID,
        name,
        language,
        status: "REJECTED",
        category: "UTILITY",
        supported: true,
      },
    });
  const res = await graph(
    c,
    id ? "" : "/message_templates",
    id ? { components } : { name, language, category: "UTILITY", components },
    id || c.WHATSAPP_BUSINESS_ACCOUNT_ID,
  );
  if (!res.ok) throw Error("Submission failed");
}

export async function setRule(
  db: PrismaClient,
  c: CloudConfig,
  actor: Identity,
  trigger: string,
  templateId: string,
  enabled: boolean,
) {
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  await db.$transaction(
    async (tx) => {
      await authorizeWhatsApp(tx, actor, "automation");
      const template = await tx.whatsAppTemplate.findFirst({
        where: { id: templateId, account: c.WHATSAPP_BUSINESS_ACCOUNT_ID },
      });
      if (enabled && (!template || !matches(template, trigger)))
        throw Error("Approval required");
      const where = { phoneId, trigger };
      if (
        enabled &&
        (await tx.whatsAppRule.findFirst({
          where: { ...where, templateId, enabled: true },
        }))
      )
        return;
      const fields = {
        changedBy: actor.id,
        enabled,
        templateId,
        changedAt: new Date(),
      };
      if (enabled)
        await tx.whatsAppRule.upsert({
          where: { phoneId_trigger: where },
          create: { ...where, ...fields },
          update: fields,
        });
      else
        await tx.whatsAppRule.updateMany({
          where,
          data: { enabled: false, changedBy: actor.id, changedAt: new Date() },
        });
      await tx.whatsAppJob.updateMany({
        where: { ...where, state: "READY" },
        data: { state: "CANCELLED" },
      });
      await tx.whatsAppAccessEvent.create({
        data: {
          actorId: actor.id,
          subjectId: trigger,
          action: enabled ? "RULE_ENABLED" : "RULE_DISABLED",
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
}

export const sendInput = z
  .object({
    id: z.string().uuid(),
    key: z.string().regex(/^[0-9a-f]{64}$/),
    templateId: z.string().regex(/^\d+$/),
    body: z.string().max(1024),
    values: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(512)
          .regex(/^[^\r\n\t]+$/),
      )
      .max(20),
  })
  .strict();
type Source = { actor: Identity } | { jobId: string };
export async function sendTemplate(
  db: PrismaClient,
  c: CloudConfig,
  source: Source,
  raw: unknown,
) {
  const { id, key, templateId, body, values } = sendInput.parse(raw);
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const pending = await db.$transaction(async (tx) => {
    const actor = "actor" in source ? source.actor : null;
    if (actor) await authorizeWhatsApp(tx, actor, "sendTemplate");
    if (process.env.WHATSAPP_SEND_ENABLED !== "true")
      return { state: "DISABLED" };
    const t = await tx.whatsAppTemplate.findFirst({
      where: { id: templateId, account: c.WHATSAPP_BUSINESS_ACCOUNT_ID },
    });
    if (!t || !eligible(t) || t.body !== body || slots(body) !== values.length)
      return { state: "UNAVAILABLE" };
    let kind = "template";
    if ("jobId" in source) {
      const job = await tx.whatsAppJob.findFirst({
        where: {
          id: source.jobId,
          phoneId,
          templateId,
          state: "RUNNING",
          expiresAt: { gt: new Date() },
        },
      });
      if (
        !job ||
        !matches(t, job.trigger) ||
        process.env.WHATSAPP_AUTOMATION_ENABLED !== "true"
      )
        return { state: "CANCELLED" };
      const rule = await tx.whatsAppRule.findFirst({
        where: { phoneId, trigger: job.trigger, templateId, enabled: true },
      });
      if (!rule) return { state: "CANCELLED" };
      kind = "auto:" + t.name;
    }
    const chat = await tx.whatsAppChat.findFirst({
      where: { phoneId, chatKey: key },
    });
    if (!chat || chat.blocked) return { state: "BLOCKED" };
    const choice = await tx.whatsAppMessage.findFirst({
      where: { phoneId, chatKey: key, direction: "IN", consent: { not: null } },
      orderBy: [{ occurredAt: "desc" }, { consent: "asc" }],
      select: { consent: true },
    });
    if (!choice?.consent) return { state: "NO_CONSENT" };
    const { from } = decode(c, chat);
    const payload = seal(c, key + ":" + id, {
      text: renderTemplate(body, values),
      templateId,
      language: t.language,
    });
    const inserted = await tx.whatsAppMessage.createMany({
      data: [
        {
          id,
          phoneId,
          chatKey: key,
          kind,
          staffId: actor?.id,
          direction: "OUT",
          payload,
          state: "SENDING",
          occurredAt: new Date(),
        },
      ],
      skipDuplicates: true,
    });
    if (!inserted.count) return { state: "DUPLICATE" };
    return { from, name: t.name, language: t.language };
  });
  if (!pending.from) return pending.state || "UNKNOWN";
  const components = values.length
    ? [
        {
          type: "body",
          parameters: values.map((text) => ({ type: "text", text })),
        },
      ]
    : [];
  return deliver(db, c, id, pending.from, {
    type: "template",
    template: {
      name: pending.name,
      language: { code: pending.language },
      components,
    },
  });
}
