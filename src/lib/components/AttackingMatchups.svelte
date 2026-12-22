<script lang="ts">
  import { getAttackingMatchups, MATCHUP_COLORS } from "#lib/pokemon-types.js";
  import MatchupRow from "./MatchupRow.svelte";

  let {
    type,
    /** "chart" matches the Type Chart's defender-perspective colour mapping. */
    tone = "attacker",
  }: { type: string; tone?: "attacker" | "chart" } = $props();

  const matchups = $derived(getAttackingMatchups(type));
  const colors = $derived(
    tone === "chart"
      ? {
          strong: MATCHUP_COLORS.weak,
          weak: MATCHUP_COLORS.strong,
          immune: MATCHUP_COLORS.immune,
        }
      : MATCHUP_COLORS,
  );
</script>

{#if matchups.strong.length}
  <MatchupRow
    label={tone === "chart" ? "Strong attacks" : "Strong"}
    types={matchups.strong}
    color={colors.strong}
  />
{/if}
{#if matchups.weak.length}
  <MatchupRow
    label={tone === "chart" ? "Weak attacks" : "Weak"}
    types={matchups.weak}
    color={colors.weak}
  />
{/if}
{#if matchups.immune.length}
  <MatchupRow label="No effect" types={matchups.immune} color={colors.immune} />
{/if}
