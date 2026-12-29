import { useMemo } from "react";
import { InspectorSection } from "./InspectorSection";
import { InspectorField } from "./InspectorField";
import { useStamp } from "../../hooks/useMoment";
import { useSchema } from "../../store/schema";
import { codeWords, sentenceValue } from "../../lib/plain-case";
import { timeDeltaMs, formatTimeDelta } from "../../lib/entities";
import { FieldMatchBadge } from "../match/FieldMatchBadge";
import { SessionField } from "./SessionField";
import { RecordRows } from "./RecordRefValue";
import type { LoginEvent, LoginOutcome } from "../../types";

interface Props {
  login: LoginEvent;
  logins: LoginEvent[];
}

const OUTCOME_LABEL: Record<LoginOutcome, string> = {
  success: "Success",
  challenge_required: "Challenge issued",
  challenge_passed: "Challenge passed",
  challenge_failed: "Challenge failed",
  failed: "Failed",
};

function outcomeClass(o: LoginOutcome): string {
  if (o === "success") return "text-[color:var(--r2-on-inspector)]";
  if (o === "challenge_passed" || o === "challenge_required") return "text-[color:var(--r3-on-inspector)]";
  return "text-[color:var(--alarm-on-inspector)]";
}

export function LoginInspector({ login, logins }: Props) {
  const stamp = useStamp();
  // The network type is matched in the stories that list it.
  const byType = useSchema((s) => s.nodeFor("login")?.pivotable?.includes("ip_type"));
  const prior = useMemo(() => {
    const sorted = logins
      .filter((l) => l.account_id === login.account_id && l.id !== login.id)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    let last: LoginEvent | undefined;
    for (const l of sorted) {
      if (l.timestamp >= login.timestamp) break;
      last = l;
    }
    return last;
  }, [login, logins]);

  const fromSameDevice = useMemo(() => {
    return logins
      .filter((l) => l.device_fp === login.device_fp && l.id !== login.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [login, logins]);

  const priorMs = prior ? timeDeltaMs(prior.timestamp, login.timestamp) : null;

  return (
    <>
      <InspectorSection title="Login">
        <InspectorField
          label="Outcome"
          field="outcome"
          value={OUTCOME_LABEL[login.outcome]}
          valueClass={outcomeClass(login.outcome)}
        />
        {!!login.two_fa_used && <InspectorField label="2FA" field="two_fa_used" value="Used" />}
        <InspectorField label="Time" field="timestamp" value={stamp(login.timestamp)} />
        {priorMs !== null && (
          <InspectorField
            label="Δ Prior Login"
            field="derived_prior_login"
            value={formatTimeDelta(priorMs)}
          />
        )}
      </InspectorSection>

      <InspectorSection title="Network">
        <InspectorField label="IP" field="ip_address" value={login.ip} />
        <InspectorField
          label="IP Reputation"
          field="ip_reputation"
          value={`${login.ip_reputation} of 100`}
          valueClass={
            login.ip_reputation >= 80
              ? "text-[color:var(--r2-on-inspector)]"
              : login.ip_reputation >= 50
              ? "text-[color:var(--r3-on-inspector)]"
              : "text-[color:var(--alarm-on-inspector)]"
          }
        />
        <InspectorField
          label="ASN"
          field="ip_asn"
          match={{ field: "ip_asn", value: login.ip_asn }}
          value={
            <>
              <span className="text-text">{login.ip_asn}</span>
              <FieldMatchBadge
                field="ip_asn"
                value={login.ip_asn}
              />
            </>
          }
        />
        <InspectorField
          label="Type"
          field="ip_type"
          match={byType ? { field: "ip_type", value: login.ip_type } : undefined}
          value={
            <>
              {sentenceValue(login.ip_type)}
              {byType && <FieldMatchBadge field="ip_type" value={login.ip_type} />}
            </>
          }
          valueClass={
            login.ip_type === "vpn" ||
            login.ip_type === "tor" ||
            login.ip_type === "datacenter"
              ? "text-[color:var(--alarm-on-inspector)]"
              : "text-text"
          }
        />
        <InspectorField label="Country" field="ip_country" value={login.ip_country} />
        <InspectorField
          label="Location"
          field="ip_lat"
          value={`${login.ip_lat.toFixed(4)}, ${login.ip_lng.toFixed(4)}`}
        />
      </InspectorSection>

      <InspectorSection title="Device Trust">
        <InspectorField
          label="Fingerprint"
          field="device_id"
          match={{ field: "device_fp", value: login.device_fp }}
          value={
            <>
              <span className="text-text">{login.device_fp}</span>
              <FieldMatchBadge
                field="device_fp"
                value={login.device_fp}
              />
            </>
          }
        />
        <InspectorField
          label="Trust Level"
          field="device_trust"
          value={login.device_trust}
          valueClass={
            login.device_trust === "known"
              ? "text-[color:var(--r2-on-inspector)]"
              : login.device_trust === "new"
              ? "text-[color:var(--r3-on-inspector)]"
              : "text-[color:var(--alarm-on-inspector)]"
          }
        />
        <InspectorField
          label="First Seen"
          field="device_first_seen_at"
          value={login.device_first_seen_at ? stamp(login.device_first_seen_at) : "-"}
        />
        <InspectorField
          label="Auth Method"
          field="auth_method"
          value={codeWords(login.auth_method)}
        />
        {login.challenge_reason && (
          <InspectorField
            label="Challenge Reason"
            field="challenge_reason"
            value={codeWords(login.challenge_reason)}
            valueClass="text-[color:var(--r3-on-inspector)]"
          />
        )}
        <SessionField sessionId={login.session_id} />
        <InspectorField
          label="User Agent"
          field="user_agent"
          value={
            <span className="text-[9px] text-[color:var(--text-faint-on-inspector)] text-right block break-words">
              {login.user_agent}
            </span>
          }
        />
      </InspectorSection>

      {fromSameDevice.length > 0 && (
        <InspectorSection title="From this device">
          <RecordRows
            key={login.id}
            rows={fromSameDevice.map((l) => ({
              match: { kind: "login", login: l },
              end: <span className={outcomeClass(l.outcome)}>{OUTCOME_LABEL[l.outcome]}</span>,
            }))}
          />
        </InspectorSection>
      )}
    </>
  );
}
