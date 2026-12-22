<script lang="ts">
  import { resolve } from "$app/paths";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import Tooltip from "./Tooltip.svelte";
  import TypeBadgeInner from "./TypeBadgeInner.svelte";
  import TypePopup from "./TypePopup.svelte";
  import { styles } from "./TypeBadge.styles";

  let {
    type,
    size = "sm",
    tooltip = true,
    position = "top",
    focusable = true,
    link = true,
    tone = "attacker",
    direction = "attacking",
  }: {
    type: string;
    size?: "xs" | "sm" | "md";
    tooltip?: boolean;
    position?: "top" | "bottom";
    /** Make the badge a tab stop (tooltip opens on focus). Dense grids opt
        out; thousands of tab stops would bury keyboard navigation. */
    focusable?: boolean;
    /** Link to the type-filtered Pokédex. Off when the badge sits inside
        another link or button, where a nested anchor is invalid. */
    link?: boolean;
    /** Colour semantics for the type tooltip; "chart" matches the Type Chart. */
    tone?: "attacker" | "chart";
    /** Tooltip direction; "defending" lists what attacks this type. */
    direction?: "attacking" | "defending";
  } = $props();
</script>

{#snippet badge()}
  <TypeBadgeInner {type} {size} />
{/snippet}

{#if link}
  {#if tooltip}
    <Tooltip popupSx={styles.tooltip} {position}>
      {#snippet popup()}
        <TypePopup {type} {tone} {direction} />
      {/snippet}
      {#snippet trigger()}
        <a
          href={resolve("/") + `?type=${type}`}
          tabindex={focusable ? undefined : -1}
          {...stylex.attrs(shared.grow)}
        >
          {@render badge()}
        </a>
      {/snippet}
    </Tooltip>
  {:else}
    <a
      href={resolve("/") + `?type=${type}`}
      tabindex={focusable ? undefined : -1}
      {...stylex.attrs(shared.grow)}
    >
      {@render badge()}
    </a>
  {/if}
{:else if tooltip}
  <span {...stylex.attrs(shared.grow)}>
    <Tooltip popupSx={styles.tooltip} {position}>
      {#snippet popup()}
        <TypePopup {type} {tone} {direction} />
      {/snippet}
      {#snippet trigger()}
        <TypeBadgeInner {type} {size} tabindex={focusable ? 0 : undefined} />
      {/snippet}
    </Tooltip>
  </span>
{:else}
  <span {...stylex.attrs(shared.grow)}>
    <TypeBadgeInner {type} {size} />
  </span>
{/if}
