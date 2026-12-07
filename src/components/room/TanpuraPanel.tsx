"use client";

import { Music2, Play, Square } from "lucide-react";
import { TANPURA_NOTES, type TanpuraTuning } from "@/lib/tanpura-audio";
import type { useTanpura } from "@/hooks/useTanpura";
import { RoomPanel } from "./MeetPrimitives";

export function TanpuraPanel({ tanpura, onClose }: { tanpura: ReturnType<typeof useTanpura>; onClose: () => void }) {
  return <RoomPanel title="Tanpura" onClose={onClose}>
    <div className="meet-tanpura">
      <div className="meet-tanpura-summary"><Music2 size={28}/><div><strong>{tanpura.note} · {tanpura.tuning}–Sa–Sa–Sa</strong><span role="status">{tanpura.starting ? "Starting…" : tanpura.playing ? "Playing" : "Ready to play"}</span></div></div>
      <p className="meet-muted">A steady drone for your lesson. Plays on your device only; each participant can choose their own pitch and volume.</p>
      <label>Pitch (Sa)<select value={tanpura.note} onChange={event => tanpura.setNote(event.target.value)}>{TANPURA_NOTES.map(note => <option key={note} value={note}>{note}</option>)}</select></label>
      <label>First string<select value={tanpura.tuning} onChange={event => tanpura.setTuning(event.target.value as TanpuraTuning)}><option value="Pa">Pa (Pancham)</option><option value="Ma">Ma (Madhyam)</option></select></label>
      <label>Volume · {Math.round(tanpura.volume * 100)}%<input aria-label="Tanpura volume" type="range" min="0" max="100" step="1" value={Math.round(tanpura.volume * 100)} onChange={event => tanpura.setVolume(Number(event.target.value) / 100)}/></label>
      <button type="button" className="meet-primary-button" onClick={tanpura.playing || tanpura.starting ? tanpura.stop : () => void tanpura.play()}>{tanpura.playing || tanpura.starting ? <><Square size={18}/>Stop Tanpura</> : <><Play size={18}/>Play Tanpura</>}</button>
      {tanpura.error && <p role="alert">{tanpura.error}</p>}
      <p className="meet-muted">You can close this panel while it plays. Use headphones to keep the drone out of your microphone.</p>
    </div>
  </RoomPanel>;
}
