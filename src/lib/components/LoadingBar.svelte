<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import { navigating } from "$app/state";
  import { pageLoading } from "#lib/loading-state.svelte.js";
  import { styles } from "./LoadingBar.styles";

  let visible = $state(false);
  let showTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (navigating.to !== null || pageLoading.active) {
      showTimer = setTimeout(() => (visible = true), 120);
      return () => clearTimeout(showTimer);
    }
    visible = false;
  });
</script>

{#if visible}
  <progress
    aria-label="Loading page"
    data-progress="indeterminate"
    {...stylex.attrs(styles.bar)}
  ></progress>
{/if}
