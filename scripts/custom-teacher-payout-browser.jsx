import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AutoScheduleAllotModal } from '../src/app/admin/enrollments/AutoScheduleModal';
const calls=[];
let reopen;
function App() {
  const [open,setOpen]=useState(true);
  reopen=()=>setOpen(true);
  return <AutoScheduleAllotModal isOpen={open} onClose={()=>setOpen(false)} studentName="sathana" courseTitle="Gandharva Bharatanatyam Foundation" assignedTeacherName="Vasanti Joshi" amountPaid={18600} perSessionRate={775} isPending={false} onConfirmSchedule={(slots,rate)=>calls.push({slots,rate})} onConfirmWithoutSchedule={rate=>calls.push({rate})}/>;
}
createRoot(document.querySelector('main')).render(<App/>);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await delay(20);}throw Error('Timed out: '+predicate);};
const checks=[];
const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text));
const input=()=>document.getElementById('schedule-teacher-pay');
const change=async value=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input(),value);input().dispatchEvent(new Event('input',{bubbles:true}));await delay(40);};
(async()=>{
  await wait(()=>input());
  check(input().value==='' && button('Schedule 24 Sessions'),'teacher pay defaults to automatic rates with 24 client-paid sessions');
  await change('450.25');
  check(!!button('Schedule 24 Sessions') && document.querySelector('[aria-label="Per session rate"]').value==='775','custom teacher pay does not change student rate or session count');
  button('Schedule 24 Sessions').click(); await wait(()=>calls.length===1);
  check(calls[0].rate===450.25 && calls[0].slots.length===24,'schedule confirmation passes the decimal teacher rate with every planned session');
  await change('-1'); check(button('Schedule 24 Sessions').disabled && button('Without Scheduling').disabled && document.querySelector('[role=alert]'),'invalid pay blocks both confirmation paths');
  await change('450.123'); check(button('Schedule 24 Sessions').disabled,'more than two decimal places are rejected');
  await change('0'); button('Without Scheduling').click(); await wait(()=>calls.length===2);
  check(calls[1].rate===0 && !calls[1].slots,'zero teacher pay is preserved when allotting without a schedule');
  await change(''); button('Without Scheduling').click(); await wait(()=>calls.length===3);
  check(calls[2].rate===null,'clearing the custom rate restores automatic teacher rates');
  await change('425'); button('Cancel').click(); await wait(()=>!input()); reopen(); await wait(()=>input());
  check(input().value==='','reopening does not accidentally reuse a previous custom pay');
  await change('450');
  window.teacherPayBrowserResult={checks};
})().catch(error=>{window.teacherPayBrowserResult={error:error.stack};});
