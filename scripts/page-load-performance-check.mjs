// Compare the old and new admin render path with the same simulated 40ms DB latency.
// No production sessions or data are accessed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const files=['src/lib/auth-helpers.ts','src/app/admin/layout.tsx'];
const baseline=Object.fromEntries(files.map(file=>[path.resolve(file),execFileSync('git',['show',`49e895a:${file}`],{encoding:'utf8'})]));
const state=globalThis.pageLoadPerformance={events:[],after:[],revoked:false};
state.wait=async event=>{state.events.push(event);await new Promise(resolve=>setTimeout(resolve,40));};
const mocks={
  'react':`export const cache=fn=>fn;`,
  '@/lib/auth':`export const auth=async()=>{const s=globalThis.pageLoadPerformance;const token=await s.api.validateSessionJwt({token:{id:'admin',role:'ADMIN',sessionId:'session'}});return token?{user:{...token,email:'admin@example.test'}}:null;};`,
  '@/lib/db':`const s=globalThis.pageLoadPerformance;export const db={user:{findUnique:async()=>{await s.wait('user-read');return {id:'admin',name:'Admin',email:'admin@example.test',role:'ADMIN',isActive:true,timezone:'Asia/Kolkata'};}},adminDeviceSession:{findUnique:async()=>{await s.wait('revocation-read');return {isRevoked:s.revoked,lastSeenAt:new Date()};},updateMany:async()=>({count:1})}};`,
  '@/lib/admin-device-session':`export const syncAdminDeviceSession=async()=>{await globalThis.pageLoadPerformance.wait('audit-write');};`,
  'next/headers':`export const headers=async()=>new Headers();`,
  'next/navigation':`export const redirect=url=>{throw Error('REDIRECT:'+url)};export const unstable_rethrow=error=>{if(error.message.startsWith('REDIRECT'))throw error;};`,
  'next/server':`export const after=fn=>globalThis.pageLoadPerformance.after.push(fn);export const NextResponse={redirect:url=>({url})};`,
  '@/lib/logger':`export const logger={warn:()=>{}};`,
  '@/components/dashboard/AdminSidebar':`export const AdminSidebar=()=>null;`,
  '@/components/auth/AdminSessionMonitor':`export const AdminSessionMonitor=()=>null;`,
  '@/components/dashboard/AdminQueueRefresh':`export const AdminQueueRefresh=()=>null;`,
};
async function compile(old){
 const result=await build({stdin:{contents:`export {default as layout} from './src/app/admin/layout';export {validateSessionJwt} from './src/lib/auth-jwt';`,resolveDir:process.cwd()},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic',plugins:[{name:'isolate',setup(b){
  b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:undefined);
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));
  if(old)b.onLoad({filter:/\.tsx?$/},a=>baseline[a.path]?{contents:baseline[a.path],loader:a.path.endsWith('tsx')?'tsx':'ts'}:undefined);
 }}]});
 const mod={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);return mod.exports;
}
const before=await compile(true),after=await compile(false);
for(const [label,api,expected] of [['before',before,['revocation-read','revocation-read','user-read','audit-write']],['after',after,['revocation-read','user-read']]]){
 state.events=[];state.after=[];state.api=api;const start=performance.now();
 await api.layout({children:null});
 assert.deepEqual(state.events,expected);
 console.log(`${label}: ${Math.round(performance.now()-start)}ms simulated render wait; ${state.events.length} blocking DB operations`);
 if(label==='after'){
  assert.equal(state.after.length,1);await state.after[0]();assert.equal(state.events.at(-1),'audit-write');
  state.revoked=true;state.events=[];state.after=[];
  await assert.rejects(api.layout({children:null}),/REDIRECT:\/login/);
  assert.deepEqual(state.events,['revocation-read']);assert.equal(state.after.length,0);
 }
}
const middleware=await readFile('src/middleware.ts','utf8');
for(const route of ['/admin/:path*','/teacher/:path*','/student/:path*','/lesson/:path*','/dashboard/:path*'])assert(middleware.includes(JSON.stringify(route)));
const config=JSON.parse(await readFile('vercel.json','utf8'));assert.deepEqual(config.regions,['icn1']);
console.log('PASS audit runs after response, revoked sessions stay blocked, protected routes retain middleware, and hosting is configured beside the database');
