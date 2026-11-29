export const RAISED_HAND_ATTRIBUTE = "gsm.handRaisedAt";
export const REACTION_TOPIC = "gsm.reaction.v1";
export const REACTION_DURATION_MS = 1800;
export const MAX_VISIBLE_REACTIONS = 12;
export const ROOM_REACTIONS = [
  { emoji: "💖", name: "Love" }, { emoji: "👍", name: "Thumbs up" },
  { emoji: "🎉", name: "Celebrate" }, { emoji: "👏", name: "Applause" },
  { emoji: "😂", name: "Laugh" }, { emoji: "😮", name: "Surprised" },
  { emoji: "😢", name: "Sad" }, { emoji: "🤔", name: "Thinking" },
  { emoji: "👎", name: "Thumbs down" },
] as const;

export interface RoomReactionPacket { id: string; emoji: string; sentAt: number }
export function parseRoomReaction(payload: Uint8Array, now = Date.now()): RoomReactionPacket | null {
  if (payload.byteLength > 512) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(payload));
    if (!value || typeof value.id !== "string" || !value.id || value.id.length > 64 ||
      !ROOM_REACTIONS.some(item => item.emoji === value.emoji) ||
      typeof value.sentAt !== "number" || !Number.isFinite(value.sentAt) || Math.abs(now - value.sentAt) > 5000) return null;
    return { id: value.id, emoji: value.emoji, sentAt: value.sentAt };
  } catch { return null; }
}
