<script lang="ts">
  import { page } from "$app/state";
  import { getItemsList, getItemsByCategories, searchItems } from "#lib/api.js";
  import { formatName, type ItemSummary } from "#lib/pokemon-types.js";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import { onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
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
  let search = $state("");
  let activeCategory = $state("");
  let categoryItems = $state<ItemSummary[]>([]);
  let categoryLoading = $state(false);
  let categoryGen = 0;
  let searchResults = $state<ItemSummary[]>([]);
  let searchLoading = $state(false);
  let searchGen = 0;
  let stalled = $state(false);
  let visibleCount = $state(VISIBLE_STEP);

  let lastQ = "";
  $effect(() => {
    const q = page.url.searchParams.get("q") ?? "";
    if (q !== lastQ) {
      lastQ = q;
      if (q) search = q;
    }
  });

  // Reset pagination when the search or category changes.
  $effect(() => {
    const key = `${search}\u0000${activeCategory}`;
    if (key) visibleCount = VISIBLE_STEP;
  });

  async function load(append = false) {
    const data = await getItemsList({
      limit: PAGE_SIZE,
      offset: append ? nextOffset : 0,
    });
    items = append ? [...items, ...data.results] : data.results;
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

  async function selectCategory(id: string) {
    activeCategory = activeCategory === id ? "" : id;
    if (!activeCategory) {
      categoryItems = [];
      categoryLoading = false;
      return;
    }
    const cat = CATEGORIES.find((c) => c.id === activeCategory);
    if (!cat || cat.slugs.length === 0) return;
    const gen = ++categoryGen;
    categoryLoading = true;
    try {
      const list = await getItemsByCategories(cat.slugs);
      if (gen === categoryGen) {
        categoryItems = list;
      }
    } catch {
      if (gen === categoryGen) categoryItems = [];
    } finally {
      if (gen === categoryGen) categoryLoading = false;
    }
  }

  $effect(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      searchResults = [];
      searchLoading = false;
      return;
    }
    if (activeCategory) {
      // Filter the already-loaded category locally when a category is active.
      searchLoading = false;
      return;
    }
    const gen = ++searchGen;
    const timer = setTimeout(async () => {
      searchLoading = true;
      try {
        const results = await searchItems(q);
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

  let filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    if (activeCategory) {
      return q
        ? categoryItems.filter(
            (i) =>
              i.name.includes(q) ||
              formatName(i.name).toLowerCase().includes(q),
          )
        : categoryItems;
    }
    return q ? searchResults : items;
  });

  let visibleItems = $derived(filtered.slice(0, visibleCount));

  let hasFilter = $derived(Boolean(search.trim() || activeCategory));

  let countLabel = $derived.by(() => {
    if (!total) return "";
    if (hasFilter) return `${filtered.length} of ${total} items`;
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

{#if (loading && !activeCategory) || categoryLoading}
  <Skeleton rows={12} />
{:else if error && items.length === 0 && !activeCategory}
  <EmptyState
    title="Failed to load items"
    subtitle={error}
    actionLabel="Try again"
    onaction={retryInitial}
  />
{:else if search && !activeCategory && searchLoading}
  <div {...stylex.attrs(styles.loadingWrap)}>
    <Pokeball spinning sx={styles.pokeball} />
  </div>
{:else if filtered.length === 0}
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
        >Couldn't load more items — retry</button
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
