import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { useStamp } from "../../hooks/useMoment";
import { codeWords } from "../../lib/plain-case";
import { FieldMatchBadge } from "../match/FieldMatchBadge";
import { SessionField } from "./SessionField";
import type { AccountEvent } from "../../types";

interface Props {
  event: AccountEvent;
}

/** Mask the local part of an address-like value: investigators read the DELTA
 *  (old → new), not the PII. p•••@tealmoor.example → p•••@sentrypine.example is the story. */
function mask(value: string | null): string {
  if (!value) return "-";
  const at = value.indexOf("@");
  if (at <= 1) return value;
  return `${value[0]}•••${value.slice(at)}`;
}

/** Behavioral kill-chain event: an email/phone/password change or a payee add.
 *  No geography on purpose - the globe shows nothing for an account takeover;
 *  the evidence is the delta and the session thread. */
export function AccountEventInspector({ event }: Props) {
  const stamp = useStamp();
  const changed = codeWords(event.field ?? "value");
  const oldLabel = `Old ${changed}`;
  const newLabel = `New ${changed}`;
  // No Status row on purpose: an account event has no status column, so a status here would
  // state something the data does not hold.
  return (
    <>
      <InspectorSection title={event.kind === "profile_change" ? "Profile change" : "Payee added"}>
        <InspectorField label="Time" field="timestamp" value={stamp(event.timestamp)} />
        {event.kind === "profile_change" ? (
          <>
            <InspectorField
              label={oldLabel}
              field="old_value"
              value={mask(event.old_value)}
              valueClass="text-[color:var(--text-faint-on-inspector)]"
            />
            <InspectorField label={newLabel} field="new_value" value={mask(event.new_value)} />
          </>
        ) : (
          <>
            <InspectorField
              label="Payee"
              field="payee_id"
              match={{ field: "payee_id", value: event.payee_id ?? "" }}
              value={
                <>
                  {event.payee_name ?? event.payee_id ?? "-"}
                  <FieldMatchBadge field="payee_id" value={event.payee_id ?? ""} />
                </>
              }
            />
            {event.payee_bank && <InspectorField label="Bank" field="payee_bank" value={event.payee_bank} />}
          </>
        )}
        <SessionField sessionId={event.session_id} />
      </InspectorSection>
    </>
  );
}
