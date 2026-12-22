<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    ALL_TYPES,
    TYPE_CHART,
    computeTypeEffectiveness,
    formatName,
    multiplierLabel,
    typeTextColor,
  } from "#lib/pokemon-types.js";
  import { pageUrlSync } from "#lib/url-state.js";
  import Tooltip from "#lib/components/Tooltip.svelte";
  import TypePopup from "#lib/components/TypePopup.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { tokens } from "../../lib/styles/tokens.stylex";
  import { styles } from "./styles";

  let hoverRow = $state<string | null>(null);
  let hoverCol = $state<string | null>(null);
  let pinnedRow = $state<string | null>(null);
  let pinnedCol = $state<string | null>(null);
  let focusRow = $state<string | null>(null);
  let focusCol = $state<string | null>(null);

  let barMode = $state<"defender" | "coverage">("defender");
  let dualType1 = $state("");
  let dualType2 = $state("");
  let coverageTypes = $state<string[]>([]);

  const sync = pageUrlSync("/type-chart");

  let lastUrlKey = "";
  $effect(() => {
    const sp = page.url.searchParams;
    const t1 = sp.get("t1") ?? "";
    const t2 = sp.get("t2") ?? "";
    const cov = sp.get("cov") ?? "";
    const key = `${t1}|${t2}|${cov}`;
    if (key === lastUrlKey) return;
    lastUrlKey = key;

    const validT1 = ALL_TYPES.includes(t1) ? t1 : "";
    const validT2 = ALL_TYPES.includes(t2) ? t2 : "";
    const covList = cov
      ? [...new Set(cov.split(",").filter((t) => ALL_TYPES.includes(t)))].slice(
          0,
          4,
        )
      : [];

    dualType1 = validT1;
    dualType2 = validT2;
    coverageTypes = covList;
    if (covList.length > 0) barMode = "coverage";
    else if (validT1 || validT2) barMode = "defender";
  });

  function syncUrl() {
    const params = new URLSearchParams();
    if (barMode === "coverage") {
      if (coverageTypes.length > 0) params.set("cov", coverageTypes.join(","));
    } else {
      if (dualType1) params.set("t1", dualType1);
      if (dualType2) params.set("t2", dualType2);
    }
    const nextKey = `${params.get("t1") ?? ""}|${params.get("t2") ?? ""}|${params.get("cov") ?? ""}`;
    lastUrlKey = nextKey;
    if (nextKey === "||") {
      sync.clear();
    } else {
      sync.push(params);
    }
  }

  function switchBarMode(next: "defender" | "coverage") {
    if (barMode === next) return;
    barMode = next;
    syncUrl();
  }

  function addCoverageType(t: string) {
    if (!t || coverageTypes.includes(t) || coverageTypes.length >= 4) return;
    coverageTypes = [...coverageTypes, t];
    syncUrl();
  }

  function removeCoverageType(t: string) {
    coverageTypes = coverageTypes.filter((x) => x !== t);
    syncUrl();
  }

  let activeRow = $derived(pinnedRow ?? hoverRow ?? focusRow);
  let activeCol = $derived(pinnedCol ?? hoverCol ?? focusCol);
  let hasHighlight = $derived(activeRow !== null || activeCol !== null);

  let coverageHighlightActive = $derived(
    barMode === "coverage" && coverageTypes.length > 0 && !hasHighlight,
  );

  let dualTypes = $derived(
    [dualType1, dualType2].filter((t, i, arr) => t && arr.indexOf(t) === i),
  );

  let defenderSummary = $derived.by(() => {
    let types: string[] = [];
    let source: "selected" | "pinned" | null = null;
    if (barMode === "defender" && dualTypes.length > 0) {
      types = dualTypes;
      source = "selected";
    } else if (pinnedCol) {
      types = [pinnedCol];
      source = "pinned";
    }
    if (types.length === 0) return null;
    return {
      types,
      source,
      eff: computeTypeEffectiveness(types),
    };
  });

  let coverageSummary = $derived.by(() => {
    if (barMode !== "coverage" || coverageTypes.length === 0) return null;
    const superEff: string[] = [];
    const neutral: string[] = [];
    const walled: string[] = [];
    for (const def of ALL_TYPES) {
      let best = 0;
      for (const atk of coverageTypes) {
        best = Math.max(best, TYPE_CHART[atk]?.[def] ?? 1);
      }
      if (best >= 2) superEff.push(def);
      else if (best === 1) neutral.push(def);
      else walled.push(def);
    }
    return { superEff, neutral, walled };
  });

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

  let gridEl = $state<HTMLDivElement>();
  const TYPE_COUNT = ALL_TYPES.length;
  let rovingRow = $state(0);
  let rovingCol = $state(0);

  function focusCell(row: number, col: number) {
    const nextRow = Math.max(0, Math.min(TYPE_COUNT - 1, row));
    const nextCol = Math.max(0, Math.min(TYPE_COUNT - 1, col));
    rovingRow = nextRow;
    rovingCol = nextCol;
    gridEl
      ?.querySelector<HTMLButtonElement>(`[data-cell="${nextRow}-${nextCol}"]`)
      ?.focus();
  }

  function onCellKeydown(e: KeyboardEvent, row: number, col: number) {
    const last = TYPE_COUNT - 1;
    let nextRow = row;
    let nextCol = col;
    switch (e.key) {
      case "ArrowUp":
        nextRow = Math.max(0, row - 1);
        break;
      case "ArrowDown":
        nextRow = Math.min(last, row + 1);
        break;
      case "ArrowLeft":
        nextCol = Math.max(0, col - 1);
        break;
      case "ArrowRight":
        nextCol = Math.min(last, col + 1);
        break;
      case "Home":
        if (e.ctrlKey) nextRow = 0;
        nextCol = 0;
        break;
      case "End":
        if (e.ctrlKey) nextRow = last;
        nextCol = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    focusCell(nextRow, nextCol);
  }

  function onGridFocusOut(e: FocusEvent) {
    const next = e.relatedTarget as HTMLElement | null;
    if (next && gridEl?.contains(next) && next.hasAttribute("data-cell")) {
      return;
    }
    focusRow = null;
    focusCol = null;
  }
</script>

<svelte:head>
  <title>Type Chart - PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle)}>Type Chart</h1>
    <p {...stylex.attrs(shared.toolHeroText)}>
      Row attacks column. Hover for crosshairs, click headers/cells to pin, or
      test a dual-type defender or 4-move offensive coverage below.
    </p>
  </div>

  <div {...stylex.attrs(styles.dualBar)}>
    <div
      {...stylex.attrs(styles.modeGroup)}
      role="group"
      aria-label="Chart tester mode"
    >
      <button
        type="button"
        aria-pressed={barMode === "defender"}
        onclick={() => switchBarMode("defender")}
        {...stylex.attrs(
          styles.modeBtn,
          barMode === "defender" && styles.modeBtnActive,
        )}>Defender (1-2)</button
      >
      <button
        type="button"
        aria-pressed={barMode === "coverage"}
        onclick={() => switchBarMode("coverage")}
        {...stylex.attrs(
          styles.modeBtn,
          barMode === "coverage" && styles.modeBtnActive,
        )}>Move Coverage (1-4)</button
      >
    </div>

    {#if barMode === "defender"}
      <span {...stylex.attrs(styles.dualLabel)}>Defending Type:</span>
      <select
        data-branded
        bind:value={dualType1}
        onchange={syncUrl}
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
        onchange={syncUrl}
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
            syncUrl();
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
    {:else}
      <span {...stylex.attrs(styles.dualLabel)}>Attacking Moves:</span>
      <select
        data-branded
        value=""
        disabled={coverageTypes.length >= 4}
        onchange={(e) => {
          const val = e.currentTarget.value;
          e.currentTarget.value = "";
          addCoverageType(val);
        }}
        aria-label="Add attacking move type"
        {...stylex.attrs(styles.dualSelect)}
      >
        <option value="">
          {coverageTypes.length >= 4
            ? "Max 4 types selected"
            : "Add move type…"}
        </option>
        {#each ALL_TYPES.filter((t) => !coverageTypes.includes(t)) as t}
          <option value={t}>{formatName(t)}</option>
        {/each}
      </select>
      {#each coverageTypes as ct}
        <span {...stylex.attrs(styles.covChip)}>
          <TypeBadge
            type={ct}
            size="xs"
            link={false}
            tooltip={false}
            tone="chart"
          />
          <button
            type="button"
            data-compact
            data-hit-expand
            onclick={() => removeCoverageType(ct)}
            aria-label={`Remove ${formatName(ct)}`}
            {...stylex.attrs(styles.covChipRemove)}>×</button
          >
        </span>
      {/each}
      {#if coverageTypes.length > 0}
        <button
          type="button"
          onclick={() => {
            coverageTypes = [];
            syncUrl();
          }}
          {...stylex.attrs(styles.dualClear)}>Clear</button
        >
      {/if}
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

    {#if barMode === "coverage" && coverageSummary}
      <div {...stylex.attrs(styles.dualSummary)}>
        <span {...stylex.attrs(styles.dualGroup)}>
          <span {...stylex.attrs(styles.dualMult, styles.dualWeak)}
            >2× ({coverageSummary.superEff.length}/18)</span
          >
          {#each coverageSummary.superEff as t}<TypeBadge
              type={t}
              size="xs"
              tone="chart"
            />{/each}
        </span>
        {#if coverageSummary.neutral.length}
          <span {...stylex.attrs(styles.dualGroup)}>
            <span {...stylex.attrs(styles.dualMult, styles.covNeutral)}
              >1× ({coverageSummary.neutral.length})</span
            >
            {#each coverageSummary.neutral as t}<TypeBadge
                type={t}
                size="xs"
                tone="chart"
              />{/each}
          </span>
        {/if}
        <span {...stylex.attrs(styles.dualGroup)}>
          <span {...stylex.attrs(styles.dualMult, styles.dualResist)}
            >{coverageSummary.walled.length === 0
              ? "Unresisted!"
              : `Resisted (${coverageSummary.walled.length})`}</span
          >
          {#each coverageSummary.walled as t}<TypeBadge
              type={t}
              size="xs"
              tone="chart"
            />{/each}
        </span>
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
    <div
      {...stylex.attrs(styles.grid)}
      bind:this={gridEl}
      onfocusout={onGridFocusOut}
    >
      <div {...stylex.attrs(styles.corner)}></div>
      {#each ALL_TYPES as def}
        {@const isActiveCol = activeCol === def}
        <Tooltip
          position="bottom"
          popupSx={styles.chartTooltip}
          hostSx={[styles.chartHeader, isActiveCol && styles.headerHighlight]}
          focusable={false}
        >
          {#snippet popup()}
            <TypePopup type={def} direction="defending" />
          {/snippet}
          {#snippet trigger()}
            <button
              type="button"
              data-compact
              aria-label={`${formatName(def)} defender column`}
              aria-pressed={pinnedCol === def}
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
                  dynamic.color(isActiveCol ? tokens.text : typeTextColor(def)),
                )}>{formatName(def)}</span
              >
            </button>
          {/snippet}
        </Tooltip>
      {/each}
      {#each ALL_TYPES as att, row}
        {@const isActiveRow =
          activeRow === att ||
          (coverageHighlightActive && coverageTypes.includes(att))}
        <Tooltip
          position="top"
          popupSx={styles.chartTooltip}
          hostSx={[styles.chartRow, isActiveRow && styles.rowHighlight]}
          focusable={false}
        >
          {#snippet popup()}
            <TypePopup type={att} tone="chart" />
          {/snippet}
          {#snippet trigger()}
            <button
              type="button"
              data-compact
              aria-label={`${formatName(att)} attacker row`}
              aria-pressed={pinnedRow === att}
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
                  dynamic.color(isActiveRow ? tokens.text : typeTextColor(att)),
                )}>{formatName(att)}</span
              >
            </button>
          {/snippet}
        </Tooltip>
        {#each ALL_TYPES as def, col}
          {@const m = multOf(att, def)}
          {@const inRow = activeRow === att}
          {@const inCol = activeCol === def}
          {@const isCross = inRow || inCol}
          {@const isExact = inRow && inCol}
          <button
            type="button"
            data-compact
            data-cell={`${row}-${col}`}
            tabindex={rovingRow === row && rovingCol === col ? 0 : -1}
            onfocus={() => {
              rovingRow = row;
              rovingCol = col;
              focusRow = att;
              focusCol = def;
              hoverRow = null;
              hoverCol = null;
            }}
            onkeydown={(e) => onCellKeydown(e, row, col)}
            onmouseenter={() => {
              hoverRow = att;
              hoverCol = def;
            }}
            onclick={() => {
              rovingRow = row;
              rovingCol = col;
              togglePinCell(att, def);
            }}
            aria-pressed={isExact}
            aria-label={`${formatName(att)} attacking ${formatName(def)}: ${multiplierLabel(m)}`}
            {...stylex.attrs(
              styles.cell,
              cellStyle(m),
              hasHighlight && !isCross && styles.cellDimmed,
              coverageHighlightActive &&
                !coverageTypes.includes(att) &&
                styles.cellDimmed,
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
      >Single-type matchups cap at 2× / ½× - 4× / ¼× only happens against
      dual-type defenders.</span
    >
  </div>

  {#if defenderSummary}
    {@const eff = defenderSummary.eff}
    <section {...stylex.attrs(styles.defSummary)} aria-label="Defender summary">
      <div {...stylex.attrs(styles.defSummaryHead)}>
        <h2 {...stylex.attrs(styles.defSummaryTitle)}>Defender summary</h2>
        <div {...stylex.attrs(styles.defSummaryTypes)}>
          {#each defenderSummary.types as t}
            <TypeBadge type={t} size="sm" tone="chart" direction="defending" />
          {/each}
          {#if defenderSummary.source === "pinned"}
            <span {...stylex.attrs(styles.defSummarySource)}>Pinned column</span
            >
          {/if}
        </div>
      </div>
      <div {...stylex.attrs(styles.defGroups)}>
        <div {...stylex.attrs(styles.defGroup)}>
          <div {...stylex.attrs(styles.defGroupHead)}>
            <span {...stylex.attrs(styles.defGroupTitle)}>Weaknesses</span>
            <span {...stylex.attrs(styles.defCount)}
              >{eff.four_x_weak.length + eff.two_x_weak.length}</span
            >
          </div>
          {#if eff.four_x_weak.length > 0 || eff.two_x_weak.length > 0}
            <div {...stylex.attrs(styles.defRows)}>
              {#if eff.four_x_weak.length > 0}
                <div {...stylex.attrs(styles.defRow)}>
                  <span {...stylex.attrs(styles.defMult, styles.dualWeak)}
                    >4×</span
                  >
                  <div {...stylex.attrs(styles.defBadges)}>
                    {#each eff.four_x_weak as t}
                      <TypeBadge
                        type={t}
                        size="xs"
                        tone="chart"
                        direction="defending"
                      />
                    {/each}
                  </div>
                </div>
              {/if}
              {#if eff.two_x_weak.length > 0}
                <div {...stylex.attrs(styles.defRow)}>
                  <span {...stylex.attrs(styles.defMult, styles.dualWeak)}
                    >2×</span
                  >
                  <div {...stylex.attrs(styles.defBadges)}>
                    {#each eff.two_x_weak as t}
                      <TypeBadge
                        type={t}
                        size="xs"
                        tone="chart"
                        direction="defending"
                      />
                    {/each}
                  </div>
                </div>
              {/if}
            </div>
          {:else}
            <span {...stylex.attrs(styles.defNone)}>None</span>
          {/if}
        </div>

        <div {...stylex.attrs(styles.defGroup)}>
          <div {...stylex.attrs(styles.defGroupHead)}>
            <span {...stylex.attrs(styles.defGroupTitle)}>Resists</span>
            <span {...stylex.attrs(styles.defCount)}
              >{eff.half_resist.length + eff.quarter_resist.length}</span
            >
          </div>
          {#if eff.half_resist.length > 0 || eff.quarter_resist.length > 0}
            <div {...stylex.attrs(styles.defRows)}>
              {#if eff.half_resist.length > 0}
                <div {...stylex.attrs(styles.defRow)}>
                  <span {...stylex.attrs(styles.defMult, styles.dualResist)}
                    >½×</span
                  >
                  <div {...stylex.attrs(styles.defBadges)}>
                    {#each eff.half_resist as t}
                      <TypeBadge
                        type={t}
                        size="xs"
                        tone="chart"
                        direction="defending"
                      />
                    {/each}
                  </div>
                </div>
              {/if}
              {#if eff.quarter_resist.length > 0}
                <div {...stylex.attrs(styles.defRow)}>
                  <span {...stylex.attrs(styles.defMult, styles.dualResist)}
                    >¼×</span
                  >
                  <div {...stylex.attrs(styles.defBadges)}>
                    {#each eff.quarter_resist as t}
                      <TypeBadge
                        type={t}
                        size="xs"
                        tone="chart"
                        direction="defending"
                      />
                    {/each}
                  </div>
                </div>
              {/if}
            </div>
          {:else}
            <span {...stylex.attrs(styles.defNone)}>None</span>
          {/if}
        </div>

        <div {...stylex.attrs(styles.defGroup)}>
          <div {...stylex.attrs(styles.defGroupHead)}>
            <span {...stylex.attrs(styles.defGroupTitle)}>Immunities</span>
            <span {...stylex.attrs(styles.defCount)}>{eff.immune.length}</span>
          </div>
          {#if eff.immune.length > 0}
            <div {...stylex.attrs(styles.defRows)}>
              <div {...stylex.attrs(styles.defRow)}>
                <span {...stylex.attrs(styles.defMult, styles.dualImmune)}
                  >0×</span
                >
                <div {...stylex.attrs(styles.defBadges)}>
                  {#each eff.immune as t}
                    <TypeBadge
                      type={t}
                      size="xs"
                      tone="chart"
                      direction="defending"
                    />
                  {/each}
                </div>
              </div>
            </div>
          {:else}
            <span {...stylex.attrs(styles.defNone)}>None</span>
          {/if}
        </div>
      </div>
    </section>
  {/if}
</div>
