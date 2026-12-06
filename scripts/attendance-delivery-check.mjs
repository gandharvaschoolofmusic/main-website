import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

const state = globalThis.attendanceDeliveryTest = {
  user: { id: "teacher", name: "Teacher" }, fail: false, writes: 0,
  lesson: { id: "lesson", teacherId: "teacher", studentId: "student", startsAt: new Date(), durationMinutes: 60, status: "SCHEDULED", attendanceLogs: [], teacherJoinedAt: null, teacherLeftAt: null, studentJoinedAt: null, studentLeftAt: null },
};
const mocks = {
  "@/lib/db": `const s=globalThis.attendanceDeliveryTest;const lesson={findUnique:async()=>s.lesson,update:async({data})=>{s.writes++;Object.assign(s.lesson,data);}};export const db={lesson,$transaction:async fn=>{if(s.fail)throw Error('Transient database failure');return fn({lesson,$queryRaw:async()=>[]});}};`,
  "@/lib/auth": "export const auth=async()=>({user:globalThis.attendanceDeliveryTest.user});",
  "@/lib/logger": "export const logger={info:()=>{},warn:()=>{}};",
  "next/cache": "export const revalidateTag=()=>{};",
};
const bundle = await build({ stdin: { contents: `export {POST} from './src/app/api/lessons/[id]/join/route';export {recordParticipantJoin,recordParticipantLeave} from './src/lib/attendance';export * from './src/lib/lesson-attendance-reporter';`, resolveDir: process.cwd() }, bundle: true, write: false, format: "cjs", platform: "node", packages: "external", plugins: [{ name: "boundaries", setup(b) {
  b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:"mock"}:undefined);
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
} }] });
const mod={exports:{}};
new Function("require","module","exports",bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const api=mod.exports;
const context={params:Promise.resolve({id:"lesson"})};
state.fail=true;
assert.equal((await api.POST(new Request("https://example.test"),context)).status,503);
await assert.rejects(api.recordParticipantLeave({lessonId:"lesson",userId:"teacher",userRole:"TEACHER"}));
state.fail=false;
assert.equal((await api.POST(new Request("https://example.test"),context)).status,204);
const firstJoin=state.lesson.teacherJoinedAt;
assert(firstJoin);assert.equal(state.lesson.attendanceLogs.length,1);
assert.equal((await api.POST(new Request("https://example.test"),context)).status,204);
assert.equal(state.lesson.teacherJoinedAt,firstJoin);assert.equal(state.lesson.attendanceLogs.length,1);
state.user={id:"student"};await api.POST(new Request("https://example.test"),context);
assert(state.lesson.studentJoinedAt);assert.equal(state.lesson.attendanceLogs.length,2);
state.user={id:"observer"};assert.equal((await api.POST(new Request("https://example.test"),context)).status,403);
state.user=null;assert.equal((await api.POST(new Request("https://example.test"),context)).status,401);
console.log("PASS failed database writes return retryable errors; duplicate joins preserve first timestamp; both participants and access checks work");

const originalFetch=globalThis.fetch, originalSetTimeout=globalThis.setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>originalSetTimeout(fn,Math.min(ms,1),...args);
try {
  let calls=0;
  globalThis.fetch=async()=>{calls++;if(calls===1)throw Error("Network lost");return new Response(null,{status:calls===2?503:204});};
  await api.reportLessonJoin("lesson",new AbortController().signal);assert.equal(calls,3);
  for(const status of [401,403,404,409]){
    calls=0;globalThis.fetch=async()=>{calls++;return new Response(null,{status});};
    await api.reportLessonJoin("lesson",new AbortController().signal);assert.equal(calls,1);
  }
  const controller=new AbortController();calls=0;
  globalThis.fetch=async()=>{calls++;controller.abort();throw Error("Disconnected");};
  await api.reportLessonJoin("lesson",controller.signal);assert.equal(calls,1);
  calls=0;globalThis.fetch=async()=>{calls++;return new Response(null,{status:503});};
  await api.reportLessonPresence("lesson","leave",new AbortController().signal);assert.equal(calls,3);
  console.log("PASS transient network/server retries, terminal authorization/window responses, disconnected cancellation and bounded leave retries");
} finally {globalThis.fetch=originalFetch;globalThis.setTimeout=originalSetTimeout;}
