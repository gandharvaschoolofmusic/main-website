import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { chatKey, cloudConfig, unseal } from "../src/lib/whatsapp/cloud";
import {
  receive,
  verifySubscription,
  deliveryStatus,
} from "../src/lib/whatsapp/webhook";
import { sendReply } from "../src/lib/whatsapp/reply";
import { inbox, editChat } from "../src/lib/whatsapp/inbox";
import { pipeline, saveQuery } from "../src/lib/whatsapp/queries";
import { report, workingTime } from "../src/lib/whatsapp/reports";
import { recordPackage, recordTeacher } from "../src/lib/whatsapp/packages";
import { device, notifyStaff } from "../src/lib/whatsapp/push";
import { generateVAPIDKeys } from "web-push";
import { rules, slots } from "../src/lib/whatsapp/catalog";
import { runAutomations, scheduleNotice } from "../src/lib/whatsapp/scheduler";
import {
  syncTemplates,
  submitTemplate,
  setRule,
  sendTemplate,
} from "../src/lib/whatsapp/templates";

async function run() {
  const pg = await PGlite.create();
  // PrismaPg binds UTC timestamps without an offset. Match the hosted database.
  await pg.exec("SET TIME ZONE 'UTC'");
  await pg.exec(`CREATE TYPE "Role" AS ENUM ('ADMIN','TEACHER','STUDENT');
    CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE');
    CREATE TYPE "LessonStatus" AS ENUM ('SCHEDULED','RESCHEDULED','COMPLETED');
    CREATE TABLE "User" ("id" text primary key, "isActive" boolean default true,
    "role" "Role", "phone" text, "guardianPhone" text, "name" text, "customId" text, "country" text);
    INSERT INTO "User" ("id") VALUES ('staff'),('owner');
    CREATE TABLE "Enrollment" (id text,"studentId" text,"courseId" text,"startedAt" timestamptz,status "EnrollmentStatus",
      "sessionsRemaining" int,"emiStatus" text,"paymentId" text);
    CREATE TABLE "Course" (id text,title text,"sessionCount" int);
    CREATE TABLE "Payment" (id text,"enrollmentId" text,status text,"createdAt" timestamptz);
    CREATE TABLE "Lesson" (id text,"studentId" text,"teacherId" text,"durationMinutes" int, "startsAt" timestamptz, status "LessonStatus",instrument text);
    INSERT INTO "User" (id,role,phone,name) VALUES ('student','STUDENT','+15550102030','Student One');
    INSERT INTO "Course" VALUES ('c','Guitar',20);
    INSERT INTO "Enrollment" VALUES ('e','student','c',now(),'ACTIVE',8,'NOT_APPLICABLE','p');
    INSERT INTO "Payment" VALUES ('p','e','PAID',now());
    INSERT INTO "Lesson" VALUES ('l','student','staff',45,now()+interval '1 day','SCHEDULED','Guitar');
    ALTER TABLE "Lesson" ADD COLUMN "lessonSource" text DEFAULT 'ENROLLMENT';`);
  for (const migration of [
    "20261215090000_whatsapp_access",
    "20261215100000_whatsapp_messages",
    "20261215110000_whatsapp_inbox",
    "20261215120000_whatsapp_automation",
    "20261215130000_whatsapp_queries",
    "20261215140000_whatsapp_push",
  ]) {
    await pg.exec(
      readFileSync("prisma/migrations/" + migration + "/migration.sql", "utf8"),
    );
  }
  const server = new PGLiteSocketServer({
    db: pg,
    host: "127.0.0.1",
    port: 55440,
  });
  await server.start();
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: "postgresql://postgres@127.0.0.1:55440/postgres",
      max: 1,
    }),
  });
  const original = global.fetch;
  try {
    Object.assign(process.env, {
      WHATSAPP_DATA_KEY: "a1".repeat(32),
      WHATSAPP_APP_SECRET: "s".repeat(32),
      WHATSAPP_PHONE_NUMBER_ID: "123",
      WHATSAPP_BUSINESS_ACCOUNT_ID: "456",
      WHATSAPP_VERIFY_TOKEN: "v".repeat(32),
      WHATSAPP_ACCESS_TOKEN: "t".repeat(32),
      WHATSAPP_GRAPH_VERSION: "v25.0",
      WHATSAPP_SEND_ENABLED: "false",
    });
    const c = cloudConfig().config;
    assert.ok(c);
    const staff = { id: "staff", whatsAppVersion: "session" };
    await db.whatsAppMember.create({
      data: { userId: staff.id, role: "EXECUTIVE", sessionVersion: "session" },
    });
    const url =
      "https://test.invalid/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=1234&hub.verify_token=";
    assert.equal(verifySubscription(url + "wrong", c).status, 403);
    assert.equal(
      await verifySubscription(url + c.WHATSAPP_VERIFY_TOKEN, c).text(),
      "1234",
    );
    const from = "15550102030";
    const key = chatKey(c, from);
    const now = Math.floor(Date.now() / 1000);
    const inbound = (id: string, body: string, seconds: number) => ({
      id,
      from,
      type: "text",
      timestamp: String(now - seconds),
      text: { body },
    });
    const notified: string[][] = [];
    function post(
      value: object,
      tamper = false,
      phone = "123",
      account = "456",
    ) {
      const raw = JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            id: account,
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: { phone_number_id: phone },
                  ...value,
                },
              },
            ],
          },
        ],
      });
      const signature = createHmac("sha256", c!.WHATSAPP_APP_SECRET)
        .update(raw)
        .digest("hex");
      return receive(
        db,
        new Request(url, {
          method: "POST",
          body: tamper ? raw + " " : raw,
          headers: { "x-hub-signature-256": "sha256=" + signature },
        }),
        c!,
        (keys) => notified.push(keys),
      );
    }
    let count = 0;
    global.fetch = async (url, options) => {
      count++;
      assert.equal(
        String(url),
        "https://graph.facebook.com/v25.0/123/messages",
      );
      assert.equal(
        new Headers(options?.headers).get("authorization"),
        "Bearer " + c.WHATSAPP_ACCESS_TOKEN,
      );
      assert.equal(JSON.parse(String(options?.body)).to, from);
      return Response.json({ messages: [{ id: "sent-id" }] });
    };
    const request = { requestId: randomUUID(), chatKey: key, text: "Hello" };
    const send = () => sendReply(db, staff, c, request);
    assert.equal(await send(), "DISABLED");
    process.env.WHATSAPP_SEND_ENABLED = "true";
    await assert.rejects(
      sendReply(db, { id: "staff" }, c, request),
      /permission/,
    );
    const old = { messages: [inbound("old", "first message", 86401)] };
    assert.equal(await post(old, true), 401);
    await post(old, false, "999");
    await post(old, false, "123", "999");
    assert.equal(await db.whatsAppMessage.count(), 0);
    assert.equal(await post(old), 200);
    assert.equal(await send(), "CLOSED");
    const batch = {
      messages: [
        inbound("stop", " STOP ", 20),
        inbound("later", "private message", 10),
      ],
    };
    await post(batch);
    await post(batch);
    assert.equal(await db.whatsAppMessage.count(), 3);
    const owner = { id: "owner", whatsAppVersion: "owner-session" };
    await db.whatsAppMember.create({
      data: {
        userId: owner.id,
        role: "OWNER",
        sessionVersion: owner.whatsAppVersion,
      },
    });
    const view = () => inbox(db, staff, c!, key, 60, 60);
    const initial = await view();
    assert.equal(initial.chats[0].unread, 3);
    assert.equal(initial.thread?.optedOut, true);
    assert.equal(initial.thread?.details?.courses[0].payment, "PAID");
    assert.equal(initial.thread?.details?.next?.durationMinutes, 45);
    assert.ok(!JSON.stringify(initial).includes(from));
    await assert.rejects(
      editChat(db, staff, c, { op: "reveal", key }),
      /permission/,
    );
    await assert.rejects(
      editChat(db, staff, c, { op: "block", key }),
      /permission/,
    );
    assert.equal(
      (await editChat(db, owner, c, { op: "reveal", key })).number,
      "+" + from,
    );
    assert.equal(
      await db.whatsAppAccessEvent.count({ where: { action: "CHAT_REVEAL" } }),
      1,
    );
    await editChat(db, staff, c, { op: "pin", key });
    await editChat(db, staff, c, {
      op: "read",
      key,
      through: initial.chats[0].asOf,
    });
    await editChat(db, staff, c, { op: "label", key, value: "Trial" });
    const note = {
      op: "note" as const,
      key,
      id: randomUUID(),
      text: "Staff only",
    };
    await editChat(db, staff, c, note);
    await editChat(db, staff, c, note);
    const updated = await view();
    assert.equal(updated.chats[0].unread, 0);
    assert.equal(updated.chats[0].pinned, true);
    assert.equal(
      updated.thread?.items.filter((i) => i.kind === "NOTE").length,
      1,
    );
    assert.equal(
      (await db.whatsAppNote.findFirstOrThrow()).payload.includes(note.text),
      false,
    );
    const other = await inbox(db, owner, c, key, 50, 50);
    assert.equal(other.chats[0].label, "Trial");
    assert.equal(other.chats[0].pinned, false);
    assert.equal(other.chats[0].unread, 3);
    assert.equal(other.thread?.items.at(-1)?.text, "Staff only");
    await editChat(db, owner, c, { op: "block", key });
    assert.equal(await send(), "BLOCKED");
    await editChat(db, owner, c, { op: "unblock", key });
    const m = await db.whatsAppMessage.findUniqueOrThrow({
      where: { metaId: "later" },
    });
    assert.ok(
      !m.payload.includes(from) && !m.payload.includes("private message"),
    );
    assert.equal(
      (unseal(c, key + ":later", m.payload) as { from: string }).from,
      from,
    );
    assert.throws(() => unseal(c, key + ":old", m.payload));
    assert.equal(await send(), "OPTED_OUT");
    assert.equal(count, 0);
    await post({ messages: [inbound("start", "START", 5)] });
    const receipts = {
      statuses: ["read", "delivered", "sent"].map((status) => ({
        id: "sent-id",
        status,
        timestamp: String(now),
      })),
    };
    await post(receipts);
    await post(receipts);
    assert.equal(await send(), "ACCEPTED");
    assert.equal(await send(), "ACCEPTED");
    assert.equal(count, 1);
    const updates = await db.whatsAppReceipt.findMany();
    assert.equal(updates.length, 3);
    assert.equal(deliveryStatus(updates, "ACCEPTED"), "read");
    assert.equal(
      (await view()).thread?.items.find((m) => m.kind === "OUT")?.state,
      "read",
    );
    request.requestId = randomUUID();
    global.fetch = async () =>
      Response.json({ error: { code: 131026 } }, { status: 400 });
    assert.equal(await send(), "FAILED");
    request.requestId = randomUUID();
    global.fetch = async () => {
      count++;
      throw new Error("timeout");
    };
    assert.equal(await send(), "UNKNOWN");
    assert.equal(await send(), "UNKNOWN");
    assert.equal(count, 2);
    const second = await editChat(db, staff, c, {
      op: "new",
      phone: "919876543210",
    });
    assert.equal(
      (await inbox(db, staff, c, second.key, 1, 60)).thread?.key,
      second.key,
    );
    await pg.exec(
      `INSERT INTO "User" (id,role,"guardianPhone",name) VALUES ('sibling','STUDENT','+15550102030','Student Two')`,
    );
    assert.equal((await view()).thread?.details, null);
    await pg.exec(`
      CREATE TYPE "TrialRequestStatus" AS ENUM ('ALLOTTED','CANCELLED');
      CREATE TYPE "PaymentStatus" AS ENUM ('CREATED','PAID');
      ALTER TABLE "Payment" ALTER COLUMN status TYPE "PaymentStatus" USING status::"PaymentStatus";
      ALTER TABLE "Payment" ADD COLUMN "studentId" text, ADD COLUMN "customId" text, ADD COLUMN "amountMinorUnits" integer, ADD COLUMN currency text;
      CREATE TABLE "TrialRequest" (id text, "allottedAt" timestamptz, "allottedLessonId" text,"studentPhone" text,status "TrialRequestStatus");
      UPDATE "User" SET phone='+919876543210',name='Teacher' WHERE id='staff';
      UPDATE "Lesson" SET "startsAt"=now()+interval '29 minutes';
      INSERT INTO "Lesson" VALUES ('trial','student','staff',30,now()+interval '29 minutes','SCHEDULED','Guitar','TRIAL');
      INSERT INTO "Payment" VALUES ('due',null,'CREATED',now(),'student','P123',10000,'INR'),('settled',null,'CREATED',now(),'student','P124',20000,'INR');`);
    const catalog = rules.map((r, i) => ({
      id: String(i + 1),
      name: r.name,
      language: "en_US",
      category: "UTILITY",
      status: "APPROVED",
      components: [{ type: "BODY", text: r.body }],
    }));
    assert.equal(slots("Missing {{2}}"), -1);
    let calls = 0;
    global.fetch = async (url, init) => {
      assert.ok(String(url).includes("/456/message_templates"));
      if (init?.method === "POST") {
        calls++;
        return Response.json({ id: "9", status: "PENDING" });
      }
      return Response.json({ data: catalog });
    };
    await assert.rejects(syncTemplates(db, c, staff), /permission/);
    await submitTemplate(db, c, owner, {
      name: "test_notice",
      language: "en_US",
      body: "Hello {{1}}.",
      examples: ["Alex"],
    });
    assert.equal(calls, 1);
    catalog[0].status = "PENDING";
    await syncTemplates(db, c, owner);
    await assert.rejects(setRule(db, c, owner, "class", "1", true), /Approval/);
    const manual = {
      id: randomUUID(),
      key,
      templateId: "1",
      body: rules[0].body,
      values: ["Alex", "Guitar", "Teacher", "5 pm", "https://school.invalid"],
    };
    assert.equal(
      await sendTemplate(db, c, { actor: staff }, manual),
      "UNAVAILABLE",
    );
    catalog[0].status = "APPROVED";
    await syncTemplates(db, c, owner);
    await assert.rejects(
      setRule(db, c, staff, "class", "1", true),
      /permission/,
    );
    for (const [i, rule] of rules.entries())
      await setRule(db, c, owner, rule.trigger, String(i + 1), true);
    assert.equal(
      await sendTemplate(
        db,
        c,
        { actor: staff },
        { ...manual, key: second.key },
      ),
      "NO_CONSENT",
    );
    await post({
      messages: [
        { ...inbound("teacher-start", "START", 1), from: "919876543210" },
      ],
    });
    await pg.exec(
      `INSERT INTO "TrialRequest" VALUES ('trial1',now(),'trial',null,'ALLOTTED')`,
    );
    const tomorrow = new Date(Date.now() + 2 * 86400000)
      .toISOString()
      .slice(0, 10);
    for (const reference of ["P123", "P124"])
      await scheduleNotice(db, c, owner, {
        trigger: "payment",
        reference,
        date: tomorrow,
      });
    await scheduleNotice(db, c, owner, {
      trigger: "payment",
      reference: "P123",
      date: tomorrow,
    });
    await scheduleNotice(db, c, owner, {
      trigger: "expiry",
      reference: "e",
      date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    });
    await pg.exec(
      `UPDATE "Payment" SET status='PAID' WHERE id='settled'; UPDATE "WhatsAppJob" SET "runAt"=now()-interval '10 seconds'`,
    );
    const sends: string[] = [];
    let throttled = false;
    global.fetch = async (url, init) => {
      assert.ok(String(url).endsWith("/123/messages"));
      const data = JSON.parse(String(init?.body));
      assert.equal(data.type, "template");
      if (!throttled && data.template.name === "payment_due_notice") {
        throttled = true;
        return Response.json({ error: { code: 4 } }, { status: 429 });
      }
      sends.push(data.template.name + "-" + data.to);
      return Response.json({ messages: [{ id: randomUUID() }] });
    };
    assert.equal(
      await sendTemplate(db, c, { actor: staff }, manual),
      "ACCEPTED",
    );
    assert.equal(
      await sendTemplate(db, c, { actor: staff }, manual),
      "DUPLICATE",
    );
    process.env.WHATSAPP_AUTOMATION_ENABLED = "false";
    assert.deepEqual(await runAutomations(db, c), { disabled: true });
    process.env.WHATSAPP_AUTOMATION_ENABLED = "true";
    const first = await runAutomations(db, c);
    assert.deepEqual(first, { ACCEPTED: 6, CANCELLED: 1, THROTTLED: 1 });
    assert.equal(sends.length, 7);
    assert.ok(sends.includes("trial_confirmation-" + from));
    assert.ok(sends.includes("trial_reminder_30min-919876543210"));
    assert.ok(sends.includes("class_reminder_30min-919876543210"));
    assert.deepEqual(await runAutomations(db, c), {});
    await pg.exec(
      `UPDATE "WhatsAppJob" SET "runAt"=now()-interval '10 seconds' WHERE state='READY'`,
    );
    assert.deepEqual(await runAutomations(db, c), { ACCEPTED: 1 });
    assert.equal(sends.length, 8);
    assert.equal(
      await db.whatsAppMessage.count({
        where: { kind: { startsWith: "auto:" } },
      }),
      8,
    );
    await post({ messages: [inbound("end", "STOP", 0)] });
    assert.equal(
      await sendTemplate(
        db,
        c,
        { actor: staff },
        { ...manual, id: randomUUID() },
      ),
      "NO_CONSENT",
    );
    assert.equal(await db.whatsAppQuery.count(), 0);
    const leadPhone = "447700900000";
    const leadKey = chatKey(c, leadPhone);
    const incoming = {
      messages: [{ ...inbound("lead-one", "Piano", 60), from: leadPhone }],
    };
    const initialCount = notified.length;
    await post(incoming);
    await post(incoming);
    assert.equal(notified.length, initialCount + 1);
    assert.deepEqual(notified.at(-1), [leadKey]);
    const vapid = generateVAPIDKeys();
    process.env.WHATSAPP_VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.WHATSAPP_VAPID_PUBLIC_KEY = vapid.publicKey;
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/test-device",
      keys: { auth: "a".repeat(22), p256dh: vapid.publicKey },
    };
    const prefs = { messages: false, unassigned: true };
    await assert.rejects(
      device(
        db,
        staff,
        c,
        { ...subscription, endpoint: "https://example.test/other" },
        prefs,
      ),
    );
    await assert.rejects(
      device(
        db,
        { ...staff, whatsAppVersion: "stale" },
        c,
        subscription,
        prefs,
      ),
    );
    await device(db, staff, c, subscription, prefs);
    assert.deepEqual(await device(db, staff, c, subscription), prefs);
    assert.equal(await device(db, owner, c, subscription), null);
    const alerts: string[] = [];
    const mockPush = async (_: unknown, body?: string | Buffer | null) => {
      alerts.push(String(body));
      return { statusCode: 201, headers: {}, body: "" };
    };
    await notifyStaff(db, c, [leadKey], mockPush);
    assert.deepEqual(alerts, [JSON.stringify({ unassigned: true })]);
    assert.equal(await db.whatsAppQuery.count(), 1);
    assert.ok(
      (await inbox(db, staff, c, null, 60, 60)).chats.find(
        (chat) => chat.key === leadKey,
      )?.unassigned,
    );
    await pg.exec(
      `ALTER TABLE "TrialRequest" ADD COLUMN "customId" text, ADD COLUMN "studentId" text DEFAULT 'student', ADD COLUMN "requestedStartsAt" timestamptz DEFAULT now(), ADD COLUMN "isConverted" boolean DEFAULT false;`,
    );
    const lead = {
      key: leadKey,
      version: 0,
      ownerId: "staff",
      name: "Alice",
      country: "GB",
      course: "Piano",
      reason: "",
      action: "save",
      follow: "2026-01-01T10:00",
    };
    await assert.rejects(
      saveQuery(db, staff, c, { ...lead, ownerId: "owner" }),
    );
    await saveQuery(db, staff, c, lead);
    assert.ok(
      (await inbox(db, staff, c, null, 60, 60)).chats.find(
        (chat) => chat.key === leadKey,
      )?.mine,
    );
    await notifyStaff(db, c, [leadKey], mockPush);
    assert.equal(alerts.length, 1);
    await device(db, staff, c, subscription, {
      messages: true,
      unassigned: false,
    });
    await notifyStaff(db, c, [leadKey], mockPush);
    assert.equal(alerts.length, 2);
    await notifyStaff(db, c, [leadKey], async () => {
      throw { statusCode: 410 };
    });
    assert.equal(await device(db, staff, c, subscription), null);
    console.log(
      "Opt-in alerts, duplicate suppression and expired subscription checks passed",
    );
    await assert.rejects(saveQuery(db, staff, c, lead));
    const board = () => pipeline(db, staff, c);
    assert.equal((await board()).rows[0].stage, 1);
    await saveQuery(db, staff, c, {
      ...lead,
      version: 1,
      action: "lost",
      reason: "Timing",
    });
    assert.equal((await board()).rows[0].stage, 5);
    await saveQuery(db, staff, c, {
      ...lead,
      version: 2,
      action: "reopen",
      follow: "",
      ownerId: "owner",
    });
    await assert.rejects(saveQuery(db, staff, c, { ...lead, version: 3 }));
    await db.whatsAppQuery.update({
      where: { chatKey: leadKey },
      data: { trialId: "trial1" },
    });
    assert.equal((await board()).rows[0].stage, 2);
    await pg.exec(`UPDATE "Lesson" SET status='COMPLETED' WHERE id='trial'`);
    assert.equal((await board()).rows[0].stage, 3);
    await db.$transaction((tx) =>
      recordPackage(tx, "trial1", {
        id: "e",
        studentId: "student",
        teacherId: "staff",
        sessionsRemaining: 8,
      }),
    );
    await db.$transaction((tx) => recordTeacher(tx, "e", "other"));
    const pkg = await db.whatsAppPackage.findFirstOrThrow();
    assert.equal(new Set(pkg.sessions).size, 8);
    assert.equal((pkg.teachers as unknown[]).length, 2);
    assert.equal((await board()).rows[0].stage, 4);
    await saveQuery(db, owner, c, {
      ...lead,
      version: 3,
      action: "dates",
      start: "2027-01-01",
      expiry: "2027-03-01",
    });
    const team = await report(db, owner, "123", {});
    assert.equal(team.total.enrolled, 1);
    assert.equal(team.automated, 7);
    assert.equal(team.countries[0].name, "GB");
    const own = await report(db, staff, "123", {});
    assert.equal(own.team, false);
    assert.equal(own.total.queries, 0);
    assert.equal(own.automated, 0);
    await pg.exec(`ALTER TYPE "TrialRequestStatus" ADD VALUE 'PENDING'`);
    await pg.exec(`
      ALTER TABLE "User" ADD COLUMN email text;
      UPDATE "User" SET email='student@example.test' WHERE id='student';
      ALTER TABLE "TrialRequest" ALTER COLUMN status SET DEFAULT 'PENDING',
        ADD COLUMN "studentName" text, ADD COLUMN "studentEmail" text,
        ADD COLUMN "category" text, ADD COLUMN "instrument" text,
        ADD COLUMN "ageGroup" text, ADD COLUMN "preferredTimeSlot" text,
        ADD COLUMN timezone text, ADD COLUMN "leadSource" text,
        ADD COLUMN "isContacted" boolean, ADD COLUMN "leadIntent" text,
        ADD COLUMN "createdAt" timestamptz DEFAULT now(),
        ADD COLUMN "leadOwner" text, ADD COLUMN "updatedAt" timestamptz;`);
    const booking = {
      ...lead,
      key: undefined,
      phone: from,
      action: "trial",
      follow: "",
      email: "student@example.test",
      when: "2099-01-01T09:00",
    };
    await assert.rejects(
      saveQuery(db, staff, c, { ...booking, phone: "447700900001" }),
      /Student mismatch/,
    );
    await saveQuery(db, staff, c, booking);
    const requested = (await board()).rows.find((r) => r.key === key);
    assert.equal(requested?.trialStatus, "PENDING");
    assert.equal(requested?.trialDate, Date.parse("2099-01-01T03:30Z"));
    assert.equal(
      workingTime(
        Date.parse("2026-01-01T17:30:00+05:30"),
        Date.parse("2026-01-02T09:30:00+05:30"),
        9,
        18,
      ),
      3600000,
    );
    console.log(
      "Query ownership, follow-up, conversion and reporting checks passed",
    );
    console.log("Template and scheduled send tests passed");
    console.log("WhatsApp webhook, reply, consent and delivery checks passed");
  } finally {
    global.fetch = original;
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
