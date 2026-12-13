<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import type { BoxSx } from "#lib/styles/stylex-types.js";
  import { styles } from "./Skeleton.styles";

  let {
    rows = 1,
    sx,
    grid = true,
    tiles = false,
    cols = 3,
  }: {
    rows?: number;
    sx?: BoxSx;
    grid?: boolean;
    /** Bare tiles without a wrapper grid; drop them into an existing grid so
        they flow into its partial last row instead of leaving holes. */
    tiles?: boolean;
    cols?: 2 | 3;
  } = $props();

  // Round to a multiple of LCM(1, 2, 3) = 6 (or 2 for 2-col grids) so the
  // final row is always full across breakpoints without JS matchMedia hooks.
  const tileCount = $derived(
    grid && !tiles
      ? Math.ceil(rows / (cols === 2 ? 2 : 6)) * (cols === 2 ? 2 : 6)
      : rows,
  );
</script>

{#if tiles}
  {#each Array(rows) as _}
    <div {...stylex.attrs(styles.tile, sx)}></div>
  {/each}
{:else if grid}
  <div {...stylex.attrs(styles.grid, cols === 2 ? styles.cols2 : styles.cols3)}>
    {#each Array(tileCount) as _}
      <div {...stylex.attrs(styles.tile, sx)}></div>
    {/each}
  </div>
{:else}
  <div {...stylex.attrs(styles.stack)}>
    {#each Array(rows) as _}
      <div {...stylex.attrs(styles.tile, sx)}></div>
    {/each}
  </div>
{/if}
