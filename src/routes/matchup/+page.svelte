<script lang="ts">
  import { navigating, page } from "$app/state";
  import { resolve } from "$app/paths";
  import { getAutocompleteList } from "#lib/api.js";
  import { pageUrlSync, selectPokemonSlot } from "#lib/url-state.js";
  import { formatName, type PokemonDetail } from "#lib/pokemon-types.js";
  import { tabListKeydown } from "#lib/utils.js";
  import ComparePanel from "#lib/components/matchup/ComparePanel.svelte";
  import DamageCalcPanel, {
    CALC_PARAM_KEYS,
  } from "#lib/components/matchup/DamageCalcPanel.svelte";
  import { swapCalcParams } from "#lib/components/matchup/calc-params.js";
  import ClearButton from "#lib/components/ClearButton.svelte";
  import Icon, { type IconName } from "#lib/components/Icon.svelte";
  import { onDestroy, onMount, untrack } from "svelte";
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
  const initialParams = untrack(() => page.url.searchParams);
  let loadingA = $state(
    Boolean(initialParams.get("a") ?? initialParams.get("att")),
  );
  let loadingB = $state(
    Boolean(initialParams.get("b") ?? initialParams.get("def")),
  );
  let errorA = $state("");
  let errorB = $state("");
  type SlotRequest = {
    seq: number;
    manual: boolean;
    manualUrl: string | null;
    requested: string | null;
  };
  const reqA: SlotRequest = {
    seq: 0,
    manual: false,
    manualUrl: null,
    requested: null,
  };
  const reqB: SlotRequest = {
    seq: 0,
    manual: false,
    manualUrl: null,
    requested: null,
  };
  function invalidateSlot(req: SlotRequest) {
    req.seq++;
    req.manual = false;
    req.manualUrl = null;
    req.requested = null;
  }
  const matchupPath = resolve("/matchup");
  let destroyed = false;
  function isOnMatchup() {
    return !destroyed && page.url.pathname === matchupPath;
  }
  function isLeavingMatchup() {
    const target = navigating?.to?.url.pathname;
    return !!target && target !== matchupPath;
  }
  function canSync() {
    return isOnMatchup() && !isLeavingMatchup();
  }
  function readSlotUrl(
    sp: Pick<URLSearchParams, "get">,
    key: string,
    legacyKey: string,
  ): string {
    return sp.get(key) ?? sp.get(legacyKey) ?? "";
  }
  function activeSearchParams() {
    const pending =
      navigating?.to?.url.pathname === page.url.pathname
        ? navigating.to.url.searchParams
        : null;
    return pending ?? page.url.searchParams;
  }
  function currentSlotUrl(key: string, legacyKey: string): string {
    const sp = untrack(() => page.url.searchParams);
    return readSlotUrl(sp, key, legacyKey);
  }
  function effectiveSlotUrl(key: string, legacyKey: string): string {
    const pending =
      navigating?.to?.url.pathname === page.url.pathname
        ? navigating.to.url.search
        : null;
    return readSlotUrl(
      new URLSearchParams(pending ?? page.url.search),
      key,
      legacyKey,
    );
  }
  let calcPanelRef = $state<{
    swapSides: () => URLSearchParams;
    resetCalc: () => void;
  } | null>(null);

  const sync = pageUrlSync("/matchup");

  let activeTab = $derived<MatchupTab>(
    page.url.searchParams.get("tab") === "calc" ? "calc" : "compare",
  );

  onMount(async () => {
    const names = (await getAutocompleteList()).results;
    if (isOnMatchup() && !isLeavingMatchup()) allNames = names;
  });

  onDestroy(() => {
    destroyed = true;
    invalidateSlot(reqA);
    invalidateSlot(reqB);
  });

  $effect(() => {
    const sp = activeSearchParams();
    if (!isOnMatchup() || isLeavingMatchup()) return;
    const a = readSlotUrl(sp, "a", "att");
    const b = readSlotUrl(sp, "b", "def");
    syncSlotAFromUrl(a);
    syncSlotBFromUrl(b);
  });

  function syncSlotAFromUrl(urlValue: string) {
    const wasManual = reqA.manual;
    const hadSelection =
      wasManual || untrack(() => pokemonA) !== null || reqA.requested !== null;
    if (reqA.manual) {
      if (reqA.manualUrl === urlValue) return;
      invalidateSlot(reqA);
      loadingA = false;
    }
    if (!urlValue) {
      invalidateSlot(reqA);
      pokemonA = null;
      if (hadSelection) searchA = "";
      errorA = "";
      loadingA = false;
    } else if (
      untrack(() => pokemonA?.name) !== urlValue &&
      reqA.requested !== urlValue
    ) {
      void selectPokemonA(urlValue, { manual: false, skipSync: true });
    }
  }

  function syncSlotBFromUrl(urlValue: string) {
    const wasManual = reqB.manual;
    const hadSelection =
      wasManual || untrack(() => pokemonB) !== null || reqB.requested !== null;
    if (reqB.manual) {
      if (reqB.manualUrl === urlValue) return;
      invalidateSlot(reqB);
      loadingB = false;
    }
    if (!urlValue) {
      invalidateSlot(reqB);
      pokemonB = null;
      if (hadSelection) searchB = "";
      errorB = "";
      loadingB = false;
    } else if (
      untrack(() => pokemonB?.name) !== urlValue &&
      reqB.requested !== urlValue
    ) {
      void selectPokemonB(urlValue, { manual: false, skipSync: true });
    }
  }

  function selectTab(next: MatchupTab) {
    if (destroyed || next === activeTab) return;
    if (!canSync()) return;
    sync.pushMerged(new URLSearchParams({ tab: next }));
  }

  async function selectPokemonA(
    name: string,
    opts: { manual?: boolean; skipSync?: boolean } = {},
  ) {
    if (!canSync()) return;
    const manual = opts.manual ?? true;
    const token = ++reqA.seq;
    reqA.manual = manual;
    reqA.manualUrl = manual ? currentSlotUrl("a", "att") : null;
    reqA.requested = name;
    searchA = name;
    errorA = "";
    await selectPokemonSlot(name, {
      isCurrent: () =>
        token === reqA.seq &&
        !destroyed &&
        page.url.pathname === matchupPath &&
        !isLeavingMatchup(),
      setLoading: (v) => {
        if (!destroyed && token === reqA.seq) loadingA = v;
      },
      apply: (p) => {
        if (!canSync() || token !== reqA.seq) return;
        if (manual && reqA.manualUrl !== null) {
          const nextUrl = effectiveSlotUrl("a", "att");
          if (nextUrl !== reqA.manualUrl) {
            invalidateSlot(reqA);
            loadingA = false;
            if (!nextUrl) searchA = "";
            return;
          }
        }
        reqA.manual = false;
        reqA.manualUrl = null;
        reqA.requested = null;
        pokemonA = p;
        searchA = p.name;
        errorA = "";
        if (!opts.skipSync) {
          sync.pushMerged(new URLSearchParams({ a: p.name }), ["att"]);
        }
      },
      onError: (msg) => {
        if (!canSync() || token !== reqA.seq) return;
        if (manual && reqA.manualUrl !== null) {
          const nextUrl = effectiveSlotUrl("a", "att");
          if (nextUrl !== reqA.manualUrl) {
            invalidateSlot(reqA);
            loadingA = false;
            if (!nextUrl) searchA = "";
            return;
          }
        }
        reqA.manual = false;
        reqA.manualUrl = null;
        reqA.requested = null;
        errorA = msg;
      },
    });
  }

  async function selectPokemonB(
    name: string,
    opts: { manual?: boolean; skipSync?: boolean } = {},
  ) {
    if (!canSync()) return;
    const manual = opts.manual ?? true;
    const token = ++reqB.seq;
    reqB.manual = manual;
    reqB.manualUrl = manual ? currentSlotUrl("b", "def") : null;
    reqB.requested = name;
    searchB = name;
    errorB = "";
    await selectPokemonSlot(name, {
      isCurrent: () =>
        token === reqB.seq &&
        !destroyed &&
        page.url.pathname === matchupPath &&
        !isLeavingMatchup(),
      setLoading: (v) => {
        if (!destroyed && token === reqB.seq) loadingB = v;
      },
      apply: (p) => {
        if (!canSync() || token !== reqB.seq) return;
        if (manual && reqB.manualUrl !== null) {
          const nextUrl = effectiveSlotUrl("b", "def");
          if (nextUrl !== reqB.manualUrl) {
            invalidateSlot(reqB);
            loadingB = false;
            if (!nextUrl) searchB = "";
            return;
          }
        }
        reqB.manual = false;
        reqB.manualUrl = null;
        reqB.requested = null;
        pokemonB = p;
        searchB = p.name;
        errorB = "";
        if (!opts.skipSync) {
          sync.pushMerged(new URLSearchParams({ b: p.name }), ["def"]);
        }
      },
      onError: (msg) => {
        if (!canSync() || token !== reqB.seq) return;
        if (manual && reqB.manualUrl !== null) {
          const nextUrl = effectiveSlotUrl("b", "def");
          if (nextUrl !== reqB.manualUrl) {
            invalidateSlot(reqB);
            loadingB = false;
            if (!nextUrl) searchB = "";
            return;
          }
        }
        reqB.manual = false;
        reqB.manualUrl = null;
        reqB.requested = null;
        errorB = msg;
      },
    });
  }

  function swapPokemon() {
    if (!canSync() || (!pokemonA && !pokemonB)) return;
    invalidateSlot(reqA);
    invalidateSlot(reqB);
    loadingA = false;
    loadingB = false;
    const prevA = pokemonA;
    const prevB = pokemonB;
    pokemonA = prevB;
    pokemonB = prevA;
    searchA = prevB?.name ?? "";
    searchB = prevA?.name ?? "";
    errorA = "";
    errorB = "";
    // Swap calc inputs first, then commit the swapped pair and the new calc
    // params in a single URL update. On the Compare tab, transform the calc
    // params currently in the URL so they follow the swapped Pokemon too.
    let calcParams: URLSearchParams;
    if (activeTab === "calc" && calcPanelRef) {
      calcParams = calcPanelRef.swapSides();
    } else {
      const pendingSearch =
        navigating?.to?.url.pathname === page.url.pathname
          ? navigating.to.url.search
          : null;
      const swapped = swapCalcParams(
        new URLSearchParams(pendingSearch ?? page.url.search),
      );
      calcParams = new URLSearchParams();
      for (const k of CALC_PARAM_KEYS) {
        const v = swapped.get(k);
        if (v) calcParams.set(k, v);
      }
    }
    const params = new URLSearchParams(calcParams);
    if (pokemonA) params.set("a", pokemonA.name);
    if (pokemonB) params.set("b", pokemonB.name);
    if (canSync()) {
      sync.pushMerged(params, [...CALC_PARAM_KEYS, "a", "b", "att", "def"]);
    }
  }

  function clearAll() {
    if (!canSync()) return;
    invalidateSlot(reqA);
    invalidateSlot(reqB);
    loadingA = false;
    loadingB = false;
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
      return `${formatName(pokemonA.name)} vs ${formatName(pokemonB.name)} - ${mode} - PokéRemote`;
    }
    return `${mode} - Compare & Calc - PokéRemote`;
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
          Compare stats, radar profiles, and type matchups - or switch straight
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
    data-scroll-fade="x"
    onkeydown={(e) =>
      tabListKeydown(
        e,
        TABS.map((t) => t.id),
        activeTab,
        selectTab,
      )}
    {...stylex.attrs(shared.tabBar, styles.tabBar)}
  >
    {#each TABS as t}
      <button
        type="button"
        id={`matchup-tab-${t.id}`}
        role="tab"
        aria-selected={activeTab === t.id}
        aria-controls={activeTab === t.id ? `matchup-panel-${t.id}` : undefined}
        tabindex={activeTab === t.id ? 0 : -1}
        onclick={() => selectTab(t.id)}
        {...stylex.attrs(shared.tab, activeTab === t.id && shared.tabActive)}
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
