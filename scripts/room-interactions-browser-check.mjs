import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const fixture = `
import React from 'react';import {createRoot} from 'react-dom/client';import {MeetRoomUI} from './src/components/room/MeetRoomUI';
const key='gsm.handRaisedAt';const listeners=new Map();
const people=[{identity:'teacher',name:'Tanuj Singh',metadata:'{"role":"TEACHER"}',isLocal:true,attributes:{},isMicrophoneEnabled:false},
{identity:'student',name:'Maya',metadata:'{"role":"STUDENT"}',isLocal:false,attributes:{},isMicrophoneEnabled:false}];
if(new URL(location.href).searchParams.has('raised'))people[1].attributes[key]='1';
const room={localParticipant:people[0],on(event,fn){if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);return this;},off(event,fn){listeners.get(event)?.delete(fn);return this;},emit(event,...args){listeners.get(event)?.forEach(fn=>fn(...args));}};
window.fixture={room,people,listeners,sent:[],setHand(identity,raised){const p=people.find(p=>p.identity===identity);p.attributes[key]=raised?String(Date.now()):'';room.emit('participantAttributesChanged',{},p);}};
room.localParticipant.publishData=async(payload,options)=>{window.fixture.sent.push({packet:JSON.parse(new TextDecoder().decode(payload)),options});};
const root=createRoot(document.getElementById('root'));window.fixture.unmount=()=>root.unmount();
root.render(<React.StrictMode><MeetRoomUI localRecording={false} lesson={{id:'test',instrument:'Acoustic Guitar',partnerName:'Maya',isTeacher:true,startsAt:new Date().toISOString(),durationMinutes:60}} audioMode="TALKING" isSwitchingAudioMode={false} isMuted isVideoOff isScreenSharing={false} activeFloorState="DISCUSSION" onFloorChange={()=>{}} connectionQuality="excellent" isReconnecting={false} timeFormatted="50:00" availableCameras={[]} selectedCameraId="" audioDeviceId="" multiCam={{}} microphoneError="" onAudioDeviceSwitch={async()=>{}} onToggleMic={async()=>{}} onToggleVideo={async()=>{}} onToggleScreenShare={async()=>{}} onSwitchAudioMode={async()=>{}} onCameraDeviceSwitch={async()=>{}} onOpenMultiCam={()=>{}} onLeave={()=>{}}>{null}</MeetRoomUI></React.StrictMode>);
`;
const mocks = {
  "@livekit/components-react": `import React from 'react';export const useRoomContext=()=>window.fixture.room;export const useAudioPlayback=()=>({canPlayAudio:true,startAudio:async()=>{}});export function useParticipants(){const [,update]=React.useState(0);React.useEffect(()=>{const r=window.fixture.room;const f=()=>update(n=>n+1);for(const e of ['participantAttributesChanged','participantConnected','participantDisconnected','reconnected'])r.on(e,f);return()=>{for(const e of ['participantAttributesChanged','participantConnected','participantDisconnected','reconnected'])r.off(e,f);};},[]);return [...window.fixture.people];}export const useTracks=()=>window.fixture.people.map(participant=>({participant,source:'camera'}));export const useIsSpeaking=()=>false;export const VideoTrack=()=>null;`,
  "@/actions/room-participation": `export const setLessonHandRaised=async(id,identity,raised)=>window.fixture.setHand(identity,raised);export const lowerAllLessonHands=async()=>window.fixture.people.forEach(p=>window.fixture.setHand(p.identity,false));`,
  "@/actions/room-moderation": `export const removeLessonParticipant=async()=>{};`,
  "@/hooks/useRoomRecordingIndicator": `export const useRoomRecordingIndicator=()=>false;`,
  "./StageVideoLayout": `export const StageVideoLayout=()=>null;`,
  "./LessonChat": `import React from 'react';export const LessonChat=()=>React.createElement('div',{'data-testid':'chat-messages',hidden:true},'No messages');`,
  "./MeetSettings": `export const MeetSettings=()=>null;`,
  "./TurnTakingControls": `export const TurnTakingControls=()=>null;`,
};
const bundle = await build({ stdin: { contents: fixture, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", platform: "browser", define: { "process.env.NODE_ENV": '"development"' },
  plugins: [{ name: "test-room", setup(b) {
    b.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : null);
    b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], resolveDir: process.cwd(), loader: "jsx" }));
  } }],
});
const css = await readFile("src/components/room/meet-room.css", "utf8");
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{margin:0;height:100%;}*{box-sizing:border-box}button,input{font:inherit}${css}</style></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>`;
const server = createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':'text/html');res.end(req.url==='/fixture.js'?bundle.outputFiles[0].text:html);});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('button',{name:'Raise hand (Ctrl+Alt+H)',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.meet-hand-pill')?.textContent.includes('You'));
  assert.equal(await page.locator('.meet-tile-name.has-raised-hand').count(),1);
  await page.getByRole('button',{name:'People (2)',exact:true}).click();
  assert.equal(await page.getByRole('region',{name:'Raised hands',exact:true}).count(),1);
  await page.evaluate(()=>window.fixture.setHand('student',true));
  await page.waitForFunction(()=>document.querySelectorAll('.meet-raised-hands .meet-person').length===2);
  await page.waitForTimeout(250);
  await mkdir('scratch/room-interactions',{recursive:true});
  await page.screenshot({path:'scratch/room-interactions/raised-hands.png'});
  await page.getByRole('button',{name:'Lower all',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('.meet-raised-hands'));
  await page.keyboard.press('Control+Alt+h');
  await page.waitForFunction(()=>!!document.querySelector('.meet-hand-pill'));
  await page.keyboard.press('Control+Alt+h');
  await page.waitForFunction(()=>!document.querySelector('.meet-hand-pill'));
  await page.getByRole('button',{name:'Send a reaction',exact:true}).click();
  await page.getByRole('button',{name:'Send Thumbs up',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.meet-reaction-name')?.textContent==='You');
  assert.equal(await page.locator('[data-testid="chat-messages"]').textContent(),'No messages');
  const sent=await page.evaluate(()=>window.fixture.sent[0]);
  assert.equal(sent.options.topic,'gsm.reaction.v1');assert.equal(sent.options.reliable,false);
  await page.evaluate(()=>window.fixture.room.emit('dataReceived',new TextEncoder().encode(JSON.stringify({id:'remote-1',emoji:'👏',sentAt:Date.now()})),window.fixture.people[1],undefined,'gsm.reaction.v1'));
  await page.waitForFunction(()=>[...document.querySelectorAll('.meet-reaction-name')].some(el=>el.textContent==='Maya'));
  await page.waitForTimeout(250);
  await page.screenshot({path:'scratch/room-interactions/floating-reactions.png'});
  await page.waitForTimeout(1900);
  assert.equal(await page.locator('.meet-floating-reaction').count(),0,'Reactions expire after 1.8 seconds');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>window.fixture.room.emit('dataReceived',new TextEncoder().encode(JSON.stringify({id:'remote-2',emoji:'👍',sentAt:Date.now()})),window.fixture.people[1],undefined,'gsm.reaction.v1'));
  await page.waitForFunction(()=>!!document.querySelector('.meet-floating-reaction'));
  assert.equal(await page.locator('.meet-floating-reaction').evaluate(el=>getComputedStyle(el).animationName),'meet-reaction-fade');
  await page.evaluate(()=>{for(let i=0;i<30;i++)window.fixture.room.emit('dataReceived',new TextEncoder().encode(JSON.stringify({id:'burst-'+i,emoji:'👍',sentAt:Date.now()})),{identity:'participant-'+i,name:'Guest',isLocal:false},undefined,'gsm.reaction.v1');});
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.meet-floating-reaction').count(),12,'Burst rendering is bounded');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.fixture.setHand('student',true));
  await page.waitForFunction(()=>!!document.querySelector('.meet-hand-pill'));
  await page.screenshot({path:'scratch/room-interactions/mobile.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No mobile horizontal overflow');
  await page.evaluate(()=>window.fixture.unmount());
  assert.equal(await page.evaluate(()=>[...window.fixture.listeners.values()].reduce((n,s)=>n+s.size,0)),0,'All room listeners cleaned up');
  await page.goto(`http://127.0.0.1:${server.address().port}/?raised=1`);
  await page.waitForFunction(()=>document.querySelector('.meet-hand-pill')?.textContent.includes('Maya'));
  assert.equal(await page.locator('.meet-tile-name.has-raised-hand').count(),1,'Existing hand state is visible on joining');
  assert.deepEqual(errors,[]);
  console.log('PASS: raised-hand badge/list, lower all, keyboard toggle, local/remote floating reactions, expiry, chat separation, reduced motion, bounded bursts and listener cleanup');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
