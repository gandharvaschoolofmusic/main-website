import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { NextRequest } from "next/server.js";

const state = globalThis.chatPreviewTest = { user: null, calls: 0, conversations: [] };
const mocks = {
  "@/lib/email": "export const sendNewChatMessageEmail=async()=>{};",
  "next/cache": "export const revalidateTag=()=>{};",
  "@/lib/auth": "export const auth=async()=>({user:globalThis.chatPreviewTest.user});",
  "@/lib/db": "export const db={lesson:{findUnique:async()=>globalThis.chatPreviewTest.lesson},conversation:{findMany:async args=>{const s=globalThis.chatPreviewTest;s.calls++;s.args=args;if(s.fail)throw Error('offline');return s.conversations;}}};",
  "@/lib/logger": "export const logger={error:()=>{}};",
};
const bundle = await build({ stdin: { contents: "export {GET} from './src/app/api/admin/chat-logs/route';export {GET as getLessonChat} from './src/app/api/lessons/[id]/chat/route';", resolveDir: process.cwd() }, bundle: true, write: false, format: "cjs", platform: "node", packages: "external", plugins: [{ name: "boundaries", setup(b) {
  b.onResolve({ filter: /.*/ }, a => Object.hasOwn(mocks, a.path) ? { path: a.path, namespace: "mock" } : undefined);
  b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path] }));
} }] });
const mod = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const get = query => mod.exports.GET(new NextRequest("https://example.test/api/admin/chat-logs?" + query));
assert.equal((await get("studentId=s")).status, 401);
for (const role of ["TEACHER", "STUDENT"]) {
  state.user = { id: "viewer", role };
  assert.equal((await get("studentId=s")).status, 403);
}
assert.equal(state.calls, 0);
state.user = { id: "admin", role: "ADMIN" };
assert.equal((await get("")).status, 400);
assert.equal((await get("studentId=s&teacherId=t")).status, 400);
assert.equal((await get("conversationId=missing")).status, 404);
assert.match(await (await get("studentId=s")).text(), /No chat conversations/);
state.conversations = [{ teacher: { name: "Teacher" }, student: { name: "Student" }, instrument: "Vocal", messages: [
  { body: "<script>unsafe</script> नमस्ते", createdAt: new Date("2026-12-06T00:00:00Z"), sender: { name: "Student", role: "STUDENT" }, fileName: "exercise.m4a", fileUrl: "https://example.test/audio" },
] }];
for (const [key, value] of [["studentId", "student"], ["teacherId", "teacher"], ["conversationId", "conversation"]]) {
  const response = await get(`${key}=${value}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-disposition"), "inline");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(response.headers.get("content-type"), /text\/plain/);
  const text = await response.text();
  assert.match(text, /05:30:00 IST/);
  assert.match(text, /नमस्ते/);
  assert.match(text, /exercise.m4a/);
  assert.deepEqual(state.args.where, { [key === "conversationId" ? "id" : key]: value });
  assert.equal(state.args.take, undefined);
  assert.equal(state.args.select.messages.take, undefined);
  assert.deepEqual(state.args.select.messages.orderBy, [{ createdAt: "asc" }, { id: "asc" }]);
}
state.fail = true;
assert.equal((await get("studentId=s")).status, 500);
console.log("PASS admin-only fresh transcripts, scoped queries, complete history, IST timestamps, attachments, inline response and error handling");

state.fail = false;
state.lesson = { id: "lesson", trackingCode: "L001", teacherId: "teacher", studentId: "student", teacher: { name: "Teacher", email: "teacher@example.test" }, student: { name: "Student", email: "student@example.test" }, startsAt: new Date("2026-12-06T00:00:00Z"), durationMinutes: 30, status: "COMPLETED", attendanceLogs: [], chatLogs: [{ id: "message", senderName: "Teacher", senderRole: "TEACHER", message: "Classroom message", timestamp: "2026-12-06T00:05:00Z" }] };
const lessonGet = query => mod.exports.getLessonChat(new NextRequest("https://example.test/api/lessons/lesson/chat?" + query), { params: Promise.resolve({ id: "lesson" }) });
let lessonResponse = await lessonGet("preview=1");
assert.equal(lessonResponse.status, 200);
assert.equal(lessonResponse.headers.get("content-disposition"), "inline");
assert.match(await lessonResponse.text(), /Classroom message/);
state.user = { id: "teacher", role: "TEACHER" };
lessonResponse = await lessonGet("preview=1");
assert.equal(lessonResponse.status, 200);
assert(!((await lessonResponse.text()).includes("student@example.test")));
state.user = { id: "outsider", role: "STUDENT" };
assert.equal((await lessonGet("preview=1")).status, 403);
state.user = null;
assert.equal((await lessonGet("preview=1")).status, 401);
console.log("PASS classroom text preview preserves authorization and teacher email privacy");
