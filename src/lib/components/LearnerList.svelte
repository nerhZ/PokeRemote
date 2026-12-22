<script lang="ts">
  import { resolve } from "$app/paths";
  import type { Learner } from "#lib/api.js";
  import { quickInspector } from "#lib/inspector.svelte.js";
  import { formatId, formatName, spriteUrl } from "#lib/pokemon-types.js";
  import * as stylex from "@stylexjs/stylex";
  import Icon from "./Icon.svelte";
  import PokemonImage from "./PokemonImage.svelte";
  import Popover from "./Popover.svelte";
  import { styles } from "./LearnerList.styles";

  let {
    name,
    count,
    label,
    fetchNames,

    /** Button text for the given count, e.g. `(n) => `Learned by ${n}``. */
  }: {
    name: string;
    count: number;
    label: (count: number) => string;
    fetchNames: (name: string) => Promise<Learner[]>;
  } = $props();

  let open = $state(false);
  let loading = $state(false);
  let error = $state(false);
  let learners = $state<Learner[]>([]);

  async function toggle() {
    if (open) {
      open = false;
      return;
    }
    open = true;
    if (learners.length > 0 || loading) return;
    loading = true;
    error = false;
    try {
      learners = await fetchNames(name);
    } catch {
      error = true;
      learners = [];
    } finally {
      loading = false;
    }
  }
</script>

<Popover {open} onClose={() => (open = false)} panelSx={styles.panel}>
  {#snippet trigger()}
    <button
      onclick={toggle}
      data-popover-trigger
      aria-expanded={open}
      {...stylex.attrs(styles.trigger)}
      >{label(count)} {open ? "▴" : "▾"}</button
    >
  {/snippet}
  {#snippet panel()}
    {#if loading}
      <span {...stylex.attrs(styles.message)}>Loading…</span>
    {:else if error}
      <span {...stylex.attrs(styles.message)}>Couldn't load names.</span>
    {:else}
      <div {...stylex.attrs(styles.grid)}>
        {#each learners as learner}
          <div {...stylex.attrs(styles.row)}>
            <a
              href={resolve(`pokemon/${learner.name}`)}
              {...stylex.attrs(styles.item)}
            >
              <PokemonImage
                src={spriteUrl(learner.id)}
                id={learner.id}
                alt=""
                fetchpriority="low"
                sx={styles.sprite}
              />
              <span {...stylex.attrs(styles.name)}
                >{formatName(learner.name)}</span
              >
              <span {...stylex.attrs(styles.id)}>{formatId(learner.id)}</span>
            </a>
            <button
              type="button"
              data-hit-expand
              aria-label={`Quick inspect ${formatName(learner.name)}`}
              title="Quick inspect"
              onclick={() => {
                open = false;
                quickInspector.open(learner.name);
              }}
              {...stylex.attrs(styles.inspectBtn)}
            >
              <Icon name="eye" size="xs" />
            </button>
          </div>
        {/each}
      </div>
    {/if}
  {/snippet}
</Popover>
