<script lang="ts">
  import {
    type PokemonDetail,
    formatName,
    STAT_LABELS,
    typeTextForColor,
  } from "#lib/pokemon-types.js";
  import * as stylex from "@stylexjs/stylex";
  import { dynamic } from "../styles/dynamic.stylex";
  import { styles } from "./RadarChart.styles";
  let {
    pokemon,
    color = "#777",
    overlay,
    overlayColor = "#555",
  }: {
    pokemon: PokemonDetail;
    color?: string;
    overlay?: PokemonDetail;
    overlayColor?: string;
  } = $props();

  const cx = 100,
    cy = 100,
    maxR = 80;

  function statPoints(stats: { name: string; base_stat: number }[]) {
    return stats
      .map((s, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 3;
        const r = (s.base_stat / 255) * maxR;
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      })
      .join(" ");
  }

  let polygon = $derived(statPoints(pokemon.stats));
  let overlayPolygon = $derived(overlay ? statPoints(overlay.stats) : "");

  let ariaSummary = $derived.by(() => {
    const fmt = (p: PokemonDetail) =>
      p.stats
        .map(
          (s) => `${STAT_LABELS[s.name] ?? formatName(s.name)} ${s.base_stat}`,
        )
        .join(", ");
    const base = `${formatName(pokemon.name)} base stats: ${fmt(pokemon)}`;
    return overlay
      ? `${base}. Compared with ${formatName(overlay.name)}: ${fmt(overlay)}`
      : base;
  });

  let gridRings = $derived(
    [0.25, 0.5, 0.75, 1].map((lvl) =>
      Array.from({ length: 6 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 3;
        const r = maxR * lvl;
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      }).join(" "),
    ),
  );
</script>

<svg
  viewBox="0 0 200 200"
  role="img"
  aria-label={ariaSummary}
  {...stylex.attrs(styles.chart)}
>
  {#each gridRings as ring}
    <polygon
      points={ring}
      fill="none"
      {...stylex.attrs(styles.grid)}
      stroke-width="1"
    />
  {/each}
  {#each Array(6) as _, i}
    {@const a = -Math.PI / 2 + (i * Math.PI) / 3}
    <line
      x1={cx}
      y1={cy}
      x2={cx + maxR * Math.cos(a)}
      y2={cy + maxR * Math.sin(a)}
      {...stylex.attrs(styles.grid)}
      stroke-width="1"
    />
  {/each}
  <polygon
    points={polygon}
    fill="{color}30"
    stroke="currentColor"
    stroke-width="2"
    stroke-linejoin="round"
    {...stylex.attrs(dynamic.color(typeTextForColor(color)))}
  />
  {#if overlay}
    <polygon
      points={overlayPolygon}
      fill="{overlayColor}20"
      stroke="currentColor"
      stroke-width="2"
      stroke-dasharray="4 2"
      {...stylex.attrs(dynamic.color(typeTextForColor(overlayColor)))}
    />
  {/if}
  {#each pokemon.stats as stat, i}
    {@const a = -Math.PI / 2 + (i * Math.PI) / 3}
    {@const lx = cx + 92 * Math.cos(a)}
    {@const ly = cy + 92 * Math.sin(a)}
    <text
      x={lx}
      y={ly}
      text-anchor="middle"
      dominant-baseline="middle"
      {...stylex.attrs(styles.label)}
      font-size="8"
      font-weight="700">{STAT_LABELS[stat.name]}</text
    >
  {/each}
</svg>
{#if overlay}
  <div {...stylex.attrs(styles.legend)}>
    <span {...stylex.attrs(dynamic.color(typeTextForColor(color)))}
      >● {formatName(pokemon.name)}</span
    >
    <span {...stylex.attrs(dynamic.color(typeTextForColor(overlayColor)))}
      >○ {formatName(overlay.name)}</span
    >
  </div>
{/if}
