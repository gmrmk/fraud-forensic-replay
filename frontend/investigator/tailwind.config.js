/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Bridged to the theme CSS vars (src/theme/* -> virtual:theme.css, keyed
        // by <html data-theme data-color>). Every existing utility (text-accent,
        // bg-panel-bg, border-panel-border, ...) now recolors when the theme or
        // color-mode axis flips, with NO per-surface rewrite. The `-rgb` triplet
        // vars carry the channels so Tailwind's `<alpha-value>` opacity utilities
        // (bg-accent/15, border-panel-border/60, ...) keep working.
        //
        // Semantics preserved via the entity-mapping ramp slots: accent=auth=r1
        // (cyan), identity=login=r2, signal=fraud=alarm.
        // The hue moves with the active ramp (incl. the 3 CVD modes); fraud rides
        // the separate alarm channel so it survives every mode.
        ground: "rgb(var(--bg-rgb) / <alpha-value>)",
        "panel-bg": "rgb(var(--surface-rgb) / <alpha-value>)",
        "panel-border": "rgb(var(--hairline-rgb) / <alpha-value>)",
        "panel-border-strong": "rgb(var(--hairline-rgb) / <alpha-value>)",
        text: "rgb(var(--text-rgb) / <alpha-value>)",
        muted: "rgb(var(--text-muted-rgb) / <alpha-value>)",
        dim: "rgb(var(--text-faint-rgb) / <alpha-value>)",
        accent: "rgb(var(--r1-rgb) / <alpha-value>)",          // auth / data signal
        "accent-dim": "rgb(var(--r1-rgb) / 0.55)",
        identity: "rgb(var(--r2-rgb) / <alpha-value>)",        // login (success)
        signal: "rgb(var(--alarm-rgb) / <alpha-value>)",       // severity (fraud / step-up failed)
      },
      fontFamily: {
        // One humanist, hyperlegible family app-wide (Atkinson Hyperlegible Next,
        // Braille Institute); weight does the stylization, not a second family.
        // display + mono both resolve to it so existing font-display/font-mono
        // classes harmonize onto one typeface. The CSS vars are driven by the
        // theme bridge (src/theme/*), so this stays in sync with the active theme.
        display: ["var(--display)", "system-ui", "sans-serif"],
        mono: ["var(--mono)", "ui-monospace", "monospace"],
      },
      letterSpacing: {
        widest: "0.18em",
        ultra: "0.28em",
      },
      // Rounded geometry - the high-end forensic terminal keeps terminal
      // density but trades sharp 0px corners for a quiet, consistent radius
      // scale: rows and marks xs, buttons sm, cards and tooltips md, chips pill.
      // The panels take --radius-lg from index.css.
      borderRadius: {
        xs: "2px",
        sm: "9px",
        md: "14px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};
