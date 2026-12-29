import { Target } from "lucide-react";
import { useNavigation } from "../../store/navigation";
import type { EntityMatch } from "../../lib/matches";
import { entityLngLat } from "../../lib/node-anchor";
import { tip } from "../ui/Tip";

interface Props {
  entity: EntityMatch;
  variant: "chrome" | "row";
}

const SIZE_CLASS: Record<Props["variant"], string> = {
  chrome: "w-6 h-[22px]",
  row: "w-[18px] h-4",
};

const ICON_SIZE: Record<Props["variant"], number> = {
  chrome: 13,
  row: 10,
};

/** The sign that goes to an event on the map: in the Inspector's head, and at the end of a
 *  row of the left list whose own press only shows the event. A press runs
 *  useNavigation.navigate: the map turns and comes closer, the place pulses, the clock
 *  goes to the event's time and stands, and the event is selected. A record without a place has none. */
export function TargetButton({ entity, variant }: Props) {
  const navigate = useNavigation((s) => s.navigate);
  if (entityLngLat(entity) === null) return null;

  return (
    <button
      type="button"
      data-variant={variant}
      data-no-drag
      onClick={(e) => {
        e.stopPropagation();
        navigate(entity);
      }}
      // The icon alone. Its colour is the one made to be read on a panel.
      className={`inline-flex items-center justify-center rounded-[2px] text-[color:var(--r1-on-panel)] cursor-pointer flex-shrink-0 hover:bg-accent/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent transition-colors ${SIZE_CLASS[variant]}`}
      aria-label="Go to this event on the map"
      {...tip(["Go to this event on the map"])}
    >
      <Target size={ICON_SIZE[variant]} strokeWidth={2} />
    </button>
  );
}
