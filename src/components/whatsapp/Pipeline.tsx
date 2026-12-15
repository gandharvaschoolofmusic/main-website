"use client";
import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, MessageCircle, Clock3 } from "lucide-react";
import type { Board } from "@/lib/whatsapp/queries";
import { editLead } from "@/actions/whatsapp-queries";

type Row = Board["rows"][number];
const titles = [
  "Query created",
  "No response",
  "Trial booked",
  "Trial done",
  "Purchased",
  "Not purchased",
];
const tones = [
  "bg-amber-100 text-amber-900",
  "bg-slate-200 text-slate-700",
  "bg-blue-100 text-blue-800",
  "bg-teal-100 text-teal-800",
  "bg-green-100 text-green-800",
  "bg-red-100 text-red-800",
];
const field =
  "min-w-0 rounded-xl bg-[#F5F2FA] px-3 py-2.5 text-sm text-[#241935]";
const button =
  "rounded-xl bg-[#522087] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const date = (n: number) =>
  new Date(n).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
const iso = (n?: number) =>
  n ? new Date(n + 19800000).toISOString().slice(0, 16) : "";
export function Pipeline({
  data,
  admin,
  initial,
}: {
  data: Board;
  admin: boolean;
  initial: string | null;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [row, setRow] = useState<Row | undefined>(() =>
    data.rows.find((r) => r.key === initial),
  );
  const [action, setAction] = useState(row?.stage === 4 ? "dates" : "save");
  const [search, find] = useState("");
  const [owner, filter] = useState("");
  const [due, onlyDue] = useState(false);
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initial && row?.key === initial) dialog.current?.showModal();
  }, [initial, row?.key]);
  function open(r?: Row, target?: number) {
    setRow(r);
    warn("");
    setAction(
      r?.stage === 4
        ? "dates"
        : target === 5
          ? "lost"
          : target === 2 && !r?.trialId
            ? "trial"
            : target === 4
              ? "purchase"
              : "save",
    );
    dialog.current?.showModal();
  }
  const rows = data.rows.filter(
    (r) =>
      (!owner || (r.ownerId || "-") === owner) &&
      (!due || r.due) &&
      [r.name, r.country, r.course, r.owner, r.trialCode]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const locked =
    !!row &&
    (!row.editable || (row.stage === 4 && (!row.packageId || !data.manager)));
  const purchase =
    row?.trialId && row.stage !== 5 && !row.packageId && admin && !locked ? (
      <a
        className="block rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"
        href={
          "/admin/enrollments?direct=true&trialId=" +
          encodeURIComponent(row.trialId)
        }
      >
        Create package in enrollment planner →
      </a>
    ) : null;
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">Query pipeline</h1>
          <p className="text-sm text-slate-600">
            From first message to enrollment · {rows.length} queries
          </p>
        </div>
        <input
          type="search"
          aria-label="Search queries"
          placeholder="Search queries"
          className={field + " bg-white!"}
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label="Filter by owner"
          value={owner}
          onChange={(e) => filter(e.target.value)}
          className={field + " bg-white!"}
        >
          <option value="">All owners</option>
          <option value="-">Unassigned</option>
          {data.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          className={button + " flex items-center gap-1"}
          disabled={!data.me}
          onClick={() => open()}
        >
          <Plus size={16} />
          New query
        </button>
      </header>
      {initial && !data.rows.some((r) => r.key === initial) && (
        <p role="status">This chat has no query yet.</p>
      )}
      <div className="grid grid-cols-1 gap-2 pb-2 min-[961px]:min-h-[48vh] min-[961px]:grid-cols-[repeat(6,minmax(175px,1fr))] min-[961px]:overflow-x-auto">
        {titles.map((title, i) => {
          const list = rows.filter((r) => r.stage === i);
          return (
            <section
              key={title}
              className="space-y-2 rounded-2xl bg-[#EDE9F8] p-2"
              onDragOver={(e) => {
                if ([0, 2, 4, 5].includes(i)) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const r = rows.find(
                  (x) => x.key === e.dataTransfer.getData("text/plain"),
                );
                if (r && r.editable) open(r, i);
              }}
            >
              <h2 className="flex items-center justify-between gap-1 px-1 py-2 text-xs font-bold">
                <span className={"rounded-full px-2 py-1 " + tones[i]}>
                  {title}
                </span>
                {list.length}
              </h2>
              {list.map((r) => (
                <article
                  key={r.key}
                  draggable={r.editable}
                  onDragStart={(e) =>
                    e.dataTransfer.setData("text/plain", r.key)
                  }
                  className="rounded-xl bg-white p-3 shadow-xs hover:shadow-md"
                >
                  <button
                    className="grid w-full gap-1 text-left text-xs text-slate-600"
                    onClick={() => open(r)}
                  >
                    <strong className="break-words text-sm text-[#271C44]">
                      {r.name}
                    </strong>
                    <span>{r.course || "Course pending"}</span>
                    <span className="flex flex-wrap items-center gap-1">
                      <b className="rounded-md bg-purple-50 px-1 text-[#55208C]">
                        {r.country || "—"}
                      </b>
                      {r.owner}
                    </span>
                    {r.stage === 5 ? (
                      <span>{r.reason || r.trialStatus}</span>
                    ) : r.packageId ? (
                      <span>
                        {r.sessions} sessions · {r.packageId.slice(-8)}
                      </span>
                    ) : r.trialDate ? (
                      <span>
                        {r.trialCode} · {r.trialStatus} · {date(r.trialDate)}
                      </span>
                    ) : null}
                    {r.due && (
                      <strong className="text-amber-800">Follow-up due</strong>
                    )}
                  </button>
                  <a
                    className="mt-3 flex items-center justify-between gap-1 text-xs text-purple-900"
                    href={"?view=inbox&chat=" + r.key}
                  >
                    <MessageCircle size={14} />
                    Open chat{" "}
                    <span className="ml-auto text-slate-500">
                      {date(r.created)}
                    </span>
                  </a>
                </article>
              ))}
              {!list.length && (
                <p className="p-2 text-xs text-slate-500">No queries</p>
              )}
            </section>
          );
        })}
      </div>
      <footer className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-4 text-sm">
        <p className="mr-auto">
          No response after {data.days} days without a reply. Trial progress
          follows school records.
        </p>
        <button
          aria-pressed={due}
          onClick={() => onlyDue(!due)}
          className={
            "flex items-center gap-2 rounded-xl px-3 py-2 " +
            (due ? "bg-purple-900 text-white" : "bg-purple-50 text-purple-900")
          }
        >
          <Clock3 size={16} />
          {due ? "Show all" : "Follow-ups due"} ·{" "}
          {data.rows.filter((r) => r.due).length}
        </button>
      </footer>
      <dialog
        ref={dialog}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,500px)] overflow-auto rounded-2xl p-6 text-[#271C44] shadow-xl backdrop:bg-black/30"
      >
        <form
          key={(row?.key || "new") + row?.version}
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setBusy(true);
            warn("");
            try {
              if (await editLead(form)) {
                dialog.current?.close();
                router.refresh();
              } else
                warn(
                  "Could not save. Check the details, owner and student account, then refresh if another staff member edited this query.",
                );
            } catch {
              warn("Connection interrupted. Refresh before retrying.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <header className="flex items-center justify-between">
            <h2 className="text-xl font-bold">
              {row ? titles[row.stage] : "New query"}
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          {row && <input type="hidden" name="key" value={row.key} />}
          <input type="hidden" name="version" value={row?.version || 0} />
          <fieldset
            disabled={locked || busy}
            className="grid gap-3 text-sm [&_label]:grid [&_label]:gap-1"
          >
            {!row && (
              <label>
                WhatsApp number with country code
                <input
                  name="phone"
                  required
                  pattern="[1-9][0-9]{6,14}"
                  placeholder="919876543210"
                  className={field}
                />
              </label>
            )}
            <label>
              Student name
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={row?.name}
                readOnly={row?.stage === 4}
                className={field}
              />
            </label>
            <div className="grid grid-cols-[1fr_100px] gap-2">
              <label>
                Course
                <input
                  name="course"
                  defaultValue={row?.course}
                  required={action === "trial"}
                  readOnly={row?.stage === 4}
                  className={field}
                />
              </label>
              <label>
                Country
                <input
                  name="country"
                  pattern="[a-zA-Z]{2}"
                  placeholder="IN"
                  defaultValue={row?.country}
                  required={action === "trial"}
                  readOnly={row?.stage === 4}
                  className={field}
                />
              </label>
            </div>
            {row?.stage === 4 ? (
              <>
                <p>
                  {row.owner} · {row.sessions} sessions · {row.packageId}
                </p>
                <input type="hidden" name="ownerId" value={row.ownerId} />
                <input type="hidden" name="action" value="dates" />
                <label>
                  Package start
                  <input
                    className={field}
                    name="start"
                    type="date"
                    required
                    defaultValue={iso(row.start).slice(0, 10)}
                  />
                </label>
                <label>
                  Expiry
                  <input
                    className={field}
                    name="expiry"
                    type="date"
                    required
                    defaultValue={iso(row.expiry).slice(0, 10)}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Owner
                  <select
                    className={field}
                    name="ownerId"
                    defaultValue={row?.ownerId || data.me}
                  >
                    {data.manager && <option value="">Unassigned</option>}
                    {data.people
                      .filter(
                        (p) => data.manager || row?.ownerId || p.id === data.me,
                      )
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Next step
                  <select
                    name="action"
                    className={field}
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                  >
                    <option value="save">Update details</option>
                    {!row?.trialId && (
                      <option value="trial">Request trial</option>
                    )}
                    {row?.stage === 5 ? (
                      <option value="reopen">Reopen query</option>
                    ) : (
                      <option value="lost">Not purchased</option>
                    )}
                    <option value="purchase">Purchased</option>
                  </select>
                </label>
                {action === "trial" && (
                  <>
                    <label>
                      Student email
                      <input
                        name="email"
                        className={field}
                        type="email"
                        required
                      />
                    </label>
                    <label>
                      Requested trial time · IST
                      <input
                        type="datetime-local"
                        className={field}
                        name="when"
                        required
                      />
                    </label>
                    <label>
                      Age group
                      <input name="age" className={field} required />
                    </label>
                    <p>
                      {admin
                        ? "A new email creates a student account."
                        : "A platform admin must create new student accounts."}{" "}
                      The school confirms the lesson separately.
                    </p>
                  </>
                )}
                {action === "lost" ? (
                  <label>
                    Reason
                    <input
                      name="reason"
                      required
                      className={field}
                      defaultValue={row?.reason}
                    />
                  </label>
                ) : (
                  action !== "purchase" && (
                    <label>
                      Follow up · IST
                      <input
                        type="datetime-local"
                        name="follow"
                        className={field}
                        defaultValue={iso(row?.follow)}
                      />
                    </label>
                  )
                )}
                {purchase ||
                  (action === "purchase" && (
                    <p>
                      Link a trial first, then ask a platform admin to complete
                      enrollment.
                    </p>
                  ))}
              </>
            )}
            <input
              type="hidden"
              name="reason"
              value={row?.reason || ""}
              disabled={action === "lost"}
            />
            <input
              type="hidden"
              name="follow"
              value=""
              disabled={row?.stage !== 4 && action !== "lost"}
            />
            {action !== "purchase" && !locked && (
              <button className={button}>
                {busy
                  ? "Saving…"
                  : action === "trial"
                    ? "Create trial request"
                    : "Save changes"}
              </button>
            )}
          </fieldset>
          {locked && (
            <p className="text-sm">You have read-only access to this query.</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </form>
      </dialog>
    </>
  );
}
