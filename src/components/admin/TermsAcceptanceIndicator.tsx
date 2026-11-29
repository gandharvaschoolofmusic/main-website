import { formatToIST } from "@/lib/timezone";

export function TermsAcceptanceIndicator({ acceptedAt, version, compact = false }: {
  acceptedAt?: string | null;
  version?: string | null;
  compact?: boolean;
}) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${acceptedAt ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}
      title={acceptedAt ? `Accepted ${formatToIST(acceptedAt)} IST${version ? ` · Version ${version}` : ""}` : "Terms and conditions have not been accepted"}>
      {acceptedAt ? "✓ Terms accepted" : "Terms pending"}
      {acceptedAt && !compact && <span className="font-normal">· {formatToIST(acceptedAt)} IST</span>}
    </span>
  );
}
