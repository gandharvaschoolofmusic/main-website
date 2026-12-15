import { Check, MessageCircle, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { authorizeWhatsApp } from "@/lib/whatsapp/access";
import {
  permissions,
  roles,
  roleNames,
  can,
  type Permission,
} from "@/lib/whatsapp/permissions";
import { TeamForm } from "./TeamForm";
import { CloudStatus } from "./CloudStatus";
import { Inbox } from "./Inbox";
import { Pipeline } from "./Pipeline";
import { Reports } from "./Reports";
import { pipeline, followDays } from "@/lib/whatsapp/queries";
import { report } from "@/lib/whatsapp/reports";
import { Automations } from "./Automations";
import { cloudConfig } from "@/lib/whatsapp/cloud";
import { MobileShell } from "./MobileShell";
import { Classes } from "./Classes";
import { PushSettings } from "./PushSettings";
import { pushKey } from "@/lib/whatsapp/push";

const card = "min-w-0 rounded-2xl bg-white p-4 shadow-xs sm:p-6";
const control =
  "min-h-11 rounded-xl bg-[#F5F2FA] px-3 text-sm focus-visible:outline-purple-700";
const button =
  "min-h-11 cursor-pointer rounded-xl bg-[#55208C] px-4 text-sm font-semibold text-white hover:bg-[#40136F]";

export async function WhatsAppAccess({
  params,
}: {
  params: {
    view?: string;
    chat?: string;
    from?: string;
    to?: string;
    days?: string;
  };
}) {
  const { view } = params;
  const chat =
    typeof params.chat === "string" && /^[a-f0-9]{64}$/.test(params.chat)
      ? params.chat
      : null;
  const settings = view === "settings";
  const session = await auth();
  if (!session?.user?.id) return null;
  const identity = session.user;
  const data = await db
    .$transaction(
      async (tx) => {
        const role = await authorizeWhatsApp(tx, identity, "chat");
        if (!settings || !can(role, "settings"))
          return { role, members: [], events: [] };
        const members = await tx.whatsAppMember.findMany({
          select: {
            userId: true,
            role: true,
            user: { select: { name: true, email: true, isActive: true } },
          },
          orderBy: { createdAt: "asc" },
        });
        const events = await tx.whatsAppAccessEvent.findMany({
          orderBy: { createdAt: "desc" },
          take: 10,
        });
        return { role, members, events };
      },
      { isolationLevel: "RepeatableRead" },
    )
    .catch((error) => {
      if (error instanceof ForbiddenError) return null;
      throw error;
    });

  if (!data)
    return (
      <section className={card}>
        <h1 className="text-xl font-bold">WhatsApp access required</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ask the WhatsApp Owner to add your verified account. If you were just
          added, sign out and sign in again.
        </p>
      </section>
    );

  const { role, members, events } = data;
  const shell = (content: React.ReactNode) => (
    <MobileShell view={view}>{content}</MobileShell>
  );
  if (view === "queries" || view === "reports" || view === "classes") {
    const { config } = cloudConfig();
    const admin = identity.role === "ADMIN";
    return shell(
      <div className="min-w-0 space-y-5 text-[#271C44]">
        <nav className="wa-desktop flex flex-wrap items-center gap-5 rounded-2xl bg-white px-5 py-4 text-sm font-semibold">
          <strong className="text-lg">WhatsApp</strong>
          {[
            "inbox",
            "queries",
            "classes",
            "reports",
            ...(can(role, "automation") ? ["automations"] : []),
            "settings",
          ].map((v) => (
            <a
              key={v}
              href={"?view=" + v}
              className={
                v === view
                  ? "rounded-lg bg-violet-100 px-3 py-2 capitalize text-[#55208C]"
                  : "capitalize"
              }
            >
              {v}
            </a>
          ))}
        </nav>
        {!config && (
          <div className={card}>
            Connect WhatsApp in{" "}
            <a className="underline" href="?view=settings">
              settings
            </a>{" "}
            to load {view} for your business number.
          </div>
        )}
        {view === "classes" ? (
          config && <Classes config={config} day={params.from} />
        ) : view === "queries" ? (
          <Pipeline
            data={
              config
                ? await pipeline(db, identity, config)
                : {
                    rows: [],
                    people: [],
                    days: followDays(),
                    manager: can(role, "teamReports"),
                    me: "",
                  }
            }
            admin={admin}
            initial={chat}
          />
        ) : (
          config && (
            <Reports
              data={await report(
                db,
                identity,
                config.WHATSAPP_PHONE_NUMBER_ID,
                params,
              ).catch(() => null)}
            />
          )
        )}
      </div>,
    );
  }
  if (view === "automations" && can(role, "automation"))
    return shell(<Automations />);
  if (!settings)
    return shell(
      <Inbox
        initial={chat}
        role={role}
        configured={!!cloudConfig().config}
        platformAdmin={identity.role === "ADMIN"}
      />,
    );
  const owner = can(role, "manage");
  const label = (id: string | null) => {
    if (!id) return "System";
    const member = members.find((m) => m.userId === id);
    return member?.user.name || member?.user.email || id;
  };
  return shell(
    <div className="space-y-5 text-[#211831]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <MessageCircle className="text-emerald-700" />
          WhatsApp
        </h1>
        <a
          href="?view=inbox"
          className="mr-auto text-sm font-semibold text-[#55208C]"
        >
          Inbox
        </a>
        {can(role, "automation") && (
          <a
            href="?view=automations"
            className="text-sm font-semibold text-[#55208C]"
          >
            Automations
          </a>
        )}
        <span className="rounded-full bg-[#EEE5FC] px-3 py-1 text-sm font-semibold text-[#55208C]">
          {roleNames[role]}
        </span>
      </header>
      <PushSettings publicKey={cloudConfig().config ? pushKey() : ""} />
      {can(role, "settings") && <CloudStatus />}
      <div className="grid items-start gap-5 xl:grid-cols-[1.45fr_1fr]">
        <section className={card}>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck size={20} />
            {role === "EXECUTIVE"
              ? "Your permissions"
              : "Roles and permissions"}
          </h2>
          <p className="my-3 text-sm text-slate-600">
            These permissions apply to WhatsApp only.
          </p>
          {role === "EXECUTIVE" ? (
            <ul className="space-y-3">
              {(Object.keys(permissions) as Permission[])
                .filter((key) => can(role, key))
                .map((key) => (
                  <li key={key} className="flex items-center gap-2 text-sm">
                    <Check size={16} className="text-emerald-700" />
                    {permissions[key][0]}
                  </li>
                ))}
            </ul>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F6F5FA] text-xs text-slate-600">
                  <tr>
                    <th className="p-3">Permission</th>
                    {roles.map((r) => (
                      <th key={r} className="p-2 text-center">
                        {roleNames[r]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(permissions) as Permission[]).map((key) => (
                    <tr key={key} className="even:bg-[#FAF9FD]">
                      <th scope="row" className="min-w-40 p-3 font-medium">
                        {permissions[key][0]}
                      </th>
                      {roles.map((r) => (
                        <td
                          key={r}
                          data-role={roleNames[r]}
                          className="p-2 text-center"
                        >
                          <span
                            className={
                              can(r, key)
                                ? "rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800"
                                : "text-xs text-slate-500"
                            }
                          >
                            {can(r, key) ? "Yes" : "No"}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {can(role, "settings") && (
          <div className="min-w-0 space-y-5">
            <section className={card}>
              <h2 className="mb-4 text-lg font-bold">Team members</h2>
              {owner && (
                <TeamForm>
                  <input
                    className={control + " w-full"}
                    aria-label="Active verified account email"
                    name="email"
                    type="email"
                    required
                    placeholder="Verified account email"
                  />
                  <select
                    className={control}
                    name="action"
                    aria-label="WhatsApp role"
                  >
                    <option value="EXECUTIVE">Executive</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                  <button className={button}>Add member</button>
                </TeamForm>
              )}
              <ul className="divide-y divide-slate-100">
                {members.map((m) => (
                  <li key={m.userId} className="space-y-2 py-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 break-all">
                        <strong>{m.user.name || m.user.email}</strong>
                        {m.user.name && (
                          <p className="text-xs text-slate-600">
                            {m.user.email}
                          </p>
                        )}
                        {!m.user.isActive && <span>Inactive</span>}
                      </div>
                      <span className="font-medium text-[#55208C]">
                        {roleNames[m.role]}
                      </span>
                    </div>
                    {m.role !== "OWNER" &&
                      (owner || m.role === "EXECUTIVE") && (
                        <TeamForm>
                          <input type="hidden" name="userId" value={m.userId} />
                          <select
                            className={control}
                            aria-label={"Action for " + m.user.email}
                            name="action"
                            defaultValue=""
                            required
                          >
                            <option value="" disabled>
                              Choose action
                            </option>
                            {m.role === "EXECUTIVE" && (
                              <option value="SIGN_OUT">Sign out</option>
                            )}
                            {owner && (
                              <option
                                value={
                                  m.role === "ADMIN" ? "EXECUTIVE" : "ADMIN"
                                }
                              >
                                Make{" "}
                                {m.role === "ADMIN" ? "Executive" : "Admin"}
                              </option>
                            )}
                            {owner && (
                              <option value="REMOVE">Remove access</option>
                            )}
                          </select>
                          <button className={button}>Apply</button>
                        </TeamForm>
                      )}
                  </li>
                ))}
              </ul>
            </section>
            <section className={card}>
              <h2 className="font-bold">Recent access changes</h2>
              <ol className="divide-y divide-slate-100">
                {events.map((e) => (
                  <li key={e.id} className="break-words py-3 text-sm">
                    {label(e.actorId)} ·{" "}
                    {/^(RULE_|NOTICE_|QUERY_)/.test(e.action)
                      ? e.action.replaceAll("_", " ") +
                        " · " +
                        e.subjectId.slice(0, 14)
                      : e.action.startsWith("CHAT_")
                        ? e.action.slice(5).toLowerCase() +
                          " · Chat " +
                          e.subjectId.slice(0, 8)
                        : (e.action === "SIGN_OUT"
                            ? "Signed out"
                            : e.nextRole
                              ? "Assigned " + roleNames[e.nextRole] + " to"
                              : "Removed access for") +
                          " " +
                          label(e.subjectId)}
                    <p className="mt-1 text-xs text-slate-500">
                      {e.createdAt.toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      IST
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </div>
    </div>,
  );
}
