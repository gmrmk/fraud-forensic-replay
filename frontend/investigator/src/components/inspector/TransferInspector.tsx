import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { useStamp } from "../../hooks/useMoment";
import { SessionField } from "./SessionField";
import type { Transfer } from "../../types";
import { usd } from "../../lib/time-words";
import { MoneyText } from "../MoneyText";
import { codeWords, sentenceValue } from "../../lib/plain-case";
import { FieldMatchBadge } from "../match/FieldMatchBadge";

interface Props {
  transfer: Transfer;
}

export function TransferInspector({ transfer }: Props) {
  const stamp = useStamp();
  const blocked = transfer.status === "blocked";
  return (
    <InspectorSection title="Transfer">
      <InspectorField label="Time" field="timestamp" value={stamp(transfer.timestamp)} />
      <InspectorField label="Amount" field="amount" value={<MoneyText text={usd(transfer.amount)} row={transfer} />} />
      <InspectorField
        label="Rail"
        field="rail"
        match={{ field: "rail", value: transfer.rail }}
        value={
          <>
            {sentenceValue(transfer.rail)}
            <FieldMatchBadge field="rail" value={transfer.rail} />
          </>
        }
      />
      <InspectorField
        label="Payee"
        field="payee_id"
        match={{ field: "payee_id", value: transfer.payee_id }}
        value={
          <>
            {sentenceValue(transfer.payee_name ?? transfer.payee_id)}
            <FieldMatchBadge field="payee_id" value={transfer.payee_id} />
          </>
        }
      />
      {transfer.payee_bank && <InspectorField label="Bank" field="payee_bank" value={transfer.payee_bank} />}
      <InspectorField
        label="Status"
        field="status"
        value={
          blocked ? (
            <span className="px-1.5 py-px text-[9px] font-semibold tracking-wider text-[color:rgb(var(--panel-base))] bg-[color:var(--alarm-on-panel)] rounded-full">
              Blocked, {codeWords(transfer.decline_reason ?? "declined")}
            </span>
          ) : (
            transfer.status
          )
        }
      />
      <SessionField sessionId={transfer.session_id} />
    </InspectorSection>
  );
}
