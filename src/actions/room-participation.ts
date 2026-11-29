"use server";

import { RoomServiceClient } from "livekit-server-sdk";
import { requireUser, requireLessonParticipant } from "@/lib/auth-helpers";
import { getLiveKitHttpUrl } from "@/lib/livekit";
import { RAISED_HAND_ATTRIBUTE } from "@/lib/room-participation";

async function participationContext(lessonId: string) {
  const user = await requireUser();
  const { lesson } = await requireLessonParticipant(lessonId, user.id);
  return {
    user, canModerate: user.role === "ADMIN" || lesson.teacherId === user.id,
    roomName: lesson.groupRoomId || `lesson-${lessonId}`,
    service: new RoomServiceClient(getLiveKitHttpUrl(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET),
  };
}

export async function setLessonHandRaised(lessonId: string, identity: string, raised: boolean) {
  if (typeof identity !== "string" || !identity || typeof raised !== "boolean") throw new Error("Invalid hand update.");
  const { user, canModerate, roomName, service } = await participationContext(lessonId);
  const own = identity === user.id || identity.startsWith(`${user.id}:companion:`);
  if (!own && (raised || !canModerate)) throw new Error("You can only raise or lower your own hand.");
  // Server-owned attributes preserve role metadata and synchronize to late joiners.
  await service.updateParticipant(roomName, identity, {
    attributes: { [RAISED_HAND_ATTRIBUTE]: raised ? String(Date.now()) : "" },
  });
}

export async function lowerAllLessonHands(lessonId: string) {
  const { canModerate, roomName, service } = await participationContext(lessonId);
  if (!canModerate) throw new Error("Only the lesson teacher or an admin can lower everyone's hands.");
  const participants = await service.listParticipants(roomName);
  const results = await Promise.allSettled(participants.filter(p => p.attributes[RAISED_HAND_ATTRIBUTE]).map(p =>
    service.updateParticipant(roomName, p.identity, { attributes: { [RAISED_HAND_ATTRIBUTE]: "" } }),
  ));
  if (results.some(result => result.status === "rejected")) throw new Error("Some hands could not be lowered. Please try again.");
}
