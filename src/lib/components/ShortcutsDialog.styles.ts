import * as stylex from "@stylexjs/stylex";
import { motion } from "../styles/motion.stylex";
import { tokens } from "../styles/tokens.stylex";

export const styles = stylex.create({
  dialog: {
    width: "calc(100% - 2rem)",
    maxWidth: "30rem",
    margin: "auto",
    padding: 0,
    overflow: "hidden",
    borderRadius: motion.radiusPanel,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    backgroundColor: tokens.card,
    color: tokens.text,
    boxShadow: tokens.shadow3,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: tokens.border,
    paddingInline: "1.125rem",
    paddingBlock: "0.875rem",
  },
  title: {
    fontSize: "0.9375rem",
    fontWeight: 700,
    color: tokens.txStrong,
  },
  closeBtn: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "0.375rem",
    padding: "0.25rem",
    color: tokens.muted,
    cursor: "pointer",
    ":hover": {
      backgroundColor: tokens.surface2,
      color: tokens.text,
    },
  },
  body: {
    padding: "1rem 1.125rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "1rem",
    paddingBlock: "0.35rem",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: tokens.bd5,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  desc: {
    fontSize: "0.8125rem",
    color: tokens.tx80,
  },
  keys: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    flexShrink: 0,
    fontSize: "0.75rem",
    color: tokens.muted,
  },
});
