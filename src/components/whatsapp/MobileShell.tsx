import {
  MessagesSquare,
  PanelsTopLeft,
  CalendarDays,
  ChartColumn,
  Ellipsis,
} from "lucide-react";
import s from "./MobileShell.module.css";
const tabs = [
  ["inbox", "Chats", MessagesSquare],
  ["queries", "Queries", PanelsTopLeft],
  ["classes", "Classes", CalendarDays],
  ["reports", "Reports", ChartColumn],
  ["settings", "More", Ellipsis],
] as const;

export function MobileShell({
  view,
  children,
}: {
  view?: string;
  children: React.ReactNode;
}) {
  const active =
    view === "automations"
      ? "settings"
      : tabs.find(([key]) => key === view)?.[0] || "inbox";
  return (
    <div className={s.shell}>
      {children}
      <nav className={s.tabs} aria-label="WhatsApp navigation">
        {tabs.map(([key, label, Icon]) => (
          <a
            key={key}
            href={"?view=" + key}
            aria-current={active === key ? "page" : undefined}
          >
            <span>
              <Icon size={20} strokeWidth={active === key ? 2.4 : 1.8} />
            </span>
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}
