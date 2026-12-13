import { createRoot } from "react-dom/client";
import { PreJoinScreen } from "../../src/components/room/PreJoinScreen";
import { enableLessonMicrophone, restartLessonMicrophone } from "../../src/lib/lesson-microphone";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, error) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await delay(100);
  }
  throw Error(error);
}

async function check() {
  const root = createRoot(document.querySelector("main"));
  const student = new RTCPeerConnection(), teacher = new RTCPeerConnection();
  const context = new AudioContext();
  const checks = [];
  let mic, preview, joined, receiver;
  try {
    localStorage.setItem("toneroom_audio_mode", "TALKING");
    root.render(<PreJoinScreen lesson={{ id: "test", callerRole: "STUDENT", instrument: "Guitar", durationMinutes: 30 }}
      onJoin={(config, track) => { joined = config; preview = track; }} />);
    await until(() => document.querySelector("video")?.srcObject?.getAudioTracks().length, "Missing student preview");
    const join = [...document.querySelectorAll("button")].find(el => el.textContent === "Join now");
    join.click();
    if (!preview || joined.audioMode !== "INSTRUMENT") throw Error("Student did not join in speaker instrument mode");
    root.unmount();
    let settings = { mode: joined.audioMode, deviceId: joined.audioDeviceId };
    const room = { state: "connected", localParticipant: {
      getTrackPublication: () => mic && { audioTrack: mic },
      publishTrack: async (track, options) => {
        if (options.dtx !== false) throw Error("DTX enabled");
        mic = track;
        mic.sender = student.addTrack(track.mediaStreamTrack);
      },
    } };
    await enableLessonMicrophone(room, settings, new AbortController().signal, settings, preview);
    if (mic.mediaStreamTrack !== preview) throw Error("Lost preview input");
    checks.push("student joins with the preview input despite old Talking default");
    teacher.ontrack = event => { receiver = event.track; };
    for (const [source, target] of [[student, teacher], [teacher, student]]) {
      await source.setLocalDescription();
      await until(() => source.iceGatheringState === "complete", "ICE gathering failed");
      await target.setRemoteDescription(source.localDescription);
    }
    await until(() => receiver?.readyState === "live", "No incoming audio");
    await context.resume();
    const output = document.createElement("audio");
    output.srcObject = new MediaStream([receiver]);
    document.body.appendChild(output);
    await output.play();
    const meter = context.createAnalyser();
    meter.fftSize = 4096;
    meter.smoothingTimeConstant = 0;
    context.createMediaStreamSource(new MediaStream([receiver])).connect(meter);
    const bins = new Float32Array(meter.frequencyBinCount);
    const hasSignal = () => {
      meter.getFloatFrequencyData(bins);
      return bins[Math.round(997 * meter.fftSize / context.sampleRate)] > -50;
    };
    for (const mode of ["INSTRUMENT", "PLAYING", "INSTRUMENT"]) {
      if (mode !== settings.mode) {
        const next = { ...settings, mode };
        await restartLessonMicrophone(room, settings, next);
        settings = next;
      }
      const actual = mic.mediaStreamTrack.getSettings();
      if (actual.noiseSuppression || actual.autoGainControl || actual.voiceIsolation ||
          actual.echoCancellation !== (mode === "INSTRUMENT")) throw Error("Unexpected browser processing in " + mode);
      await until(hasSignal, "No received signal in " + mode).catch(async error => {
        const input = context.createAnalyser();
        input.fftSize = meter.fftSize;
        context.createMediaStreamSource(new MediaStream([mic.mediaStreamTrack])).connect(input);
        await delay(500);
        const peak = analyser => {
          analyser.getFloatFrequencyData(bins);
          const db = Math.max(...bins);
          return [bins.indexOf(db) * context.sampleRate / meter.fftSize, db];
        };
        throw Error(JSON.stringify({ error: error.message, checks, input: peak(input), output: peak(meter),
          connected: teacher.connectionState, context: context.state, muted: receiver.muted, enabled: mic.mediaStreamTrack.enabled }));
      });
      await delay(2000);
      if (!hasSignal()) throw Error("Sustained signal dropped in " + mode);
      checks.push("teacher receives sustained test signal in " + mode);
      await mic.mute();
      await until(() => !hasSignal(), "Mute did not silence input");
      await mic.unmute();
      await until(hasSignal, "Signal lost after unmute");
    }
    return checks;
  } finally {
    mic?.stop(); preview?.stop(); student.close(); teacher.close(); await context.close();
  }
}

check().then(checks => ({ checks }), error => ({ error: error.message }))
  .then(result => fetch("result", { method: "POST", body: JSON.stringify(result) }));
