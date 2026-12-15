"use client";

import { useActionState } from "react";
import { checkWhatsAppConnection } from "@/actions/whatsapp-cloud";

export function ConnectionCheck() {
  const [status, action, pending] = useActionState(checkWhatsAppConnection, "");
  return <form action={action} className="mt-3">
    <button disabled={pending} className="min-h-11 rounded-xl bg-[#EEE5FC] px-4 text-sm font-semibold text-[#55208C] hover:bg-[#E2D4F7]">
      {pending ? "Checking…" : "Check Meta access"}
    </button>
    <p role="status" className="mt-1 text-sm text-slate-600">{status}</p>
  </form>;
}
