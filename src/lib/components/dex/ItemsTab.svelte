<script lang="ts">
  import { page } from "$app/state";
  import { getItemsList, getItemsByCategories, searchItems } from "#lib/api.js";
  import { formatName, type ItemSummary } from "#lib/pokemon-types.js";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import { onDestroy, onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { pageUrlSync } from "#lib/url-state.js";
  import { styles } from "./ItemsTab.styles";

  const CATEGORIES: { id: string; label: string; slugs: string[] }[] = [
    { id: "", label: "All items", slugs: [] },
    {
      id: "held",
      label: "Held Items",
      slugs: ["held-items", "choice", "type-enhancement", "species-specific"],
    },
    {
      id: "balls",
      label: "Poké Balls",
      slugs: ["standard-balls", "special-balls", "apricorn-balls"],
    },
    {
      id: "evolution",
      label: "Evolution",
      slugs: ["evolution"],
    },
    {
      id: "berries",
      label: "Berries",
      slugs: ["medicine", "in-a-pinch", "type-protection", "picky-healing"],
    },
    {
      id: "healing",
      label: "Medicine & Vitamins",
      slugs: ["healing", "status-cures", "revival", "vitamins"],
    },
    {
      id: "machines",
      label: "TMs / HMs",
      slugs: ["all-machines"],
    },
  ];

  const PAGE_SIZE = 50;
  const VISIBLE_STEP = 50;

  let items = $state<ItemSummary[]>([]);
  let loading = $state(true);
  let loadingMore = $state(false);
  let error = $state<string | null>(null);
  let nextOffset = $state(0);
  let total = $state(0);
  const sync = pageUrlSync("/reference");
  const initialQ = page.url.searchParams.get("q") ?? "";
  let lastQParam = initialQ;
  let search = $state(initialQ);
  let searchSyncReady = false;
  let activeCategory = $state("");
  let categoryItems = $state<ItemSummary[]>([]);
  let categoryTotal = $state(0);
  let categoryTruncated = $state(false);
  let categoryFailed = $state(0);
  let categoryLoading = $state(false);
  let categoryError = $state<string | null>(null);
  let categoryGen = 0;
  let searchResults = $state<ItemSummary[]>([]);
  let searchLoading = $state(false);
  let searchError = $state<string | null>(null);
  let searchTotal = $state(0);
  let searchTruncated = $state(false);
  let searchFailed = $state(0);
  let searchAttempt = $state(0);
  let searchGen = 0;
  let qSyncTimer: ReturnType<typeof setTimeout> | undefined;
  let stalled = $state(false);
  let visibleCount = $state(VISIBLE_STEP);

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

  // Reset pagination when the search or category changes.
  $effect(() => {
    const key = `${search}\u0000${activeCategory}`;
    if (key) visibleCount = VISIBLE_STEP;
  });

  function matchesItemSearch(item: ItemSummary, query: string): boolean {
    const raw = query.trim().toLowerCase().replace(/\s+/g, " ");
    if (!raw) return true;
    const slug = raw.replace(/\s+/g, "-");
    return (
      item.name.includes(slug) ||
      item.name.replace(/-/g, " ").includes(raw) ||
      formatName(item.name).toLowerCase().includes(raw)
    );
  }

  function mergeItemsById(
    existing: ItemSummary[],
    incoming: ItemSummary[],
  ): ItemSummary[] {
    const seen = new Set(existing.map((item) => item.id));
    const merged = [...existing];
    for (const item of incoming) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged;
  }

  async function load(append = false) {
    const data = await getItemsList({
      limit: PAGE_SIZE,
      offset: append ? nextOffset : 0,
    });
    items = mergeItemsById(append ? items : [], data.results);
    nextOffset = data.next_offset;
    total = data.count;
  }

  async function loadMore() {
    if (loadingMore) return;
    loadingMore = true;
    stalled = false;
    try {
      await load(true);
    } catch {
      stalled = true;
    } finally {
      loadingMore = false;
    }
  }

  async function showMore() {
    if (loadingMore) return;
    const next = visibleCount + VISIBLE_STEP;
    const q = search.trim();
    if (!q && !activeCategory && next > items.length && nextOffset < total) {
      await loadMore();
    }
    visibleCount =
      q || activeCategory
        ? next
        : Math.min(next, Math.max(items.length, visibleCount));
  }

  onMount(async () => {
    await retryInitial();
  });

  async function retryInitial() {
    loading = true;
    error = null;
    try {
      await load(false);
    } catch (e: any) {
      error = e.message;
    } finally {
      loading = false;
    }
  }

  async function loadCategory(id: string) {
    const cat = CATEGORIES.find((c) => c.id === id);
    if (!cat || cat.slugs.length === 0) return;
    const gen = ++categoryGen;
    categoryLoading = true;
    categoryError = null;
    categoryTruncated = false;
    categoryFailed = 0;
    try {
      const {
        items: list,
        total: categoryCount,
        truncated,
        failed,
      } = await getItemsByCategories(cat.slugs);
      if (gen === categoryGen) {
        categoryItems = list;
        categoryTotal = categoryCount;
        categoryTruncated = truncated;
        categoryFailed = failed;
      }
    } catch (e: any) {
      if (gen === categoryGen) {
        categoryItems = [];
        categoryTotal = 0;
        categoryTruncated = false;
        categoryFailed = 0;
        categoryError =
          e.message ||
          "Couldn't load this item category. Check your connection and try again.";
      }
    } finally {
      if (gen === categoryGen) categoryLoading = false;
    }
  }

  async function selectCategory(id: string) {
    activeCategory = activeCategory === id ? "" : id;
    if (!activeCategory) {
      categoryGen++;
      categoryItems = [];
      categoryTotal = 0;
      categoryTruncated = false;
      categoryFailed = 0;
      categoryError = null;
      categoryLoading = false;
      return;
    }
    await loadCategory(activeCategory);
  }

  onDestroy(() => {
    searchGen++;
    categoryGen++;
  });

  $effect(() => {
    const q = search.trim().toLowerCase();
    void searchAttempt;
    const gen = ++searchGen;
    if (!q) {
      searchResults = [];
      searchTotal = 0;
      searchTruncated = false;
      searchFailed = 0;
      searchLoading = false;
      searchError = null;
      return;
    }
    if (activeCategory) {
      // Filter the already-loaded category locally when a category is active.
      searchResults = [];
      searchTotal = 0;
      searchTruncated = false;
      searchFailed = 0;
      searchLoading = false;
      searchError = null;
      return;
    }
    searchLoading = true;
    searchError = null;
    searchTruncated = false;
    searchFailed = 0;
    const timer = setTimeout(async () => {
      try {
        const {
          items: results,
          totalMatches,
          truncated,
          failed,
        } = await searchItems(q);
        if (gen === searchGen) {
          searchResults = results;
          searchTotal = totalMatches;
          searchTruncated = truncated;
          searchFailed = failed;
          searchLoading = false;
        }
      } catch {
        if (gen === searchGen) {
          searchResults = [];
          searchTotal = 0;
          searchTruncated = false;
          searchFailed = 0;
          searchError =
            "Couldn't search items. Check your connection and try again.";
          searchLoading = false;
        }
      }
    }, 200);
    return () => clearTimeout(timer);
  });

  let filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    if (activeCategory) {
      return q
        ? categoryItems.filter((i) => matchesItemSearch(i, q))
        : categoryItems;
    }
    return q ? searchResults : items;
  });

  let visibleItems = $derived(filtered.slice(0, visibleCount));

  let hasFilter = $derived(Boolean(search.trim() || activeCategory));

  let countLabel = $derived.by(() => {
    const q = search.trim();
    if (activeCategory) {
      if (
        categoryLoading ||
        categoryError ||
        categoryFailed > 0 ||
        !categoryTotal
      )
        return "";
      if (categoryTruncated) {
        if (q) {
          return `${filtered.length} matches in first ${categoryItems.length} of ${categoryTotal}`;
        }
        return `First ${categoryItems.length} of ${categoryTotal} items`;
      }
      if (q) return `${filtered.length} of ${categoryTotal} items`;
      return `${categoryTotal} items`;
    }
    if (q) {
      if (searchLoading || searchError || searchFailed > 0) return "";
      if (!searchTotal) return "0 matches";
      if (searchTruncated) {
        return `First ${searchResults.length} of ${searchTotal} matches`;
      }
      return `${filtered.length} of ${searchTotal} matches`;
    }
    if (error) return "";
    if (!total) return "";
    return `${total} items`;
  });

  let canShowMore = $derived(
    visibleCount < filtered.length ||
      (!search.trim() && !activeCategory && nextOffset < total),
  );

  let paginationTotal = $derived(hasFilter ? filtered.length : total);
</script>

<div {...stylex.attrs(styles.filterSection)}>
  <div {...stylex.attrs(styles.searchRow)}>
    <div {...stylex.attrs(styles.searchWrap)}>
      <SearchInput
        bind:value={search}
        placeholder="Search all items..."
        sx={styles.searchInput}
      />
    </div>
    {#if countLabel}
      <span aria-live="polite" {...stylex.attrs(styles.countMeta)}>
        {countLabel}
      </span>
    {/if}
  </div>
  <div
    role="group"
    aria-label="Filter items by category"
    data-scroll-fade="x"
    {...stylex.attrs(styles.chipRow)}
  >
    {#each CATEGORIES as cat}
      <button
        type="button"
        aria-pressed={activeCategory === cat.id}
        onclick={() => selectCategory(cat.id)}
        {...stylex.attrs(
          styles.chip,
          activeCategory === cat.id && styles.chipActive,
        )}
      >
        {cat.label}
      </button>
    {/each}
  </div>
</div>

{#if activeCategory && !categoryLoading && !categoryError && categoryFailed > 0 && filtered.length > 0}
  <div role="status" {...stylex.attrs(styles.partialNotice)}>
    <span>
      {categoryFailed}
      {categoryFailed === 1 ? "item" : "items"} failed to load.
    </span>
    <button
      type="button"
      onclick={() => loadCategory(activeCategory)}
      {...stylex.attrs(styles.retryButton)}
    >
      Retry
    </button>
  </div>
{:else if !activeCategory && search.trim() && !searchLoading && !searchError && searchFailed > 0 && filtered.length > 0}
  <div role="status" {...stylex.attrs(styles.partialNotice)}>
    <span>
      {searchFailed}
      {searchFailed === 1 ? "item" : "items"} failed to load.
    </span>
    <button
      type="button"
      onclick={() => (searchAttempt += 1)}
      {...stylex.attrs(styles.retryButton)}
    >
      Retry
    </button>
  </div>
{/if}

{#if (loading && !activeCategory) || categoryLoading}
  <Skeleton rows={12} />
{:else if error && items.length === 0 && !activeCategory && !search.trim()}
  <EmptyState
    title="Failed to load items"
    subtitle={error}
    actionLabel="Try again"
    onaction={retryInitial}
  />
{:else if categoryError && activeCategory}
  <EmptyState
    title="Failed to load items"
    subtitle={categoryError}
    actionLabel="Try again"
    onaction={() => loadCategory(activeCategory)}
  />
{:else if search && !activeCategory && searchLoading}
  <div {...stylex.attrs(styles.loadingWrap)}>
    <Pokeball spinning sx={styles.pokeball} />
  </div>
{:else if searchError && !activeCategory}
  <EmptyState
    title="Failed to search items"
    subtitle={searchError}
    actionLabel="Try again"
    onaction={() => (searchAttempt += 1)}
  />
{:else if activeCategory && categoryFailed > 0 && filtered.length === 0}
  <EmptyState
    title="Some items failed to load"
    subtitle={`${categoryFailed} ${categoryFailed === 1 ? "item" : "items"} couldn't be loaded. Try again.`}
    actionLabel="Try again"
    onaction={() => loadCategory(activeCategory)}
  />
{:else if !activeCategory && search.trim() && searchFailed > 0 && filtered.length === 0}
  <EmptyState
    title="Some items failed to load"
    subtitle={`${searchFailed} ${searchFailed === 1 ? "item" : "items"} couldn't be loaded. Try again.`}
    actionLabel="Try again"
    onaction={() => (searchAttempt += 1)}
  />
{:else if filtered.length === 0 && !searchLoading && !categoryLoading}
  <EmptyState
    title="No items match"
    subtitle="Try a different search term or category."
  />
{:else}
  <div {...stylex.attrs(styles.grid)}>
    {#each visibleItems as item (item.id)}
      <div {...stylex.attrs(styles.card)}>
        {#if item.sprite}
          <img
            src={item.sprite}
            alt={item.name}
            loading="lazy"
            decoding="async"
            {...stylex.attrs(styles.sprite)}
          />
        {:else}
          <div {...stylex.attrs(styles.spritePlaceholder)}></div>
        {/if}
        <div {...stylex.attrs(styles.body)}>
          <div {...stylex.attrs(styles.name)}>
            {formatName(item.name)}
          </div>
          <div {...stylex.attrs(styles.meta)}>
            {item.category ? formatName(item.category) : "item"} · ₽{item.cost}
          </div>
          {#if item.effect}
            <p {...stylex.attrs(styles.effect)}>
              {item.effect}
            </p>
          {/if}
        </div>
      </div>
    {/each}
    {#if !search && !activeCategory && loadingMore}
      <Skeleton rows={6} tiles sx={styles.skeletonTile} />
    {/if}
  </div>

  <div {...stylex.attrs(styles.pagination)}>
    {#if !search.trim() && !activeCategory && stalled}
      <button
        type="button"
        onclick={loadMore}
        {...stylex.attrs(styles.retryButton)}
        >Couldn't load more items - retry</button
      >
    {:else if canShowMore}
      <button
        type="button"
        onclick={showMore}
        disabled={loadingMore}
        {...stylex.attrs(styles.showMoreBtn)}
      >
        {loadingMore ? "Loading…" : "Show 50 more"}
      </button>
    {/if}
    <span {...stylex.attrs(styles.paginationMeta)}>
      Showing {Math.min(visibleCount, filtered.length)} of {paginationTotal}
    </span>
  </div>
{/if}
