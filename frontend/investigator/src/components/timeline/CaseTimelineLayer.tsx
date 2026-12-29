/**
 * CaseTimelineLayer - the case-mode data overlay that plugs into TimelineShell's
 * track slot. It owns everything case-specific that rides the shared frame: the
 * dwell-gap bracket, the customer-reported annotation diamonds, the per-kind lane
 * lines, the TransferPathOverlay, and the event dots with their rings and tooltip
 * words, plus the lanes, story, eventTicks and prominence memos. While something is
 * open, a dot outside its set is flat grey, has no ring and lies under the lit ones.
 *
 * The layer mounts FIRST inside the shell's track, so the shell's base line, fill,
 * day ticks, chevrons and handle paint OVER it (overlay -> baseline -> fill ->
 * ticks -> chevrons -> handle).
 *
 * The shell hands down its projector; case mode's projector domain IS the visible
 * window, so the dot/day seeks route through project.msAt (behavior-identical to
 * the old windowMin + frac*span) and the layer reads windowMin/windowMax/span from
 * the store exactly as before.
 */
import { memo, useMemo } from "react";
import { useSchema } from "../../store/schema";
import { useStoryInk } from "../../store/kind-ink";
import { trackNodes } from "../../lib/case-events";
import { cssRgb, laneKinds, lanePositions } from "../../lib/timeline-lanes";
import type { Entity } from "../../lib/entity";
import { nodeProminence } from "../../lib/node-prominence";
import { usePlayhead } from "../../store/playhead";
import { useNavigation } from "../../store/navigation";
import { useLitKeys } from "../../store/lit";
import {
  accountEventToEntity,
  loginToEntity,
  transactionToEntity,
  transferToEntity,
} from "../../lib/adapters/ffr-seed";
import {
  elapsedChips,
  quietGap,
  severitySession,
  type StoryTick,
} from "../../lib/timeline-story";
import { kindRgbVar, kindOnPanelVar } from "../../lib/entity-palette";
import { KIND_SLOT } from "../../theme/entity-mapping";
import { nodeBrief, recordLines, ringFacts } from "../../lib/time-words";
import { refusedText } from "../../lib/declined";
import { useTimeForm } from "../../hooks/useMoment";
import { tip } from "../ui/Tip";
import { canonicalKind, recordKey } from "../../lib/marks/types";
import { openTagMenuFrom } from "../../store/tag-menu";
import { useOnMenu } from "../LayerRow";
import { TransferPathOverlay } from "./TransferPathOverlay";
import { CustomPathTimeline } from "../paths/CustomPathTimeline";
import type { TimelineProjector } from "../../lib/timeline-projector";
import type { ScenarioAnnotation } from "../../lib/scenarios";
import type { AccountEvent, Transaction, LoginEvent, Transfer } from "../../types";

// Lane order lives in lib/timeline-lanes (LANE_ORDER): only kinds PRESENT in
// the data get a lane, so a card-fraud scenario stays the familiar 3-lane track
// while an ATO scenario grows its behavioral lanes and a non-bank pack grows
// one lane per manifest-declared kind.

const NO_GENERIC: Entity[] = [];

/** The kind's colour as a CSS colour: a mode-aware slot var for the concrete
 *  kinds, the manifest palette for a declared kind with no theme slot. */
function makePaint(genericHex: Record<string, string>) {
  return (kind: string, alpha: number): string => {
    const hex = genericHex[kind];
    return hex ? cssRgb(hex, alpha) : `rgb(var(${kindRgbVar(kind)}) / ${alpha})`;
  };
}

interface Props {
  project: TimelineProjector;
  transactions: Transaction[];
  logins?: LoginEvent[];
  accountEvents?: AccountEvent[];
  transfers?: Transfer[];
  /** Manifest-declared kinds (a non-bank pack's sign-ins, key events, usage ...). */
  genericEntities?: Entity[];
  annotations?: ScenarioAnnotation[];
}

/** `memo`: the layer reads no playhead value, but the shell that mounts it renders at every tick and
 *  hands it a new element each time. With every prop the same and no store value changed, a tick
 *  builds none of the memos below and none of the marker lane's buttons (T1, BACKLOG item 20). */
export const CaseTimelineLayer = memo(function CaseTimelineLayer({
  project,
  transactions,
  logins,
  accountEvents,
  transfers,
  genericEntities = NO_GENERIC,
  annotations,
}: Props) {
  const schemaNodes = useSchema((s) => s.nodes);
  const declared = useMemo(() => trackNodes(schemaNodes), [schemaNodes]);
  // A kind that declares a magnitude is drawn as a lane under the track by Timeline.tsx, so it
  // gets no dots here; every other declared kind draws as dots on its own lane.
  const generic = useMemo(() => declared.filter((n) => !n.magnitude), [declared]);
  const genericKinds = useMemo(() => generic.map((n) => n.kind), [generic]);
  // A story's own kind takes the resolver's mark for the live theme and colour mode; with no entry (a kind
  // that has a palette slot is never given one) it keeps its manifest colour as before.
  const ink = useStoryInk();
  const genericHex = useMemo(() => Object.fromEntries(declared.map((n) => [n.kind, ink.get(n.kind)?.mark ?? n.palette])), [declared, ink]);
  const paint = useMemo(() => makePaint(genericHex), [genericHex]);
  // A node's solid mark and its tooltip's dot are the kind's colour clamped for the panel in the
  // current theme and colour mode: a coded kind reads its on-panel var; a declared kind's hex is
  // stepped to 3:1 on the panel surface (the same step the Layers menu's dots take).
  const onMenu = useOnMenu();
  const onPanel = useMemo(
    () =>
      (kind: string): string =>
        // The on-panel variables are hex colours, so they are read directly: wrapped in rgb()
        // the declaration is invalid and the mark does not paint (FIX-2026-11-20).
        genericHex[kind] ? onMenu(genericHex[kind]) : `var(${kindOnPanelVar(kind)})`,
    [genericHex, onMenu],
  );
  // The manifest's word for each kind; a kind it does not label is named by its own id.
  const kindLabels = useMemo(() => new Map(schemaNodes.map((n) => [n.kind, n.label || n.kind])), [schemaNodes]);
  const windowMin = usePlayhead((s) => s.windowMin);
  const windowMax = usePlayhead((s) => s.windowMax);
  const setPlayhead = usePlayhead((s) => s.setPlayhead);
  const pause = usePlayhead((s) => s.pause);
  const navigate = useNavigation((s) => s.navigate);
  const litKeys = useLitKeys();
  // The clock's switch: the times inside the tooltips take its 12 or 24 hour form.
  const form = useTimeForm();

  // Derived geometry - against the VISIBLE window (zoom), not the data bounds.
  const span = windowMax - windowMin;

  // Entity-driven event ticks - transactions (+ logins when passed).
  // `challengeVar` carries the slot STEM for the step-up-auth ring, mirroring the
  // Inspector's outcome colours: "r3" (amber, elevated) for passed or required,
  // "alarm" (red, signal) for failed, null for other events. Storing the stem, not
  // a frozen triplet, keeps the ring mode-aware: it reads `var(--stem-on-panel)`.
  const eventTicks = useMemo(() => {
    if (span <= 0) return [];
    const challengeVarById = new Map<string, "r3" | "alarm">();
    const newDeviceIds = new Set<string>();
    for (const l of logins ?? []) {
      if (l.outcome === "challenge_passed" || l.outcome === "challenge_required") {
        challengeVarById.set(l.id, "r3"); // elevated (amber)
      } else if (l.outcome === "challenge_failed") {
        challengeVarById.set(l.id, "alarm"); // signal (red)
      }
      // The ATO tell: a never-seen device fingerprint (device_trust intel).
      if (l.device_trust === "new") newDeviceIds.add(l.id);
    }
    const blockedIds = new Set((transfers ?? []).filter((t) => t.status === "blocked").map((t) => t.id));
    // The field lines that explain a ring, for the tooltip only (never the accessible name).
    const factsById = new Map<string, string[]>();
    for (const l of logins ?? []) factsById.set(l.id, ringFacts({ deviceTrust: l.device_trust, outcome: l.outcome }));
    for (const t of transfers ?? []) factsById.set(t.id, ringFacts({ status: t.status }));
    const all = [
      ...transactions.map(transactionToEntity),
      ...(logins ?? []).map(loginToEntity),
      ...(accountEvents ?? []).map(accountEventToEntity),
      ...(transfers ?? []).map(transferToEntity),
      ...genericEntities.filter((e) => genericKinds.includes(e.kind)),
    ];
    return all
      .filter((e) => e.timestamp >= windowMin && e.timestamp <= windowMax)
      .map((e) => {
        const kindLabel = kindLabels.get(e.kind) ?? e.kind;
        const brief = nodeBrief(e.displayMetadata.primaryLabel, e.timestamp, form);
        return {
          id: e.id,
          kind: e.kind,
          ts: e.timestamp,
          session: (e.fields as { session_id?: string }).session_id ?? null,
          pct: ((e.timestamp - windowMin) / span) * 100,
          challengeVar: challengeVarById.get(e.id) ?? null,
          newDevice: newDeviceIds.has(e.id),
          blocked: blockedIds.has(e.id),
          // The words are built here, once for the window: this layer redraws at every tick, and a
          // date format for each node at each tick would cost frames. The name holds the kind, the
          // headline and the time, and no ring word; the ring's field lines are in the tooltip.
          // The time takes the clock's form, as the tooltip's does. The name is one imperative
          // followed by values, so the writing rules that apply meet as follows (the Simplified
          // Technical English rules as the Wikipedia article states them):
          //   R2 R4 R5 R6 R7 R11 one imperative, simple present form, no -ing, no passive
          //   R8 two fixed words; the rest is the manifest's own words and a time, printed unchanged
          //   R3 not applicable: no noun cluster is written here
          // Not met: R1 (the dictionary is not at hand, so "Jump" is not checked) and R9 (no article
          // before the kind's label and no full stop, since the name ends in a value).
          name: `Jump to ${kindLabel}: ${brief}`,
          // Among several nodes on one spot this is all the tooltip says of each, so a refused
          // amount has its word here and not in the name.
          tipBrief: e.refused
            ? nodeBrief(refusedText(e.displayMetadata.primaryLabel, e.fields), e.timestamp, form)
            : brief,
          tipLines: recordLines(
            kindLabel,
            e.displayMetadata.primaryLabel,
            e.displayMetadata.secondaryLabel ?? "",
            e.timestamp,
            factsById.get(e.id) ?? [],
            form,
          ),
        };
      });
    // The form is part of what builds the words: a change of the switch builds them again, once.
  }, [transactions, logins, accountEvents, transfers, genericEntities, genericKinds, kindLabels, windowMin, windowMax, span, form]);

  // Density-aware emphasis: as fewer events fall in the window (zoomed in or
  // sparse data), nodes and rings grow, so each event reads as a distinct mark.
  const prominence = nodeProminence(eventTicks.length);

  // The storytelling layer: in an ATO the timing IS the signature. Derive the
  // severity session (the attack thread), the times between its events, the dwell
  // gap before it, and the annotation marks - all from generic ticks. (The
  // days' counts are useCaseDayCells, the chart by day.)
  const story = useMemo(() => {
    const storyTicks: StoryTick[] = eventTicks.map((t) => ({
      id: t.id,
      kind: t.kind,
      ts: t.ts,
      session: t.session,
      severe: t.newDevice || t.blocked || t.kind === "fraud",
    }));
    const sessionId = severitySession(storyTicks);
    const gaps = elapsedChips(storyTicks, sessionId, windowMin, span).map((c) => c.label);
    const first = storyTicks.filter((t) => t.session === sessionId).sort((a, b) => a.ts - b.ts)[0];
    return {
      // The times between the burst's events, told by the tooltip of its first dot.
      burst: gaps.length > 0 ? { id: first.id, note: `Gaps that follow: ${gaps.join(", ")}` } : null,
      gap: quietGap(storyTicks, sessionId, windowMin, span),
      annotationMarks: (annotations ?? [])
        .map((a) => ({
          pct: ((Date.parse(a.timestamp) - windowMin) / span) * 100,
          label: a.label,
          note: a.note,
        }))
        .filter((a) => a.pct >= 0 && a.pct <= 100),
    };
  }, [eventTicks, annotations, windowMin, span]);

  // One line per kind PRESENT in the data, in severity order, so a card-fraud pack keeps its
  // fraud, login and auth trio while a takeover pack grows account_event and transfer lanes.
  const { lanes, positions, kindFor } = useMemo(() => {
    const kindFor = (k: string): string => (k in KIND_SLOT || genericKinds.includes(k) ? k : "auth");
    const lanes = laneKinds(new Set(eventTicks.map((t) => kindFor(t.kind))), genericKinds);
    return { lanes, positions: lanePositions(lanes), kindFor };
  }, [eventTicks, genericKinds]);

  return (
    <>
      {/* The dwell: a bracketed quiet span between the last precursor and
          the takeover burst - in an ATO the silence is evidence too. */}
      {story.gap && story.gap.toPct - story.gap.fromPct > 3 && (
        <div aria-hidden="true" className="pointer-events-none">
          <div
            className="absolute border-t border-dashed"
            style={{
              left: `${story.gap.fromPct}%`,
              width: `${story.gap.toPct - story.gap.fromPct}%`,
              top: 3,
              borderColor: "rgb(var(--r3-rgb) / 0.45)",
            }}
          />
          <span
            className="absolute font-mono text-[8px] tracking-[0.18em] -translate-x-1/2"
            style={{
              left: `${(story.gap.fromPct + story.gap.toPct) / 2}%`,
              top: -3,
              color: "var(--r3-on-panel)",
            }}
          >
            {story.gap.label}
          </span>
        </div>
      )}

      {/* Customer-reported annotations (the phish SMS): a hollow dashed
          diamond - reported, not observed; never a data dot. */}
      {story.annotationMarks.map((a, i) => (
        <span
          key={i}
          className="absolute -translate-x-1/2 pointer-events-auto cursor-help"
          style={{ left: `${a.pct}%`, top: 1, zIndex: 4 }}
          {...tip([a.label, a.note])}
        >
          <span
            className="block rotate-45"
            style={{
              width: 6,
              height: 6,
              border: "1px dashed var(--r3-on-panel)",
              background: "transparent",
            }}
          />
        </span>
      ))}

      {/* Lane lines, one for each present kind, in the kind's colour. */}
      {lanes.map((k) => (
        <div
          key={k}
          aria-hidden="true"
          className="absolute left-0 right-0 pointer-events-none"
          style={{ top: `${positions[k]}%`, height: 1, background: paint(k, 0.45), zIndex: 2 }}
        />
      ))}

      {/* Transfer path - the money-movement lane's connective tissue
          (coordless by design, so it lives in the time dimension). */}
      <TransferPathOverlay
        transfers={transfers ?? []}
        minTime={windowMin}
        span={span}
        laneTop={positions["transfer"]}
      />

      {/* The investigator's paths: the dashed line and the numbered plates of the saved paths and the
          draft, on the track only (this layer is not drawn while the bar is folded). Under the dots'
          z 3 for the line and over it for the plates; it reads the playhead only as which stops lie
          after it, so a tick that crosses no stop does not render it. */}
      <CustomPathTimeline windowMin={windowMin} span={span} lanes={positions} kindFor={kindFor} ticks={eventTicks} />

      {/* Event dots on their kind's lane line. Click fires the unified navigate() primitive
          (BLOOM + selection echo + playhead seek + pause). Hover or
          focus shows the tooltip layer's words (data-tip). Wrapped in
          a button for keyboard access; the 12 px hit-target halo is
          invisible (background transparent) and centered around the
          4 px visible dot. */}
      {eventTicks.map((tick) => {
        const kind = kindFor(tick.kind);
        const laneTop = positions[kind] ?? 50;
        const note = story.burst?.id === tick.id ? story.burst.note : null;
        // Heavier dot for severity-bearing events: fraud txns, the
        // never-seen-device login, and any blocked transfer.
        const emphatic = kind === "fraud" || tick.newDevice || tick.blocked;
        const unlit = litKeys !== null && !litKeys.has(recordKey({ kind: tick.kind, id: tick.id }));
        return (
          <button
            type="button"
            key={tick.id}
            {...tip(note ? [...tick.tipLines, note] : tick.tipLines, onPanel(kind))}
            data-tip-note={note ?? undefined}
            data-tip-node={tick.tipBrief}
            data-node-kind={tick.kind}
            data-tag-key={recordKey({ kind: tick.kind, id: tick.id })}
            {...(unlit ? { "data-unlit": "" } : {})}
            onContextMenu={(e) => openTagMenuFrom(e, [{ kind: canonicalKind(tick.kind), id: tick.id }], "tick")}
            onClick={(e) => {
              e.stopPropagation();
              const tx = transactions.find((t) => t.id === tick.id);
              if (tx) {
                navigate({ kind: tx.is_fraud ? "fraud" : "auth", tx });
                return;
              }
              const login = (logins ?? []).find((l) => l.id === tick.id);
              if (login) {
                navigate({ kind: "login", login });
                return;
              }
              const ev = (accountEvents ?? []).find((a) => a.id === tick.id);
              if (ev) {
                navigate({ kind: "account_event", event: ev });
                return;
              }
              const tr = (transfers ?? []).find((t) => t.id === tick.id);
              if (tr) {
                navigate({ kind: "transfer", transfer: tr });
                return;
              }
              const ge = genericEntities.find((g) => g.id === tick.id);
              if (ge) {
                navigate({ kind: "entity", entity: ge });
                return;
              }
              setPlayhead(project.msAt(tick.pct / 100));
              pause();
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full cursor-pointer hover:scale-150 transition-transform flex items-center justify-center"
            style={{
              left: `${tick.pct}%`,
              top: `${laneTop}%`,
              width: 12,
              height: 12,
              background: "transparent",
              padding: 0,
              border: "none",
              zIndex: unlit ? 2 : 3,
            }}
            aria-label={tick.name}
          >
            {/* The ATO tell ring: a never-seen device gets a red ring on
                the login lane - the one dot a reviewer must find. */}
            {!unlit && tick.newDevice && (
              <span
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
                style={{
                  width: 10 + prominence * 5,
                  height: 10 + prominence * 5,
                  border: "1px solid var(--alarm-on-panel)",
                }}
              />
            )}
            {!unlit && tick.challengeVar && !tick.newDevice && (
              <span
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
                style={{
                  width: 8 + prominence * 4,
                  height: 8 + prominence * 4,
                  border: `1px solid var(--${tick.challengeVar}-on-panel)`,
                }}
              />
            )}
            {unlit ? (
              <span
                aria-hidden="true"
                className="block rounded-full"
                style={{ width: 3 + prominence * 4, height: 3 + prominence * 4, background: "var(--unlit)" }}
              />
            ) : tick.blocked ? (
              // Blocked transfer: hollow, red-rimmed - the system visibly
              // catching wire #2 must not look like a coffee purchase.
              <span
                aria-hidden="true"
                className="block rounded-full"
                style={{
                  width: 5 + prominence * 3,
                  height: 5 + prominence * 3,
                  background: "transparent",
                  border: "1.5px solid var(--alarm-on-panel)",
                }}
              />
            ) : (
              <span
                aria-hidden="true"
                className="block rounded-full"
                style={{
                  width: (emphatic ? 4 : 3) + prominence * 4,
                  height: (emphatic ? 4 : 3) + prominence * 4,
                  // The kind's colour clamped for the panel (3:1 on it, in every theme and mode).
                  background: onPanel(kind),
                }}
              />
            )}
          </button>
        );
      })}

    </>
  );
});
