import React from "react";
import { createRoot } from "react-dom/client";
import Applications from "../src/app/admin/teachers/applications/page";
import Application from "../src/app/admin/teachers/applications/[id]/page";

window.facultyFixture = { id: "legacy-example", name: "Varsha B", email: "applicant@example.test", phone: "+91 9999999999", gender: null, qualification: null, experience: null, english: null, setup: null, certificates: [], createdAt: new Date("2026-12-05T15:45:51Z"), legacySummary: "Varsha B applied for Gandharva online faculty (High School, 2-3 years exp). Contact: applicant@example.test, +91 9999999999." };
const root = createRoot(document.querySelector("main"));
const wait=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,30));}throw Error('Timed out: '+check);};
const checks=[];
const assert=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
document.addEventListener('click',async event=>{
  const link=event.target.closest('a');
  if(link?.getAttribute('href')==='/admin/teachers/applications/legacy-example'){
    event.preventDefault();root.render(await Application({params:Promise.resolve({id:'legacy-example'})}));
  }
});
(async()=>{
  root.render(await Applications({searchParams:Promise.resolve({})}));
  await wait(()=>document.querySelector('a[href="/admin/teachers/applications/legacy-example"]'));
  assert(document.querySelector('nav[aria-label="Faculty sections"]').textContent.includes('Job Applications'),'Teachers navigation exposes Job Applications');
  assert(document.body.textContent.includes('Varsha B'),'recovered application appears in the list');
  document.querySelector('a[href="/admin/teachers/applications/legacy-example"]').click();
  await wait(()=>document.querySelector('article'));
  assert(document.querySelector('h1').textContent==='Varsha B','View application opens the matching applicant');
  assert(document.body.textContent.includes('High School, 2-3 years exp'),'saved notification summary is readable');
  assert(document.body.textContent.includes('Not available in saved notification'),'missing legacy fields are disclosed');
  assert(document.querySelector('a[href="/admin/teachers/applications"]'),'details provide a return link to all applications');
  window.facultyApplicationsBrowserResult={checks};
})().catch(error=>{window.facultyApplicationsBrowserResult={error:error.stack};});
