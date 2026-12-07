export const MAX_TEACHER_PAYOUT_RUPEES = 21474836.47;

/** Validate before any enrollment/payment writes; all stored amounts are integer paise. */
export function teacherPayoutRupeesToMinor(value?: number | null): number | null {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > MAX_TEACHER_PAYOUT_RUPEES || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
    throw new Error("Teacher pay must be a valid non-negative amount with at most 2 decimal places.");
  }
  return Math.round(value * 100);
}
