import type { CSSProperties } from "react";

/** A row that carries a colour takes a light tint of it while the pointer is on it: index.css has the rule. A row
 *  without one gets nothing here and keeps its grey. */
export const rowTint = (colour: string | null): { "data-tint"?: true; style?: CSSProperties } =>
  colour === null ? {} : { "data-tint": true, style: { "--tint": colour } as CSSProperties };
