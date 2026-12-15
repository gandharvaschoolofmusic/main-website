import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { PrismaClient, WhatsAppJob } from "@prisma/client";
import { normalizePhoneNumber } from "../phone-utils";
import { chatKey, type CloudConfig } from "./cloud";
import { authorizeWhatsApp, type Identity } from "./access";
import { sendTemplate } from "./templates";

const minute = 60000,
  day = 86400000;
const date = (d: Date) =>
  d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const time = (d: Date) =>
  d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }) + " IST";
const origin = "https://www.gandharvaschoolofmusic.com";
const person = { name: true, phone: true, isActive: true };
const studentFields = { ...person, guardianPhone: true };
type JobInput = Pick<
  WhatsAppJob,
  | "recordId"
  | "trigger"
  | "phoneId"
  | "templateId"
  | "audience"
  | "eventAt"
  | "runAt"
  | "expiresAt"
>;
function job(input: JobInput) {
  const { phoneId, trigger, recordId, eventAt, audience } = input;
  const id = createHash("sha256")
    .update(JSON.stringify([phoneId, trigger, recordId, eventAt, audience]))
    .digest("hex");
  return { ...input, id };
}

export async function scheduleNotice(
  db: PrismaClient,
  c: CloudConfig,
  actor: Identity,
  input: unknown,
) {
  const { trigger, reference, date } = z
    .object({
      trigger: z.enum(["payment", "expiry"]),
      reference: z.string().trim().min(1).max(100),
      date: z.iso.date(),
    })
    .parse(input);
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID;
  const eventAt = new Date(date + "T09:00:00+05:30");
  const runAt = new Date(
    eventAt.getTime() - (trigger === "expiry" ? 7 * day : 0),
  );
  if (runAt.getTime() + 15 * 60 * minute <= Date.now())
    throw Error("Notice date passed");
  return db.$transaction(
    async (tx) => {
      await authorizeWhatsApp(tx, actor, "automation");
      const rule = await tx.whatsAppRule.findFirstOrThrow({
        where: { phoneId, trigger, enabled: true },
      });
      const record =
        trigger === "payment"
          ? await tx.payment.findFirstOrThrow({
              where: {
                OR: [{ customId: reference }, { id: reference }],
                status: "CREATED",
              },
              select: { id: true },
            })
          : await tx.enrollment.findFirstOrThrow({
              where: { id: reference, status: "ACTIVE" },
              select: { id: true },
            });
      const pending = job({
        phoneId,
        trigger,
        templateId: rule.templateId,
        recordId: record.id,
        audience: "student",
        eventAt,
        runAt,
        expiresAt: new Date(runAt.getTime() + 15 * 60 * minute),
      });
      await tx.whatsAppJob.updateMany({
        where: { phoneId, trigger, recordId: record.id, state: "READY" },
        data: { state: "CANCELLED" },
      });
      const restored = await tx.whatsAppJob.updateMany({
        where: { id: pending.id, state: "CANCELLED", attempts: 0 },
        data: { state: "READY", templateId: rule.templateId },
      });
      if (!restored.count) await tx.whatsAppJob.create({ data: pending });
      await tx.whatsAppAccessEvent.create({
        data: {
          actorId: actor.id,
          subjectId: pending.id,
          action: "NOTICE_SCHEDULED",
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
}

async function discover(db: PrismaClient, phoneId: string, now: Date) {
  const active = await db.whatsAppRule.findMany({
    where: { phoneId, enabled: true },
  });
  const jobs: ReturnType<typeof job>[] = [];
  const until = new Date(now.getTime() + 30 * minute);
  const confirmation = active.find((r) => r.trigger === "confirmation");
  if (active.some((r) => r.trigger === "class" || r.trigger === "trial")) {
    const lessons = await db.lesson.findMany({
      where: {
        status: { in: ["SCHEDULED", "RESCHEDULED"] },
        startsAt: { gt: now, lte: until },
      },
      select: {
        id: true,
        startsAt: true,
        lessonSource: true,
        trialRequest: { select: { status: true } },
      },
    });
    for (const l of lessons) {
      const trigger =
        l.lessonSource === "TRIAL" || l.trialRequest ? "trial" : "class";
      const rule = active.find((r) => r.trigger === trigger);
      if (!rule || (l.trialRequest && l.trialRequest.status !== "ALLOTTED"))
        continue;
      for (const audience of ["student", "teacher"])
        jobs.push(
          job({
            phoneId,
            trigger,
            audience,
            templateId: rule.templateId,
            recordId: l.id,
            eventAt: l.startsAt,
            runAt: new Date(l.startsAt.getTime() - 30 * minute),
            expiresAt: l.startsAt,
          }),
        );
    }
  }
  if (confirmation) {
    const trials = await db.trialRequest.findMany({
      where: {
        status: "ALLOTTED",
        allottedAt: {
          gte: new Date(
            Math.max(confirmation.changedAt.getTime(), now.getTime() - day),
          ),
        },
        allottedLesson: {
          startsAt: { gt: now },
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
        },
      },
      select: {
        allottedLesson: { select: { id: true, startsAt: true } },
        allottedAt: true,
      },
    });
    for (const t of trials) {
      if (!t.allottedLesson || !t.allottedAt) continue;
      jobs.push(
        job({
          phoneId,
          trigger: "confirmation",
          audience: "student",
          templateId: confirmation.templateId,
          recordId: t.allottedLesson.id,
          eventAt: t.allottedLesson.startsAt,
          runAt: t.allottedAt,
          expiresAt: new Date(
            Math.min(
              t.allottedLesson.startsAt.getTime(),
              t.allottedAt.getTime() + day,
            ),
          ),
        }),
      );
    }
  }
  if (jobs.length)
    await db.whatsAppJob.createMany({ data: jobs, skipDuplicates: true });
}

async function prepare(db: PrismaClient, j: WhatsAppJob) {
  const fields = { select: studentFields };
  if (j.trigger === "payment") {
    const p = await db.payment.findUnique({
      where: { id: j.recordId },
      select: {
        status: true,
        student: fields,
        customId: true,
        amountMinorUnits: true,
        currency: true,
        enrollment: { select: { course: { select: { title: true } } } },
      },
    });
    if (!p || p.status !== "CREATED" || p.amountMinorUnits <= 0) return;
    const amount = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: p.currency,
    }).format(p.amountMinorUnits / 100);
    return {
      recipient: p.student,
      values: [
        p.student.name || "Student",
        amount,
        p.enrollment?.course.title || p.customId || "your course",
        date(j.eventAt),
        origin + "/student/dashboard/payments",
      ],
    };
  }
  if (j.trigger === "expiry") {
    const e = await db.enrollment.findUnique({
      where: { id: j.recordId },
      select: {
        status: true,
        student: fields,
        course: { select: { title: true } },
        sessionsRemaining: true,
      },
    });
    if (!e || e.status !== "ACTIVE") return;
    return {
      recipient: e.student,
      values: [
        e.student.name || "Student",
        e.course.title,
        date(j.eventAt),
        String(e.sessionsRemaining),
      ],
    };
  }
  const l = await db.lesson.findUnique({
    where: { id: j.recordId },
    select: {
      id: true,
      status: true,
      lessonSource: true,
      startsAt: true,
      instrument: true,
      student: fields,
      teacher: { select: person },
      trialRequest: { select: { status: true, studentPhone: true } },
    },
  });
  if (
    !l ||
    !["SCHEDULED", "RESCHEDULED"].includes(l.status) ||
    l.startsAt.getTime() !== j.eventAt.getTime() ||
    l.startsAt <= new Date() ||
    !l.teacher.isActive ||
    !l.student.isActive
  )
    return;
  const trial = !!l.trialRequest || l.lessonSource === "TRIAL";
  if (
    (j.trigger === "class") === trial ||
    (l.trialRequest && l.trialRequest.status !== "ALLOTTED") ||
    (j.trigger === "confirmation" && !l.trialRequest)
  )
    return;
  const teacher = l.teacher.name || "Teacher",
    student = l.student.name || "Student";
  const recipient =
    j.audience === "teacher"
      ? l.teacher
      : {
          ...l.student,
          phone: l.trialRequest?.studentPhone || l.student.phone,
        };
  const values =
    j.trigger === "confirmation"
      ? [student, l.instrument, date(l.startsAt), time(l.startsAt), teacher]
      : [
          j.audience === "teacher" ? teacher : student,
          l.instrument,
          j.audience === "teacher" ? student : teacher,
          time(l.startsAt),
          origin + "/lesson/" + encodeURIComponent(l.id),
        ];
  return { recipient, values };
}

export async function runAutomations(db: PrismaClient, c: CloudConfig) {
  if (
    process.env.WHATSAPP_SEND_ENABLED !== "true" ||
    process.env.WHATSAPP_AUTOMATION_ENABLED !== "true"
  )
    return { disabled: true };
  const phoneId = c.WHATSAPP_PHONE_NUMBER_ID,
    now = new Date();
  await discover(db, phoneId, now);
  await db.whatsAppJob.updateMany({
    where: { phoneId, state: "READY", expiresAt: { lte: now } },
    data: { state: "EXPIRED" },
  });
  await db.whatsAppJob.updateMany({
    where: {
      phoneId,
      state: "RUNNING",
      updatedAt: { lt: new Date(now.getTime() - 5 * minute) },
    },
    data: { state: "UNKNOWN" },
  });
  const ready = await db.whatsAppJob.findMany({
    where: {
      phoneId,
      state: "READY",
      runAt: { lte: now },
      expiresAt: { gt: now },
    },
    orderBy: { runAt: "asc" },
    take: 24,
  });
  const counts: Record<string, number> = {};
  async function work(j: WhatsAppJob) {
    const claimed = await db.whatsAppJob.updateMany({
      where: {
        id: j.id,
        state: "READY",
        attempts: j.attempts,
        runAt: { lte: now },
      },
      data: { state: "RUNNING", attempts: { increment: 1 } },
    });
    if (!claimed.count) return;
    let state = "CANCELLED";
    try {
      const data = await prepare(db, j);
      const t = await db.whatsAppTemplate.findFirst({
        where: { id: j.templateId, account: c.WHATSAPP_BUSINESS_ACCOUNT_ID },
      });
      if (data && t && data.recipient.isActive) {
        const user = data.recipient;
        const phone =
          user.phone ||
          ("guardianPhone" in user && typeof user.guardianPhone === "string"
            ? user.guardianPhone
            : "");
        const digits = normalizePhoneNumber(phone).replace(/^\+/, "");
        state = /^[1-9]\d{6,14}$/.test(digits)
          ? await sendTemplate(
              db,
              c,
              { jobId: j.id },
              {
                id: randomUUID(),
                key: chatKey(c, digits),
                templateId: t.id,
                body: t.body,
                values: data.values,
              },
            )
          : "NO_PHONE";
      }
    } catch {
      state = "UNKNOWN";
    }
    const retry = new Date(Date.now() + minute * 2 ** j.attempts);
    const later =
      state === "THROTTLED" && j.attempts < 3 && retry < j.expiresAt;
    await db.whatsAppJob.updateMany({
      where: { id: j.id, state: "RUNNING" },
      data: later ? { state: "READY", runAt: retry } : { state },
    });
    counts[state] = (counts[state] || 0) + 1;
  }
  for (let i = 0; i < ready.length; i += 4)
    await Promise.all(ready.slice(i, i + 4).map(work));
  return counts;
}
