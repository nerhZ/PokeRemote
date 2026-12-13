import * as stylex from "@stylexjs/stylex";
import { motion } from "../../lib/styles/motion.stylex";
import { tokens } from "../../lib/styles/tokens.stylex";

export const styles = stylex.create({
  tabBar: {
    marginBottom: "1.25rem",
    display: "inline-flex",
    flexWrap: "wrap",
    gap: "0.25rem",
    borderRadius: motion.radiusControl,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    backgroundColor: tokens.surface,
    padding: "0.25rem",
  },
  tab: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.4rem",
    cursor: "pointer",
    borderRadius: "0.4rem",
    borderWidth: 0,
    paddingInline: "0.875rem",
    paddingBlock: "0.45rem",
    fontSize: "0.8125rem",
    fontWeight: 600,
    color: tokens.muted,
    transitionProperty: "color, background-color",
    transitionDuration: motion.durFast,
    ":hover": {
      color: tokens.text,
    },
  },
  tabActive: {
    backgroundColor: tokens.surface2,
    color: tokens.accent,
    ":hover": {
      color: tokens.accent,
    },
  },
});
