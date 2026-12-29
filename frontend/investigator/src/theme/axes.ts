// frontend/investigator/src/theme/axes.ts
export type Theme = "dark" | "light";
export type ColorMode =
  | "rainbow"
  | "neon"
  | "deuteranopia"
  | "protanopia"
  | "tritanopia"
  | "monochrome"
  | "quiet";

export const THEMES: readonly Theme[] = ["dark", "light"];
export const COLOR_MODES: readonly ColorMode[] = [
  "rainbow",
  "neon",
  "deuteranopia",
  "protanopia",
  "tritanopia",
  "monochrome",
  "quiet",
];
export const DEFAULT_THEME: Theme = "dark";
// The scheme the app opens in, "Default" in the picker. All seven share one design; the six others are a choice
// of colours in Appearance, and a choice once made is kept. index.html names the same scheme, so the first paint has it too.
export const DEFAULT_COLOR: ColorMode = "quiet";
