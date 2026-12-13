import { formatInTimeZone } from "date-fns-tz";
import { isValidTimezone, projectTeacherSlotToUtc } from "./timezone";

export const futureTrialMessage = "Please choose a valid trial time after the current time.";

export function trialMinute(slot: string) {
  const match = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.exec(slot);
  if (!match) return NaN;
  return ((Number(match[1]) % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(match[2]);
}

export function parseDateTimeToUTC(day: string, slot: string, zone: string) {
  const minute = trialMinute(slot);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(minute) || !isValidTimezone(zone)) return null;
  const instant = projectTeacherSlotToUtc(day, minute, zone);
  if (!Number.isFinite(instant.getTime())) return null;
  // Reject nonexistent local times, including the skipped hour when clocks advance.
  const wall = formatInTimeZone(instant, zone, "yyyy-MM-dd HH:mm");
  if (wall !== day + " " + slot24(minute)) return null;
  return instant;
}

function slot24(minute: number) {
  return String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
}

export function trialSlotLabel(minute: number) {
  const hour = Math.floor(minute / 60);
  return `${hour % 12 || 12}:${slot24(minute).slice(-2)} ${hour < 12 ? "AM" : "PM"}`;
}

export function trialDaySlots(day: string, zone: string) {
  const midnight = projectTeacherSlotToUtc(day, 0, zone).getTime();
  const last = projectTeacherSlotToUtc(day, 1435, zone).getTime();
  const regularDay = last - midnight === 1435 * 60000;
  const slots = [];
  for (let minute = 0; minute < 1440; minute += 5) {
    const instant = regularDay ? midnight + minute * 60000 : parseDateTimeToUTC(day, trialSlotLabel(minute), zone)?.getTime();
    if (instant != null && Number.isFinite(instant)) slots.push({ minute, instant });
  }
  return slots;
}
