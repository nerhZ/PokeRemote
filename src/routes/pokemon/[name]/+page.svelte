<script lang="ts">
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import {
    getPokemonDetail,
    getPokemonMoves,
    getSpeciesIds,
  } from "#lib/api.js";
  import {
    ALL_TYPES,
    MATCHUP_COLORS,
    TYPE_CHART,
    TYPE_COLORS,
    REGIONAL_DEX_LABELS,
    formLabel,
    formatName,
    formatId,
    STAT_LABELS,
    statTotal,
    statValue,
    typeTextForColor,
    type MoveInfo,
    type PokemonDetail,
    type PokemonMoves,
  } from "#lib/pokemon-types.js";
  import {
    pushRecent,
    toggleFavorite,
    isFavorite,
    getSavedTeams,
  } from "#lib/storage.js";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { backTarget } from "#lib/navigation.js";
  import { pageLoading } from "#lib/loading-state.svelte.js";
  import { flashCopy, tabListKeydown, type CopyStatus } from "#lib/utils.js";
  import {
    signalPokemonTransitionReady,
    takePokemonTransition,
    viewTransitionNameForPokemon,
  } from "#lib/view-transition.js";
  import { toast } from "#lib/toast.svelte.js";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import MoveTooltip from "#lib/components/MoveTooltip.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import Popover from "#lib/components/Popover.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import RadarChart from "#lib/components/RadarChart.svelte";
  import StatBars from "#lib/components/StatBars.svelte";
  import TypeMatchup from "#lib/components/TypeMatchup.svelte";
  import MatchupRow from "#lib/components/MatchupRow.svelte";
  import EvolutionChain from "#lib/components/EvolutionChain.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { onMount, tick, untrack } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let pokemon = $state<PokemonDetail | null>(null);
  let moves = $state<PokemonMoves | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let isNotFoundError = $derived(!!error && /not found/i.test(error));
  let isShiny = $state(false);
  let playingCry = $state<"latest" | "legacy" | null>(null);
  let cryAudio: HTMLAudioElement | null = null;
  let movesLoading = $state(false);
  let movesError = $state<string | null>(null);
  let activeMoveTab = $state("level_up");
  let moveSearch = $state("");
  let moveTypeFilter = $state("");
  let moveClassFilter = $state("");
  let stabOnly = $state(false);
  let moveSort = $state<"default" | "power" | "accuracy" | "name">("default");
  let statMode = $state<"base" | "lv50" | "lv100">("base");
  let fav = $state(false);
  let requestId = 0;
  let moveGen = 0;
  let speciesIds = $state<number[]>([]);
  let loadedName = "";
  let artTransitionName = $state("none");
  let heroTitleEl = $state<HTMLHeadingElement | null>(null);
  let moreOpen = $state(false);
  let dexOpen = $state(false);
  let detailRetry = $state(0);
  let movesSectionEl = $state<HTMLElement | null>(null);

  function retryDetail() {
    error = null;
    loading = true;
    pageLoading.active = true;
    detailRetry += 1;
  }

  $effect(() => {
    const name = page.params.name;
    // Reading the retry token lets the Retry action re-run this load.
    void detailRetry;
    if (!name) return;
    const isNewSpecies = untrack(() => loadedName) !== name;
    if (isNewSpecies) {
      pokemon = null;
      loadedName = name;
      // Stop audio and floating panels from the previous species; the
      // component instance is reused across species navigation.
      if (cryAudio) {
        cryAudio.pause();
        cryAudio.onended = null;
        cryAudio.onerror = null;
        cryAudio = null;
      }
      playingCry = null;
      moreOpen = false;
      dexOpen = false;
      linkStatus = "idle";
      artTransitionName = "none";
      fav = false;
      // Start each species with a clean moves ledger.
      activeMoveTab = "level_up";
      moveSearch = "";
      moveTypeFilter = "";
      moveClassFilter = "";
      moveSort = "default";
    }
    // Claim the card artwork transition before data arrives, so the immediate
    // skeleton stage is the morph target instead of holding up the navigation.
    const armedId = isNewSpecies ? takePokemonTransition(name) : null;
    if (armedId != null)
      artTransitionName = viewTransitionNameForPokemon(armedId);
    loading = untrack(() => pokemon === null);
    error = null;
    moves = null;
    movesError = null;
    movesLoading = false;
    moveGen++;
    back = backTarget(localStorage.getItem("previousUrl"));
    isShiny = false;
    stabOnly = false;
    pageLoading.active = true;
    if (armedId != null) {
      // Release the layout's transition wait after the placeholder is in the
      // DOM, regardless of how long the detail request takes or if it fails.
      void tick().then(() => signalPokemonTransitionReady());
    }
    const id = ++requestId;
    getSpeciesIds()
      .then((ids) => {
        speciesIds = ids;
      })
      .catch(() => {});

    getPokemonDetail(name)
      .then((p) => {
        if (id !== requestId) return;
        pokemon = p;
        if (p) {
          fav = isFavorite(p.id);
          pushRecent({
            id: p.id,
            name: p.name,
            image: p.sprites.other["official-artwork"].front_default,
          });
        }
      })
      .catch((e: any) => {
        if (id === requestId) {
          error = e.message;
        }
      })
      .finally(() => {
        if (id === requestId) {
          loading = false;
          pageLoading.active = false;
        }
      });
  });

  async function loadMoves() {
    if (moves || movesLoading) return;
    const name = page.params.name;
    if (!name) return;
    movesError = null;
    movesLoading = true;
    const gen = ++moveGen;
    try {
      const m = await getPokemonMoves(name);
      if (gen !== moveGen) return;
      if (
        (!m || m.level_up.length === 0) &&
        pokemon &&
        pokemon.name !== pokemon.species_name
      ) {
        const fallback = await getPokemonMoves(pokemon.species_name);
        if (gen !== moveGen) return;
        moves = fallback;
      } else {
        moves = m;
      }
    } catch (e) {
      if (gen === moveGen) {
        movesError =
          e instanceof Error && e.message
            ? e.message
            : "Could not load moves for this Pokémon.";
      }
    } finally {
      if (gen === moveGen) movesLoading = false;
    }
  }

  // Move details are dozens to hundreds of PokeAPI requests. Load them only
  // once the moves ledger approaches the viewport instead of prefetching right
  // after navigation, which would compete with the next interactions.
  $effect(() => {
    const el = movesSectionEl;
    if (!el || moves || movesLoading || movesError) return;
    if (typeof IntersectionObserver === "undefined") {
      void loadMoves();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void loadMoves();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  function siblingSpeciesId(offset: number): number | null {
    if (!pokemon || speciesIds.length === 0) return null;
    const idx = speciesIds.indexOf(pokemon.species_id);
    if (idx < 0) return null;
    return speciesIds[(idx + offset + speciesIds.length) % speciesIds.length];
  }
  let prevId = $derived(siblingSpeciesId(-1));
  let nextId = $derived(siblingSpeciesId(1));

  function playCry(kind: "latest" | "legacy") {
    const url = kind === "legacy" ? pokemon?.cries_legacy : pokemon?.cries;
    if (!url) return;
    if (cryAudio) {
      cryAudio.pause();
      cryAudio = null;
    }
    const a = new Audio(url);
    a.volume = 0.4;
    cryAudio = a;
    playingCry = kind;
    a.onended = () => {
      if (cryAudio === a) playingCry = null;
    };
    a.onerror = () => {
      if (cryAudio === a) playingCry = null;
    };
    a.play().catch(() => {
      if (cryAudio === a) playingCry = null;
    });
  }

  onMount(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[role="tablist"]')) return;
      if (
        document.querySelector(
          'dialog[data-modal][open], [popover]:popover-open:not([data-popover="tooltip"])',
        )
      )
        return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement)?.isContentEditable
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft" && prevId != null) {
        goto(resolve(`pokemon/${prevId}`));
      } else if (e.key === "ArrowRight" && nextId != null) {
        goto(resolve(`pokemon/${nextId}`));
      }
    }
    function onTransitionFinished() {
      if (artTransitionName === "none") return;
      artTransitionName = "none";
      heroTitleEl?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pokeremote:vt-finished", onTransitionFinished);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(
        "pokeremote:vt-finished",
        onTransitionFinished,
      );
      cryAudio?.pause();
    };
  });

  let primaryType = $derived(pokemon?.types[0] ?? "normal");
  let primaryColor = $derived(TYPE_COLORS[primaryType] || "#e63946");
  let primaryTextColor = $derived(typeTextForColor(primaryColor));
  let totalStats = $derived(pokemon ? statTotal(pokemon.stats) : 0);
  let inDock = $derived(pokemon ? teamDock.has(pokemon.id) : false);

  let heroArtwork = $derived(
    pokemon?.sprites.other["official-artwork"][
      isShiny ? "front_shiny" : "front_default"
    ] ??
      pokemon?.sprites.other["official-artwork"].front_default ??
      "",
  );

  let teamParam = $derived.by(() => {
    if (!pokemon) return "";
    const p = pokemon;
    return [
      ...(getSavedTeams()[0]?.names ?? []).filter((n) => n !== p.name),
      p.name,
    ]
      .slice(-6)
      .join(",");
  });

  function onFav() {
    if (!pokemon) return;
    toggleFavorite({
      id: pokemon.id,
      name: pokemon.name,
      image: pokemon.sprites.other["official-artwork"].front_default,
      types: pokemon.types,
    });
    fav = !fav;
  }

  let linkStatus = $state<CopyStatus>("idle");
  async function copyLink() {
    await flashCopy(window.location.href, (s) => {
      linkStatus = s;
      if (s !== "idle") showShareToast(s);
    });
    moreOpen = false;
  }

  let genderInfo = $derived.by(() => {
    if (pokemon?.gender_rate === null || pokemon?.gender_rate === undefined)
      return null;
    if (pokemon.gender_rate === -1) return "Genderless";
    const female = (pokemon.gender_rate / 8) * 100;
    return `${100 - female}% ♂ / ${female}% ♀`;
  });

  let moveTabCounts = $derived({
    level_up: moves?.level_up?.length ?? 0,
    machine: moves?.machine?.length ?? 0,
    egg: moves?.egg?.length ?? 0,
    tutor: moves?.tutor?.length ?? 0,
  });

  let visibleMoveTabs = $derived(
    ["level_up", "machine", "egg", "tutor"].filter(
      (t) => moveTabCounts[t as keyof typeof moveTabCounts] > 0,
    ),
  );

  // If the active learn-method tab does not exist for this species, fall back
  // to the first available tab so the tablist stays reachable and shows moves.
  $effect(() => {
    if (visibleMoveTabs.length === 0) return;
    if (!visibleMoveTabs.includes(activeMoveTab)) {
      activeMoveTab = visibleMoveTabs[0];
    }
  });

  const MOVE_TAB_LABELS: Record<string, string> = {
    level_up: "Level",
    machine: "TM",
    egg: "Egg",
    tutor: "Tutor",
  };

  function isStabMove(m: MoveInfo): boolean {
    return (
      !!pokemon && m.damage_class !== "status" && pokemon.types.includes(m.type)
    );
  }

  function effectivePower(m: MoveInfo): number | null {
    if (m.power == null) return null;
    return isStabMove(m) ? Math.floor(m.power * 1.5) : m.power;
  }

  let offensiveStab = $derived.by(() => {
    const strong: string[] = [];
    const weak: string[] = [];
    const immune: string[] = [];
    if (!pokemon) return { strong, weak, immune };
    for (const def of ALL_TYPES) {
      let best = 0;
      for (const atk of pokemon.types) {
        best = Math.max(best, TYPE_CHART[atk]?.[def] ?? 1);
      }
      if (best >= 2) strong.push(def);
      else if (best === 0) immune.push(def);
      else if (best < 1) weak.push(def);
    }
    return { strong, weak, immune };
  });

  let filteredMoves = $derived.by(() => {
    if (!moves) return [];
    const raw = moves[activeMoveTab as keyof PokemonMoves] ?? [];
    const q = moveSearch.trim().toLowerCase();
    const list = raw.filter((m) => {
      if (
        q &&
        !m.name.includes(q) &&
        !formatName(m.name).toLowerCase().includes(q)
      )
        return false;
      if (moveTypeFilter && m.type !== moveTypeFilter) return false;
      if (moveClassFilter && m.damage_class !== moveClassFilter) return false;
      if (stabOnly && !isStabMove(m)) return false;
      return true;
    });
    if (moveSort === "power") {
      return list.toSorted(
        (a, b) => (effectivePower(b) ?? -1) - (effectivePower(a) ?? -1),
      );
    }
    if (moveSort === "accuracy") {
      return list.toSorted((a, b) => (b.accuracy ?? -1) - (a.accuracy ?? -1));
    }
    if (moveSort === "name") {
      return list.toSorted((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  });

  let quickStats = $derived(
    pokemon
      ? [
          { value: `${pokemon.height / 10}m`, label: "Height" },
          { value: `${pokemon.weight / 10}kg`, label: "Weight" },
          { value: String(pokemon.base_experience ?? "-"), label: "Base Exp" },
          { value: String(pokemon.moves_count), label: "Moves" },
        ]
      : [],
  );

  let dexData = $derived.by(() => {
    if (!pokemon) return [];
    const entries: { label: string; value: string; capitalize?: boolean }[] =
      [];
    if (pokemon.capture_rate != null)
      entries.push({
        label: "Catch Rate",
        value: `${pokemon.capture_rate}/255`,
      });
    if (pokemon.base_happiness != null)
      entries.push({
        label: "Happiness",
        value: String(pokemon.base_happiness),
      });
    if (pokemon.growth_rate)
      entries.push({
        label: "Growth",
        value: pokemon.growth_rate.replace(/-/g, " "),
        capitalize: true,
      });
    if (pokemon.habitat)
      entries.push({
        label: "Habitat",
        value: pokemon.habitat,
        capitalize: true,
      });
    if (pokemon.color)
      entries.push({ label: "Color", value: pokemon.color, capitalize: true });
    if (pokemon.shape)
      entries.push({ label: "Shape", value: pokemon.shape, capitalize: true });
    if (pokemon.egg_groups.length)
      entries.push({
        label: "Egg Groups",
        value: pokemon.egg_groups.map((g) => g.replace(/-/g, " ")).join(", "),
        capitalize: true,
      });
    if (genderInfo) entries.push({ label: "Gender", value: genderInfo });
    return entries;
  });

  let back = $state<{ url: string; label: string }>({
    url: resolve("/"),
    label: "Pokédex",
  });

  // Wild encounters often repeat the same method/chance across many areas.
  // Group those together so the section reads as a handful of summaries.
  let encounterGroups = $derived.by(() => {
    const map = new Map<
      string,
      { method: string; chance: number | null; areas: string[] }
    >();
    for (const loc of pokemon?.locations ?? []) {
      const key = `${loc.method}|${loc.chance ?? ""}`;
      const group = map.get(key) ?? {
        method: loc.method,
        chance: loc.chance,
        areas: [],
      };
      group.areas.push(loc.area);
      map.set(key, group);
    }
    return [...map.values()];
  });

  function regionalDexExtraLabel(total: number): string {
    const extra = total - 1;
    return `+${extra} regional ${extra === 1 ? "entry" : "entries"}`;
  }

  function showShareToast(status: CopyStatus) {
    if (status === "copied") toast.show("Link copied to clipboard.");
    else if (status === "failed") toast.show("Could not copy the link.");
  }
</script>

<svelte:head>
  <title
    >{pokemon
      ? `${formatName(pokemon.name)} ${formatId(pokemon.species_id)} - PokéRemote`
      : "PokéRemote"}</title
  >
</svelte:head>

<div {...stylex.attrs(styles.pageRoot)}>
  <div {...stylex.attrs(styles.container)}>
    <div {...stylex.attrs(styles.topBar)}>
      <a href={back.url} {...stylex.attrs(styles.backLink)}>← {back.label}</a>
      {#if pokemon}
        <div {...stylex.attrs(styles.navButtons)}>
          {#if prevId != null}
            <a
              href={resolve(`pokemon/${prevId}`)}
              {...stylex.attrs(styles.siblingLink)}
              aria-label="Previous species"
            >
              <Icon name="chevron-left" size="xs" />
              <span>{formatId(prevId)}</span>
            </a>
          {/if}
          {#if nextId != null}
            <a
              href={resolve(`pokemon/${nextId}`)}
              {...stylex.attrs(styles.siblingLink)}
              aria-label="Next species"
            >
              <span>{formatId(nextId)}</span>
              <Icon name="chevron-right" size="xs" />
            </a>
          {/if}
        </div>
      {/if}
    </div>

    {#if loading && !pokemon}
      <section {...stylex.attrs(styles.heroBanner, styles.pulse)}>
        <div {...stylex.attrs(styles.heroGrid)}>
          <div
            {...stylex.attrs(
              styles.artStage,
              dynamic.viewTransitionName(artTransitionName),
            )}
          >
            <div {...stylex.attrs(styles.skeletonImage)}></div>
          </div>
          <div {...stylex.attrs(styles.identityCol)}>
            <div {...stylex.attrs(styles.skeletonEyebrow)}></div>
            <div {...stylex.attrs(styles.skeletonTitle)}></div>
            <div {...stylex.attrs(styles.skeletonLine)}></div>
            <div {...stylex.attrs(styles.skeletonLine)}></div>
          </div>
        </div>
      </section>
      <div {...stylex.attrs(styles.skeletonGrid)}>
        <div {...stylex.attrs(styles.skeletonTile, styles.pulse)}></div>
        <div {...stylex.attrs(styles.skeletonTile, styles.pulse)}></div>
      </div>
    {:else if error && !pokemon}
      <div {...stylex.attrs(styles.errorState)}>
        {#if isNotFoundError}
          <EmptyState
            title="Pokémon not found"
            subtitle="That name or number doesn't match a Pokémon. Check the spelling or search the Pokédex."
          />
        {:else}
          <EmptyState
            title="Something went wrong"
            subtitle={error}
            actionLabel="Retry"
            onaction={retryDetail}
          />
        {/if}
        <a
          href={resolve("/")}
          {...stylex.attrs(styles.backLink, styles.errorBack)}
          >Back to Pokédex</a
        >
      </div>
    {:else if pokemon}
      <!-- Full-Width Atmospheric Hardware Hero Banner -->
      <section
        {...stylex.attrs(
          styles.heroBanner,
          dynamic.background(
            `linear-gradient(135deg, ${primaryColor}1a 0%, transparent 55%)`,
          ),
        )}
      >
        <span {...stylex.attrs(styles.watermark)}>
          {formatId(pokemon.species_id)}
        </span>

        <div {...stylex.attrs(styles.heroGrid)}>
          <div
            {...stylex.attrs(
              styles.artStage,
              dynamic.background(
                `radial-gradient(circle at 50% 45%, ${primaryColor}22 0%, transparent 72%)`,
              ),
              dynamic.viewTransitionName(artTransitionName),
            )}
          >
            <div {...stylex.attrs(styles.badgeRow)}>
              {#if pokemon.is_legendary}
                <a
                  href={resolve("/") + "?special=legendary"}
                  {...stylex.attrs(styles.rankBadge, shared.legendaryBadge)}
                  >Legendary</a
                >
              {/if}
              {#if pokemon.is_mythical}
                <a
                  href={resolve("/") + "?special=mythical"}
                  {...stylex.attrs(styles.rankBadge, shared.mythicalBadge)}
                  >Mythical</a
                >
              {/if}
            </div>
            <div
              {...stylex.attrs(
                styles.artGlow,
                dynamic.background(
                  `radial-gradient(circle, ${primaryColor}, transparent 70%)`,
                ),
              )}
            ></div>
            <PokemonImage
              src={heroArtwork}
              id={isShiny ? undefined : pokemon.id}
              alt={pokemon.name}
              lazy={false}
              fetchpriority="high"
              sx={styles.heroImage}
            />
            <div {...stylex.attrs(styles.artControls)}>
              {#if pokemon.sprites.other["official-artwork"].front_shiny}
                <button
                  type="button"
                  onclick={() => (isShiny = !isShiny)}
                  aria-pressed={isShiny}
                  {...stylex.attrs(styles.chip, isShiny && styles.chipActive)}
                >
                  <Icon name="sparkles" size="xs" />
                  <span>Shiny</span>
                </button>
              {/if}
              {#if pokemon.cries}
                <button
                  type="button"
                  onclick={() => playCry("latest")}
                  aria-pressed={playingCry === "latest"}
                  {...stylex.attrs(
                    styles.chip,
                    playingCry === "latest" && styles.chipActive,
                  )}
                  aria-label="Play cry"
                >
                  <Icon name="volume" size="xs" />
                  <span>{playingCry === "latest" ? "Playing" : "Cry"}</span>
                </button>
              {/if}
              {#if pokemon.cries_legacy}
                <button
                  type="button"
                  onclick={() => playCry("legacy")}
                  aria-pressed={playingCry === "legacy"}
                  {...stylex.attrs(
                    styles.chip,
                    playingCry === "legacy" && styles.chipActive,
                  )}
                  aria-label="Play legacy cry"
                >
                  <Icon name="volume" size="xs" />
                  <span>Legacy</span>
                </button>
              {/if}
            </div>
          </div>

          <div {...stylex.attrs(styles.identityCol)}>
            <div {...stylex.attrs(styles.idMetaRow)}>
              <span
                {...stylex.attrs(
                  styles.dexNumber,
                  dynamic.color(primaryTextColor),
                )}>{formatId(pokemon.species_id)}</span
              >
              {#if pokemon.id !== pokemon.species_id}
                <span {...stylex.attrs(styles.formId)}>form #{pokemon.id}</span>
              {/if}
              {#if pokemon.genus}
                <span {...stylex.attrs(styles.genus)}>· {pokemon.genus}</span>
              {/if}
            </div>

            <div>
              <h1
                bind:this={heroTitleEl}
                tabindex="-1"
                {...stylex.attrs(styles.name)}
              >
                {formatName(pokemon.name)}
              </h1>
              {#if pokemon.name !== pokemon.species_name}
                <p {...stylex.attrs(styles.formNote)}>
                  {formLabel(pokemon.name, pokemon.species_name)} form of {formatName(
                    pokemon.species_name,
                  )}
                </p>
              {/if}
            </div>

            <div {...stylex.attrs(styles.typeRow)}>
              {#each pokemon.types as type}
                <TypeBadge {type} size="md" />
              {/each}
            </div>

            {#if pokemon.flavor_text}
              <p {...stylex.attrs(styles.flavor)}>{pokemon.flavor_text}</p>
            {/if}

            <div {...stylex.attrs(styles.actionBar)}>
              <button
                type="button"
                onclick={() =>
                  pokemon &&
                  teamDock.toggle({
                    id: pokemon.id,
                    name: pokemon.name,
                    types: pokemon.types,
                  })}
                aria-pressed={inDock}
                {...stylex.attrs(
                  styles.chip,
                  styles.chipPrimary,
                  inDock && styles.chipActive,
                )}
              >
                <Icon name={inDock ? "check" : "plus"} size="xs" />
                <span>{inDock ? "In Team Tray" : "Add to Team"}</span>
              </button>
              <a
                href={`${resolve("/matchup")}?tab=compare&a=${pokemon.name}`}
                {...stylex.attrs(styles.chip)}
              >
                <Icon name="compare" size="xs" />
                <span>Compare</span>
              </a>
              <a
                href={`${resolve("/matchup")}?tab=calc&a=${pokemon.name}`}
                {...stylex.attrs(styles.chip)}
              >
                <Icon name="sword" size="xs" />
                <span>Damage Calc</span>
              </a>
              <button
                type="button"
                onclick={onFav}
                aria-pressed={fav}
                aria-label={fav
                  ? `Remove ${formatName(pokemon.name)} from favorites`
                  : `Save ${formatName(pokemon.name)} to favorites`}
                {...stylex.attrs(
                  styles.chip,
                  styles.chipIcon,
                  fav && styles.chipFav,
                )}
              >
                <Icon name={fav ? "star-filled" : "star"} size="xs" />
                <span>{fav ? "Saved" : "Save"}</span>
              </button>
              <Popover
                open={moreOpen}
                align="end"
                onClose={() => (moreOpen = false)}
                panelSx={styles.morePanel}
              >
                {#snippet trigger()}
                  <button
                    type="button"
                    data-popover-trigger
                    onclick={() => (moreOpen = !moreOpen)}
                    aria-expanded={moreOpen}
                    {...stylex.attrs(styles.moreSummary)}
                  >
                    <span>More</span>
                    <span aria-hidden="true">▾</span>
                  </button>
                {/snippet}
                {#snippet panel()}
                  <div {...stylex.attrs(styles.moreMenu)}>
                    <a
                      href={resolve("team-builder") + `?p=${teamParam}`}
                      onclick={() => (moreOpen = false)}
                      {...stylex.attrs(styles.moreItem)}
                    >
                      <Icon name="team" size="xs" />
                      <span>Open in Team Builder</span>
                    </a>
                    <button
                      type="button"
                      onclick={copyLink}
                      {...stylex.attrs(styles.moreItem)}
                    >
                      <Icon
                        name={linkStatus === "copied" ? "check" : "link"}
                        size="xs"
                      />
                      <span
                        >{linkStatus === "copied"
                          ? "Link copied!"
                          : linkStatus === "failed"
                            ? "Copy failed"
                            : "Copy share link"}</span
                      >
                    </button>
                  </div>
                {/snippet}
              </Popover>
              <span role="status" aria-live="polite" data-sr-only>
                {linkStatus === "copied"
                  ? "Link copied to clipboard"
                  : linkStatus === "failed"
                    ? "Could not copy link"
                    : ""}
              </span>
            </div>

            <div {...stylex.attrs(styles.telemetryStrip)}>
              {#each quickStats as stat}
                <div {...stylex.attrs(styles.telemetryCell)}>
                  <div {...stylex.attrs(styles.telemetryVal)}>{stat.value}</div>
                  <div {...stylex.attrs(styles.telemetryLabel)}>
                    {stat.label}
                  </div>
                </div>
              {/each}
            </div>

            {#if pokemon.pokedex_numbers.length > 0}
              {@const regionalDex = pokemon.pokedex_numbers}
              {@const dexLabel = (entry: { dex: string; number: number }) =>
                `${REGIONAL_DEX_LABELS[entry.dex] ?? formatName(entry.dex)} #${String(entry.number).padStart(3, "0")}`}
              {@const firstDex = regionalDex[0]}
              <div {...stylex.attrs(styles.dexRow)}>
                <span {...stylex.attrs(styles.dexPill)} title={firstDex.dex}>
                  {dexLabel(firstDex)}
                </span>
                {#if regionalDex.length > 1}
                  <Popover
                    open={dexOpen}
                    align="start"
                    onClose={() => (dexOpen = false)}
                    panelSx={styles.dexPanel}
                  >
                    {#snippet trigger()}
                      <button
                        type="button"
                        data-popover-trigger
                        onclick={() => (dexOpen = !dexOpen)}
                        aria-expanded={dexOpen}
                        {...stylex.attrs(styles.dexSummary)}
                      >
                        {regionalDexExtraLabel(regionalDex.length)}
                      </button>
                    {/snippet}
                    {#snippet panel()}
                      <div {...stylex.attrs(styles.dexExtra)}>
                        {#each regionalDex.slice(1) as entry}
                          <span
                            {...stylex.attrs(styles.dexPill)}
                            title={`${entry.dex} Pokédex`}
                            >{dexLabel(entry)}</span
                          >
                        {/each}
                      </div>
                    {/snippet}
                  </Popover>
                {/if}
              </div>
            {/if}
          </div>
        </div>

        {#if pokemon.forms?.length > 1}
          <div {...stylex.attrs(styles.formsStrip)}>
            <span {...stylex.attrs(styles.formsLabel)}>
              Forms ({pokemon.forms.length})
            </span>
            {#each pokemon.forms as form}
              <a
                href={resolve(`pokemon/${form.name}`)}
                aria-current={form.name === pokemon.name ? "page" : undefined}
                {...stylex.attrs(
                  styles.formCard,
                  form.name === pokemon.name
                    ? styles.formCardActive
                    : styles.formCardInactive,
                )}
              >
                <PokemonImage
                  src={form.image}
                  id={form.id}
                  alt={form.name}
                  lazy={false}
                  sx={styles.formImage}
                />
                <span>{formLabel(form.name, pokemon.species_name)}</span>
              </a>
            {/each}
          </div>
        {/if}
      </section>

      <nav
        aria-label="On this page"
        data-sticky-under-header
        {...stylex.attrs(styles.sectionNav)}
      >
        <a href="#stats" {...stylex.attrs(styles.sectionNavLink)}>Stats</a>
        <a href="#matchups" {...stylex.attrs(styles.sectionNavLink)}>Matchups</a
        >
        <a href="#moves" {...stylex.attrs(styles.sectionNavLink)}>Moves</a>
        <a href="#abilities" {...stylex.attrs(styles.sectionNavLink)}
          >Abilities</a
        >
        {#if pokemon.evolution?.children?.length}
          <a href="#evolution" {...stylex.attrs(styles.sectionNavLink)}
            >Evolution</a
          >
        {/if}
        {#if dexData.length > 0}
          <a href="#details" {...stylex.attrs(styles.sectionNavLink)}>Details</a
          >
        {/if}
        {#if pokemon.locations?.length}
          <a href="#encounters" {...stylex.attrs(styles.sectionNavLink)}
            >Encounters</a
          >
        {/if}
      </nav>

      <!-- Bento dashboard; DOM and CSS order match the section nav -->
      <div {...stylex.attrs(styles.bentoGrid)}>
        <!-- Stats & Radar -->
        <section id="stats" {...stylex.attrs(shared.panel, styles.bentoStats)}>
          <div {...stylex.attrs(styles.cardHead)}>
            <h2 {...stylex.attrs(styles.sectionTitle)}>
              {statMode === "base"
                ? "Base Stats & Profile"
                : statMode === "lv50"
                  ? "Level 50 Stat Ranges"
                  : "Level 100 Stat Ranges"}
            </h2>
            <div {...stylex.attrs(styles.statsHeadRight)}>
              <div {...stylex.attrs(styles.statModeGroup)}>
                {#each [{ id: "base", label: "Base" }, { id: "lv50", label: "Lv 50" }, { id: "lv100", label: "Lv 100" }] as mode}
                  <button
                    type="button"
                    onclick={() =>
                      (statMode = mode.id as "base" | "lv50" | "lv100")}
                    aria-pressed={statMode === mode.id}
                    {...stylex.attrs(
                      styles.statModeBtn,
                      statMode === mode.id && styles.statModeActive,
                    )}>{mode.label}</button
                  >
                {/each}
              </div>
              <span
                {...stylex.attrs(
                  styles.totalBadge,
                  dynamic.backgroundColor(`${primaryColor}22`),
                  dynamic.color(primaryTextColor),
                )}>BST {totalStats}</span
              >
            </div>
          </div>

          <div {...stylex.attrs(styles.statsLayout)}>
            <div {...stylex.attrs(styles.radarWrap)}>
              <RadarChart {pokemon} color={primaryColor} />
            </div>
            {#if statMode === "base"}
              <StatBars {pokemon} color={primaryColor} />
            {:else}
              {@const lv = statMode === "lv50" ? 50 : 100}
              <div {...stylex.attrs(styles.statRangeTable)}>
                <div
                  {...stylex.attrs(styles.statRangeRow, styles.statRangeHeader)}
                >
                  <span>Stat</span>
                  <span {...stylex.attrs(styles.statRangeBase)}>Base</span>
                  <span>Bar</span>
                  <span {...stylex.attrs(styles.statRangeValues)}
                    >Min - Max</span
                  >
                </div>
                {#each pokemon.stats as stat}
                  {@const isHp = stat.name === "hp"}
                  {@const minVal = statValue(stat.base_stat, lv, {
                    iv: 0,
                    ev: 0,
                    hp: isHp,
                    nature: isHp ? null : { up: null, down: stat.name },
                    statKey: stat.name,
                  })}
                  {@const maxVal = statValue(stat.base_stat, lv, {
                    iv: 31,
                    ev: 252,
                    hp: isHp,
                    nature: isHp ? null : { up: stat.name, down: null },
                    statKey: stat.name,
                  })}
                  <div {...stylex.attrs(styles.statRangeRow)}>
                    <span {...stylex.attrs(styles.statRangeLabel)}
                      >{STAT_LABELS[stat.name] ?? stat.name}</span
                    >
                    <span {...stylex.attrs(styles.statRangeBase)}
                      >{stat.base_stat}</span
                    >
                    <div {...stylex.attrs(styles.statRangeTrack)}>
                      <div
                        {...stylex.attrs(
                          styles.statRangeFill,
                          dynamic.width(
                            `${Math.min(100, (stat.base_stat / 255) * 100)}%`,
                          ),
                          dynamic.backgroundColor(primaryColor),
                        )}
                      ></div>
                    </div>
                    <span {...stylex.attrs(styles.statRangeValues)}
                      >{minVal} - {maxVal}</span
                    >
                  </div>
                {/each}
                <p {...stylex.attrs(styles.statRangeHint)}>
                  Min: 0 IV / 0 EV / −nature · Max: 31 IV / 252 EV / +nature
                </p>
              </div>
            {/if}
          </div>
        </section>

        <!-- Defensive Type Matchups -->
        <section
          id="matchups"
          {...stylex.attrs(shared.panel, styles.bentoMatchups)}
        >
          <div {...stylex.attrs(styles.cardHead)}>
            <h2 {...stylex.attrs(styles.sectionTitle)}>Defensive Matchups</h2>
          </div>
          <TypeMatchup effectiveness={pokemon.type_effectiveness} />
          {#if offensiveStab.strong.length || offensiveStab.weak.length || offensiveStab.immune.length}
            <div {...stylex.attrs(styles.offenseSection)}>
              <h3 {...stylex.attrs(styles.subSectionTitle)}>
                Offensive STAB Coverage
              </h3>
              <div {...stylex.attrs(styles.offenseRows)}>
                {#if offensiveStab.strong.length}
                  <MatchupRow
                    label="Hits 2×"
                    types={offensiveStab.strong}
                    color={MATCHUP_COLORS.strong}
                  />
                {/if}
                {#if offensiveStab.weak.length}
                  <MatchupRow
                    label="Resisted"
                    types={offensiveStab.weak}
                    color={MATCHUP_COLORS.weak}
                  />
                {/if}
                {#if offensiveStab.immune.length}
                  <MatchupRow
                    label="No effect"
                    types={offensiveStab.immune}
                    color={MATCHUP_COLORS.immune}
                  />
                {/if}
              </div>
            </div>
          {/if}
        </section>

        <!-- Full-Width Searchable Moves Ledger -->
        <section
          id="moves"
          bind:this={movesSectionEl}
          {...stylex.attrs(shared.panel, styles.bentoMoves)}
        >
          <div {...stylex.attrs(styles.cardHead)}>
            <h2 {...stylex.attrs(styles.sectionTitle)}>Learnable Moves</h2>
          </div>

          {#if movesLoading}
            <div {...stylex.attrs(styles.loadingWrap)}>
              <Pokeball spinning sx={styles.spinner} />
            </div>
          {:else if movesError}
            <EmptyState
              title="Moves unavailable"
              subtitle={movesError}
              actionLabel="Retry"
              onaction={loadMoves}
            />
          {:else if moves}
            <!-- svelte-ignore a11y_interactive_supports_focus -->
            <div
              role="tablist"
              aria-label="Move learn method"
              onkeydown={(e) =>
                tabListKeydown(
                  e,
                  visibleMoveTabs,
                  activeMoveTab,
                  (next) => (activeMoveTab = next),
                )}
              {...stylex.attrs(styles.moveTabs)}
            >
              {#each visibleMoveTabs as t}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMoveTab === t}
                  tabindex={activeMoveTab === t ? 0 : -1}
                  onclick={() => (activeMoveTab = t)}
                  {...stylex.attrs(
                    styles.moveTab,
                    activeMoveTab === t
                      ? styles.moveTabActive
                      : styles.moveTabInactive,
                    activeMoveTab === t
                      ? dynamic.backgroundColor(`${primaryColor}25`)
                      : null,
                  )}
                  >{MOVE_TAB_LABELS[t]} ({moveTabCounts[
                    t as keyof typeof moveTabCounts
                  ]})</button
                >
              {/each}
            </div>

            <div {...stylex.attrs(styles.moveControls)}>
              <input
                type="search"
                bind:value={moveSearch}
                placeholder="Filter moves..."
                aria-label="Filter moves"
                {...stylex.attrs(styles.moveSearch)}
              />
              <select
                data-branded
                bind:value={moveTypeFilter}
                aria-label="Filter moves by type"
                {...stylex.attrs(styles.moveSelect)}
              >
                <option value="">All types</option>
                {#each ALL_TYPES as t}
                  <option value={t}>{formatName(t)}</option>
                {/each}
              </select>
              <select
                data-branded
                bind:value={moveClassFilter}
                aria-label="Filter moves by category"
                {...stylex.attrs(styles.moveSelect)}
              >
                <option value="">All categories</option>
                <option value="physical">Physical</option>
                <option value="special">Special</option>
                <option value="status">Status</option>
              </select>
              <select
                data-branded
                bind:value={moveSort}
                aria-label="Sort moves"
                {...stylex.attrs(styles.moveSelect)}
              >
                <option value="default">Default order</option>
                <option value="power">Power ↓</option>
                <option value="accuracy">Accuracy ↓</option>
                <option value="name">Name A-Z</option>
              </select>
              <button
                type="button"
                aria-pressed={stabOnly}
                onclick={() => (stabOnly = !stabOnly)}
                {...stylex.attrs(
                  styles.stabBtn,
                  stabOnly && styles.stabBtnActive,
                )}
              >
                STAB only
              </button>
            </div>

            {#if filteredMoves.length === 0}
              <div {...stylex.attrs(styles.moveEmpty)}>
                No moves match the current filter.
              </div>
            {:else}
              <div {...stylex.attrs(styles.threeColGrid)}>
                {#each filteredMoves as m}
                  {@const stab = isStabMove(m)}
                  {@const effPow =
                    stab && m.power ? Math.floor(m.power * 1.5) : null}
                  <MoveTooltip move={m}>
                    {#snippet children()}
                      <div
                        {...stylex.attrs(
                          styles.moveRow,
                          stab && styles.moveRowStab,
                        )}
                      >
                        {#if activeMoveTab === "level_up"}
                          <span {...stylex.attrs(styles.moveLevel)}
                            >{m.level}</span
                          >
                        {/if}
                        <TypeBadge type={m.type} size="xs" tooltip={false} />
                        <span
                          title={formatName(m.damage_class)}
                          {...stylex.attrs(
                            styles.moveClassIcon,
                            m.damage_class === "physical"
                              ? styles.moveClassPhysical
                              : m.damage_class === "special"
                                ? styles.moveClassSpecial
                                : styles.moveClassStatus,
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
                          <span data-sr-only>{formatName(m.damage_class)}</span>
                        </span>
                        <a
                          href={`${resolve("/reference")}?tab=moves&q=${encodeURIComponent(m.name)}`}
                          {...stylex.attrs(styles.moveNameLink)}
                          >{formatName(m.name)}</a
                        >
                        {#if stab && !m.power}
                          <span {...stylex.attrs(styles.stabPill)}>STAB</span>
                        {/if}
                        <span {...stylex.attrs(styles.moveStats)}>
                          {#if effPow != null}<span
                              title={`Base ${m.power} · ${effPow} with 1.5× STAB`}
                              {...stylex.attrs(styles.stabPower)}
                              >{m.power}→{effPow}</span
                            >{:else}{m.power ?? "-"}{/if}/{m.accuracy ??
                            "-"}/{m.pp ?? "-"}
                        </span>
                        {#if m.power}
                          <a
                            href={`${resolve("/matchup")}?tab=calc&a=${pokemon?.name ?? ""}&move=${m.name}`}
                            title="Test in Damage Calculator"
                            aria-label={`Test ${formatName(m.name)} in Damage Calculator`}
                            data-hit-expand
                            {...stylex.attrs(styles.moveCalcLink)}
                          >
                            <Icon name="sword" size="xs" />
                          </a>
                        {/if}
                      </div>
                    {/snippet}
                  </MoveTooltip>
                {/each}
              </div>
            {/if}
          {:else}
            <div {...stylex.attrs(styles.loadingWrap)}>
              <Pokeball spinning sx={styles.spinner} />
            </div>
          {/if}
        </section>

        <!-- Abilities -->
        <section
          id="abilities"
          {...stylex.attrs(
            shared.panel,
            pokemon.evolution?.children?.length
              ? styles.bentoAbilities
              : styles.bentoFull,
          )}
        >
          <div {...stylex.attrs(styles.cardHead)}>
            <h2 {...stylex.attrs(styles.sectionTitle)}>Abilities</h2>
          </div>
          <div {...stylex.attrs(styles.abilityList)}>
            {#each pokemon.abilities as ability}
              <div
                {...stylex.attrs(
                  styles.abilityCard,
                  dynamic.backgroundColor(`${primaryColor}10`),
                  dynamic.borderColor(`${primaryColor}30`),
                )}
              >
                <div {...stylex.attrs(styles.abilityHead)}>
                  <a
                    href={`${resolve("/reference")}?tab=abilities&q=${encodeURIComponent(ability.name)}`}
                    title="View ability details"
                    {...stylex.attrs(styles.abilityName)}
                    >{formatName(ability.name)}</a
                  >
                  {#if ability.is_hidden}
                    <span {...stylex.attrs(styles.hiddenBadge)}>Hidden</span>
                  {/if}
                </div>
                {#if ability.description}
                  <p {...stylex.attrs(styles.abilityDesc)}>
                    {ability.description}
                  </p>
                {/if}
              </div>
            {/each}
          </div>
        </section>

        <!-- Evolution Chain -->
        {#if pokemon.evolution?.children?.length}
          <section
            id="evolution"
            {...stylex.attrs(shared.panel, styles.bentoEvo)}
          >
            <div {...stylex.attrs(styles.cardHead)}>
              <h2 {...stylex.attrs(styles.sectionTitle)}>Evolution Chain</h2>
            </div>
            <EvolutionChain
              stage={pokemon.evolution}
              currentName={pokemon.name}
              color={primaryColor}
            />
          </section>
        {/if}

        <!-- Pokédex Data -->
        {#if dexData.length > 0}
          <section
            id="details"
            {...stylex.attrs(
              shared.panel,
              pokemon.locations?.length ? styles.bentoHalf : styles.bentoFull,
            )}
          >
            <div {...stylex.attrs(styles.cardHead)}>
              <h2 {...stylex.attrs(styles.sectionTitle)}>
                Training & Breeding
              </h2>
            </div>
            <div {...stylex.attrs(styles.dataGrid)}>
              {#each dexData as entry}
                <div>
                  <div {...stylex.attrs(styles.dataLabel)}>{entry.label}</div>
                  <div
                    {...stylex.attrs(
                      styles.dataValue,
                      entry.capitalize && styles.capitalize,
                    )}
                  >
                    {entry.value}
                  </div>
                </div>
              {/each}
            </div>
          </section>
        {/if}

        <!-- Encounter Locations, grouped by encounter method/chance -->
        {#if pokemon.locations?.length}
          <section
            id="encounters"
            {...stylex.attrs(shared.panel, styles.bentoHalf)}
          >
            <div {...stylex.attrs(styles.cardHead)}>
              <h2 {...stylex.attrs(styles.sectionTitle)}>Wild Encounters</h2>
              <span {...stylex.attrs(styles.encounterMeta)}
                >{pokemon.locations.length} areas</span
              >
            </div>
            <div {...stylex.attrs(styles.encounterGroups)}>
              {#each encounterGroups as group}
                {@const label = `${group.method}${group.chance != null ? ` · ${group.chance}%` : ""}`}
                <div {...stylex.attrs(styles.encounterGroup)}>
                  <div {...stylex.attrs(styles.locMethod)}>{label}</div>
                  {#if group.areas.length <= 4}
                    <div {...stylex.attrs(styles.encounterAreas)}>
                      {#each group.areas as area}
                        <span {...stylex.attrs(styles.locCard)}>{area}</span>
                      {/each}
                    </div>
                  {:else}
                    <details {...stylex.attrs(styles.encounterDetails)}>
                      <summary {...stylex.attrs(styles.encounterSummary)}>
                        {group.areas.length} areas · {group.areas
                          .slice(0, 2)
                          .join(", ")}…
                      </summary>
                      <div {...stylex.attrs(styles.encounterAreas)}>
                        {#each group.areas as area}
                          <span {...stylex.attrs(styles.locCard)}>{area}</span>
                        {/each}
                      </div>
                    </details>
                  {/if}
                </div>
              {/each}
            </div>
          </section>
        {/if}
      </div>
    {/if}
  </div>
</div>
