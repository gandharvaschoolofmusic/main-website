import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

const bundle = await build({
  stdin: { contents: `export * from './src/lib/recording-parts'; export * from './src/lib/supabase-storage';`, resolveDir: process.cwd() },
  platform: "node", format: "cjs", bundle: true, packages: "external", write: false,
});
const mod = { exports: {} };
new Function("require","module","exports",bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const { deleteRecordingObject, recordingParts, recordingSummary } = mod.exports;
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  LIVEKIT_S3_ENDPOINT: "https://project.storage.supabase.co/storage/v1/s3",
  LIVEKIT_S3_BUCKET: "recordings", LIVEKIT_S3_REGION: "test", LIVEKIT_S3_KEY_ID: "test", LIVEKIT_S3_SECRET: "test",
});
const url="https://project.supabase.co/storage/v1/object/public/recordings/folder/file%201.mp4";
const calls=[];
let status=204, head=404;
globalThis.fetch=async request=>{
  calls.push([request.method,new URL(request.url).pathname]);
  return new Response(null,{status:request.method==="DELETE"?status:head});
};
for (const bad of [url.replace("project.","another."),url.replace("/recordings/","/resources/"),url.replace("file%201.mp4","EG_job"),url.replace("folder/","folder%2F..%2F")]) {
  await assert.rejects(deleteRecordingObject(bad));
}
assert.equal(calls.length,0);
await deleteRecordingObject(url);
const object="/storage/v1/s3/recordings/folder/file%201.mp4";
assert.deepEqual(calls,[["DELETE",object],["HEAD",object]]);
head=200;
await assert.rejects(deleteRecordingObject(url));
status=403;
await assert.rejects(deleteRecordingObject(url));
console.log("PASS deletes the full encoded object key, rejects unrelated objects, failed deletes and still-present files");
const part={id:"a",lessonId:"lesson",storageBackend:"LIVEKIT_EGRESS",fileId:"EG_first",fileUrl:url,
  createdAt:new Date("2026-12-13T03:02:44.794Z"),durationSeconds:2236,fileName:"Class_Recorded-20261213T022509098Z.mp4"};
const copy={...part,id:"b",fileId:"EG_second",fileUrl:url+"b",createdAt:new Date("2026-12-13T03:02:44.817Z"),fileName:"Class_Recorded-20261213T022509693Z.mp4"};
const later={...copy,id:"c",fileId:"EG_part",fileUrl:url+"c",fileName:"Class_Recorded-20261213T030412777Z.mp4",createdAt:new Date("2026-12-13T03:42:00Z")};
const parts=[part,copy,later];
assert.equal(recordingParts(parts).length,2);
assert.equal(recordingParts(JSON.parse(JSON.stringify(parts))).length,2,"Student cache serializes dates");
assert.deepEqual(recordingParts(parts)[0].copies,[copy]);
assert.equal(recordingSummary(parts).recordingDurationSeconds,4472);
assert.equal(recordingSummary(parts).recordingFileId,later.fileId);
assert.equal(recordingParts([part,{...copy,fileUrl:url}])[0].copies.length,0);
assert.equal(recordingParts([part,{...copy,lessonId:"different"}]).length,2);
assert.equal(recordingParts([part,{...copy,storageBackend:"DATABASE"}]).length,2);
console.log("PASS same-file aliases and parallel jobs count once, legitimate later parts and unrelated lessons stay separate");
