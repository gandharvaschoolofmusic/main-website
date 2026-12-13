export function InstrumentIcon({ type }: { type: "flute" | "violin" | "tabla" }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {type === "flute" && (
        <g transform="rotate(-45 12 12)">
          <rect x="0" y="9.5" width="24" height="5" rx="1"/>
          <path d="M2.5 9.5v5m18.5-5v5"/>
          <path d="M5 12h.6M10 12h.01M13 12h.01M16 12h.01M19 12h.01" strokeWidth="1.8"/>
        </g>
      )}
      {type === "violin" && (
        <g transform="rotate(32 12 12)">
          <path d="M8.5 9C5 7.5 3 11 5.5 13c1.2 1 .9 2.5-.6 3.3C1.5 18.5 4.3 22 9 22s7.5-3.5 4.1-5.7c-1.5-.8-1.8-2.3-.6-3.3C15 11 13 7.5 9.5 9"/>
          <path d="M9 3v14M7 5h4M7 15h4M8.4 19h1.2L9 21Z"/>
          <circle cx="9" cy="2.5" r="1.25"/>
          <path d="M17.3 1.5c1.4 6 1.4 13 0 19M17.3 17.5h1.5"/>
        </g>
      )}
      {type === "tabla" && (
        <>
          <ellipse cx="7" cy="9" rx="5.5" ry="2.8"/>
          <ellipse cx="7.8" cy="9" rx="2" ry="1" fill="currentColor" stroke="none"/>
          <path d="M1.5 9c0 6.5 1.7 10 5.5 10s5.5-3.5 5.5-10M4.7 11.7l1 6.8m3.6-6.8-1 6.8"/>
          <ellipse cx="18" cy="6.8" rx="4.5" ry="2.5"/>
          <ellipse cx="18" cy="6.8" rx="1.7" ry=".9" fill="currentColor" stroke="none"/>
          <path d="m13.5 6.8.8 10.7c.2 2.5 7.2 2.5 7.4 0l.8-10.7M16.5 9.4l.4 9.4m2.6-9.4-.4 9.4"/>
        </>
      )}
    </svg>
  );
}
