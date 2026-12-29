import { InspectorField } from "./InspectorField";
import { useMatches } from "../../store/matches";
import { FieldMatchBadge } from "../match/FieldMatchBadge";
import { useMatchPressed } from "../match/MatchBadge";
import { tip } from "../ui/Tip";

interface Props {
  sessionId: string | null;
}

/**
 * The "Session" inspector row, shared across every behavioral inspector
 * (login / transfer / account_event): the value, its icon and its count each
 * open the session's Matches and close them. A new behavioral entity kind with a
 * session_id renders <SessionField sessionId={e.session_id} />. A null session
 * shows a hyphen and opens nothing.
 */
export function SessionField({ sessionId }: Props) {
  const toggle = useMatches((s) => s.toggle);
  const pressed = useMatchPressed("session_id", sessionId ?? "");
  const name = `${pressed ? "Close" : "Open"} session thread ${sessionId}`;

  return (
    <InspectorField
      label="Session"
      field="session_id"
      match={{ field: "session_id", value: sessionId ?? "" }}
      value={
        sessionId ? (
          <>
            <button
              type="button"
              onClick={() => toggle("session_id", sessionId)}
              aria-pressed={pressed}
              aria-label={name}
              // The tooltip repeats the name, so it is not also given as a description and read twice.
              {...tip([name])}
              aria-description={undefined}
              className="font-mono transition hover:text-[color:var(--r1-on-inspector)] aria-pressed:text-[color:var(--r1-on-inspector)] focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
            >
              {sessionId}
            </button>
            <FieldMatchBadge field="session_id" value={sessionId} />
          </>
        ) : (
          "-"
        )
      }
    />
  );
}
