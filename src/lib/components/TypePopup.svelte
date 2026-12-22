<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import AttackingMatchups from "./AttackingMatchups.svelte";
  import DefendingMatchups from "./DefendingMatchups.svelte";
  import { styles } from "./TypePopup.styles";

  let {
    type,
    tone = "attacker",
    direction = "attacking",
  }: {
    type: string;
    tone?: "attacker" | "chart";
    /** "defending" lists what attacks this type (Type Chart column headers). */
    direction?: "attacking" | "defending";
  } = $props();
</script>

<div {...stylex.attrs(styles.title)}>
  {type}
</div>
{#if direction === "defending"}
  <DefendingMatchups {type} />
{:else}
  <AttackingMatchups {type} {tone} />
{/if}
