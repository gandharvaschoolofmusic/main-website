import { db } from "@/lib/db";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { matches, rules, eligible } from "@/lib/whatsapp/catalog";
import { AutomationForm, TemplateEditor } from "./AutomationForms";

const card = "min-w-0 rounded-2xl bg-white p-5 shadow-xs";
const btn =
  "min-h-11 rounded-xl bg-[#55208C] px-4 text-sm font-semibold text-white disabled:opacity-40";
const input =
  "min-h-11 min-w-0 max-w-full rounded-xl bg-[#F6F5FA] px-3 text-sm";
export async function Automations() {
  const { config } = cloudConfig();
  const phoneId = config?.WHATSAPP_PHONE_NUMBER_ID;
  const [templates, settings, jobs] = config
    ? await Promise.all([
        db.whatsAppTemplate.findMany({
          where: { account: config.WHATSAPP_BUSINESS_ACCOUNT_ID },
          orderBy: { name: "asc" },
        }),
        db.whatsAppRule.findMany({ where: { phoneId } }),
        db.whatsAppJob.findMany({
          where: { phoneId },
          orderBy: { updatedAt: "desc" },
          take: 30,
        }),
      ])
    : [[], [], []];
  const live =
    config &&
    process.env.CRON_SECRET &&
    process.env.WHATSAPP_SEND_ENABLED === "true" &&
    process.env.WHATSAPP_AUTOMATION_ENABLED === "true";
  return (
    <div className="space-y-5 text-[#211831]">
      <header className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 text-sm font-semibold text-[#55208C]">
        <h1 className="text-xl font-bold text-[#211831]">WhatsApp</h1>
        <a href="?view=inbox">Inbox</a>
        <span className="rounded-xl bg-[#F0E9FC] px-3 py-2">Automations</span>
        <a href="?view=settings">Settings</a>
      </header>
      <div className="grid items-start gap-4 xl:grid-cols-[1.35fr_1fr]">
        <section className={card}>
          <h2 className="text-xl font-bold">Automation rules</h2>
          <p className="my-2 text-sm text-slate-600">
            Only matching approved utility templates can run. Recipients must
            opt in with START.
          </p>
          {!live && (
            <p className="my-3 rounded-xl bg-[#FFF0CC] p-3 text-sm text-[#804505]">
              {config
                ? "Scheduler paused. Check the sending switches and cron secret."
                : "Connect the Cloud API in Settings to sync templates."}
            </p>
          )}
          <div className="divide-y divide-slate-100">
            {rules.map((r) => {
              const current = settings.find((x) => x.trigger === r.trigger);
              const options = templates.filter((t) => matches(t, r.trigger));
              return (
                <div className="space-y-2 py-4" key={r.trigger}>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold">{r.title}</h3>
                    <span
                      className={
                        "rounded-full px-3 py-1 text-xs font-semibold " +
                        (current?.enabled
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-slate-100 text-slate-600")
                      }
                    >
                      {current?.enabled ? "On" : "Off"}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {r.timing} · {r.audience}
                  </p>
                  <AutomationForm>
                    <input name="trigger" type="hidden" value={r.trigger} />
                    {current?.enabled ? (
                      <>
                        <input
                          name="templateId"
                          type="hidden"
                          value={current.templateId}
                        />
                        <span className="flex-1 break-all text-sm">
                          {r.name} ·{" "}
                          {
                            options.find((o) => o.id === current.templateId)
                              ?.language
                          }
                        </span>
                      </>
                    ) : (
                      <select
                        name="templateId"
                        aria-label={r.title}
                        disabled={!options.length}
                        className={input + " flex-1"}
                      >
                        {options.length ? (
                          options.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} · {t.language}
                            </option>
                          ))
                        ) : (
                          <option>{r.name} · unavailable</option>
                        )}
                      </select>
                    )}
                    <button
                      className={btn}
                      name="op"
                      value={current?.enabled ? "disable" : "enable"}
                      disabled={!current?.enabled && !options.length}
                    >
                      {current?.enabled ? "Turn off" : "Turn on"}
                    </button>
                  </AutomationForm>
                  {current?.enabled &&
                    (r.trigger === "payment" || r.trigger === "expiry") && (
                      <AutomationForm>
                        <input type="hidden" name="trigger" value={r.trigger} />
                        <input
                          className={input + " flex-1"}
                          required
                          name="reference"
                          aria-label="Record ID"
                          placeholder={
                            r.trigger === "payment"
                              ? "Payment ID"
                              : "Enrollment ID"
                          }
                        />
                        <label className="grid gap-1 text-xs">
                          {r.trigger === "payment"
                            ? "Payment due"
                            : "Package expires"}
                          <input
                            type="date"
                            name="date"
                            required
                            className={input}
                          />
                        </label>
                        <button name="op" value="schedule" className={btn}>
                          Schedule
                        </button>
                        <small className="w-full text-slate-600">
                          Notices run from 9 am IST. Scheduling a different date
                          replaces a pending notice for this record.
                        </small>
                      </AutomationForm>
                    )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-600">
            Turning a rule off cancels its pending reminders. Free trials do not
            create teacher payouts.
          </p>
        </section>
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Template library</h2>
            <AutomationForm>
              <button className={btn} name="op" value="sync" disabled={!config}>
                Sync with Meta
              </button>
            </AutomationForm>
          </div>
          {config && <TemplateEditor />}
          {!templates.length && (
            <p className="mt-5 text-sm text-slate-600">
              No templates synced yet.
            </p>
          )}
          {templates.map((t) => (
            <div
              key={t.id}
              className="mt-4 rounded-xl bg-[#F8F7FC] p-4 text-sm"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="break-all">{t.name}</strong>
                <span
                  className={
                    "rounded-full px-2 py-1 text-xs " +
                    (eligible(t)
                      ? "bg-emerald-100 text-emerald-900"
                      : t.status === "REJECTED"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-900")
                  }
                >
                  {t.status}
                </span>
              </div>
              <small>
                {t.category} · {t.language}
              </small>
              <p className="my-2 whitespace-pre-wrap break-words">{t.body}</p>
              {(!t.supported || t.category !== "UTILITY") && (
                <small>
                  View only · requires a utility template with a text body.
                </small>
              )}
              {t.status === "REJECTED" && (
                <>
                  <p className="text-rose-800">
                    {t.reason || "Review this template in WhatsApp Manager."}
                  </p>
                  {t.supported && t.category === "UTILITY" && (
                    <TemplateEditor template={t} />
                  )}
                </>
              )}
            </div>
          ))}
        </section>
      </div>
      <section className={card}>
        <h2 className="text-lg font-bold">Recent reminders</h2>
        {!jobs.length && (
          <p className="mt-3 text-sm text-slate-600">
            No scheduled reminders yet.
          </p>
        )}
        {jobs.map((j) => (
          <div
            key={j.id}
            className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-3 text-sm"
          >
            <strong>{rules.find((r) => r.trigger === j.trigger)?.title}</strong>
            <span>
              {j.audience} · {j.recordId.slice(-8)}
            </span>
            <span>
              {j.runAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
              IST
            </span>
            <span className="ml-auto">
              {j.state.replaceAll("_", " ")} · {j.attempts} attempts
            </span>
            {j.state === "READY" && (
              <AutomationForm>
                <input type="hidden" name="id" value={j.id} />
                <button className="text-[#55208C]" name="op" value="cancel">
                  Cancel
                </button>
              </AutomationForm>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
