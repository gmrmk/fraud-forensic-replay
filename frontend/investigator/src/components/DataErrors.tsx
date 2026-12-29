import { useEffect } from "react";
import { Panel } from "./ui";

/**
 * The compact load-failure readout. A failed fetch must read as "this failed", never as
 * "nothing here" (D4), so every data source that can fail passes its cause here under the plain
 * name of what did not load, and the panel stays up until the source recovers. The screen says
 * the name; the cause goes to the console. A null cause is a healthy source.
 */
export function DataErrors({ failed }: { failed: Record<string, string | null> }) {
  const present = Object.entries(failed).filter(([, why]) => why !== null);
  const causes = present.map(([what, why]) => `${what}: ${why}`).join("\n");
  useEffect(() => {
    if (causes) console.error(causes);
  }, [causes]);
  if (present.length === 0) return null;
  return (
    // Under the top row and to the right of the open list, so it covers neither the title card nor
    // the list's head. The offsets are the list's own: 0.75rem from the window, 68px down, and its
    // width, which quiet.css sets in --list-w.
    <Panel
      role="alert"
      accent="var(--alarm)"
      className="chrome-zoom absolute top-3 left-[calc(var(--list-w,288px)+1.25rem)] z-10 mt-[68px] px-3 py-1.5"
    >
      {present.map(([what]) => (
        <div key={what} className="text-[10px]" style={{ color: "var(--panel-accent)" }}>
          {what} did not load.
        </div>
      ))}
    </Panel>
  );
}
