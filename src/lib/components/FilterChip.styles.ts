import * as stylex from "@stylexjs/stylex";
import { motion } from "../styles/motion.stylex";
import { tokens } from "../styles/tokens.stylex";

export const chipStyles = stylex.create({
  chip: {
    cursor: "pointer",
    borderRadius: "9999px",
    borderWidth: 1,
    borderStyle: "solid",
    paddingInline: "0.65rem",
    paddingBlock: "0.35rem",
    fontSize: "0.75rem",
    fontWeight: 650,
    letterSpacing: "0.01em",
    textTransform: "uppercase",
    ":active": {
      scale: motion.pressScale,
    },
    "@media (prefers-reduced-motion: reduce)": {
      ":active": {
        scale: 1,
      },
    },
  },
  disabled: {
    borderColor: tokens.bd5,
    backgroundColor: tokens.surf2,
    color: tokens.tx25,
    cursor: "not-allowed",
  },
  idle: {
    borderColor: tokens.bd20,
    backgroundColor: tokens.surf5,
    color: tokens.label,
  },
  inverted: {
    borderColor: tokens.btnBg,
    backgroundColor: tokens.btnBg,
    color: tokens.btnFg,
  },
  colorVariant: {
    borderColor: "transparent",
  },
  accent: {
    backgroundColor: tokens.accent,
    borderColor: tokens.accent,
    color: tokens.onAccent,
  },
  countBadge: {
    backgroundColor: "#1a1a1a",
    color: "#fff",
    marginLeft: "0.3rem",
    borderRadius: "9999px",
    paddingInline: "0.375rem",
    paddingBlock: "0.125rem",
    fontSize: "0.625rem",
  },
  countBadgeActive: {
    backgroundColor: "#000",
    color: "#fff",
  },
});
