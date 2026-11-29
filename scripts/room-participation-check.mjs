import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";

const state = globalThis.roomParticipationCheck = { user: { id: "student", role: "STUDENT" }, allowed: true, updates: [], group: null };
const mocks = {
  "@/lib/auth-helpers": `export const requireUser=async()=>{if(!globalThis.roomParticipationCheck.user)throw Error('Unauthorized');return globalThis.roomParticipationCheck.user};export const requireLessonParticipant=async()=>{const s=globalThis.roomParticipationCheck;if(!s.allowed)throw Error('Forbidden');return {lesson:{teacherId:'teacher',groupRoomId:s.group}}};`,
  "@/lib/livekit": `export const getLiveKitHttpUrl=()=> 'https://livekit.test';`,
  "livekit-server-sdk": `export class RoomServiceClient { async updateParticipant(room,identity,options){globalThis.roomParticipationCheck.updates.push({room,identity,options})} async listParticipants(){return [{identity:'student',attributes:{'gsm.handRaisedAt':'1'}},{identity:'teacher',attributes:{'gsm.handRaisedAt':'2'}},{identity:'observer',attributes:{}}]}}`,
};
const bundle = await build({ stdin: { contents: `export * from './src/actions/room-participation';export * from './src/lib/room-participation';`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
  plugins: [{ name: "boundaries", setup(b) {
    b.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : null);
    b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "js" }));
  } }],
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { setLessonHandRaised: setHand, lowerAllLessonHands: lowerAll, parseRoomReaction: parse, RAISED_HAND_ATTRIBUTE: key } = mod.exports;
await setHand("lesson", "student", true);
assert.ok(Number(state.updates.at(-1).options.attributes[key]) > 0);
assert.deepEqual(Object.keys(state.updates.at(-1).options), ["attributes"], "Role metadata cannot be modified");
await setHand("lesson", "student:companion:device", false);
assert.equal(state.updates.at(-1).options.attributes[key], "");
for (const action of [() => setHand("lesson", "teacher", true), () => setHand("lesson", "teacher", false), () => setHand("lesson", "student-other", true), () => lowerAll("lesson")]) await assert.rejects(action);
state.user = { id: "teacher", role: "TEACHER" };
await setHand("lesson", "student", false);
await assert.rejects(() => setHand("lesson", "student", true));
await lowerAll("lesson");
assert.deepEqual(state.updates.slice(-2).map(u => u.identity), ["student", "teacher"]);
state.group = "group-room"; state.user = { id: "admin", role: "ADMIN" };
await lowerAll("lesson");
assert.equal(state.updates.at(-1).room, "group-room");
state.allowed = false;
await assert.rejects(() => setHand("lesson", "admin", true));
state.user = null;
await assert.rejects(() => lowerAll("lesson"));

const encode = value => new TextEncoder().encode(JSON.stringify(value));
const packet = { id: "test", emoji: "👍", sentAt: Date.now() };
assert.deepEqual(parse(encode(packet)), packet);
for (const bad of [null, {}, { ...packet, emoji: "<script>" }, { ...packet, sentAt: Date.now() - 6000 }, { ...packet, sentAt: Date.now() + 6000 }, { ...packet, id: "a".repeat(600) }]) assert.equal(parse(encode(bad)), null);
assert.equal(parse(new TextEncoder().encode("invalid JSON")), null);
console.log("PASS: own-hand changes, teacher/admin moderation, companion/group rooms, unauthorized requests, unchanged role metadata, reaction allowlist and stale/oversized packet rejection");
