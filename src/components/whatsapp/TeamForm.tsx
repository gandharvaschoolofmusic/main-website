"use client";

import { useActionState } from "react";
import { updateWhatsAppAccess } from "@/actions/whatsapp-access";

export function TeamForm({ children }: { children: React.ReactNode }) {
  const [message, submit, pending] = useActionState(updateWhatsAppAccess, "");
  return (
    <form action={submit}>
      <fieldset disabled={pending} className="flex flex-wrap items-center gap-2 disabled:opacity-60">
        {children}
      </fieldset>
      <p role="status" className="mt-1 text-xs text-slate-600">{pending ? "Saving…" : message}</p>
    </form>
  );
}
