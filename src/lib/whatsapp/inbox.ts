import type {
  PrismaClient,
  WhatsAppChat,
  WhatsAppMessage,
} from "@prisma/client";
import { z } from "zod";
import { normalizePhoneNumber, getPhoneLookupVariations } from "../phone-utils";
import { authorizeWhatsApp, type Identity } from "./access";
import { chatKey, seal, unseal, type CloudConfig } from "./cloud";
import { deliveryStatus } from "./webhook";
import { ForbiddenError } from "../errors";

const key = z.string().regex(/^[a-f0-9]{64}$/);
const number = z.string().regex(/^[1-9]\d{6,14}$/);
const contact = z.object({
  from: z.string().regex(/^\d{5,20}$/),
  name: z.string().optional(),
});
const body = z.object({
  text: z.union([z.string(), z.object({ body: z.string() })]).optional(),
  button: z.object({ text: z.string() }).optional(),
});
export function decode(c: CloudConfig, row: WhatsAppChat) {
  const person = contact.parse(
    unseal(c, "contact:" + row.chatKey, row.contact),
  );
  if (chatKey(c, person.from) !== row.chatKey) throw new ForbiddenError();
  return person;
}
function content(
  c: CloudConfig,
  m: Pick<
    WhatsAppMessage,
    "direction" | "metaId" | "id" | "chatKey" | "payload" | "kind"
  >,
) {
  const id = m.direction === "IN" ? m.metaId : m.id;
  const data = body.parse(unseal(c, m.chatKey + ":" + id, m.payload));
  return typeof data.text === "string"
    ? data.text
    : (data.text?.body ?? data.button?.text ?? "[" + m.kind + "]");
}
export const safe = (text: string) =>
  text.replace(/\+?\d(?:[ ().-]*\d){6,19}/g, (n) => "•••• " + n.slice(-4));
type Summary = WhatsAppChat & {
  mine: boolean;
  unassigned: boolean;
  queryCourse: string | null;
  pinned: boolean;
  unread: number;
  lastAt: Date;
  hasNotes: boolean;
  asOf: Date;
  last: Pick<
    WhatsAppMessage,
    "direction" | "metaId" | "id" | "chatKey" | "payload" | "kind"
  > | null;
};

export async function listChats(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
  limit: number,
  selected: string | null = null,
) {
  await authorizeWhatsApp(db, actor, "chat");
  const rows = await db.$queryRaw<Summary[]>`
    SELECT c.*, statement_timestamp() AS "asOf", coalesce(v.pinned,false) AS pinned,
      coalesce(q."ownerId"=${actor.id},false) AS mine,
      (q."chatKey" IS NOT NULL AND q."ownerId" IS NULL AND NOT q.lost) AS unassigned,
      q.course AS "queryCourse",
      greatest(coalesce(v."markedUnread",false)::int, (
        SELECT count(*)::int FROM "WhatsAppMessage" i
        WHERE i."phoneId"=c."phoneId" AND i."chatKey"=c."chatKey" AND i.direction='IN'
          AND (v."readAt" IS NULL OR date_trunc('milliseconds',i."createdAt")>v."readAt")
      )) AS unread,
      EXISTS(SELECT 1 FROM "WhatsAppNote" n WHERE n."chatKey"=c."chatKey") AS "hasNotes",
      coalesce(m."occurredAt",c."createdAt") AS "lastAt", row_to_json(m) AS last
    FROM "WhatsAppChat" c
    LEFT JOIN "WhatsAppQuery" q ON q."chatKey"=c."chatKey" AND q."phoneId"=c."phoneId"
    LEFT JOIN "WhatsAppView" v ON v."chatKey"=c."chatKey" AND v."staffId"=${actor.id}
    LEFT JOIN LATERAL (
      SELECT id,"chatKey",direction,"metaId",payload,kind,"occurredAt" FROM "WhatsAppMessage"
      WHERE "phoneId"=c."phoneId" AND "chatKey"=c."chatKey"
      ORDER BY "occurredAt" DESC, "createdAt" DESC LIMIT 1
    ) m ON true
    WHERE c."phoneId"=${c.WHATSAPP_PHONE_NUMBER_ID}
    ORDER BY (c."chatKey" = ${selected}::text) DESC, pinned DESC,"lastAt" DESC,c."chatKey" LIMIT ${limit + 1}`;
  const more = rows.length > limit;
  // Keep an open conversation available even when newer chats fill the page.
  rows.splice(limit);
  rows.sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.lastAt.getTime() - a.lastAt.getTime(),
  );
  const people = rows.slice(0, limit).map((r) => decode(c, r));
  const phones = people.flatMap((p) => getPhoneLookupVariations("+" + p.from));
  const users = phones.length
    ? await db.user.findMany({
        where: {
          isActive: true,
          role: { in: ["STUDENT", "TEACHER"] },
          OR: [{ phone: { in: phones } }, { guardianPhone: { in: phones } }],
        },
        select: {
          id: true,
          name: true,
          phone: true,
          guardianPhone: true,
          role: true,
          country: true,
          customId: true,
          enrollments: {
            where: { status: "ACTIVE" },
            orderBy: { startedAt: "desc" },
            select: { course: { select: { title: true } } },
          },
        },
      })
    : [];
  const chats = people.map(({ from, name }, i) => {
    const r = rows[i];
    const matches = users.filter((u) =>
      [u.phone, u.guardianPhone].some(
        (p) => p && normalizePhoneNumber(p) === "+" + from,
      ),
    );
    const user = matches.length === 1 ? matches[0] : null;
    const type =
      user?.role === "TEACHER" ? "Teacher" : user ? "Student" : "Query";
    const masked = "•••••• " + from.slice(-4);
    return {
      key: r.chatKey,
      name: safe(user?.name || name || "Contact " + masked),
      masked,
      record: user?.customId,
      type,
      label: r.label || type,
      country: r.country || user?.country || "",
      courses: [
        ...new Set([
          ...(user?.enrollments.map((e) => e.course.title) ?? []),
          ...(r.queryCourse ? [safe(r.queryCourse)] : []),
        ]),
      ],
      mine: r.mine,
      unassigned: r.unassigned,
      pinned: r.pinned,
      unread: r.unread,
      at: r.lastAt.getTime(),
      asOf: r.asOf.getTime(),
      preview: r.last
        ? safe(content(c, r.last)).slice(0, 120)
        : "No messages yet",
      hasNotes: r.hasNotes,
      blocked: r.blocked,
      linkedId: user?.id ?? null,
    };
  });
  return { chats, more };
}

async function schoolDetails(db: PrismaClient, id: string, teacher: boolean) {
  const where = teacher ? { teacherId: id } : { studentId: id };
  const select = {
    id: true,
    lessonSource: true,
    startsAt: true,
    durationMinutes: true,
    status: true,
    instrument: true,
    teacher: { select: { name: true } },
  };
  const [courses, next, recent] = await Promise.all([
    teacher
      ? []
      : db.enrollment.findMany({
          where: { studentId: id, status: "ACTIVE" },
          orderBy: { startedAt: "desc" },
          select: {
            startedAt: true,
            sessionsRemaining: true,
            emiStatus: true,
            course: { select: { title: true, sessionCount: true } },
            payment: { select: { status: true } },
            payments: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { status: true },
            },
          },
        }),
    db.lesson.findFirst({
      where: {
        ...where,
        startsAt: { gte: new Date() },
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
      },
      orderBy: { startsAt: "asc" },
      select,
    }),
    db.lesson.findMany({
      where: { ...where, startsAt: { lt: new Date() } },
      orderBy: { startsAt: "desc" },
      take: 3,
      select,
    }),
  ]);
  return {
    courses: courses.map((e) => ({
      title: e.course.title,
      total: e.course.sessionCount,
      remaining: e.sessionsRemaining,
      start: e.startedAt.getTime(),
      payment:
        e.emiStatus !== "NOT_APPLICABLE"
          ? e.emiStatus
          : (e.payments[0]?.status ?? e.payment?.status ?? "No record"),
    })),
    next,
    recent,
  };
}

export async function inbox(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
  selected: string | null,
  limit: number,
  depth: number,
) {
  const list = await listChats(db, actor, c, limit, selected);
  const chat = list.chats.find((r) => r.key === selected);
  if (!chat) return { ...list, thread: null };
  const where = { phoneId: c.WHATSAPP_PHONE_NUMBER_ID, chatKey: chat.key };
  const inbound = { ...where, direction: "IN" };
  const [messages, notes, last, choice, details] = await Promise.all([
    db.whatsAppMessage.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: depth + 1,
    }),
    db.whatsAppNote.findMany({
      where: { chatKey: chat.key },
      orderBy: { createdAt: "desc" },
      take: depth + 1,
    }),
    db.whatsAppMessage.findFirst({
      where: {
        ...inbound,
        occurredAt: { lte: new Date() },
        kind: { notIn: ["system", "reaction", "unsupported"] },
      },
      orderBy: { occurredAt: "desc" },
      select: { occurredAt: true },
    }),
    db.whatsAppMessage.findFirst({
      where: { ...inbound, consent: { not: null } },
      orderBy: [{ occurredAt: "desc" }, { consent: "asc" }],
      select: { consent: true },
    }),
    chat.linkedId
      ? schoolDetails(db, chat.linkedId, chat.type === "Teacher")
      : null,
  ]);
  const staffIds = [
    ...new Set(
      [...messages, ...notes].flatMap((m) => (m.staffId ? [m.staffId] : [])),
    ),
  ];
  const [staff, receipts] = await Promise.all([
    db.user.findMany({
      where: { id: { in: staffIds } },
      select: { id: true, name: true },
    }),
    db.whatsAppReceipt.findMany({
      where: {
        phoneId: where.phoneId,
        metaId: {
          in: messages.flatMap((m) =>
            m.direction === "OUT" && m.metaId ? [m.metaId] : [],
          ),
        },
      },
    }),
  ]);
  const author = (id: string | null) =>
    safe(staff.find((s) => s.id === id)?.name || "Staff");
  const items = [
    ...messages.map((m) => ({
      id: m.id,
      at: m.occurredAt.getTime(),
      kind: m.direction,
      text: safe(content(c, m)),
      author: m.staffId
        ? author(m.staffId)
        : m.kind.startsWith("auto:")
          ? "Automation · " + m.kind.slice(5).replaceAll("_", " ")
          : "",
      state: deliveryStatus(
        receipts.filter((r) => r.metaId === m.metaId),
        m.state,
      ),
    })),
    ...notes.map((n) => ({
      id: n.id,
      at: n.createdAt.getTime(),
      kind: "NOTE",
      text: safe(
        z.string().parse(unseal(c, chat.key + ":note:" + n.id, n.payload)),
      ),
      author: author(n.staffId),
      state: "",
    })),
  ].sort((a, b) => a.at - b.at);
  return {
    ...list,
    thread: {
      key: chat.key,
      items: items.slice(-depth),
      older: items.length > depth,
      details,
      expires: last ? last.occurredAt.getTime() + 86400000 : 0,
      optedOut: choice?.consent === false,
      optedIn: choice?.consent === true,
      enabled: process.env.WHATSAPP_SEND_ENABLED === "true",
    },
  };
}

export type InboxData = Awaited<ReturnType<typeof inbox>>;

const command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("new"), phone: number }),
  z.object({
    op: z.literal("note"),
    key,
    id: z.string().uuid(),
    text: z.string().trim().min(1).max(4096),
  }),
  z.object({
    op: z.literal("label"),
    key,
    value: z
      .string()
      .trim()
      .max(24)
      .regex(/^[\p{L} -]*$/u),
  }),
  z.object({
    op: z.literal("country"),
    key,
    value: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^([A-Z]{2})?$/),
  }),
  z.object({
    op: z.literal("read"),
    key,
    through: z.number().int().positive(),
  }),
  z.object({
    op: z.enum(["unread", "pin", "unpin", "block", "unblock", "reveal"]),
    key,
  }),
]);
export type InboxCommand = z.input<typeof command>;
export async function editChat(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
  input: InboxCommand,
) {
  const cmd = command.parse(input);
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  return db.$transaction(async (tx) => {
    const op = cmd.op;
    await authorizeWhatsApp(
      tx,
      actor,
      op === "reveal"
        ? "reveal"
        : op === "block" || op === "unblock"
          ? "moderate"
          : op === "new"
            ? "chat"
            : "organize",
    );
    if (cmd.op === "new") {
      const k = chatKey(c, cmd.phone);
      await tx.whatsAppChat.createMany({
        data: [
          {
            chatKey: k,
            phoneId,
            contact: seal(c, "contact:" + k, { from: cmd.phone }),
          },
        ],
        skipDuplicates: true,
      });
      return { key: k };
    }
    const k = cmd.key;
    const row = await tx.whatsAppChat.findUnique({ where: { chatKey: k } });
    if (!row || row.phoneId !== phoneId) throw new ForbiddenError();
    const staffId = actor.id;
    if (cmd.op === "note") {
      const saved = await tx.whatsAppNote.createMany({
        data: [
          {
            id: cmd.id,
            chatKey: k,
            staffId,
            payload: seal(c, k + ":note:" + cmd.id, cmd.text),
          },
        ],
        skipDuplicates: true,
      });
      if (!saved.count) return { key: k };
    } else if (cmd.op === "label" || cmd.op === "country") {
      await tx.whatsAppChat.update({
        where: { chatKey: k },
        data: { [cmd.op]: cmd.value || null },
      });
    } else if (op === "block" || op === "unblock") {
      await tx.whatsAppChat.update({
        where: { chatKey: k },
        data: { blocked: op === "block" },
      });
    } else if (op !== "reveal") {
      const fields =
        cmd.op === "read"
          ? {
              readAt: new Date(Math.min(cmd.through, Date.now())),
              markedUnread: false,
            }
          : op === "unread"
            ? { markedUnread: true }
            : { pinned: op === "pin" };
      const ids = { staffId, chatKey: k };
      await tx.whatsAppView.upsert({
        where: { staffId_chatKey: ids },
        create: { ...ids, ...fields },
        update: fields,
      });
    }
    if (op !== "read")
      await tx.whatsAppAccessEvent.create({
        data: {
          actorId: staffId,
          subjectId: k,
          action: "CHAT_" + op.toUpperCase(),
        },
      });
    return {
      key: k,
      number: op === "reveal" ? "+" + decode(c, row).from : undefined,
    };
  });
}
