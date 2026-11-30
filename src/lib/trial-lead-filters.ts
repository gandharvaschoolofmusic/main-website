/** Matches the CRM's default Active Trials Only view, including completed trials awaiting conversion. */
export function isActiveTrialLead(lead: { isConverted: boolean; status: string }) {
  return !lead.isConverted && lead.status !== "NOT_CONVERTED";
}

export function trialLeadNeedsFollowUp(lead: {
  isConverted: boolean; status: string; isContacted: boolean; followUpAt?: Date | string | null;
}, now: Date) {
  return isActiveTrialLead(lead) && (
    (lead.status === "PENDING" && !lead.isContacted) ||
    (!!lead.followUpAt && new Date(lead.followUpAt).getTime() <= now.getTime())
  );
}
