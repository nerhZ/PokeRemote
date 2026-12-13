<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import type { BoxSx } from "#lib/styles/stylex-types.js";
  import Icon from "./Icon.svelte";
  import { styles } from "./SearchInput.styles";

  let {
    value = $bindable(""),
    placeholder = "Search...",
    sx,
  }: {
    value?: string;
    placeholder?: string;
    sx?: BoxSx;
  } = $props();
</script>

<div {...stylex.attrs(styles.wrap, sx)}>
  <input
    type="search"
    data-custom-clear
    bind:value
    {placeholder}
    aria-label={placeholder}
    {...stylex.attrs(styles.input)}
  />
  {#if value}
    <button
      type="button"
      data-hit-expand
      onclick={() => (value = "")}
      aria-label="Clear search"
      {...stylex.attrs(styles.clearBtn)}
    >
      <Icon name="close" size="xs" />
    </button>
  {/if}
</div>
