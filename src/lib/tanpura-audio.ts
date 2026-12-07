export const TANPURA_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export type TanpuraTuning = "Pa" | "Ma";

/** Local accompaniment, independent of the call's microphone and published tracks. */
export class TanpuraAudio {
  private context: AudioContext;
  private master: GainNode;
  private strings: OscillatorNode[] = [];
  private oscillators: OscillatorNode[] = [];
  private disposed = false;

  constructor(note: string, tuning: TanpuraTuning, volume: number) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) throw new Error("Tanpura audio is not supported in this browser.");
    const context = new AudioCtx();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    // A mellow harmonic spectrum and slowly staggered string resonance.
    // Audio-rate modulation keeps the drone steady even in a background tab.
    const real = new Float32Array(25);
    const imaginary = Float32Array.from({ length: 25 }, (_, n) => n ? Math.exp(-n / 10) / n : 0);
    const wave = context.createPeriodicWave(real, imaginary);
    [0.12, 0.19, 0.17, 0.28].forEach((level, index) => {
      const string = context.createOscillator();
      string.setPeriodicWave(wave);
      const envelope = context.createGain();
      envelope.gain.value = level * 0.7;
      const shimmer = context.createOscillator();
      shimmer.frequency.value = 0.14 + index * 0.013;
      const depth = context.createGain();
      depth.gain.value = level * 0.3;
      shimmer.connect(depth).connect(envelope.gain);
      string.connect(envelope).connect(this.master);
      this.strings.push(string);
      this.oscillators.push(string, shimmer);
      string.start();
      shimmer.start();
    });
    this.setPitch(note, tuning);
    this.setVolume(volume);
  }

  async start() {
    await this.context.resume();
    if (this.disposed) return false;
    if (this.context.state !== "running") throw new Error("Audio is paused by your browser. Press Play Tanpura to try again.");
    return true;
  }

  setPitch(note: string, tuning: TanpuraTuning) {
    if (this.disposed) return;
    const index = Math.max(0, TANPURA_NOTES.findIndex(value => value === note));
    const sa = 130.81278265 * 2 ** (index / 12);
    [tuning === "Pa" ? 1.5 : 4 / 3, 2, 2.002, 1].forEach((ratio, i) => {
      this.strings[i].frequency.setTargetAtTime(sa * ratio, this.context.currentTime, 0.035);
    });
  }

  setVolume(volume: number) {
    if (!this.disposed) this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.context.currentTime, 0.04);
  }

  stop() {
    if (this.disposed) return;
    this.disposed = true;
    this.oscillators.forEach(oscillator => { oscillator.stop(); oscillator.disconnect(); });
    this.master.disconnect();
    void this.context.close().catch(() => {});
  }
}
