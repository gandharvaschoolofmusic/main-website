import type { PrismaClient } from "@prisma/client";
import { authorizeWhatsApp, type Identity } from "./access";
import { safe } from "./inbox";
import { z } from "zod";

const hour = 3600000,
  day = hour * 24,
  offset = 5.5 * hour;
const iso = (ms: number) => new Date(ms + offset).toISOString().slice(0, 10);
export function workingTime(a: number, b: number, open: number, close: number) {
  const elapsed = (n: number) =>
    Math.floor(n / day) * (close - open) * hour +
    Math.max(0, Math.min((close - open) * hour, (n % day) - open * hour));
  return Math.max(0, elapsed(b + offset) - elapsed(a + offset));
}
function median(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return !sorted.length
    ? null
    : (sorted[half] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}
function bucket() {
  return { sent: 0, waits: [] as number[], queries: 0, trials: 0, enrolled: 0 };
}
type Bucket = ReturnType<typeof bucket>;
function summarize(b: Bucket) {
  return {
    sent: b.sent,
    median: median(b.waits),
    queries: b.queries,
    trials: b.trials,
    enrolled: b.enrolled,
  };
}
export async function report(
  db: PrismaClient,
  actor: Identity,
  phoneId: string,
  range: { from?: string; to?: string; days?: string },
) {
  const role = await authorizeWhatsApp(db, actor, "ownReports");
  const team = role !== "EXECUTIVE";
  let open = Number(process.env.WHATSAPP_OPEN_HOUR_IST ?? 9),
    close = Number(process.env.WHATSAPP_CLOSE_HOUR_IST ?? 18);
  if (
    !Number.isInteger(open) ||
    !Number.isInteger(close) ||
    open < 0 ||
    close > 24 ||
    open >= close
  ) {
    open = 9;
    close = 18;
  }
  const now = Date.now();
  const from = z.iso
    .date()
    .parse(range.from || iso(now - (range.days === "30" ? 29 : 6) * day));
  const to = z.iso.date().parse(range.to || iso(now));
  const start = Date.parse(from) - offset,
    end = Date.parse(to) - offset + day;
  if (start >= end || end - start > 366 * day) throw Error("Invalid period");
  const window = { gte: new Date(start), lt: new Date(end) };
  const [messages, leads, people] = await Promise.all([
    db.whatsAppMessage.findMany({
      where: {
        phoneId,
        occurredAt: window,
        OR: [{ direction: "IN" }, { direction: "OUT", state: "ACCEPTED" }],
      },
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
      select: {
        chatKey: true,
        direction: true,
        kind: true,
        staffId: true,
        metaId: true,
        occurredAt: true,
      },
    }),
    db.whatsAppQuery.findMany({
      where: { phoneId, createdAt: window },
      select: {
        ownerId: true,
        trialId: true,
        chat: { select: { country: true } },
      },
    }),
    db.whatsAppMember.findMany({
      select: { userId: true, user: { select: { name: true } } },
    }),
  ]);
  const ids = leads.flatMap((q) => (q.trialId ? [q.trialId] : []));
  const [packages, receipts] = await Promise.all([
    db.whatsAppPackage.findMany({
      where: { trialId: { in: ids } },
      select: { ownerId: true, trialId: true },
    }),
    team
      ? db.whatsAppReceipt.findMany({
          where: {
            phoneId,
            metaId: {
              in: messages.flatMap((m) =>
                m.kind.startsWith("auto:") && m.metaId ? [m.metaId] : [],
              ),
            },
          },
          select: { metaId: true, status: true },
        })
      : [],
  ]);
  const total = bucket(),
    staff = new Map<string, Bucket>(),
    countries = new Map<string, Bucket>();
  function get(map: Map<string, Bucket>, id: string) {
    if (!map.has(id)) map.set(id, bucket());
    return map.get(id)!;
  }
  const days = Array.from(
    { length: Math.round((end - start) / day) },
    (_, i) => ({ date: iso(start + i * day), sent: 0, incoming: 0 }),
  );
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const pending = new Map<string, number>();
  const answered = new Set<string>();
  let automated = 0;
  const delivered = new Set(
    receipts
      .filter((r) => ["delivered", "read"].includes(r.status))
      .map((r) => r.metaId),
  );
  const read = new Set(
    receipts.filter((r) => r.status === "read").map((r) => r.metaId),
  );
  for (const m of messages) {
    const at = m.occurredAt.getTime(),
      local = new Date(at + offset);
    const daily = days[Math.floor((at - start) / day)];
    if (m.direction === "IN") {
      if (team) daily.incoming++;
      if (
        !pending.has(m.chatKey) &&
        !["system", "reaction", "unsupported"].includes(m.kind)
      )
        pending.set(m.chatKey, at);
      continue;
    }
    if (!m.staffId) {
      if (team && m.kind.startsWith("auto:")) automated++;
      continue;
    }
    const first = pending.get(m.chatKey);
    const measure = first !== undefined && !answered.has(m.chatKey);
    if (measure) answered.add(m.chatKey);
    if (!team && m.staffId !== actor.id) continue;
    daily.sent++;
    heat[(local.getUTCDay() + 6) % 7][local.getUTCHours()]++;
    for (const b of [total, get(staff, m.staffId)]) {
      b.sent++;
      if (measure) b.waits.push(workingTime(first, at, open, close));
    }
  }

  const credit = new Map(packages.map((p) => [p.trialId, p.ownerId]));
  for (const q of leads) {
    const id = credit.get(q.trialId || "") || q.ownerId || "";
    if (!team && id !== actor.id) continue;
    for (const b of [
      total,
      get(staff, id),
      get(countries, q.chat.country || "Unknown"),
    ]) {
      b.queries++;
      if (q.trialId) {
        b.trials++;
        if (credit.has(q.trialId)) b.enrolled++;
      }
    }
  }
  return {
    team,
    from,
    to,
    open,
    close,
    total: summarize(total),
    days,
    heat,
    automated,
    delivered: delivered.size,
    read: read.size,
    staff: [...staff].map(([id, b]) => ({
      name: id
        ? safe(people.find((p) => p.userId === id)?.user.name || "Staff")
        : "Unassigned",
      ...summarize(b),
    })),
    countries: [...countries].map(([name, b]) => ({ name, ...summarize(b) })),
  };
}
export type Report = Awaited<ReturnType<typeof report>>;
