<script lang="ts">
  import { page } from "$app/state";
  import { getAutocompleteList } from "#lib/api.js";
  import { pageUrlSync, selectPokemonSlot } from "#lib/url-state.js";
  import { formatName, type PokemonDetail } from "#lib/pokemon-types.js";
  import { tabListKeydown } from "#lib/utils.js";
  import ComparePanel from "#lib/components/matchup/ComparePanel.svelte";
  import DamageCalcPanel, {
    CALC_PARAM_KEYS,
  } from "#lib/components/matchup/DamageCalcPanel.svelte";
  import ClearButton from "#lib/components/ClearButton.svelte";
  import Icon, { type IconName } from "#lib/components/Icon.svelte";
  import { onMount, untrack } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { styles } from "./styles";

  type MatchupTab = "compare" | "calc";

  const TABS: { id: MatchupTab; label: string; icon: IconName }[] = [
    { id: "compare", label: "Compare Stats", icon: "compare" },
    { id: "calc", label: "Damage Calc", icon: "sword" },
  ];

  let allNames = $state<{ name: string; id: number }[]>([]);
  let searchA = $state("");
  let searchB = $state("");
  let pokemonA = $state<PokemonDetail | null>(null);
  let pokemonB = $state<PokemonDetail | null>(null);
  let loadingA = $state(false);
  let loadingB = $state(false);
  let errorA = $state("");
  let errorB = $state("");
  let effectGen = 0;
  let calcPanelRef = $state<{
    swapSides: () => URLSearchParams;
    resetCalc: () => void;
  } | null>(null);

  const sync = pageUrlSync("/matchup");

  let activeTab = $derived<MatchupTab>(
    page.url.searchParams.get("tab") === "calc" ? "calc" : "compare",
  );

  onMount(async () => {
    allNames = (await getAutocompleteList()).results;
  });

  $effect(() => {
    const gen = ++effectGen;
    const sp = page.url.searchParams;
    const a = sp.get("a") ?? sp.get("att");
    const b = sp.get("b") ?? sp.get("def");
    if (!a) {
      pokemonA = null;
      searchA = "";
      errorA = "";
    } else if (untrack(() => pokemonA?.name) !== a) {
      void selectPokemonA(a, gen, true);
    }
    if (!b) {
      pokemonB = null;
      searchB = "";
      errorB = "";
    } else if (untrack(() => pokemonB?.name) !== b) {
      void selectPokemonB(b, gen, true);
    }
  });

  function selectTab(next: MatchupTab) {
    if (next === activeTab) return;
    sync.pushMerged(new URLSearchParams({ tab: next }));
  }

  async function selectPokemonA(
    name: string,
    gen?: number,
    skipSync?: boolean,
  ) {
    searchA = name;
    errorA = "";
    await selectPokemonSlot(name, {
      gen,
      effectGen,
      setLoading: (v) => (loadingA = v),
      apply: (p) => {
        pokemonA = p;
        if (!skipSync) {
          sync.pushMerged(new URLSearchParams({ a: p.name }), ["att"]);
        }
      },
      onError: (msg) => (errorA = msg),
    });
  }

  async function selectPokemonB(
    name: string,
    gen?: number,
    skipSync?: boolean,
  ) {
    searchB = name;
    errorB = "";
    await selectPokemonSlot(name, {
      gen,
      effectGen,
      setLoading: (v) => (loadingB = v),
      apply: (p) => {
        pokemonB = p;
        if (!skipSync) {
          sync.pushMerged(new URLSearchParams({ b: p.name }), ["def"]);
        }
      },
      onError: (msg) => (errorB = msg),
    });
  }

  function swapPokemon() {
    if (!pokemonA && !pokemonB) return;
    const prevA = pokemonA;
    const prevB = pokemonB;
    pokemonA = prevB;
    pokemonB = prevA;
    searchA = prevB?.name ?? "";
    searchB = prevA?.name ?? "";
    errorA = "";
    errorB = "";
    // Swap calc inputs first, then commit the swapped pair and the new calc
    // params in a single URL update.
    const params = new URLSearchParams(calcPanelRef?.swapSides());
    if (pokemonA) params.set("a", pokemonA.name);
    if (pokemonB) params.set("b", pokemonB.name);
    sync.pushMerged(params, [...CALC_PARAM_KEYS, "a", "b", "att", "def"]);
  }

  function clearAll() {
    pokemonA = null;
    pokemonB = null;
    searchA = "";
    searchB = "";
    errorA = "";
    errorB = "";
    calcPanelRef?.resetCalc();
    sync.clearPageState();
    const params = new URLSearchParams();
    if (activeTab === "calc") params.set("tab", "calc");
    sync.push(params);
  }

  let pageTitle = $derived.by(() => {
    const mode = activeTab === "calc" ? "Damage Calc" : "Compare";
    if (pokemonA && pokemonB) {
      return `${formatName(pokemonA.name)} vs ${formatName(pokemonB.name)} — ${mode} — PokéRemote`;
    }
    return `${mode} — Compare & Calc — PokéRemote`;
  });
</script>

<svelte:head>
  <title>{pageTitle}</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell, styles.shell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <div {...stylex.attrs(styles.heroRow)}>
      <div>
        <h1 {...stylex.attrs(shared.toolHeroTitle)}>Compare &amp; Calc</h1>
        <p {...stylex.attrs(shared.toolHeroText)}>
          Compare stats, radar profiles, and type matchups — or switch straight
          to the damage calculator without re-picking the pair.
        </p>
      </div>
      <div {...stylex.attrs(styles.heroActions)}>
        <button
          type="button"
          onclick={swapPokemon}
          disabled={!pokemonA && !pokemonB}
          {...stylex.attrs(styles.actionBtn)}
        >
          <Icon name="swap" size="xs" />
          <span>Swap sides</span>
        </button>
        <ClearButton onclick={clearAll} />
      </div>
    </div>
  </div>

  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div
    role="tablist"
    aria-label="Compare and damage calc view"
    onkeydown={(e) =>
      tabListKeydown(
        e,
        TABS.map((t) => t.id),
        activeTab,
        selectTab,
      )}
    {...stylex.attrs(styles.tabBar)}
  >
    {#each TABS as t}
      <button
        type="button"
        id={`matchup-tab-${t.id}`}
        role="tab"
        aria-selected={activeTab === t.id}
        aria-controls={`matchup-panel-${t.id}`}
        tabindex={activeTab === t.id ? 0 : -1}
        onclick={() => selectTab(t.id)}
        {...stylex.attrs(styles.tab, activeTab === t.id && styles.tabActive)}
      >
        <Icon name={t.icon} size="xs" />
        <span>{t.label}</span>
      </button>
    {/each}
  </div>

  <div
    role="tabpanel"
    id={`matchup-panel-${activeTab}`}
    aria-labelledby={`matchup-tab-${activeTab}`}
  >
    {#if activeTab === "compare"}
      <ComparePanel
        {allNames}
        bind:searchA
        bind:searchB
        {pokemonA}
        {pokemonB}
        {loadingA}
        {loadingB}
        slotError={errorA || errorB}
        onSelectA={(n) => selectPokemonA(n)}
        onSelectB={(n) => selectPokemonB(n)}
      />
    {:else}
      <DamageCalcPanel
        bind:this={calcPanelRef}
        {allNames}
        bind:searchAtt={searchA}
        bind:searchDef={searchB}
        attacker={pokemonA}
        defender={pokemonB}
        loadingAtt={loadingA}
        loadingDef={loadingB}
        attError={errorA}
        defError={errorB}
        onSelectAttacker={(n) => selectPokemonA(n)}
        onSelectDefender={(n) => selectPokemonB(n)}
        {sync}
      />
    {/if}
  </div>
</div>
