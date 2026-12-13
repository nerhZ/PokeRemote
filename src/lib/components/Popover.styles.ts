import * as stylex from "@stylexjs/stylex";
import { tokens } from "../styles/tokens.stylex";

export const styles = stylex.create({
  host: {
    position: "relative",
  },
  panel: {
    overflowY: "auto",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    backgroundColor: tokens.card,
    color: tokens.text,
    boxShadow: tokens.shadow3,
  },
});
