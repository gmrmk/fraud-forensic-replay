// frontend/investigator/src/theme/tokens.ts
import type { Theme, ColorMode } from "./axes";
import { THEMES, COLOR_MODES } from "./axes";
import { hexToRgb01 } from "./to-rgb";
import { legibleOnPanel, compositeOver, relativeLuminance, contrastRatio } from "./legibility";

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface RiskRamp {
  r0: string;
  r1: string;
  r2: string;
  r3: string;
  r4: string;
}

export interface MaterialTokens {
  /** space-separated RGB triplets e.g. "34 42 54" */
  panelBase: string;
  panelFloor: string;
  edgeLight: string;
  edgeContact: string;
  panelHairline: number;
  elevAmbient: string;
  elevRaised: string;
  elevFocal: string;
}

export interface NeutralTokens {
  bg: string;
  surface: string;
  hairline: string;
  text: string;
  textMuted: string;
  textFaint: string;
  /** A thing a match does not light: seen against the ground, and under every text grey. */
  unlit: string;
  ink900: string;
}

export interface GlobeTokens {
  sky: string;
  horizon: string;
  fog: string;
}

/**
 * Panel-legible kind colors. Each is the corresponding kind-slot
 * color (entity-mapping.ts: auth→r1, login→r2, account_event→r3, fraud→alarm,
 * place→textFaint) luminance-clamped to clear WCAG AA on the instrument panel.
 * The globe slots themselves are tuned for the dark globe substrate and read as
 * low as 1.1:1 as panel text; these are the panel-substrate variant. Keyed by
 * the five slots every entity kind maps to.
 */
export interface OnPanelTokens {
  r1: string;
  r2: string;
  r3: string;
  /** The two ramp slots a note can take beside r1 to r3 (custom notes): the slot clamped on the
   *  same surface as the three above. Emitted as --r0-on-panel and --r4-on-panel. */
  r0: string;
  r4: string;
  alarm: string;
  textFaint: string;
  /** Decision and queue words (capsules, flags, linked counts) at panel legibility. */
  pass: string;
  wait: string;
  queue: string;
  /** The strip's time and counts: textFaint at GREY_TARGET on every kind's tinted row. Emitted as
   *  --ticker-status-on-panel. */
  tickerStatus: string;
  /** The bar's second lines: the muted colour, in light darkened to CAPTION_TARGET. Emitted as
   *  --caption-on-glass. */
  caption: string;
  /** The strip's kind label: each kind's on-panel colour at GREY_TARGET on its own tinted row. Emitted as
   *  --ticker-kind-<kind>; transfer reads auth's, place keeps --text-faint-on-panel. */
  tickerKind: { fraud: string; auth: string; login: string; account_event: string };
  /** The chart's colour as a word (Paused), at GREY_TARGET on the panel. Emitted as --chart-ink. */
  chart: string;
}

/** The decision layer's colours beside --alarm (FAIL): PASS green, WAITING amber, a model's
 *  queue flag blue. The word always carries the meaning; colour reinforces it. */
export interface VerdictTokens {
  pass: string;
  wait: string;
  queue: string;
}

export interface ThemePalette {
  theme: Theme;
  color: ColorMode;
  ramp: RiskRamp;
  alarm: string;
  material: MaterialTokens;
  neutral: NeutralTokens;
  globe: GlobeTokens;
  onPanel: OnPanelTokens;
  verdict: VerdictTokens;
  /** The chart by day. Emitted as --chart. */
  chart: string;
}

export type PaletteTable = Record<Theme, Record<ColorMode, ThemePalette>>;

// ─── Neutral tokens ───────────────────────────────────────────────────────────

/** The greys, the same in every scheme: one calm surface in each theme. A scheme brings its colours, no ground. */
const NEUTRAL: Record<Theme, NeutralTokens> = {
  dark: {
    bg: "#131416", surface: "#26272a", hairline: "#3c3e42",
    text: "#f4f4f4", textMuted: "#b0b2b7", textFaint: "#afb1b6", unlit: "#4b4e53",
    ink900: "#131416",
  },
  light: {
    bg: "#e9ebee", surface: "#ffffff", hairline: "#e0e2e5",
    text: "#17191b", textMuted: "#585c62", textFaint: "#5c6066", unlit: "#b9bcc0",
    ink900: "#e9ebee",
  },
};

// ─── Material tokens ──────────────────────────────────────────────────────────

/** The surfaces, the same in every scheme: opaque, flat, one soft shadow, no line around them. */
const MATERIAL: Record<Theme, MaterialTokens> = {
  dark: {
    panelBase: "38 39 42", panelFloor: "27 28 31",
    edgeLight: "255 255 255", edgeContact: "0 0 0", panelHairline: 0,
    elevAmbient: "0 0 0 0 transparent", elevRaised: "0 10px 28px rgba(0,0,0,.35)", elevFocal: "0 10px 28px rgba(0,0,0,.35)",
  },
  light: {
    panelBase: "255 255 255", panelFloor: "241 242 244",
    edgeLight: "255 255 255", edgeContact: "23 25 27", panelHairline: 0,
    elevAmbient: "0 1px 3px rgba(23,25,27,.12)", elevRaised: "0 10px 28px rgba(23,25,27,.18)", elevFocal: "0 10px 28px rgba(23,25,27,.18)",
  },
};

// ─── Ramps ────────────────────────────────────────────────────────────────────

const RAMPS: Record<ColorMode, Record<Theme, RiskRamp>> = {
  rainbow: {
    dark: { r0: "#6E8BB0", r1: "#8FA3A0", r2: "#C9A86A", r3: "#D98A4E", r4: "#D7503A" },
    light: { r0: "#4E6E96", r1: "#6E8A86", r2: "#A9863F", r3: "#B8702F", r4: "#B23B28" },
  },
  neon: {
    // r2 (the login / identity slot) is MAGENTA in neon: login nodes
    // read magenta in the vivid mode, as they did
    // before entities became mode-aware ramp slots. r3 (elevated) is a vivid
    // orange, decoupled from the red --alarm channel - it used to
    // equal the neon alarm (#FF3D2E dark / #D62719 light), which made a DECLINE
    // pill and a REVIEW pill render identical in neon. Both are neon-only tweaks;
    // the CVD-safe ramps (deut/prot/trit/mono) are untouched, so login + the
    // verdict trio stay luminance-distinct where it matters.
    dark: { r0: "#0A2A38", r1: "#00E5FF", r2: "#FF5CE8", r3: "#FF7A1A", r4: "#FFFFFF" },
    light: { r0: "#0A2A38", r1: "#00A6B8", r2: "#C4138F", r3: "#C2520C", r4: "#1A1A1A" },
  },
  deuteranopia: {
    dark: { r0: "#00204D", r1: "#00316F", r2: "#767676", r3: "#C6B66B", r4: "#FFE946" },
    light: { r0: "#00204D", r1: "#31446B", r2: "#666970", r3: "#A99A5F", r4: "#FFE945" },
  },
  protanopia: {
    dark: { r0: "#00204D", r1: "#00316F", r2: "#767676", r3: "#C6B66B", r4: "#FFE946" },
    light: { r0: "#00204D", r1: "#31446B", r2: "#666970", r3: "#A99A5F", r4: "#FFE945" },
  },
  tritanopia: {
    dark: { r0: "#023858", r1: "#045A8D", r2: "#3690C0", r3: "#74A9CF", r4: "#D0D1E6" },
    light: { r0: "#045A8D", r1: "#2B8CBE", r2: "#74A9CF", r3: "#BDC9E1", r4: "#F1EEF6" },
  },
  monochrome: {
    dark: { r0: "#F2F2F2", r1: "#BFBFBF", r2: "#8C8C8C", r3: "#595959", r4: "#1A1A1A" },
    light: { r0: "#1A1A1A", r1: "#595959", r2: "#8C8C8C", r3: "#BFBFBF", r4: "#F2F2F2" },
  },
  // The default: greys only. Colour is kept for the alarm.
  quiet: {
    dark: { r0: "#6e7177", r1: "#e3e4e6", r2: "#8b8f97", r3: "#c9cbd0", r4: "#ffffff" },
    light: { r0: "#a4a8ae", r1: "#3c4046", r2: "#7d828a", r3: "#5c6066", r4: "#17191b" },
  },
};

// ─── Alarm values ─────────────────────────────────────────────────────────────

const ALARM_BASE: Record<Theme, string> = {
  dark: "#FF6B35",
  // Nudged #D55E00 -> #D62719 so alarm TEXT (StalenessBanner, loadError)
  // clears WCAG AA. #D62719 still failed AA as panel text on
  // the lower light panel stops (4.37:1 panelBase, 4.10:1 panelFloor); nudged to
  // #C9221A, which clears 4.5:1 on every light panel surface (panelFloor 4.58:1).
  // --alarm is the shared fraud+alarm channel, so this also reshades light-mode fraud
  // markers to the slightly deeper red (verify the light globe markers + BLOCKED pill).
  light: "#C9221A",
};

const ALARM_OVERRIDES: Partial<Record<ColorMode, Partial<Record<Theme, string>>>> = {
  // neon-light alarm override (#D62719) DROPPED M2 step A (2026-06-20): on the
  // post-2026-06-18 darker light panels it was sub-AA as panel text (4.37:1 panelBase,
  // 4.10:1 panelFloor), and neon was the opening color mode then - so the most-seen view kept
  // a sub-AA alarm-text gap. It now falls back to ALARM_BASE.light (#C9221A, AA-clear on
  // every light stop). neon-DARK keeps its vivid #FF3D2E (bright red on the dark panel).
  neon: { dark: "#FF3D2E" },
  monochrome: { dark: "#FFFFFF", light: "#000000" },
  quiet: { dark: "#ff6d60", light: "#c42e21" },
};

function resolveAlarm(color: ColorMode, theme: Theme): string {
  return ALARM_OVERRIDES[color]?.[theme] ?? ALARM_BASE[theme];
}

// ─── Verdict colours ──────────────────────────────────────────────────────────
// The CVD rows keep the four verdicts (with --alarm) luminance- or hue-separated where that mode
// can see it; in monochrome the word carries the meaning, as with DECLINE / REVIEW / ALLOW.

const VERDICT: Record<ColorMode, Record<Theme, VerdictTokens>> = {
  rainbow: {
    dark: { pass: "#7DBE7A", wait: "#E3B341", queue: "#5E9BE0" },
    light: { pass: "#2F7D32", wait: "#E3B341", queue: "#2A62B0" },
  },
  neon: {
    dark: { pass: "#39F58A", wait: "#FFC83D", queue: "#3D8BFF" },
    light: { pass: "#0B8A3C", wait: "#FFC83D", queue: "#1557C9" },
  },
  deuteranopia: {
    dark: { pass: "#9CCBFF", wait: "#FFE946", queue: "#7A7CFF" },
    light: { pass: "#24609E", wait: "#FFE946", queue: "#4A43C4" },
  },
  protanopia: {
    dark: { pass: "#9CCBFF", wait: "#FFE946", queue: "#7A7CFF" },
    light: { pass: "#24609E", wait: "#FFE946", queue: "#4A43C4" },
  },
  tritanopia: {
    dark: { pass: "#5FE3D0", wait: "#FF9EC8", queue: "#A9B9FF" },
    light: { pass: "#0A7A6E", wait: "#FF9EC8", queue: "#3F55C8" },
  },
  monochrome: {
    dark: { pass: "#D9D9D9", wait: "#A6A6A6", queue: "#8C8C8C" },
    light: { pass: "#262626", wait: "#D9D9D9", queue: "#737373" },
  },
  quiet: {
    dark: { pass: "#6fcf82", wait: "#f2d64b", queue: "#8b8f97" },
    light: { pass: "#18672f", wait: "#f2d64b", queue: "#3c4046" },
  },
};

// ─── The chart by day ─────────────────────────────────────────────────────────

/** One colour in each scheme, at least 3 to 1 on the panel. The severe part of a day lies on it in the alarm's
 *  colour, so it is one the scheme's reader tells from the alarm. */
const CHART: Record<ColorMode, Record<Theme, string>> = {
  rainbow: { dark: "#6E8BB0", light: "#4E6E96" },
  neon: { dark: "#00E5FF", light: "#00A1B3" },
  deuteranopia: { dark: "#328CFF", light: "#24609E" },
  protanopia: { dark: "#328CFF", light: "#24609E" },
  tritanopia: { dark: "#74A9CF", light: "#2B8CBE" },
  monochrome: { dark: "#8C8C8C", light: "#8C8C8C" },
  quiet: { dark: "#f0a43c", light: "#d47a00" },
};

// ─── Globe tokens ─────────────────────────────────────────────────────────────

const GLOBE_BY_THEME: Record<Theme, GlobeTokens> = {
  dark: {
    sky: "#000814",
    horizon: "#001a33",
    fog: "#000814",
  },
  // Light theme keeps DARK space tokens - "lit planet on dark space" (Apple-Maps /
  // Google-Earth model); space is theme-independent. NOTE (verified by live probe
  // 2026-06-18): under GLOBE projection maplibre's setSky sky/horizon/fog colors are
  // INERT (issue #5230) - the off-globe void is whatever sits BEHIND the transparent
  // canvas, and is set by the .globe-space CSS backdrop (index.css + App.tsx), NOT
  // by these tokens. The earlier pale daytime-blue (#CFE0F2…) was a red herring: it
  // never painted the void; the near-white bg-ground page showing through did. These
  // dark values are kept as the correct semantic + a Mercator-projection fallback
  // (where setSky IS honored).
  light: {
    sky: "#050B18",
    horizon: "#0E2A52",
    fog: "#050B18",
  },
};

// ─── Builder ──────────────────────────────────────────────────────────────────

/** The on-panel kind colours hold on the panel with this much of their own tint. */
const PULSE_PEAK_ALPHA = 0.1;

/** The contrast target of the grey texts and of the strip's words. Small letters lose part of their
 *  computed ratio to antialiasing (down to 0.769 of it, dark on light), so 6.0 computed is what keeps
 *  4.5 by pixels. A colour takes the least lightness step, hue and saturation held, that reaches it. */
export const GREY_TARGET = 6.0;

/** The contrast target of the bar's second lines in light, its smallest text. */
const CAPTION_TARGET = 8.6;

/** The alpha of the plate behind a globe mark's words (the WAITING tag): equal to PLATE_ALPHA in
 *  components/verdict/tone-style.ts, which this file cannot import. panel-colour.test.ts pins that
 *  the two agree. */
export const GREY_PLATE_ALPHA = 0.9;

/** Parse a "r g b" material triplet (0..255) into 0..1 rgb for the contrast math. */
export function parseTriplet01(triplet: string): [number, number, number] {
  const [r, g, b] = triplet.split(/\s+/).map((n) => parseInt(n, 10) / 255);
  return [r, g, b];
}

/** Round a 0..1 rgb colour to the 8-bit channels a browser composites in. */
function quantize8([r, g, b]: [number, number, number]): [number, number, number] {
  return [Math.round(r * 255) / 255, Math.round(g * 255) / 255, Math.round(b * 255) / 255];
}

/** The least favourable of some surfaces: the lightest in dark, the darkest in light. */
const hardest = (theme: Theme, ...surfaces: [number, number, number][]) =>
  surfaces.reduce((a, b) => ((relativeLuminance(b) < relativeLuminance(a)) === (theme === "light") ? b : a));

function buildCell(theme: Theme, color: ColorMode): ThemePalette {
  const ramp = RAMPS[color][theme];
  const alarm = resolveAlarm(color, theme);
  const verdict = VERDICT[color][theme];
  const chart = CHART[color][theme];

  const material = MATERIAL[theme];
  const neutral = NEUTRAL[theme];

  const globe: GlobeTokens = { ...GLOBE_BY_THEME[theme] };

  // Panel-legible kind colors: clamp each kind-slot color toward the
  // panel-contrasting end until it clears WCAG AA on the panel under a tint of its own, as a tag and a
  // pointed row have. In light the panel's floor is the darker of its two surfaces, so it governs there.
  const panel = parseTriplet01(material.panelBase);
  const worstStop = theme === "dark" ? panel : parseTriplet01(material.panelFloor);
  const tintedBg = (slotHex: string) =>
    compositeOver(hexToRgb01(legibleOnPanel(slotHex, worstStop)), PULSE_PEAK_ALPHA, worstStop);
  const faintOnPanel = legibleOnPanel(neutral.textFaint, panel, GREY_TARGET);
  // The strip's time and counts stand on the row of any kind: one colour must hold on the least
  // favourable of the tinted rows, in the 8 bits a page composites in. place tints with the faint grey.
  const tintedRow = (slotHex: string) =>
    hardest(theme, panel, quantize8(compositeOver(hexToRgb01(slotHex), PULSE_PEAK_ALPHA, panel)));
  const tickerSurface = hardest(theme, ...[alarm, ramp.r1, ramp.r2, ramp.r3, neutral.textFaint].map(tintedRow));
  // The light plate (--bg at the plate alpha over black) is darker than the white panel, and the words of
  // a globe tag sit on it, so in light the alarm and the verdicts are measured on the plate. The raw colours
  // that fill the dots do not change.
  const lightPlate = compositeOver(hexToRgb01(neutral.bg), GREY_PLATE_ALPHA, [0, 0, 0]);
  const onTag = (hex: string, target?: number) => legibleOnPanel(hex, theme === "light" ? lightPlate : tintedBg(hex), target);
  const alarmOnPanel = onTag(alarm);
  const r1OnPanel = legibleOnPanel(ramp.r1, tintedBg(ramp.r1));
  const r2OnPanel = legibleOnPanel(ramp.r2, tintedBg(ramp.r2));
  const r3OnPanel = legibleOnPanel(ramp.r3, tintedBg(ramp.r3));
  // The strip's kind label steps on from the kind's on-panel colour, on the kind's own tinted row.
  const kindLabel = (slotHex: string, fromHex: string) =>
    legibleOnPanel(fromHex, tintedRow(slotHex), GREY_TARGET);
  const onPanel: OnPanelTokens = {
    r1: r1OnPanel,
    r2: r2OnPanel,
    r3: r3OnPanel,
    r0: legibleOnPanel(ramp.r0, tintedBg(ramp.r0)),
    r4: legibleOnPanel(ramp.r4, tintedBg(ramp.r4)),
    alarm: alarmOnPanel,
    textFaint: faintOnPanel,
    pass: onTag(verdict.pass),
    wait: onTag(verdict.wait, theme === "light" ? GREY_TARGET : undefined),
    queue: onTag(verdict.queue),
    tickerStatus: legibleOnPanel(faintOnPanel, tickerSurface, GREY_TARGET),
    caption: theme === "light" ? legibleOnPanel(neutral.textMuted, panel, CAPTION_TARGET) : neutral.textMuted,
    tickerKind: {
      fraud: kindLabel(alarm, alarmOnPanel),
      auth: kindLabel(ramp.r1, r1OnPanel),
      login: kindLabel(ramp.r2, r2OnPanel),
      account_event: kindLabel(ramp.r3, r3OnPanel),
    },
    chart: legibleOnPanel(chart, panel, GREY_TARGET),
  };

  return { theme, color, ramp, alarm, material, neutral, globe, onPanel, verdict, chart };
}

// ─── Assemble the full table ─────────────────────────────────────────────────

function buildPaletteTable(): PaletteTable {
  const table = {} as PaletteTable;
  for (const theme of THEMES) {
    table[theme] = {} as Record<ColorMode, ThemePalette>;
    for (const color of COLOR_MODES) {
      table[theme][color] = buildCell(theme, color);
    }
  }
  return table;
}

export const PALETTES: PaletteTable = buildPaletteTable();

// ─── The Inspector's text (BACKLOG item 16, 2026-11-19) ───
// Each text takes the form of its palette colour that legibleOnPanel gives for INSPECTOR_TEXT_TARGET on
// the Inspector's own surface. A mark (a dot, a rule, a plate's edge) keeps the raw colour; only text
// reads these.

/** The contrast target of the Inspector's palette texts, as the greys' (GREY_TARGET). Its own constant,
 *  so that a later change to the greys does not move the Inspector. */
export const INSPECTOR_TEXT_TARGET = 6.0;

/** The ink of each palette colour the Inspector prints as text, as hex. Emitted by css-gen.ts as
 *  --<slot>-on-inspector. */
export interface InspectorText {
  r1: string;
  r2: string;
  r3: string;
  alarm: string;
  /** The Inspector's grey: the faint neutral clamped to the same target on the same surface. Read as
   *  --text-faint-on-inspector by the captions, the "none" lines, the list dates and the fields only
   *  the manifest's secondary template names. */
  textFaint: string;
}

/** The Inspector's surface: the .instrument panel is flat and takes --panel-base (index.css). */
export function inspectorSurfaceOf(p: Pick<ThemePalette, "material">): [number, number, number] {
  return parseTriplet01(p.material.panelBase);
}

/** The Inspector's text colours in one palette cell: each slot through legibleOnPanel at
 *  INSPECTOR_TEXT_TARGET on the panel. A slot that already reads it is returned as it is. */
export function inspectorTextOf(p: Pick<ThemePalette, "ramp" | "alarm" | "material" | "neutral">): InspectorText {
  const surface = inspectorSurfaceOf(p);
  const ink = (slotHex: string) => legibleOnPanel(slotHex, surface, INSPECTOR_TEXT_TARGET);
  return {
    r1: ink(p.ramp.r1),
    r2: ink(p.ramp.r2),
    r3: ink(p.ramp.r3),
    alarm: ink(p.alarm),
    textFaint: ink(p.neutral.textFaint),
  };
}

// --- The tags' fill ---
// The count (MatchBadge) and the ML tag (DecisionPill) are plates: a 1 px line in the tag's own
// colour at 60 percent, and a fill of that colour. A fill lowers the text's contrast, and how much
// it can take differs per palette cell, so the fill's strength is a token: the largest whole
// percent, at most TAG_FILL_MAX, at which every tag text keeps TAG_TEXT_FLOOR over its own fill
// over the surface it sits on.

/** The most a tag's fill may take, in both themes. */
export const TAG_FILL_MAX = 13;

/** The floor of every tag text over its fill: WCAG AA for small text. */
export const TAG_TEXT_FLOOR = 4.5;

/** The tag fill of one palette cell, a whole percent, emitted as --tag-fill. The surface is the
 *  Inspector's flat panel, which is also the body of every window. The
 *  tag texts are the count's two colours (r1 and alarm, on-panel) and every colour the ML tag takes,
 *  the action word's: alarm for DECLINE, r3 for FLAG, STEP-UP and REVIEW, r1 for ALLOW
 *  (lib/decisions.ts actionTextColor). The fill is the text colour at p percent over the surface,
 *  composited in 8 bits as the browser does. */
export function tagFillOf(p: Pick<ThemePalette, "onPanel" | "material">): number {
  const texts = [p.onPanel.r1, p.onPanel.alarm, p.onPanel.r3].map(hexToRgb01);
  const surface = inspectorSurfaceOf(p);
  let best = 0;
  for (let pct = 1; pct <= TAG_FILL_MAX; pct++) {
    const holds = texts.every(
      (t) => contrastRatio(t, quantize8(compositeOver(t, pct / 100, surface))) >= TAG_TEXT_FLOOR,
    );
    if (!holds) break;
    best = pct;
  }
  return best;
}
