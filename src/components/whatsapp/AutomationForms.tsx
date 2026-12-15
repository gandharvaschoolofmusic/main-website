"use client";
import { useActionState, useState } from "react";
import { manageTemplates } from "@/actions/whatsapp-templates";
import { rules, slots, type CatalogEntry } from "@/lib/whatsapp/catalog";

export const field =
  "min-h-11 min-w-0 max-w-full rounded-xl bg-[#F6F5FA] px-3 py-2 text-sm";
export const primary =
  "min-h-11 cursor-pointer rounded-xl bg-[#55208C] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";

export function AutomationForm({ children }: { children: React.ReactNode }) {
  const [message, action, pending] = useActionState(manageTemplates, "");
  return (
    <form action={action}>
      <fieldset
        disabled={pending}
        className="flex min-w-0 flex-wrap items-center gap-2 disabled:opacity-50"
      >
        {children}
      </fieldset>
      <div role="status" className="mt-1 text-xs text-slate-600">
        {pending ? "Working…" : message}
      </div>
    </form>
  );
}
export function TemplateEditor({ template }: { template?: CatalogEntry }) {
  const [body, setBody] = useState(template?.body || rules[0].body);
  const count = slots(body);
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-[#55208C]">
        {template ? "Edit and resubmit" : "New template"}
      </summary>
      <AutomationForm>
        <input type="hidden" name="op" value="submit" />
        {template && <input type="hidden" name="id" value={template.id} />}
        <label className="mt-3 grid w-full gap-1">
          Template name
          <select
            name="name"
            className={field}
            defaultValue={template?.name || rules[0].name}
            onChange={(e) =>
              setBody(rules.find((r) => r.name === e.target.value)?.body || "")
            }
          >
            {template ? (
              <option>{template.name}</option>
            ) : (
              rules.map((r) => <option key={r.name}>{r.name}</option>)
            )}
          </select>
        </label>
        <label className="grid w-full gap-1">
          Language code
          <input
            name="language"
            className={field}
            defaultValue={template?.language || "en_US"}
            required
            readOnly={!!template}
          />
        </label>
        <label className="grid w-full gap-1">
          Utility message
          <textarea
            className={field}
            rows={5}
            name="body"
            maxLength={1024}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <p className="text-xs text-slate-600">
          Use numbered variables in order. Provide fictional examples for Meta
          review.
        </p>
        {Array.from({ length: Math.max(0, count) }, (_, i) => (
          <input
            className={field + " w-full"}
            name="example"
            key={i}
            aria-label={"Example " + (i + 1)}
            placeholder={"Example for {{" + (i + 1) + "}}"}
            maxLength={200}
            required
          />
        ))}
        <button disabled={count < 0} className={primary}>
          Submit to Meta
        </button>
      </AutomationForm>
    </details>
  );
}
