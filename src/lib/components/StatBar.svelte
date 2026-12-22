<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import { typeTextForColor } from "#lib/pokemon-types.js";
  import { dynamic } from "../styles/dynamic.stylex";
  import {
    bars,
    labels,
    rows,
    styles,
    values,
    type StatBarSize,
  } from "./StatBar.styles";

  let {
    label,
    value,
    color = "#777",
    max = 255,
    size = "md",
  }: {
    label: string;
    value: number;
    color?: string;
    max?: number;
    size?: StatBarSize;
  } = $props();

  const solid = $derived(size === "sm");
  const valueColor = $derived(typeTextForColor(color));
</script>

<div {...stylex.attrs(styles.row, rows[size])}>
  <span {...stylex.attrs(styles.label, labels[size])}>{label}</span>
  <span {...stylex.attrs(styles.value, values[size], dynamic.color(valueColor))}
    >{value}</span
  >
  <meter
    {value}
    min={0}
    {max}
    aria-label={`${label}: ${value}`}
    data-stat-meter={solid ? "solid" : "gradient"}
    {...stylex.attrs(styles.bar, bars[size], dynamic.color(color))}
  ></meter>
</div>
