// Run: node scripts/teacher-student-schedule-check.mjs
// Real timezone conversion, roster rendering, resource actions and download routes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const state = globalThis.teacherScheduleTest = {
  user: { id: "teacher", role: "TEACHER" },
  queries: [],
};
const student = { id: "student", name: "Test Student", email: "private@example.test", image: null, timezone: "America/Denver" };
const course = { id: "course", title: "Piano", instrument: "Piano", sessionCount: 12 };
const future = new Date(Date.now() + 7 * 86400000);
const enrollment = { studentId: student.id, courseId: course.id, student, course, lessons: [{ status: "SCHEDULED", startsAt: future }] };
const trial = { studentId: student.id, student, status: "RESCHEDULED", startsAt: future, instrument: "Piano" };
state.lesson = {
  id: "lesson", teacherId: "teacher", studentId: "student", teacher: { id: "teacher", name: "Teacher", email: "teacher@example.test" },
  student, status: "SCHEDULED", startsAt: future, durationMinutes: 30, instrument: "Piano", chatLogs: [], attendanceLogs: [],
};

// Apply Prisma selections so a returned email detects an accidentally broad query.
function project(row, query) {
  if (row == null) return row;
  if (Array.isArray(row)) return row.map((item) => project(item, query));
  const result = query?.select ? {} : { ...row };
  for (const [key, value] of Object.entries(query?.select || query?.include || {})) {
    if (value === true) result[key] = row[key];
    else if (value) result[key] = project(row[key], value);
  }
  return result;
}
state.query = (kind, query) => {
  state.queries.push({ kind, query });
  const rows = {
    enrollment: [enrollment], courseTeacher: [{ course: { ...course, enrollments: [enrollment] } }],
    lesson: [trial], resource: [{ id: "resource", shares: [{ student, course }] }],
  };
  return project(rows[kind], query);
};
const mocks = {
  "@/lib/auth": "export const auth=async()=>({user:globalThis.teacherScheduleTest.user});",
  "@/lib/auth-helpers": "export const requireUser=async()=>globalThis.teacherScheduleTest.user;export const requireRole=async role=>{const u=globalThis.teacherScheduleTest.user;if(u.role!==role)throw Error('Forbidden');return u;};",
  "@/lib/db": `const s=globalThis.teacherScheduleTest;export const db=Object.fromEntries(['enrollment','courseTeacher','lesson','resource'].map(k=>[k,{findMany:async q=>s.query(k,q),findUnique:async()=>s.lesson}]));`,
  "next/cache": "export const unstable_cache=fn=>fn;export const revalidatePath=()=>{};export const revalidateTag=()=>{};",
  "@/lib/supabase-storage": "export const uploadToSupabase=()=>{};export const deleteFromSupabase=()=>{};export const isStorageConfigured=()=>true;",
  "@/actions/notifications": "export const createNotification=()=>{};",
  "@/lib/logger": "export const logger={error:()=>{},warn:()=>{}};",
  "@/lib/email": "export const sendNewChatMessageEmail=()=>{};",
  "@/lib/attendance": "export const parseAttendanceLogs=()=>({teacherSessions:[],studentSessions:[]});",
};
const bundle = await build({
  stdin: { contents: `
    export {getStudentSessionSchedule} from './src/lib/student-session-schedule';
    export {StudentScheduleSummary} from './src/components/admin/StudentScheduleSummary';
    export {TeacherStudentsList} from './src/components/dashboard/TeacherStudentsList';
    export {default as StudentsPage} from './src/app/teacher/dashboard/students/page';
    export {getTeacherResources,getTeacherAllottedStudents,getAdminAllStudents} from './src/actions/resources';
    export {GET as getIcs} from './src/app/api/lessons/[id]/ics/route';
    export {GET as getChat} from './src/app/api/lessons/[id]/chat/route';
  `, resolveDir: process.cwd() },
  bundle: true, platform: "node", format: "cjs", packages: "external", jsx: "automatic", write: false,
  plugins: [{ name: "boundaries", setup(b) {
    b.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: "mock" } : undefined);
    b.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "js" }));
  } }],
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, module, module.exports);
const api = module.exports;
const now = new Date("2026-12-01T00:00:00Z");
const lesson = (startsAt, status = "SCHEDULED") => ({ startsAt, status });
const slots = api.getStudentSessionSchedule([
  lesson("2026-12-09T23:30:00Z"), lesson("2026-12-02T23:30:00Z", "RESCHEDULED"),
  lesson("2026-12-04T12:00:00Z"), lesson("2026-12-03T10:00:00Z", "CANCELLED"),
  lesson("2026-12-03T11:00:00Z", "COMPLETED"), lesson("2026-11-25T23:30:00Z"), lesson("invalid"),
], "America/Denver", now);
assert.equal(slots.length, 2);
assert.equal(slots[0].ist, "Thursday, 5:00 AM IST");
assert.equal(slots[0].nextDateIst, "Dec 3, 2026");
assert.match(slots[0].studentLocal, /^Wednesday, 4:30 PM (MST|GMT-7)$/);
assert.match(slots[1].ist, /Friday/);
assert.equal(api.getStudentSessionSchedule([], "Asia/Kolkata", now).length, 0);
for (const timezone of [null, "Not/A_Timezone"]) {
  assert.equal(api.getStudentSessionSchedule([lesson("2026-12-02T23:30:00Z")], timezone, now)[0].studentLocal, null);
}
const dst = api.getStudentSessionSchedule([
  lesson("2027-03-07T23:30:00Z"), lesson("2027-03-14T23:30:00Z"),
], "America/New_York", now);
assert.equal(dst.length, 2);
assert.match(dst[0].studentLocal, /Sunday, 6:30 PM (EST|GMT-5)/);
assert.match(dst[1].studentLocal, /Sunday, 7:30 PM (EDT|GMT-4)/);
console.log("PASS weekday rollover, multiple days, deduplication, DST, reschedules and empty/invalid schedules");

const card = { studentId: "student", studentName: "Test Student", studentEmail: student.email, studentTimezone: student.timezone, courseTitle: "Piano", instrument: "Piano", type: "COURSE", sessionsCompleted: 0, sessionsTotal: 12, schedule: slots };
const html = renderToStaticMarkup(React.createElement(api.TeacherStudentsList, { students: [card, { ...card, studentId: "trial", type: "TRIAL", schedule: [], sessionsTotal: 0 }], teacherId: "teacher" }));
assert(html.includes("Thursday, 5:00 AM IST"));
assert(!html.includes("Wednesday, 4:30 PM"));
assert(!html.includes(student.timezone));
assert(!html.includes("Student time"));
const adminHtml = renderToStaticMarkup(React.createElement(api.StudentScheduleSummary, { schedule: slots }));
assert(adminHtml.includes("Thursday, 5:00 AM IST"));
assert(adminHtml.includes("Wednesday, 4:30 PM"));
assert(html.includes("No upcoming sessions booked"));
assert(!html.includes(student.email));
assert(!html.includes("NaN"));
const page = await api.StudentsPage();
const roster = page.props.children.at(-1).props.students;
assert.equal(roster.length, 2);
assert(roster.every(item => item.schedule.length === 1 && !("studentEmail" in item)));
assert(!JSON.stringify(roster).includes(student.email));
assert(!JSON.stringify(roster).includes(student.timezone));
assert(roster.every(item => !("studentTimezone" in item) && item.schedule.every(slot => !("studentLocal" in slot))));
for (const result of [await api.getTeacherResources(), await api.getTeacherAllottedStudents()]) {
  assert(!JSON.stringify(result).includes(student.email));
}
for (const { query } of state.queries) {
  assert(!JSON.stringify(query).includes('"email":true'));
  assert(!JSON.stringify(query).includes('"timezone":true'));
}
console.log("PASS enrolled/trial roster and resource queries/payloads omit student email; teacher cards omit student time; admin schedule displays both timezones");

const context = { params: Promise.resolve({ id: "lesson" }) };
const request = { nextUrl: new URL("https://example.test/api/lessons/lesson/chat?download=1") };
for (const get of [api.getIcs, api.getChat]) {
  const response = await get(request, context);
  assert.equal(response.status, 200);
  assert(!(await response.text()).includes(student.email));
}
state.user = { id: "student", role: "STUDENT" };
const ownCalendar = await api.getIcs(request, context);
assert.equal(ownCalendar.status, 200);
assert((await ownCalendar.text()).includes(student.name));
state.user = { id: "admin", role: "ADMIN" };
assert((await (await api.getChat(request, context)).text()).includes(student.email));
state.user = { id: "other-teacher", role: "TEACHER" };
assert.equal((await api.getChat(request, context)).status, 403);
assert.equal((await api.getIcs(request, context)).status, 404);
console.log("PASS teacher downloads omit student email; own/admin downloads and participant authorization preserved");
