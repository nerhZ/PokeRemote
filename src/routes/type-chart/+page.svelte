<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    ALL_TYPES,
    TYPE_CHART,
    TYPE_COLORS,
    computeTypeEffectiveness,
    formatName,
    multiplierLabel,
  } from "#lib/pokemon-types.js";
  import Tooltip from "#lib/components/Tooltip.svelte";
  import TypePopup from "#lib/components/TypePopup.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let hoverRow = $state<string | null>(null);
  let hoverCol = $state<string | null>(null);
  let pinnedRow = $state<string | null>(null);
  let pinnedCol = $state<string | null>(null);

  let dualType1 = $state("");
  let dualType2 = $state("");

  let lastTParam = "";
  $effect(() => {
    const t1 = page.url.searchParams.get("t1") ?? "";
    const t2 = page.url.searchParams.get("t2") ?? "";
    const key = `${t1},${t2}`;
    if (key === lastTParam) return;
    lastTParam = key;
    if (t1 && ALL_TYPES.includes(t1)) dualType1 = t1;
    if (t2 && ALL_TYPES.includes(t2)) dualType2 = t2;
  });

  let activeRow = $derived(pinnedRow ?? hoverRow);
  let activeCol = $derived(pinnedCol ?? hoverCol);
  let hasHighlight = $derived(activeRow !== null || activeCol !== null);

  let dualTypes = $derived(
    [dualType1, dualType2].filter((t, i, arr) => t && arr.indexOf(t) === i),
  );
  let dualEff = $derived(
    dualTypes.length > 0 ? computeTypeEffectiveness(dualTypes) : null,
  );

  function togglePinRow(att: string) {
    pinnedRow = pinnedRow === att ? null : att;
  }

  function togglePinCol(def: string) {
    pinnedCol = pinnedCol === def ? null : def;
  }

  function togglePinCell(att: string, def: string) {
    if (pinnedRow === att && pinnedCol === def) {
      pinnedRow = null;
      pinnedCol = null;
    } else {
      pinnedRow = att;
      pinnedCol = def;
    }
  }

  function multOf(att: string, def: string): number {
    return TYPE_CHART[att]?.[def] ?? 1;
  }

  function cellStyle(m: number) {
    if (m === 0) return styles.cellZero;
    if (m >= 2) return styles.cellSuper;
    if (m < 1) return styles.cellResist;
    return styles.cellNeutral;
  }
</script>

<svelte:head>
  <title>Type Chart — PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(styles.shell)}>
  <div {...stylex.attrs(shared.toolHero, styles.hero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle, styles.title)}>Type Chart</h1>
    <p {...stylex.attrs(shared.toolHeroText, styles.subtitle)}>
      Row attacks column. Hover to highlight crosshairs, click any header or
      cell to pin, or test a dual-type defender below.
    </p>
  </div>

  <div {...stylex.attrs(styles.dualBar)}>
    <span {...stylex.attrs(styles.dualLabel)}>Dual-Type Defender:</span>
    <select
      data-branded
      bind:value={dualType1}
      aria-label="First defending type"
      {...stylex.attrs(styles.dualSelect)}
    >
      <option value="">Type 1…</option>
      {#each ALL_TYPES as t}
        <option value={t}>{formatName(t)}</option>
      {/each}
    </select>
    <select
      data-branded
      bind:value={dualType2}
      aria-label="Second defending type"
      {...stylex.attrs(styles.dualSelect)}
    >
      <option value="">Type 2 (optional)…</option>
      {#each ALL_TYPES as t}
        <option value={t}>{formatName(t)}</option>
      {/each}
    </select>
    {#if dualTypes.length > 0}
      <button
        type="button"
        onclick={() => {
          dualType1 = "";
          dualType2 = "";
        }}
        {...stylex.attrs(styles.dualClear)}>Clear</button
      >
      <a
        href={`${resolve("/")}?type=${dualTypes.join(",")}`}
        {...stylex.attrs(styles.dualPokeLink)}
      >
        View {dualTypes.map(formatName).join(" / ")} Pokémon →
      </a>
    {/if}
    {#if pinnedRow || pinnedCol}
      <button
        type="button"
        onclick={() => {
          pinnedRow = null;
          pinnedCol = null;
        }}
        {...stylex.attrs(styles.dualClear)}>Unpin crosshair</button
      >
    {/if}
    {#if dualEff}
      <div {...stylex.attrs(styles.dualSummary)}>
        {#if dualEff.four_x_weak.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.dualWeak)}>4×</span>
            {#each dualEff.four_x_weak as t}<TypeBadge
                type={t}
                size="xs"
              />{/each}
          </span>
        {/if}
        {#if dualEff.two_x_weak.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.dualWeak)}>2×</span>
            {#each dualEff.two_x_weak as t}<TypeBadge
                type={t}
                size="xs"
              />{/each}
          </span>
        {/if}
        {#if dualEff.half_resist.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.dualResist)}>½×</span
            >
            {#each dualEff.half_resist as t}<TypeBadge
                type={t}
                size="xs"
              />{/each}
          </span>
        {/if}
        {#if dualEff.quarter_resist.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.dualResist)}>¼×</span
            >
            {#each dualEff.quarter_resist as t}<TypeBadge
                type={t}
                size="xs"
              />{/each}
          </span>
        {/if}
        {#if dualEff.immune.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.dualImmune)}>0×</span
            >
            {#each dualEff.immune as t}<TypeBadge type={t} size="xs" />{/each}
          </span>
        {/if}
      </div>
    {/if}
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_static_element_interactions -->
  <div
    {...stylex.attrs(styles.scroll)}
    tabindex="0"
    role="region"
    aria-label="Type effectiveness chart"
    onmouseleave={() => {
      hoverRow = null;
      hoverCol = null;
    }}
  >
    <div {...stylex.attrs(styles.grid)}>
      <div {...stylex.attrs(styles.corner)}></div>
      {#each ALL_TYPES as def}
        <Tooltip
          position="bottom"
          popupSx={styles.chartTooltip}
          hostSx={[
            styles.chartHeader,
            activeCol === def && styles.headerHighlight,
          ]}
        >
          {#snippet popup()}
            <TypePopup type={def} />
          {/snippet}
          {#snippet trigger()}
            <button
              type="button"
              onclick={() => togglePinCol(def)}
              onmouseenter={() => {
                hoverCol = def;
                hoverRow = null;
              }}
              {...stylex.attrs(styles.headerButton)}
              title={`Click to pin ${formatName(def)} defender column`}
            >
              <span
                {...stylex.attrs(
                  styles.headerLabel,
                  dynamic.color(TYPE_COLORS[def]),
                )}>{formatName(def)}</span
              >
            </button>
          {/snippet}
        </Tooltip>
      {/each}
      {#each ALL_TYPES as att}
        <Tooltip
          position="top"
          popupSx={styles.chartTooltip}
          hostSx={[styles.chartRow, activeRow === att && styles.rowHighlight]}
        >
          {#snippet popup()}
            <TypePopup type={att} />
          {/snippet}
          {#snippet trigger()}
            <button
              type="button"
              onclick={() => togglePinRow(att)}
              onmouseenter={() => {
                hoverRow = att;
                hoverCol = null;
              }}
              {...stylex.attrs(styles.rowButton)}
              title={`Click to pin ${formatName(att)} attacker row`}
            >
              <span
                {...stylex.attrs(
                  styles.rowLabel,
                  dynamic.color(TYPE_COLORS[att]),
                )}>{formatName(att)}</span
              >
            </button>
          {/snippet}
        </Tooltip>
        {#each ALL_TYPES as def}
          {@const m = multOf(att, def)}
          {@const inRow = activeRow === att}
          {@const inCol = activeCol === def}
          {@const isCross = inRow || inCol}
          {@const isExact = inRow && inCol}
          <button
            type="button"
            onmouseenter={() => {
              hoverRow = att;
              hoverCol = def;
            }}
            onclick={() => togglePinCell(att, def)}
            aria-pressed={isExact}
            aria-label={`${formatName(att)} attacking ${formatName(def)}: ${multiplierLabel(m)}`}
            {...stylex.attrs(
              styles.cell,
              cellStyle(m),
              hasHighlight && !isCross && styles.cellDimmed,
              isCross && !isExact && styles.cellCrosshair,
              isExact && styles.cellFocused,
            )}
            title="{formatName(att)} vs {formatName(def)}: {multiplierLabel(m)}"
          >
            {multiplierLabel(m)}
          </button>
        {/each}
      {/each}
    </div>
  </div>

  <div {...stylex.attrs(styles.legend)}>
    <span {...stylex.attrs(styles.legendItem)}
      ><span {...stylex.attrs(styles.legendSwatchRed)}></span> Super effective (2×)</span
    >
    <span {...stylex.attrs(styles.legendItem)}
      ><span {...stylex.attrs(styles.legendSwatchGreen)}></span> Not very effective
      (½×)</span
    >
    <span {...stylex.attrs(styles.legendItem)}
      ><span {...stylex.attrs(styles.legendSwatchNone)}></span> No effect (0×)</span
    >
    <span {...stylex.attrs(styles.legendItem)}
      ><span {...stylex.attrs(styles.legendSwatchNeutral)}></span> Neutral (1×)</span
    >
    <span {...stylex.attrs(styles.legendNote)}
      >Single-type matchups cap at 2× / ½× — 4× / ¼× only happens against
      dual-type defenders.</span
    >
  </div>
</div>
