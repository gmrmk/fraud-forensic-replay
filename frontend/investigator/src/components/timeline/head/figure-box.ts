// frontend/investigator/src/components/timeline/head/figure-box.ts
// The look every number at the line shares: its side, its distance from the line, its padding and the
// patch of the bar's own surface under it, which holds its contrast over the tallest bar behind it. A
// number's height and place in its plot are its owner's.
import type { CSSProperties } from "react";
import { FIGURE_GAP_PX, FIGURE_PAD_PX, type FigureSide } from "../../../lib/head-edge";

export const figureBox = (side: FigureSide): CSSProperties => ({
  position: "absolute",
  whiteSpace: "nowrap",
  pointerEvents: "auto",
  fontVariantNumeric: "tabular-nums",
  ...(side === "left" ? { right: "100%", marginRight: FIGURE_GAP_PX } : { left: FIGURE_GAP_PX }),
  padding: `0 ${FIGURE_PAD_PX}px`,
  backgroundColor: "rgb(var(--panel-base))",
});
