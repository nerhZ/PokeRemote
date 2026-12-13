import * as stylex from "@stylexjs/stylex";
import { tokens } from "../styles/tokens.stylex";
import { motion } from "../styles/motion.stylex";

export const styles = stylex.create({
  wrap: {
    position: "relative",
    width: "100%",
  },
  input: {
    width: "100%",
    borderRadius: motion.radiusControl,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.bd10,
    backgroundColor: tokens.surf5,
    paddingLeft: "1rem",
    paddingRight: "2.25rem",
    paddingBlock: "0.625rem",
    fontSize: "0.875rem",
    lineHeight: "calc(1.25 / 0.875)",
    outlineStyle: "none",
    "::placeholder": {
      color: tokens.ph30,
    },
    ":focus": {
      borderColor: `color-mix(in srgb, ${tokens.accent} 50%, transparent)`,
    },
  },
  clearBtn: {
    position: "absolute",
    top: "50%",
    right: "0.55rem",
    transform: "translateY(-50%)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "1.5rem",
    height: "1.5rem",
    borderRadius: "9999px",
    borderWidth: 0,
    color: tokens.muted,
    cursor: "pointer",
    ":hover": {
      backgroundColor: tokens.surface2,
      color: tokens.text,
    },
  },
});
