import * as stylex from "@stylexjs/stylex";

export const motion = stylex.defineConsts({
  easeStandard: "cubic-bezier(0.4, 0, 0.2, 1)",
  easeOut: "cubic-bezier(0, 0, 0.2, 1)",
  durFast: "140ms",
  durBase: "240ms",
  durSlow: "420ms",
  // Sharper industrial hardware geometry
  radiusControl: "0.5rem",
  radiusCard: "0.75rem",
  radiusPanel: "0.875rem",
  pressScale: 0.98,
});
