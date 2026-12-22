<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    getAllMoveNames,
    getMovesSlice,
    getMovesTotal,
    getMoveLearners,
    searchMoves,
    type Learner,
  } from "#lib/api.js";
  import {
    ALL_TYPES,
    formatName,
    spriteUrl,
    type MoveDetail,
  } from "#lib/pokemon-types.js";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import SearchInput from "#lib/components/SearchInput.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import LearnerList from "#lib/components/LearnerList.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { onDestroy, onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { pageUrlSync } from "#lib/url-state.js";
  import { styles } from "./MovesTab.styles";

  let moves = $state<MoveDetail[]>([]);
  let loading = $state(true);
  let loadingMore = $state(false);
  let error = $state<string | null>(null);
  let total = $state(0);
  let offset = $state(0);
  const PAGE = 300;
  const VISIBLE_STEP = 50;

  const sync = pageUrlSync("/reference");
  const initialQ = page.url.searchParams.get("q") ?? "";
  let lastQParam = initialQ;
  let search = $state(initialQ);
  let searchSyncReady = false;
  let searchResults = $state<MoveDetail[]>([]);
  let searchLoading = $state(false);
  let searchError = $state<string | null>(null);
  let searchTotal = $state(0);
  let searchTruncated = $state(false);
  let searchFailed = $state(0);
  let searchAttempt = $state(0);
  let searchGen = 0;
  let qSyncTimer: ReturnType<typeof setTimeout> | undefined;
  let typeFilter = $state("");
  let classFilter = $state("");
  let sortBy = $state<"name" | "power" | "accuracy" | "pp">("name");
  let stalled = $state(false);
  let visibleCount = $state(VISIBLE_STEP);

  let comboOpen = $state(false);
  let comboMoves = $state<string[]>([]);
  let comboInput = $state("");
  let allMoveNames = $state<{ name: string; id: number }[]>([]);
  let comboLearners = $state<Learner[]>([]);
  let comboLoading = $state(false);
  let comboError = $state(false);
  let comboGen = 0;

  const DAMAGE_CLASSES = ["physical", "special", "status"];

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

  // Reset pagination whenever the search/filter/sort input changes.
  $effect(() => {
    const key = `${search}\u0000${typeFilter}\u0000${classFilter}\u0000${sortBy}`;
    if (key) visibleCount = VISIBLE_STEP;
  });

  async function loadMore() {
    if (loadingMore) return;
    loadingMore = true;
    stalled = false;
    try {
      const {
        moves: slice,
        nextOffset,
        requested,
      } = await getMovesSlice(offset, PAGE);
      if (requested === 0) {
        total = offset;
        return;
      }
      if (slice.length === 0) {
        if (moves.length === 0) error = "Failed to load moves";
        else stalled = true;
        return;
      }
      const seen = new Set(moves.map((m) => m.name));
      moves = [...moves, ...slice.filter((m) => !seen.has(m.name))];
      offset = nextOffset;
    } catch (e: any) {
      if (moves.length === 0) error = e.message || "Failed to load moves";
      else stalled = true;
    } finally {
      loadingMore = false;
      loading = false;
    }
  }

  async function showMore() {
    if (loadingMore) return;
    const next = visibleCount + VISIBLE_STEP;
    const q = search.trim();
    // Keep loading slices until the current type/class filter can actually
    // fill the next page (or the whole move catalog has been scanned).
    let guard = 0;
    while (
      !q &&
      offset < total &&
      !stalled &&
      filtered.length < next &&
      guard < 10
    ) {
      guard++;
      const before = offset;
      await loadMore();
      if (offset === before) break;
    }
    visibleCount = q
      ? next
      : Math.min(next, Math.max(filtered.length, visibleCount));
  }

  onMount(async () => {
    getAllMoveNames()
      .then((list) => (allMoveNames = list))
      .catch(() => {});
    try {
      total = await getMovesTotal();
      await loadMore();
    } catch (e: any) {
      error = e.message;
      loading = false;
    }
  });

  function toggleComboMove(moveName: string) {
    if (comboMoves.includes(moveName)) {
      comboMoves = comboMoves.filter((m) => m !== moveName);
    } else if (comboMoves.length < 4) {
      comboMoves = [...comboMoves, moveName];
      comboOpen = true;
    }
    comboInput = "";
  }

  let comboSuggestions = $derived.by(() => {
    const raw = comboInput.trim().toLowerCase().replace(/\s+/g, " ");
    if (!raw || comboMoves.length >= 4) return [];
    const slug = raw.replace(/\s+/g, "-");
    return allMoveNames
      .filter(
        (m) =>
          !comboMoves.includes(m.name) &&
          (m.name.includes(slug) ||
            m.name.replace(/-/g, " ").includes(raw) ||
            formatName(m.name).toLowerCase().includes(raw)),
      )
      .slice(0, 8);
  });

  $effect(() => {
    const selected = [...comboMoves];
    if (selected.length === 0) {
      comboLearners = [];
      comboLoading = false;
      comboError = false;
      return;
    }
    const gen = ++comboGen;
    comboLoading = true;
    comboError = false;
    Promise.all(selected.map((m) => getMoveLearners(m)))
      .then((lists) => {
        if (gen !== comboGen) return;
        const firstMap = new Map(lists[0].map((p) => [p.id, p]));
        let sharedIds = new Set(firstMap.keys());
        for (let i = 1; i < lists.length; i++) {
          const nextIds = new Set(lists[i].map((p) => p.id));
          sharedIds = new Set([...sharedIds].filter((id) => nextIds.has(id)));
        }
        comboLearners = [...sharedIds]
          .map((id) => firstMap.get(id)!)
          .sort((a, b) => a.id - b.id);
      })
      .catch(() => {
        if (gen === comboGen) {
          comboError = true;
          comboLearners = [];
        }
      })
      .finally(() => {
        if (gen === comboGen) comboLoading = false;
      });
  });

  onDestroy(() => {
    searchGen++;
    comboGen++;
  });

  // Search across the entire PokeAPI move catalog when a query is entered.
  $effect(() => {
    const q = search.trim();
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
    searchLoading = true;
    searchError = null;
    searchTruncated = false;
    searchFailed = 0;
    const timer = setTimeout(async () => {
      try {
        const {
          moves: results,
          totalMatches,
          truncated,
          failed,
        } = await searchMoves(q);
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
            "Couldn't search moves. Check your connection and try again.";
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

  let visibleMoves = $derived(filtered.slice(0, visibleCount));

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

  let hasActiveFilters = $derived(
    Boolean(search.trim() || typeFilter || classFilter),
  );

  let allLoaded = $derived(offset >= total && !stalled);

  let countLabel = $derived.by(() => {
    if (search.trim()) {
      if (searchLoading || searchError || searchFailed > 0) return "";
      if (!searchTotal) return "0 matches";
      if (searchTruncated) {
        if (typeFilter || classFilter) {
          return `${filtered.length} matches in first ${searchResults.length} of ${searchTotal}`;
        }
        return `First ${searchResults.length} of ${searchTotal} matches`;
      }
      return `${filtered.length} of ${searchTotal} matches`;
    }
    if (error) return "";
    if (!total) return "";
    if (typeFilter || classFilter) {
      if (allLoaded) return `${filtered.length} of ${total} moves`;
      return `${filtered.length} matches in first ${moves.length} loaded`;
    }
    return `${total} moves`;
  });

  let canShowMore = $derived(
    visibleCount < filtered.length || (!search.trim() && !allLoaded),
  );

  function classStyle(damageClass: string) {
    if (damageClass === "physical") return styles.classPhysical;
    if (damageClass === "special") return styles.classSpecial;
    return styles.classStatus;
  }

  function classIcon(damageClass: string) {
    if (damageClass === "physical") return "physical" as const;
    if (damageClass === "special") return "special" as const;
    return "status" as const;
  }
</script>

{#snippet classBadge(m: MoveDetail)}
  <span {...stylex.attrs(styles.classBadge, classStyle(m.damage_class))}>
    <Icon name={classIcon(m.damage_class)} size="xs" />
    <span>{m.damage_class}</span>
  </span>
{/snippet}

{#snippet comboButton(m: MoveDetail)}
  {@const inCombo = comboMoves.includes(m.name)}
  <button
    type="button"
    onclick={() => toggleComboMove(m.name)}
    disabled={!inCombo && comboMoves.length >= 4}
    aria-pressed={inCombo}
    {...stylex.attrs(styles.cardComboBtn, inCombo && styles.cardComboBtnActive)}
  >
    {inCombo ? "✓ Combo" : "+ Combo"}
  </button>
{/snippet}

{#snippet moveActions(m: MoveDetail)}
  {#if m.learned_by_count != null && m.learned_by_count > 0}
    <LearnerList
      name={m.name}
      count={m.learned_by_count}
      label={(n) => `Learned by ${n}`}
      fetchNames={getMoveLearners}
    />
  {/if}
  {@render comboButton(m)}
{/snippet}

<div {...stylex.attrs(styles.filterSection)}>
  <div {...stylex.attrs(styles.filterBar)}>
    <div {...stylex.attrs(styles.searchWrap)}>
      <SearchInput
        bind:value={search}
        placeholder="Search all moves..."
        sx={styles.searchInput}
      />
    </div>
    <div {...stylex.attrs(styles.filterControls)}>
      <select
        data-branded
        bind:value={typeFilter}
        aria-label="Filter moves by type"
        {...stylex.attrs(styles.selectControl)}
      >
        <option value="">All types</option>
        {#each ALL_TYPES as t}
          <option
            value={t}
            disabled={!loading &&
              !searchLoading &&
              typeFilter !== t &&
              !possibleTypes.has(t)}
          >
            {formatName(t)}
          </option>
        {/each}
      </select>
      <select
        data-branded
        bind:value={classFilter}
        aria-label="Filter moves by damage class"
        {...stylex.attrs(styles.selectControl)}
      >
        <option value="">All classes</option>
        {#each DAMAGE_CLASSES as c}
          <option
            value={c}
            disabled={!loading &&
              !searchLoading &&
              classFilter !== c &&
              !possibleClasses.has(c)}
          >
            {formatName(c)}
          </option>
        {/each}
      </select>
      <select
        data-branded
        bind:value={sortBy}
        aria-label="Sort moves"
        {...stylex.attrs(styles.selectControl)}
      >
        <option value="name">Sort: Name A-Z</option>
        <option value="power">Sort: Power ↓</option>
        <option value="accuracy">Sort: Accuracy ↓</option>
        <option value="pp">Sort: PP ↓</option>
      </select>
    </div>
    {#if countLabel}
      <span aria-live="polite" {...stylex.attrs(styles.countMeta)}>
        {countLabel}
      </span>
    {/if}
  </div>

  <div {...stylex.attrs(styles.comboCallout)}>
    <div {...stylex.attrs(styles.comboCalloutCopy)}>
      <span {...stylex.attrs(styles.comboCalloutTitle)}>Move Combo</span>
      <span {...stylex.attrs(styles.comboCalloutDesc)}>
        Which Pokémon learn all of these? Pick up to 4 moves to find shared
        learners.
      </span>
    </div>
    <div {...stylex.attrs(styles.comboCalloutActions)}>
      {#if comboMoves.length > 0}
        <button
          type="button"
          onclick={() => (comboMoves = [])}
          {...stylex.attrs(styles.comboClearBtn)}
        >
          Clear
        </button>
      {/if}
      <button
        type="button"
        onclick={() => (comboOpen = !comboOpen)}
        aria-expanded={comboOpen}
        aria-controls="move-combo-panel"
        {...stylex.attrs(
          styles.comboToggleBtn,
          comboOpen && styles.comboToggleBtnActive,
        )}
      >
        {comboOpen
          ? "Hide finder"
          : comboMoves.length
            ? `Open finder (${comboMoves.length})`
            : "Open finder"}
      </button>
    </div>
  </div>

  {#if comboOpen}
    <div
      id="move-combo-panel"
      {...stylex.attrs(shared.panel, styles.comboPanel)}
    >
      <div {...stylex.attrs(styles.comboHead)}>
        <div {...stylex.attrs(styles.comboHeadCopy)}>
          <span {...stylex.attrs(styles.comboTitle)}>Move Combo Finder</span>
          <span {...stylex.attrs(styles.comboSubtitle)}>
            Learns all selected moves ({comboMoves.length}/4)
          </span>
        </div>
        <div {...stylex.attrs(styles.comboHeadActions)}>
          {#if comboMoves.length > 0}
            <button
              type="button"
              onclick={() => (comboMoves = [])}
              {...stylex.attrs(styles.comboClearBtn)}
            >
              Clear
            </button>
          {/if}
          <button
            type="button"
            onclick={() => (comboOpen = false)}
            aria-label="Hide Move Combo Finder"
            {...stylex.attrs(styles.comboCloseBtn)}
          >
            <Icon name="close" size="xs" />
          </button>
        </div>
      </div>

      <div {...stylex.attrs(styles.comboPickerRow)}>
        {#each comboMoves as cm}
          <button
            type="button"
            onclick={() => toggleComboMove(cm)}
            aria-label={`Remove ${formatName(cm)}`}
            {...stylex.attrs(styles.comboMoveChip)}
          >
            <span>{formatName(cm)}</span>
            <span aria-hidden="true">×</span>
          </button>
        {/each}
        {#if comboMoves.length < 4}
          <input
            type="search"
            bind:value={comboInput}
            placeholder="Add move (e.g. stealth rock, u-turn)..."
            aria-label="Add move to combo filter"
            {...stylex.attrs(styles.comboInput)}
          />
        {/if}
      </div>

      {#if comboSuggestions.length > 0}
        <div {...stylex.attrs(styles.comboSuggestions)}>
          {#each comboSuggestions as sg}
            <button
              type="button"
              onclick={() => toggleComboMove(sg.name)}
              {...stylex.attrs(styles.comboSuggestBtn)}
            >
              + {formatName(sg.name)}
            </button>
          {/each}
        </div>
      {/if}

      {#if comboMoves.length === 0}
        <p {...stylex.attrs(styles.comboHint)}>
          Pick 2–4 moves above or use "+ Combo" on any move row below.
        </p>
      {:else if comboLoading}
        <div {...stylex.attrs(styles.comboLoading)}>
          <Pokeball spinning sx={styles.pokeballSm} />
        </div>
      {:else if comboError}
        <p {...stylex.attrs(styles.comboHint)}>
          Couldn't load learners for all selected moves.
        </p>
      {:else}
        <div {...stylex.attrs(styles.comboResultMeta)}>
          {comboLearners.length} Pokémon learn {comboMoves
            .map(formatName)
            .join(" + ")}
          {#if comboMoves.length === 1}
            — add another move to intersect
          {/if}
        </div>
        {#if comboLearners.length === 0}
          <p {...stylex.attrs(styles.comboHint)}>
            No Pokémon learn all selected moves together.
          </p>
        {:else}
          <div {...stylex.attrs(styles.comboResultGrid)}>
            {#each comboLearners as p (p.id)}
              <a
                href={resolve(`pokemon/${p.name}`)}
                title="Open Pokémon (Shift+Click to inspect)"
                {...stylex.attrs(styles.comboLearnerLink)}
              >
                <PokemonImage
                  src={spriteUrl(p.id)}
                  id={p.id}
                  alt={p.name}
                  sx={styles.comboSprite}
                />
                <span {...stylex.attrs(styles.comboLearnerName)}>
                  {formatName(p.name)}
                </span>
              </a>
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</div>

{#if search.trim() && !searchLoading && !searchError && searchFailed > 0 && filtered.length > 0}
  <div role="status" {...stylex.attrs(styles.partialNotice)}>
    <span>
      {searchFailed}
      {searchFailed === 1 ? "move" : "moves"} failed to load.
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
{:else if search.trim() && searchError}
  <EmptyState
    title="Failed to search moves"
    subtitle={searchError}
    actionLabel="Try again"
    onaction={() => (searchAttempt += 1)}
  />
{:else if search.trim() && searchFailed > 0 && filtered.length === 0}
  <EmptyState
    title="Some moves failed to load"
    subtitle={`${searchFailed} ${searchFailed === 1 ? "move" : "moves"} couldn't be loaded. Try again.`}
    actionLabel="Try again"
    onaction={() => (searchAttempt += 1)}
  />
{:else if filtered.length === 0 && !searchLoading}
  <EmptyState title="No moves match" subtitle="Try different filters." />
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    tabindex="0"
    role="region"
    aria-label="Moves table"
    {...stylex.attrs(styles.tableFrame)}
  >
    <div role="table" aria-label="Moves">
      <div role="rowgroup" {...stylex.attrs(styles.headGroup)}>
        <div role="row" {...stylex.attrs(styles.headRow)}>
          <div role="columnheader" {...stylex.attrs(styles.headCell)}>Move</div>
          <div role="columnheader" {...stylex.attrs(styles.headCell)}>Type</div>
          <div role="columnheader" {...stylex.attrs(styles.headCell)}>
            Class
          </div>
          <div role="columnheader" {...stylex.attrs(styles.headCellNum)}>
            Power
          </div>
          <div role="columnheader" {...stylex.attrs(styles.headCellNum)}>
            Accuracy
          </div>
          <div role="columnheader" {...stylex.attrs(styles.headCellNum)}>
            PP
          </div>
          <div role="columnheader" {...stylex.attrs(styles.headCell)}>
            Effect
          </div>
          <div role="columnheader" {...stylex.attrs(styles.headCell)}>
            Actions
          </div>
        </div>
      </div>
      <div role="rowgroup">
        {#each visibleMoves as m, i (m.name)}
          <div
            role="row"
            data-defer={i >= 15 ? "row" : undefined}
            {...stylex.attrs(styles.row)}
          >
            <div role="cell" {...stylex.attrs(styles.moveCell)}>
              <span {...stylex.attrs(styles.moveName)}
                >{formatName(m.name)}</span
              >
            </div>
            <div role="cell" {...stylex.attrs(styles.typeCell)}>
              <TypeBadge type={m.type} size="xs" focusable={false} />
            </div>
            <div role="cell" {...stylex.attrs(styles.cell)}>
              {@render classBadge(m)}
            </div>
            <div role="cell" {...stylex.attrs(styles.numCell)}>
              {m.power ?? "—"}
            </div>
            <div role="cell" {...stylex.attrs(styles.numCell)}>
              {m.accuracy != null ? `${m.accuracy}%` : "—"}
            </div>
            <div role="cell" {...stylex.attrs(styles.numCell)}>
              {m.pp ?? "—"}
            </div>
            <div role="cell" {...stylex.attrs(styles.effectCell)}>
              {#if m.effect}
                <p {...stylex.attrs(styles.effect)}>{m.effect}</p>
              {:else}
                <span {...stylex.attrs(styles.effectMissing)}>—</span>
              {/if}
            </div>
            <div role="cell" {...stylex.attrs(styles.actionsCell)}>
              {@render moveActions(m)}
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>

  <div {...stylex.attrs(styles.mobileList)}>
    {#each visibleMoves as m (m.name)}
      <div {...stylex.attrs(styles.mobileCard)}>
        <div {...stylex.attrs(styles.mobileHead)}>
          <TypeBadge type={m.type} size="xs" focusable={false} />
          <span {...stylex.attrs(styles.mobileName)}>{formatName(m.name)}</span>
          <span {...stylex.attrs(styles.mobileClass)}>
            {@render classBadge(m)}
          </span>
        </div>
        <div {...stylex.attrs(styles.mobileStats)}>
          <span>
            <span {...stylex.attrs(styles.statLabel)}>Pow</span>
            <span {...stylex.attrs(styles.statValue)}>{m.power ?? "—"}</span>
          </span>
          <span>
            <span {...stylex.attrs(styles.statLabel)}>Acc</span>
            <span {...stylex.attrs(styles.statValue)}>
              {m.accuracy != null ? `${m.accuracy}%` : "—"}
            </span>
          </span>
          <span>
            <span {...stylex.attrs(styles.statLabel)}>PP</span>
            <span {...stylex.attrs(styles.statValue)}>{m.pp ?? "—"}</span>
          </span>
        </div>
        {#if m.effect}
          <p {...stylex.attrs(styles.mobileEffect)}>{m.effect}</p>
        {/if}
        <div {...stylex.attrs(styles.mobileActions)}>
          {@render moveActions(m)}
        </div>
      </div>
    {/each}
  </div>

  <div {...stylex.attrs(styles.pagination)}>
    {#if !search.trim() && stalled}
      <button
        type="button"
        onclick={loadMore}
        {...stylex.attrs(styles.retryButton)}
        >Couldn't load more moves — retry</button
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
      {#if hasActiveFilters}
        {#if search.trim() || allLoaded}
          Showing {Math.min(visibleCount, filtered.length)} of {filtered.length}
        {:else}
          Showing {Math.min(visibleCount, filtered.length)} matches · {moves.length}
          of {total} moves loaded
        {/if}
      {:else}
        Showing {Math.min(visibleCount, filtered.length)} of {total}
      {/if}
    </span>
  </div>
{/if}
