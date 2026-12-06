import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

const state = globalThis.facultyApplicationTest = { events: [], role: "ADMIN", failSave: false, failDelivery: false, applications: [] };
const mocks = {
  "@/lib/db": `const s=globalThis.facultyApplicationTest;export const db={facultyJobApplication:{
    create:async({data})=>{s.events.push('save');if(s.failSave)throw Error('offline');s.saved=data;return {id:'application-123'};},
    count:async args=>{s.events.push('count');s.countArgs=args;return s.count??s.applications.length;},
    findMany:async args=>{s.events.push('list');s.listArgs=args;return s.applications;},
    findUnique:async({where})=>{s.events.push('detail');return s.applications.find(a=>a.id===where.id)||null;}
  }};`,
  "@/lib/auth-helpers": "export const requireRole=async role=>{if(globalThis.facultyApplicationTest.role!==role)throw Error('Forbidden');return {id:'admin'};};export const requireUser=async()=>({id:'admin'});",
  "@/lib/auth": "export const auth=async()=>null;",
  "@/actions/notifications": "export const notifyAdmins=async data=>{const s=globalThis.facultyApplicationTest;s.events.push('notification');s.notification=data;if(s.failDelivery)throw Error('offline');};",
  "@/lib/email": "export const sendMail=async data=>{const s=globalThis.facultyApplicationTest;s.events.push('email');s.email=data;if(s.failDelivery)throw Error('offline');};",
  "@/lib/logger": "export const logger={info:()=>{},warn:()=>{},error:()=>{}};",
  "next/cache": "export const revalidatePath=()=>{};",
  "next/navigation": "export const notFound=()=>{throw Error('Not found')};",
  "next/link": "import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}",
};
const bundled = await build({ stdin: { contents: `export {submitTeacherJobApplicationAction as submit} from './src/actions/teacher';export {default as list} from './src/app/admin/teachers/applications/page';export {default as detail} from './src/app/admin/teachers/applications/[id]/page';`, resolveDir: process.cwd() }, bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic", plugins: [{ name: "boundaries", setup(b) {
  b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:"mock"}:undefined);
  b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],resolveDir:process.cwd()}));
} }] });
const mod={exports:{}};
new Function("require","module","exports",bundled.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const api=mod.exports;
const input={name:" Varsha B ",phone:" +91 9999999999 ",mail:" applicant@example.test ",gender:"Female",qualification:"High School",experience:"2–3 years",english:"Fluent",certificate:["Music diploma"],setup:"<script>unsafe</script>"};
const oldFetch=globalThis.fetch;
globalThis.fetch=async()=>{state.events.push('sheet');if(state.failDelivery)throw Error('offline');return new Response('ok');};
try {
  assert.equal((await api.submit({...input,mail:'bad'})).success,false);
  assert.equal((await api.submit({...input,certificate:'bad'})).success,false);
  assert.deepEqual(state.events,[]);
  state.failSave=true;
  assert.equal((await api.submit(input)).success,false);
  assert.deepEqual(state.events,['save']);
  state.failSave=false;state.events=[];
  assert.equal((await api.submit(input)).success,true);
  assert.deepEqual(state.events,['save','notification','email','sheet']);
  assert.equal(state.saved.name,'Varsha B');assert.equal(state.saved.email,'applicant@example.test');
  assert.deepEqual(state.saved.certificates,['Music diploma']);
  assert.equal(state.notification.link,'/admin/teachers/applications/application-123');
  assert(!state.email.html.includes('<script>'));assert(state.email.html.includes('&lt;script&gt;'));
  state.failDelivery=true;state.events=[];
  assert.equal((await api.submit(input)).success,true);
  assert.equal(state.events[0],'save');
  console.log('PASS form validation, save-before-notify, durable success despite delivery failures, exact detail links and escaped email content');

  state.applications=[{...state.saved,id:'application-123',createdAt:new Date('2026-12-05T15:45:51.241Z'),legacySummary:null}];
  for(const role of ['STUDENT','TEACHER',null]){
    state.role=role;state.events=[];
    await assert.rejects(api.list({searchParams:Promise.resolve({})}),/Forbidden/);
    await assert.rejects(api.detail({params:Promise.resolve({id:'application-123'})}),/Forbidden/);
    assert.deepEqual(state.events,[]);
  }
  state.role='ADMIN';
  const html=renderToStaticMarkup(await api.list({searchParams:Promise.resolve({q:'Varsha'})}));
  assert(html.includes('Varsha B'));assert(html.includes('/admin/teachers/applications/application-123'));
  assert.equal(state.countArgs.where.OR[0].name.contains,'Varsha');
  assert.equal(state.listArgs.take,30);
  state.count=61;
  const paged=renderToStaticMarkup(await api.list({searchParams:Promise.resolve({page:'999'})}));
  assert.equal(state.listArgs.skip,60);assert(paged.includes('Page 3 of 3'));
  let detail=renderToStaticMarkup(await api.detail({params:Promise.resolve({id:'application-123'})}));
  assert(detail.includes('Music diploma'));assert(detail.includes('&lt;script&gt;'));
  state.applications[0].legacySummary='Varsha B applied for Gandharva online faculty (High School, 2-3 years exp).';
  state.applications[0].english=null;
  detail=renderToStaticMarkup(await api.detail({params:Promise.resolve({id:'application-123'})}));
  assert(detail.includes('Earlier application'));assert(detail.includes('Not available in saved notification'));
  await assert.rejects(api.detail({params:Promise.resolve({id:'missing'})}),/Not found/);
  console.log('PASS admin-only list/detail access, search, pagination, saved details, legacy disclosure and missing application handling');
}finally{globalThis.fetch=oldFetch;}
