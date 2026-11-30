import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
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
      if(query.where.startsAt){s.query=query;return s.lessons;}return [];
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

async function check(statuses, expectedDetail) {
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
  assert.ok(plainText.includes(`${statuses.length} ${statuses.length === 1 ? "session" : "sessions"}`), "Badge matches rendered rows");
  for (let i = 0; i < statuses.length; i++) assert.ok(plainText.includes(`Student ${i}`));
  assert.equal(state.resolvedFrom.toISOString(), state.query.where.startsAt.gte.toISOString(), "Resolve today before reading the schedule");
  assert.equal(state.query.where.startsAt.lt - state.query.where.startsAt.gte, 86400000);
  assert.ok(state.query.where.startsAt.gte.toISOString().endsWith("18:30:00.000Z"), "Full IST day starts at midnight");
}

await check(["COMPLETED", "COMPLETED", "COMPLETED", "RESCHEDULED", "SCHEDULED", "SCHEDULED", "SCHEDULED"], "3 scheduled · 3 complete · 1 rescheduled");
await check(["SCHEDULED", "RESCHEDULED", "COMPLETED", "CANCELLED"], "1 scheduled · 1 complete · 1 rescheduled · 1 cancelled");
await check(["RESCHEDULED"]);
await check([]);
console.log("PASS: seven-row regression, mixed statuses, one/zero sessions, KPI totals, and full IST-day query");
