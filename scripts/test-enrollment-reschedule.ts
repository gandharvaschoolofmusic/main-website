import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { moveEnrollmentSeries } from "../src/lib/enrollment-reschedule";

async function run() {
  const pg = await PGlite.create();
  await pg.exec(`
    SET TIME ZONE 'UTC';
    CREATE TYPE "LessonStatus" AS ENUM ('SCHEDULED','RESCHEDULED','CANCELLED','COMPLETED');
    CREATE TYPE "NotificationType" AS ENUM ('LESSON_RESCHEDULED');
    CREATE TABLE "Notification" (id text, "userId" text, type "NotificationType", title text, body text, link text, "isRead" boolean, "createdAt" timestamptz);
    CREATE TABLE "User" (id text primary key,name text,email text,timezone text);
    INSERT INTO "User" VALUES ('s','Student','s@example.test','Asia/Kolkata'),('t','Teacher','t@example.test','UTC'),('other','Other','o@example.test','UTC');
    CREATE TABLE "Enrollment" (id text primary key,"customTeacherPayoutMinor" int);
    INSERT INTO "Enrollment" VALUES ('course',null);
    CREATE TABLE "TeacherProfile" (id text primary key,"payoutDayRate" int,"payoutNightRate" int);
    INSERT INTO "TeacherProfile" VALUES ('p',30000,50000);
    CREATE TABLE "Lesson" (id text primary key,"startsAt" timestamptz,"status" "LessonStatus",
      "teacherId" text default 't',"studentId" text default 's',"teacherProfileId" text default 'p',
      "lessonSource" text default 'ENROLLMENT',"enrollmentId" text default 'course',
      "groupRoomId" text,instrument text default 'Piano',"durationMinutes" int default 60,
      "payoutStatus" text default 'UNPAID',"payoutAmountMinor" int default 50000,
      "attendanceLogs" jsonb default '{"other":1,"reminderLogs":[1]}');
    INSERT INTO "Lesson" (id,"startsAt",status) VALUES
      ('earlier','2099-01-01 02:00Z','SCHEDULED'),('first','2099-01-08 02:00Z','SCHEDULED'),
      ('second','2099-01-15 02:00Z','RESCHEDULED'),('third','2099-01-18 02:30Z','SCHEDULED'),
      ('cancel','2099-01-20 02:00Z','CANCELLED'),('done','2099-01-21 02:00Z','COMPLETED'),
      ('group','2099-01-22 02:00Z','SCHEDULED'),('outside','2099-01-23 02:00Z','SCHEDULED');
    UPDATE "Lesson" SET "groupRoomId"='group' WHERE id='group';
    UPDATE "Lesson" SET "enrollmentId"='other' WHERE id='outside';
    UPDATE "Lesson" SET "payoutStatus"='PAID',"attendanceLogs"='[1]',"teacherId"='other' WHERE id='third';
    INSERT INTO "Lesson" (id,"startsAt",status,"teacherId","studentId","enrollmentId")
      VALUES ('busy','2099-01-15 03:45Z','SCHEDULED','t','other','other');`);
  const server = new PGLiteSocketServer({
    db: pg,
    host: "127.0.0.1",
    port: 55442,
  });
  await server.start();
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: "postgresql://postgres@127.0.0.1:55442/postgres",
      max: 1,
    }),
  });
  try {
    const expected = ["first", "second", "third"].map((id, i) => ({
      id,
      startsAt:
        "2099-01-" + ["08T02:00", "15T02:00", "18T02:30"][i] + ":00.000Z",
    }));
    const input = {
      lessonId: "first",
      enrollmentId: "course",
      startsAt: "2099-01-08T04:00:00.000Z",
      expected,
    };
    await assert.rejects(
      moveEnrollmentSeries(db, { ...input, expected: expected.slice(0, 2) }),
      /schedule changed/,
    );
    await assert.rejects(
      moveEnrollmentSeries(db, {
        ...input,
        startsAt: "2001-01-01T00:00:00.000Z",
      }),
      /future/,
    );
    await assert.rejects(
      moveEnrollmentSeries(db, input),
      /teacher has another/,
    );
    await pg.exec(
      `UPDATE "Lesson" SET "teacherId"='other',"studentId"='s' WHERE id='busy'`,
    );
    await assert.rejects(
      moveEnrollmentSeries(db, input),
      /student has another/,
    );
    const first = () =>
      db.lesson.findUniqueOrThrow({
        where: { id: "first" },
        select: { startsAt: true, attendanceLogs: true },
      });
    assert.equal((await first()).startsAt.toISOString(), expected[0].startsAt);
    assert.equal(await db.notification.count(), 0);
    await pg.exec(
      `UPDATE "Lesson" SET "startsAt"='2099-01-15 03:00Z' WHERE id='busy'`,
    );
    const result = await moveEnrollmentSeries(db, input);
    assert.deepEqual(
      result.updates.map((m) => m.startsAt),
      [
        "2099-01-08T04:00:00.000Z",
        "2099-01-15T04:00:00.000Z",
        "2099-01-18T04:30:00.000Z",
      ],
    );
    assert.deepEqual(
      result.updates.map((m) => m.payoutMinor),
      [30000, 30000, 50000],
    );
    assert.deepEqual((await first()).attendanceLogs, {
      other: 1,
      reminderLogs: [],
    });
    assert.equal(await db.notification.count(), 3);
    assert.equal(
      await db.lesson.count({ where: { status: "RESCHEDULED" } }),
      3,
    );
    await assert.rejects(
      moveEnrollmentSeries(db, input),
      /different|schedule changed/,
    );
    console.log("Enrollment rescheduling checks passed");
  } finally {
    await db.$disconnect();
    await server.stop();
    await pg.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
