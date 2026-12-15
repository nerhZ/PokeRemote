<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    getAllAbilities,
    getAbilityPokemon,
    type AbilityEntry,
  } from "#lib/api.js";
  import {
    formatName,
    generationLabel,
    generationShortLabel,
    GEN_COLORS,
  } from "#lib/pokemon-types.js";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import LearnerList from "#lib/components/LearnerList.svelte";
  import { onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../styles/dynamic.stylex";
  import { styles } from "./AbilitiesTab.styles";

  let abilities = $state<AbilityEntry[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let search = $state("");
  let genFilter = $state("");
  let visibleCount = $state(50);
  const VISIBLE_STEP = 50;

  let lastQ = "";
  $effect(() => {
    const q = page.url.searchParams.get("q") ?? "";
    if (q !== lastQ) {
      lastQ = q;
      if (q) search = q;
    }
  });

  // Reset pagination when the search or generation filter changes.
  $effect(() => {
    const key = `${search}\u0000${genFilter}`;
    if (key) visibleCount = VISIBLE_STEP;
  });

  const GENS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

  onMount(async () => {
    try {
      abilities = await getAllAbilities();
    } catch (e: any) {
      error = e.message;
    } finally {
      loading = false;
    }
  });

  let filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return abilities.filter((a) => {
      if (q && !a.name.includes(q)) return false;
      if (genFilter && generationLabel(a.generation) !== genFilter)
        return false;
      return true;
    });
  });

  let visibleAbilities = $derived(filtered.slice(0, visibleCount));

  let genAvailable = $derived.by(() => {
    const q = search.trim().toLowerCase();
    const pool = q ? abilities.filter((a) => a.name.includes(q)) : abilities;
    return new Set(pool.map((a) => generationLabel(a.generation)));
  });

  let countLabel = $derived.by(() => {
    if (!abilities.length) return "";
    if (search.trim() || genFilter)
      return `${filtered.length} of ${abilities.length} abilities`;
    return `${abilities.length} abilities`;
  });
</script>

<div {...stylex.attrs(styles.filterBar)}>
  <div {...stylex.attrs(styles.searchWrap)}>
    <SearchInput
      bind:value={search}
      placeholder="Search abilities..."
      sx={styles.searchInput}
    />
  </div>
  <select
    data-branded
    bind:value={genFilter}
    aria-label="Filter abilities by generation"
    {...stylex.attrs(styles.selectControl)}
  >
    <option value="">All generations</option>
    {#each GENS as g}
      {@const label = `Gen ${g}`}
      <option
        value={label}
        disabled={!loading && genFilter !== label && !genAvailable.has(label)}
      >
        {label}
      </option>
    {/each}
  </select>
  {#if countLabel}
    <span aria-live="polite" {...stylex.attrs(styles.countMeta)}>
      {countLabel}
    </span>
  {/if}
</div>

{#if loading}
  <Skeleton rows={12} cols={2} />
{:else if error}
  <EmptyState title="Failed to load abilities" subtitle={error} />
{:else if filtered.length === 0}
  <EmptyState
    title="No abilities match"
    subtitle="Try a different search or generation filter."
  />
{:else}
  <div {...stylex.attrs(styles.grid)}>
    {#each visibleAbilities as a (a.name)}
      <div {...stylex.attrs(styles.card)}>
        <div {...stylex.attrs(styles.cardHead)}>
          <span {...stylex.attrs(styles.cardName)}>{formatName(a.name)}</span>
          {#if a.generation}
            {@const gen = generationLabel(a.generation)}
            {#if gen}
              {@const color = GEN_COLORS[gen.split(" ")[1]] ?? "#777"}
              <a
                href={resolve("/") + `?gen=${generationShortLabel(gen)}`}
                {...stylex.attrs(
                  shared.grow,
                  styles.genBadge,
                  dynamic.color(color),
                  dynamic.borderColor(`${color}40`),
                  dynamic.background(`${color}18`),
                )}>{gen}</a
              >
            {/if}
          {/if}
        </div>
        {#if a.effect}
          <p {...stylex.attrs(styles.effect)}>
            {a.effect}
          </p>
        {:else}
          <p {...stylex.attrs(styles.effectMissing)}>
            No ability description provided.
          </p>
        {/if}
        {#if a.pokemon_count > 0}
          <div {...stylex.attrs(styles.cardFooter)}>
            <LearnerList
              name={a.name}
              count={a.pokemon_count}
              label={(n) => `${n} Pokémon`}
              fetchNames={getAbilityPokemon}
            />
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <div {...stylex.attrs(styles.pagination)}>
    {#if visibleCount < filtered.length}
      <button
        type="button"
        onclick={() => (visibleCount += VISIBLE_STEP)}
        {...stylex.attrs(styles.showMoreBtn)}
      >
        Show 50 more
      </button>
    {/if}
    <span {...stylex.attrs(styles.paginationMeta)}>
      Showing {Math.min(visibleCount, filtered.length)} of {filtered.length}
    </span>
  </div>
{/if}
