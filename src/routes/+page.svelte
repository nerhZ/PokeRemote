<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import { onMount, untrack } from "svelte";
  import {
    getAllPokemonSummaries,
    type CachedPokemonSummary,
  } from "#lib/api.js";
  import { gotoRandomPokemon } from "#lib/navigation.js";
  import { pageUrlSync } from "#lib/url-state.js";
  import { spriteMode } from "#lib/sprite-mode.svelte.js";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import {
    TYPE_COLORS,
    GEN_RANGES,
    GEN_COLORS,
    ALL_TYPES,
    TOTAL_SPECIES,
    formLabel,
    formatName,
    formatId,
    getGeneration,
    generationShortLabel,
    spriteUrl,
    tokenMatch,
    typeColor,
  } from "#lib/pokemon-types.js";
  import {
    getFavorites,
    toggleFavorite,
    getRecent,
    clearRecent,
    type FavEntry,
  } from "#lib/storage.js";
  import { shared } from "#lib/styles/shared.stylex.js";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import LoadProgress from "#lib/components/LoadProgress.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import FilterChip from "#lib/components/FilterChip.svelte";
  import Popover from "#lib/components/Popover.svelte";
  import QuickInspector from "#lib/components/QuickInspector.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { dynamic } from "../lib/styles/dynamic.stylex";
  import { styles } from "./home.styles";

  let allPokemon = $state<CachedPokemonSummary[]>([]);
  let loadProgress = $state({ done: 0, total: 0 });
  let loadPhase = $state<"idle" | "loading" | "ready" | "error">("idle");
  let error = $state<string | undefined>(undefined);
  let searchQuery = $state("");
  let activeTypes = $state<string[]>([]);
  let activeGens = $state<string[]>([]);
  let sortBy = $state("id-asc");
  let viewMode = $state<"grid" | "compact" | "table">("grid");
  let filtersOpen = $state(false);
  let favorites = $state<FavEntry[]>([]);
  let recent = $state<ReturnType<typeof getRecent>>([]);
  let showFavoritesOnly = $state(false);
  let special = $state<"legendary" | "mythical" | "">("");
  let expandedId = $state<number | null>(null);
  let inspectingName = $state<string | null>(null);

  const sync = pageUrlSync("/");

  onMount(() => {
    favorites = getFavorites();
    recent = getRecent();
    filtersOpen = matchMedia("(min-width: 1280px)").matches;
    loadPhase = "loading";

    let cancelled = false;
    getAllPokemonSummaries((done, total) => {
      if (!cancelled) loadProgress = { done, total };
    })
      .then(({ data }) => {
        if (cancelled) return;
        allPokemon = data;
        loadPhase = "ready";
      })
      .catch((e: any) => {
        if (cancelled) return;
        error = e.message || "Failed to load Pokémon";
        loadPhase = "error";
      });

    return () => {
      cancelled = true;
    };
  });

  const isHome = $derived(page.url.pathname === resolve("/"));
  $effect(() => {
    if (!isHome) return;
    if (untrack(() => page.url.searchParams.get("type"))) return;
    if (untrack(() => page.url.searchParams.get("gen"))) return;
    if (untrack(() => page.url.searchParams.get("special"))) return;
    const sq = untrack(() => searchQuery);
    const sf = untrack(() => showFavoritesOnly);
    if (sq || sf) {
      searchQuery = "";
      showFavoritesOnly = false;
    }
    if (untrack(() => activeGens.length > 0)) activeGens = [];
    if (untrack(() => special)) special = "";
  });

  let lastTypeParam = "";
  $effect(() => {
    const typeParam = page.url.searchParams.get("type") ?? "";
    if (typeParam === lastTypeParam) return;
    lastTypeParam = typeParam;
    activeTypes = typeParam
      ? typeParam.split(",").filter((t) => ALL_TYPES.includes(t))
      : [];
  });

  let lastGenParam = "";
  $effect(() => {
    const genParam = page.url.searchParams.get("gen") ?? "";
    if (genParam === lastGenParam) return;
    lastGenParam = genParam;
    activeGens = genParam
      ? genParam
          .split(",")
          .map((g) =>
            GEN_RANGES.find((r) => generationShortLabel(r.label) === g),
          )
          .filter((r): r is (typeof GEN_RANGES)[number] => !!r)
          .map((r) => r.label)
      : [];
  });

  function setTypes(next: string[]) {
    activeTypes = next;
    lastTypeParam = next.join(",");
    const params = new URLSearchParams();
    if (next.length) params.set("type", next.join(","));
    else sync.clearPageState();
    sync.pushMerged(params, next.length ? [] : ["type"]);
  }

  function setGens(next: string[]) {
    activeGens = next;
    lastGenParam = next.map(generationShortLabel).join(",");
    const params = new URLSearchParams();
    if (next.length)
      params.set("gen", next.map(generationShortLabel).join(","));
    else sync.clearPageState();
    sync.pushMerged(params, next.length ? [] : ["gen"]);
  }

  function setSpecial(next: "legendary" | "mythical" | "") {
    special = next;
    const params = new URLSearchParams();
    if (next) params.set("special", next);
    else sync.clearPageState();
    sync.pushMerged(params, next ? [] : ["special"]);
  }

  let lastSpecialParam = "";
  $effect(() => {
    const spParam = page.url.searchParams.get("special") ?? "";
    if (spParam === lastSpecialParam) return;
    lastSpecialParam = spParam;
    special = spParam === "legendary" || spParam === "mythical" ? spParam : "";
  });

  function toggleType(t: string) {
    const sel = activeTypes.includes(t);
    setTypes(sel ? activeTypes.filter((x) => x !== t) : [...activeTypes, t]);
  }

  function toggleForms(e: MouseEvent, id: number) {
    e.preventDefault();
    e.stopPropagation();
    expandedId = expandedId === id ? null : id;
  }

  function onFav(e: MouseEvent, p: CachedPokemonSummary) {
    e.preventDefault();
    e.stopPropagation();
    favorites = toggleFavorite({
      id: p.id,
      name: p.name,
      image: p.image,
      types: p.types,
    });
  }

  function onDock(e: MouseEvent, p: CachedPokemonSummary) {
    e.preventDefault();
    e.stopPropagation();
    teamDock.toggle({ id: p.id, name: p.name, types: p.types });
  }

  function onInspect(e: MouseEvent, name: string) {
    e.preventDefault();
    e.stopPropagation();
    inspectingName = name;
  }

  function applyFilters(
    list: CachedPokemonSummary[],
    opts: {
      types?: string[];
      gens?: string[];
      search?: string;
      favs?: boolean;
      special?: "legendary" | "mythical" | "";
    },
  ): CachedPokemonSummary[] {
    const { types, gens, search, favs, special: sp } = opts;
    let result = list;
    if (favs) {
      const favIds = new Set(favorites.map((f) => f.id));
      result = result.filter((p) => favIds.has(p.id));
    }
    if (sp === "legendary") {
      result = result.filter((p) => p.is_legendary);
    } else if (sp === "mythical") {
      result = result.filter((p) => p.is_mythical);
    }
    if (types && types.length > 0) {
      result = result.filter((p) => types.every((t) => p.types.includes(t)));
    }
    if (gens && gens.length > 0) {
      result = result.filter((p) => gens.includes(p.gen));
    }
    if (search) {
      result = result.filter((p) =>
        tokenMatch(
          search,
          p.name,
          p.id,
          (p.forms || []).map((f) => f.name),
        ),
      );
    }
    return result;
  }

  let possibleTypes = $derived.by(() => {
    const avail = new Set<string>();
    for (const p of applyFilters(allPokemon, {
      types: activeTypes,
      gens: activeGens,
      search: searchQuery,
      favs: showFavoritesOnly,
      special,
    })) {
      for (const t of p.types ?? []) avail.add(t);
    }
    return avail;
  });

  let possibleGens = $derived.by(() => {
    const avail = new Set<string>();
    for (const p of applyFilters(allPokemon, {
      types: activeTypes,
      search: searchQuery,
      favs: showFavoritesOnly,
      special,
    })) {
      avail.add(p.gen);
    }
    return avail;
  });

  let typeCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    if (loadPhase !== "ready") return counts;
    for (const t of ALL_TYPES) {
      counts[t] = applyFilters(allPokemon, {
        types: activeTypes.includes(t) ? activeTypes : [...activeTypes, t],
        gens: activeGens,
        search: searchQuery,
        favs: showFavoritesOnly,
        special,
      }).length;
    }
    return counts;
  });

  let genCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    if (loadPhase !== "ready") return counts;
    for (const gen of GEN_RANGES) {
      counts[gen.label] = applyFilters(allPokemon, {
        types: activeTypes,
        gens: [gen.label],
        search: searchQuery,
        favs: showFavoritesOnly,
        special,
      }).length;
    }
    return counts;
  });

  let specialCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    if (loadPhase !== "ready") return counts;
    for (const s of ["legendary", "mythical"] as const) {
      counts[s] = applyFilters(allPokemon, {
        types: activeTypes,
        gens: activeGens,
        search: searchQuery,
        favs: showFavoritesOnly,
        special: s,
      }).length;
    }
    return counts;
  });

  function statAt(p: CachedPokemonSummary, idx: number): number {
    return p.stats?.[idx] ?? 0;
  }

  let filtered = $derived.by(() => {
    const result = applyFilters(allPokemon, {
      types: activeTypes,
      gens: activeGens,
      search: searchQuery,
      favs: showFavoritesOnly,
      special,
    });
    const sorted = [...result];
    if (sortBy === "id-asc") sorted.sort((a, b) => a.id - b.id);
    else if (sortBy === "id-desc") sorted.sort((a, b) => b.id - a.id);
    else if (sortBy === "name-asc")
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === "name-desc")
      sorted.sort((a, b) => b.name.localeCompare(a.name));
    else if (sortBy === "bst-desc")
      sorted.sort((a, b) => (b.bst ?? 0) - (a.bst ?? 0) || a.id - b.id);
    else if (sortBy === "bst-asc")
      sorted.sort((a, b) => (a.bst ?? 0) - (b.bst ?? 0) || a.id - b.id);
    else if (sortBy === "hp-desc")
      sorted.sort((a, b) => statAt(b, 0) - statAt(a, 0) || a.id - b.id);
    else if (sortBy === "atk-desc")
      sorted.sort((a, b) => statAt(b, 1) - statAt(a, 1) || a.id - b.id);
    else if (sortBy === "def-desc")
      sorted.sort((a, b) => statAt(b, 2) - statAt(a, 2) || a.id - b.id);
    else if (sortBy === "spa-desc")
      sorted.sort((a, b) => statAt(b, 3) - statAt(a, 3) || a.id - b.id);
    else if (sortBy === "spd-desc")
      sorted.sort((a, b) => statAt(b, 4) - statAt(a, 4) || a.id - b.id);
    else if (sortBy === "spe-desc")
      sorted.sort((a, b) => statAt(b, 5) - statAt(a, 5) || a.id - b.id);
    return sorted;
  });

  let activeFilterCount = $derived(
    activeTypes.length +
      activeGens.length +
      (special ? 1 : 0) +
      (showFavoritesOnly ? 1 : 0),
  );

  let canReset = $derived(searchQuery !== "" || activeFilterCount > 0);

  function resetFilters() {
    searchQuery = "";
    showFavoritesOnly = false;
    activeTypes = [];
    activeGens = [];
    special = "";
    lastTypeParam = "";
    lastGenParam = "";
    lastSpecialParam = "";
    sync.clearPageState();
    sync.push(new URLSearchParams());
  }

  function statHeatColor(val: number): string {
    if (val >= 120) return "#22c55e";
    if (val >= 90) return "#84cc16";
    if (val >= 65) return "#f59e0b";
    return "#ef4444";
  }
</script>

<div {...stylex.attrs(styles.root)}>
  <div {...stylex.attrs(styles.container)}>
    <!-- Compact Hardware Command Bar -->
    <div {...stylex.attrs(styles.commandBar)}>
      <div {...stylex.attrs(styles.telemetry)}>
        <span {...stylex.attrs(styles.led)}></span>
        <span
          >DEX // {filtered.length}/{allPokemon.length || TOTAL_SPECIES}</span
        >
      </div>

      <div {...stylex.attrs(styles.searchWrap)}>
        <div {...stylex.attrs(styles.searchIconWrap)}>
          <Icon name="search" size="xs" />
        </div>
        <input
          data-global-search
          type="search"
          placeholder="Search Pokémon name, form, or #..."
          aria-label="Search Pokémon by name or number"
          bind:value={searchQuery}
          {...stylex.attrs(styles.searchInput)}
        />
      </div>

      <div {...stylex.attrs(styles.controlsGroup)}>
        <button
          type="button"
          onclick={() => (filtersOpen = !filtersOpen)}
          {...stylex.attrs(
            styles.controlBtn,
            filtersOpen && styles.controlBtnActive,
          )}
        >
          <Icon name="sidebar" size="xs" />
          <span>Filters</span>
          {#if activeFilterCount > 0}
            <span {...stylex.attrs(styles.filterBadgeCount)}
              >{activeFilterCount}</span
            >
          {/if}
        </button>

        <button
          type="button"
          onclick={() => (showFavoritesOnly = !showFavoritesOnly)}
          {...stylex.attrs(
            styles.controlBtn,
            showFavoritesOnly && styles.favActiveBtn,
          )}
        >
          <Icon name={showFavoritesOnly ? "star-filled" : "star"} size="xs" />
          <span>{favorites.length || ""}</span>
        </button>

        <select
          bind:value={sortBy}
          aria-label="Sort Pokémon"
          {...stylex.attrs(styles.sortSelect)}
        >
          <option value="id-asc">Dex # ↑</option>
          <option value="id-desc">Dex # ↓</option>
          <option value="name-asc">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="bst-desc">BST ↓</option>
          <option value="bst-asc">BST ↑</option>
          <option value="hp-desc">HP ↓</option>
          <option value="atk-desc">Attack ↓</option>
          <option value="def-desc">Defense ↓</option>
          <option value="spa-desc">Sp. Atk ↓</option>
          <option value="spd-desc">Sp. Def ↓</option>
          <option value="spe-desc">Speed ↓</option>
        </select>

        <div
          {...stylex.attrs(styles.viewSwitcher)}
          role="group"
          aria-label="View mode"
        >
          <button
            type="button"
            onclick={() => (viewMode = "grid")}
            title="Card grid"
            aria-label="Card grid"
            {...stylex.attrs(
              styles.viewBtn,
              viewMode === "grid" && styles.viewBtnActive,
            )}
          >
            <Icon name="layout-grid" size="xs" />
          </button>
          <button
            type="button"
            onclick={() => (viewMode = "compact")}
            title="Compact grid"
            aria-label="Compact grid"
            {...stylex.attrs(
              styles.viewBtn,
              viewMode === "compact" && styles.viewBtnActive,
            )}
          >
            <Icon name="grid" size="xs" />
          </button>
          <button
            type="button"
            onclick={() => (viewMode = "table")}
            title="Stats table"
            aria-label="Stats table"
            {...stylex.attrs(
              styles.viewBtn,
              viewMode === "table" && styles.viewBtnActive,
            )}
          >
            <Icon name="table" size="xs" />
          </button>
        </div>

        <button
          type="button"
          onclick={gotoRandomPokemon}
          title="Random Pokémon (R)"
          aria-label="Random Pokémon"
          {...stylex.attrs(styles.controlBtn)}
        >
          <Icon name="shuffle" size="xs" />
        </button>
      </div>
    </div>

    {#if recent.length > 0 && !showFavoritesOnly}
      <div {...stylex.attrs(styles.recentSection)}>
        <span {...stylex.attrs(styles.recentTitle)}>Recent</span>
        <div {...stylex.attrs(styles.recentRow)}>
          {#each recent as r}
            <a
              href={resolve(`pokemon/${r.name}`)}
              {...stylex.attrs(styles.recentCard)}
            >
              <PokemonImage
                src={r.image}
                id={r.id}
                alt={r.name}
                sx={styles.recentImage}
              />
              <span {...stylex.attrs(styles.recentName)}
                >{formatName(r.name)}</span
              >
            </a>
          {/each}
        </div>
        <button
          type="button"
          onclick={() => (recent = clearRecent())}
          {...stylex.attrs(styles.recentClear)}>Clear</button
        >
      </div>
    {/if}

    <div {...stylex.attrs(styles.workspace)}>
      <!-- Collapsible Left Filter Sidebar -->
      <aside
        aria-label="Pokédex filters"
        {...stylex.attrs(
          styles.filterSidebar,
          !filtersOpen && styles.filterSidebarHidden,
        )}
      >
        <div {...stylex.attrs(styles.filterHeader)}>
          <span {...stylex.attrs(styles.filterHeaderTitle)}>Filters</span>
          <button
            type="button"
            onclick={resetFilters}
            disabled={!canReset}
            {...stylex.attrs(styles.resetFilters)}>Reset all</button
          >
        </div>

        <div {...stylex.attrs(styles.filterGroup)}>
          <span {...stylex.attrs(styles.filterGroupLabel)}>Types · AND</span>
          <div {...stylex.attrs(styles.chipRow)}>
            <FilterChip
              label="All"
              active={activeTypes.length === 0}
              variant="inverted"
              onclick={() => setTypes([])}
            />
            {#each ALL_TYPES as t}
              <FilterChip
                label={t}
                active={activeTypes.includes(t)}
                variant="color"
                color={TYPE_COLORS[t]}
                count={typeCounts[t]}
                disabled={loadPhase === "ready" &&
                  !activeTypes.includes(t) &&
                  !possibleTypes.has(t)}
                onclick={() => toggleType(t)}
              />
            {/each}
          </div>
        </div>

        <div {...stylex.attrs(styles.filterGroup)}>
          <span {...stylex.attrs(styles.filterGroupLabel)}>Generation · OR</span
          >
          <div {...stylex.attrs(styles.chipRow)}>
            <FilterChip
              label="All"
              active={activeGens.length === 0}
              variant="inverted"
              onclick={() => setGens([])}
            />
            {#each GEN_RANGES as gen}
              {@const label = gen.label}
              <FilterChip
                label={generationShortLabel(label)}
                active={activeGens.includes(label)}
                variant="color"
                color={GEN_COLORS[generationShortLabel(label)]}
                count={genCounts[label]}
                disabled={loadPhase === "ready" &&
                  !activeGens.includes(label) &&
                  !possibleGens.has(label)}
                onclick={() => {
                  setGens(
                    activeGens.includes(label)
                      ? activeGens.filter((x) => x !== label)
                      : [...activeGens, label],
                  );
                }}
              />
            {/each}
          </div>
        </div>

        <div {...stylex.attrs(styles.filterGroup)}>
          <span {...stylex.attrs(styles.filterGroupLabel)}>Tier</span>
          <div {...stylex.attrs(styles.chipRow)}>
            <FilterChip
              label="All"
              active={special === ""}
              variant="inverted"
              onclick={() => setSpecial("")}
            />
            <FilterChip
              label="Legendary"
              active={special === "legendary"}
              variant="legendary"
              count={specialCounts["legendary"]}
              disabled={loadPhase === "ready" &&
                (specialCounts["legendary"] ?? 0) === 0}
              onclick={() =>
                setSpecial(special === "legendary" ? "" : "legendary")}
            />
            <FilterChip
              label="Mythical"
              active={special === "mythical"}
              variant="mythical"
              count={specialCounts["mythical"]}
              disabled={loadPhase === "ready" &&
                (specialCounts["mythical"] ?? 0) === 0}
              onclick={() =>
                setSpecial(special === "mythical" ? "" : "mythical")}
            />
          </div>
        </div>
      </aside>

      <!-- Main Pokédex Content Area -->
      <div {...stylex.attrs(styles.contentArea)}>
        {#if loadPhase === "loading"}
          <LoadProgress
            done={loadProgress.done}
            total={loadProgress.total}
            noun="species"
          >
            <p {...stylex.attrs(styles.loadingText)}>Loading Pokédex...</p>
          </LoadProgress>
        {:else if loadPhase === "error"}
          <EmptyState
            title="Failed to load Pokémon"
            subtitle={error}
            actionLabel="Try again"
            onaction={() => window.location.reload()}
          />
        {:else if filtered.length === 0}
          <EmptyState
            title="No Pokémon found"
            subtitle="Try adjusting your search, type, generation, or favorites filter."
            actionLabel="Reset filters"
            onaction={resetFilters}
          />
        {:else if viewMode === "table"}
          <div {...stylex.attrs(styles.tableWrap)}>
            <table {...stylex.attrs(styles.table)}>
              <thead>
                <tr>
                  <th {...stylex.attrs(styles.th)}>
                    <button
                      type="button"
                      onclick={() =>
                        (sortBy = sortBy === "id-asc" ? "id-desc" : "id-asc")}
                      {...stylex.attrs(styles.thBtn)}>#</button
                    >
                  </th>
                  <th {...stylex.attrs(styles.th)}>
                    <button
                      type="button"
                      onclick={() =>
                        (sortBy =
                          sortBy === "name-asc" ? "name-desc" : "name-asc")}
                      {...stylex.attrs(styles.thBtn)}>Pokémon</button
                    >
                  </th>
                  <th {...stylex.attrs(styles.th)}>Types</th>
                  {#each [{ label: "HP", key: "hp-desc" }, { label: "ATK", key: "atk-desc" }, { label: "DEF", key: "def-desc" }, { label: "SPA", key: "spa-desc" }, { label: "SPD", key: "spd-desc" }, { label: "SPE", key: "spe-desc" }, { label: "BST", key: "bst-desc" }] as col}
                    <th {...stylex.attrs(styles.th, styles.thNum)}>
                      <button
                        type="button"
                        onclick={() => (sortBy = col.key)}
                        {...stylex.attrs(styles.thBtn)}>{col.label}</button
                      >
                    </th>
                  {/each}
                  <th {...stylex.attrs(styles.th, styles.thNum)}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {#each filtered as p (p.id)}
                  {@const inDock = teamDock.has(p.id)}
                  <tr {...stylex.attrs(styles.tr)}>
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {formatId(p.id)}
                    </td>
                    <td {...stylex.attrs(styles.td)}>
                      <a
                        href={resolve(`pokemon/${p.name}`)}
                        {...stylex.attrs(styles.tablePokeLink)}
                      >
                        <PokemonImage
                          src={spriteUrl(p.id)}
                          id={p.id}
                          alt={p.name}
                          sx={styles.tableSprite}
                        />
                        <span>{formatName(p.name)}</span>
                      </a>
                    </td>
                    <td {...stylex.attrs(styles.td)}>
                      <div {...stylex.attrs(styles.typeRow)}>
                        {#each p.types as t}
                          <TypeBadge type={t} size="xs" link={false} />
                        {/each}
                      </div>
                    </td>
                    {#each [0, 1, 2, 3, 4, 5] as si}
                      {@const val = statAt(p, si)}
                      <td
                        {...stylex.attrs(
                          styles.td,
                          styles.tdMono,
                          dynamic.color(statHeatColor(val)),
                        )}>{val}</td
                      >
                    {/each}
                    <td {...stylex.attrs(styles.td, styles.tdBst)}>{p.bst}</td>
                    <td {...stylex.attrs(styles.td)}>
                      <div {...stylex.attrs(styles.tableActions)}>
                        <button
                          type="button"
                          onclick={(e) => onInspect(e, p.name)}
                          title="Quick inspect"
                          aria-label={`Quick inspect ${formatName(p.name)}`}
                          {...stylex.attrs(styles.cardIconBtn)}
                        >
                          <Icon name="eye" size="xs" />
                        </button>
                        <button
                          type="button"
                          onclick={(e) => onDock(e, p)}
                          title={inDock
                            ? "Remove from Team Dock"
                            : "Add to Team Dock"}
                          aria-label={inDock
                            ? "Remove from Team Dock"
                            : "Add to Team Dock"}
                          {...stylex.attrs(
                            styles.cardIconBtn,
                            inDock && styles.dockActive,
                          )}
                        >
                          <Icon name={inDock ? "check" : "plus"} size="xs" />
                        </button>
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <div
            {...stylex.attrs(
              styles.grid,
              viewMode === "compact" && styles.gridCompact,
            )}
          >
            {#each filtered as p, i (p.id)}
              {@const primaryColor = typeColor(p.types)}
              {@const fav = favorites.some((f) => f.id === p.id)}
              {@const inDock = teamDock.has(p.id)}
              {@const forms = p.forms || []}
              {@const hasForms = (p.form_count ?? forms.length) > 1}
              <Popover
                open={hasForms && expandedId === p.id}
                onClose={() => (expandedId = null)}
                panelSx={styles.formsPanel}
              >
                {#snippet trigger()}
                  <a
                    href={resolve(`pokemon/${p.name}`)}
                    {...stylex.attrs(
                      shared.pokeCard,
                      shared.cardEnter,
                      stylex.defaultMarker(),
                      dynamic.animationDelay(`${Math.min(i, 12) * 25}ms`),
                    )}
                  >
                    <div
                      {...stylex.attrs(
                        styles.cardImageWrap,
                        viewMode === "compact" && styles.cardImageWrapCompact,
                      )}
                    >
                      <div
                        {...stylex.attrs(
                          styles.cardGlow,
                          dynamic.background(
                            `radial-gradient(circle at 50% 68%, ${primaryColor}22 0%, transparent 65%)`,
                          ),
                        )}
                      ></div>
                      <PokemonImage
                        src={p.image}
                        id={p.id}
                        alt={p.name}
                        sx={[
                          styles.cardImage,
                          spriteMode.active
                            ? styles.cardImageActive
                            : styles.cardImageFit,
                        ]}
                      />
                      <span
                        {...stylex.attrs(
                          styles.idBadge,
                          dynamic.color(primaryColor),
                        )}>{formatId(p.id)}</span
                      >
                      <div {...stylex.attrs(styles.cardActionCol)}>
                        <button
                          type="button"
                          onclick={(e) => onFav(e, p)}
                          {...stylex.attrs(
                            styles.cardIconBtn,
                            fav && styles.favActive,
                          )}
                          aria-label={fav ? "Remove favorite" : "Add favorite"}
                          title={fav ? "Remove favorite" : "Add favorite"}
                        >
                          <Icon name={fav ? "star-filled" : "star"} size="xs" />
                        </button>
                        <button
                          type="button"
                          onclick={(e) => onInspect(e, p.name)}
                          {...stylex.attrs(styles.cardIconBtn)}
                          aria-label={`Quick inspect ${formatName(p.name)}`}
                          title="Quick inspect"
                        >
                          <Icon name="eye" size="xs" />
                        </button>
                        <button
                          type="button"
                          onclick={(e) => onDock(e, p)}
                          {...stylex.attrs(
                            styles.cardIconBtn,
                            inDock && styles.dockActive,
                          )}
                          aria-label={inDock
                            ? "Remove from Team Dock"
                            : "Add to Team Dock"}
                          title={inDock
                            ? "Remove from Team Dock"
                            : "Add to Team Dock"}
                        >
                          <Icon name={inDock ? "check" : "plus"} size="xs" />
                        </button>
                      </div>
                      {#if p.is_legendary}
                        <span
                          {...stylex.attrs(
                            styles.specialPip,
                            shared.legendaryBadge,
                          )}>LEG</span
                        >
                      {:else if p.is_mythical}
                        <span
                          {...stylex.attrs(
                            styles.specialPip,
                            shared.mythicalBadge,
                          )}>MYTH</span
                        >
                      {/if}
                      {#if hasForms}
                        <button
                          type="button"
                          onclick={(e) => toggleForms(e, p.id)}
                          {...stylex.attrs(styles.formsBtn)}
                          >{forms.length} forms {expandedId === p.id
                            ? "▴"
                            : "▾"}</button
                        >
                      {/if}
                    </div>
                    <div
                      {...stylex.attrs(
                        styles.cardBody,
                        viewMode === "compact" && styles.cardBodyCompact,
                      )}
                    >
                      <div {...stylex.attrs(styles.cardHeadRow)}>
                        <h3 {...stylex.attrs(styles.cardName)}>
                          {formatName(p.name)}
                        </h3>
                        {#if p.bst}
                          <span {...stylex.attrs(styles.bstLabel)}>{p.bst}</span
                          >
                        {/if}
                      </div>
                      <div {...stylex.attrs(styles.typeRow)}>
                        {#each p.types || [] as type}
                          <TypeBadge
                            {type}
                            size="xs"
                            focusable={false}
                            link={false}
                          />
                        {/each}
                        <span
                          {...stylex.attrs(
                            shared.grow,
                            styles.genBadge,
                            dynamic.background(`${primaryColor}2b`),
                          )}>{generationShortLabel(getGeneration(p.id))}</span
                        >
                      </div>
                    </div>
                    <div
                      {...stylex.attrs(
                        shared.typeEdge,
                        dynamic.background(
                          `linear-gradient(90deg, ${primaryColor}, ${TYPE_COLORS[p.types?.[1]] || primaryColor})`,
                        ),
                      )}
                    ></div>
                  </a>
                {/snippet}
                {#snippet panel()}
                  {#each forms as form}
                    <a
                      href={resolve(`pokemon/${form.name}`)}
                      {...stylex.attrs(styles.formLink)}
                    >
                      <PokemonImage
                        src={form.image}
                        id={form.id}
                        alt={form.name}
                        sx={styles.formImage}
                      />
                      <div {...stylex.attrs(styles.formBody)}>
                        <div {...stylex.attrs(styles.formName)}>
                          {formLabel(form.name, p.name)}
                        </div>
                        <div {...stylex.attrs(styles.formMeta)}>
                          {formatId(form.id)}{form.is_default
                            ? " · default"
                            : ""}
                        </div>
                      </div>
                    </a>
                  {/each}
                {/snippet}
              </Popover>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>

  <QuickInspector
    name={inspectingName}
    onClose={() => (inspectingName = null)}
  />
</div>
