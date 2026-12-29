import {
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronDown, ChevronUp, Pin, X } from "lucide-react";
import { usePivotStore } from "../../store/pivot";
import { useTextSize } from "../../store/text-size";
import { windowToChrome } from "../../lib/text-size";
import { COLLAPSED_BAR_HEIGHT } from "../../lib/window-dims";
import { tip } from "../ui/Tip";
import { focusAfterHidden, returnFocus, takeInitialFocus } from "../../lib/window-focus";

/** Body height floor and the gap left under a window's bottom edge (px). */
const BODY_MIN_HEIGHT = 96;
const BODY_BOTTOM_MARGIN = 12;
/** shortcut: the header is taken as a name of two lines with a line under it; measure it when names take three. */
const HEADER_HEIGHT = 72;

/** The window's pin: what it holds is its caller's, and so are its words. */
export interface WindowPin {
  on: boolean;
  name: string;
  tip: string;
  onPress: () => void;
}

interface Props {
  id: string;
  /** The dialog's name. The heading's tooltip gives it where it says more than the heading. */
  title: string;
  heading: string;
  /** One quiet line under the heading. */
  sub?: string;
  /** Current on-screen position (screen anchor, or the projected node
   *  position + tether offset computed by PivotWindowsLayer). */
  anchorScreen: { x: number; y: number };
  z: number;
  pin?: WindowPin;
  collapsed: boolean;
  /** The record is ahead of the playhead: the window stays and stays solid, its words in the muted ink of a
   *  later row (index.css), so that nothing under it runs through them. */
  dimmed?: boolean;
  /** A tied window's drags adjust the tether offset (layer computes);
   *  screen drags go straight to the store. */
  onDragTo?: (x: number, y: number) => void;
  /** A cue at the body's lower edge while the body can scroll further down (the `.foot-cue` rule of
   *  index.css). Off by default: the frame is every window's. */
  footCue?: boolean;
  children: ReactNode;
}

function Sign({ name, words = name, onPress, children }: { name: string; words?: string; onPress: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onPress(); }}
      className="grid h-7 w-7 place-items-center rounded-[9px] text-text hover:bg-text/10"
      aria-label={name}
      {...tip([words])}
    >
      {children}
    </button>
  );
}

/** The one window chrome of the workspace: a name, and at its right the window's pin (where it has one),
 *  its fold and its close. Drag via pointer capture on the header. NO Esc-close (owner law): close is the
 *  explicit × only.
 *
 *  Fold motion: clip-path inset transition on the inner chrome div
 *  (compositor-eligible), shadow as drop-shadow filter on the outer
 *  wrapper so it hugs the clipped silhouette. Body content fades. */
export function WindowFrame({ id, title, heading, sub, anchorScreen, z, pin, collapsed, dimmed = false, onDragTo, footCue = false, children }: Props) {
  const updatePosition = usePivotStore((s) => s.updatePosition);
  const bringToFront = usePivotStore((s) => s.bringToFront);
  const closeWindow = usePivotStore((s) => s.closeWindow);
  const toggleCollapsed = usePivotStore((s) => s.toggleCollapsed);

  const textSize = useTextSize((s) => s.size);
  const frameRef = useRef<HTMLDivElement>(null);
  // A popout's opener asked for focus: take it once. Keyed on z too, so re-pressing the
  // pop-out control for an open window (which raises z) moves focus to it.
  useEffect(() => {
    if (takeInitialFocus(id)) frameRef.current?.focus();
  }, [id, z]);

  // A focused window that leaves the page without its close control (its pin rotated behind the
  // globe) hands focus on instead of dropping it to <body>. The layout cleanup runs while the node
  // is still attached; the check waits for the commit to finish, so StrictMode's rehearsal
  // unmount (the node stays attached) moves nothing.
  useLayoutEffect(() => {
    const node = frameRef.current;
    return () => {
      if (!node?.contains(document.activeElement)) return;
      queueMicrotask(() => {
        const dropped = !document.activeElement || document.activeElement === document.body;
        if (!node.isConnected && dropped) focusAfterHidden(id);
      });
    };
  }, [id]);

  // Drag origin: cursor position at pointerdown + the window's position at
  // pointerdown (from props - no DOM rect read; happy-dom-safe).
  const dragRef = useRef<{ startX: number; startY: number; winX: number; winY: number } | null>(null);

  const onHeaderPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const tgt = e.target as HTMLElement;
      if (tgt.closest("[data-no-drag]")) return;
      dragRef.current = {
        startX: e.clientX, startY: e.clientY,
        winX: anchorScreen.x, winY: anchorScreen.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [anchorScreen.x, anchorScreen.y]
  );

  const onHeaderPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragRef.current) return;
      const x = dragRef.current.winX + (e.clientX - dragRef.current.startX);
      const y = dragRef.current.winY + (e.clientY - dragRef.current.startY);
      if (onDragTo) onDragTo(x, y);
      else updatePosition(id, x, y);
    },
    [id, onDragTo, updatePosition]
  );

  const onHeaderPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
  }, []);

  return (
    <div
      // Non-modal by design: no focus trap (multiple windows coexist). A popout takes focus
      // once on open and hands it back to its opener on close (window-focus.ts); Esc-close
      // is forbidden by owner law.
      ref={frameRef}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-window-frame={id}
      data-later={dimmed || undefined}
      className="absolute rounded-[14px] pointer-events-auto win-enter"
      style={{
        left: anchorScreen.x,
        top: anchorScreen.y,
        zIndex: z,
        filter: "drop-shadow(0 10px 28px rgb(0 0 0 / 0.35))",
      }}
      // Control buttons stopPropagation intentionally, so tapping a control
      // on a back window acts without raising it to the front first.
      onPointerDown={() => bringToFront(id)}
    >
      <div
        className="chrome-zoom relative overflow-hidden rounded-[14px] min-w-[196px] max-w-[300px] bg-[rgb(var(--panel-base))]"
        style={{
          boxShadow: "inset 0 0 0 1px rgb(var(--edge-light) / 0.10)",
          clipPath: collapsed
            ? `inset(0 0 calc(100% - ${COLLAPSED_BAR_HEIGHT}px) 0 round 14px)`
            : "inset(0 0 0 0 round 14px)",
          transition: "clip-path var(--dur-normal) var(--ease-out-expo)",
        }}
      >
        <div
          data-window-header
          className="px-[13px] pb-1 pt-2 cursor-grab active:cursor-grabbing select-none"
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
        >
          {/* Floated, and no taller than one line to the text: a name's second line runs on under the signs. */}
          <div data-window-corner data-no-drag className="float-right -mr-2.5 -mt-1 mb-[-5px] ml-1.5 flex">
            {pin && (
              <Sign name={pin.name} words={pin.tip} onPress={pin.onPress}>
                <Pin aria-hidden size={16} fill={pin.on ? "currentColor" : "none"} />
              </Sign>
            )}
            <Sign name={collapsed ? "Open the window" : "Fold the window"} onPress={() => toggleCollapsed(id)}>
              {collapsed ? <ChevronDown aria-hidden size={16} /> : <ChevronUp aria-hidden size={16} />}
            </Sign>
            <Sign
              name="Close window"
              onPress={() => {
                closeWindow(id);
                // A window that stays to ask about its words keeps the focus, and its opener for when it goes.
                if (!usePivotStore.getState().windows.some((w) => w.id === id)) returnFocus(id);
              }}
            >
              <X aria-hidden size={16} />
            </Sign>
          </div>
          <div data-window-name className={`text-[14px] font-semibold leading-5 text-text [overflow-wrap:anywhere] ${collapsed ? "line-clamp-1" : ""}`} {...(heading === title ? {} : tip([title]))}>
            {heading}
          </div>
          {sub && !collapsed && <div data-window-sub className="text-[10px] leading-[17px] text-muted [overflow-wrap:anywhere]">{sub}</div>}
        </div>
        {/* Body is the only scroller: capped so the window ends inside the
            viewport (top edge + header + margin off 100vh, floored so a window
            dragged low stays usable). Header chrome sits outside it. */}
        <div
          data-window-body
          data-foot-cue={footCue ? "" : undefined}
          className={`px-[13px] pb-2.5 pt-1.5 ${footCue ? "foot-cue" : ""} overflow-y-auto`}
          style={{
            // The window's top is a window length; the cap lives in the zoomed box, so the top is
            // converted in, and the window's height (--vh-c) is already the chrome's.
            maxHeight: `max(${BODY_MIN_HEIGHT}px, calc(var(--vh-c) - ${windowToChrome(Math.max(0, anchorScreen.y), textSize) + HEADER_HEIGHT + BODY_BOTTOM_MARGIN}px))`,
            opacity: collapsed ? 0 : 1,
            pointerEvents: collapsed ? "none" : "auto",
            transition: "opacity var(--dur-normal) var(--ease-out-expo)",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
