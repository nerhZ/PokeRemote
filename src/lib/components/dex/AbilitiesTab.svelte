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
    typeTextForColor,
  } from "#lib/pokemon-types.js";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import LearnerList from "#lib/components/LearnerList.svelte";
  import { onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { pageUrlSync } from "#lib/url-state.js";
  import { dynamic } from "../../styles/dynamic.stylex";
  import { styles } from "./AbilitiesTab.styles";

  let abilities = $state<AbilityEntry[]>([]);
  let abilitiesTotal = $state(0);
  let abilitiesFailed = $state(0);
  let loading = $state(true);
  let error = $state<string | null>(null);
  const sync = pageUrlSync("/reference");
  const initialQ = page.url.searchParams.get("q") ?? "";
  let lastQParam = initialQ;
  let search = $state(initialQ);
  let searchSyncReady = false;
  let qSyncTimer: ReturnType<typeof setTimeout> | undefined;
  let genFilter = $state("");
  let visibleCount = $state(50);
  const VISIBLE_STEP = 50;

  // Two-way sync between the local search box and the reference page's q param.
  $effect(() => {
    const q = page.url.searchParams.get("q") ?? "";
    if (q === lastQParam) return;
    lastQParam = q;
    search = q;
  });

  $effect(() => {
    const q = search;
    if (!searchSyncReady) {
      searchSyncReady = true;
      return;
    }
    const trimmed = q.trim();
    if (qSyncTimer !== undefined) {
      clearTimeout(qSyncTimer);
      qSyncTimer = undefined;
    }
    if (!trimmed) {
      if (lastQParam === "") return;
      lastQParam = "";
      sync.pushMerged(new URLSearchParams(), ["q"]);
      return;
    }
    qSyncTimer = setTimeout(() => {
      qSyncTimer = undefined;
      if (trimmed === lastQParam) return;
      lastQParam = trimmed;
      const params = new URLSearchParams();
      params.set("q", trimmed);
      sync.pushMerged(params);
    }, 200);
    return () => {
      if (qSyncTimer !== undefined) {
        clearTimeout(qSyncTimer);
        qSyncTimer = undefined;
      }
    };
  });

  // Reset pagination when the search or generation filter changes.
  $effect(() => {
    const key = `${search}\u0000${genFilter}`;
    if (key) visibleCount = VISIBLE_STEP;
  });

  function matchesAbilitySearch(name: string, query: string): boolean {
    const raw = query.trim().toLowerCase().replace(/\s+/g, " ");
    if (!raw) return true;
    const slug = raw.replace(/\s+/g, "-");
    return (
      name.includes(slug) ||
      name.replace(/-/g, " ").includes(raw) ||
      formatName(name).toLowerCase().includes(raw)
    );
  }

  const GENS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

  async function loadAbilities() {
    loading = true;
    error = null;
    try {
      const { entries, total, failed } = await getAllAbilities();
      abilities = entries;
      abilitiesTotal = total;
      abilitiesFailed = failed;
    } catch (e: any) {
      abilitiesFailed = 0;
      error =
        e.message ||
        "Couldn't load abilities. Check your connection and try again.";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadAbilities();
  });

  let filtered = $derived.by(() => {
    const q = search.trim();
    return abilities.filter((a) => {
      if (q && !matchesAbilitySearch(a.name, q)) return false;
      if (genFilter && generationLabel(a.generation) !== genFilter)
        return false;
      return true;
    });
  });

  let visibleAbilities = $derived(filtered.slice(0, visibleCount));

  let genAvailable = $derived.by(() => {
    const q = search.trim();
    const pool = q
      ? abilities.filter((a) => matchesAbilitySearch(a.name, q))
      : abilities;
    return new Set(pool.map((a) => generationLabel(a.generation)));
  });

  let countLabel = $derived.by(() => {
    if (error || !abilities.length) return "";
    if (abilitiesFailed > 0) {
      if (search.trim() || genFilter)
        return `${filtered.length} of ${abilities.length} loaded abilities`;
      return `${abilities.length} of ${abilitiesTotal} abilities loaded`;
    }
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

{#if !loading && !error && abilitiesFailed > 0 && filtered.length > 0}
  <div role="status" {...stylex.attrs(styles.partialNotice)}>
    <span>
      {abilitiesFailed}
      {abilitiesFailed === 1 ? "ability" : "abilities"} failed to load.
    </span>
    <button
      type="button"
      onclick={loadAbilities}
      {...stylex.attrs(styles.showMoreBtn)}
    >
      Retry
    </button>
  </div>
{/if}

{#if loading}
  <Skeleton rows={12} cols={2} />
{:else if error}
  <EmptyState
    title="Failed to load abilities"
    subtitle={error}
    actionLabel="Try again"
    onaction={loadAbilities}
  />
{:else if abilitiesFailed > 0 && filtered.length === 0}
  <EmptyState
    title="Some abilities failed to load"
    subtitle={`${abilitiesFailed} ${abilitiesFailed === 1 ? "ability" : "abilities"} couldn't be loaded. Try again.`}
    actionLabel="Try again"
    onaction={loadAbilities}
  />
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
                  dynamic.color(typeTextForColor(color)),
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
