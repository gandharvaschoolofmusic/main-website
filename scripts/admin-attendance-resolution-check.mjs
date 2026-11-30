import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
const source = await readFile('src/lib/attendance.ts', 'utf8');
const state = globalThis.attendanceResolutionCheck = { lessons: [], writes: [], moved: false };
const compiled = await transform(`
 const s=globalThis.attendanceResolutionCheck;
 const LessonStatus={SCHEDULED:'SCHEDULED',RESCHEDULED:'RESCHEDULED',COMPLETED:'COMPLETED',CANCELLED:'CANCELLED'};
 const db={lesson:{findMany:async query=>{s.query=query;return s.lessons;},updateMany:async query=>{s.writes.push(query);return {count:s.moved?0:1};}}};
 ${source.slice(source.indexOf('export async function autoResolvePastLessons'))}
`, { loader:'ts', format:'esm' });
const { autoResolvePastLessons } = await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'));
try {
  const earlier = new Date(Date.now()-7*3600000);
  const base = { id:'lesson', startsAt:earlier, durationMinutes:60, status:'SCHEDULED', attendanceLogs:[], teacherJoinedAt:null, studentJoinedAt:null, teacherLeftAt:null, studentLeftAt:null };
  state.lessons=[{...base, id:'attended', teacherJoinedAt:earlier, studentJoinedAt:earlier}, {...base,id:'absent'}, {...base,id:'rescheduled',status:'RESCHEDULED',teacherJoinedAt:earlier,studentJoinedAt:earlier}, {...base,id:'ongoing',startsAt:new Date(Date.now()-10*60000)}];
  const from = new Date('2026-11-29T18:30:00Z');
  assert.equal(await autoResolvePastLessons({startsAtFrom:from}),3);
  assert.equal(state.query.where.startsAt.gte,from);
  assert.deepEqual(state.query.orderBy,{startsAt:'asc'});
  assert.deepEqual(state.writes.map(w=>w.data.status),['COMPLETED','CANCELLED','COMPLETED']);
  assert.ok(state.writes.every(w=>w.where.startsAt===earlier && w.where.durationMinutes===60 && ['SCHEDULED','RESCHEDULED'].includes(w.where.status)));
  state.moved=true; state.lessons=[base]; assert.equal(await autoResolvePastLessons(),0);
  console.log('PASS today-scoped resolution, attendance-based completion, absent cancellation, ongoing-session protection and concurrent reschedule guards');
} finally { delete globalThis.attendanceResolutionCheck; }
