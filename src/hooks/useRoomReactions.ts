"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, type Room, type Participant } from "livekit-client";
import { MAX_VISIBLE_REACTIONS, REACTION_DURATION_MS, REACTION_TOPIC, ROOM_REACTIONS, parseRoomReaction, type RoomReactionPacket } from "@/lib/room-participation";

export interface FloatingReaction { id: string; emoji: string; name: string; lane: number }

export function useRoomReactions(room: Room, enabled: boolean) {
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const enabledRef = useRef(enabled);
  const sequence = useRef(0);
  const lastSent = useRef(0);
  const lastReceived = useRef(new Map<string, { id: string; at: number }>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => { enabledRef.current = enabled; }, [enabled]);

  const show = useCallback((packet: RoomReactionPacket, participant: Participant) => {
    if (!enabledRef.current) return;
    const previous = lastReceived.current.get(participant.identity);
    const now = Date.now();
    if (previous && (previous.id === packet.id || now - previous.at < 400)) return;
    lastReceived.current.set(participant.identity, { id: packet.id, at: now });
    const id = `${participant.identity}:${packet.id}`;
    if (timers.current.size >= MAX_VISIBLE_REACTIONS) {
      const oldest = timers.current.keys().next().value!;
      clearTimeout(timers.current.get(oldest));
      timers.current.delete(oldest);
    }
    const reaction = { id, emoji: packet.emoji, name: participant.isLocal ? "You" : participant.name || "Participant", lane: sequence.current++ % 6 };
    setFloatingReactions(current => [...current.slice(-(MAX_VISIBLE_REACTIONS - 1)), reaction]);
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      setFloatingReactions(current => current.filter(item => item.id !== id));
    }, REACTION_DURATION_MS));
  }, []);

  useEffect(() => {
    const pending = timers.current;
    const received = lastReceived.current;
    const clear = () => { pending.forEach(clearTimeout); pending.clear(); received.clear(); setFloatingReactions([]); };
    // The sender is supplied by LiveKit, never taken from the message payload.
    const receive = (payload: Uint8Array, participant?: Participant, _kind?: unknown, topic?: string) => {
      if (topic !== REACTION_TOPIC || !participant) return;
      const packet = parseRoomReaction(payload);
      if (packet) show(packet, participant);
    };
    const left = (participant: Participant) => received.delete(participant.identity);
    room.on(RoomEvent.DataReceived, receive);
    room.on(RoomEvent.ParticipantDisconnected, left);
    room.on(RoomEvent.Disconnected, clear);
    return () => {
      room.off(RoomEvent.DataReceived, receive);
      room.off(RoomEvent.ParticipantDisconnected, left);
      room.off(RoomEvent.Disconnected, clear);
      pending.forEach(clearTimeout); pending.clear(); received.clear();
    };
  }, [room, show]);

  const sendReaction = useCallback(async (emoji: string) => {
    if (!ROOM_REACTIONS.some(item => item.emoji === emoji) || Date.now() - lastSent.current < 400) return;
    lastSent.current = Date.now();
    const packet = { id: crypto.randomUUID(), emoji, sentAt: Date.now() };
    const sending = room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(packet)), { reliable: false, topic: REACTION_TOPIC });
    show(packet, room.localParticipant);
    await sending;
  }, [room, show]);

  return { floatingReactions: enabled ? floatingReactions : [], sendReaction };
}
