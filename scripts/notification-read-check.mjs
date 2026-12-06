import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const state=globalThis.notificationReadTest={user:null,queries:[],notifications:[],count:0};
const mocks={
 '@/lib/auth':'export const auth=async()=>({user:globalThis.notificationReadTest.user});',
 '@/lib/db':`const s=globalThis.notificationReadTest;export const db={notification:{findMany:async args=>{s.queries.push(args);return s.notifications;},count:async args=>{s.queries.push(args);return s.count;}}};`,
};
const result=await build({entryPoints:['src/app/api/notifications/route.ts'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',plugins:[{name:'mock',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));}}]});
const mod={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
let response=await mod.exports.GET();assert.deepEqual(await response.json(),{notifications:[],unreadCount:0});assert.equal(state.queries.length,0);
state.user={id:'student-a',role:'STUDENT'};state.notifications=[{id:'notice',userId:'student-a',isRead:false,link:'/student/dashboard'}];state.count=7;
response=await mod.exports.GET();assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal((await response.json()).unreadCount,7);
assert(state.queries.every(q=>q.where.userId==='student-a'));
state.count=0;assert.equal((await (await mod.exports.GET()).json()).unreadCount,1);
console.log('PASS notification GET is user-scoped and never cached; unread counts include newly seeded notices');
