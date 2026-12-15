import { cloudConfig } from "@/lib/whatsapp/cloud";
import { db } from "@/lib/db";
import { ConnectionCheck } from "./ConnectionCheck";

export async function CloudStatus() {
  const { config, missing } = cloudConfig();
  const where = { phoneId: config?.WHATSAPP_PHONE_NUMBER_ID };
  const [message, receipt] = config ? await Promise.all([
    db.whatsAppMessage.findFirst({ where: { ...where, direction: "IN" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.whatsAppReceipt.findFirst({ where, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]) : [null, null];
  const time = (date?: Date) => date ? date.toLocaleString("en-IN", {timeZone: "Asia/Kolkata"}) + " IST" : "None received";
  return <section className="rounded-2xl bg-white p-5 shadow-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">WhatsApp Cloud API</h2>
      <span className="rounded-full bg-[#F5F2FA] px-3 py-1 text-xs font-semibold text-[#55208C]">
        {!config ? "Setup required" : process.env.WHATSAPP_SEND_ENABLED === "true" ? "Sending enabled" : "Receive only"}
      </span>
    </div>
    <p className="mt-2 text-sm text-slate-600">Webhook path <code className="break-all">/api/webhooks/whatsapp</code></p>
    {!config ? <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-[#55208C]">Missing or invalid server settings ({missing.length})</summary>
      <ul className="mt-2 space-y-1">{missing.map(name => <li className="break-all font-mono text-xs" key={name}>{name}</li>)}</ul>
    </details> : <>
      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
        <p>Last incoming message · {time(message?.createdAt)}</p>
        <p>Last delivery update · {time(receipt?.createdAt)}</p>
      </div>
      <ConnectionCheck />
    </>}
  </section>;
}
