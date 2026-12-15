"use client";
import { useState, useRef } from "react";
import { FileText, X } from "lucide-react";
import { templateOptions, sendApproved } from "@/actions/whatsapp-templates";
import {
  eligible,
  slots,
  rules,
  renderTemplate,
  type CatalogEntry,
} from "@/lib/whatsapp/catalog";
import type { InboxData } from "@/lib/whatsapp/inbox";

type Thread = NonNullable<InboxData["thread"]>;

export function TemplatePicker({
  thread,
  name,
  reload,
}: {
  thread: Thread;
  name: string;
  reload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<CatalogEntry[]>([]);
  const [chosen, setChosen] = useState<CatalogEntry>();
  const [values, setValues] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef("");
  async function open() {
    dialog.current?.showModal();
    setStatus("Loading templates…");
    setChosen(undefined);
    setOptions([]);
    try {
      const data = await templateOptions();
      setOptions(data);
      setStatus(data.length ? "" : "No templates synced yet.");
    } catch {
      setStatus("Could not load the template library.");
    }
  }
  const labels = rules.find((r) => r.name === chosen?.name)?.fields;
  function choose(t: CatalogEntry) {
    const lesson = thread.details?.next;
    const rule = rules.find((r) => r.name === t.name);
    const next =
      lesson &&
      (lesson.lessonSource === "TRIAL"
        ? rule?.trigger === "trial" || rule?.trigger === "confirmation"
        : rule?.trigger === "class")
        ? lesson
        : null;
    const start = next ? new Date(next.startsAt) : null;
    const context: Record<string, string> = {
      Name: name,
      Teacher: next?.teacher.name || "",
      Course: next?.instrument || thread.details?.courses[0]?.title || "",
      "Sessions remaining": String(thread.details?.courses[0]?.remaining ?? ""),
      Date:
        start && t.name === "trial_confirmation"
          ? start.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })
          : "",
      Time: start
        ? start.toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: "Asia/Kolkata",
          }) + " IST"
        : "",
      "Billing link":
        "https://www.gandharvaschoolofmusic.com/student/dashboard/payments",
    };
    if (next)
      context["Class link"] =
        "https://www.gandharvaschoolofmusic.com/lesson/" +
        encodeURIComponent(next.id);
    setValues(
      Array.from(
        { length: slots(t.body) },
        (_, i) => context[rule?.fields[i] || ""] || "",
      ),
    );
    setChosen(t);
    request.current = crypto.randomUUID();
    setStatus("");
  }
  const disabled = !thread.enabled
    ? "Sending is disabled."
    : !thread.optedIn
      ? "A START message from this contact is required."
      : "";
  async function submit() {
    if (!chosen || busy || disabled) return;
    setBusy(true);
    try {
      const result = await sendApproved({
        id: request.current,
        key: thread.key,
        templateId: chosen.id,
        body: chosen.body,
        values,
      });
      if (result === "ACCEPTED") {
        dialog.current?.close();
        setChosen(undefined);
      } else
        setStatus(
          "Send result · " +
            result.toLowerCase().replaceAll("_", " ") +
            ". Check the conversation before retrying.",
        );
    } catch {
      setStatus("Delivery uncertain. Check the conversation before retrying.");
    } finally {
      setBusy(false);
      reload();
    }
  }
  return (
    <>
      <button type="button" onClick={open}>
        <FileText size={15} />
        Template
      </button>
      <dialog
        ref={dialog}
        className="fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,440px)] overflow-auto rounded-2xl bg-white p-5 text-left shadow-xl backdrop:bg-black/30"
      >
        <div className="flex items-center justify-between">
          <h3>Send a template</h3>
          <button
            type="button"
            aria-label="Close templates"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p className="mb-3 text-sm">{name} · Utility templates</p>
        <div className="grid gap-2">
          {options.map((t) => (
            <button
              type="button"
              key={t.id}
              disabled={!eligible(t) || busy}
              onClick={() => choose(t)}
              className={
                "flex w-full flex-wrap justify-between! rounded-xl p-3 text-left text-sm " +
                (chosen?.id === t.id ? "bg-[#F0E9FC]" : "bg-[#F6F5FA]")
              }
            >
              <span className="break-all">
                {t.name} · {t.language}
              </span>
              <small>
                {t.status !== "APPROVED"
                  ? t.status
                  : eligible(t)
                    ? "Approved"
                    : "Unsupported"}
              </small>
            </button>
          ))}
        </div>
        {chosen && (
          <div className="mt-4 grid gap-3">
            {values.map((v, i) => (
              <label key={i} className="grid gap-1 text-xs">
                {labels?.[i] || "Variable " + (i + 1)}
                <input
                  value={v}
                  disabled={busy}
                  maxLength={512}
                  onChange={(e) => {
                    request.current = crypto.randomUUID();
                    setValues(
                      values.map((x, j) => (i === j ? e.target.value : x)),
                    );
                  }}
                />
              </label>
            ))}
            <strong>Preview</strong>
            <div className="whitespace-pre-wrap break-words rounded-xl bg-[#DCF6EB] p-4">
              {renderTemplate(chosen.body, values)}
            </div>
            <button
              type="button"
              disabled={busy || !!disabled || values.some((v) => !v.trim())}
              className="rounded-xl bg-[#087958] px-4 text-white!"
              onClick={submit}
            >
              {busy ? "Sending…" : "Send template"}
            </button>
          </div>
        )}
        <div role="status" className="mt-3 text-sm text-slate-600">
          {status || disabled}
        </div>
      </dialog>
    </>
  );
}
