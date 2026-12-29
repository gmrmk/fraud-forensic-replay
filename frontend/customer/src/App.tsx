import { useEffect, useRef, type ComponentType } from "react";
import { Brand, NAV_ITEMS, Sidebar } from "./components/Sidebar";
import { Dashboard } from "./screens/Dashboard";
import { Transactions } from "./screens/Transactions";
import { Statements } from "./screens/Statements";
import { Cards } from "./screens/Cards";
import { Alerts } from "./screens/Alerts";
import { Profile } from "./screens/Profile";
import { useData, useBootstrap } from "./store/data";
import { useClock } from "./store/clock";
import { visibleTxns, greetingFor, dayLine } from "./lib/derive";
import { useRoute } from "./lib/route";

type ScreenId = "dashboard" | "transactions" | "statements" | "cards" | "alerts" | "profile";

const SCREENS: Record<ScreenId, ComponentType> = {
  dashboard:    Dashboard,
  transactions: Transactions,
  statements:   Statements,
  cards:        Cards,
  alerts:       Alerts,
  profile:      Profile,
};

export default function App() {
  useBootstrap();
  const { page } = useRoute();
  const screen: ScreenId = Object.hasOwn(SCREENS, page) ? (page as ScreenId) : "dashboard";

  const t = useClock((s) => s.t);
  const { account, txns, error, load } = useData();
  const alertCount = visibleTxns(txns, t).filter((x) => x.is_fraud === 1).length;

  // A press inside a page can take the pressed button away with it: the keyboard then goes on from the new page's name.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.location.hash && document.activeElement === document.body) heading.current?.focus();
  }, [screen]);

  const Screen = SCREENS[screen];
  const home = screen === "dashboard";

  return (
    <div className="flex flex-col md:flex-row h-dvh bg-bg text-ink font-sans overflow-hidden">
      <Sidebar active={screen} alertCount={alertCount} />

      {/* Keyed by page, so that each page opens at its top. Positioned, so that the texts for screen readers,
          which are placed absolutely, stay inside the part that scrolls. */}
      <main key={screen} className="relative flex-1 min-w-0 min-h-0 overflow-y-auto px-4 md:px-[26px] pb-6">
        <header className="py-4 md:py-5">
          <div className="md:hidden mb-3"><Brand /></div>
          <h1 ref={heading} tabIndex={-1} className="font-bold outline-none" style={{ fontSize: home ? 22 : 16 }}>
            {home ? `${t ? greetingFor(t) : "Welcome"}, Marcus` : NAV_ITEMS.find((i) => i.id === screen)!.label}
          </h1>
          {home && t > 0 && <div className="text-muted-strong mt-0.5" style={{ fontSize: 12 }}>{dayLine(t)}</div>}
        </header>

        {!account && error ? (
          <div role="alert" className="bg-panel rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-3" style={{ fontSize: 13 }}>
            We could not load your account.
            <button type="button" onClick={() => void load()} className="min-h-11 px-2 text-indigo font-semibold">Try again</button>
          </div>
        ) : !account || !t ? (
          <div role="status" aria-label="Loading" className="grid gap-4">
            <div className="h-32 rounded-[14px] bg-line" />
            <div className="h-64 rounded-[14px] bg-line" />
          </div>
        ) : (
          <Screen />
        )}
      </main>
    </div>
  );
}
