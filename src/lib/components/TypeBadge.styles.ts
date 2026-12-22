import * as stylex from "@stylexjs/stylex";

export const styles = stylex.create({
  tooltip: {
    width: "max-content",
    maxWidth: "min(24rem, calc(100vw - 1rem))",
  },
});
