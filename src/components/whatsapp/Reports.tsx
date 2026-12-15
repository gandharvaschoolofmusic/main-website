"use client";
import type { Report } from "@/lib/whatsapp/reports";
import { useState } from "react";
const card = "min-w-0 rounded-2xl bg-white p-5 shadow-xs";
const button =
  "rounded-xl bg-[#55208C] px-4 py-2 text-sm font-semibold text-white";
const rate = (n: number, d: number) =>
  d ? Math.round((n / d) * 100) + "%" : "—";
const time = (ms: number | null) =>
  ms === null
    ? "—"
    : Math.floor(Math.round(ms / 1000) / 60) +
      "m " +
      (Math.round(ms / 1000) % 60) +
      "s";
const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function Reports({ data: d }: { data: Report | null }) {
  const [error, warn] = useState("");
  if (!d)
    return (
      <div className={card}>
        Unable to load reports. Select up to 366 days in chronological order.{" "}
        <a className="text-purple-800 underline" href="?view=reports">
          Reset dates
        </a>
      </div>
    );
  const t = d.total;
  const kpis = [
    ["Messages handled", String(t.sent), "Accepted staff messages"],
    [
      "Median first response",
      time(t.median),
      d.open + "–" + d.close + " h IST daily",
    ],
    [
      "Query to trial",
      rate(t.trials, t.queries),
      t.trials + " of " + t.queries + " leads",
    ],
    [
      "Trial to enrolled",
      rate(t.enrolled, t.trials),
      t.enrolled + " of " + t.trials + " trials",
    ],
  ];
  if (d.team)
    kpis.push([
      "Reminder delivery",
      rate(d.delivered, d.automated),
      "Read " + rate(d.read, d.automated) + " · " + d.automated + " accepted",
    ]);
  const peak = Math.max(1, ...d.heat.flat());
  const max = Math.max(1, ...d.days.flatMap((x) => [x.sent, x.incoming]));
  async function download(pdf: boolean) {
    if (!d?.team) return;
    warn("");
    const rows = [
      ["WhatsApp report", d.from, d.to, "IST"],
      ...kpis,
      ["Group", "Name", "Sent", "Response", "Queries", "Trials", "Enrolled"],
      ...[...d.staff, ...d.countries].map((x, i) => [
        i < d.staff.length ? "Staff" : "Country",
        x.name,
        String(x.sent),
        time(x.median),
        String(x.queries),
        String(x.trials),
        String(x.enrolled),
      ]),
      ["Date", "Sent", "Incoming"],
      ...d.days.map((x) => [x.date, String(x.sent), String(x.incoming)]),
      ["Weekday", "Hour IST", "Sent"],
      ...d.heat.flatMap((r, i) =>
        r.flatMap((v, j) => (v ? [[week[i], String(j), String(v)]] : [])),
      ),
    ];
    try {
      let blob: Blob;
      if (pdf) {
        const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
        const doc = await PDFDocument.create();
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const allowed = new Set(font.getCharacterSet());
        for (let i = 0; i < rows.length; i += 36) {
          const page = doc.addPage([842, 595]);
          page.drawText(
            "Gandharva   /   WhatsApp     " +
              d.from +
              "  to  " +
              d.to +
              "     ·     " +
              (i / 36 + 1),
            { x: 32, y: 556, size: 16, font, color: rgb(0.32, 0.1, 0.54) },
          );
          rows.slice(i, i + 36).forEach((row, j) =>
            row.forEach((cell, k) => {
              const value = Array.from(cell)
                .map((c) => (allowed.has(c.codePointAt(0)!) ? c : "?"))
                .join("");
              page.drawText(value.slice(0, k < 2 ? 31 : 19), {
                x: [32, 190, 365, 456, 550, 640, 728][k],
                y: 530 - j * 14,
                font,
                size: 9,
              });
            }),
          );
        }
        blob = new Blob([new Uint8Array(await doc.save())], {
          type: "application/pdf",
        });
      } else {
        const csv = rows
          .map((r) =>
            r
              .map(
                (s) =>
                  '"' +
                  (/^[\s]*[=+@-]/.test(s) ? "'" : "") +
                  s.replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\r\n");
        blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "WhatsApp-" + d.from + "-" + d.to + (pdf ? ".pdf" : ".csv");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch {
      warn("Export failed. Retry the download.");
    }
  }
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">
          {d.team ? "WhatsApp reports" : "My reports"}
        </h1>
        <a href="?view=reports">7 days</a>
        <a href="?view=reports&days=30">30 days</a>
        <form
          className="flex flex-wrap items-center gap-2 text-sm"
          key={d.from + d.to}
        >
          <input type="hidden" name="view" value="reports" />
          <input
            className="rounded-xl bg-white p-2"
            aria-label="From"
            type="date"
            name="from"
            required
            defaultValue={d.from}
          />
          <input
            aria-label="Through"
            className="rounded-xl bg-white p-2"
            type="date"
            name="to"
            required
            defaultValue={d.to}
          />
          <button className={button}>Apply</button>
        </form>
        {d.team && (
          <>
            <button className={button} onClick={() => download(false)}>
              CSV
            </button>
            <button className={button} onClick={() => download(true)}>
              PDF
            </button>
          </>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      <section
        className={
          "grid gap-3 sm:grid-cols-2 " +
          (d.team ? "xl:grid-cols-5" : "xl:grid-cols-4")
        }
      >
        {kpis.map(([title, value, note]) => (
          <div className={card} key={title}>
            <h2 className="text-sm text-slate-600">{title}</h2>
            <strong className="my-2 block text-3xl">{value}</strong>
            <small>{note}</small>
          </div>
        ))}
      </section>
      <div className="grid gap-4 xl:grid-cols-3">
        <section className={card}>
          <h2 className="font-bold">Messages per day</h2>
          <small className="text-purple-800">Staff replies</small>
          {d.team && <small className="ml-4 text-amber-700">Incoming</small>}
          <svg
            viewBox="0 0 300 130"
            className="my-3 w-full"
            role="img"
            aria-label="Daily message counts"
          >
            {[10, 45, 80, 115].map((y) => (
              <path key={y} d={"M4 " + y + " H296"} stroke="#ede9f8" />
            ))}
            {(["sent", "incoming"] as const).map((key, i) => {
              if (!d.team && i) return null;
              const points = d.days.map((x, j) => [
                d.days.length === 1 ? 150 : 5 + (290 * j) / (d.days.length - 1),
                115 - (105 * x[key]) / max,
              ]);
              return (
                <g key={key} fill={i ? "#e9990b" : "#7933d4"}>
                  <polyline
                    fill="none"
                    stroke={i ? "#e9990b" : "#7933d4"}
                    strokeWidth="2"
                    points={points.map((p) => p.join(",")).join(" ")}
                  />
                  {points.map(([x, y], j) => (
                    <circle
                      key={j}
                      cx={x}
                      cy={y}
                      r={points.length > 35 ? 1 : 3}
                    >
                      <title>
                        {d.days[j].date + " · " + key + " " + d.days[j][key]}
                      </title>
                    </circle>
                  ))}
                </g>
              );
            })}
          </svg>
          <div className="flex justify-between text-xs">
            <span>{d.from}</span>
            <span>{d.to}</span>
          </div>
        </section>
        <section className={card}>
          <h2 className="mb-3 font-bold">
            {d.team ? "Executive performance" : "Response and conversion"}
          </h2>
          {d.staff.map((s, i) => (
            <div key={i} className="mb-4 text-xs">
              <strong>{s.name}</strong> · {s.sent} sent · {time(s.median)}
              <div className="my-1 h-2 overflow-hidden rounded-full bg-purple-50">
                <div
                  className="h-full rounded-full bg-violet-600"
                  style={{
                    width:
                      rate(s.trials, s.queries) === "—"
                        ? 0
                        : rate(s.trials, s.queries),
                  }}
                />
              </div>
              {rate(s.trials, s.queries)} to trial · {s.enrolled} enrolled
            </div>
          ))}
          {!d.staff.length && <p>No activity in this period.</p>}
        </section>
        <section className={card}>
          <h2 className="font-bold">Busiest hours</h2>
          <small>Staff replies by hour · IST</small>
          <div className="mt-4 grid grid-cols-[30px_repeat(24,minmax(0,1fr))] gap-0.5 text-[10px]">
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h}>{h % 6 === 0 ? h : ""}</span>
            ))}
            {d.heat.map((row, i) => (
              <div className="contents" key={i}>
                <span>{week[i]}</span>
                {row.map((n, h) => (
                  <span
                    key={h}
                    className="h-4 rounded-xs bg-violet-700"
                    style={{ opacity: 0.07 + (0.93 * n) / peak }}
                    title={week[i] + " " + h + ":00 · " + n}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className={card}>
        <h2 className="font-bold">Conversion by country</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          {d.countries.map((x) => (
            <div key={x.name} className="rounded-xl bg-[#f4f0fa] p-3 text-sm">
              <strong>
                {x.name} · {rate(x.trials, x.queries)}
              </strong>{" "}
              to trial <br />
              {x.queries} queries · {x.trials} trials · {x.enrolled} enrolled
            </div>
          ))}
          {!d.countries.length && "No new queries in this period."}
        </div>
      </section>
      <p className="text-xs text-slate-600">
        Conversions show current outcomes for queries created in the selected
        period. Response time uses the first staff reply after the first
        incoming message in each conversation during the period.
      </p>
    </>
  );
}
