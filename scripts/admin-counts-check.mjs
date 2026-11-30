import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const now = new Date();
const state = globalThis.adminCountsCheck = { userQueries: [], trialQuery: null, trials: [
  { status:'PENDING',isConverted:true,isContacted:false,createdAt:now },
  { status:'NOT_CONVERTED',isConverted:false,isContacted:false,createdAt:now },
  { status:'PENDING',isConverted:false,isContacted:false,createdAt:new Date(now.getTime()-60*86400000) },
  { status:'ALLOTTED',isConverted:false,isContacted:true,createdAt:now },
  { status:'COMPLETED',isConverted:false,isContacted:true,createdAt:now,followUpAt:new Date(now.getTime()-60000) },
] };
const mocks = {
  '@/lib/auth-helpers': `export const getCurrentUser=async()=>({id:'admin',role:'ADMIN'});`,
  '@/lib/teacher-conflicts': `export const getTeacherConflictLessonIds=async()=>[];`,
  '@/lib/attendance': `export const autoResolvePastLessons=async()=>0;`,
  '@/lib/db-resilience': `export const getResilientData=async(k,fn)=>fn();export const getLastKnownGood=()=>null;`,
  'next/cache': `export const unstable_cache=fn=>fn;`,
  '@/lib/db': `const s=globalThis.adminCountsCheck;
    const base={count:async()=>0,findMany:async()=>[],aggregate:async()=>({_sum:{},_count:{id:0}})};
    export const db=new Proxy({}, {get:(_,model)=>model==='user'?{...base,count:async q=>{s.userQueries.push(q);return q.where.role==='STUDENT'?(q.where.createdAt?1:2):0;}}:model==='trialRequest'?{...base,findMany:async q=>{s.trialQuery=q;return s.trials;}}:base});`,
};
const result=await build({stdin:{contents:`export {default as Page} from './src/app/admin/page';export {STUDENT_DIRECTORY_WHERE,isStudentConvertedOrEnrolled} from './src/lib/student-filters';export {isActiveTrialLead} from './src/lib/trial-lead-filters';`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',plugins:[{name:'mocks',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));}}]});
const mod={exports:{}};
new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
try {
  const {Page,STUDENT_DIRECTORY_WHERE,isStudentConvertedOrEnrolled,isActiveTrialLead}=mod.exports;
  const element=await Page();
  const queries=state.userQueries.filter(q=>q.where.role==='STUDENT');
  assert.equal(queries.length,2);
  for(const query of queries){assert.deepEqual(query.where.OR,STUDENT_DIRECTORY_WHERE.OR);assert.equal(query.where.isActive,true);}
  assert.equal(element.props.kpis.activeStudents,2);
  assert.equal(element.props.kpis.studentsGrowth,'+1 this month');
  assert.equal(state.trialQuery.where,undefined,'Active leads must not have a 30-day cutoff');
  assert.equal(element.props.kpis.pendingTrials,state.trials.filter(isActiveTrialLead).length);
  assert.equal(element.props.kpis.pendingTrials,3);
  assert.equal(element.props.kpis.pendingTrialsDetail,'2 need follow-up');
  assert.equal(element.props.funnelStages[0].count,4,'Funnel still uses its advertised 30-day window');
  for(const [student,expected] of [
    [{enrollments:[],trials:[]},false],
    [{enrollments:[{status:'CANCELLED'}],trials:[]},false],
    [{enrollments:[{status:'ACTIVE'},{status:'COMPLETED'}],trials:[]},true],
    [{enrollments:[],trials:[{isConverted:true}]},true],
    [{enrollments:[],trials:[{isConverted:false}]},false],
  ]) assert.equal(isStudentConvertedOrEnrolled(student),expected);
  console.log('PASS overview and directory share enrolled/converted eligibility; disabled accounts excluded from active KPI');
  console.log('PASS active trial KPI matches CRM, excludes converted/closed leads, includes older leads and limits follow-ups to active leads');
} finally { delete globalThis.adminCountsCheck; }
