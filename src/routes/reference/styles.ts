import * as stylex from "@stylexjs/stylex";
import { motion } from "../../lib/styles/motion.stylex";
import { tokens } from "../../lib/styles/tokens.stylex";

export const styles = stylex.create({
  tabBar: {
    marginBottom: "1rem",
    display: "flex",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: "0.25rem",
    width: "fit-content",
    maxWidth: "100%",
    overflowX: "auto",
    scrollSnapType: "x proximity",
    borderRadius: motion.radiusControl,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    backgroundColor: tokens.surface,
    padding: "0.25rem",
  },
  tab: {
    display: "inline-flex",
    flexShrink: 0,
    scrollSnapAlign: "start",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.4rem",
    minHeight: "2rem",
    cursor: "pointer",
    whiteSpace: "nowrap",
    borderRadius: "0.4rem",
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingInline: "0.875rem",
    paddingBlock: "0.375rem",
    fontSize: "0.8125rem",
    lineHeight: "1.125rem",
    fontWeight: 600,
    color: tokens.label,
    transitionProperty: "color, background-color",
    transitionDuration: motion.durFast,
    ":hover": {
      color: tokens.text,
    },
  },
  tabActive: {
    backgroundColor: `color-mix(in srgb, ${tokens.accent} 15%, transparent)`,
    color: tokens.accentText,
    ":hover": {
      color: tokens.accentText,
    },
  },
});
