import type { RecordInfo } from "../components/notes/record-lookup";
import { useNavigation } from "../store/navigation";

/**
 * Go to a stop of a path: it is selected, the clock stands at its time, and the globe turns to it at the zoom it has.
 * A plain `navigate` comes closer on the second press at one place, so two stops at one address would end in the
 * streets. `turn` is false for a press on the globe itself, where the stop is in sight already.
 */
export function goToStop(info: RecordInfo, turn = true): void {
  const nav = useNavigation.getState();
  nav.navigate(info.match, { pan: false });
  if (turn && info.lngLat !== null) nav.panTo(info.lngLat);
}
