<script lang="ts">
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
  import FitViewport from "#lib/components/FitViewport.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let heroRef = $state<HTMLElement | undefined>();
  let dualRef = $state<HTMLElement | undefined>();
  let legendRef = $state<HTMLElement | undefined>();
  let headerHeight = $state(40);
  let rowHeight = $state(36);
  let cellFont = $state(13);
  let labelFont = $state(10);

  let hoverRow = $state<string | null>(null);
  let hoverCol = $state<string | null>(null);
  let pinnedRow = $state<string | null>(null);
  let pinnedCol = $state<string | null>(null);

  let dualType1 = $state("");
  let dualType2 = $state("");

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

  /** Size the chart rows to the available viewport space (via FitViewport). */
  function fitChart(pageH: number) {
    const heroH = heroRef?.getBoundingClientRect().height ?? 0;
    const dualH = dualRef?.getBoundingClientRect().height ?? 0;
    const legendH = legendRef?.getBoundingClientRect().height ?? 0;
    // fixed spacing: page py (16) + hero mb (12) + dual mb (12) + legend mt (12) + chart borders (2)
    const avail = pageH - heroH - dualH - legendH - 54;
    headerHeight = Math.min(52, Math.max(30, Math.round(avail * 0.06)));
    rowHeight = Math.max(22, Math.floor((avail - headerHeight) / 18));
    cellFont = Math.min(16, Math.max(11, Math.round(rowHeight * 0.5)));
    labelFont = Math.min(13, Math.max(9, Math.round(rowHeight * 0.42)));
  }

  /** Safety: if the document still overflows, shrink rows to fit exactly. */
  function shrinkChart(px: number) {
    rowHeight = Math.max(22, rowHeight - Math.ceil(px / 18));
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

  let fitDeps = $derived([dualType1, dualType2]);
</script>

<FitViewport
  sx={styles.shell}
  deps={fitDeps}
  onMeasure={fitChart}
  onOverflow={shrinkChart}
>
  <div bind:this={heroRef} {...stylex.attrs(shared.toolHero, styles.hero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle, styles.title)}>Type Chart</h1>
    <p {...stylex.attrs(shared.toolHeroText, styles.subtitle)}>
      Row attacks column. Hover to highlight crosshairs, click any header or
      cell to pin, or test a dual-type defender below.
    </p>
  </div>

  <div bind:this={dualRef} {...stylex.attrs(styles.dualBar)}>
    <span {...stylex.attrs(styles.dualLabel)}>Dual-Type Defender:</span>
    <select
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

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    {...stylex.attrs(styles.scroll)}
    onmouseleave={() => {
      hoverRow = null;
      hoverCol = null;
    }}
  >
    <div {...stylex.attrs(styles.grid)}>
      <div
        {...stylex.attrs(styles.corner, dynamic.height(`${headerHeight}px`))}
      ></div>
      {#each ALL_TYPES as def}
        <Tooltip
          position="bottom"
          popupSx={styles.chartTooltip}
          hostSx={[
            styles.chartHeader,
            activeCol === def && styles.headerHighlight,
            dynamic.height(`${headerHeight}px`),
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
              {...stylex.attrs(
                styles.headerButton,
                dynamic.fontSize(`${labelFont}px`),
              )}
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
          hostSx={[
            styles.chartRow,
            activeRow === att && styles.rowHighlight,
            dynamic.height(`${rowHeight}px`),
          ]}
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
              {...stylex.attrs(
                styles.rowButton,
                dynamic.fontSize(`${labelFont}px`),
              )}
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
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <div
            onmouseenter={() => {
              hoverRow = att;
              hoverCol = def;
            }}
            onclick={() => togglePinCell(att, def)}
            {...stylex.attrs(
              styles.cell,
              cellStyle(m),
              hasHighlight && !isCross && styles.cellDimmed,
              isCross && !isExact && styles.cellCrosshair,
              isExact && styles.cellFocused,
              dynamic.height(`${rowHeight}px`),
              dynamic.fontSize(`${cellFont}px`),
            )}
            title="{formatName(att)} vs {formatName(def)}: {multiplierLabel(m)}"
          >
            {multiplierLabel(m)}
          </div>
        {/each}
      {/each}
    </div>
  </div>

  <div bind:this={legendRef} {...stylex.attrs(styles.legend)}>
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
</FitViewport>
