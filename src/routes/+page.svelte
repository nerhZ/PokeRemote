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
  import { quickInspector } from "#lib/inspector.svelte.js";
  import {
    armPokemonTransition,
    viewTransitionNameForPokemon,
  } from "#lib/view-transition.js";
  import {
    TYPE_COLORS,
    TYPE_CHART,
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
    typeTextForColor,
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
  import Icon from "#lib/components/Icon.svelte";
  import { dynamic } from "../lib/styles/dynamic.stylex";
  import { tokens } from "../lib/styles/tokens.stylex";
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
  type SpecialFilter = "" | "legendary" | "mythical" | "non-legendary";

  const STAT_ROLES = [
    {
      id: "fast",
      label: "Fast",
      title: "Base Speed ≥ 110",
      test: (p: CachedPokemonSummary) => statAt(p, 5) >= 110,
    },
    {
      id: "bulky",
      label: "Bulky",
      title: "HP + Def + SpD ≥ 280",
      test: (p: CachedPokemonSummary) =>
        statAt(p, 0) + statAt(p, 2) + statAt(p, 4) >= 280,
    },
    {
      id: "physical",
      label: "Physical",
      title: "Base Attack ≥ 115",
      test: (p: CachedPokemonSummary) => statAt(p, 1) >= 115,
    },
    {
      id: "special",
      label: "Special",
      title: "Base Sp. Atk ≥ 115",
      test: (p: CachedPokemonSummary) => statAt(p, 3) >= 115,
    },
    {
      id: "high-bst",
      label: "BST 500+",
      title: "Base Stat Total ≥ 500",
      test: (p: CachedPokemonSummary) => (p.bst ?? 0) >= 500,
    },
  ] as const;

  type RoleId = (typeof STAT_ROLES)[number]["id"];
  const ROLE_BY_ID = Object.fromEntries(
    STAT_ROLES.map((r) => [r.id, r]),
  ) as Record<RoleId, (typeof STAT_ROLES)[number]>;

  let showFavoritesOnly = $state(false);
  let special = $state<SpecialFilter>("");
  let activeResists = $state<string[]>([]);
  let activeRoles = $state<RoleId[]>([]);
  let expandedId = $state<number | null>(null);

  const sync = pageUrlSync("/");

  onMount(() => {
    favorites = getFavorites();
    recent = getRecent();
    filtersOpen = matchMedia("(min-width: 1440px)").matches;
    loadPhase = "loading";

    // The global app-bar search streams into the Pokédex filter without a
    // navigation, so typing keeps focus in the header.
    function onGlobalSearch(e: Event) {
      const q = (e as CustomEvent<string>).detail ?? "";
      lastQParam = q;
      searchQuery = q;
    }
    window.addEventListener("pokeremote:global-search", onGlobalSearch);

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
      window.removeEventListener("pokeremote:global-search", onGlobalSearch);
    };
  });

  const isHome = $derived(page.url.pathname === resolve("/"));
  $effect(() => {
    if (!isHome) return;
    if (untrack(() => page.url.searchParams.get("type"))) return;
    if (untrack(() => page.url.searchParams.get("resists"))) return;
    if (untrack(() => page.url.searchParams.get("role"))) return;
    if (untrack(() => page.url.searchParams.get("gen"))) return;
    if (untrack(() => page.url.searchParams.get("special"))) return;
    if (untrack(() => page.url.searchParams.get("q"))) return;
    if (untrack(() => page.url.searchParams.get("sort"))) return;
    if (untrack(() => page.url.searchParams.get("view"))) return;
    const sq = untrack(() => searchQuery);
    const sf = untrack(() => showFavoritesOnly);
    if (sq || sf) {
      searchQuery = "";
      showFavoritesOnly = false;
    }
    if (untrack(() => activeGens.length > 0)) activeGens = [];
    if (untrack(() => activeResists.length > 0)) activeResists = [];
    if (untrack(() => activeRoles.length > 0)) activeRoles = [];
    if (untrack(() => special)) special = "";
    if (untrack(() => sortBy !== "id-asc")) sortBy = "id-asc";
  });

  let lastQParam = "";
  $effect(() => {
    const qParam = page.url.searchParams.get("q") ?? "";
    if (qParam === lastQParam) return;
    lastQParam = qParam;
    searchQuery = qParam;
  });

  let lastSortParam = "";
  $effect(() => {
    const sParam = page.url.searchParams.get("sort") ?? "";
    if (sParam === lastSortParam) return;
    lastSortParam = sParam;
    sortBy = sParam || "id-asc";
  });

  let lastViewParam = "";
  $effect(() => {
    const vParam = page.url.searchParams.get("view") ?? "";
    if (vParam === lastViewParam) return;
    lastViewParam = vParam;
    viewMode = vParam === "compact" || vParam === "table" ? vParam : "grid";
  });

  let searchSyncMounted = false;
  $effect(() => {
    const q = searchQuery;
    if (!searchSyncMounted) {
      searchSyncMounted = true;
      return;
    }
    const trimmed = q.trim();
    const timer = setTimeout(() => {
      if (trimmed === lastQParam) return;
      lastQParam = trimmed;
      const params = new URLSearchParams();
      if (trimmed) params.set("q", trimmed);
      else sync.clearPageState();
      sync.pushMerged(params, trimmed ? [] : ["q"]);
    }, 200);
    return () => clearTimeout(timer);
  });

  function setSortBy(next: string) {
    sortBy = next;
    const param = next === "id-asc" ? "" : next;
    lastSortParam = param;
    const params = new URLSearchParams();
    if (param) params.set("sort", param);
    sync.pushMerged(params, param ? [] : ["sort"]);
  }

  function setViewMode(next: "grid" | "compact" | "table") {
    viewMode = next;
    const param = next === "grid" ? "" : next;
    lastViewParam = param;
    const params = new URLSearchParams();
    if (param) params.set("view", param);
    sync.pushMerged(params, param ? [] : ["view"]);
  }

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

  function setSpecial(next: SpecialFilter) {
    special = next;
    lastSpecialParam = next;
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
    special =
      spParam === "legendary" ||
      spParam === "mythical" ||
      spParam === "non-legendary"
        ? spParam
        : "";
  });

  function setResists(next: string[]) {
    activeResists = next;
    lastResistsParam = next.join(",");
    const params = new URLSearchParams();
    if (next.length) params.set("resists", next.join(","));
    else sync.clearPageState();
    sync.pushMerged(params, next.length ? [] : ["resists"]);
  }

  let lastResistsParam = "";
  $effect(() => {
    const rParam = page.url.searchParams.get("resists") ?? "";
    if (rParam === lastResistsParam) return;
    lastResistsParam = rParam;
    activeResists = rParam
      ? rParam.split(",").filter((t) => ALL_TYPES.includes(t))
      : [];
  });

  function setRoles(next: RoleId[]) {
    activeRoles = next;
    lastRoleParam = next.join(",");
    const params = new URLSearchParams();
    if (next.length) params.set("role", next.join(","));
    else sync.clearPageState();
    sync.pushMerged(params, next.length ? [] : ["role"]);
  }

  let lastRoleParam = "";
  $effect(() => {
    const rParam = page.url.searchParams.get("role") ?? "";
    if (rParam === lastRoleParam) return;
    lastRoleParam = rParam;
    activeRoles = rParam
      ? rParam.split(",").filter((r): r is RoleId => r in ROLE_BY_ID)
      : [];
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
    quickInspector.open(name);
  }

  /** Arm the shared artwork transition on the exact card the user opened. */
  function onCardOpen(e: MouseEvent, p: CachedPokemonSummary) {
    if (
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      !armPokemonTransition(p.id)
    )
      return;
    const art = (e.currentTarget as HTMLElement)
      .closest("article")
      ?.querySelector<HTMLElement>("[data-card-art]");
    if (art) art.style.viewTransitionName = viewTransitionNameForPokemon(p.id);
  }

  function jumpToGeneration(label: string) {
    if (!label) return;
    const id = `gen-${generationShortLabel(label)}`;
    const el = document.getElementById(id);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }

  function applyFilters(
    list: CachedPokemonSummary[],
    opts: {
      types?: string[];
      gens?: string[];
      resists?: string[];
      roles?: RoleId[];
      search?: string;
      favs?: boolean;
      special?: SpecialFilter;
    },
  ): CachedPokemonSummary[] {
    const { types, gens, resists, roles, search, favs, special: sp } = opts;
    let result = list;
    if (favs) {
      const favIds = new Set(favorites.map((f) => f.id));
      result = result.filter((p) => favIds.has(p.id));
    }
    if (sp === "legendary") {
      result = result.filter((p) => p.is_legendary);
    } else if (sp === "mythical") {
      result = result.filter((p) => p.is_mythical);
    } else if (sp === "non-legendary") {
      result = result.filter((p) => !p.is_legendary && !p.is_mythical);
    }
    if (types && types.length > 0) {
      result = result.filter((p) => types.every((t) => p.types.includes(t)));
    }
    if (resists && resists.length > 0) {
      result = result.filter(
        (p) =>
          p.types.length > 0 &&
          resists.every(
            (atk) =>
              p.types.reduce((m, def) => m * (TYPE_CHART[atk]?.[def] ?? 1), 1) <
              1,
          ),
      );
    }
    if (roles && roles.length > 0) {
      result = result.filter((p) => roles.every((r) => ROLE_BY_ID[r].test(p)));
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
      resists: activeResists,
      roles: activeRoles,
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
      resists: activeResists,
      roles: activeRoles,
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
        resists: activeResists,
        roles: activeRoles,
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
        resists: activeResists,
        roles: activeRoles,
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
    for (const s of ["legendary", "mythical", "non-legendary"] as const) {
      counts[s] = applyFilters(allPokemon, {
        types: activeTypes,
        gens: activeGens,
        resists: activeResists,
        roles: activeRoles,
        search: searchQuery,
        favs: showFavoritesOnly,
        special: s,
      }).length;
    }
    return counts;
  });

  let roleCounts = $derived.by(() => {
    const counts = {} as Record<RoleId, number>;
    if (loadPhase !== "ready") return counts;
    for (const r of STAT_ROLES) {
      counts[r.id] = applyFilters(allPokemon, {
        types: activeTypes,
        gens: activeGens,
        resists: activeResists,
        roles: activeRoles.includes(r.id)
          ? activeRoles
          : [...activeRoles, r.id],
        search: searchQuery,
        favs: showFavoritesOnly,
        special,
      }).length;
    }
    return counts;
  });

  function statAt(p: CachedPokemonSummary, idx: number): number {
    return p.stats?.[idx] ?? 0;
  }

  const NUMERIC_SORT_EXTRACTORS: Record<
    string,
    (p: CachedPokemonSummary) => number
  > = {
    bst: (p) => p.bst ?? 0,
    hp: (p) => statAt(p, 0),
    atk: (p) => statAt(p, 1),
    def: (p) => statAt(p, 2),
    spa: (p) => statAt(p, 3),
    spd: (p) => statAt(p, 4),
    spe: (p) => statAt(p, 5),
    exp: (p) => p.base_experience ?? 0,
    ht: (p) => p.height ?? 0,
    wt: (p) => p.weight ?? 0,
    moves: (p) => p.moves_count ?? 0,
  };

  function sortPokemon(
    list: CachedPokemonSummary[],
    sort: string,
  ): CachedPokemonSummary[] {
    if (sort === "id-asc") return list.toSorted((a, b) => a.id - b.id);
    if (sort === "id-desc") return list.toSorted((a, b) => b.id - a.id);
    if (sort === "name-asc")
      return list.toSorted((a, b) => a.name.localeCompare(b.name));
    if (sort === "name-desc")
      return list.toSorted((a, b) => b.name.localeCompare(a.name));
    const dash = sort.lastIndexOf("-");
    if (dash > 0) {
      const metric = sort.slice(0, dash);
      const dir = sort.slice(dash + 1);
      const getVal = NUMERIC_SORT_EXTRACTORS[metric];
      if (getVal) {
        return list.toSorted(
          (a, b) =>
            (dir === "desc" ? getVal(b) - getVal(a) : getVal(a) - getVal(b)) ||
            a.id - b.id,
        );
      }
    }
    return list;
  }

  let preSearchSorted = $derived.by(() =>
    sortPokemon(
      applyFilters(allPokemon, {
        types: activeTypes,
        gens: activeGens,
        resists: activeResists,
        roles: activeRoles,
        favs: showFavoritesOnly,
        special,
      }),
      sortBy,
    ),
  );

  let rankMap = $derived.by(() => {
    const map = new Map<number, number>();
    preSearchSorted.forEach((p, idx) => map.set(p.id, idx + 1));
    return map;
  });

  let filtered = $derived.by(() => {
    if (!searchQuery) return preSearchSorted;
    return applyFilters(preSearchSorted, { search: searchQuery });
  });

  function toggleStatSort(stat: string) {
    setSortBy(sortBy === `${stat}-desc` ? `${stat}-asc` : `${stat}-desc`);
  }

  function ariaSortDir(
    ascKey: string,
    descKey: string,
  ): "ascending" | "descending" | "none" {
    if (sortBy === ascKey) return "ascending";
    if (sortBy === descKey) return "descending";
    return "none";
  }

  function sortIndicator(ascKey: string, descKey: string): string {
    if (sortBy === ascKey) return " ↑";
    if (sortBy === descKey) return " ↓";
    return "";
  }

  const EXTRA_METRIC_COLS = [
    { label: "Exp", key: "exp" },
    { label: "Ht", key: "ht" },
    { label: "Wt", key: "wt" },
    { label: "Moves", key: "moves" },
  ] as const;

  const SPECIAL_LABELS: Record<Exclude<SpecialFilter, "">, string> = {
    legendary: "Legendary",
    mythical: "Mythical",
    "non-legendary": "No Legendaries",
  };

  let activeFilterCount = $derived(
    activeTypes.length +
      activeGens.length +
      activeResists.length +
      activeRoles.length +
      (special ? 1 : 0) +
      (showFavoritesOnly ? 1 : 0),
  );

  let canReset = $derived(searchQuery !== "" || activeFilterCount > 0);

  const isDexOrder = $derived(sortBy === "id-asc" || sortBy === "id-desc");

  // When sorted by dex number, split the grid into sticky generation sections
  // so 1,025 cards become scannable instead of one endless wall. Descending
  // dex order reverses the sections so the visible order matches the sort.
  let gridGroups = $derived.by(() => {
    if (!isDexOrder)
      return [{ id: "all", label: "", region: "", items: filtered }];
    const groups: {
      id: string;
      label: string;
      region: string;
      items: CachedPokemonSummary[];
    }[] = [];
    const gens = sortBy === "id-desc" ? [...GEN_RANGES].reverse() : GEN_RANGES;
    for (const gen of gens) {
      const items = filtered.filter((p) => p.gen === gen.label);
      if (!items.length) continue;
      const short = generationShortLabel(gen.label);
      groups.push({
        id: `gen-${short}`,
        label: `Gen ${short}`,
        region: gen.label.match(/\(([^)]+)\)/)?.[1] ?? "",
        items,
      });
    }
    return groups;
  });

  function resetFilters() {
    searchQuery = "";
    showFavoritesOnly = false;
    activeTypes = [];
    activeGens = [];
    activeResists = [];
    activeRoles = [];
    special = "";
    sortBy = "id-asc";
    lastTypeParam = "";
    lastGenParam = "";
    lastResistsParam = "";
    lastRoleParam = "";
    lastSpecialParam = "";
    lastQParam = "";
    lastSortParam = "";
    const params = new URLSearchParams();
    if (viewMode !== "grid") {
      params.set("view", viewMode);
    } else {
      sync.clearPageState();
    }
    sync.push(params);
  }

  function statHeatColor(val: number): string {
    if (val >= 120) return tokens.pokemonGreen;
    if (val >= 90) return tokens.statMid;
    if (val >= 65) return tokens.yellowText;
    return tokens.pokemonRed;
  }

  let totalCount = $derived(allPokemon.length || TOTAL_SPECIES);
</script>

<svelte:head>
  <title>Pokédex — PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(styles.root)}>
  <h1 data-sr-only>Pokédex</h1>
  <div {...stylex.attrs(styles.container)}>
    <!-- Search & filter toolbar -->
    <div {...stylex.attrs(styles.commandBar)}>
      <div
        {...stylex.attrs(styles.resultsSummary)}
        role="status"
        aria-live="polite"
      >
        {#if activeFilterCount > 0 || searchQuery}
          Showing <strong {...stylex.attrs(styles.resultsSummaryValue)}
            >{filtered.length.toLocaleString()}</strong
          >
          of {totalCount.toLocaleString()}
        {:else}
          {totalCount.toLocaleString()} Pokémon
        {/if}
      </div>

      <div {...stylex.attrs(styles.searchWrap)}>
        <div {...stylex.attrs(styles.searchIconWrap)}>
          <Icon name="search" size="xs" />
        </div>
        <input
          data-global-search
          data-custom-clear
          type="search"
          placeholder="Search Pokémon name, form, or #..."
          aria-label="Search Pokémon by name or number"
          bind:value={searchQuery}
          {...stylex.attrs(styles.searchInput)}
        />
        {#if searchQuery}
          <button
            type="button"
            data-hit-expand
            onclick={() => (searchQuery = "")}
            aria-label="Clear search"
            {...stylex.attrs(styles.searchClearBtn)}
          >
            <Icon name="close" size="xs" />
          </button>
        {/if}
      </div>

      <div {...stylex.attrs(styles.controlsGroup)}>
        <button
          type="button"
          onclick={() => (filtersOpen = !filtersOpen)}
          aria-expanded={filtersOpen}
          aria-controls="dex-filters"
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
          aria-pressed={showFavoritesOnly}
          aria-label={showFavoritesOnly
            ? "Show all Pokémon (favorites filter is on)"
            : "Show favorites only"}
          {...stylex.attrs(
            styles.controlBtn,
            showFavoritesOnly && styles.favActiveBtn,
          )}
        >
          <Icon name={showFavoritesOnly ? "star-filled" : "star"} size="xs" />
          <span>Favorites</span>
          {#if favorites.length > 0}
            <span {...stylex.attrs(styles.controlCount)}
              >{favorites.length}</span
            >
          {/if}
        </button>

        <select
          data-branded
          value={sortBy}
          onchange={(e) => setSortBy(e.currentTarget.value)}
          aria-label="Sort Pokémon"
          {...stylex.attrs(styles.sortSelect)}
        >
          <optgroup label="Dex number">
            <option value="id-asc">Dex # ↑</option>
            <option value="id-desc">Dex # ↓</option>
          </optgroup>
          <optgroup label="Name">
            <option value="name-asc">Name A-Z</option>
            <option value="name-desc">Name Z-A</option>
          </optgroup>
          <optgroup label="Base stats">
            <option value="bst-desc">BST ↓</option>
            <option value="bst-asc">BST ↑</option>
            <option value="hp-desc">HP ↓</option>
            <option value="hp-asc">HP ↑</option>
            <option value="atk-desc">Attack ↓</option>
            <option value="atk-asc">Attack ↑</option>
            <option value="def-desc">Defense ↓</option>
            <option value="def-asc">Defense ↑</option>
            <option value="spa-desc">Sp. Atk ↓</option>
            <option value="spa-asc">Sp. Atk ↑</option>
            <option value="spd-desc">Sp. Def ↓</option>
            <option value="spd-asc">Sp. Def ↑</option>
            <option value="spe-desc">Speed ↓</option>
            <option value="spe-asc">Speed ↑</option>
          </optgroup>
          <optgroup label="Other">
            <option value="exp-desc">Base Exp ↓</option>
            <option value="exp-asc">Base Exp ↑</option>
            <option value="ht-desc">Height ↓</option>
            <option value="ht-asc">Height ↑</option>
            <option value="wt-desc">Weight ↓</option>
            <option value="wt-asc">Weight ↑</option>
            <option value="moves-desc">Moves ↓</option>
            <option value="moves-asc">Moves ↑</option>
          </optgroup>
        </select>

        {#if isDexOrder && filtered.length > 0 && viewMode !== "table"}
          <select
            data-branded
            value=""
            onchange={(e) => {
              jumpToGeneration(e.currentTarget.value);
              e.currentTarget.value = "";
            }}
            aria-label="Jump to generation"
            title="Jump to generation"
            {...stylex.attrs(styles.sortSelect)}
          >
            <option value="">Jump to gen…</option>
            {#each GEN_RANGES as gen}
              <option value={gen.label}>{gen.label}</option>
            {/each}
          </select>
        {/if}

        <div
          {...stylex.attrs(styles.viewSwitcher)}
          role="group"
          aria-label="View mode"
        >
          <button
            type="button"
            onclick={() => setViewMode("grid")}
            title="Card grid"
            aria-label="Card grid"
            aria-pressed={viewMode === "grid"}
            {...stylex.attrs(
              styles.viewBtn,
              viewMode === "grid" && styles.viewBtnActive,
            )}
          >
            <Icon name="layout-grid" size="xs" />
          </button>
          <button
            type="button"
            onclick={() => setViewMode("compact")}
            title="Compact grid"
            aria-label="Compact grid"
            aria-pressed={viewMode === "compact"}
            {...stylex.attrs(
              styles.viewBtn,
              viewMode === "compact" && styles.viewBtnActive,
            )}
          >
            <Icon name="grid" size="xs" />
          </button>
          <button
            type="button"
            onclick={() => setViewMode("table")}
            title="Stats table"
            aria-label="Stats table"
            aria-pressed={viewMode === "table"}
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
        <div data-scroll-fade="x" {...stylex.attrs(styles.recentRow)}>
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

    {#if activeFilterCount > 0 || searchQuery}
      <div {...stylex.attrs(styles.activeFilters)} aria-label="Active filters">
        <span {...stylex.attrs(styles.activeFiltersLabel)}>Filters</span>
        {#if searchQuery}
          <button
            type="button"
            onclick={() => (searchQuery = "")}
            aria-label={`Clear search ${searchQuery}`}
            {...stylex.attrs(styles.activeFilterChip)}
          >
            Search: {searchQuery} <span aria-hidden="true">×</span>
          </button>
        {/if}
        {#each activeTypes as t (t)}
          <button
            type="button"
            onclick={() => setTypes(activeTypes.filter((x) => x !== t))}
            aria-label={`Remove ${formatName(t)} type filter`}
            {...stylex.attrs(styles.activeFilterChip)}
          >
            {formatName(t)} <span aria-hidden="true">×</span>
          </button>
        {/each}
        {#each activeGens as g (g)}
          <button
            type="button"
            onclick={() => setGens(activeGens.filter((x) => x !== g))}
            aria-label={`Remove ${g} filter`}
            {...stylex.attrs(styles.activeFilterChip)}
          >
            Gen {generationShortLabel(g)} <span aria-hidden="true">×</span>
          </button>
        {/each}
        {#if special}
          <button
            type="button"
            onclick={() => setSpecial("")}
            aria-label={`Remove ${SPECIAL_LABELS[special]} filter`}
            {...stylex.attrs(styles.activeFilterChip)}
          >
            {SPECIAL_LABELS[special]} <span aria-hidden="true">×</span>
          </button>
        {/if}
        {#each activeRoles as role (role)}
          <button
            type="button"
            onclick={() => setRoles(activeRoles.filter((x) => x !== role))}
            aria-label={`Remove ${ROLE_BY_ID[role].label} role filter`}
            {...stylex.attrs(styles.activeFilterChip)}
          >
            {ROLE_BY_ID[role].label} <span aria-hidden="true">×</span>
          </button>
        {/each}
        {#if showFavoritesOnly}
          <button
            type="button"
            onclick={() => (showFavoritesOnly = false)}
            aria-label="Remove favorites filter"
            {...stylex.attrs(styles.activeFilterChip)}
          >
            Favorites <span aria-hidden="true">×</span>
          </button>
        {/if}
        {#each activeResists as rt (rt)}
          <button
            type="button"
            onclick={() => setResists(activeResists.filter((x) => x !== rt))}
            aria-label={`Remove ${formatName(rt)} resist filter`}
            {...stylex.attrs(styles.activeFilterChip, styles.resistChip)}
          >
            Resists {formatName(rt)} <span aria-hidden="true">×</span>
          </button>
        {/each}
        <button
          type="button"
          onclick={resetFilters}
          {...stylex.attrs(styles.activeFiltersClear)}
        >
          Clear all
        </button>
      </div>
    {/if}

    <div {...stylex.attrs(styles.workspace)}>
      <!-- Collapsible Left Filter Sidebar -->
      <aside
        id="dex-filters"
        aria-label="Pokédex filters"
        data-sticky-under-header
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
            <FilterChip
              label="No Legendaries"
              active={special === "non-legendary"}
              count={specialCounts["non-legendary"]}
              disabled={loadPhase === "ready" &&
                (specialCounts["non-legendary"] ?? 0) === 0}
              onclick={() =>
                setSpecial(special === "non-legendary" ? "" : "non-legendary")}
            />
          </div>
        </div>

        <details {...stylex.attrs(styles.advancedDetails)}>
          <summary {...stylex.attrs(styles.advancedSummary)}>
            Advanced filters
            {#if activeRoles.length + activeResists.length > 0}
              <span {...stylex.attrs(styles.advancedCount)}
                >{activeRoles.length + activeResists.length}</span
              >
            {/if}
          </summary>
          <div {...stylex.attrs(styles.chipRow, styles.advancedBody)}>
            <FilterChip
              label="All"
              active={activeRoles.length === 0}
              variant="inverted"
              onclick={() => setRoles([])}
            />
            {#each STAT_ROLES as role}
              <FilterChip
                label={role.label}
                title={role.title}
                active={activeRoles.includes(role.id)}
                count={roleCounts[role.id]}
                disabled={loadPhase === "ready" &&
                  !activeRoles.includes(role.id) &&
                  (roleCounts[role.id] ?? 0) === 0}
                onclick={() =>
                  setRoles(
                    activeRoles.includes(role.id)
                      ? activeRoles.filter((x) => x !== role.id)
                      : [...activeRoles, role.id],
                  )}
              />
            {/each}
          </div>
          <div {...stylex.attrs(styles.advancedSubGroup)}>
            <span {...stylex.attrs(styles.filterGroupLabel)}>Resists · AND</span
            >
            <div {...stylex.attrs(styles.chipRow, styles.advancedBody)}>
              {#each ALL_TYPES as t}
                <FilterChip
                  label={t}
                  active={activeResists.includes(t)}
                  variant="color"
                  color={TYPE_COLORS[t]}
                  onclick={() =>
                    setResists(
                      activeResists.includes(t)
                        ? activeResists.filter((x) => x !== t)
                        : [...activeResists, t],
                    )}
                />
              {/each}
            </div>
          </div>
        </details>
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
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <div
            tabindex="0"
            role="region"
            aria-label="Pokémon stats table"
            {...stylex.attrs(styles.tableWrap)}
          >
            <table {...stylex.attrs(styles.table)}>
              <caption data-sr-only>Pokémon base stats</caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    {...stylex.attrs(styles.th, styles.thNum, styles.thSticky)}
                    >Rank</th
                  >
                  <th
                    scope="col"
                    aria-sort={ariaSortDir("id-asc", "id-desc")}
                    {...stylex.attrs(styles.th, styles.thSticky)}
                  >
                    <button
                      type="button"
                      onclick={() =>
                        setSortBy(sortBy === "id-asc" ? "id-desc" : "id-asc")}
                      {...stylex.attrs(styles.thBtn)}
                      >Dex{sortIndicator("id-asc", "id-desc")}</button
                    >
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSortDir("name-asc", "name-desc")}
                    {...stylex.attrs(styles.th, styles.thStickyTopLeft)}
                  >
                    <button
                      type="button"
                      onclick={() =>
                        setSortBy(
                          sortBy === "name-asc" ? "name-desc" : "name-asc",
                        )}
                      {...stylex.attrs(styles.thBtn)}
                      >Pokémon{sortIndicator("name-asc", "name-desc")}</button
                    >
                  </th>
                  <th scope="col" {...stylex.attrs(styles.th, styles.thSticky)}
                    >Types</th
                  >
                  {#each [{ label: "HP", key: "hp" }, { label: "ATK", key: "atk" }, { label: "DEF", key: "def" }, { label: "SPA", key: "spa" }, { label: "SPD", key: "spd" }, { label: "SPE", key: "spe" }, { label: "BST", key: "bst" }, ...EXTRA_METRIC_COLS] as col}
                    <th
                      scope="col"
                      aria-sort={ariaSortDir(
                        `${col.key}-asc`,
                        `${col.key}-desc`,
                      )}
                      {...stylex.attrs(
                        styles.th,
                        styles.thNum,
                        styles.thSticky,
                      )}
                    >
                      <button
                        type="button"
                        onclick={() => toggleStatSort(col.key)}
                        {...stylex.attrs(styles.thBtn)}
                        >{col.label}{sortIndicator(
                          `${col.key}-asc`,
                          `${col.key}-desc`,
                        )}</button
                      >
                    </th>
                  {/each}
                  <th
                    scope="col"
                    {...stylex.attrs(styles.th, styles.thNum, styles.thSticky)}
                    >Actions</th
                  >
                </tr>
              </thead>
              <tbody>
                {#each filtered as p, i (p.id)}
                  {@const inDock = teamDock.has(p.id)}
                  {@const rank = rankMap.get(p.id) ?? i + 1}
                  {@const topPct = Math.max(
                    1,
                    Math.ceil(
                      (rank / Math.max(1, preSearchSorted.length)) * 100,
                    ),
                  )}
                  <tr
                    data-defer={i >= 25 ? "row" : undefined}
                    {...stylex.attrs(styles.tr)}
                  >
                    <td
                      title={`#${rank} of ${preSearchSorted.length} (Top ${topPct}%)`}
                      {...stylex.attrs(
                        styles.td,
                        styles.tdMono,
                        styles.rankCell,
                        rank === 1 && styles.rankGold,
                        rank === 2 && styles.rankSilver,
                        rank === 3 && styles.rankBronze,
                      )}
                    >
                      #{rank}
                    </td>
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {formatId(p.id)}
                    </td>
                    <td {...stylex.attrs(styles.td, styles.tdStickyLeft)}>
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
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {p.base_experience ?? 0}
                    </td>
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {((p.height ?? 0) / 10).toFixed(1)}m
                    </td>
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {((p.weight ?? 0) / 10).toFixed(1)}kg
                    </td>
                    <td {...stylex.attrs(styles.td, styles.tdMono)}>
                      {p.moves_count ?? 0}
                    </td>
                    <td {...stylex.attrs(styles.td)}>
                      <div {...stylex.attrs(styles.tableActions)}>
                        <button
                          type="button"
                          onclick={(e) => onInspect(e, p.name)}
                          title="Quick inspect (or Shift+Click any Pokémon)"
                          aria-label={`Quick inspect ${formatName(p.name)}`}
                          {...stylex.attrs(styles.cardIconBtn)}
                        >
                          <Icon name="eye" size="xs" />
                        </button>
                        <button
                          type="button"
                          onclick={(e) => onDock(e, p)}
                          title={inDock
                            ? "Remove from team tray"
                            : "Add to team tray"}
                          aria-label={inDock
                            ? "Remove from team tray"
                            : "Add to team tray"}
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
            {#each gridGroups as group (group.id)}
              {#if group.label}
                <h2
                  id={group.id}
                  data-gen-header
                  {...stylex.attrs(styles.genHeader)}
                >
                  <span {...stylex.attrs(styles.genHeaderLabel)}
                    >{group.label}</span
                  >
                  {#if group.region}
                    <span {...stylex.attrs(styles.genHeaderRegion)}
                      >{group.region}</span
                    >
                  {/if}
                  <span {...stylex.attrs(styles.genHeaderCount)}
                    >{group.items.length} shown</span
                  >
                </h2>
              {/if}
              {#each group.items as p (p.id)}
                {@const i = (rankMap.get(p.id) ?? 1) - 1}
                {@const primaryColor = typeColor(p.types)}
                {@const fav = favorites.some((f) => f.id === p.id)}
                {@const inDock = teamDock.has(p.id)}
                {@const forms = p.forms || []}
                {@const hasForms = (p.form_count ?? forms.length) > 1}
                <Popover
                  open={hasForms && expandedId === p.id}
                  align="end"
                  defer={i >= 20
                    ? viewMode === "compact"
                      ? "compact"
                      : "card"
                    : undefined}
                  onClose={() => {
                    if (expandedId === p.id) expandedId = null;
                  }}
                  panelSx={styles.formsPanel}
                >
                  {#snippet trigger()}
                    <article
                      {...stylex.attrs(
                        shared.pokeCard,
                        shared.cardEnter,
                        stylex.defaultMarker(),
                        dynamic.animationDelay(`${Math.min(i, 12) * 25}ms`),
                      )}
                    >
                      <div
                        data-card-art
                        {...stylex.attrs(
                          styles.cardImageWrap,
                          viewMode === "compact" && styles.cardImageWrapCompact,
                        )}
                      >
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
                            dynamic.color(typeTextForColor(primaryColor)),
                          )}>{formatId(p.id)}</span
                        >
                        <div {...stylex.attrs(styles.cardActionCol)}>
                          <button
                            type="button"
                            data-hit-expand
                            onclick={(e) => onFav(e, p)}
                            {...stylex.attrs(
                              styles.cardIconBtn,
                              fav && styles.favActive,
                            )}
                            aria-label={fav
                              ? "Remove favorite"
                              : "Add favorite"}
                            title={fav ? "Remove favorite" : "Add favorite"}
                          >
                            <Icon
                              name={fav ? "star-filled" : "star"}
                              size="xs"
                            />
                          </button>
                          <button
                            type="button"
                            data-hit-expand
                            onclick={(e) => onInspect(e, p.name)}
                            {...stylex.attrs(
                              styles.cardIconBtn,
                              styles.cardInspectBtn,
                            )}
                            aria-label={`Quick inspect ${formatName(p.name)}`}
                            title="Quick inspect (or Shift+Click any Pokémon)"
                          >
                            <Icon name="eye" size="xs" />
                          </button>
                          <button
                            type="button"
                            data-hit-expand
                            onclick={(e) => onDock(e, p)}
                            {...stylex.attrs(
                              styles.cardIconBtn,
                              inDock && styles.dockActive,
                            )}
                            aria-label={inDock
                              ? "Remove from team tray"
                              : "Add to team tray"}
                            title={inDock
                              ? "Remove from team tray"
                              : "Add to team tray"}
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
                            data-hit-expand
                            data-popover-trigger
                            aria-expanded={expandedId === p.id}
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
                            <a
                              href={resolve(`pokemon/${p.name}`)}
                              data-card-link
                              onclick={(e) => onCardOpen(e, p)}
                              title={p.bst
                                ? `${formatName(p.name)} · BST ${p.bst}`
                                : formatName(p.name)}
                              {...stylex.attrs(styles.cardLink)}
                            >
                              <span {...stylex.attrs(styles.cardNameText)}
                                >{formatName(p.name)}</span
                              >
                            </a>
                          </h3>
                        </div>
                        <div {...stylex.attrs(styles.typeRow)}>
                          {#each p.types || [] as type}
                            <span {...stylex.attrs(styles.typeBadgeWrap)}>
                              <TypeBadge
                                {type}
                                size="xs"
                                focusable={false}
                                link={false}
                              />
                            </span>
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
                    </article>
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
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>
