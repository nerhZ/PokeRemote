import * as stylex from "@stylexjs/stylex";
import { tokens } from "../styles/tokens.stylex";

export const styles = stylex.create({
  moveTooltip: {
    width: "min(22rem, calc(100vw - 1rem))",
    maxWidth: "calc(100vw - 1rem)",
  },
  trigger: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    borderRadius: "9999px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.bd6,
    backgroundColor: tokens.surf3,
    paddingInline: "0.5rem",
    paddingBlock: "0.125rem",
    fontSize: "0.75rem",
  },
  title: {
    display: "block",
    marginBottom: "0.25rem",
    fontWeight: 600,
    color: tokens.text,
  },
  line: {
    display: "block",
  },
  effect: {
    display: "block",
    marginTop: "0.25rem",
  },
});
