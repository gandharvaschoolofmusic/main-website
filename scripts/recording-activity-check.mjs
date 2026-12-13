import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

const state = globalThis.recordingActivityTest = { role: "ADMIN", rows: new Map(), activities: new Map(), events: [], lessonWrites: [] };
state.db = {
  $queryRaw: async () => [],
  $transaction: async fn => {
    const activities = new Map(state.activities), rows = new Map(state.rows);
    try { return await fn(state.db); }
    catch (error) { state.activities=activities; state.rows=rows; throw error; }
  },
  lessonRecording: {
    findUnique: async ({ where }) => state.rows.get(where.id),
    findFirst: async ({where}) => [...state.rows.values()].find(r=>r.fileUrl===where.fileUrl && r.lessonId!==where.lessonId.not),
    deleteMany: async ({ where }) => {
      state.events.push("delete-row");
      for(const r of state.rows.values()) if (r.lessonId===where.lessonId && r.fileUrl===where.fileUrl) state.rows.delete(r.id);
    },
    findMany: async ({ where }) => [...state.rows.values()].filter(r => r.lessonId === where.lessonId).sort((a,b) => a.createdAt-b.createdAt),
  },
  lessonRecordingActivity: { upsert: async ({ create }) => {
    if (state.failArchive) throw Error("Archive failed");
    state.events.push("archive"); state.activities.set(create.id, create);
  } },
  lesson: { findFirst: async()=>null, update: async input => state.lessonWrites.push(input), updateMany: async input => state.lessonWrites.push(input) },
};
const mocks = {
  "@/lib/db": "export const db=globalThis.recordingActivityTest.db;",
  "@/lib/auth-helpers": "export const requireRole=async role=>{if(globalThis.recordingActivityTest.role!==role)throw Error('Forbidden');};",
  "@/lib/supabase-storage": `export const deleteRecordingObject=async url=>{
    const state=globalThis.recordingActivityTest;
    if(state.storageFail)throw Error('Storage failed');
    state.url=url;
    state.events.push('delete-media');
  };`,
  "@/lib/logger": "export const logger={warn:()=>{},error:()=>{}};",
  "next/cache": "export const revalidatePath=()=>{};export const revalidateTag=()=>{};export const updateTag=()=>{};",
  "@/lib/password": "export const hashPassword=()=>{};export const verifyPassword=()=>{};",
  "@/lib/totp": "export const generateBackupCodes=()=>{};export const verifyTotpCode=()=>{};",
  "@/lib/email": "export const sendLessonRescheduledEmails=()=>{};export const sendLessonCancelledNotificationEmails=()=>{};",
  "@/actions/notifications": "export const createNotification=()=>{};",
};
const result = await build({stdin:{contents:`export {deleteRecordingAdminAction} from './src/actions/admin';export * from './src/lib/recording-activity';`,resolveDir:process.cwd()},bundle:true,write:false,platform:"node",format:"cjs",packages:"external",plugins:[{name:"boundaries",setup(b){
  b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:"mock"}:undefined);
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js"}));
}}]});
const mod={exports:{}};
new Function("require","module","exports",result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const api=mod.exports;
const lesson={id:"lesson",groupRoomId:"group",teacherJoinedAt:new Date("2026-12-06T05:00:00Z"),teacherLeftAt:new Date("2026-12-06T06:00:00Z"),studentJoinedAt:new Date("2026-12-06T05:00:24Z"),studentLeftAt:new Date("2026-12-06T06:00:00Z"),attendanceLogs:[{existing:true}],chatLogs:[{message:"Existing message"}]};
const record={id:"part1",lessonId:lesson.id,lesson,fileId:"file1",fileUrl:"https://example.test/video",storageBackend:"SUPABASE",createdAt:new Date("2026-12-06T06:01:00Z"),durationSeconds:3593,teacherJoinedAt:null,teacherLeftAt:null,studentJoinedAt:null,studentLeftAt:null};
state.rows.set(record.id,record);
state.role="TEACHER";
assert.equal((await api.deleteRecordingAdminAction(record.id)).success,false);
assert.equal(state.events.length,0);
state.role="ADMIN";state.failArchive=true;
assert.equal((await api.deleteRecordingAdminAction(record.id)).success,false);
assert(state.rows.has(record.id));assert.equal(state.events.length,0);
state.failArchive=false;
state.storageFail=true;
assert.equal((await api.deleteRecordingAdminAction(record.id)).success,false);
assert(state.rows.has(record.id));assert.equal(state.activities.size,0);
state.storageFail=false;state.events=[];
assert.equal((await api.deleteRecordingAdminAction(record.id)).success,true);
assert.equal(state.url,record.fileUrl);
assert.deepEqual(state.events,["archive","delete-media","delete-row"]);
assert.equal(state.rows.size,0);assert.equal(state.activities.size,1);
const retained=api.formatRetainedRecordingActivity(state.activities.get(record.id),"Asia/Kolkata");
assert.equal(retained.teacherDurationSeconds,3600);assert.equal(retained.studentDurationSeconds,3576);assert.equal(retained.overlapDurationSeconds,3576);
assert.equal(retained.fileUrl,"");assert.equal(retained.fileId,null);assert(retained.isDeleted);
assert.equal(retained.teacherJoinedAt,lesson.teacherJoinedAt.toISOString());
assert.equal(retained.studentLeftAt,lesson.studentLeftAt.toISOString());
for(const write of state.lessonWrites){
 assert.deepEqual(Object.keys(write.data).sort(),["recordingDurationSeconds","recordingFileId","recordingUrl"]);
 assert.equal(write.data.recordingUrl,null);
}
assert.equal(lesson.chatLogs.length,1);assert.equal(lesson.attendanceLogs.length,1);
const disjoint=api.formatRetainedRecordingActivity(api.recordingActivitySnapshot({...record,teacherJoinedAt:new Date("2026-12-06T04:00:00Z"),teacherLeftAt:new Date("2026-12-06T04:30:00Z")},lesson),"Asia/Kolkata");
assert.equal(disjoint.overlapDurationSeconds,0);
state.rows.set("remaining",{...record,id:"remaining",durationSeconds:120,fileUrl:"remaining-url",createdAt:new Date("2026-12-06T07:00:00Z")});
state.rows.set("part2",{...record,id:"part2"});
await api.deleteRecordingAdminAction("part2");
assert.equal(state.rows.size,1);assert.equal(state.activities.size,2);
assert.equal(state.lessonWrites.at(-1).data.recordingUrl,"remaining-url");
assert.equal(state.lessonWrites.at(-1).data.recordingDurationSeconds,120);
state.rows.set("shared",{...record,id:"shared",lessonId:"other"});
state.rows.set("alias",{...record,id:"alias"});
state.rows.set("original",{...record,id:"original"});
state.events=[];
assert.equal((await api.deleteRecordingAdminAction("original")).success,true);
assert(!state.events.includes("delete-media"));
assert(state.rows.has("shared") && !state.rows.has("alias") && !state.rows.has("original"));
console.log("PASS admin-only deletion, archive-before-delete failure protection, persistent timestamps, zero overlap, last/multiple parts and unchanged lesson attendance/chat");
