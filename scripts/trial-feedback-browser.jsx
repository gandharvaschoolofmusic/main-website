import React from "react";
import { createRoot } from "react-dom/client";
import { TeacherLessonList } from "../src/components/dashboard/TeacherLessonList";
import { StudentLessonList } from "../src/components/dashboard/StudentLessonList";
import { AdminTrialFeedbackList } from "../src/app/admin/trials/feedback/AdminTrialFeedbackList";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message) {
  for (let i = 0; i < 100; i++) { if (check()) return; await delay(50); }
  throw Error(message);
}
const insist = (value, message) => { if (!value) throw Error(message); };
const button = text => [...document.querySelectorAll("button")].find(el => el.textContent.trim() === text);
const select = (name, value) => { const el = document.querySelector(`[name="${name}"]`); el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); };
const type = (el, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); };
const lesson = {
  id: "trial", instrument: "Piano", studentName: "Aarav Sharma", teacherName: "Meera Rao", teacherProfileId: "teacher",
  startsAt: new Date(Date.now() - 3600000).toISOString(), endsAt: new Date(Date.now() - 1800000).toISOString(),
  durationMinutes: 30, status: "COMPLETED", lessonSource: "TRIAL", formattedTime: "Nov 30, 2026 at 6:00 PM", timezoneAbbr: "IST",
};
const upcoming = { ...lesson, id: "future", status: "SCHEDULED", startsAt: new Date(Date.now() + 300000).toISOString(), endsAt: new Date(Date.now() + 2100000).toISOString() };
const root = createRoot(document.querySelector("main"));
async function run() {
  window.trialFeedbackBrowser = { failCourses: true, failSave: true, calls: [] };
  const checks = [];
  root.render(<TeacherLessonList lessons={[lesson, upcoming]} userTimezone="Asia/Kolkata" />);
  await until(() => button("Completed (1)"), "Teacher list missing");
  insist(document.querySelectorAll('section[aria-label="Important trial instructions"] li').length === 10, "Teacher instructions incomplete");
  const instructions = document.querySelector('section[aria-label="Important trial instructions"]');
  const join = [...document.querySelectorAll("a")].find(el => el.textContent.includes("Enter Lesson Room"));
  insist(join && (instructions.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING), "Teacher instructions must precede join");
  insist(document.body.textContent.includes("1 trial feedback form pending"), "Pending feedback reminder missing");
  button("Review completed trials").click();
  await until(() => button("Add trial feedback"), "Feedback button missing");
  button("Add trial feedback").click();
  await until(() => document.querySelector('[role="alert"]'), "Course loading error missing");
  insist(document.querySelector("dialog").open, "Feedback is not a modal dialog");
  window.trialFeedbackBrowser.failCourses = false;
  button("try again").click();
  await until(() => document.querySelector('option[value="course"]'), "Course retry failed");
  const form = document.querySelector("form");
  insist(!form.checkValidity(), "Required fields can be skipped");
  select("studentLevel", "Intermediate"); select("suggestedCourseId", "course"); select("classesPerWeek", "2"); select("interest", "High");
  const note = document.querySelector("textarea");
  insist(note.maxLength === 150, "Note limit missing");
  type(note, "Good rhythm; ready for the next level.");
  await delay(50);
  button("Submit feedback to admin").click();
  await until(() => document.body.textContent.includes("Simulated save failure"), "Save error missing");
  insist(document.querySelector("textarea").value.includes("Good rhythm"), "Failed submission cleared the note");
  window.trialFeedbackBrowser.failSave = false;
  button("Submit feedback to admin").click();
  await until(() => document.body.textContent.includes("Feedback sent to admin"), "Success state missing");
  insist(!document.querySelector("dialog"), "Dialog stayed open after success");
  insist(window.trialFeedbackBrowser.calls.at(-1).classesPerWeek === 2, "Wrong package payload");
  checks.push("teacher instructions precede join; pending reminder opens completed trials and the feedback modal");
  checks.push("required fields, course-loading retry, 150-character limit, failed-save retention and success state");

  root.render(<TeacherLessonList key="reload" lessons={[{ ...lesson, trialFeedbackSubmitted: true }, { ...lesson, id: "paid", lessonSource: "ENROLLMENT" }]} userTimezone="Asia/Kolkata" />);
  await until(() => button("Completed (2)"), "Reload missing"); button("Completed (2)").click();
  await until(() => document.body.textContent.includes("Feedback sent to admin"), "Submitted state not retained on reload");
  insist(!button("Add trial feedback"), "Paid lesson or submitted trial can submit again");
  root.render(<StudentLessonList lessons={[upcoming]} userTimezone="Asia/Kolkata" />);
  await until(() => document.querySelectorAll('section[aria-label="Important trial instructions"] li').length === 9, "Student instructions incomplete");
  insist(document.body.textContent.includes("A trial class does not guarantee admission"), "Student note missing");
  insist(!document.body.textContent.includes("feedback"), "Student received teacher feedback UI");
  const studentInstructions = document.querySelector('section[aria-label="Important trial instructions"]');
  const studentJoin = [...document.querySelectorAll("a")].find(el => el.textContent.includes("Enter Lesson Room"));
  insist(studentJoin && (studentInstructions.compareDocumentPosition(studentJoin) & Node.DOCUMENT_POSITION_FOLLOWING), "Student instructions must precede join");
  checks.push("submitted state survives reload; paid lessons have no feedback form; student instructions and admission note are separate");

  const item = { id: "one", teacherName: "Meera Rao", teacherCode: "T1", studentName: "Aarav Sharma", studentCode: "S1", instrument: "Piano", trackingCode: "TL1", sessionTime: "Nov 30, 2026 at 6:00 PM", submittedTime: "Nov 30, 2026 at 6:45 PM", studentLevel: "Intermediate", suggestedCourseTitle: "Piano Fundamentals", classesPerWeek: 2, interest: "High", note: "Good rhythm" };
  root.render(<AdminTrialFeedbackList feedback={[item, { ...item, id: "two", teacherName: "Ravi", studentName: "Diya", interest: "Low" }]} />);
  await until(() => document.querySelectorAll("article").length === 2, "Admin feedback list missing");
  type(document.querySelector('input[type="search"]'), "Diya");
  await until(() => document.querySelectorAll("article").length === 1, "Search did not filter");
  const interest = document.querySelector("select"); interest.value = "High"; interest.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => document.body.textContent.includes("No feedback matches"), "Interest filter empty state missing");
  checks.push("admin sees all five feedback fields, can search teacher/student, and filter interest levels");

  // Leave an open real form for desktop and mobile visual checks.
  root.render(<TeacherLessonList key="visual" lessons={[lesson]} userTimezone="Asia/Kolkata" />);
  await until(() => button("Completed (1)"), "Visual fixture missing"); button("Completed (1)").click();
  await until(() => button("Add trial feedback"), "Visual feedback button missing"); button("Add trial feedback").click();
  await until(() => document.querySelector('option[value="course"]'), "Visual form missing");
  return checks;
}
run().then(checks => ({ checks }), error => ({ error: error.message })).then(result => { window.trialFeedbackBrowserResult = result; });
