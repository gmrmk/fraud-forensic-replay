/** The head of an open Matches, on the panel's first line: what is open, and the cross that closes it. */
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { displayLabel, labelForField } from "../../lib/manifest-fields";
import { sentenceLabel, sentenceValue } from "../../lib/plain-case";
import type { MatchSet } from "../../lib/match-set";
import { fieldRowWords } from "../../lib/tooltip-words/inspector";
import { useMatches } from "../../store/matches";
import { cardWords } from "../../types";
import { tip } from "../ui/Tip";

/** The Inspector's words for the fields of the seed schema, which its own rows write by hand. A test holds the two
 *  to each other. A field of a story's own record is named as the Inspector names any other. */
// eslint-disable-next-line react-refresh/only-export-components -- the head's words sit with the head that prints them
export const SEED_FIELD_LABELS: Readonly<Record<string, string>> = {
  acquirer: "Acquirer",
  auth_source: "Source",
  card_id: "PAN",
  device_fp: "Fingerprint",
  ip_asn: "ASN",
  ip_type: "Type",
  mcc: "MCC",
  merchant_country: "Country",
  merchant_name: "Merchant",
  payee_id: "Payee",
  pos_entry_mode: "POS entry",
  session_id: "Session",
  terminal_id: "Terminal",
};

/** The one line of the head that says what is open, with the cross at its end. */
export function MatchHead({ name, children }: { name: string; children: ReactNode }) {
  const close = useMatches((s) => s.close);
  const words = `Close ${name}`;
  return (
    <div data-match-head className="flex shrink-0 items-start gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        data-close
        onClick={close}
        aria-label={words}
        // The tooltip repeats the name, so it is not also given as a description and read twice.
        {...tip([words])}
        aria-description={undefined}
        className="shrink-0 focus-visible:![outline-offset:-2px]"
      >
        <X aria-hidden size={17} />
      </button>
    </div>
  );
}

/** The label and the value of a matched attribute as the Inspector writes them. */
// eslint-disable-next-line react-refresh/only-export-components -- the head's words sit with the head that prints them
export function attributeWords(field: string, value: string, set: MatchSet) {
  const first = set.rows[0]?.match;
  const name = displayLabel((first?.kind !== "entity" && SEED_FIELD_LABELS[field]) || labelForField(field));
  // A payee is shown by its name where a record holds one, and a card by its last four digits.
  const said = set.rows
    .map(({ match: m }) => {
      if (field === "payee_id") return m.kind === "transfer" ? m.transfer.payee_name : m.kind === "account_event" ? m.event.payee_name : null;
      return field === "card_id" && (m.kind === "auth" || m.kind === "fraud") ? cardWords(m.tx, "····") : null;
    })
    .find(Boolean);
  return { label: sentenceLabel(name), value: sentenceValue(said || value) };
}

/** What a tag on the globe lists: how many, and what they have in common. */
export function TagTitle({ title, shared }: { title: string; shared: string }) {
  return (
    <>
      <div className="font-mono text-[11px] text-text">{title}</div>
      {shared ? <div className="font-mono text-[9px] text-muted">{shared}</div> : null}
    </>
  );
}

/** The value, the attribute's name, and the counts under them. */
export function AttributeTitle({ label, value, counts }: { label: string; value: string; counts: readonly string[] }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="min-w-0 font-mono text-[11px] uppercase tracking-ultra text-text [overflow-wrap:anywhere]">{value}</span>
        <span className="font-mono text-[9px] uppercase tracking-widest text-muted" {...tip(fieldRowWords(label))}>
          {label}
        </span>
      </div>
      <div
        data-match-counts
        className="flex flex-wrap gap-x-3 font-mono text-[9px] uppercase tracking-widest text-muted"
        {...tip(["How many records hold this value, and who they belong to"])}
      >
        {counts.map((words) => (
          <span key={words}>{words}</span>
        ))}
      </div>
    </>
  );
}
