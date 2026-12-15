export const rules = [
  {
    trigger: "class",
    title: "Class reminder",
    name: "class_reminder_30min",
    audience: "Student and teacher",
    timing: "30 minutes before class",
    fields: ["Name", "Course", "Teacher", "Time", "Class link"],
    body: "Hi {{1}}, your {{2}} class with {{3}} starts at {{4}}. Join here: {{5}}",
  },
  {
    trigger: "trial",
    title: "Trial reminder",
    name: "trial_reminder_30min",
    audience: "Student and teacher",
    timing: "30 minutes before a free trial",
    fields: ["Name", "Course", "Teacher", "Time", "Class link"],
    body: "Hi {{1}}, your {{2}} trial with {{3}} starts at {{4}}. Join here: {{5}}",
  },
  {
    trigger: "confirmation",
    title: "Trial confirmation",
    name: "trial_confirmation",
    audience: "Student",
    timing: "When a trial lesson is assigned",
    fields: ["Name", "Course", "Date", "Time", "Teacher"],
    body: "Hi {{1}}, your free trial for {{2}} is booked on {{3}} at {{4}} with {{5}}.",
  },
  {
    trigger: "payment",
    title: "Payment reminder",
    name: "payment_due_notice",
    audience: "Student",
    timing: "On a scheduled payment date",
    fields: ["Name", "Amount", "Course or reference", "Date", "Billing link"],
    body: "Hi {{1}}, your payment of {{2}} for {{3}} is due on {{4}}. View billing details: {{5}}",
  },
  {
    trigger: "expiry",
    title: "Package expiry",
    name: "package_expiry_7day",
    audience: "Student",
    timing: "7 days before a scheduled expiry",
    fields: ["Name", "Course", "Date", "Sessions remaining"],
    body: "Hi {{1}}, your {{2}} package expires on {{3}}. You have {{4}} sessions remaining.",
  },
] as const;

export type CatalogEntry = {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  body: string;
  reason: string | null;
  supported: boolean;
};
export function slots(body: string) {
  const indexes = Array.from(body.matchAll(/\{\{(\d+)\}\}/g), (m) =>
    Number(m[1]),
  );
  if (
    body.replace(/\{\{\d+\}\}/g, "").match(/[{}]/) ||
    indexes.length > 20 ||
    indexes.some((n, i) => n !== i + 1)
  )
    return -1;
  return indexes.length;
}
export function renderTemplate(body: string, values: string[]) {
  return body.replace(
    /\{\{(\d+)\}\}/g,
    (_, index) => values[Number(index) - 1] || "…",
  );
}
export function eligible(t: CatalogEntry) {
  return (
    t.status === "APPROVED" &&
    t.category === "UTILITY" &&
    t.supported &&
    slots(t.body) >= 0
  );
}
export function matches(t: CatalogEntry, trigger: string) {
  return (
    eligible(t) &&
    rules.some(
      (r) =>
        r.trigger === trigger &&
        r.name === t.name &&
        r.fields.length === slots(t.body),
    )
  );
}
