import * as stylex from "@stylexjs/stylex";
import { tokens } from "../styles/tokens.stylex";
import { motion } from "../styles/motion.stylex";

export const styles = stylex.create({
  host: {
    position: "relative",
    display: "inline-block",
    cursor: "default",
  },
  popup: {
    pointerEvents: "auto",
    position: "fixed",
    width: "16rem",
    maxWidth: "min(24rem, calc(100vw - 1rem))",
    borderRadius: motion.radiusControl,
    borderWidth: 1,
    borderStyle: "solid",
    padding: "0.75rem",
    textAlign: "left",
    fontSize: "0.75rem",
    lineHeight: "1.625",
    boxShadow: tokens.shadow3,
    backgroundColor: tokens.card,
    borderColor: tokens.border,
    color: tokens.mutedStrong,
    maxHeight: "min(70dvh, calc(100dvh - 1rem))",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
  nowrap: {
    whiteSpace: "nowrap",
  },
  normal: {
    whiteSpace: "normal",
  },
});
