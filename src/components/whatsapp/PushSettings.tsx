"use client";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { pushDevice } from "@/actions/whatsapp-push";

const worker = "/whatsapp-alerts/sw.js";
export function PushSettings({ publicKey }: { publicKey: string }) {
  const [messages, setMessages] = useState(false),
    [unassigned, setUnassigned] = useState(false);
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    let stopped = false;
    async function load() {
      if (
        !publicKey ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window)
      ) {
        setNotice(
          publicKey
            ? "Use a supported browser or install the site on your home screen."
            : "Connect WhatsApp and configure web push to enable alerts.",
        );
        return;
      }
      try {
        const registration =
          await navigator.serviceWorker.getRegistration(worker);
        const sub =
          registration?.scope === location.origin + "/whatsapp-alerts/"
            ? await registration.pushManager.getSubscription()
            : null;
        const saved = sub ? await pushDevice(sub.toJSON()) : null;
        if (!stopped) {
          setMessages(saved?.messages ?? false);
          setUnassigned(saved?.unassigned ?? false);
          setBusy(false);
        }
      } catch {
        if (!stopped) setNotice("Unable to load preferences. Reload to retry.");
      }
    }
    void load();
    return () => {
      stopped = true;
    };
  }, [publicKey]);
  async function save() {
    setBusy(true);
    setNotice("");
    try {
      const enable = messages || unassigned;
      if (enable && (await Notification.requestPermission()) !== "granted") {
        setNotice("Allow notifications in browser settings and try again.");
        return;
      }
      const registration = await navigator.serviceWorker.register(worker);
      const installing = registration.installing || registration.waiting;
      if (!registration.active && installing)
        await new Promise<void>((resolve, reject) => {
          const check = () => {
            if (installing.state === "activated") resolve();
            if (installing.state === "redundant") reject();
          };
          installing.addEventListener("statechange", check);
          check();
        });
      let sub = await registration.pushManager.getSubscription();
      if (enable && !sub)
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: publicKey,
        });
      if (sub) {
        await pushDevice(sub.toJSON(), { messages, unassigned });
        if (!enable) await sub.unsubscribe();
      }
      setNotice(
        enable
          ? "Alerts saved for this browser."
          : "Alerts are off for this browser.",
      );
    } catch {
      setNotice("Could not save. Check browser permissions and retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 rounded-2xl bg-white p-5 shadow-xs">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Bell size={20} />
        Notifications
      </h2>
      <p className="text-sm text-slate-600">
        Choose alerts for this browser. Message content stays private.
      </p>
      <fieldset
        disabled={busy}
        className="flex flex-wrap items-center gap-x-6 text-sm"
      >
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-purple-800"
            checked={messages}
            onChange={(e) => setMessages(e.target.checked)}
          />
          New messages
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-purple-800"
            checked={unassigned}
            onChange={(e) => setUnassigned(e.target.checked)}
          />
          Unassigned queries
        </label>
        <button
          className="min-h-11 rounded-xl bg-[#55208c] px-4 font-semibold text-white disabled:opacity-50"
          onClick={save}
        >
          Save alerts
        </button>
      </fieldset>
      <p role="status" className="text-sm text-purple-900">
        {notice}
      </p>
    </section>
  );
}
