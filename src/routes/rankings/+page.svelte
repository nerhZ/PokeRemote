<script lang="ts">
  import { getStatRankings } from "#lib/api.js";
  import {
    ALL_TYPES,
    GEN_RANGES,
    LEGENDARY_IDS,
    MYTHICAL_IDS,
    artworkUrl,
    formatName,
    formatId,
    generationShortLabel,
    getGeneration,
    TOTAL_POKEMON,
    type RankingPokemon,
    type RankingStatKey,
  } from "#lib/pokemon-types.js";
  import { resolve } from "$app/paths";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import LoadProgress from "#lib/components/LoadProgress.svelte";
  import Skeleton from "#lib/components/Skeleton.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { tabListKeydown } from "#lib/utils.js";
  import { onMount } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let allPokemon = $state<RankingPokemon[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let activeStat = $state<RankingStatKey>("total");
  let typeFilter = $state("");
  let genFilter = $state("");
  let excludeLegendaries = $state(false);
  let excludeSpecialForms = $state(false);
  let limit = $state(25);
  let lookupQuery = $state("");
  let loadProgress = $state({ done: 0, total: 0 });

  const stats: { key: RankingStatKey; label: string; max: number }[] = [
    { key: "total", label: "Total", max: 720 },
    { key: "hp", label: "HP", max: 255 },
    { key: "attack", label: "Attack", max: 255 },
    { key: "defense", label: "Defense", max: 255 },
    { key: "special_attack", label: "Sp. Atk", max: 255 },
    { key: "special_defense", label: "Sp. Def", max: 255 },
    { key: "speed", label: "Speed", max: 255 },
    { key: "base_experience", label: "Base Exp", max: 700 },
    { key: "height", label: "Height", max: 250 },
    { key: "weight", label: "Weight", max: 10000 },
    { key: "moves_count", label: "Moves", max: 200 },
  ];

  async function loadRankings() {
    try {
      loading = true;
      error = null;
      const { data } = await getStatRankings((done, total) => {
        loadProgress = { done, total };
      });
      allPokemon = data;
    } catch (e: any) {
      if (allPokemon.length === 0) error = e.message;
    } finally {
      loading = false;
    }
  }

  onMount(() => loadRankings());

  function isLegendaryOrMythical(p: RankingPokemon): boolean {
    if (LEGENDARY_IDS.has(p.id) || MYTHICAL_IDS.has(p.id)) return true;
    // Alternate forms (id >= 10000) of legendaries/mythicals share the species prefix.
    if (p.id >= 10000) {
      const base = p.name.split("-")[0];
      const match = allPokemon.find(
        (x) =>
          x.id < 10000 && (x.name === base || x.name.startsWith(`${base}-`)),
      );
      if (
        match &&
        (LEGENDARY_IDS.has(match.id) || MYTHICAL_IDS.has(match.id))
      ) {
        return true;
      }
    }
    return false;
  }

  let rankedPool = $derived.by(() => {
    const filtered = allPokemon.filter((p) => {
      if ((p.stats[activeStat] ?? 0) <= 0) return false;
      if (typeFilter && !p.types.includes(typeFilter)) return false;
      if (genFilter) {
        if (p.id >= 10000) return false;
        if (getGeneration(p.id) !== genFilter) return false;
      }
      if (excludeSpecialForms && p.id >= 10000) return false;
      if (excludeLegendaries && isLegendaryOrMythical(p)) return false;
      return true;
    });
    return filtered.sort((a, b) => b.stats[activeStat] - a.stats[activeStat]);
  });

  let activeList = $derived(rankedPool.slice(0, limit));

  let lookupMatch = $derived.by(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q || rankedPool.length === 0) return null;
    const qSlug = q.replace(/\s+/g, "-");
    const idx = rankedPool.findIndex(
      (p) =>
        p.name === qSlug ||
        p.name.startsWith(qSlug) ||
        formatName(p.name).toLowerCase().includes(q),
    );
    if (idx < 0) return null;
    return { entry: rankedPool[idx], rank: idx + 1 };
  });

  let currentMax = $derived(
    Math.max(
      rankedPool[0]?.stats[activeStat] ?? 1,
      stats.find((s) => s.key === activeStat)?.max ?? 255,
    ),
  );

  function formatStatValue(key: RankingStatKey, val: number): string {
    if (key === "height") return `${(val / 10).toFixed(1)}m`;
    if (key === "weight") return `${(val / 10).toFixed(1)}kg`;
    return String(val);
  }

  function medalStyle(i: number) {
    if (i === 0) return styles.medalGold;
    if (i === 1) return styles.medalSilver;
    if (i === 2) return styles.medalBronze;
    return styles.medalMuted;
  }
</script>

<svelte:head>
  <title>Stat Rankings — PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell, styles.shell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle)}>Stat Rankings</h1>
    <p {...stylex.attrs(shared.toolHeroText)}>
      Leaderboard across all {TOTAL_POKEMON} forms. Filter by type, generation, or
      tier — or look up any Pokémon's exact rank.
    </p>
  </div>

  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div
    role="tablist"
    aria-label="Ranking stat"
    onkeydown={(e) =>
      tabListKeydown(
        e,
        stats.map((s) => s.key),
        activeStat,
        (next) => (activeStat = next),
      )}
    {...stylex.attrs(styles.statTabs)}
  >
    {#each stats as s}
      <button
        type="button"
        role="tab"
        aria-selected={activeStat === s.key}
        tabindex={activeStat === s.key ? 0 : -1}
        onclick={() => (activeStat = s.key)}
        {...stylex.attrs(
          styles.statTab,
          activeStat === s.key ? styles.statTabActive : styles.statTabIdle,
        )}>{s.label}</button
      >
    {/each}
  </div>

  <div {...stylex.attrs(styles.filterBar)}>
    <select
      data-branded
      bind:value={typeFilter}
      aria-label="Filter by type"
      {...stylex.attrs(styles.filterSelect)}
    >
      <option value="">All types</option>
      {#each ALL_TYPES as t}
        <option value={t}>{formatName(t)}</option>
      {/each}
    </select>
    <select
      data-branded
      bind:value={genFilter}
      aria-label="Filter by generation"
      {...stylex.attrs(styles.filterSelect)}
    >
      <option value="">All generations</option>
      {#each GEN_RANGES as g}
        <option value={g.label}>Gen {generationShortLabel(g.label)}</option>
      {/each}
    </select>
    <select
      data-branded
      bind:value={limit}
      aria-label="Number of entries"
      {...stylex.attrs(styles.filterSelect)}
    >
      <option value={10}>Top 10</option>
      <option value={25}>Top 25</option>
      <option value={50}>Top 50</option>
    </select>
    <label {...stylex.attrs(styles.filterCheck)}>
      <input
        type="checkbox"
        bind:checked={excludeLegendaries}
        {...stylex.attrs(styles.checkbox)}
      />
      No Legendaries / Mythicals
    </label>
    <label {...stylex.attrs(styles.filterCheck)}>
      <input
        type="checkbox"
        bind:checked={excludeSpecialForms}
        {...stylex.attrs(styles.checkbox)}
      />
      Base forms only
    </label>
  </div>

  {#if !loading && allPokemon.length > 0}
    <div {...stylex.attrs(styles.lookupRow)}>
      <input
        type="search"
        bind:value={lookupQuery}
        placeholder="Find a Pokémon's rank (e.g. Garchomp)..."
        aria-label="Look up a Pokémon's rank"
        {...stylex.attrs(styles.lookupInput)}
      />
      <span {...stylex.attrs(styles.lookupMeta)}>
        Showing top {Math.min(limit, rankedPool.length)} of {rankedPool.length}
      </span>
    </div>

    {#if lookupMatch}
      {@const entry = lookupMatch.entry}
      {@const pct = Math.max(
        1,
        Math.round(
          ((rankedPool.length - lookupMatch.rank + 1) / rankedPool.length) *
            100,
        ),
      )}
      <a
        href={resolve(`pokemon/${entry.name}`)}
        {...stylex.attrs(
          styles.item,
          styles.lookupCard,
          stylex.defaultMarker(),
        )}
      >
        <span {...stylex.attrs(styles.medal, medalStyle(lookupMatch.rank - 1))}
          >#{lookupMatch.rank}</span
        >
        <PokemonImage
          src={artworkUrl(entry.id)}
          id={entry.id}
          alt={entry.name}
          sx={styles.itemImage}
        />
        <div {...stylex.attrs(styles.itemBody)}>
          <div {...stylex.attrs(styles.itemName)}>
            {formatName(entry.name)} · Top {100 - pct + 1}%
          </div>
          <div {...stylex.attrs(styles.meta)}>
            <span {...stylex.attrs(styles.id)}>{formatId(entry.id)}</span>
            {#each entry.types as t}<TypeBadge
                type={t}
                size="xs"
                link={false}
              />{/each}
          </div>
        </div>
        <div {...stylex.attrs(styles.valueCol)}>
          <div {...stylex.attrs(styles.value)}>
            {formatStatValue(activeStat, entry.stats[activeStat])}
          </div>
          <div {...stylex.attrs(styles.bar)}>
            <div
              {...stylex.attrs(
                styles.barFill,
                dynamic.width(
                  `${Math.min(100, (entry.stats[activeStat] / currentMax) * 100)}%`,
                ),
              )}
            ></div>
          </div>
        </div>
      </a>
    {/if}
  {/if}

  {#if loading}
    {#if loadProgress.total > 0}
      <LoadProgress
        done={loadProgress.done}
        total={loadProgress.total}
        noun="Pokémon"
      />
    {:else}
      <Skeleton rows={10} sx={styles.skeletonTall} grid={false} />
    {/if}
  {:else if error && allPokemon.length === 0}
    <EmptyState
      title="Could not load rankings"
      subtitle={error}
      actionLabel="Try again"
      onaction={loadRankings}
    />
  {:else if activeList.length === 0}
    <EmptyState
      title="No Pokémon match"
      subtitle="Try loosening the type, generation, or tier filters."
    />
  {:else}
    <div {...stylex.attrs(styles.list)}>
      {#each activeList as entry, i}
        {@const val = entry.stats[activeStat]}
        {@const inDock = teamDock.has(entry.id)}
        <a
          href={resolve(`pokemon/${entry.name}`)}
          data-defer={i >= 18 ? "row" : undefined}
          {...stylex.attrs(styles.item, stylex.defaultMarker())}
        >
          <span {...stylex.attrs(styles.medal, medalStyle(i))}>#{i + 1}</span>
          <PokemonImage
            src={artworkUrl(entry.id)}
            id={entry.id}
            alt={entry.name}
            sx={styles.itemImage}
          />
          <div {...stylex.attrs(styles.itemBody)}>
            <div {...stylex.attrs(styles.itemName)}>
              {formatName(entry.name)}
            </div>
            <div {...stylex.attrs(styles.meta)}>
              <span {...stylex.attrs(styles.id)}>{formatId(entry.id)}</span>
              {#each entry.types as t}<TypeBadge
                  type={t}
                  size="xs"
                  link={false}
                />{/each}
            </div>
          </div>
          <div {...stylex.attrs(styles.valueCol)}>
            <div {...stylex.attrs(styles.value)}>
              {formatStatValue(activeStat, val)}
            </div>
            <div {...stylex.attrs(styles.bar)}>
              <div
                {...stylex.attrs(
                  styles.barFill,
                  dynamic.width(`${Math.min(100, (val / currentMax) * 100)}%`),
                )}
              ></div>
            </div>
          </div>
          <button
            type="button"
            onclick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              teamDock.toggle({
                id: entry.id,
                name: entry.name,
                types: entry.types,
              });
            }}
            title={inDock ? "Remove from Team Dock" : "Add to Team Dock"}
            aria-label={inDock ? "Remove from Team Dock" : "Add to Team Dock"}
            {...stylex.attrs(styles.dockBtn, inDock && styles.dockBtnActive)}
          >
            <Icon name={inDock ? "check" : "plus"} size="xs" />
          </button>
        </a>
      {/each}
    </div>
  {/if}
</div>
