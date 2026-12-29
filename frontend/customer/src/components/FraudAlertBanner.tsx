import type { LagosAlert } from "../lib/derive";
import { hoursMinutes } from "../lib/derive";

interface Props {
  alert: LagosAlert | null;
  onReview: () => void;
}

export function FraudAlertBanner({ alert, onReview }: Props) {
  if (alert === null || alert.count === 0) return null;
  const { count } = alert;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-fraud-bg rounded-[13px] mb-4" style={{ padding: "14px 16px" }}>
      <div className="flex-1 min-w-[220px]">
        <div className="text-fraud font-bold" style={{ fontSize: 13.5 }}>
          We spotted {count} unusual {count === 1 ? "charge" : "charges"} in Lagos, Nigeria
        </div>
        <div className="mt-0.5" style={{ fontSize: 12, color: "#9b443a" }}>
          Your card was used in person {Math.round(alert.miles).toLocaleString("en-US")} mi from your last purchase,{" "}
          {hoursMinutes(alert.minutes)} later. Did you make these?
        </div>
      </div>

      <button
        type="button"
        onClick={onReview}
        className="w-full sm:w-auto min-h-11 px-4 bg-fraud text-white rounded-lg font-semibold"
        style={{ fontSize: 12.5 }}
      >
        Review charges
      </button>
    </div>
  );
}
