import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { MeetRoomUI } from "../src/components/room/MeetRoomUI";

const contexts = [];
const NativeAudioContext = window.AudioContext;
let resumeMode = "normal", pendingResume;
// Observe real audio nodes and signal, without replacing synthesis with a mock.
window.AudioContext = class extends NativeAudioContext {
  constructor(...args) { super(...args); this.voices = []; contexts.push(this); }
  createOscillator() { const node = super.createOscillator(); this.voices.push(node); return node; }
  createGain() {
    const node = super.createGain();
    if (!this.output) {
      this.output = node;
      this.analyser = this.createAnalyser();
      node.connect(this.analyser);
    }
    return node;
  }
  resume() {
    if (resumeMode === "fail") return Promise.reject(Error("Simulated audio failure"));
    if (resumeMode === "pending") return new Promise(resolve => { pendingResume = resolve; });
    return super.resume();
  }
};
let micRequests = 0, micToggles = 0;
navigator.mediaDevices.getUserMedia = async () => { micRequests++; throw Error("Tanpura must not acquire the microphone"); };
window.mockRoom = { localParticipant: { identity: "teacher", name: "Teacher", metadata: '{"role":"TEACHER"}', attributes: {} } };
window.mockParticipants = [window.mockRoom.localParticipant, { identity: "student", name: "Student", attributes: {}, metadata: '{"role":"STUDENT"}' }];
let setLeaving, setMounted;
function App() {
  const [leaving, leave] = useState(false);
  const [mounted, mount] = useState(true);
  setLeaving = leave; setMounted = mount;
  return mounted && <MeetRoomUI lesson={{ id: "lesson", instrument: "Vocals", partnerName: "Student", isTeacher: true }}
    audioMode="TALKING" isMuted isVideoOff timeFormatted="25:00" multiCam={{}} availableCameras={[]} microphoneError=""
    onToggleMic={async () => { micToggles++; }} onToggleVideo={async () => {}} onToggleScreenShare={async () => {}}
    onLeave={() => leave(true)} isLeaving={leaving}/>;
}
createRoot(document.querySelector("main")).render(<App/>);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const wait = async predicate => { for (let i = 0; i < 150; i++) { if (predicate()) return; await delay(20); } throw Error("Timed out: " + predicate); };
const checks = [];
const check = (value, message) => { if (!value) throw Error(message); checks.push(message); };
const button = label => [...document.querySelectorAll("button")].find(node => node.getAttribute("aria-label") === label || node.textContent === label);
const change = (node, value) => {
  const proto = node instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
  node.dispatchEvent(new Event("input", { bubbles: true }));
  node.dispatchEvent(new Event("change", { bubbles: true }));
};
const rms = context => {
  const values = new Float32Array(context.analyser.fftSize);
  context.analyser.getFloatTimeDomainData(values);
  return Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
};
(async () => {
  await wait(() => button("Tanpura"));
  check(!document.querySelector('[aria-label*="hand"]'), "Tanpura replaces the Raise Hand control");
  button("Tanpura").click(); await wait(() => button("Play Tanpura"));
  check(contexts.length === 0, "opening the panel does not autoplay or request a microphone");
  button("Play Tanpura").click(); button("Play Tanpura")?.click();
  await wait(() => button("Stop Tanpura") && contexts[0]?.state === "running");
  await wait(() => rms(contexts[0]) > 0.001);
  check(contexts.length === 1 && rms(contexts[0]) > 0.001, "Play creates one audible Web Audio drone, including rapid double clicks");
  const context = contexts[0];
  change(document.querySelectorAll('.meet-tanpura select')[0], "D");
  change(document.querySelectorAll('.meet-tanpura select')[1], "Ma");
  await wait(() => Math.abs(context.voices[0].frequency.value - 146.83238 * 4 / 3) < 0.1);
  check(Math.abs(context.voices[0].frequency.value - 146.83238 * 4 / 3) < 0.1 && contexts.length === 1, "pitch and Pa/Ma update the active drone without another audio context");
  change(document.querySelector('input[type=range]'), "0"); await wait(() => rms(context) < 0.0001);
  check(rms(context) < 0.0001, "zero volume actually silences the drone");
  change(document.querySelector('input[type=range]'), "40"); await wait(() => rms(context) > 0.001);
  check(rms(context) > 0.001, "volume slider restores audible output");
  button("Close Tanpura").click(); await wait(() => !document.querySelector('.meet-tanpura'));
  check(context.state === "running" && button("Tanpura — playing"), "closing the panel preserves playback and shows active toolbar status");
  button("Turn on microphone (Ctrl+D)").click(); await delay(50);
  check(micToggles === 1 && micRequests === 0, "microphone controls remain independent; Tanpura requests no microphone");
  button("Tanpura — playing").click(); await wait(() => button("Stop Tanpura"));
  check(document.querySelector('.meet-tanpura select').value === "D", "reopening preserves pitch");
  button("Stop Tanpura").click(); await wait(() => context.state === "closed");
  check(true, "Stop releases the audio context");
  resumeMode = "fail"; button("Play Tanpura").click();
  await wait(() => document.querySelector('.meet-tanpura [role=alert]'));
  check(contexts.at(-1).state === "closed" && button("Play Tanpura"), "audio startup errors release resources and offer retry");
  resumeMode = "normal"; button("Play Tanpura").click();
  await wait(() => button("Tanpura — playing"));
  button("Leave call").click(); await wait(() => contexts.at(-1).state === "closed");
  check(true, "leaving stops audio before the meeting finishes disconnecting");
  setMounted(false); await delay(50); setLeaving(false); setMounted(true);
  await wait(() => button("Tanpura")); button("Tanpura").click(); await wait(() => button("Play Tanpura"));
  resumeMode = "pending"; button("Play Tanpura").click(); await wait(() => pendingResume);
  setMounted(false); await wait(() => contexts.at(-1).state === "closed");
  pendingResume(); await delay(50);
  check(contexts.every(context => context.state === "closed"), "unmount cancels a pending audio start without leaking sound");
  resumeMode = "normal"; setMounted(true); await wait(() => button("Tanpura"));
  button("Tanpura").click(); await wait(() => button("Play Tanpura"));
  window.tanpuraBrowserResult = { checks };
})().catch(error => { window.tanpuraBrowserResult = { error: error.stack }; });
