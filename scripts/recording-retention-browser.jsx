import React from "react";
import { createRoot } from "react-dom/client";
import { AdminRecordingsManager } from "../src/app/admin/recordings/AdminRecordingsManager";
import { MessagingContainer } from "../src/components/messaging/MessagingContainer";
import { ChatWindow } from "../src/components/messaging/ChatWindow";
import { LessonChat } from "../src/components/room/LessonChat";

const root = createRoot(document.querySelector("main"));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message) { for(let i=0;i<100;i++){if(check())return;await delay(50);}throw Error(message); }
const insist = (ok,message) => { if(!ok)throw Error(message); };
const delButtons=()=>[...document.querySelectorAll('button[title="Permanently Delete Recording"]')];
const cards=()=>[...document.querySelectorAll('h4')].filter(el=>el.textContent.includes('Room Entry & Exit Timestamps'));
const first={id:"first",lessonId:"lesson",fileName:"part1.mp4",fileUrl:"/recording.mp4",fileId:"first-file",fileSizeBytes:1234,durationSeconds:3600,storageBackend:"SUPABASE",createdAt:"2026-12-06T06:01:00Z",formattedDate:"Dec 6, 2026",teacherJoinedAt:"2026-12-06T05:00:00Z",teacherLeftAt:"2026-12-06T06:00:00Z",studentJoinedAt:"2026-12-06T05:00:24Z",studentLeftAt:"2026-12-06T06:00:00Z",teacherDurationSeconds:3600,studentDurationSeconds:3576,overlapDurationSeconds:3576};
const second={...first,id:"second",createdAt:"2026-12-06T07:01:00Z"};
const session={id:"lesson",trackingCode:"L001",sessionNumber:1,startsAt:"2026-12-06T05:00:00Z",formattedDate:"Dec 6, 2026",formattedTime:"10:30 AM IST",status:"COMPLETED",durationMinutes:60,instrument:"Piano",teacherName:"Demo Teacher",teacherEmail:"teacher@example.test",teacherSessions:[],studentSessions:[],recordings:[first,second]};
const courses=[{id:"course",title:"Piano",slug:"piano",instrument:"Piano",level:"FOUNDATION",discipline:"INSTRUMENTAL",totalStudentsCount:1,totalRecordingsCount:2,totalDurationSeconds:7200,students:[{id:"student",name:"Demo Student",email:"student@example.test",image:null,enrollmentId:"enr",lessons:[session],totalRecordingsCount:2,totalDurationSeconds:7200}]}];
const drive={isConfigured:true,accessible:true};
async function run(){
  window.recordingBrowser={fail:false};window.confirm=()=>true;window.alert=()=>{};
  const checks=[];
  root.render(<LessonChat isOpen onClose={()=>{}} isTeacher participantName="Demo" lessonId="lesson"/>);
  await until(()=>document.querySelector('input[aria-label="Send a message"]'),"Meeting chat missing");
  insist(!/saved with the lesson|administration|monitored/i.test(document.body.innerText),"Meeting storage notice remains");
  const input=document.querySelector('input');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Hello, ready to practise');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>!document.querySelector('button[type="submit"]').disabled,"Message send disabled");
  document.querySelector('button[type="submit"]').click();
  await until(()=>window.recordingBrowser.sent&&window.recordingBrowser.archived,"Message send/archive behavior changed");
  root.render(<MessagingContainer conversations={[]} messageableUsers={[]} callerRole="STUDENT"/>);
  await until(()=>document.body.innerText.includes('Gandharva Messaging'),"Dashboard messaging missing");
  insist(!/Privacy Protected|automatically filtered/.test(document.body.innerText),"Empty state privacy line remains");
  root.render(<ChatWindow conversationId="conversation" otherUserName="Demo Teacher" otherUserId="teacher" otherUserImage={null} instrument="Piano" initialMessages={[]} callerRole="STUDENT" onBack={()=>{}}/>);
  await until(()=>document.body.innerText.includes('Start the conversation'),"Active conversation missing");
  insist(!/monitored|automatically filtered/.test(document.body.innerText),"Active chat notice remains");
  checks.push('Meeting and dashboard notices removed; message sending and archiving remain functional');

  root.render(<AdminRecordingsManager key="initial" courses={courses} driveStatus={drive}/>);
  await until(()=>delButtons().length===2&&cards().length===2,"Recording cards missing");
  // Presence changes from the server fallback to local time in the mount effect.
  const joinedTime = new Date(first.teacherJoinedAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true});
  await until(()=>cards().every(card=>card.closest('.group').innerText.includes(joinedTime)),"Presence timestamps not mounted");
  const original=cards().map(card=>card.closest('.group').innerText.split('Room Entry & Exit Timestamps')[1]);
  window.recordingBrowser.fail=true;delButtons()[0].click();await delay(250);
  insist(delButtons().length===2&&cards().length===2,"Failed delete removed UI");
  window.recordingBrowser.fail=false;delButtons()[0].click();
  await until(()=>delButtons().length===1,"First delete did not finish");
  insist(cards().length===2&&document.body.innerText.includes('Recording deleted · Part 1'),"First part attendance disappeared");
  delButtons()[0].click();await until(()=>delButtons().length===0,"Last delete did not finish");
  insist(cards().length===2,"Final deletion removed timestamps");
  cards().forEach((card,i)=>insist(card.closest('.group').innerText.split('Room Entry & Exit Timestamps')[1]===original[i],"Attendance details changed on deletion: " + JSON.stringify({before:original[i],after:card.closest('.group').innerText.split('Room Entry & Exit Timestamps')[1]})));
  const reloaded=structuredClone(courses);
  const lesson=reloaded[0].students[0].lessons[0];
  lesson.deletedRecordingActivities=lesson.recordings.map(r=>({...r,isDeleted:true,fileUrl:'',fileId:null,fileSizeBytes:0,durationSeconds:null}));lesson.recordings=[];
  root.render(<AdminRecordingsManager key="reload" courses={reloaded} driveStatus={drive}/>);
  await until(()=>cards().length===2&&document.body.innerText.includes('Archived Session Recordings (0)'),"Retained activity missing after reload");
  insist(!document.querySelector('a[title="Download file"]')&&delButtons().length===0,"Deleted media is still actionable");
  checks.push('Failed deletion retains files; deleting first/last parts retains identical activity cards, including after reload');
  window.recordingBrowserResult={checks};
}
run().catch(error=>{window.recordingBrowserResult={error:error.message};});
