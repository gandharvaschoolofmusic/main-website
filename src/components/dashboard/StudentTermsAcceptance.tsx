"use client";

import { useState } from "react";
import { acceptStudentTerms, saveStudentMediaConsent } from "@/actions/student-terms";
import { studentAcknowledgement, studentMediaConsentLabel, studentMediaDeclineLabel } from "@/lib/student-terms-content";
import { formatToIST } from "@/lib/timezone";

export function StudentTermsAcceptance({ acceptedAt, version, mediaConsent = null, mediaConsentUpdatedAt = null }: {
  acceptedAt: string | null; version: string; mediaConsent?: boolean | null; mediaConsentUpdatedAt?: string | null;
}) {
  const [savedAt, setSavedAt] = useState(acceptedAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<boolean | null>(mediaConsent);
  const [savedChoice, setSavedChoice] = useState<boolean | null>(mediaConsent);
  const [consentSavedAt, setConsentSavedAt] = useState(mediaConsentUpdatedAt);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState("");
  const accepted = Boolean(savedAt || acceptedAt);
  return <section id="student-acknowledgement" className="scroll-mt-24 rounded-xl bg-purple-50 p-5 space-y-4">
    <h2 className="font-serif text-xl font-bold text-heading">Student / Parent–Guardian Acknowledgement</h2>
    <p className="text-sm text-body">For students under 18, a parent or guardian should review and agree to these terms. This agreement does not grant the separate optional consent to promotional photos or clips.</p>
    <label className="flex items-start gap-3 text-sm font-semibold text-heading">
      <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={accepted} disabled={accepted || busy} onChange={async event => {
        if (!event.target.checked || accepted || busy) return;
        setBusy(true);
        setError("");
        try { const result = await acceptStudentTerms(version); setSavedAt(result.acceptedAt); }
        catch { setError("Could not save your agreement. Please refresh and try again."); }
        finally { setBusy(false); }
      }} />
      {studentAcknowledgement}
    </label>
    <p className="text-xs text-body" role="status">{accepted ? "Your agreement is saved. This checkbox cannot be unchecked." : busy ? "Saving your agreement…" : "Once saved, your agreement cannot be unchecked."}</p>
    {(savedAt || acceptedAt) && <p className="text-xs text-body">Accepted on {new Date((savedAt || acceptedAt)!).toISOString().slice(0, 10)} (UTC)</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <fieldset disabled={consentBusy} className="space-y-3 pt-4">
      <legend className="text-sm font-semibold text-heading">Photo/video consent (optional)</legend>
      <p className="text-xs text-body">Choose one option and save your preference. For students under 18, this choice must be made by a parent or guardian. You can update this preference later.</p>
      {[{ value: true, label: studentMediaConsentLabel }, { value: false, label: studentMediaDeclineLabel }].map(option => (
        <label key={String(option.value)} className="flex items-start gap-3 text-sm text-heading">
          <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={choice === option.value}
            onChange={event => { setChoice(event.target.checked ? option.value : null); setConsentError(""); }} />
          {option.label}
        </label>
      ))}
      <button type="button" disabled={choice === null || consentBusy || (choice === savedChoice && !!consentSavedAt)}
        className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        onClick={async () => {
          if (choice === null || consentBusy) return;
          setConsentBusy(true);
          setConsentError("");
          try {
            const result = await saveStudentMediaConsent(version, choice);
            setSavedChoice(result.consent);
            setConsentSavedAt(result.updatedAt);
          } catch { setConsentError("Could not save your preference. Please refresh and try again."); }
          finally { setConsentBusy(false); }
        }}>{consentBusy ? "Saving…" : "Save consent preference"}</button>
      <p className="text-xs text-body" role="status">{savedChoice === null ? "No photo/video consent preference saved." : `Saved preference: ${savedChoice ? "Consent given" : "Consent declined"}.`}{consentSavedAt ? ` Updated ${formatToIST(consentSavedAt)}.` : ""}{choice !== savedChoice ? " Your current selection has not been saved." : ""}</p>
      {consentError && <p role="alert" className="text-sm text-red-700">{consentError}</p>}
    </fieldset>
  </section>;
}
