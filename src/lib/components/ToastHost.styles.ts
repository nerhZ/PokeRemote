import * as stylex from "@stylexjs/stylex";
import { motion } from "../styles/motion.stylex";
import { tokens } from "../styles/tokens.stylex";

export const styles = stylex.create({
  host: {
    position: "fixed",
    right: "0",
    bottom: {
      default: "calc(8rem + env(safe-area-inset-bottom, 0px))",
      "@media (min-width: 64rem)": "5.25rem",
    },
    left: {
      default: "0",
      "@media (min-width: 64rem)": "15rem",
    },
    zIndex: 80,
    display: "flex",
    justifyContent: "center",
    paddingInline: "1rem",
    pointerEvents: "none",
  },
  hostRailCollapsed: {
    left: {
      default: "0",
      "@media (min-width: 64rem)": "5.25rem",
    },
  },
  toast: {
    pointerEvents: "auto",
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    maxWidth: "32rem",
    borderRadius: motion.radiusPanel,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.bd20,
    backgroundColor: tokens.card,
    color: tokens.text,
    boxShadow: tokens.shadow3,
    paddingInline: "1rem",
    paddingBlock: "0.65rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
  },
  message: {
    flexGrow: 1,
  },
  action: {
    cursor: "pointer",
    borderWidth: 0,
    borderRadius: motion.radiusControl,
    backgroundColor: tokens.surface2,
    color: tokens.accentText,
    paddingInline: "0.65rem",
    paddingBlock: "0.3rem",
    fontSize: "0.8125rem",
    fontWeight: 700,
    whiteSpace: "nowrap",
    ":hover": {
      backgroundColor: tokens.surface3,
    },
  },
  close: {
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "1.75rem",
    height: "1.75rem",
    borderRadius: motion.radiusControl,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: tokens.label,
    ":hover": {
      backgroundColor: tokens.surface2,
      color: tokens.text,
    },
  },
});
