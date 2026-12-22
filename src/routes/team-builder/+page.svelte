<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    getPokemonDetail,
    getPokemonMetadata,
    getAutocompleteList,
    type AbilitySummary,
  } from "#lib/api.js";
  import { pageUrlSync, selectPokemonSlot } from "#lib/url-state.js";
  import {
    ALL_TYPES,
    TYPE_CHART,
    COMMON_BATTLE_ITEMS,
    NATURES,
    NATURES_MODIFIERS,
    NATURE_STAT_MODS,
    NATURE_OPTIONS,
    STAT_DEFS,
    formatName,
    spriteUrl,
    statValue,
    typeColor,
    typeTextColor,
    type MoveDetail,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import {
    parseShowdownTeam,
    formatShowdownSet,
    showdownNameToApi,
    moveNameToApi,
    abilityNameToApi,
  } from "#lib/showdown.js";
  import {
    initSet,
    padMoves,
    encodeSets,
    decodeSets,
    setHasContent,
    type TeamSet,
  } from "#lib/team-sets.js";
  import {
    saveTeam,
    deleteSavedTeam,
    replaceSavedTeams,
    getSavedTeams,
    zeroEvs,
    evTotal,
    evsLine,
    evsEncode,
    setEvValue,
    type EvSpread,
    type SavedTeam,
  } from "#lib/storage.js";
  import PokemonSearch from "#lib/components/PokemonSearch.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import MoveTooltip from "#lib/components/MoveTooltip.svelte";
  import Tooltip from "#lib/components/Tooltip.svelte";
  import Dropdown from "#lib/components/Dropdown.svelte";
  import EVInput from "#lib/components/EVInput.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import ClearButton from "#lib/components/ClearButton.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { quickInspector } from "#lib/inspector.svelte.js";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { toast } from "#lib/toast.svelte.js";
  import { clamp, flashCopy, type CopyStatus } from "#lib/utils.js";
  import { onDestroy, onMount, tick } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let allNames: { name: string; id: number }[] = $state([]);
  let search = $state("");
  let team: PokemonDetail[] = $state([]);
  let loading = $state(false);
  let teamName = $state("My Team");
  let saved = $state<ReturnType<typeof getSavedTeams>>([]);
  let copyStatus = $state<CopyStatus>("idle");
  let slotError = $state("");

  let editingIndex = $state<number | null>(null);
  let editLoading = $state(false);
  let editError = $state("");
  let loadingTeam = $state(false);
  let teamError = $state("");
  let metadataWarning = $state<string[]>([]);
  let editGen = 0;
  let rosterEpoch = 0;
  let pendingAdds = 0;
  let addSeq = 0;
  let latestAddId = 0;
  let addErrorId = 0;
  let destroyed = false;

  let moveOptions = $state<MoveDetail[]>([]);
  let abilityOptions = $state<AbilitySummary[]>([]);
  let metaCache = $state<
    Record<string, { moves: MoveDetail[]; abilities: AbilitySummary[] }>
  >({});
  let sets = $state<TeamSet[]>([]);
  let evWarning = $state("");
  let showImport = $state(false);
  let importText = $state("");
  let importError = $state("");
  let importLoading = $state(false);
  let showdownStatus = $state<CopyStatus>("idle");
  let previewLevel = $state(50);
  let dockSyncEnabled = $state(false);
  let clearSnapshot = $state<{
    team: PokemonDetail[];
    sets: TeamSet[];
    teamName: string;
  } | null>(null);
  let importTextarea = $state<HTMLTextAreaElement | null>(null);
  let searchPanelEl = $state<HTMLElement | null>(null);
  const busy = $derived(loadingTeam || loading || importLoading);

  function focusTeamSearch() {
    const input = searchPanelEl?.querySelector<HTMLInputElement>("input");
    searchPanelEl?.scrollIntoView({ block: "center", behavior: "smooth" });
    input?.focus({ preventScroll: true });
  }

  const SAMPLE_TEAM = [
    "garchomp",
    "dragapult",
    "corviknight",
    "gholdengo",
    "blissey",
    "gyarados",
  ];

  const sync = pageUrlSync("/team-builder");

  type RosterSnapshot = {
    team: PokemonDetail[];
    sets: TeamSet[];
    teamName: string;
    dockSyncEnabled: boolean;
  };

  function snapshotRoster(): RosterSnapshot {
    return {
      team: [...team],
      sets: sets.map((s) => ({ ...s, moves: [...s.moves], evs: { ...s.evs } })),
      teamName,
      dockSyncEnabled,
    };
  }

  function restoreRosterSnapshot(snapshot: RosterSnapshot) {
    team = snapshot.team;
    sets = snapshot.sets;
    teamName = snapshot.teamName;
    dockSyncEnabled = snapshot.dockSyncEnabled;
  }

  function onBuilderAlive(): boolean {
    return !destroyed && page.url.pathname === resolve("/team-builder");
  }

  function isActive(epoch = rosterEpoch): boolean {
    return onBuilderAlive() && epoch === rosterEpoch;
  }

  function invalidateRosterEpoch() {
    rosterEpoch++;
    pendingAdds = 0;
    loading = false;
  }

  /** Prepare a roster load: snapshot the board, pause tray sync, clear errors. */
  function beginRosterLoad(): RosterSnapshot {
    const previous = snapshotRoster();
    loadingTeam = true;
    dockSyncEnabled = false;
    invalidateRosterEpoch();
    closeEditor();
    slotError = "";
    teamError = "";
    metadataWarning = [];
    return previous;
  }

  /** Clear in-flight load/import flags and abort any pending async roster work. */
  function cancelRosterWork() {
    invalidateRosterEpoch();
    loadingTeam = false;
    importLoading = false;
    loading = false;
    pendingAdds = 0;
    closeEditor();
  }

  /** Saved Team Builder sets aligned to the given species names. */
  function savedBuilderSetsFor(names: string[]): TeamSet[] | null {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(`pageState:${page.url.pathname}`);
    } catch {
      return null;
    }
    if (!raw) return null;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(raw);
    } catch {
      return null;
    }
    const savedP = (params.get("p") ?? "").split(",").filter(Boolean);
    const rawSets = params.get("s");
    if (savedP.length === 0 || !rawSets) return null;
    let savedSets: TeamSet[];
    try {
      savedSets = decodeSets(rawSets);
    } catch {
      return null;
    }
    const aligned = names.map((name) => {
      const idx = savedP.indexOf(name);
      return idx >= 0 && savedSets[idx] ? savedSets[idx] : initSet();
    });
    return aligned.some(setHasContent) ? aligned : null;
  }

  function metadataIsComplete(
    name: string,
    meta: { moves: MoveDetail[]; abilities: AbilitySummary[] },
  ): boolean {
    if (meta.moves.length === 0 && meta.abilities.length === 0) return false;
    const idx = team.findIndex((p) => p.name === name);
    const member = idx >= 0 ? team[idx] : undefined;
    const set = idx >= 0 ? sets[idx] : undefined;
    const expectedMoves = member?.moves_count ?? 0;
    const needsMoves = expectedMoves > 0 || !!set?.moves.some(Boolean);
    if (needsMoves && meta.moves.length === 0) return false;
    if (expectedMoves > 0 && meta.moves.length < expectedMoves) return false;
    const needsAbilities =
      (member?.abilities.length ?? 0) > 0 || !!set?.ability;
    if (needsAbilities && meta.abilities.length === 0) return false;
    if (
      set &&
      set.moves.some(
        (selected) => selected && !meta.moves.some((o) => o.name === selected),
      )
    ) {
      return false;
    }
    return true;
  }

  function pruneMetadataWarning() {
    if (metadataWarning.length === 0) return;
    metadataWarning = metadataWarning.filter((name) => {
      if (!team.some((p) => p.name === name)) return false;
      const meta = metaCache[name];
      return !meta || !metadataIsComplete(name, meta);
    });
  }

  async function fetchMemberMetadata(name: string) {
    try {
      const meta = await getPokemonMetadata(name);
      const result = { moves: meta.moves, abilities: meta.abilities };
      if (!metadataIsComplete(name, result)) return null;
      return result;
    } catch {
      return null;
    }
  }

  async function prefetchSetMetadata(
    names: string[],
    setList: TeamSet[],
    epoch: number,
  ): Promise<string[]> {
    const needed = Array.from(
      new Set(
        names.filter((name, i) => {
          const set = setList[i];
          return (
            !metaCache[name] &&
            !!set &&
            (set.moves.some(Boolean) || !!set.ability)
          );
        }),
      ),
    );
    const failed: string[] = [];
    await Promise.all(
      needed.map(async (name) => {
        const meta = await fetchMemberMetadata(name);
        if (!isActive(epoch)) return;
        if (meta) metaCache[name] = meta;
        else failed.push(name);
      }),
    );
    return isActive(epoch) ? failed : [];
  }

  async function fetchTeamDetails(
    names: string[],
    epoch: number,
  ): Promise<{ loaded: PokemonDetail[]; failed: string[] } | null> {
    const requested = names.slice(0, 6);
    const results = await Promise.all(
      requested.map(async (name) => {
        try {
          return { name, detail: await getPokemonDetail(name) };
        } catch {
          return { name, detail: null };
        }
      }),
    );
    if (!isActive(epoch)) return null;
    const seen = new Set<number>();
    const loaded: PokemonDetail[] = [];
    const failed: string[] = [];
    for (const result of results) {
      if (!result.detail) {
        failed.push(result.name);
        continue;
      }
      if (seen.has(result.detail.id)) continue;
      seen.add(result.detail.id);
      loaded.push(result.detail);
    }
    return { loaded, failed };
  }

  function metadataErrorMessage(failedMeta: string[]): string {
    return `Couldn't load move and ability data for ${failedMeta.map(formatName).join(", ")}. Coverage and move details may be incomplete; open a slot or reload to retry.`;
  }

  let combinedTeamError = $derived.by(() => {
    const parts: string[] = [];
    if (teamError) parts.push(teamError);
    if (metadataWarning.length > 0) {
      parts.push(metadataErrorMessage(metadataWarning));
    }
    return parts.join(" ");
  });

  async function preloadTrayTeam(
    initialTray: { id: number; name: string; types: string[] }[],
  ): Promise<boolean> {
    const names = initialTray.map((m) => m.name);
    const previous = beginRosterLoad();
    const epoch = rosterEpoch;
    team = [];
    sets = [];
    teamName = "My Team";
    let applied = false;
    try {
      const fetched = await fetchTeamDetails(names, epoch);
      if (!fetched) return false;
      const { loaded, failed } = fetched;
      if (loaded.length === 0) {
        restoreRosterSnapshot(previous);
        teamError =
          failed.length > 0
            ? `Couldn't load ${failed.map(formatName).join(", ")}. Check your connection and try again.`
            : "Couldn't load the team. Check your connection and try again.";
        return false;
      }
      team = loaded;
      applied = true;
      sets = team.map(() => initSet());
      const recovered = savedBuilderSetsFor(team.map((p) => p.name));
      if (recovered) sets = recovered;
      const failedMeta = recovered
        ? await prefetchSetMetadata(
            team.map((p) => p.name),
            sets,
            epoch,
          )
        : [];
      if (!isActive(epoch)) return false;
      if (failed.length > 0) {
        teamError = `Couldn't load ${failed.map(formatName).join(", ")}. The rest of the team is ready.`;
      }
      if (failedMeta.length > 0) {
        metadataWarning = failedMeta;
      }
    } finally {
      if (isActive(epoch)) {
        if (applied) dockSyncEnabled = true;
        loadingTeam = false;
      }
    }
    if (isActive(epoch) && applied) syncUrl();
    return applied;
  }

  onMount(async () => {
    saved = getSavedTeams();
    // Snapshot the tray before any await. On a bare visit the tray is the
    // working roster; dock sync stays off until the initial decision finishes.
    const initialTray = teamDock.members.slice(0, 6).map((m) => ({
      id: m.id,
      name: m.name,
      types: [...m.types],
    }));
    const urlHasTeam = !!page.url.searchParams.get("p");
    if (!urlHasTeam && initialTray.length > 0) {
      await preloadTrayTeam(initialTray);
    }
    if (!isActive()) return;
    const results = (await getAutocompleteList()).results;
    if (!isActive()) return;
    allNames = results;
  });

  onDestroy(() => {
    destroyed = true;
    rosterEpoch++;
    pendingAdds = 0;
    editGen++;
  });

  function abilityTooltip(pokemonName: string, abilityName: string) {
    const a = metaCache[pokemonName]?.abilities.find(
      (o) => o.name === abilityName,
    );
    return a?.description ?? "";
  }

  /** Close the slot editor and invalidate any in-flight metadata request. */
  function closeEditor() {
    editingIndex = null;
    editGen++;
    editLoading = false;
    moveOptions = [];
    abilityOptions = [];
    editError = "";
  }

  function clearState() {
    if (team.length === 0 || loadingTeam || importLoading || !onBuilderAlive())
      return;
    invalidateRosterEpoch();
    clearSnapshot = {
      team: [...team],
      sets: sets.map((s) => ({ ...s, moves: [...s.moves], evs: { ...s.evs } })),
      teamName,
    };
    sync.clear();
    team = [];
    sets = [];
    search = "";
    closeEditor();
    teamName = "My Team";
    evWarning = "";
    slotError = "";
    teamError = "";
    metadataWarning = [];
    teamDock.clear();
    dockSyncEnabled = true;
    toast.show("Team cleared.", {
      actionLabel: "Undo",
      onAction: restoreClearedTeam,
    });
  }

  function restoreClearedTeam() {
    if (!onBuilderAlive()) return;
    const previous = clearSnapshot;
    if (!previous) return;
    clearSnapshot = null;
    cancelRosterWork();
    team = previous.team;
    sets = previous.sets;
    teamName = previous.teamName;
    slotError = "";
    teamError = "";
    metadataWarning = [];
    dockSyncEnabled = true;
    syncUrl();
  }

  async function loadTeamNames(
    names: string[],
    syncAfter = true,
  ): Promise<boolean> {
    if (loadingTeam || loading || importLoading || !onBuilderAlive()) {
      return false;
    }
    const previous = beginRosterLoad();
    const epoch = rosterEpoch;
    team = [];
    sets = [];
    teamName = "My Team";
    let fullSuccess = false;
    let applied = false;
    try {
      // Fetch the starter roster in parallel. Metadata is loaded on demand
      // when a slot is opened for editing.
      const fetched = await fetchTeamDetails(names, epoch);
      if (!fetched) return false;
      const { loaded, failed } = fetched;
      if (loaded.length === 0) {
        restoreRosterSnapshot(previous);
        teamError =
          failed.length > 0
            ? `Couldn't load ${failed.map(formatName).join(", ")}. Check your connection and try again.`
            : "Couldn't load the team. Check your connection and try again.";
      } else {
        team = loaded;
        applied = true;
        sets = team.map(() => initSet());
        if (failed.length > 0) {
          teamError = `Couldn't load ${failed.map(formatName).join(", ")}. The rest of the team is ready.`;
        } else {
          fullSuccess = true;
        }
      }
    } finally {
      if (isActive(epoch)) {
        if (applied) dockSyncEnabled = true;
        loadingTeam = false;
      }
    }
    if (syncAfter && applied && isActive(epoch)) syncUrl();
    return fullSuccess;
  }

  function startSampleTeam() {
    void loadTeamNames(SAMPLE_TEAM);
  }

  function surpriseTeam() {
    if (allNames.length < 2) {
      startSampleTeam();
      return;
    }
    const pool = [...allNames];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    void loadTeamNames(pool.slice(0, 6).map((p) => p.name));
  }

  async function toggleImport() {
    if (busy) return;
    showImport = !showImport;
    importError = "";
    if (showImport) {
      await tick();
      if (!onBuilderAlive()) return;
      importTextarea?.scrollIntoView({ block: "nearest" });
      importTextarea?.focus({ preventScroll: true });
    }
  }

  function setEv(stat: keyof EvSpread, val: number) {
    if (busy || editingIndex == null) return;
    const i = editingIndex;
    const s = sets[i] ?? initSet();
    const clamped = clamp(val, 0, 252);
    const evs = setEvValue(s.evs, stat, val);
    evWarning = evs[stat] !== clamped ? "Total EVs cannot exceed 510" : "";
    dockSyncEnabled = true;
    updateSetAt(i, { evs });
  }

  /** Patch one team member's set immutably. */
  function updateSetAt(i: number, patch: Partial<TeamSet>) {
    sets = sets.map((set, idx) => (idx === i ? { ...set, ...patch } : set));
  }

  /** Fetch a species into the team (deduped by id), pad its set, and preload
      its move/ability metadata. False when the detail fetch failed. */
  async function addTeamMember(
    name: string,
    epoch = rosterEpoch,
  ): Promise<boolean> {
    if (!isActive(epoch)) return false;
    try {
      const d = await getPokemonDetail(name);
      if (!isActive(epoch)) return false;
      if (!team.some((t) => t.id === d.id)) {
        team = [...team, d];
        while (sets.length < team.length) sets = [...sets, initSet()];
      }
    } catch {
      return false;
    }
    if (!metaCache[name] && isActive(epoch)) {
      const meta = await fetchMemberMetadata(name);
      if (!isActive(epoch)) return false;
      if (meta) metaCache[name] = meta;
    }
    return isActive(epoch);
  }

  async function loadEditMeta(i: number) {
    const p = team[i];
    if (!p) return;
    const name = p.name;
    const id = p.id;
    const gen = ++editGen;
    editError = "";
    editLoading = false;
    const cached = metaCache[name];
    if (cached && metadataIsComplete(name, cached)) {
      if (metadataWarning.includes(name)) {
        metadataWarning = metadataWarning.filter((n) => n !== name);
      }
      moveOptions = cached.moves;
      abilityOptions = cached.abilities;
      return;
    }
    moveOptions = [];
    abilityOptions = [];
    editLoading = true;
    const isActiveEdit = () =>
      gen === editGen &&
      editingIndex !== null &&
      team[editingIndex]?.id === id &&
      onBuilderAlive();
    try {
      const meta = await fetchMemberMetadata(name);
      if (!onBuilderAlive()) return;
      if (!meta) {
        if (isActiveEdit()) {
          editError = `Couldn't load moves and abilities for ${formatName(name)}. Check your connection and try again.`;
        }
        return;
      }
      metaCache[name] = meta;
      if (metadataWarning.includes(name)) {
        metadataWarning = metadataWarning.filter((n) => n !== name);
      }
      if (!isActiveEdit()) return;
      moveOptions = meta.moves;
      abilityOptions = meta.abilities;
    } finally {
      if (isActiveEdit()) editLoading = false;
    }
  }

  function editPokemon(i: number) {
    if (busy || !onBuilderAlive()) return;
    evWarning = "";
    if (editingIndex === i) {
      closeEditor();
      return;
    }
    if (!team[i]) return;
    editingIndex = i;
    while (sets.length <= i) sets = [...sets, initSet()];
    void loadEditMeta(i);
  }

  function retryEdit() {
    if (busy || editingIndex == null) return;
    void loadEditMeta(editingIndex);
  }

  function pickMove(slot: number, name: string) {
    if (busy || editingIndex == null) return;
    const s = sets[editingIndex];
    if (!s) return;
    dockSyncEnabled = true;

    updateSetAt(editingIndex, {
      moves: s.moves.map((m, j) => (j === slot ? name : m)),
    });
  }

  function pickAbility(name: string) {
    if (busy || editingIndex == null) return;
    dockSyncEnabled = true;
    updateSetAt(editingIndex, { ability: name });
  }

  function pickNature(name: string) {
    if (busy || editingIndex == null) return;
    dockSyncEnabled = true;
    updateSetAt(editingIndex, { nature: name });
  }

  function pickItem(name: string) {
    if (busy || editingIndex == null) return;
    dockSyncEnabled = true;
    updateSetAt(editingIndex, { item: name });
  }

  function moveSlot(from: number, delta: -1 | 1) {
    if (busy || !onBuilderAlive()) return;
    const to = from + delta;
    if (to < 0 || to >= team.length) return;
    const nextTeam = [...team];
    const nextSets = [...sets];
    while (nextSets.length < nextTeam.length) nextSets.push(initSet());
    [nextTeam[from], nextTeam[to]] = [nextTeam[to], nextTeam[from]];
    [nextSets[from], nextSets[to]] = [nextSets[to], nextSets[from]];
    team = nextTeam;
    sets = nextSets;
    if (editingIndex === from) editingIndex = to;
    else if (editingIndex === to) editingIndex = from;
    teamError = "";
    dockSyncEnabled = true;
    syncUrl();
  }

  async function loadSavedTeam(t: SavedTeam) {
    if (loadingTeam || loading || importLoading || !onBuilderAlive()) return;
    const previous = beginRosterLoad();
    const epoch = rosterEpoch;
    team = [];
    sets = [];
    teamName = t.name;
    const failed: string[] = [];
    const loadedSets: TeamSet[] = [];
    let applied = false;
    try {
      const names = t.names.slice(0, 6);
      for (let idx = 0; idx < names.length; idx++) {
        if (!isActive(epoch)) return;
        const name = names[idx];
        const before = team.length;
        const ok = await addTeamMember(name, epoch);
        if (!isActive(epoch)) return;
        if (!ok) {
          failed.push(name);
          continue;
        }
        if (team.length === before) continue;
        loadedSets.push({
          moves: padMoves(t.moves[idx] ?? []),
          ability: t.ability[idx] ?? "",
          nature: t.nature[idx] ?? "",
          evs: t.evs[idx] ? { ...zeroEvs(), ...t.evs[idx] } : zeroEvs(),
          item: t.item[idx] ?? "",
        });
      }
      if (!isActive(epoch)) return;
      if (team.length === 0) {
        restoreRosterSnapshot(previous);
        teamError =
          failed.length > 0
            ? `Couldn't load ${failed.map(formatName).join(", ")} from saved team “${t.name}”. Check your connection and try again.`
            : `Saved team “${t.name}” has no Pokémon left to load.`;
      } else {
        applied = true;
        while (loadedSets.length < team.length) loadedSets.push(initSet());
        sets = loadedSets.slice(0, team.length);
        const failedMeta = await prefetchSetMetadata(
          team.map((p) => p.name),
          sets,
          epoch,
        );
        if (!isActive(epoch)) return;
        if (failed.length > 0) {
          teamError = `Couldn't load ${failed.map(formatName).join(", ")} from saved team “${t.name}”. The rest of the team is ready.`;
        }
        if (failedMeta.length > 0) {
          metadataWarning = failedMeta;
        }
      }
    } finally {
      if (isActive(epoch)) {
        if (applied) dockSyncEnabled = true;
        loadingTeam = false;
      }
    }
    if (applied && isActive(epoch)) syncUrl();
  }

  function removeSavedTeam(name: string) {
    if (busy || !onBuilderAlive()) return;
    const previous = saved.map((t) => ({ ...t }));
    saved = deleteSavedTeam(name);
    toast.show(`Deleted saved team “${name}”.`, {
      actionLabel: "Undo",
      onAction: () => {
        saved = replaceSavedTeams(previous);
      },
    });
  }

  function calcUrlForSlot(i: number): string {
    const p = team[i];
    if (!p) return `${resolve("/matchup")}?tab=calc`;
    const s = sets[i];
    const params = new URLSearchParams({ tab: "calc", a: p.name });
    if (previewLevel !== 50) params.set("al", String(previewLevel));
    if (s?.nature) params.set("n", s.nature);
    if (s?.item) params.set("it", formatName(s.item));
    if (s?.evs && evTotal(s.evs) > 0) params.set("ae", evsEncode(s.evs));
    const firstMove = s?.moves.find(Boolean);
    if (firstMove) params.set("move", firstMove);
    return `${resolve("/matchup")}?${params.toString()}`;
  }

  function saveSet() {
    if (busy || !onBuilderAlive()) return;
    closeEditor();
    evWarning = "";
    slotError = "";
    teamError = "";
    dockSyncEnabled = true;
    syncUrl();
  }

  async function loadTeamFromUrl() {
    if (!onBuilderAlive() || loadingTeam || loading || importLoading) return;
    const p = page.url.searchParams.get("p");
    if (!p) return;
    const names = p.split(",").filter(Boolean).slice(0, 6);
    const rawSets = page.url.searchParams.get("s");
    const sameRoster =
      team.length === names.length &&
      names.every((name, idx) => team[idx]?.name === name);
    if (sameRoster) {
      // Same members in the same order. Only URL-carried set data that differs
      // from the board still needs applying (a shared link whose movesets
      // differ); when the encoded sets match - e.g. after our own syncUrl() -
      // there's nothing to load.
      if (!rawSets || rawSets === encodeSets(sets, team.length)) return;
    }
    const decoded = rawSets ? decodeSets(rawSets) : [];
    const previous = beginRosterLoad();
    const epoch = rosterEpoch;
    const failed: string[] = [];
    let applied = false;
    try {
      if (!sameRoster) {
        // The URL roster is the source of truth when it differs from the
        // board (shared links or a changed tray).
        team = [];
        sets = [];
      }
      for (const n of names) {
        if (!isActive(epoch)) return;
        if (team.some((t) => t.name === n)) continue;
        const ok = await addTeamMember(n, epoch);
        if (!isActive(epoch)) return;
        if (!ok) failed.push(n);
      }
      if (!isActive(epoch)) return;
      if (team.length === 0) {
        restoreRosterSnapshot(previous);
        teamError =
          failed.length > 0
            ? `Couldn't load ${failed.map(formatName).join(", ")}. Check your connection and try again.`
            : "Couldn't load this shared team. Check your connection and try again.";
      } else {
        applied = true;
        while (sets.length < team.length) sets = [...sets, initSet()];
        if (decoded.length > 0) {
          const decodedByName = new Map<string, TeamSet>();
          names.forEach((name, idx) => {
            const set = decoded[idx];
            if (set) decodedByName.set(name, set);
          });
          sets = team.map((p, idx) => {
            const decodedSet = decodedByName.get(p.name);
            const current = sets[idx] ?? initSet();
            return decodedSet
              ? {
                  ...current,
                  ...decodedSet,
                  moves: [...decodedSet.moves],
                  evs: { ...decodedSet.evs },
                }
              : current;
          });
        } else {
          while (sets.length < team.length) sets = [...sets, initSet()];
          if (sets.length > team.length) sets = sets.slice(0, team.length);
        }
        const failedMeta = await prefetchSetMetadata(
          team.map((p) => p.name),
          sets,
          epoch,
        );
        if (!isActive(epoch)) return;
        if (failed.length > 0) {
          teamError = `Couldn't load ${failed.map(formatName).join(", ")} from this shared team. The rest of the team is ready.`;
        }
        if (failedMeta.length > 0) {
          metadataWarning = failedMeta;
        }
      }
    } finally {
      if (isActive(epoch)) {
        if (applied) dockSyncEnabled = true;
        loadingTeam = false;
      }
    }
    if (
      applied &&
      isActive(epoch) &&
      (failed.length > 0 || metadataWarning.length > 0)
    ) {
      syncUrl();
    }
  }

  let lastTeamUrl = "";
  $effect(() => {
    const url = page.url.href;
    if (!onBuilderAlive()) return;
    if (loadingTeam || loading || importLoading) return;
    if (url === lastTeamUrl) return;
    lastTeamUrl = url;
    loadTeamFromUrl();
  });

  // Keep the shared Team Tray in lockstep with the builder's working roster.
  $effect(() => {
    const snapshot = team.map((p) => ({
      id: p.id,
      name: p.name,
      types: [...p.types],
    }));
    if (!onBuilderAlive()) return;
    if (!dockSyncEnabled || loadingTeam) return;
    teamDock.replace(snapshot);
  });

  function hasSets() {
    return sets.some(setHasContent);
  }

  /** Current team + sets as share/query params. */
  function buildParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (team.length) params.set("p", team.map((t) => t.name).join(","));
    if (hasSets()) params.set("s", encodeSets(sets, team.length));
    return params;
  }

  function syncUrl() {
    if (!onBuilderAlive()) return;
    sync.push(buildParams());
  }

  async function addToTeam(name: string) {
    if (
      destroyed ||
      !onBuilderAlive() ||
      team.length >= 6 ||
      loadingTeam ||
      importLoading
    )
      return;
    search = "";
    slotError = "";
    teamError = "";
    const epoch = rosterEpoch;
    const requestId = ++addSeq;
    latestAddId = requestId;
    addErrorId = 0;
    pendingAdds++;
    loading = true;
    try {
      await selectPokemonSlot(name, {
        isCurrent: () => isActive(epoch),
        setLoading: () => {},
        apply: (detail) => {
          if (!isActive(epoch)) return;
          if (team.length >= 6) {
            if (!team.some((t) => t.id === detail.id)) {
              const message = "Team is full (6/6). Remove someone first.";
              slotError = message;
              toast.show(message);
            }
            return;
          }
          if (!team.some((t) => t.id === detail.id)) {
            dockSyncEnabled = true;
            team = [...team, detail];
            sets = [...sets, initSet()];
            teamError = "";
            if (requestId >= addErrorId) {
              slotError = "";
              addErrorId = 0;
            }
            syncUrl();
          }
        },
        onError: (msg) => {
          if (!isActive(epoch) || requestId !== latestAddId) return;
          addErrorId = requestId;
          slotError = msg;
        },
      });
    } finally {
      if (isActive(epoch)) {
        pendingAdds = Math.max(0, pendingAdds - 1);
        if (pendingAdds === 0) loading = false;
      }
    }
  }

  function removeFromTeam(id: number) {
    if (busy || !onBuilderAlive()) return;
    const idx = team.findIndex((p) => p.id === id);
    if (idx < 0) return;
    team = team.filter((p) => p.id !== id);
    sets = sets.filter((_, i) => i !== idx);
    if (editingIndex !== null) {
      if (editingIndex === idx) {
        closeEditor();
      } else if (editingIndex > idx) {
        editingIndex -= 1;
      }
      if (editingIndex !== null && editingIndex >= team.length) {
        closeEditor();
      }
    }
    slotError = "";
    teamError = "";
    evWarning = "";
    pruneMetadataWarning();
    dockSyncEnabled = true;
    syncUrl();
  }

  function exportTeam() {
    if (team.length === 0 || busy || !onBuilderAlive()) return;
    dockSyncEnabled = true;
    saved = saveTeam(
      teamName || "My Team",
      team,
      sets.map((s) => s.moves),
      sets.map((s) => s.ability),
      sets.map((s) => s.nature),
      sets.map((s) => s.evs),
      sets.map((s) => s.item),
    );
    syncUrl();
    const url = new URL(resolve("team-builder"), window.location.origin);
    for (const [key, value] of buildParams()) url.searchParams.set(key, value);
    void flashCopy(url.toString(), (s) => {
      copyStatus = s;
      if (s === "copied")
        toast.show("Team saved. Share link copied to clipboard.");
      else if (s === "failed") toast.show("Could not copy the share link.");
    });
  }

  /** Pokémon Showdown team text built from the current team + sets. */
  function exportShowdown() {
    if (team.length === 0 || busy || !onBuilderAlive()) return;
    const text = team
      .map((p, i) => {
        const s = sets[i];
        return formatShowdownSet({
          name: p.name,
          item: s?.item ?? "",
          moves: s?.moves ?? [],
          ability: s?.ability ?? "",
          nature: s?.nature ?? "",
          evs: s?.evs ?? zeroEvs(),
        });
      })
      .join("\n\n");
    void flashCopy(text, (s) => {
      showdownStatus = s;
      if (s === "copied") toast.show("Showdown team copied to clipboard.");
      else if (s === "failed") toast.show("Could not copy the Showdown team.");
    });
  }

  /**
   * Resolve a Showdown species slug to an API name. Gendered species
   * (basculegion, indeedee, meowstic…) are not in the /pokemon list under
   * their base name, and species like basculin have a differently-named
   * default variety, so fall back to the gendered candidates and finally to
   * the detail fetch (which resolves default varieties itself).
   */
  async function resolveImportSpecies(slug: string): Promise<string | null> {
    if (allNames.some((n) => n.name === slug)) return slug;
    const gendered = allNames.find(
      (n) => n.name === `${slug}-male` || n.name === `${slug}-female`,
    );
    if (gendered) return gendered.name;
    try {
      const d = await getPokemonDetail(slug);
      if (d && allNames.some((n) => n.name === d.name)) return d.name;
    } catch {}
    return null;
  }

  /** Parse a Showdown paste, resolve species against the API names, load the team. */
  async function importShowdown() {
    if (busy || !onBuilderAlive()) return;
    slotError = "";
    teamError = "";
    const parsed = parseShowdownTeam(importText);
    if (parsed.length === 0) {
      importError = "No Pokémon sets found in the pasted text.";
      return;
    }
    importError = "";
    importLoading = true;
    invalidateRosterEpoch();
    const epoch = rosterEpoch;
    closeEditor();
    try {
      const resolved: { set: (typeof parsed)[number]; name: string | null }[] =
        [];
      for (const set of parsed) {
        const slug = showdownNameToApi(set.species);
        const name = await resolveImportSpecies(slug);
        if (!isActive(epoch)) return;
        resolved.push({ set, name });
      }
      const missing = resolved.filter((r) => !r.name).map((r) => r.set.species);
      if (missing.length > 0) {
        importError = `Couldn't recognize: ${missing.join(", ")}.`;
        return;
      }
      const bySpecies = new Map(resolved.map((r) => [r.name!, r.set]));
      const failedMembers = new Set<string>();
      const capSkipped = new Set<string>();
      const failedMeta = new Set<string>();
      let changed = false;
      for (const { name } of resolved) {
        if (!isActive(epoch)) return;
        const n = name!;
        // Existing members also go through addTeamMember (deduped) so their
        // metadata is fetched before the moves/ability mapping below.
        if (team.some((t) => t.name === n)) {
          await addTeamMember(n, epoch);
          if (!isActive(epoch)) return;
          continue;
        }
        if (team.length >= 6) {
          capSkipped.add(n);
          continue;
        }
        const before = team.length;
        const ok = await addTeamMember(n, epoch);
        if (!isActive(epoch)) return;
        if (!ok || team.length === before) {
          if (!ok) failedMembers.add(n);
          continue;
        }
        changed = true;
      }
      for (const name of bySpecies.keys()) {
        if (!isActive(epoch)) return;
        if (!team.some((t) => t.name === name) || metaCache[name]) continue;
        const meta = await fetchMemberMetadata(name);
        if (!isActive(epoch)) return;
        if (meta) metaCache[name] = meta;
      }
      sets = sets.map((s, i) => {
        const name = team[i]?.name;
        const parsedSet = bySpecies.get(name ?? "");
        if (!parsedSet || !name) return s;
        const meta = metaCache[name];
        if (!meta) {
          failedMeta.add(name);
          return s;
        }
        const moves = parsedSet.moves
          .map(moveNameToApi)
          .filter((m) => meta.moves.some((o) => o.name === m))
          .slice(0, 4);
        const ability = parsedSet.ability
          ? abilityNameToApi(parsedSet.ability)
          : "";
        changed = true;
        return {
          ...s,
          item: parsedSet.item || s.item,
          moves: padMoves(moves),
          ability:
            ability && meta.abilities.some((a) => a.name === ability)
              ? ability
              : "",
          nature: NATURES.includes(parsedSet.nature) ? parsedSet.nature : "",
          evs: {
            hp: parsedSet.evs.hp ?? 0,
            atk: parsedSet.evs.atk ?? 0,
            def: parsedSet.evs.def ?? 0,
            spa: parsedSet.evs.spa ?? 0,
            spd: parsedSet.evs.spd ?? 0,
            spe: parsedSet.evs.spe ?? 0,
          },
        };
      });
      if (!isActive(epoch)) return;
      pruneMetadataWarning();
      if (
        failedMembers.size > 0 ||
        capSkipped.size > 0 ||
        failedMeta.size > 0
      ) {
        const parts: string[] = [];
        if (failedMembers.size > 0) {
          parts.push(
            `couldn't load ${[...failedMembers].map(formatName).join(", ")}`,
          );
        }
        if (failedMeta.size > 0) {
          parts.push(
            `move data unavailable for ${[...failedMeta].map(formatName).join(", ")}`,
          );
        }
        if (capSkipped.size > 0) {
          parts.push(
            `skipped ${[...capSkipped].map(formatName).join(", ")} - team is full (6 max)`,
          );
        }
        const prefix = changed ? "Partial import" : "Import failed";
        let message = `${prefix}: ${parts.join("; ")}.`;
        if (failedMembers.size > 0 || failedMeta.size > 0) {
          message += " Check your connection and try again.";
        }
        if (capSkipped.size > 0) {
          message += " Free a slot and try again.";
        }
        importError = message;
        if (changed) {
          dockSyncEnabled = true;
          slotError = "";
          teamError = "";
          syncUrl();
        }
        return;
      }
      dockSyncEnabled = true;
      slotError = "";
      teamError = "";
      importError = "";
      syncUrl();
      showImport = false;
      importText = "";
    } finally {
      if (isActive(epoch)) importLoading = false;
    }
  }

  let coverage = $derived.by(() => {
    const result: Record<string, number> = {};
    for (const t of ALL_TYPES) result[t] = 0;
    for (const p of team) {
      const e = p.type_effectiveness;
      for (const t of e.two_x_weak) result[t] += 1;
      for (const t of e.four_x_weak) result[t] += 2;
      for (const t of e.half_resist) result[t] -= 1;
      for (const t of e.quarter_resist) result[t] -= 2;
      for (const t of e.immune) result[t] = -99;
    }
    return result;
  });

  let teamWeak = $derived(ALL_TYPES.filter((t) => coverage[t] >= 2));
  let teamSafe = $derived(ALL_TYPES.filter((t) => coverage[t] <= -1));

  let teamHasMoves = $derived(
    team.some((_p, i) => (sets[i]?.moves ?? []).some(Boolean)),
  );

  /** Members whose chosen moves/ability lack usable metadata. */
  let unresolvedMoveData = $derived.by(() => {
    const unresolved = new Set<string>();
    for (let i = 0; i < team.length; i++) {
      const set = sets[i];
      const name = team[i]?.name;
      if (!set || !name) continue;
      const hasMoves = set.moves.some(Boolean);
      if (!hasMoves && !set.ability) continue;
      const meta = metaCache[name];
      if (!meta) {
        unresolved.add(name);
        continue;
      }
      if (
        hasMoves &&
        set.moves.some(
          (selected) =>
            selected && !meta.moves.some((o) => o.name === selected),
        )
      ) {
        unresolved.add(name);
        continue;
      }
      if (set.ability && !meta.abilities.some((a) => a.name === set.ability)) {
        unresolved.add(name);
      }
    }
    return [...unresolved];
  });

  /**
   * Best type-effectiveness multiplier of the team's chosen moves per defending
   * type. Unresolved moves count as neutral (1x) so missing metadata never
   * creates false blind spots.
   */
  let offense = $derived.by(() => {
    const best: Record<string, number> = {};
    for (const t of ALL_TYPES) best[t] = 0;
    for (let i = 0; i < team.length; i++) {
      const meta = metaCache[team[i].name];
      const set = sets[i];
      if (!set) continue;
      for (const moveName of set.moves.filter(Boolean)) {
        const m = meta?.moves.find((o) => o.name === moveName);
        const chart = m ? TYPE_CHART[m.type] : undefined;
        if (!chart) {
          for (const t of ALL_TYPES) {
            if (best[t] < 1) best[t] = 1;
          }
          continue;
        }
        for (const t of ALL_TYPES) {
          const mult = chart[t] ?? 1;
          if (mult > best[t]) best[t] = mult;
        }
      }
    }
    return best;
  });
  let teamStrong = $derived(ALL_TYPES.filter((t) => offense[t] >= 2));
  // Blind spots: every chosen move is resisted or immune, so the team cannot
  // hit that defending type for neutral damage.
  let teamBlind = $derived(
    teamHasMoves ? ALL_TYPES.filter((t) => offense[t] < 1) : [],
  );

  /** Per-type team breakdown: who is weak, resistant, or immune to each attacking type. */
  let coverageDetails = $derived.by(() => {
    const out: Record<
      string,
      { weak: string[]; resist: string[]; immune: string[] }
    > = {};
    for (const t of ALL_TYPES) out[t] = { weak: [], resist: [], immune: [] };
    for (const p of team) {
      const e = p.type_effectiveness;
      for (const t of e.four_x_weak)
        out[t].weak.push(`${formatName(p.name)} (4×)`);
      for (const t of e.two_x_weak)
        out[t].weak.push(`${formatName(p.name)} (2×)`);
      for (const t of e.half_resist)
        out[t].resist.push(`${formatName(p.name)} (½×)`);
      for (const t of e.quarter_resist)
        out[t].resist.push(`${formatName(p.name)} (¼×)`);
      for (const t of e.immune) out[t].immune.push(formatName(p.name));
    }
    return out;
  });

  type CoachFinding = {
    tone: "weak" | "good" | "info";
    text: string;
  };

  /** Short plain-language readout of the most actionable team facts. */
  let coachFindings = $derived.by<CoachFinding[]>(() => {
    const out: CoachFinding[] = [];
    for (const t of ALL_TYPES) {
      const count = coverageDetails[t].weak.length;
      if (count >= 2 && out.filter((f) => f.tone === "weak").length < 3) {
        out.push({
          tone: "weak",
          text: `${count} Pokémon are weak to ${formatName(t)}`,
        });
      }
    }
    if (teamHasMoves) {
      if (unresolvedMoveData.length > 0) {
        const shown = unresolvedMoveData.slice(0, 4).map(formatName).join(", ");
        out.push({
          tone: "info",
          text: `Move data isn't available for ${shown}${unresolvedMoveData.length > 4 ? ` (+${unresolvedMoveData.length - 4} more)` : ""}. Coverage and blind spots may be incomplete.`,
        });
      } else if (teamBlind.length > 0) {
        const shown = teamBlind.slice(0, 4).map(formatName).join(", ");
        out.push({
          tone: "weak",
          text: `No move can hit ${shown} for neutral damage (resisted or immune)${teamBlind.length > 4 ? ` (+${teamBlind.length - 4} more)` : ""}.`,
        });
      } else {
        out.push({
          tone: "good",
          text: "Your chosen moves can hit every type for neutral damage or better.",
        });
      }
      if (moveSplit.total > 0 && unresolvedMoveData.length === 0) {
        const physPct = Math.round(
          (moveSplit.physical / moveSplit.total) * 100,
        );
        if (physPct >= 75 || physPct <= 25) {
          out.push({
            tone: "info",
            text: `Attack split is ${physPct}% physical / ${100 - physPct}% special and status - consider mixing damage types.`,
          });
        } else {
          out.push({
            tone: "good",
            text: `Healthy move mix: ${physPct}% physical, ${Math.round((moveSplit.special / moveSplit.total) * 100)}% special.`,
          });
        }
      }
    } else if (team.length >= 2) {
      out.push({
        tone: "info",
        text: "Add moves to your sets to reveal offensive gaps and blind spots.",
      });
    }
    if (team.length > 0 && team.length < 6) {
      out.push({
        tone: "info",
        text: `${6 - team.length} slot${team.length === 5 ? "" : "s"} still open.`,
      });
    }
    return out;
  });

  /** Types that resist or are immune to the most of the team's shared weaknesses. */
  let suggestedTypes = $derived.by(() => {
    if (teamWeak.length === 0) return [];
    const scores = ALL_TYPES.map((defType) => {
      let score = 0;
      for (const atk of teamWeak) {
        const mult = TYPE_CHART[atk]?.[defType] ?? 1;
        if (mult === 0) score += 2;
        else if (mult < 1) score += 1;
        else if (mult > 1) score -= 1;
      }
      return { type: defType, score };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    return scores.map((s) => s.type);
  });

  /** Speed tier comparison across team members at previewLevel. */
  let speedTiers = $derived.by(() => {
    return team
      .map((p, i) => {
        const base = p.stats.find((st) => st.name === "speed")?.base_stat ?? 0;
        const s = sets[i];
        const mods = s?.nature ? NATURE_STAT_MODS[s.nature] : null;
        const speed = statValue(base, previewLevel, {
          iv: 31,
          ev: s?.evs?.spe ?? 0,
          nature: mods,
          statKey: "speed",
        });
        return {
          name: p.name,
          speed,
          color: typeColor(p.types),
        };
      })
      .sort((a, b) => b.speed - a.speed);
  });

  let maxTeamSpeed = $derived(Math.max(1, ...speedTiers.map((x) => x.speed)));

  /** Physical / Special / Status split across chosen team moves. */
  let moveSplit = $derived.by(() => {
    let physical = 0;
    let special = 0;
    let status = 0;
    for (let i = 0; i < team.length; i++) {
      const meta = metaCache[team[i].name];
      const s = sets[i];
      if (!meta || !s) continue;
      for (const mvName of s.moves.filter(Boolean)) {
        const mv = meta.moves.find((o) => o.name === mvName);
        if (!mv) continue;
        if (mv.damage_class === "physical") physical++;
        else if (mv.damage_class === "special") special++;
        else status++;
      }
    }
    return { physical, special, status, total: physical + special + status };
  });

  /** The four coverage summary sections rendered beside the heat map. */
  let coverageSections = $derived([
    {
      title: "Shared weaknesses",
      color: styles.sectionRed,
      types: teamWeak,
      empty: "None - nice!",
    },
    {
      title: "Resistances",
      color: styles.sectionGreen,
      types: teamSafe,
      empty: "None",
    },
    {
      title: "Super-effective coverage",
      color: styles.sectionGreen,
      types: teamStrong,
      empty: teamHasMoves
        ? unresolvedMoveData.length > 0
          ? "Move data unavailable"
          : "Nothing hits super effectively"
        : "Pick moves to see coverage",
    },
    {
      title: "Blind spots (resisted or immune)",
      color: styles.sectionRed,
      types: teamBlind,
      empty: teamHasMoves
        ? unresolvedMoveData.length > 0
          ? "Move data unavailable"
          : "None - every type can be hit at least neutrally"
        : "Pick moves to see coverage",
    },
  ]);

  function hoverTitle(i: number) {
    const s = sets[i];
    if (!s) return "";
    const parts: string[] = [];
    if (s.moves.some((m) => m))
      parts.push(
        s.moves
          .filter((m) => m)
          .map((m) => formatName(m))
          .join(" / "),
      );
    if (s.ability) parts.push("Ability: " + formatName(s.ability));
    if (s.nature) parts.push(s.nature + " nature");
    const evs = s.evs;
    if (evs && evTotal(evs) > 0) {
      parts.push(`EVs: ${evsLine(evs)}`);
    }
    return parts.join("\n");
  }
</script>

<svelte:head>
  <title>Team Builder - PokéRemote</title>
</svelte:head>

{#snippet savedTeamsList()}
  {#if saved.length > 0}
    <div {...stylex.attrs(styles.savedSection)}>
      <h3 {...stylex.attrs(styles.savedTitle)}>Saved teams (click to load)</h3>
      <div {...stylex.attrs(styles.savedList)}>
        {#each saved as t}
          <div {...stylex.attrs(styles.savedItem)}>
            <button
              type="button"
              onclick={() => loadSavedTeam(t)}
              disabled={busy}
              {...stylex.attrs(styles.savedLoadBtn)}
              title={`Load ${t.name}`}
            >
              <span {...stylex.attrs(styles.savedSprites)}>
                {#each t.ids.slice(0, 6) as id}
                  <PokemonImage
                    src={spriteUrl(id)}
                    {id}
                    alt=""
                    sx={styles.savedSprite}
                  />
                {/each}
              </span>
              <span {...stylex.attrs(styles.savedName)}>{t.name}</span>
            </button>
            <button
              type="button"
              onclick={() => removeSavedTeam(t.name)}
              disabled={busy}
              aria-label={`Delete saved team ${t.name}`}
              title="Delete team"
              {...stylex.attrs(styles.savedDeleteBtn)}
            >
              <Icon name="trash" size="xs" />
            </button>
          </div>
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

<div {...stylex.attrs(shared.toolShell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <div {...stylex.attrs(styles.heroRow)}>
      <div>
        <h1 {...stylex.attrs(shared.toolHeroTitle)}>Team Builder</h1>
        <p {...stylex.attrs(shared.toolHeroText)}>
          Build a six-Pokémon team with movesets, save it, and share it. Your
          roster stays in sync with the Team Tray.
        </p>
      </div>
    </div>
  </div>

  <div {...stylex.attrs(shared.panel, styles.teamToolbar)}>
    <input
      bind:value={teamName}
      aria-label="Team name"
      {...stylex.attrs(styles.teamNameInput)}
      placeholder="Team name"
    />
    <div {...stylex.attrs(styles.toolbarActions)}>
      <button
        type="button"
        onclick={exportTeam}
        disabled={team.length === 0 || busy}
        {...stylex.attrs(styles.accentButton, styles.shareButton)}
        >{copyStatus === "copied"
          ? "Link copied!"
          : copyStatus === "failed"
            ? "Copy failed"
            : "Save & share"}</button
      >
      <button
        type="button"
        onclick={exportShowdown}
        disabled={team.length === 0 || busy}
        {...stylex.attrs(styles.secondaryButton)}
        >{showdownStatus === "copied"
          ? "Copied!"
          : showdownStatus === "failed"
            ? "Copy failed"
            : "Export Showdown"}</button
      >
      <button
        type="button"
        onclick={toggleImport}
        disabled={busy}
        aria-expanded={showImport}
        {...stylex.attrs(styles.secondaryButton)}
        >{showImport ? "Close import" : "Import from Showdown"}</button
      >
      {#if !loadingTeam && !importLoading}
        <ClearButton onclick={clearState} />
      {/if}
    </div>
    <span role="status" aria-live="polite" data-sr-only>
      {copyStatus === "copied"
        ? "Team share link copied to clipboard"
        : showdownStatus === "copied"
          ? "Showdown team copied to clipboard"
          : copyStatus === "failed" || showdownStatus === "failed"
            ? "Could not copy to clipboard"
            : ""}
    </span>
  </div>

  <div
    bind:this={searchPanelEl}
    {...stylex.attrs(shared.panel, styles.searchPanel)}
  >
    <PokemonSearch
      bind:value={search}
      options={allNames.filter((n) => !team.some((t) => t.id === n.id))}
      disabled={team.length >= 6 || loadingTeam || importLoading}
      placeholder={loadingTeam
        ? "Loading team..."
        : team.length >= 6
          ? "Team is full"
          : "Add a Pokémon..."}
      onselect={addToTeam}
    />
    {#if loading}<div {...stylex.attrs(styles.loadingRow)}>
        <Pokeball spinning sx={styles.pokeballSm} />
      </div>{/if}
    {#if slotError}<p
        {...stylex.attrs(styles.errorText, styles.slotError)}
        role="alert"
      >
        {slotError}
      </p>{/if}
    {#if showImport}
      <div {...stylex.attrs(styles.stack2, styles.importArea)}>
        <textarea
          bind:this={importTextarea}
          bind:value={importText}
          rows={6}
          disabled={busy}
          aria-label="Paste a Pokémon Showdown team"
          placeholder={"Paste a Showdown team here, e.g.\n\nGarchomp @ Rocky Helmet\nAbility: Rough Skin\nEVs: 252 HP / 4 Atk / 252 Spe\nJolly Nature\n- Earthquake\n- Stealth Rock\n- Dragon Claw\n- Swords Dance"}
          {...stylex.attrs(styles.importTextarea)}></textarea>
        {#if importError}<p {...stylex.attrs(styles.errorText)} role="alert">
            {importError}
          </p>{/if}
        <div {...stylex.attrs(styles.importActions)}>
          <button
            onclick={importShowdown}
            disabled={busy || !importText.trim()}
            {...stylex.attrs(styles.accentButton, styles.importButton)}
            >{importLoading ? "Importing…" : "Import"}</button
          >
          <span {...stylex.attrs(styles.hintText)}
            >Up to 6 · moves, items, ability, nature, and EVs are applied</span
          >
        </div>
      </div>
    {/if}
  </div>

  {#if loadingTeam}
    <div role="status" aria-live="polite" {...stylex.attrs(styles.teamLoading)}>
      <Pokeball spinning sx={styles.pokeballSm} />
      <span>Loading team...</span>
    </div>
  {/if}
  {#if combinedTeamError}
    <p role="alert" {...stylex.attrs(styles.errorText, styles.teamError)}>
      {combinedTeamError}
    </p>
  {/if}

  <div {...stylex.attrs(styles.slotsGrid)}>
    {#each Array(6) as _, i}
      {#if team[i]}
        {@const p = team[i]}
        {@const color = typeColor(p.types)}
        {@const hasSet = setHasContent(sets[i])}
        <div {...stylex.attrs(styles.slotWrap)}>
          <button
            type="button"
            disabled={busy}
            {...stylex.attrs(
              shared.panel,
              styles.slotButton,
              dynamic.boxShadow(`inset 0 0 0 1px ${color}40`),
            )}
            onclick={(e) => {
              if (e.shiftKey) quickInspector.open(p.name);
              else editPokemon(i);
            }}
            title={busy ? "Team is loading..." : hoverTitle(i)}
          >
            <PokemonImage
              src={p.sprites.other["official-artwork"].front_default}
              id={p.id}
              alt={p.name}
              sx={styles.slotImage}
            />
            <span {...stylex.attrs(styles.slotName)}>
              {formatName(p.name)}
            </span>
            <span {...stylex.attrs(styles.slotTypes)}>
              {#each p.types as t}<TypeBadge
                  type={t}
                  size="xs"
                  link={false}
                />{/each}
            </span>
            {#if sets[i]?.item}
              <span {...stylex.attrs(styles.slotItemTag)}
                >@ {formatName(sets[i].item)}</span
              >
            {/if}
            {#if hasSet}
              <span {...stylex.attrs(styles.setBadge)}> set </span>
            {/if}
          </button>
          <div {...stylex.attrs(styles.slotActionsRow)}>
            <button
              type="button"
              disabled={busy || i === 0}
              onclick={() => moveSlot(i, -1)}
              aria-label="Move slot left"
              title={busy ? "Team is loading..." : "Move left"}
              {...stylex.attrs(styles.slotActionBtn)}
            >
              <Icon name="chevron-left" size="xs" />
            </button>
            <a
              href={calcUrlForSlot(i)}
              aria-label={`Test ${formatName(p.name)} in Damage Calculator`}
              title="Test in Damage Calculator"
              {...stylex.attrs(styles.slotActionBtn)}
            >
              <Icon name="sword" size="xs" />
            </a>
            <button
              type="button"
              disabled={busy || i >= team.length - 1}
              onclick={() => moveSlot(i, 1)}
              aria-label="Move slot right"
              title={busy ? "Team is loading..." : "Move right"}
              {...stylex.attrs(styles.slotActionBtn)}
            >
              <Icon name="chevron-right" size="xs" />
            </button>
          </div>
          <a
            href={resolve(`pokemon/${p.name}`)}
            {...stylex.attrs(styles.slotLink)}
            title="Open Pokédex">◉</a
          >
          <button
            type="button"
            disabled={busy}
            onclick={() => removeFromTeam(p.id)}
            aria-label="Remove from team"
            title={busy ? "Team is loading..." : "Remove from team"}
            {...stylex.attrs(styles.removeButton)}>×</button
          >
        </div>
      {:else}
        <div {...stylex.attrs(styles.emptySlot)}>
          <span {...stylex.attrs(styles.emptySlotLabel)}>Slot {i + 1}</span>
          <span {...stylex.attrs(styles.emptySlotHint)}>Open</span>
        </div>
      {/if}
    {/each}
  </div>

  {#if editingIndex != null && team[editingIndex] && !busy}
    {@const i = editingIndex}
    {@const p = team[i]}
    {@const s = sets[i] ?? initSet()}
    <div {...stylex.attrs(shared.panel, styles.editorPanel)}>
      <div {...stylex.attrs(styles.editorHeader)}>
        <div {...stylex.attrs(styles.editorHeadLeft)}>
          <PokemonImage
            src={p.sprites.other["official-artwork"].front_default}
            id={p.id}
            alt={p.name}
            sx={styles.editorImage}
          />
          <div>
            <div {...stylex.attrs(styles.editorName)}>
              {formatName(p.name)}
            </div>
            <div {...stylex.attrs(styles.typeRow)}>
              {#each p.types as t}<TypeBadge type={t} size="xs" />{/each}
            </div>
          </div>
        </div>
        <button
          onclick={saveSet}
          {...stylex.attrs(styles.accentButton, styles.doneButton)}>Done</button
        >
      </div>

      {#if editLoading}
        <div {...stylex.attrs(styles.loadingBox)}>
          <Pokeball spinning sx={styles.pokeballMd} />
        </div>
      {:else if editError}
        <div {...stylex.attrs(styles.editErrorBox)} role="alert">
          <p {...stylex.attrs(styles.errorText)}>{editError}</p>
          <button
            type="button"
            onclick={retryEdit}
            {...stylex.attrs(styles.secondaryButton)}>Try again</button
          >
        </div>
      {:else}
        <div {...stylex.attrs(styles.editorGrid)}>
          <div>
            <div {...stylex.attrs(styles.sectionLabel)}>Moves</div>
            <div {...stylex.attrs(styles.movesList)}>
              {#each Array(4) as _, mi}
                <Dropdown
                  selected={s.moves[mi]}
                  onselect={(name) => pickMove(mi, name)}
                  onclear={() => pickMove(mi, "")}
                  placeholder={`Move ${mi + 1}...`}
                  searchable
                  options={moveOptions
                    .filter(
                      (m) =>
                        !s.moves.some((sm, j) => sm === m.name && j !== mi),
                    )
                    .map((m) => ({
                      value: m.name,
                      badge: m.type,
                      meta: `${m.power ?? "-"}/${m.accuracy ?? "-"}/${m.pp ?? "-"}`,
                    }))}
                >
                  {#snippet button(selected: string)}
                    {#if selected}
                      {@const move = moveOptions.find(
                        (o) => o.name === selected,
                      )}
                      <span {...stylex.attrs(styles.moveOption)}>
                        {#if move}
                          <TypeBadge
                            type={move.type}
                            size="xs"
                            tooltip={false}
                            link={false}
                          />
                        {/if}
                        <span>{formatName(selected)}</span>
                        {#if move}
                          <span {...stylex.attrs(styles.moveMeta)}
                            >{move.power ?? "-"}/{move.accuracy ??
                              "-"}/{move.pp ?? "-"}</span
                          >
                        {/if}
                      </span>
                    {:else}
                      Move {mi + 1}...
                    {/if}
                  {/snippet}
                </Dropdown>
              {/each}
            </div>
          </div>
          <div {...stylex.attrs(styles.editorColumn)}>
            <div>
              <div {...stylex.attrs(styles.sectionLabel)}>Ability</div>
              <div {...stylex.attrs(styles.relative)}>
                <Dropdown
                  selected={s.ability}
                  onselect={pickAbility}
                  onclear={() => pickAbility("")}
                  buttonSx={styles.buttonMt2}
                  searchable
                  options={abilityOptions.map((a) => ({
                    value: a.name,
                    label: formatName(a.name),
                    hint: a.description ?? undefined,
                  }))}
                />
              </div>
            </div>
            <div>
              <div {...stylex.attrs(styles.sectionLabel)}>Held Item</div>
              <div {...stylex.attrs(styles.relative)}>
                <Dropdown
                  selected={s.item}
                  onselect={pickItem}
                  onclear={() => pickItem("")}
                  buttonSx={styles.buttonMt2}
                  placeholder="No held item"
                  searchable
                  options={COMMON_BATTLE_ITEMS}
                />
              </div>
            </div>
            <div>
              <div {...stylex.attrs(styles.sectionLabel)}>Nature</div>
              <select
                data-branded
                value={s.nature}
                onchange={(e) => pickNature(e.currentTarget.value)}
                aria-label="Pokemon nature"
                {...stylex.attrs(shared.nativeSelect, styles.buttonMt2)}
              >
                <option value="">None</option>
                {#each NATURE_OPTIONS as opt}
                  <option value={opt.value}
                    >{opt.value}{opt.meta ? ` (${opt.meta})` : ""}</option
                  >
                {/each}
              </select>
            </div>
            <div>
              <EVInput
                evs={s.evs}
                oninput={setEv}
                onpreset={(evs) => {
                  if (busy || editingIndex == null) return;
                  evWarning = "";
                  dockSyncEnabled = true;
                  updateSetAt(editingIndex, { evs });
                  syncUrl();
                }}
                warning={evWarning}
                cols={3}
              />
            </div>
            <div {...stylex.attrs(styles.finalStats)}>
              <div {...stylex.attrs(styles.finalStatsHead)}>
                <span {...stylex.attrs(styles.sectionLabel)}>
                  Final stats
                </span>
                <div {...stylex.attrs(styles.typeRow)}>
                  {#each [50, 100] as lv}
                    <button
                      onclick={() => (previewLevel = lv)}
                      {...stylex.attrs(
                        styles.levelButton,
                        previewLevel === lv
                          ? styles.levelButtonActive
                          : styles.levelButtonIdle,
                      )}>Lv {lv}</button
                    >
                  {/each}
                </div>
              </div>
              <div {...stylex.attrs(styles.statsGrid)}>
                {#each STAT_DEFS as def}
                  {@const base =
                    p.stats.find((st) => st.name === def.apiName)?.base_stat ??
                    0}
                  {@const mods = s.nature ? NATURE_STAT_MODS[s.nature] : null}
                  {@const val = statValue(base, previewLevel, {
                    iv: 31,
                    ev: s.evs[def.evKey] ?? 0,
                    hp: def.evKey === "hp",
                    nature: mods,
                    statKey: def.apiName,
                  })}
                  <div {...stylex.attrs(styles.statCell)}>
                    <div {...stylex.attrs(styles.statLabel)}>
                      {def.shortLabel}
                    </div>
                    <div {...stylex.attrs(styles.statValue)}>
                      {val}
                    </div>
                    <div {...stylex.attrs(styles.statBase)}>
                      {mods?.up === def.apiName
                        ? "▲"
                        : mods?.down === def.apiName
                          ? "▼"
                          : ""}{base}
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  {#if team.length === 0}
    <div {...stylex.attrs(shared.panel, styles.starterPanel)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Build your team</h2>
      <p {...stylex.attrs(styles.starterText)}>
        Add up to six Pokémon, then click any filled slot to configure moves,
        ability, nature, item, and EVs. Need a head start? Pick a starting
        point:
      </p>
      <div {...stylex.attrs(styles.starterActions)}>
        <button
          type="button"
          onclick={startSampleTeam}
          disabled={busy}
          {...stylex.attrs(styles.accentButton)}>Try a sample team</button
        >
        <button
          type="button"
          onclick={surpriseTeam}
          disabled={busy}
          {...stylex.attrs(styles.secondaryButton)}>Surprise me</button
        >
        <button
          type="button"
          onclick={toggleImport}
          disabled={busy}
          {...stylex.attrs(styles.secondaryButton)}>Paste Showdown</button
        >
        <button
          type="button"
          onclick={focusTeamSearch}
          disabled={busy}
          {...stylex.attrs(styles.secondaryButton)}>Add from Pokédex</button
        >
      </div>
      {@render savedTeamsList()}
    </div>
  {:else}
    <div {...stylex.attrs(styles.coverageGrid)}>
      <div {...stylex.attrs(shared.panel)}>
        <h2 {...stylex.attrs(styles.panelTitle)}>Type Heat Map</h2>
        <p {...stylex.attrs(styles.heatLegend)}>
          How each type attacks your team. Hover or focus a cell for the
          breakdown.
        </p>
        <div {...stylex.attrs(styles.heatGrid)}>
          {#each ALL_TYPES as t}
            {@const c = coverage[t]}
            {@const detail = coverageDetails[t]}
            <Tooltip popupSx={styles.heatTooltip}>
              {#snippet popup()}
                <div {...stylex.attrs(styles.heatBreakdown)}>
                  <div {...stylex.attrs(styles.tooltipTitle)}>
                    {formatName(t)} attacks vs team
                  </div>
                  {#if detail.weak.length > 0}
                    <div {...stylex.attrs(styles.heatBreakdownRow)}>
                      <span {...stylex.attrs(styles.heatWeakText)}
                        >Weak ({detail.weak.length})</span
                      >
                      <span {...stylex.attrs(styles.heatMembers)}
                        >{detail.weak.join(", ")}</span
                      >
                    </div>
                  {/if}
                  {#if detail.resist.length > 0}
                    <div {...stylex.attrs(styles.heatBreakdownRow)}>
                      <span {...stylex.attrs(styles.heatResistText)}
                        >Resists ({detail.resist.length})</span
                      >
                      <span {...stylex.attrs(styles.heatMembers)}
                        >{detail.resist.join(", ")}</span
                      >
                    </div>
                  {/if}
                  {#if detail.immune.length > 0}
                    <div {...stylex.attrs(styles.heatBreakdownRow)}>
                      <span {...stylex.attrs(styles.heatImmuneText)}
                        >Immune ({detail.immune.length})</span
                      >
                      <span {...stylex.attrs(styles.heatMembers)}
                        >{detail.immune.join(", ")}</span
                      >
                    </div>
                  {/if}
                  {#if detail.weak.length === 0 && detail.resist.length === 0 && detail.immune.length === 0}
                    <span {...stylex.attrs(styles.heatMembers)}
                      >All teammates take neutral (1×) damage.</span
                    >
                  {/if}
                </div>
              {/snippet}
              {#snippet trigger()}
                <!-- svelte-ignore a11y_no_noninteractive_tabindex: tooltip trigger; focus reveals the popup -->
                <div
                  tabindex="0"
                  {...stylex.attrs(
                    styles.heatCell,
                    c >= 2
                      ? styles.heatWeak
                      : c <= -1
                        ? styles.heatSafe
                        : styles.heatOk,
                  )}
                >
                  <span
                    {...stylex.attrs(
                      styles.heatTypeName,
                      dynamic.color(typeTextColor(t)),
                    )}>{t}</span
                  >
                  <span {...stylex.attrs(styles.heatStatus)}>
                    {#if detail.weak.length > 0}
                      {detail.weak.length} weak
                    {:else if detail.immune.length > 0}
                      {detail.immune.length} immune
                    {:else if detail.resist.length > 0}
                      {detail.resist.length} resist
                    {:else}
                      Neutral
                    {/if}
                  </span>
                </div>
              {/snippet}
            </Tooltip>
          {/each}
        </div>
      </div>
      <div {...stylex.attrs(shared.panel, styles.coveragePanel)}>
        {#each coverageSections as section}
          <div>
            <h3 {...stylex.attrs(styles.coverageHeading, section.color)}>
              {section.title}
            </h3>
            <div {...stylex.attrs(styles.coverageTypes)}>
              {#if section.types.length === 0}
                <span {...stylex.attrs(styles.coverageEmpty)}
                  >{section.empty}</span
                >
              {:else}
                {#each section.types as t}<TypeBadge
                    type={t}
                    size="sm"
                  />{/each}
              {/if}
            </div>
          </div>
        {/each}
        {#if coachFindings.length > 0}
          <div {...stylex.attrs(styles.coachBox)}>
            <div {...stylex.attrs(styles.gapTitle)}>Coach’s notes</div>
            <ul {...stylex.attrs(styles.coachList)}>
              {#each coachFindings as finding}
                <li
                  {...stylex.attrs(
                    styles.coachItem,
                    finding.tone === "weak"
                      ? styles.coachWeak
                      : finding.tone === "good"
                        ? styles.coachGood
                        : styles.coachInfo,
                  )}
                >
                  {finding.text}
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if suggestedTypes.length > 0}
          <div {...stylex.attrs(styles.gapBox)}>
            <div {...stylex.attrs(styles.gapTitle)}>
              Coverage gap finder - types covering shared weaknesses
            </div>
            <div {...stylex.attrs(styles.gapRow)}>
              {#each suggestedTypes as st}
                <a
                  href={`${resolve("/")}?type=${st}`}
                  {...stylex.attrs(styles.gapLink)}
                >
                  Find {formatName(st)} Pokémon →
                </a>
              {/each}
              {#if teamWeak.length > 0}
                <a
                  href={`${resolve("/")}?resists=${teamWeak.join(",")}&view=table&sort=bst-desc`}
                  {...stylex.attrs(styles.gapLink)}
                >
                  Find Pokémon resisting all shared weaknesses →
                </a>
              {/if}
            </div>
          </div>
        {/if}
        {@render savedTeamsList()}
      </div>
    </div>

    <div {...stylex.attrs(styles.insightsGrid)}>
      <div {...stylex.attrs(shared.panel)}>
        <div {...stylex.attrs(styles.finalStatsHead)}>
          <h2 {...stylex.attrs(styles.panelTitle)}>
            Speed Tiers (Lv {previewLevel})
          </h2>
          <div {...stylex.attrs(styles.typeRow)}>
            {#each [50, 100] as lv}
              <button
                onclick={() => (previewLevel = lv)}
                {...stylex.attrs(
                  styles.levelButton,
                  previewLevel === lv
                    ? styles.levelButtonActive
                    : styles.levelButtonIdle,
                )}>Lv {lv}</button
              >
            {/each}
          </div>
        </div>
        <div {...stylex.attrs(styles.speedList)}>
          {#each speedTiers as entry}
            <div {...stylex.attrs(styles.speedRow)}>
              <span {...stylex.attrs(styles.speedName)}
                >{formatName(entry.name)}</span
              >
              <div {...stylex.attrs(styles.speedTrack)}>
                <div
                  {...stylex.attrs(
                    styles.speedFill,
                    dynamic.width(`${(entry.speed / maxTeamSpeed) * 100}%`),
                    dynamic.backgroundColor(entry.color),
                  )}
                ></div>
              </div>
              <span {...stylex.attrs(styles.speedVal)}>{entry.speed}</span>
            </div>
          {/each}
        </div>
      </div>

      <div {...stylex.attrs(shared.panel)}>
        <h2 {...stylex.attrs(styles.panelTitle)}>Offense Balance</h2>
        {#if moveSplit.total === 0}
          <p {...stylex.attrs(styles.coverageEmpty)}>
            {unresolvedMoveData.length > 0
              ? "Move data unavailable for chosen moves. Open a slot or reload to retry."
              : "Assign moves to teammates to see Physical vs Special balance."}
          </p>
        {:else}
          {#if unresolvedMoveData.length > 0}
            <p {...stylex.attrs(styles.coverageEmpty)}>
              Move data unavailable for some chosen moves; this split is
              incomplete.
            </p>
          {/if}
          <div {...stylex.attrs(styles.splitBar)}>
            {#if moveSplit.physical > 0}
              <div
                {...stylex.attrs(
                  styles.splitPhysical,
                  dynamic.width(
                    `${(moveSplit.physical / moveSplit.total) * 100}%`,
                  ),
                )}
              ></div>
            {/if}
            {#if moveSplit.special > 0}
              <div
                {...stylex.attrs(
                  styles.splitSpecial,
                  dynamic.width(
                    `${(moveSplit.special / moveSplit.total) * 100}%`,
                  ),
                )}
              ></div>
            {/if}
            {#if moveSplit.status > 0}
              <div
                {...stylex.attrs(
                  styles.splitStatus,
                  dynamic.width(
                    `${(moveSplit.status / moveSplit.total) * 100}%`,
                  ),
                )}
              ></div>
            {/if}
          </div>
          <div {...stylex.attrs(styles.splitLegend)}>
            <span>Physical: <b>{moveSplit.physical}</b></span>
            <span>Special: <b>{moveSplit.special}</b></span>
            <span>Status: <b>{moveSplit.status}</b></span>
          </div>
        {/if}
      </div>
    </div>
    <details {...stylex.attrs(shared.panel, styles.summaryPanel)}>
      <summary {...stylex.attrs(styles.summaryTitle)}>
        <span>Team Summary</span>
        <span {...stylex.attrs(styles.summaryHint)}
          >{team.length} Pokémon · click to expand</span
        >
      </summary>
      <div {...stylex.attrs(styles.editorColumn, styles.summaryCardList)}>
        {#each team as p, i}
          {@const s = sets[i]}
          <div {...stylex.attrs(styles.summaryCard)}>
            <div {...stylex.attrs(styles.summaryRow)}>
              <PokemonImage
                src={p.sprites.other["official-artwork"].front_default}
                id={p.id}
                alt={p.name}
                sx={styles.summaryImage}
              />
              <div {...stylex.attrs(styles.summaryBody)}>
                <div {...stylex.attrs(styles.summaryNameRow)}>
                  <span {...stylex.attrs(styles.summaryName)}
                    >{formatName(p.name)}</span
                  >
                  <div {...stylex.attrs(styles.typeRow)}>
                    {#each p.types as t}<TypeBadge type={t} size="xs" />{/each}
                  </div>
                  {#if s?.item}
                    <span {...stylex.attrs(styles.muted70)}
                      >@ {formatName(s.item)}</span
                    >
                  {/if}
                  <a
                    href={calcUrlForSlot(i)}
                    {...stylex.attrs(styles.calcLinkChip)}
                  >
                    <Icon name="sword" size="xs" />
                    <span>Test in Calc</span>
                  </a>
                </div>
                {#if s}
                  <div {...stylex.attrs(styles.movesRow)}>
                    <span {...stylex.attrs(styles.muted40)}>Moves:</span>
                    {#each s.moves as m, mi}
                      {#if m}
                        {@const move = metaCache[p.name]?.moves.find(
                          (o) => o.name === m,
                        )}
                        <MoveTooltip move={move ?? { name: m }} />
                      {:else}
                        <span {...stylex.attrs(styles.emptyMove)}
                          >move {mi + 1}</span
                        >
                      {/if}
                    {/each}
                  </div>
                  <div {...stylex.attrs(styles.metaRow)}>
                    <Tooltip popupSx={styles.tooltipNarrow}>
                      {#snippet popup()}
                        {#if s.ability}
                          <div {...stylex.attrs(styles.tooltipTitle)}>
                            {formatName(s.ability)}
                          </div>
                          {abilityTooltip(p.name, s.ability)}
                        {/if}
                      {/snippet}
                      {#snippet trigger()}
                        <!-- svelte-ignore a11y_no_noninteractive_tabindex: tooltip trigger; focus reveals the popup -->
                        <span
                          tabindex="0"
                          {...stylex.attrs(styles.inlineTrigger)}
                        >
                          <span {...stylex.attrs(styles.muted40)}>Ability:</span
                          >
                          <span {...stylex.attrs(styles.muted70)}>
                            {s.ability ? formatName(s.ability) : "-"}
                          </span>
                        </span>
                      {/snippet}
                    </Tooltip>
                    <Tooltip nowrap popupSx={styles.tooltipWide}>
                      {#snippet popup()}
                        {#if s.nature}
                          <div {...stylex.attrs(styles.tooltipText)}>
                            {s.nature}: {NATURES_MODIFIERS[s.nature] ??
                              "neutral"}
                          </div>
                        {/if}
                      {/snippet}
                      {#snippet trigger()}
                        <!-- svelte-ignore a11y_no_noninteractive_tabindex: tooltip trigger; focus reveals the popup -->
                        <span
                          tabindex="0"
                          {...stylex.attrs(styles.inlineTrigger)}
                        >
                          <span {...stylex.attrs(styles.muted40)}>Nature:</span>
                          <span {...stylex.attrs(styles.muted70)}>
                            {s.nature || "-"}</span
                          >
                        </span>
                      {/snippet}
                    </Tooltip>
                    <Tooltip nowrap popupSx={styles.tooltipWide}>
                      {#snippet popup()}
                        <div {...stylex.attrs(styles.tooltipText)}>
                          HP / Atk / Def / SpA / SpD / Spe
                        </div>
                      {/snippet}
                      {#snippet trigger()}
                        <!-- svelte-ignore a11y_no_noninteractive_tabindex: tooltip trigger; focus reveals the popup -->
                        <span
                          tabindex="0"
                          {...stylex.attrs(styles.inlineTrigger)}
                        >
                          <span {...stylex.attrs(styles.muted40)}>EVs:</span>
                          <span {...stylex.attrs(styles.muted70)}>
                            {evsLine(s.evs ?? zeroEvs())}</span
                          >
                        </span>
                      {/snippet}
                    </Tooltip>
                  </div>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </div>
    </details>
  {/if}
</div>
