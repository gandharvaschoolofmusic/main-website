import policyContent from "@/content/teacher-terms.json";
import { TermsAcceptanceIndicator } from "./TermsAcceptanceIndicator";
const policy: Array<{ type: string; text?: string; rows?: string[][] }> = policyContent;

export function TeacherTermsReview({ acceptedAt, version }: { acceptedAt?: string | null; version?: string | null }) {
  return <section className="space-y-5 rounded-2xl bg-white p-5 sm:p-6">
    <h2 className="font-serif text-xl font-bold text-heading">Teacher Terms &amp; Conditions</h2>
    <TermsAcceptanceIndicator acceptedAt={acceptedAt} version={version} />
    <label className="flex items-start gap-3 rounded-xl bg-purple-50 p-4 text-sm text-heading">
      <input type="checkbox" checked={!!acceptedAt} disabled className="mt-1 h-4 w-4 accent-primary" />
      I have read and agree to the Teacher Terms &amp; Conditions.
    </label>
    <p className="text-xs text-body">{acceptedAt ? "The teacher has accepted the complete agreement." : "The complete agreement is pending."} This is a read-only record of the teacher&apos;s agreement.</p>
    {version && <p className="break-all text-xs text-body">Accepted policy version: {version}</p>}
    <details className="rounded-xl bg-neutral-50 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-primary">Read current teacher terms</summary>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-body">
        {policy.map((block, index) => block.type === "table" && block.rows ? (
          <div className="overflow-x-auto" key={index}><table className="w-full text-left"><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td className="p-2 align-top whitespace-pre-line" key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
        ) : <p key={index} className="whitespace-pre-line">{block.text}</p>)}
      </div>
    </details>
  </section>;
}
