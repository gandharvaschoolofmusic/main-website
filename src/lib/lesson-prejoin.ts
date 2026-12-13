import type { AudioMode } from "./audio-engine";

export const audioModeLabels: Record<AudioMode, string> = {
  INSTRUMENT: "Instrument (speakers)",
  PLAYING: "Instrument (headphones)",
  TALKING: "Talking",
};

// Older clients saved Talking automatically on every join, even without a choice.
export function preferredAudioMode(student: boolean): AudioMode {
  try {
    const saved = localStorage.getItem(student ? "toneroom_student_audio_mode" : "toneroom_audio_mode");
    if (saved === "INSTRUMENT" || saved === "PLAYING" || saved === "TALKING") return saved;
    if (student && localStorage.getItem("toneroom_audio_mode") === "PLAYING") return "PLAYING";
  } catch { /* Storage is optional. */ }
  return student ? "INSTRUMENT" : "TALKING";
}

export function saveAudioMode(student: boolean, mode: AudioMode) {
  localStorage.setItem(student ? "toneroom_student_audio_mode" : "toneroom_audio_mode", mode);
}

export function needsInstrumentHeadphones({ audioMode, isAudioMuted, companion, headphonesAcknowledged }: {
  audioMode: AudioMode;
  isAudioMuted: boolean;
  companion: boolean;
  headphonesAcknowledged: boolean;
}): boolean {
  return audioMode === "PLAYING" && !isAudioMuted && !companion && !headphonesAcknowledged;
}
