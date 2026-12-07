import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const state = globalThis.teacherPayTest = { cacheEvents: [], role: 'ADMIN', writes: [], lessons: [], enrollment: null };
const course = { id: 'course', title: 'Vocals', slug: 'vocals', instrument: 'Vocals', sessionCount: 24, priceMinorUnits: 1860000 };
const student = { id: 'student', name: 'Student', email: 'student@example.test', timezone: 'Asia/Kolkata' };
const teacher = { id: 'teacher', name: 'Teacher', role: 'TEACHER', timezone: 'Asia/Kolkata', teacherProfile: { id: 'profile', payoutDayRate: 30000, payoutNightRate: 50000 } };
state.db = {
  user: { findUnique: async ({where}) => where.id === 'teacher' ? teacher : student },
  course: { findUnique: async () => course },
  enrollment: {
    create: async ({data}) => { state.writes.push('enrollment'); return state.enrollment = { id: 'enrollment', ...data, course, student, payments: [], startedAt: new Date() }; },
    findUnique: async () => state.enrollment,
    update: async ({data}) => { state.writes.push('enrollment-update'); return Object.assign(state.enrollment, data); },
  },
  payment: { create: async ({data}) => { state.writes.push('payment'); return { id: 'payment', ...data }; } },
  courseEnrollmentRequest: { updateMany: async () => ({count: 0}) },
  lesson: {
    create: async ({data}) => { state.writes.push('lesson'); const lesson = { id: `lesson-${state.lessons.length}`, ...data, payoutStatus: 'UNPAID', teacher, student, teacherProfile: teacher.teacherProfile, enrollment: state.enrollment }; state.lessons.push(lesson); return lesson; },
    findUnique: async ({where}) => state.lessons.find(l => l.id === where.id),
    update: async ({where,data}) => { state.writes.push('lesson-update'); return Object.assign(state.lessons.find(l => l.id === where.id), data); },
  },
  $transaction: async fn => fn(state.db),
};
const mocks = {
  '@/lib/db': 'export const db=globalThis.teacherPayTest.db;',
  '@/lib/auth-helpers': `export const requireRole=async role=>{if(globalThis.teacherPayTest.role!==role)throw Error('Forbidden');return {id:'admin',timezone:'Asia/Kolkata'};};`,
  '@/lib/logger': 'export const logger={info(){},error(){},warn(){}};',
  'next/cache': 'export const revalidatePath=p=>globalThis.teacherPayTest.cacheEvents.push(p);export const revalidateTag=()=>{};export const updateTag=t=>globalThis.teacherPayTest.cacheEvents.push(t);',
  '@/lib/db-resilience': 'export const invalidateLastKnownGood=k=>globalThis.teacherPayTest.cacheEvents.push(`clear:${k}`);',
  '@/actions/notifications': 'export const createNotification=async()=>{};',
  '@/lib/email': 'export const sendLessonRescheduledEmails=async()=>{};export const sendLessonCancelledNotificationEmails=async()=>{};',
  '@/lib/lesson-tracking': `export const generateUniqueLessonTrackingCode=async()=>'tracking';export const getLessonTrackingId=l=>l.id;`,
  '@/lib/id-generator': `export const generateNextStudentId=async()=>'';export const generateNextTrialId=async()=>'';export const generateNextPaymentReceiptId=async()=>'PAYID001';`,
};
const bundle = await build({ stdin: { contents: `export {markLessonPayoutAction as markPayout, adminApproveAndAllotCourseAction as allot, scheduleEnrollmentLessonAction as schedule, bulkScheduleEnrollmentLessonsAction as bulk, adminRecordEnrollmentPaymentAction as installment, rescheduleEnrollmentLessonAction as reschedule, reassignEnrollmentLessonTeacherAction as reassign} from './src/actions/admin';export {calculateLessonPayoutMinor as calculate} from './src/lib/teacher-payout';export {teacherPayoutRupeesToMinor as parse} from './src/lib/custom-teacher-payout';`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'test-boundaries', setup(b) {
  b.onResolve({filter: /.*/}, a => Object.hasOwn(mocks, a.path) ? {path:a.path,namespace:'mock'} : undefined);
  b.onLoad({filter: /.*/,namespace:'mock'}, a => ({contents:mocks[a.path],resolveDir:process.cwd()}));
} }] });
const mod = {exports:{}};
new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const api = mod.exports;
const day = '2027-01-04T04:30:00Z', night = '2027-01-04T17:30:00Z';
const input = { studentId:'student',courseId:'course',teacherId:'teacher',feeRupees:18600,paidRupees:18600,slots:[{startsAt:day,durationMinutes:60},{startsAt:night,durationMinutes:60}] };
for (const invalid of [-1, NaN, Infinity, 21474837, 1.123, '450']) {
  const before = state.writes.length;
  assert.equal((await api.allot({...input,teacherPayoutRupees:invalid})).success,false);
  assert.equal(state.writes.length,before);
}
state.role='TEACHER'; assert.equal((await api.allot({...input,teacherPayoutRupees:450})).success,false); assert.equal(state.writes.length,0); state.role='ADMIN';
console.log('PASS invalid amounts and non-admin callers cannot write enrollment, payment or lessons');
for (const rate of [450.25,0,null]) {
  state.lessons=[];
  const result=await api.allot({...input,teacherPayoutRupees:rate});
  assert.equal(result.success,true,result.error);
  assert.equal(state.enrollment.customTeacherPayoutMinor,rate===null?null:Math.round(rate*100));
  assert.deepEqual(state.lessons.map(l=>l.payoutAmountMinor),rate===null?[30000,50000]:[rate*100,rate*100]);
  assert.deepEqual(result.data.newLessons.map(l=>l.payoutAmountMinor),state.lessons.map(l=>l.payoutAmountMinor));
  assert.equal(state.enrollment.customFeeMinorUnits,1860000);
}
assert.equal(api.calculate(day,teacher.teacherProfile,'TRIAL',45000),0);
console.log('PASS decimal/zero/default rates, persisted and returned snapshots, unchanged student fee and unpaid trials');
state.lessons=[];
assert.equal((await api.allot({...input,slots:undefined,teacherPayoutRupees:425.5})).success,true);
assert.equal(state.lessons.length,0);
assert.equal((await api.schedule({enrollmentId:'enrollment',startsAt:night})).success,true);
assert.equal((await api.bulk({enrollmentId:'enrollment',slots:[{startsAt:day}]})).success,true);
const installment = await api.installment({enrollmentId:'enrollment',amountRupees:775,slots:[{startsAt:night}]});
assert.equal(installment.success,true,installment.error);
assert(state.lessons.every(l=>l.payoutAmountMinor===42550));
assert.equal(installment.data.newLessons[0].payoutAmountMinor,42550);
let lesson=state.lessons[0];
const rescheduled=await api.reschedule({lessonId:lesson.id,startsAt:day});
assert.equal(rescheduled.success,true,rescheduled.error); assert.equal(lesson.payoutAmountMinor,42550);
assert.equal((await api.reassign({lessonId:lesson.id,teacherId:'teacher'})).data.payoutAmountMinor,42550);
lesson.payoutStatus='PAID'; lesson.payoutAmountMinor=42000;
assert.equal((await api.reschedule({lessonId:lesson.id,startsAt:night})).success,true); assert.equal(lesson.payoutAmountMinor,42000);
assert.equal((await api.reassign({lessonId:lesson.id,teacherId:'teacher'})).success,false);
assert.equal(teacher.teacherProfile.payoutDayRate,30000); assert.equal(teacher.teacherProfile.payoutNightRate,50000);
console.log('PASS allot without schedule, later single/bulk/installment scheduling, rescheduling, reassignment and paid snapshot protection');

for (const status of ['PAID', 'UNPAID']) {
  state.cacheEvents = [];
  const response = await api.markPayout({ lessonId: lesson.id, status });
  assert.equal(response.success, true, response.error);
  assert.equal(lesson.payoutStatus, status);
  for (const key of ['admin-overview', '/admin', '/admin/teacher-payments', 'clear:admin-overview', 'clear:admin-teacher-payments']) {
    assert(state.cacheEvents.includes(key), `Missing payout cache invalidation: ${key}`);
  }
}
console.log('PASS paid and unpaid transitions invalidate overview and ledger caches');
