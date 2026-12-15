import { db } from "@/lib/db";
import { chatKey, type CloudConfig } from "@/lib/whatsapp/cloud";
import { safe } from "@/lib/whatsapp/inbox";
import { normalizePhoneNumber } from "@/lib/phone-utils";
import { MessageCircle } from "lucide-react";

export async function Classes({
  config,
  day,
}: {
  config: CloudConfig;
  day?: string;
}) {
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const date =
    typeof day === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day))
      ? day
      : today;
  const start = new Date(date + "T00:00:00+05:30");
  const lessons = await db.lesson.findMany({
    where: {
      status: { in: ["SCHEDULED", "RESCHEDULED", "COMPLETED"] },
      startsAt: { gte: start, lt: new Date(start.getTime() + 86400000) },
    },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      startsAt: true,
      instrument: true,
      durationMinutes: true,
      status: true,
      lessonSource: true,
      student: {
        select: {
          name: true,
          phone: true,
          guardianPhone: true,
          isActive: true,
        },
      },
      teacher: { select: { name: true } },
      trialRequest: { select: { studentPhone: true } },
    },
  });
  const keyed = lessons
    .filter((l) => l.student.isActive)
    .map((l) => ({
      l,
      keys: [
        l.trialRequest?.studentPhone,
        l.student.phone,
        l.student.guardianPhone,
      ].flatMap((n) =>
        n ? [chatKey(config, normalizePhoneNumber(n).replace(/^\+/, ""))] : [],
      ),
    }));
  const chats = new Set(
    (
      await db.whatsAppChat.findMany({
        where: {
          phoneId: config.WHATSAPP_PHONE_NUMBER_ID,
          chatKey: { in: keyed.flatMap((k) => k.keys) },
        },
        select: { chatKey: true },
      })
    ).map((c) => c.chatKey),
  );
  const rows = keyed.flatMap(({ l, keys }) => {
    const key = keys.find((k) => chats.has(k));
    return key ? [{ l, key }] : [];
  });
  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Classes</h1>
          <p className="text-sm text-slate-600">Linked student chats · IST</p>
        </div>
        <form className="flex flex-wrap gap-2" key={date}>
          <input type="hidden" name="view" value="classes" />
          <input
            type="date"
            className="rounded-xl bg-white px-3"
            name="from"
            aria-label="Class date"
            defaultValue={date}
          />
          <button className="min-h-11 rounded-xl bg-[#55208c] px-4 text-white">
            Show
          </button>
        </form>
      </header>
      {!rows.length && (
        <p className="rounded-xl bg-white p-5">
          No classes linked to WhatsApp on this date.
        </p>
      )}
      {rows.map(({ l, key }) => (
        <article
          key={l.id}
          className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-xs"
        >
          <time className="rounded-xl bg-violet-50 p-3 text-sm font-semibold text-purple-900">
            {l.startsAt.toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              hour: "numeric",
              minute: "2-digit",
            })}
          </time>
          <div className="mr-auto">
            <h2 className="font-bold">
              {safe(l.student.name || "Student")} · {safe(l.instrument)}
            </h2>
            <p className="text-sm text-slate-600">
              {safe(l.teacher.name || "Teacher")} · {l.durationMinutes} min ·{" "}
              {l.lessonSource === "TRIAL" ? "Trial · " : ""}
              {l.status.toLowerCase()}
            </p>
          </div>
          <a
            href={"?view=inbox&chat=" + key}
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-purple-900"
          >
            <MessageCircle size={17} />
            Open chat
          </a>
        </article>
      ))}
    </div>
  );
}
