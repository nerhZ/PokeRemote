<script lang="ts">
  import {
    computeTypeEffectiveness,
    MATCHUP_COLORS,
  } from "#lib/pokemon-types.js";
  import MatchupRow from "./MatchupRow.svelte";

  let { type }: { type: string } = $props();

  const eff = $derived(computeTypeEffectiveness([type]));
</script>

{#if eff.four_x_weak.length}
  <MatchupRow
    label="Weak to 4×"
    types={eff.four_x_weak}
    color={MATCHUP_COLORS.weak}
  />
{/if}
{#if eff.two_x_weak.length}
  <MatchupRow
    label="Weak to 2×"
    types={eff.two_x_weak}
    color={MATCHUP_COLORS.weak}
  />
{/if}
{#if eff.half_resist.length}
  <MatchupRow
    label="Resists ½×"
    types={eff.half_resist}
    color={MATCHUP_COLORS.strong}
  />
{/if}
{#if eff.quarter_resist.length}
  <MatchupRow
    label="Resists ¼×"
    types={eff.quarter_resist}
    color={MATCHUP_COLORS.strong}
  />
{/if}
{#if eff.immune.length}
  <MatchupRow
    label="Immune to 0×"
    types={eff.immune}
    color={MATCHUP_COLORS.immune}
  />
{/if}
