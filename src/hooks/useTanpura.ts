"use client";

import { useEffect, useRef, useState } from "react";
import { TanpuraAudio, type TanpuraTuning } from "@/lib/tanpura-audio";

export function useTanpura(enabled = true) {
  const [note, setNote] = useState("C");
  const [tuning, setTuning] = useState<TanpuraTuning>("Pa");
  const [volume, setVolume] = useState(0.35);
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const audio = useRef<TanpuraAudio | null>(null);

  useEffect(() => () => {
    // Also cancels a pending browser audio resume when leaving the room.
    audio.current?.stop();
    audio.current = null;
  }, [enabled]);

  useEffect(() => { audio.current?.setPitch(note, tuning); }, [note, tuning]);
  useEffect(() => { audio.current?.setVolume(volume); }, [volume]);

  function stop() {
    audio.current?.stop();
    audio.current = null;
    setPlaying(false);
    setStarting(false);
  }

  async function play() {
    if (!enabled || audio.current) return;
    setError("");
    setStarting(true);
    let engine: TanpuraAudio | null = null;
    try {
      engine = new TanpuraAudio(note, tuning, volume);
      audio.current = engine;
      const started = await engine.start();
      if (audio.current === engine) { setPlaying(started); setStarting(false); }
    } catch (cause) {
      engine?.stop();
      if (audio.current === engine) {
        audio.current = null;
        setStarting(false);
        setPlaying(false);
        setError(cause instanceof Error ? cause.message : "Could not start Tanpura. Please try again.");
      }
    }
  }

  return { note, setNote, tuning, setTuning, volume, setVolume, playing: enabled && playing, starting: enabled && starting, error, play, stop };
}
