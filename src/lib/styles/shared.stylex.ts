import * as stylex from "@stylexjs/stylex";
import { tokens } from "./tokens.stylex";
import { motion } from "./motion.stylex";

const cardEnterKeyframes = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(16px) scale(0.97)" },
  to: { opacity: 1, transform: "translateY(0) scale(1)" },
});

export const shared = stylex.create({
  toolShell: {
    marginInline: "auto",
    maxWidth: "78rem",
    paddingBlock: "1.5rem",
    paddingInline: {
      default: "1rem",
      "@media (min-width: 48rem)": "1.5rem",
    },
  },
  toolHero: {
    marginBottom: "1.25rem",
  },
  toolHeroTitle: {
    marginBottom: "0.35rem",
    fontWeight: 700,
    letterSpacing: "-0.025em",
    color: tokens.text,
    fontSize: {
      default: "1.625rem",
      "@media (min-width: 48rem)": "1.75rem",
    },
    lineHeight: {
      default: "2.125rem",
      "@media (min-width: 48rem)": "2.25rem",
    },
  },
  toolHeroText: {
    color: tokens.label,
    fontSize: "0.9375rem",
    lineHeight: "1.45rem",
  },
  panel: {
    borderRadius: motion.radiusPanel,
    borderWidth: 1,
    borderStyle: "solid",
    backgroundColor: tokens.surface,
    borderColor: tokens.border,
    color: tokens.text,
    padding: {
      default: "1rem",
      "@media (min-width: 48rem)": "1.375rem",
    },
  },
  navLink: {
    borderRadius: motion.radiusControl,
    paddingInline: "0.75rem",
    paddingBlock: "0.45rem",
    fontSize: "0.8125rem",
    lineHeight: "1.125rem",
    fontWeight: 600,
    textDecorationLine: "none",
    transitionProperty: "background-color, color, border-color",
    transitionDuration: motion.durFast,
    transitionTimingFunction: motion.easeStandard,
    color: tokens.muted,
    ":active": {
      scale: motion.pressScale,
    },
    "@media (prefers-reduced-motion: reduce)": {
      ":active": {
        scale: 1,
      },
    },
    ":hover": {
      backgroundColor: tokens.surface2,
      color: tokens.text,
    },
  },
  navLinkActive: {
    backgroundColor: `color-mix(in srgb, ${tokens.accent} 14%, transparent)`,
    color: tokens.accentText,
    ":hover": {
      backgroundColor: `color-mix(in srgb, ${tokens.accent} 18%, transparent)`,
      color: tokens.accentText,
    },
  },
  tabBar: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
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
    cursor: "pointer",
    whiteSpace: "nowrap",
    borderRadius: "0.4rem",
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingInline: "0.875rem",
    paddingBlock: "0.45rem",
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
  pokeCard: {
    position: "relative",
    display: "block",
    borderRadius: motion.radiusCard,
    borderWidth: 1,
    borderStyle: "solid",
    textDecorationLine: "none",
    transitionProperty: "border-color, translate",
    transitionDuration: motion.durFast,
    transitionTimingFunction: motion.easeStandard,
    backgroundColor: tokens.surface,
    borderColor: tokens.border,
    color: tokens.text,
    translate: "0 0",
    ":hover": {
      translate: "0 -2px",
      borderColor: `color-mix(in srgb, ${tokens.accent} 45%, ${tokens.border})`,
      boxShadow: tokens.shadow2,
    },
  },
  typeEdge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: "0.1875rem",
    opacity: 0.85,
  },
  uiInput: {
    minHeight: "2.5rem",
    backgroundColor: tokens.inputBg,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    color: tokens.text,
    borderRadius: motion.radiusControl,
    ":focus": {
      outlineStyle: "none",
      borderColor: `color-mix(in srgb, ${tokens.accent} 55%, ${tokens.border})`,
    },
  },
  nativeSelect: {
    width: "100%",
    cursor: "pointer",
    borderRadius: "0.5rem",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.bd10,
    backgroundColor: tokens.surf5,
    paddingInline: "0.75rem",
    paddingBlock: "0.5rem",
    textAlign: "left",
    fontSize: "0.8125rem",
    lineHeight: "calc(1.25 / 0.8125)",
    color: tokens.tx80,
    outlineStyle: "none",
    ":hover": {
      borderColor: tokens.bd20,
    },
  },
  grow: {
    display: "inline-flex",
    borderRadius: "9999px",
    textDecorationLine: "none",
    transitionProperty: "color, background-color, border-color, scale",
    transitionDuration: motion.durFast,
    transitionTimingFunction: motion.easeStandard,
    ":hover": {
      scale: 1.04,
    },
    ":active": {
      scale: motion.pressScale,
    },
    "@media (prefers-reduced-motion: reduce)": {
      ":hover": {
        scale: 1,
      },
      ":active": {
        scale: 1,
      },
    },
  },
  legendaryBadge: {
    backgroundImage: `linear-gradient(135deg, #fff8c2 0%, #ffdf4d 25%, ${tokens.pokemonYellow} 50%, ${tokens.pokemonGold} 100%)`,
    color: tokens.txNavy,
    borderColor: "transparent",
    boxShadow: `inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 0 12px color-mix(in srgb, ${tokens.pokemonYellow} 45%, transparent)`,
  },
  mythicalBadge: {
    backgroundImage:
      "linear-gradient(to right, oklch(65.6% 0.241 354.308), oklch(62.7% 0.265 303.9))",
    color: tokens.onAccent,
    borderColor: "transparent",
    boxShadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 0 12px color-mix(in srgb, oklch(65.6% 0.241 354.308) 45%, transparent)",
  },
  kbd: {
    backgroundColor: tokens.kbdBg,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: tokens.border,
    borderRadius: "0.35rem",
    paddingInline: "0.35rem",
    paddingBlock: "0.1rem",
    fontSize: "0.75em",
  },
  cardEnter: {
    animationName: cardEnterKeyframes,
    animationDuration: "0.5s",
    animationTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
    animationFillMode: "backwards",
    "@media (prefers-reduced-motion: reduce)": {
      animationName: "none",
    },
  },
});
