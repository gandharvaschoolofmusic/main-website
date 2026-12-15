"use client";

import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  CheckCheck,
  EllipsisVertical,
  Lock,
  MessageCircle,
  Pin,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { WhatsAppRole } from "@prisma/client";
import { fetchInbox, changeChat } from "@/actions/whatsapp-inbox";
import { replyToWhatsApp } from "@/actions/whatsapp-cloud";
import type { InboxCommand, InboxData } from "@/lib/whatsapp/inbox";
import { can, roleNames } from "@/lib/whatsapp/permissions";
import s from "./Inbox.module.css";
import { TemplatePicker } from "./TemplatePicker";

type Chat = InboxData["chats"][number];
type Thread = NonNullable<InboxData["thread"]>;
type Props = {
  initial: string | null;
  role: WhatsAppRole;
  configured: boolean;
  platformAdmin: boolean;
};
type Edit = (command: InboxCommand) => Promise<void>;

function date(ms: number | Date, mode: "day" | "time" | "full" = "time") {
  return new Date(ms).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...(mode === "time" ? {} : { day: "numeric", month: "short" }),
    ...(mode === "day" ? {} : { hour: "numeric", minute: "2-digit" }),
  });
}

function Avatar({ chat }: { chat: Chat }) {
  return (
    <span className={s.avatar}>
      {chat.name
        .split(" ")
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}

export function Inbox({ role, configured, platformAdmin, initial }: Props) {
  const [data, setData] = useState<InboxData | null>(null);
  const [selected, select] = useState<string | null>(initial);
  const [details, showDetails] = useState(false);
  const [query, search] = useState("");
  const [filter, setFilter] = useState("All");
  const [extra, toggleExtra] = useState(false);
  const [label, setLabel] = useState("");
  const [country, setCountry] = useState("");
  const [course, setCourse] = useState("");
  const [adding, setAdding] = useState(false);
  const [limit, setLimit] = useState(60);
  const [depth, setDepth] = useState(60);
  const [revision, refresh] = useState(0);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [revealed, reveal] = useState<{ key: string; phone: string } | null>(
    null,
  );
  const manager = can(role, "settings");
  const active = data?.chats.find((c) => c.key === selected);
  const thread = data?.thread?.key === selected ? data.thread : null;
  const backRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!details) return;
    backRef.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        showDetails(false);
        reveal(null);
      }
    };
    document.addEventListener("keydown", escape);
    const menu = menuRef.current;
    return () => {
      document.removeEventListener("keydown", escape);
      requestAnimationFrame(() => menu?.focus({ preventScroll: true }));
    };
  }, [details]);
  useEffect(() => {
    if (!thread || !active?.unread || details || document.hidden) return;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      changeChat({ op: "read", key: thread.key, through: active.asOf })
        .then(() => {
          setData(
            (current) =>
              current && {
                ...current,
                chats: current.chats.map((c) =>
                  c.key === thread.key && c.asOf === active.asOf
                    ? { ...c, unread: 0 }
                    : c,
                ),
              },
          );
        })
        .catch(() => setError("Could not mark this conversation read."));
    }, 500);
    return () => clearTimeout(timer);
  }, [active, thread, details]);
  useEffect(() => {
    if (!configured) return;
    let stopped = false,
      busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const result = await fetchInbox(selected, limit, depth);
        if (stopped) return;
        setData(result);
        setFailed(false);
      } catch {
        if (!stopped) {
          setFailed(true);
          setData(null);
          reveal(null);
        }
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = setInterval(load, 10000);
    document.addEventListener("visibilitychange", load);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [configured, selected, limit, depth, revision]);

  const open = (key: string | null) => {
    select(key);
    showDetails(false);
    reveal(null);
    setDepth(60);
    setError("");
  };
  async function edit(command: InboxCommand) {
    setError("");
    try {
      const result = await changeChat(command);
      if (result.number) reveal({ key: result.key, phone: result.number });
      if (command.op === "new") {
        open(result.key);
        setAdding(false);
        search("");
        setFilter("All");
        setCountry("");
        setCourse("");
        setLabel("");
      }
      if (command.op === "unread") open(null);
      refresh((v) => v + 1);
    } catch {
      setError(
        "Change not saved. Check the input and your access, then retry.",
      );
    }
  }
  const chats = data?.chats ?? [];
  const unread = chats.filter((c) => c.unread).length;
  const shown = chats.filter(
    (c) =>
      (filter === "All" ||
        (filter === "Unread" && c.unread) ||
        (filter === "Mine" && c.mine) ||
        (filter === "Unassigned" && c.unassigned) ||
        (filter === "Queries" && c.type === "Query") ||
        (filter === "Pinned" && c.pinned) ||
        (filter === "Notes" && c.hasNotes)) &&
      (!label || c.label === label) &&
      (!country || c.country === country) &&
      (!course || c.courses.includes(course)) &&
      [
        c.name,
        c.masked,
        c.record,
        c.key.slice(0, 8),
        c.label,
        c.country,
        ...c.courses,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function picker(
    title: string,
    values: string[],
    value: string,
    set: (v: string) => void,
  ) {
    return (
      <select
        aria-label={title}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">{title}</option>
        {[...new Set(values.filter(Boolean))].sort().map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    );
  }
  return (
    <div className={s.root} data-admin={platformAdmin}>
      <header className={s.nav}>
        <h1>WhatsApp</h1>
        <span className={s.chip}>Inbox</span>
        <a href="?view=queries">Queries</a>
        <a href="?view=classes">Classes</a>
        <a href="?view=reports">Reports</a>
        {manager && <a href="?view=automations">Automations</a>}
        <a href="?view=settings">{manager ? "Settings" : "My access"}</a>
        <small>{roleNames[role]}</small>
      </header>
      {(failed || error) && (
        <div role="alert" className={s.alert}>
          {failed
            ? "Unable to load chats. Check your session and connection."
            : error}
          <button
            onClick={() => {
              setError("");
              refresh((v) => v + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      <div
        className={s.grid}
        data-panel={details ? "details" : selected ? "chat" : "list"}
      >
        <section className={s.list}>
          <div className={s.row}>
            <h2>Chats</h2>
            <button
              disabled={!configured}
              className={s.primary}
              onClick={() => setAdding(!adding)}
            >
              {adding ? <X size={16} /> : <Plus size={16} />}{" "}
              {adding ? "Cancel" : "New chat"}
            </button>
          </div>
          {adding && (
            <form
              className={s.stack}
              onSubmit={(e) => {
                e.preventDefault();
                const phone = String(
                  new FormData(e.currentTarget).get("phone"),
                ).replace(/\D/g, "");
                void edit({ op: "new", phone });
              }}
            >
              <input
                required
                type="tel"
                name="phone"
                aria-label="International phone number"
                placeholder="+91 98765 43210"
              />
              <small>
                Include the country code. Free text requires a recent incoming
                message.
              </small>
              <button className={s.primary}>Open chat</button>
            </form>
          )}
          <div className={s.search}>
            <Search size={17} />
            <input
              aria-label="Search chats"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Search name, ID or course"
            />
            <button
              aria-label="More filters"
              aria-expanded={extra}
              onClick={() => toggleExtra(!extra)}
            >
              <SlidersHorizontal size={17} />
            </button>
          </div>
          <div className={s.filters}>
            {[
              "All",
              "Unread",
              "Mine",
              "Queries",
              "Unassigned",
              "Pinned",
              "Notes",
            ].map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f}
                {f === "Unread" ? " " + unread : ""}
              </button>
            ))}
          </div>
          {(extra || label || country || course) && (
            <div className={s.filters}>
              {picker(
                "Country",
                chats.map((c) => c.country),
                country,
                setCountry,
              )}
              {picker(
                "Course",
                chats.flatMap((c) => c.courses),
                course,
                setCourse,
              )}
              {picker(
                "Label",
                chats.map((c) => c.label),
                label,
                setLabel,
              )}
            </div>
          )}
          <div className={s.scroll}>
            {!configured ? (
              <div className={s.empty}>
                <MessageCircle size={32} />
                <h3>Connect WhatsApp</h3>
                <p>
                  {manager
                    ? "Complete the Cloud API setup to receive conversations."
                    : "An administrator needs to connect the school number."}
                </p>
                {manager && <a href="?view=settings">Open settings →</a>}
              </div>
            ) : !data ? (
              <p>{failed ? "Inbox unavailable" : "Loading chats…"}</p>
            ) : !shown.length ? (
              <p>
                {chats.length ? "No matching chats" : "No conversations yet"}
              </p>
            ) : null}
            {shown.map((c) => (
              <button
                key={c.key}
                className={s.entry}
                aria-current={selected === c.key}
                onClick={() => {
                  open(c.key);
                }}
              >
                <Avatar chat={c} />
                <span className={s.summary}>
                  <span className={s.row}>
                    <strong>{c.name}</strong>
                    {c.pinned && <Pin size={14} />}
                    <small>{date(c.at, "day")}</small>
                  </span>
                  <span className={s.course}>
                    {[c.courses[0], c.record || c.key.slice(0, 8)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span>{c.preview}</span>
                  <span className={s.row}>
                    <small>{c.country}</small>
                    <span className={s.chip}>
                      {c.blocked ? "Blocked" : c.label}
                    </span>
                    {c.unread > 0 && <b>{c.unread}</b>}
                  </span>
                </span>
              </button>
            ))}
            {data?.more && limit < 1000 && (
              <button onClick={() => setLimit((v) => Math.min(1000, v + 60))}>
                Load more chats
              </button>
            )}
          </div>
        </section>
        {active && thread ? (
          <section className={s.chat}>
            <header className={s.top}>
              <button
                className={s.back}
                aria-label="Back to chats"
                onClick={() => open(null)}
              >
                <ArrowLeft size={20} />
              </button>
              <button className={s.person} onClick={() => showDetails(true)}>
                <Avatar chat={active} />
                <span>
                  <strong>{active.name}</strong>
                  <small>
                    {[active.country, active.masked, active.record]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </button>
              <button
                aria-label={active.pinned ? "Unpin" : "Pin"}
                onClick={() =>
                  edit({ op: active.pinned ? "unpin" : "pin", key: active.key })
                }
              >
                <Pin size={17} fill={active.pinned ? "currentColor" : "none"} />
              </button>
              <button
                className={s.more}
                ref={menuRef}
                aria-label="Contact details"
                onClick={() => showDetails(true)}
              >
                <EllipsisVertical size={20} />
              </button>
            </header>
            <Conversation
              key={active.key}
              chat={active}
              thread={thread}
              more={() => setDepth((v) => Math.min(2000, v + 60))}
              reload={() => refresh((v) => v + 1)}
            />
          </section>
        ) : (
          <section className={s.placeholder}>
            <MessageCircle size={36} />
            <h2>{selected ? "Opening conversation…" : "Shared inbox"}</h2>
            <p>
              {selected
                ? "Loading the latest messages."
                : "Select a chat to see messages and contact details."}
            </p>
            {selected && (
              <button onClick={() => open(null)}>Back to chats</button>
            )}
          </section>
        )}
        {active && thread && (
          <Details
            key={active.key}
            backRef={backRef}
            chat={active}
            thread={thread}
            role={role}
            admin={platformAdmin}
            phone={revealed?.key === active.key ? revealed.phone : null}
            hide={() => reveal(null)}
            edit={edit}
            close={() => {
              showDetails(false);
              reveal(null);
            }}
          />
        )}
      </div>
    </div>
  );
}

function Details({
  backRef,
  chat,
  thread,
  role,
  admin,
  phone,
  hide,
  edit,
  close,
}: {
  backRef: React.RefObject<HTMLButtonElement | null>;
  chat: Chat;
  thread: Thread;
  role: WhatsAppRole;
  admin: boolean;
  phone: string | null;
  hide: () => void;
  edit: Edit;
  close: () => void;
}) {
  const info = thread.details;
  const key = chat.key;
  return (
    <aside className={s.details}>
      <div className={s.row}>
        <button
          className={s.more}
          ref={backRef}
          onClick={close}
          aria-label="Back to conversation"
        >
          <ArrowLeft size={20} />
        </button>
        <h3>{chat.type} details</h3>
      </div>
      <strong>{chat.name}</strong>
      <a href={"?view=queries&chat=" + key}>View query pipeline →</a>
      <div className={s.row}>
        <small>{phone || chat.masked}</small>
        {can(role, "reveal") && (
          <button
            onClick={() => (phone ? hide() : void edit({ op: "reveal", key }))}
          >
            {phone ? "Hide" : "Reveal & log"}
          </button>
        )}
      </div>
      <small>
        Chat {key.slice(0, 8)} · {chat.record || chat.type}
      </small>
      {!info ? (
        <p>No unique school record matched this number.</p>
      ) : (
        <>
          {info.courses.map((c, i) => (
            <div key={i} className={s.section}>
              <small>ENROLLMENT</small>
              <h3>{c.title}</h3>
              <progress
                value={Math.max(0, c.total - c.remaining)}
                max={Math.max(1, c.total)}
              />
              <span>
                {c.remaining} of {c.total} sessions left
              </span>
              <small>Started {date(c.start, "day")}</small>
              <div className={s.row}>
                Payment{" "}
                <span className={s.chip}>{c.payment.replaceAll("_", " ")}</span>
              </div>
            </div>
          ))}
          <div className={s.next}>
            <small>NEXT CLASS</small>
            {info.next ? (
              <>
                <strong>{date(info.next.startsAt, "full")} IST</strong>
                <p>
                  {info.next.instrument} · {info.next.durationMinutes} min
                </p>
                <p>{info.next.teacher.name}</p>
              </>
            ) : (
              <p>No class scheduled</p>
            )}
          </div>
          {!!info.recent.length && (
            <div className={s.section}>
              <small>RECENT CLASSES</small>
              {info.recent.map((l, i) => (
                <div key={i} className={s.row}>
                  <small>
                    {date(l.startsAt, "day")} · {l.durationMinutes} min
                  </small>
                  <span className={s.chip}>{l.status.toLowerCase()}</span>
                </div>
              ))}
            </div>
          )}
          {admin && chat.type === "Student" && (
            <a
              className={s.primary}
              href={
                "/admin/enrollments?studentId=" +
                encodeURIComponent(chat.linkedId!) +
                "&direct=true"
              }
            >
              Open enrollments
            </a>
          )}
        </>
      )}
      <div className={s.section}>
        <small>ORGANIZE</small>
        {(["label", "country"] as const).map((op) => (
          <form
            key={op}
            className={s.row}
            onSubmit={(e) => {
              e.preventDefault();
              void edit({
                op,
                key,
                value: String(new FormData(e.currentTarget).get(op)),
              });
            }}
          >
            <input
              name={op}
              aria-label={op}
              placeholder={op === "country" ? "Country code" : "Label"}
              defaultValue={chat[op]}
              maxLength={op === "country" ? 2 : 24}
            />
            <button>Save {op}</button>
          </form>
        ))}
        <button onClick={() => edit({ op: "unread", key })}>Mark unread</button>
        {can(role, "moderate") && (
          <button
            onClick={() =>
              edit({ op: chat.blocked ? "unblock" : "block", key })
            }
          >
            {chat.blocked ? "Unblock replies" : "Block replies"}
          </button>
        )}
      </div>
    </aside>
  );
}

const shortcuts = {
  "/fees": "Which course and package would you like fee details for?",
  "/timings":
    "Which days and times work best for you? Please include your time zone.",
};
function Conversation({
  chat,
  thread,
  more,
  reload,
}: {
  chat: Chat;
  thread: Thread;
  more: () => void;
  reload: () => void;
}) {
  const [note, setNote] = useState(false);
  const [draft, setDraft] = useState({ reply: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [warning, warn] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const request = useRef<{ text: string; note: boolean; id: string } | null>(
    null,
  );
  const scroll = useRef<HTMLDivElement>(null);
  const field = note ? "note" : "reply";
  const text = draft[field];
  const remaining = Math.min(1440, Math.ceil((thread.expires - now) / 60000));
  const locked = chat.blocked
    ? "Replies blocked"
    : thread.optedOut
      ? "Contact opted out"
      : remaining <= 0
        ? "Window closed · approved template required"
        : !thread.enabled
          ? "Receive only · sending disabled"
          : "";
  const last = thread.items.at(-1)?.id;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const el = scroll.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last]);
  const write = (value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    warn("");
  };
  async function send() {
    if (busy || !text.trim() || (!note && locked)) return;
    setBusy(true);
    warn("");
    try {
      if (request.current?.text !== text || request.current.note !== note)
        request.current = { text, note, id: crypto.randomUUID() };
      const id = request.current.id;
      if (note) await changeChat({ op: "note", key: chat.key, id, text });
      else {
        const result = await replyToWhatsApp({
          requestId: id,
          chatKey: chat.key,
          text,
        });
        if (result !== "ACCEPTED") {
          if (result === "FAILED") request.current = null;
          warn(
            ["UNKNOWN", "UNCONFIRMED", "SENDING"].includes(result ?? "")
              ? "Delivery uncertain. Check the conversation before sending again."
              : "Reply not sent · " +
                  result?.toLowerCase().replaceAll("_", " "),
          );
          return;
        }
      }
      request.current = null;
      write("");
    } catch {
      warn(
        "Could not confirm this action. Check the conversation before retrying.",
      );
    } finally {
      setBusy(false);
      reload();
    }
  }
  return (
    <>
      <div
        ref={scroll}
        className={s.history}
        role="log"
        aria-label="Conversation"
      >
        {thread.older && thread.items.length < 2000 && (
          <button onClick={more}>Earlier messages</button>
        )}
        {!last && <p>There are no messages in this conversation.</p>}
        {thread.items.map((m, i) => {
          const previous = thread.items[i - 1];
          const day = date(m.at, "day");
          return (
            <div className={s.message} key={m.kind + m.id}>
              {(!previous || date(previous.at, "day") !== day) && (
                <small className={s.day}>{day}</small>
              )}
              <article data-kind={m.kind}>
                {m.author && (
                  <strong>
                    {m.kind === "NOTE" ? (
                      <>
                        <Lock size={14} />
                        Internal note · {m.author}
                      </>
                    ) : (
                      m.author + " · Staff view"
                    )}
                  </strong>
                )}
                <p>{m.text}</p>
                <small>
                  {date(m.at)}{" "}
                  {m.kind === "OUT" && (
                    <>
                      {["read", "delivered"].includes(m.state) && (
                        <CheckCheck
                          size={16}
                          color={
                            m.state === "read" ? "#2473aa" : "currentColor"
                          }
                        />
                      )}
                      {m.state.toLowerCase()}
                    </>
                  )}
                </small>
              </article>
            </div>
          );
        })}
      </div>
      <div className={s.composer} data-note={note}>
        <div className={s.filters}>
          <button
            type="button"
            disabled={busy}
            aria-pressed={!note}
            onClick={() => {
              setNote(false);
              warn("");
            }}
          >
            Reply
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={note}
            onClick={() => {
              setNote(true);
              warn("");
            }}
          >
            <Lock size={13} />
            Note
          </button>
          {!note && !chat.blocked && !thread.optedOut && (
            <TemplatePicker thread={thread} name={chat.name} reload={reload} />
          )}
          {!note &&
            !locked &&
            Object.entries(shortcuts).map(([key, value]) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                onClick={() => write(value)}
              >
                {key}
              </button>
            ))}
        </div>
        <small>
          {note
            ? "Only staff can see this note"
            : locked ||
              Math.floor(remaining / 60) +
                "h " +
                (remaining % 60) +
                "m left to reply"}
        </small>
        {warning && <p role="alert">{warning}</p>}
        {(note || !locked) && (
          <form
            className={s.input}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label={note ? "Internal note" : "Reply"}
              rows={2}
              maxLength={4096}
              value={text}
              disabled={busy}
              placeholder={note ? "Add a private note…" : "Write a message…"}
              onChange={(e) => write(e.target.value)}
            />
            <button className={s.primary} disabled={busy || !text.trim()}>
              {note ? <Lock size={16} /> : <Send size={16} />}
              {busy ? "Saving…" : note ? "Save note" : "Send"}
            </button>
          </form>
        )}
      </div>
    </>
  );
}
