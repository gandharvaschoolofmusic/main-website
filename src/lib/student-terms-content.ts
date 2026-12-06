import content from "@/content/student-terms.json";

const acknowledgementIndex = content.findIndex(block => block.text === "Student / Parent–Guardian Acknowledgement");
// Keep the source document unchanged so existing acceptance versions remain valid.
export const studentPolicyBody = content.slice(0, acknowledgementIndex);
const choices = content.slice(acknowledgementIndex + 1).map(block => (block.text || "").replace(/^\u2610\s*/, ""));
export const studentAcknowledgement = choices[0];
export const studentMediaConsentLabel = choices[1];
export const studentMediaDeclineLabel = choices[2];
