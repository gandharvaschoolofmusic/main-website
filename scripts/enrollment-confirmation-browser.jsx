import React from "react";
import { createRoot } from "react-dom/client";
import { AdminTrialsManager } from "../src/app/admin/trials/AdminTrialsManager";

window.enrollmentTest = { calls: [], routes: [], fail: false };
const root = createRoot(document.querySelector("main"));
const trial = {
  id: "trial-test", customId: "TLTEST", studentId: "student-test", studentName: "Janhavi Ahire", studentEmail: "student@example.test",
  category: "VOCAL", instrument: "Hindustani Vocals", requestedStartsAt: "2026-12-06T05:00:00Z", formattedTime: "10:30 AM IST",
  preferredTimeSlot: "Morning", timezone: "Asia/Kolkata", ageGroup: "ADULT", status: "PENDING", isContacted: false, isConverted: false,
  createdAt: "2026-12-05T08:00:00Z",
};
const kpis = { newLeadsCount: 1, newLeadsToday: 0, contactedCount: 0, contactedPercent: 0, trialBookedCount: 0, trialCompleteCount: 0, convertedCount: 0, conversionPercent: 0 };
const wait = async (check) => { for (let i=0;i<120;i++) { if(check())return; await new Promise(resolve=>setTimeout(resolve,30)); } throw Error("Timed out: " + check); };
const checks=[];
const assert=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
const button = text => [...document.querySelectorAll("button")].find(b=>b.textContent.trim()===text);
async function render(key) {
  root.render(<AdminTrialsManager key={key} initialRequests={[trial]} teachers={[]} courses={[]} initialKpis={kpis}/>);
  await wait(()=>button("Convert"));
}
async function open() {
  button("Convert").focus(); button("Convert").click();
  await wait(()=>document.querySelector("dialog[open]"));
}
(async()=>{
  await render("cancel");
  await open();
  assert(document.querySelector("dialog").textContent.includes("Do you want to enroll Janhavi Ahire?"),"confirmation shows the selected student's name");
  assert(window.enrollmentTest.calls.length===0 && window.enrollmentTest.routes.length===0,"clicking Convert makes no write or navigation before confirmation");
  button("No").click(); await wait(()=>!document.querySelector("dialog"));
  assert(window.enrollmentTest.calls.length===0 && !!button("Convert"),"No leaves enrollment status unchanged");
  assert(document.activeElement===button("Convert"),"No restores keyboard focus");
  await open(); document.querySelector("dialog").dispatchEvent(new Event("cancel"));
  await wait(()=>!document.querySelector("dialog"));
  assert(window.enrollmentTest.calls.length===0,"Escape cancels without changing status");
  await open(); const yes=button("Yes");yes.click();yes.click();
  await wait(()=>window.enrollmentTest.routes.length===1);
  assert(window.enrollmentTest.calls.length===1 && window.enrollmentTest.calls[0].trialRequestId===trial.id,"Yes converts the correct trial exactly once, even on double-click");
  assert(window.enrollmentTest.routes[0].includes("studentId=student-test"),"successful conversion opens the correct student's enrollment");
  await render("failure");window.enrollmentTest.fail=true;
  await open();button("Yes").click();
  await wait(()=>document.body.innerText.includes("Simulated failure"));
  assert(window.enrollmentTest.routes.length===1 && !!button("Convert"),"failed conversion keeps the student unconverted and shows the error");
  await open();
  window.enrollmentConfirmationBrowserResult={checks};
})().catch(error=>{window.enrollmentConfirmationBrowserResult={error:error.stack};});
