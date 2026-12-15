import * as stylex from "@stylexjs/stylex";
import { motion } from "../../lib/styles/motion.stylex";
import { tokens } from "../../lib/styles/tokens.stylex";

export const styles = stylex.create({
  shell: {
    maxWidth: "64rem",
  },
  heroRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: "1rem",
  },
  heroActions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    flexShrink: 0,
  },
  actionBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.35rem",
    cursor: "pointer",
    borderRadius: "0.75rem",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.bd10,
    backgroundColor: tokens.surf5,
    paddingInline: "0.75rem",
    paddingBlock: "0.5rem",
    fontSize: "0.75rem",
    fontWeight: 600,
    color: tokens.tx70,
    textDecorationLine: "none",
    ":hover": {
      borderColor: tokens.bd20,
      color: tokens.txStrong,
    },
    ":disabled": {
      opacity: 0.4,
      cursor: "not-allowed",
    },
  },
  tabBar: {
    marginBottom: "1.5rem",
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
    color: tokens.accentText,
    ":hover": {
      color: tokens.accentText,
    },
  },
});
