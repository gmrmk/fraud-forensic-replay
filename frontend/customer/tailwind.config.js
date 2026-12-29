/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#eef0f4", panel: "#ffffff", ink: "#0b0e16",
        // The grey of small text: it reaches 4.6 to 1 on bg, fraud.bg and panel.
        "muted-strong": "#666c7a",
        line: "#e8eaef",
        indigo: "#4338ca",
        fraud: { DEFAULT: "#b42318", bg: "#fff3f2" },
      },
      fontFamily: {
        // Editorial Premium scheme (user pick): Fraunces display + Hanken Grotesk body.
        sans: ["Hanken Grotesk Variable", "Hanken Grotesk", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["Fraunces Variable", "Fraunces", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
