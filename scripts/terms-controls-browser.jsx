import React from "react";
import { createRoot } from "react-dom/client";
import { StudentTermsAcceptance } from "../src/components/dashboard/StudentTermsAcceptance";
import { AdminTeachersManager } from "../src/app/admin/teachers/AdminTeachersManager";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const insist = (value, message) => { if (!value) throw Error(message); };
async function until(check, message) {
  for (let i = 0; i < 100; i++) { if (check()) return; await delay(50); }
  throw Error(message);
}
const button = text => [...document.querySelectorAll("button")].find(el => el.textContent.trim() === text);
const checkboxes = () => [...document.querySelectorAll('input[type="checkbox"]')];
const root = createRoot(document.querySelector("main"));
const teacher = {
  id: "teacher", userId: "teacher", name: "Demo Teacher", email: "teacher@example.test", timezone: "Asia/Kolkata",
  country: "India", createdAt: "2026-11-01T00:00:00Z", isActive: true, bio: "Music teacher", instruments: ["Piano"],
  expertInstruments: ["Piano"], moderateInstruments: [], languages: ["English"], yearsTeaching: 5, hourlyRate: 50000,
  payoutPerSession: 50000, isPublished: true, approvalStatus: "APPROVED", termsAcceptedAt: null, termsVersion: null,
  lessons: [], allottedStudents: [], courses: [], resources: [], trials: [], conversations: [], availabilitySlotsCount: 2,
};
async function run() {
  const checks = [];
  window.termsTest = { fail: false, accepted: false, consent: null };
  root.render(<AdminTeachersManager initialTeachers={[teacher]} />);
  await until(() => button("Terms & Conditions"), "Teacher terms tab missing");
  insist(!document.body.innerText.includes("Terms pending"), "Teacher directory/header still has pending terms badge");
  button("Terms & Conditions").click();
  await until(() => document.body.innerText.includes("Teacher Terms & Conditions"), "Teacher terms tab did not open");
  insist(document.body.innerText.includes("Terms pending"), "Pending teacher status missing inside tab");
  insist(checkboxes().length === 1 && checkboxes()[0].disabled, "Admin must not accept for a teacher");
  checks.push("Teacher terms status appears only inside dedicated read-only tab");

  root.render(<StudentTermsAcceptance key="first" acceptedAt={null} version="v1" />);
  await until(() => checkboxes().length === 3, "Real acknowledgement and consent checkboxes missing");
  insist(checkboxes().every(el => !el.checked), "Consent or acceptance is preselected");
  insist(!document.body.innerText.includes("☐"), "Text checkbox symbols remain");
  checkboxes()[1].click();
  await until(() => checkboxes()[1].checked, "Consent selection failed");
  checkboxes()[2].click();
  await until(() => checkboxes()[2].checked && !checkboxes()[1].checked, "Consent choices are not mutually exclusive");
  button("Save consent preference").click();
  await until(() => document.body.innerText.includes("Saved preference: Consent declined"), "Decline was not saved");
  insist(window.termsTest.consent === false && !window.termsTest.accepted, "Consent incorrectly accepts policy");
  checkboxes()[0].click();
  await until(() => checkboxes()[0].checked && checkboxes()[0].disabled, "Terms acceptance was not saved/locked");
  checkboxes()[1].click();
  await until(() => checkboxes()[1].checked, "Consent change failed");
  window.termsTest.fail = true;
  button("Save consent preference").click();
  await until(() => document.querySelector('[role="alert"]'), "Save failure not reported");
  insist(window.termsTest.consent === false, "Failed save changed stored preference");
  window.termsTest.fail = false;
  button("Save consent preference").click();
  await until(() => window.termsTest.consent === true, "Save retry failed");
  root.render(<StudentTermsAcceptance key="reload" acceptedAt="2026-12-06T06:00:00Z" version="v1" mediaConsent={true} mediaConsentUpdatedAt="2026-12-06T06:00:00Z" />);
  await until(() => checkboxes()[1]?.checked && button("Save consent preference")?.disabled, "Saved preference did not survive remount");
  checks.push("Consent has no default, choices exclude each other, saves independently, handles failures and restores saved state");
  window.termsBrowserResult = { checks };
}
run().catch(error => { window.termsBrowserResult = { error: error.message }; });
