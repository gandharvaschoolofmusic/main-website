import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const state=globalThis.studentTermsTest={user:{id:'student',role:'STUDENT'},saved:{studentTermsAcceptedAt:null},writes:0};
const mocks={
  '@/lib/auth-helpers':"export const requireRole=async role=>{const u=globalThis.studentTermsTest.user;if(!u||u.role!==role)throw Error('Forbidden');return u;};",
  'next/cache':'export const revalidatePath=()=>{};export const updateTag=()=>{};',
  '@/lib/db':`const s=globalThis.studentTermsTest;export const db={user:{
    update:async({where,data})=>{if(where.id!=='student'||where.role!=='STUDENT')throw Error('Wrong user');s.writes++;Object.assign(s.saved,data);return s.saved;},
    updateMany:async({where,data})=>{if(where.id!=='student'||where.role!=='STUDENT'||where.studentTermsAcceptedAt!==null)throw Error('Wrong acceptance scope');if(!s.saved.studentTermsAcceptedAt)Object.assign(s.saved,data);},
    findUniqueOrThrow:async()=>s.saved
  }};`,
};
const result=await build({stdin:{contents:`export * from './src/components/admin/StudentTermsReview';export * from './src/components/admin/TeacherTermsReview';export * from './src/actions/student-terms';export * from './src/lib/student-terms';`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',jsx:'automatic',plugins:[{name:'boundaries',setup(b){
  b.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:'mock'}:undefined);
  b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks[args.path],loader:'js'}));
}}]});
const mod={exports:{}};
new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const render=props=>renderToStaticMarkup(React.createElement(mod.exports.StudentTermsReview,props));
const pending=render({acceptedAt:null});
assert.ok(pending.includes('Terms pending')); assert.ok(!pending.includes('checked=""'));
const accepted=render({acceptedAt:'2026-11-30T12:00:00Z',version:'policy-v1'});
assert.ok(accepted.includes('Terms accepted') && accepted.includes('checked=""') && accepted.includes('disabled=""'));
assert.ok(accepted.includes('policy-v1') && accepted.includes('IST') && !accepted.includes('IST IST'));
assert.ok(accepted.includes('Read current student terms') && accepted.includes('not separate ticks'));
assert(!accepted.includes('☐'));
assert(pending.includes('Consent has not been given'));
for(const consent of [true,false]){
 const html=render({acceptedAt:null,mediaConsent:consent,mediaConsentUpdatedAt:'2026-12-06T06:00:00Z',mediaConsentVersion:'v1'});
 assert.equal((html.match(/checked=""/g)||[]).length,1);
 assert(html.includes(consent?'Consent given by student/guardian':'Consent declined by student/guardian'));
 assert(html.includes('Admin view only')&&html.includes('Updated'));
}
for(const acceptedAt of [null,'2026-12-06T06:00:00Z']){
 const html=renderToStaticMarkup(React.createElement(mod.exports.TeacherTermsReview,{acceptedAt,version:'teacher-v1'}));
 assert(html.includes(acceptedAt?'Terms accepted':'Terms pending'));
 assert(html.includes('Read current teacher terms')&&html.includes('disabled=""'));
}
console.log('PASS student/teacher admin review, pending/given/declined consent, read-only controls and no text checkboxes');
const api=mod.exports;
const version=api.studentTermsVersion;
await api.acceptStudentTerms(version);
const firstAcceptedAt=state.saved.studentTermsAcceptedAt;
await api.acceptStudentTerms(version);
assert.equal(state.saved.studentTermsAcceptedAt,firstAcceptedAt);
assert.equal(state.saved.studentMediaConsent,undefined);
for(const consent of [true,false]){
 const result=await api.saveStudentMediaConsent(version,consent);
 assert.equal(result.consent,consent);
 assert.equal(state.saved.studentTermsAcceptedAt,firstAcceptedAt);
 assert.equal(state.saved.studentMediaConsentVersion,version);
 assert(result.updatedAt);
}
const writes=state.writes;
await assert.rejects(api.saveStudentMediaConsent('old-version',true));
for(const bad of [null,'true',1,undefined])await assert.rejects(api.saveStudentMediaConsent(version,bad));
for(const user of [null,{id:'teacher',role:'TEACHER'},{id:'admin',role:'ADMIN'}]){
 state.user=user;
 await assert.rejects(api.saveStudentMediaConsent(version,true));
}
assert.equal(state.writes,writes);
console.log('PASS consent persists independently, can be declined later, retains first acceptance and rejects stale versions/invalid values/non-students');
