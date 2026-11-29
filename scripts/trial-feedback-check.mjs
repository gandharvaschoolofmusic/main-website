// Exercise the actual server actions with isolated auth/database boundaries.
import assert from "node:assert/strict";
import { build } from "esbuild";

const state = globalThis.trialFeedbackTest = {};
const mocks = {
  "@/lib/auth-helpers": `export const getCurrentUser=async()=>globalThis.trialFeedbackTest.user;
    export const requireRole=async role=>{const s=globalThis.trialFeedbackTest;if(s.user?.role!==role)throw Error('Unauthorized');return s.user;};`,
  "next/cache": "export const revalidatePath=()=>{};",
  "next/link": "export default function Link() { return null; }",
  "@prisma/client": `export const Role={TEACHER:'TEACHER',STUDENT:'STUDENT',ADMIN:'ADMIN'};
    export const NotificationType={SYSTEM:'SYSTEM'};
    export const Prisma={PrismaClientKnownRequestError:class extends Error { constructor(code){super(code);this.code=code;} }};`,
  "@/lib/db": "export const db=globalThis.trialFeedbackTest.db;",
};
async function compile(entry) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm", jsx: "automatic", plugins: [{
    name: "isolated-boundaries", setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: "mock" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path] }));
    },
  }] });
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}
const data = { lessonId: "trial", studentLevel: "Beginner", suggestedCourseId: "course", classesPerWeek: 2, interest: "High", note: "Strong interest" };
function reset() {
  state.user = { id: "teacher", name: "Teacher", role: "TEACHER" };
  state.lesson = { id: "trial", teacherId: "teacher", studentId: "student", student: { name: "Student" }, lessonSource: "TRIAL", status: "COMPLETED", startsAt: new Date(Date.now() - 3600000), durationMinutes: 30, trialFeedback: null };
  state.records = []; state.notifications = []; state.reads = 0; state.fail = false; state.course = true;
}
const tx = {
  lesson: { findFirst: async ({ where }) => { state.reads++; return state.lesson && state.lesson.id === where.id && state.lesson.teacherId === where.teacherId ? state.lesson : null; } },
  course: {
    findFirst: async ({ where }) => { assert.equal(where.isPublished, true); return state.course && where.id === "course" ? { id: "course", title: "Piano Fundamentals" } : null; },
    findMany: async ({ where }) => { state.reads++; assert.equal(where.isPublished, true); return [{ id: "course", title: "Piano Fundamentals" }]; },
  },
  trialFeedback: {
    create: async ({ data }) => { state.records.push(data); return { id: "feedback" }; },
    findMany: async () => { state.reads++; return []; },
  },
  user: { findMany: async ({ where }) => { assert.deepEqual(where, { role: "ADMIN", isActive: true }); return [{ id: "admin-1" }, { id: "admin-2" }]; } },
  notification: { createMany: async ({ data }) => { if (state.fail) throw Error("Database unavailable"); state.notifications.push(...data); } },
};
state.db = { ...tx, $transaction: async work => {
  const records = [...state.records], notifications = [...state.notifications];
  try { return await work(tx); } catch (error) { state.records = records; state.notifications = notifications; throw error; }
} };
try {
  reset();
  const { submitTrialFeedback: submit, getTrialFeedbackCourses: courses } = await compile("src/actions/trial-feedback.ts");
  for (const user of [null, { id: "student", role: "STUDENT" }, { id: "admin", role: "ADMIN" }]) {
    reset(); state.user = user;
    assert.equal((await submit(data)).success, false);
    assert.equal((await courses()).success, false);
    assert.equal(state.reads, 0);
  }
  reset(); assert.equal((await courses()).success, true);
  for (const change of [{ studentLevel: "Expert" }, { classesPerWeek: 3 }, { interest: "Yes" }, { note: "a".repeat(151) }, { suggestedCourseId: "" }, { lessonId: "" }]) {
    reset(); assert.equal((await submit({ ...data, ...change })).success, false); assert.equal(state.records.length, 0);
  }
  assert.equal((await submit(null)).success, false);
  for (const change of [
    { teacherId: "other-teacher" }, { lessonSource: "ENROLLMENT" }, { status: "CANCELLED" },
    { status: "SCHEDULED", startsAt: new Date(Date.now() + 3600000) },
    { status: "COMPLETED", startsAt: new Date(Date.now() + 3600000) },
    { status: "SCHEDULED", startsAt: new Date(Date.now() - 60000) },
  ]) {
    reset(); Object.assign(state.lesson, change); assert.equal((await submit(data)).success, false); assert.equal(state.records.length, 0);
  }
  reset(); state.lesson = null; assert.equal((await submit(data)).success, false);
  reset(); state.course = false; assert.equal((await submit(data)).success, false);
  for (const status of ["COMPLETED", "SCHEDULED", "RESCHEDULED"]) {
    reset(); state.lesson.status = status;
    assert.equal((await submit({ ...data, teacherId: "forged", studentId: "forged", note: "a".repeat(150) })).success, true);
    assert.equal(state.records.length, 1);
    assert.equal(state.records[0].teacherId, "teacher"); assert.equal(state.records[0].studentId, "student");
    assert.equal(state.records[0].suggestedCourseTitle, "Piano Fundamentals");
    assert.deepEqual(state.notifications.map(n => n.userId), ["admin-1", "admin-2"]);
    assert.ok(state.notifications.every(n => n.link === "/admin/trials/feedback#feedback-feedback"));
    state.lesson.trialFeedback = { id: "feedback" };
    assert.equal((await submit(data)).success, true); assert.equal(state.records.length, 1); assert.equal(state.notifications.length, 2);
  }
  reset(); state.lesson.startsAt = new Date(Date.now() - 48 * 3600000);
  assert.equal((await submit({ ...data, note: undefined })).success, true); assert.equal(state.records[0].note, null);
  reset(); state.fail = true;
  const log = console.error; console.error = () => {};
  try { assert.equal((await submit(data)).success, false); } finally { console.error = log; }
  assert.equal(state.records.length, 0); assert.equal(state.notifications.length, 0);

  const { default: adminPage } = await compile("src/app/admin/trials/feedback/page.tsx");
  for (const user of [null, { role: "STUDENT" }, { role: "TEACHER" }]) {
    reset(); state.user = user; await assert.rejects(adminPage, /Unauthorized/); assert.equal(state.reads, 0);
  }
  reset(); state.user = { role: "ADMIN", timezone: "Asia/Kolkata" }; await adminPage(); assert.equal(state.reads, 1);
  console.log("PASS teacher-only submission and course access; admin-only feedback reads before any database query");
  console.log("PASS ownership, trial status/timing, published course and all field validation (150-character limit)");
  console.log("PASS completed and elapsed trials, late submissions, course snapshots and server-derived participant IDs");
  console.log("PASS admin-only notifications, idempotent retries and rollback on notification failure");
} finally { delete globalThis.trialFeedbackTest; }
