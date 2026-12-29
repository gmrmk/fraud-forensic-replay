/**
 * Bridge from EntityMatch (a navigation concept) to useSelection's
 * kind-specific select actions: the record is shown in the Inspector, and
 * the clock and the map stay. useNavigation calls it too, as the last part
 * of going to a record.
 */
import { useSelection } from "../store/selection";
import type { EntityMatch } from "./matches";

export function echoSelection(entity: EntityMatch): void {
  const sel = useSelection.getState();
  if (entity.kind === "auth" || entity.kind === "fraud") sel.selectTransaction(entity.tx);
  else if (entity.kind === "login") sel.selectLogin(entity.login);
  else if (entity.kind === "account_event") sel.selectAccountEvent(entity.event);
  else if (entity.kind === "transfer") sel.selectTransfer(entity.transfer);
  else if (entity.kind === "entity") sel.selectEntity(entity.entity);
  else sel.selectPlace(entity.place);
}
