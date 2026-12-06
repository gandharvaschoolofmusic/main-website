import { studentPolicyBody, studentAcknowledgement, studentMediaConsentLabel, studentMediaDeclineLabel } from "@/lib/student-terms-content";
import { formatToIST } from "@/lib/timezone";
import { TermsAcceptanceIndicator } from "./TermsAcceptanceIndicator";
const policy: Array<{ type: string; text?: string; rows?: string[][] }> = studentPolicyBody;

export function StudentTermsReview({ acceptedAt, version, mediaConsent, mediaConsentUpdatedAt, mediaConsentVersion }: {
  acceptedAt?: string | null; version?: string | null; mediaConsent?: boolean | null; mediaConsentUpdatedAt?: string | null; mediaConsentVersion?: string | null;
}) {
  return <section className="space-y-5 rounded-2xl bg-white p-5 sm:p-6">
    <h2 className="font-serif text-xl font-bold text-heading">Student Terms &amp; Conditions</h2>
    <TermsAcceptanceIndicator acceptedAt={acceptedAt} version={version} />
    <label className="flex items-start gap-3 rounded-xl bg-purple-50 p-4 text-sm text-heading">
      <input type="checkbox" checked={!!acceptedAt} disabled className="mt-1 h-4 w-4 accent-primary" />
      {studentAcknowledgement}
    </label>
    <p className="text-xs text-body">The portal records one agreement for the complete policy, not separate ticks for each clause. {acceptedAt ? "The student/guardian has accepted the agreement." : "The complete agreement is pending."} Photo/video consent is recorded separately below.</p>
    {version && <p className="break-all text-xs text-body">Accepted policy version: {version}</p>}
    <fieldset disabled className="space-y-3 rounded-xl bg-purple-50 p-4 text-sm text-heading">
      <legend className="font-semibold">Photo/video consent</legend>
      <label className="flex items-start gap-3"><input type="checkbox" checked={mediaConsent === true} readOnly className="mt-1 h-4 w-4 shrink-0 accent-primary" />{studentMediaConsentLabel}</label>
      <label className="flex items-start gap-3"><input type="checkbox" checked={mediaConsent === false} readOnly className="mt-1 h-4 w-4 shrink-0 accent-primary" />{studentMediaDeclineLabel}</label>
      <p className="text-xs text-body">{mediaConsent == null ? "No preference recorded. Consent has not been given." : mediaConsent ? "Consent given by student/guardian." : "Consent declined by student/guardian."} Admin view only.</p>
      {mediaConsentUpdatedAt && <p className="text-xs text-body">Updated {formatToIST(mediaConsentUpdatedAt)}</p>}
      {mediaConsentVersion && <p className="break-all text-xs text-body">Consent policy version: {mediaConsentVersion}</p>}
    </fieldset>
    <details className="rounded-xl bg-neutral-50 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-primary">Read current student terms</summary>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-body">
        {policy.map((block, index) => block.type === "table" && block.rows ? (
          <div className="overflow-x-auto" key={index}><table className="w-full text-left"><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td className="p-2 align-top whitespace-pre-line" key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
        ) : <p key={index} className="whitespace-pre-line">{block.text}</p>)}
      </div>
    </details>
  </section>;
}
