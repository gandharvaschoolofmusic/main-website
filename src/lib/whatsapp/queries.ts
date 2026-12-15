import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { authorizeWhatsApp, type Identity } from "./access";
import { type CloudConfig, seal, unseal, chatKey } from "./cloud";
import { decode, safe } from "./inbox";
import { normalizePhoneNumber } from "../phone-utils";

const profile = z.object({ name: z.string(), reason: z.string() });
export function followDays() {
  const n = Number(process.env.WHATSAPP_FOLLOWUP_DAYS);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : 3;
}
export async function pipeline(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
) {
  const role = await authorizeWhatsApp(db, actor, "chat");
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const [queries, members, latest] = await Promise.all([
    db.whatsAppQuery.findMany({
      where: { phoneId },
      include: { chat: true },
      orderBy: { createdAt: "desc" },
    }),
    db.whatsAppMember.findMany({
      where: { user: { isActive: true } },
      select: { userId: true, user: { select: { name: true } }, role: true },
    }),
    db.whatsAppMessage.groupBy({
      by: ["chatKey", "direction"],
      where: {
        phoneId,
        OR: [
          { direction: "IN" },
          { direction: "OUT", state: "ACCEPTED", staffId: { not: null } },
        ],
      },
      _max: { occurredAt: true },
    }),
  ]);
  const trialIds = queries.flatMap((q) => (q.trialId ? [q.trialId] : []));
  const trials = await db.trialRequest.findMany({
    where: { id: { in: trialIds } },
    select: {
      id: true,
      customId: true,
      status: true,
      isConverted: true,
      requestedStartsAt: true,
      allottedLesson: { select: { startsAt: true, status: true } },
    },
  });
  const packages = await db.whatsAppPackage.findMany({
    where: { trialId: { in: trialIds } },
  });
  const people = members.map((m) => ({
    id: m.userId,
    name: safe(m.user.name || m.role),
  }));
  const times = new Map(
    latest.map((m) => [
      m.chatKey + m.direction,
      m._max.occurredAt?.getTime() || 0,
    ]),
  );
  const days = followDays();
  const rows = queries.map((q) => {
    const { from, name } = decode(c, q.chat);
    const details = q.profile
      ? profile.parse(unseal(c, "query:" + q.chatKey, q.profile))
      : null;
    const trial = trials.find((t) => t.id === q.trialId);
    const pkg = packages.find((p) => p.trialId === q.trialId);
    const incoming = times.get(q.chatKey + "IN") || 0,
      outgoing = times.get(q.chatKey + "OUT") || 0;
    const waiting = outgoing > incoming || !outgoing;
    const deadline =
      q.followAt?.getTime() ??
      (waiting && !trial
        ? Math.max(q.createdAt.getTime(), outgoing) + days * 86400000
        : null);
    const due = !!deadline && deadline <= Date.now();
    const stage = pkg
      ? 4
      : q.lost ||
          trial?.status === "NOT_CONVERTED" ||
          trial?.status === "CANCELLED"
        ? 5
        : trial?.status === "COMPLETED" ||
            trial?.allottedLesson?.status === "COMPLETED"
          ? 3
          : trial
            ? 2
            : due
              ? 1
              : 0;
    const ownerId = pkg?.ownerId || q.ownerId || "";
    return {
      key: q.chatKey,
      version: q.version,
      name: safe(details?.name || name || "Contact •••• " + from.slice(-4)),
      course: safe(q.course || ""),
      country: q.chat.country || "",
      ownerId,
      owner:
        people.find((p) => p.id === ownerId)?.name ||
        (ownerId ? "Former staff" : "Unassigned"),
      stage,
      follow: q.followAt?.getTime(),
      due: due && stage < 4,
      deadline,
      reason: safe(details?.reason || ""),
      created: q.createdAt.getTime(),
      trialId: q.trialId,
      trialCode: trial?.customId,
      trialStatus: trial?.status,
      trialDate: (
        trial?.allottedLesson?.startsAt || trial?.requestedStartsAt
      )?.getTime(),
      packageId: pkg?.enrollmentId,
      start: pkg?.startsAt.getTime(),
      expiry: pkg?.expiresAt?.getTime(),
      sessions: pkg?.sessions.length,
      blocked: q.chat.blocked,
      editable: role !== "EXECUTIVE" || !ownerId || ownerId === actor.id,
    };
  });
  return { rows, people, days, manager: role !== "EXECUTIVE", me: actor.id };
}
export type Board = Awaited<ReturnType<typeof pipeline>>;
const input = z.object({
  key: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  phone: z
    .string()
    .regex(/^[1-9]\d{6,14}$/)
    .optional(),
  version: z.number().int().nonnegative(),
  name: z.string().trim().min(1).max(100),
  course: z.string().trim().max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{2})?$/),
  ownerId: z.string().max(100),
  reason: z.string().trim().max(300),
  action: z.enum(["save", "lost", "reopen", "trial", "dates"]),
  follow: z.string(),
  email: z.string().optional(),
  when: z.string().optional(),
  age: z.string().max(40).optional(),
  start: z.string().optional(),
  expiry: z.string().optional(),
});
function instant(v: string) {
  return new Date(
    z
      .string()
      .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
      .pipe(z.iso.datetime({ local: true }))
      .parse(v) + "+05:30",
  );
}
export async function saveQuery(
  db: PrismaClient,
  actor: Identity,
  c: CloudConfig,
  raw: unknown,
) {
  const v = input.parse(raw);
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const key = v.key || chatKey(c, z.string().parse(v.phone));
  return db.$transaction(
    async (tx) => {
      const role = await authorizeWhatsApp(tx, actor, "chat");
      const q = await tx.whatsAppQuery.findUnique({ where: { chatKey: key } });
      if (
        !!v.key !== !!q ||
        (q && (q.version !== v.version || q.phoneId !== phoneId))
      )
        throw Error("Stale query");
      if (
        role === "EXECUTIVE" &&
        ((q?.ownerId && q.ownerId !== actor.id) ||
          (!q?.ownerId && v.ownerId !== actor.id) ||
          !v.ownerId)
      )
        throw Error("Access denied");
      const owner = v.ownerId
        ? await tx.whatsAppMember.findFirstOrThrow({
            where: { userId: v.ownerId, user: { isActive: true } },
            select: { user: { select: { name: true } } },
          })
        : null;
      if (!q)
        await tx.whatsAppChat.createMany({
          data: [
            {
              phoneId,
              chatKey: key,
              contact: seal(c, "contact:" + key, { from: v.phone }),
            },
          ],
          skipDuplicates: true,
        });
      const chat = await tx.whatsAppChat.findFirstOrThrow({
        where: { chatKey: key, phoneId },
      });
      const pkg = q?.trialId
        ? await tx.whatsAppPackage.findUnique({ where: { trialId: q.trialId } })
        : null;
      const trial = q?.trialId
        ? await tx.trialRequest.findUniqueOrThrow({
            where: { id: q.trialId },
            select: { isConverted: true },
          })
        : null;
      if (pkg) {
        if (role === "EXECUTIVE" || v.action !== "dates")
          throw Error("Purchase locked");
        const startsAt = instant(z.iso.date().parse(v.start) + "T00:00"),
          expiresAt = instant(z.iso.date().parse(v.expiry) + "T00:00");
        if (expiresAt <= startsAt) throw Error("Invalid dates");
        await tx.whatsAppPackage.update({
          where: { trialId: pkg.trialId },
          data: { startsAt, expiresAt },
        });
        await tx.whatsAppQuery.update({
          where: { chatKey: key, version: v.version },
          data: { version: { increment: 1 } },
        });
      } else {
        if (
          v.action === "dates" ||
          (v.action === "lost" && !v.reason) ||
          (trial && !owner)
        )
          throw Error("Incomplete");
        let trialId = q?.trialId;
        if (v.action === "trial") {
          if (trialId || !owner || !v.course || !v.country || chat.blocked)
            throw Error("Trial unavailable");
          const requestedStartsAt = instant(z.string().parse(v.when));
          if (!(requestedStartsAt > new Date()))
            throw Error("Future date required");
          const phone = "+" + decode(c, chat).from;
          const email = z.email().parse(v.email).toLowerCase();
          const { generateNextStudentId, generateNextTrialId } = await import(
            "../id-generator"
          );
          let student = await tx.user.findUnique({
            where: { email },
            select: {
              id: true,
              phone: true,
              guardianPhone: true,
              isActive: true,
              role: true,
            },
          });
          if (
            student &&
            (!student.isActive ||
              student.role !== "STUDENT" ||
              ![student.phone, student.guardianPhone].some(
                (n) => n && normalizePhoneNumber(n) === phone,
              ))
          )
            throw Error("Student mismatch");
          if (!student) {
            if (
              !(await tx.user.findFirst({
                where: { id: actor.id, role: "ADMIN" },
              }))
            )
              throw Error("Platform admin required");
            const settings = await tx.platformSettings.findFirst({
              select: { freeTrialLessonCount: true },
            });
            student = await tx.user.create({
              data: {
                email,
                name: v.name,
                phone,
                country: v.country,
                role: "STUDENT",
                timezone: "Asia/Kolkata",
                customId: await generateNextStudentId(tx),
                trialStatus: {
                  create: {
                    lessonsGranted: settings?.freeTrialLessonCount ?? 2,
                    lessonsUsed: 0,
                  },
                },
              },
            });
          }
          const created = await tx.trialRequest.create({
            select: { id: true },
            data: {
              customId: await generateNextTrialId(tx),
              studentId: student.id,
              studentName: v.name,
              studentPhone: phone,
              studentEmail: email,
              category: "General",
              instrument: v.course,
              ageGroup: v.age || "Unspecified",
              requestedStartsAt,
              preferredTimeSlot: v.when!.slice(11),
              timezone: "Asia/Kolkata",
              leadSource: "WhatsApp",
              leadOwner: owner.user.name || v.ownerId,
            },
          });
          trialId = created.id;
        }
        const lost = v.action === "lost" || (!!q?.lost && v.action === "save");
        const data = {
          course: v.course,
          profile: seal(c, "query:" + key, {
            name: v.name,
            reason: lost ? v.reason : "",
          }),
          ownerId: v.ownerId || null,
          trialId,
          lost,
          followAt: !lost && v.follow ? instant(v.follow) : null,
        };
        if (q)
          await tx.whatsAppQuery.update({
            where: { chatKey: key, version: v.version },
            data: { ...data, version: { increment: 1 } },
          });
        else
          await tx.whatsAppQuery.create({
            data: { ...data, phoneId, chatKey: key },
          });
        await tx.whatsAppChat.update({
          where: { chatKey: key },
          data: { country: v.country || null },
        });
      }
      await tx.whatsAppAccessEvent.create({
        data: {
          actorId: actor.id,
          subjectId: key,
          action:
            "QUERY_" +
            v.action.toUpperCase() +
            (q?.ownerId !== v.ownerId ? "_" + (v.ownerId || "UNASSIGNED") : ""),
        },
      });
      return key;
    },
    { isolationLevel: "Serializable", timeout: 15000 },
  );
}
