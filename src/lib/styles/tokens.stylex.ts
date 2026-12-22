import * as stylex from "@stylexjs/stylex";

export const tokens = stylex.defineVars({
  // Tactile Pokédex OS - Matte Obsidian Dark Theme
  bg: "#0e0f12",
  card: "#15171c",
  text: "#eceef2",
  muted: "rgba(236, 238, 242, 0.56)",
  mutedStrong: "rgba(236, 238, 242, 0.78)",
  border: "rgba(255, 255, 255, 0.09)",
  surface: "#14161b",
  surface2: "#1b1e25",
  surface3: "#222630",
  overlay: "rgba(0, 0, 0, 0.52)",
  inputBg: "#111318",
  kbdBg: "rgba(255, 255, 255, 0.07)",
  shadow1: "0 1px 0 rgba(255, 255, 255, 0.03), 0 8px 24px rgba(0, 0, 0, 0.36)",
  shadow2: "0 2px 0 rgba(255, 255, 255, 0.04), 0 14px 32px rgba(0, 0, 0, 0.48)",
  shadow3: "0 20px 50px -12px rgba(0, 0, 0, 0.65)",
  chartGrid: "rgba(255, 255, 255, 0.08)",
  chartLabel: "rgba(255, 255, 255, 0.48)",
  appBgImage:
    "radial-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px)",

  // Signature Pokédex Crimson + Telemetry Palette
  // Deep enough that white button text stays above 4.5:1.
  accent: "#d62839",
  // Crimson that stays legible as *text* on dark surfaces (≥ 4.5:1).
  accentText: "#ff7a85",
  // Small labels and metadata that must meet AA on every surface.
  label: "rgba(236, 238, 242, 0.68)",
  labelMuted: "rgba(236, 238, 242, 0.6)",
  pokemonRed: "#ef4444",
  pokemonBlue: "#3b82f6",
  pokemonYellow: "#f59e0b",
  pokemonGold: "#ca8a04",
  pokemonGreen: "#22c55e",
  // Semantic text/status colors that stay legible on both themes.
  matchupStrong: "#4ade80",
  matchupWeak: "#ff6b6b",
  matchupImmune: "#f7d02c",
  classPhysical: "#fb923c",
  classSpecial: "#38bdf8",
  statMid: "#84cc16",
  rankGold: "#f59e0b",
  rankSilver: "#cbd5e1",
  rankBronze: "#d97706",
  bgNavy: "#0e0f12",
  cardNavy: "#15171c",

  // Typography & Mono
  fontMono:
    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',

  txStrong: "#ffffff",
  tx85: "rgba(236, 238, 242, 0.88)",
  tx80: "rgba(236, 238, 242, 0.82)",
  tx70: "rgba(236, 238, 242, 0.72)",
  tx60: "rgba(236, 238, 242, 0.62)",
  tx55: "rgba(236, 238, 242, 0.56)",
  tx50: "rgba(236, 238, 242, 0.5)",
  tx45: "rgba(236, 238, 242, 0.64)",
  tx40: "rgba(236, 238, 242, 0.6)",
  tx30: "rgba(236, 238, 242, 0.46)",
  tx25: "rgba(236, 238, 242, 0.4)",
  tx20: "rgba(236, 238, 242, 0.34)",
  txNavy: "#0e0f12",

  surf2: "rgba(255, 255, 255, 0.025)",
  surf3: "rgba(255, 255, 255, 0.035)",
  surf4: "rgba(255, 255, 255, 0.045)",
  surf5: "rgba(255, 255, 255, 0.055)",
  surf6: "rgba(255, 255, 255, 0.07)",
  surf10: "rgba(255, 255, 255, 0.1)",

  bdSolid: "#ffffff",
  bd4: "rgba(255, 255, 255, 0.05)",
  bd5: "rgba(255, 255, 255, 0.06)",
  bd6: "rgba(255, 255, 255, 0.08)",
  bd10: "rgba(255, 255, 255, 0.11)",
  bd20: "rgba(255, 255, 255, 0.2)",
  bd25: "rgba(255, 255, 255, 0.26)",

  ph30: "rgba(236, 238, 242, 0.32)",
  ph25: "rgba(236, 238, 242, 0.26)",

  scrim20: "rgba(0, 0, 0, 0.25)",
  scrim30: "rgba(0, 0, 0, 0.38)",
  scrim35: "rgba(0, 0, 0, 0.45)",
  scrim40: "rgba(0, 0, 0, 0.55)",

  btnBg: "#eceef2",
  btnFg: "#0e0f12",
  onAccent: "#ffffff",
  yellowText: "#f59e0b",
});
