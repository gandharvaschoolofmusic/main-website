import type { WhatsAppRole } from "@prisma/client";

export const roleNames = { OWNER: "Owner", ADMIN: "Admin", EXECUTIVE: "Executive" } satisfies Record<WhatsAppRole, string>;
export const roles = Object.keys(roleNames) as WhatsAppRole[];

const all = ["OWNER", "ADMIN", "EXECUTIVE"] as const;
const managers = ["OWNER", "ADMIN"] as const;
const owner = ["OWNER"] as const;

export const permissions = {
  chat: ["Read, start and reply to chats", all],
  organize: ["Pin, label, mark unread and add notes", all],
  country: ["Edit country and flag", all],
  sendTemplate: ["Send approved templates", all],
  ownReports: ["View own reports", all],
  teamReports: ["View team reports and export", managers],
  moderate: ["Block or delete chats", managers],
  automation: ["Manage templates and rules", managers],
  signOut: ["Sign out executives", managers],
  settings: ["View settings and audit log", managers],
  reveal: ["Reveal full phone numbers", owner],
  deleteContact: ["Delete contacts", owner],
  manage: ["Manage team access", owner],
} as const;

export type Permission = keyof typeof permissions;
export function can(role: WhatsAppRole | null | undefined, permission: Permission) {
  return !!role && permissions[permission][1].some(allowed => allowed === role);
}

export function canChange(actor: WhatsAppRole, target: WhatsAppRole | null, action: string) {
  if (action === "SIGN_OUT") return can(actor, "signOut") && target === "EXECUTIVE";
  if (!can(actor, "manage") || target === "OWNER") return false;
  if (action === "REMOVE") return !!target;
  return (action === "ADMIN" || action === "EXECUTIVE") && action !== target;
}
