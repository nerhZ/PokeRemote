<script lang="ts">
  import { page } from "$app/state";
  import {
    getMovesSlice,
    getMovesTotal,
    getMoveLearners,
    searchMoves,
  } from "#lib/api.js";
  import {
    ALL_TYPES,
    TYPE_COLORS,
    formatName,
    type MoveDetail,
  } from "#lib/pokemon-types.js";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import FilterChip from "#lib/components/FilterChip.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import InfiniteScroll from "#lib/components/InfiniteScroll.svelte";
  import LearnerList from "#lib/components/LearnerList.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { styles } from "./styles";

  let moves = $state<MoveDetail[]>([]);
  let loading = $state(true);
  let loadingMore = $state(false);
  let error = $state<string | null>(null);
  let total = $state(0);
  let offset = $state(0);
  const PAGE = 300;

  let search = $state("");
  let searchResults = $state<MoveDetail[]>([]);
  let searchLoading = $state(false);
  let searchGen = 0;
  let typeFilter = $state("");
  let classFilter = $state("");
  let sortBy = $state<"name" | "power" | "accuracy" | "pp">("name");
  let stalled = $state(false);

  const DAMAGE_CLASSES = ["physical", "special", "status"];

  let lastQ = "";
  $effect(() => {
    const q = page.url.searchParams.get("q") ?? "";
    if (q !== lastQ) {
      lastQ = q;
      if (q) search = q;
    }
  });

  async function loadMore() {
    if (loadingMore) return;
    loadingMore = true;
    stalled = false;
    try {
      const { moves: slice, nextOffset } = await getMovesSlice(offset, PAGE);
      if (slice.length === 0) {
        total = offset;
        if (moves.length === 0) error = "Failed to load moves";
        else stalled = true;
      } else {
        moves = [...moves, ...slice];
        offset = nextOffset;
      }
    } catch (e: any) {
      if (moves.length === 0) error = e.message;
      else stalled = true;
    } finally {
      loadingMore = false;
      loading = false;
    }
  }

  onMount(async () => {
    try {
      total = await getMovesTotal();
      await loadMore();
    } catch (e: any) {
      error = e.message;
      loading = false;
    }
  });

  // Search across the entire PokeAPI move catalog when a query is entered.
  $effect(() => {
    const q = search.trim();
    if (!q) {
      searchResults = [];
      searchLoading = false;
      return;
    }
    const gen = ++searchGen;
    const timer = setTimeout(async () => {
      searchLoading = true;
      try {
        const results = await searchMoves(q);
        if (gen === searchGen) {
          searchResults = results;
          searchLoading = false;
        }
      } catch {
        if (gen === searchGen) {
          searchResults = [];
          searchLoading = false;
        }
      }
    }, 200);
    return () => clearTimeout(timer);
  });

  let basePool = $derived(search.trim() ? searchResults : moves);

  let filtered = $derived.by(() => {
    const list = basePool.filter(
      (m) =>
        (!typeFilter || m.type === typeFilter) &&
        (!classFilter || m.damage_class === classFilter),
    );
    if (sortBy === "power") {
      return list.toSorted((a, b) => (b.power ?? -1) - (a.power ?? -1));
    }
    if (sortBy === "accuracy") {
      return list.toSorted((a, b) => (b.accuracy ?? -1) - (a.accuracy ?? -1));
    }
    if (sortBy === "pp") {
      return list.toSorted((a, b) => (b.pp ?? -1) - (a.pp ?? -1));
    }
    return list;
  });

  let possibleTypes = $derived.by(() => {
    const avail = new Set<string>();
    for (const m of basePool) {
      if (classFilter && m.damage_class !== classFilter) continue;
      avail.add(m.type);
    }
    return avail;
  });

  let possibleClasses = $derived.by(() => {
    const avail = new Set<string>();
    for (const m of basePool) {
      if (typeFilter && m.type !== typeFilter) continue;
      avail.add(m.damage_class);
    }
    return avail;
  });
</script>

<svelte:head>
  <title>Move Dex — PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle)}>Move Dex</h1>
    <p {...stylex.attrs(shared.toolHeroText)}>
      Browse and search all moves with power, accuracy, PP, and effects. {total
        ? `${moves.length} / ${total} loaded`
        : ""}
    </p>
  </div>

  <div {...stylex.attrs(styles.filterSection)}>
    <div {...stylex.attrs(styles.searchRow)}>
      <SearchInput
        bind:value={search}
        placeholder="Search all moves..."
        sx={styles.searchInput}
      />
      <div {...stylex.attrs(styles.chipRow)}>
        <FilterChip
          label="All types"
          active={typeFilter === ""}
          onclick={() => (typeFilter = "")}
        />
        {#each ALL_TYPES as t}
          <FilterChip
            label={t}
            active={typeFilter === t}
            variant="color"
            color={TYPE_COLORS[t]}
            disabled={!loading &&
              !searchLoading &&
              typeFilter !== t &&
              !possibleTypes.has(t)}
            onclick={() => (typeFilter = typeFilter === t ? "" : t)}
          />
        {/each}
      </div>
    </div>
    <div {...stylex.attrs(styles.controlsRow)}>
      <div {...stylex.attrs(styles.chipRow)}>
        {#each DAMAGE_CLASSES as c}
          <FilterChip
            label={c}
            active={classFilter === c}
            disabled={!loading &&
              !searchLoading &&
              classFilter !== c &&
              !possibleClasses.has(c)}
            onclick={() => (classFilter = classFilter === c ? "" : c)}
          />
        {/each}
      </div>
      <select
        data-branded
        bind:value={sortBy}
        aria-label="Sort moves"
        {...stylex.attrs(styles.sortSelect)}
      >
        <option value="name">Sort: Name A-Z</option>
        <option value="power">Sort: Power ↓</option>
        <option value="accuracy">Sort: Accuracy ↓</option>
        <option value="pp">Sort: PP ↓</option>
      </select>
    </div>
  </div>

  {#if loading && !search.trim()}
    <Skeleton rows={12} />
  {:else if error && !search.trim()}
    <EmptyState
      title="Failed to load moves"
      subtitle={error}
      actionLabel="Try again"
      onaction={() => window.location.reload()}
    />
  {:else if search.trim() && searchLoading}
    <div {...stylex.attrs(styles.searchLoading)}>
      <Pokeball spinning sx={styles.pokeballMd} />
    </div>
  {:else if filtered.length === 0}
    <EmptyState title="No moves match" subtitle="Try different filters." />
  {:else}
    <div {...stylex.attrs(styles.grid)}>
      {#each filtered as m, i (m.name)}
        <div
          data-defer={i >= 18 ? "compact" : undefined}
          {...stylex.attrs(shared.panel, styles.card)}
        >
          <div {...stylex.attrs(styles.cardHead)}>
            <TypeBadge type={m.type} size="xs" focusable={false} />
            <span {...stylex.attrs(styles.name)}>{formatName(m.name)}</span>
            <span
              {...stylex.attrs(
                styles.classBadge,
                m.damage_class === "physical"
                  ? styles.classPhysical
                  : m.damage_class === "special"
                    ? styles.classSpecial
                    : styles.classStatus,
              )}
            >
              <Icon
                name={m.damage_class === "physical"
                  ? "physical"
                  : m.damage_class === "special"
                    ? "special"
                    : "status"}
                size="xs"
              />
              <span>{m.damage_class}</span>
            </span>
          </div>
          <div {...stylex.attrs(styles.stats)}>
            Pow {m.power ?? "—"} / Acc {m.accuracy ?? "—"} / PP {m.pp ?? "—"}
          </div>
          {#if m.effect}<p {...stylex.attrs(styles.effect)}>
              {m.effect}
            </p>{/if}
          {#if m.learned_by_count != null && m.learned_by_count > 0}
            <LearnerList
              name={m.name}
              count={m.learned_by_count}
              label={(n) => `Learned by ${n}`}
              fetchNames={getMoveLearners}
            />
          {/if}
        </div>
      {/each}
      {#if !search.trim() && loadingMore}
        <Skeleton rows={6} tiles sx={styles.skeletonTile} />
      {/if}
    </div>
    {#if !search.trim()}
      {#if stalled}
        <div {...stylex.attrs(styles.retryWrap)}>
          <button onclick={loadMore} {...stylex.attrs(styles.retryButton)}
            >Couldn't load more moves — retry</button
          >
        </div>
      {:else}
        <InfiniteScroll {loadMore} hasMore={offset < total} />
      {/if}
    {/if}
  {/if}
</div>
