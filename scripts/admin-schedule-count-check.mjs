import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { cloneElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const state = globalThis.adminScheduleCountCheck = { lessons: [], query: null };
const mocks = {
  "@/lib/attendance": `export const autoResolvePastLessons=async options=>{globalThis.adminScheduleCountCheck.resolvedFrom=options.startsAtFrom;return 0;};`,
  "next/navigation": `export const useRouter=()=>({refresh:()=>{}}); export const redirect=()=>{throw Error("redirect");};`,
  "@/lib/auth-helpers": `export const getCurrentUser=async()=>({id:'admin',role:'ADMIN'});`,
  "@/lib/teacher-conflicts": `export const getTeacherConflictLessonIds=async()=>[];`,
  "@/lib/db-resilience": `export const getResilientData=async(key,fn)=>fn();export const getLastKnownGood=()=>null;`,
  "next/cache": `export const unstable_cache=fn=>fn;`,
  "@/lib/db": `const s=globalThis.adminScheduleCountCheck;
    const model={count:async()=>1,findMany:async()=>[],aggregate:async()=>({_sum:{},_count:{id:0}})};
    export const db=new Proxy({}, {get:(_,name)=>name==='lesson'?{...model,findMany:async query=>{
      if(query.where.startsAt && query.include?.student){s.query=query;return s.lessons;}return [];
    }}:model});`,
};
const bundle = await build({
  stdin: { contents: `export {default as Page} from './src/app/admin/page';`, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
  plugins: [{ name: "mock-dependencies", setup(build) {
    build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "mock" } : null);
    build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: mocks[args.path], loader: "js" }));
  } }],
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);

async function check(statuses, expectedDetail, expectedLive) {
  state.lessons = statuses.map((status, i) => ({
    id: `lesson-${i}`, status, startsAt: new Date(), durationMinutes: 60,
    instrument: "Piano", teacher: { name: "Teacher" }, student: { name: `Student ${i}` },
  }));
  const element = await mod.exports.Page();
  assert.equal(element.props.scheduleList.length, statuses.length);
  assert.equal(element.props.kpis.todayClasses, statuses.length, "KPI includes every listed session");
  if (expectedDetail) assert.equal(element.props.kpis.todayClassesDetail, expectedDetail);
  const html = renderToStaticMarkup(element);
  const plainText = html.replace(/<[^>]+>/g, "");
  const inProgress = (plainText.match(/In progress/g) || []).length;
  assert.equal(inProgress,expectedLive);
  assert.ok(plainText.includes(`Live classes${expectedLive}` + (expectedLive ? `${expectedLive} active now` : "No classes in progress")));
  assert.ok(plainText.includes(`${statuses.length} ${statuses.length === 1 ? "session" : "sessions"}`), "Badge matches rendered rows");
  for (let i = 0; i < statuses.length; i++) assert.ok(plainText.includes(`Student ${i}`));
  assert.equal(state.resolvedFrom.toISOString(), state.query.where.startsAt.gte.toISOString(), "Resolve today before reading the schedule");
  assert.equal(state.query.where.startsAt.lt - state.query.where.startsAt.gte, 86400000);
  assert.ok(state.query.where.startsAt.gte.toISOString().endsWith("18:30:00.000Z"), "Full IST day starts at midnight");
}

await check(["COMPLETED", "COMPLETED", "COMPLETED", "RESCHEDULED", "SCHEDULED", "SCHEDULED", "SCHEDULED"], "3 scheduled · 3 complete · 1 rescheduled",4);
await check(["SCHEDULED", "RESCHEDULED", "COMPLETED", "CANCELLED"], "1 scheduled · 1 complete · 1 rescheduled · 1 cancelled",2);
await check(["RESCHEDULED"],null,1);
await check([],null,0);

// Replay the same cached schedule across the two 06:00 IST starts and their different end times.
const first = Date.parse("2026-12-14T00:30:00Z");
state.lessons = [
  ["COMPLETED",-35,30],["SCHEDULED",0,30],["RESCHEDULED",0,120],["SCHEDULED",240,60],["SCHEDULED",810,60],
].map(([status,offset,durationMinutes],i)=>({id:String(i),status,startsAt:new Date(first+offset*60000),durationMinutes}));
const page=await mod.exports.Page();
for(const [minute,live] of [[-1,0],[0,2],[29,2],[30,1],[95,1],[120,0],[240,1]]){
  const text=renderToStaticMarkup(cloneElement(page,{initialServerTime:first+minute*60000})).replace(/<[^>]+>/g,"");
  assert.equal((text.match(/In progress/g)||[]).length,live);
  assert.ok(text.includes(`Live classes${live}`),`Card disagrees with the schedule at minute ${minute}`);
}
console.log("PASS live card follows simultaneous starts, rescheduled sessions, exact end times and sessions longer than 90 minutes");
console.log("PASS: seven-row regression, mixed statuses, one/zero sessions, KPI totals, and full IST-day query");
