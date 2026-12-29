import {
  LayoutDashboard,
  Receipt,
  FileText,
  CreditCard as CreditCardIcon,
  Bell,
  User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "dashboard",    label: "Dashboard",    icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: Receipt },
  { id: "statements",   label: "Statements",   icon: FileText },
  { id: "cards",        label: "Cards",        icon: CreditCardIcon },
  { id: "alerts",       label: "Alerts",       icon: Bell },
  { id: "profile",      label: "Profile",      icon: User },
];

export function Brand() {
  return (
    <div className="flex items-center gap-[9px]">
      <div className="w-7 h-7 rounded-lg flex-none bg-indigo" />
      <span className="text-ink font-bold font-display" style={{ fontSize: 16, letterSpacing: "0.01em" }}>
        Corrivale
      </span>
    </div>
  );
}

interface Props {
  active: string;
  alertCount: number;
}

/** The six pages: a column at the left, and on a phone a bar at the foot. */
export function Sidebar({ active, alertCount }: Props) {
  return (
    <aside className="order-last md:order-none flex-none flex flex-col bg-panel border-line border-t md:border-t-0 md:border-r md:w-[218px] md:px-[14px] md:py-5">
      <div className="hidden md:block px-2 pb-[18px]">
        <Brand />
      </div>

      <nav aria-label="Pages" className="order-last md:order-none flex justify-between md:flex-col md:gap-0.5 px-1 md:px-0">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = id === active;
          return (
            <a
              key={id}
              href={`#${id}`}
              aria-current={isActive ? "page" : undefined}
              className={[
                "relative flex flex-auto md:flex-none flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-[11px]",
                "min-h-14 md:min-h-11 md:px-[11px] rounded-[9px] text-[11px] md:text-[13.5px] font-medium",
                isActive ? "bg-[#f1f0fd] text-indigo" : "text-muted-strong hover:bg-bg",
              ].join(" ")}
            >
              <Icon size={17} className="flex-none" />
              <span className="md:flex-1">{label}</span>
              {id === "alerts" && alertCount > 0 && (
                <span className="absolute top-1 left-1/2 ml-1.5 md:static md:ml-auto bg-fraud text-white text-[10px] font-bold rounded-[10px] px-[7px] py-px">
                  {alertCount}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      <div className="hidden md:block flex-1" />

      {/* Never pass synthetic data off as real: the label is on every screen, in a
          grey that reaches 4.6 to 1 on white. */}
      <p className="text-muted-strong text-center md:text-left px-2 md:px-[9px] pt-1.5 md:pt-2" style={{ fontSize: 10.5, lineHeight: 1.35 }}>
        Synthetic data. Fictional people and merchants.
      </p>
    </aside>
  );
}
