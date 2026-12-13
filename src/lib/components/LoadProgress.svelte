<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import Pokeball from "./Pokeball.svelte";
  import { styles } from "./LoadProgress.styles";

  let {
    done,
    total,
    noun = "",
    children,
  }: {
    done: number;
    total: number;
    /** What is being loaded, appended to "Loading x / y" (e.g. "species"). */
    noun?: string;
    /** Shown instead of the progress bar while no totals are known yet. */
    children?: import("svelte").Snippet;
  } = $props();
</script>

<div {...stylex.attrs(styles.root)}>
  <Pokeball sx={styles.pokeball} spinning />
  {#if total > 0}
    <p {...stylex.attrs(styles.label)}>
      Loading {done} / {total}{noun ? ` ${noun}` : ""}...
    </p>
    <progress
      value={done}
      max={total}
      aria-label={`Loading ${done} of ${total}${noun ? ` ${noun}` : ""}`}
      data-progress="determinate"
      {...stylex.attrs(styles.progress)}
    ></progress>
  {:else if children}
    {@render children()}
  {/if}
</div>
