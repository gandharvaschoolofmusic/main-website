import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/payout-readiness.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { getPayoutPeriod, getPayoutReadiness } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
const now = new Date('2026-12-06T18:30:00Z'); // Monday midnight IST.
const period = getPayoutPeriod(now);
assert.equal(period.start.toISOString(), '2026-11-29T18:30:00.000Z');
assert.equal(period.endExclusive.toISOString(), now.toISOString());
assert.equal(period.label, '30 Nov 2026 – 06 Dec 2026 · IST');
assert.equal(getPayoutPeriod(new Date('2026-12-13T18:30:00Z')).label, '07 Dec 2026 – 13 Dec 2026 · IST');
assert.equal(getPayoutPeriod(new Date('2027-01-03T18:30:00Z')).label, '28 Dec 2026 – 03 Jan 2027 · IST');

const lesson = {
  startsAt: '2026-12-01T06:00:00Z', status: 'COMPLETED', lessonSource: 'ENROLLMENT',
  enrollmentId: 'enrollment-1', trialRequest: null, teacherId: 'teacher-1', payoutStatus: 'UNPAID',
  payoutAmountMinor: 45025, teacherProfile: { upiId: 'teacher@ybl', payoutDayRate: 30000 },
  enrollment: { customTeacherPayoutMinor: 80000 },
};
const fixtures = [
  lesson, // Snapshot wins over changed enrollment/teacher rates.
  { ...lesson, teacherId: 'teacher-2', payoutAmountMinor: null, teacherProfile: { upiId: ' ' } }, // custom rate, missing UPI
  { ...lesson, payoutStatus: 'PAID' },
  { ...lesson, payoutAmountMinor: 0 },
  { ...lesson, lessonSource: 'TRIAL' },
  { ...lesson, trialRequest: { id: 'legacy-trial' } },
  { ...lesson, enrollmentId: null },
  { ...lesson, status: 'SCHEDULED' },
  { ...lesson, startsAt: '2026-11-29T18:29:59Z' },
  { ...lesson, startsAt: now },
];
const summary = getPayoutReadiness(fixtures, now);
assert.equal(summary.pendingMinor, 125025);
assert.equal(summary.ready, 1);
assert.equal(summary.missingUpi, 1);
assert.equal(summary.pendingTeachers, 2);
assert.equal(summary.paid, 1);
assert.equal(summary.readinessPct, 50);
const paid = getPayoutReadiness(fixtures.map(l => ({ ...l, payoutStatus: 'PAID' })), now);
assert.equal(paid.pendingMinor, 0);
assert.equal(paid.readinessPct, 0);
assert.equal(paid.ready, 0);
const upiAdded = getPayoutReadiness(fixtures.map(l => ({ ...l, teacherProfile: { ...l.teacherProfile, upiId: 'saved@ybl' } })), now);
assert.equal(upiAdded.readinessPct, 100);
assert.equal(upiAdded.missingUpi, 0);
assert.equal(getPayoutReadiness([], now).readinessPct, 0);
assert.equal(getPayoutReadiness([{ ...lesson, payoutAmountMinor: null, enrollment: null }], now).pendingMinor, 30000);
assert.equal(getPayoutReadiness([{ ...lesson, payoutAmountMinor: null, enrollment: { customTeacherPayoutMinor: 0 } }], now).pendingMinor, 0);
assert.equal(getPayoutReadiness([{ ...lesson, startsAt: period.start }], now).ready, 1);
assert.equal(getPayoutReadiness([{ ...lesson, startsAt: new Date(now.getTime() - 1) }], now).ready, 1);
console.log('PASS payout period rollover, IST/year boundaries, snapshots/custom rates, trial exclusion, paid/unpaid updates, missing UPI and empty periods');
