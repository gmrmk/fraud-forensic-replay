/**
 * useCaseDayCells - the days of the case's chart (one per Houston day: its count of
 * events, and how many of them are severe). In lib, not in the component, so the
 * component's file exports a component only (react-refresh clean).
 */
import { useMemo } from "react";
import { usePlayhead } from "../store/playhead";
import {
  accountEventToEntity,
  loginToEntity,
  transactionToEntity,
  transferToEntity,
} from "./adapters/ffr-seed";
import { dayCells, type StoryTick } from "./timeline-story";
import { dotKinds } from "./case-events";
import { useSchema } from "../store/schema";
import type { Entity } from "./entity";
import type { DayDensityCell } from "../components/timeline/TimelineShell";
import type { AccountEvent, Transaction, LoginEvent, Transfer } from "../types";

export function useCaseDayCells(
  transactions: Transaction[],
  logins: LoginEvent[] | undefined,
  accountEvents: AccountEvent[] | undefined,
  transfers: Transfer[] | undefined,
  genericEntities: Entity[] | undefined,
  /** True for the whole case, false for the part the zoom shows. */
  whole = false,
): DayDensityCell[] {
  const windowMin = usePlayhead((s) => (whole ? s.minTime : s.windowMin));
  const windowMax = usePlayhead((s) => (whole ? s.maxTime : s.windowMax));
  const nodes = useSchema((s) => s.nodes);
  const span = windowMax - windowMin;
  return useMemo(() => {
    if (span <= 0) return [];
    const newDeviceIds = new Set<string>();
    for (const l of logins ?? []) {
      if (l.device_trust === "new") newDeviceIds.add(l.id);
    }
    const blockedIds = new Set(
      (transfers ?? []).filter((t) => t.status === "blocked").map((t) => t.id),
    );
    // A manifest kind counts where the track draws it as a dot, as the step keys walk it.
    const dots = dotKinds(nodes);
    const all = [
      ...transactions.map(transactionToEntity),
      ...(logins ?? []).map(loginToEntity),
      ...(accountEvents ?? []).map(accountEventToEntity),
      ...(transfers ?? []).map(transferToEntity),
      ...(genericEntities ?? []).filter((e) => dots.has(e.kind)),
    ];
    const storyTicks: StoryTick[] = all
      .filter((e) => e.timestamp >= windowMin && e.timestamp <= windowMax)
      .map((e) => ({
        id: e.id,
        kind: e.kind,
        ts: e.timestamp,
        session: (e.fields as { session_id?: string }).session_id ?? null,
        severe:
          newDeviceIds.has(e.id) || blockedIds.has(e.id) || e.kind === "fraud",
      }));
    return dayCells(storyTicks, windowMin, windowMax);
  }, [transactions, logins, accountEvents, transfers, genericEntities, nodes, windowMin, windowMax, span]);
}
