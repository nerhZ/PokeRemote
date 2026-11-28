import * as stylex from "@stylexjs/stylex";

export const sizes = stylex.create({
  xs: { width: "0.875rem", height: "0.875rem" },
  sm: { width: "1rem", height: "1rem" },
  md: { width: "1.125rem", height: "1.125rem" },
});

export type IconSize = keyof typeof sizes;

export const styles = stylex.create({
  svg: {
    display: "inline-block",
    flexShrink: 0,
    verticalAlign: "middle",
  },
});
