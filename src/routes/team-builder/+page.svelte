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
    TYPE_COLORS,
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
    type MoveDetail,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import {
    parseShowdownTeam,
    formatShowdownSet,
    showdownNameToApi,
    moveNameToApi,
  } from "#lib/showdown.js";
  import {
    saveTeam,
    deleteSavedTeam,
    replaceSavedTeams,
    getSavedTeams,
    zeroEvs,
    evTotal,
    evsLine,
    evsEncode,
    evsDecode,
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
  import { onMount, tick } from "svelte";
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
  let loadingTeam = $state(false);

  let moveOptions = $state<MoveDetail[]>([]);
  let abilityOptions = $state<AbilitySummary[]>([]);
  let metaCache = $state<
    Record<string, { moves: MoveDetail[]; abilities: AbilitySummary[] }>
  >({});
  type TeamSet = {
    moves: string[];
    ability: string;
    nature: string;
    evs: EvSpread;
    item: string;
  };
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

  onMount(async () => {
    saved = getSavedTeams();
    allNames = (await getAutocompleteList()).results;
    // The Team Tray is the shared working roster: arriving here without an
    // explicit shared team should open whatever is currently in the tray.
    const urlHasTeam = !!page.url.searchParams.get("p");
    if (!urlHasTeam && teamDock.members.length > 0 && team.length === 0) {
      await loadTeamNames(teamDock.members.slice(0, 6).map((m) => m.name));
    }
    if (!urlHasTeam) dockSyncEnabled = true;
  });

  function initSet(): TeamSet {
    return {
      moves: ["", "", "", ""],
      ability: "",
      nature: "",
      evs: zeroEvs(),
      item: "",
    };
  }

  function abilityTooltip(pokemonName: string, abilityName: string) {
    const a = metaCache[pokemonName]?.abilities.find(
      (o) => o.name === abilityName,
    );
    return a?.description ?? "";
  }

  function clearState() {
    if (team.length === 0) return;
    clearSnapshot = {
      team: [...team],
      sets: sets.map((s) => ({ ...s, moves: [...s.moves], evs: { ...s.evs } })),
      teamName,
    };
    sync.clear();
    team = [];
    sets = [];
    search = "";
    editingIndex = null;
    teamName = "My Team";
    evWarning = "";
    slotError = "";
    teamDock.clear();
    toast.show("Team cleared.", {
      actionLabel: "Undo",
      onAction: restoreClearedTeam,
    });
  }

  function restoreClearedTeam() {
    const previous = clearSnapshot;
    if (!previous) return;
    clearSnapshot = null;
    team = previous.team;
    sets = previous.sets;
    teamName = previous.teamName;
    dockSyncEnabled = true;
    syncUrl();
  }

  async function loadTeamNames(names: string[]) {
    if (loadingTeam) return;
    loadingTeam = true;
    editingIndex = null;
    slotError = "";
    team = [];
    sets = [];
    teamName = "My Team";
    try {
      // Fetch the starter roster in parallel — metadata is loaded on demand
      // when a slot is opened for editing.
      const details = await Promise.all(
        names.slice(0, 6).map(async (name) => {
          try {
            return await getPokemonDetail(name);
          } catch {
            return null;
          }
        }),
      );
      const seen = new Set<number>();
      team = details.filter((d): d is PokemonDetail => {
        if (!d || seen.has(d.id)) return false;
        seen.add(d.id);
        return true;
      });
      sets = team.map(() => initSet());
    } finally {
      loadingTeam = false;
    }
    syncUrl();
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
    showImport = !showImport;
    importError = "";
    if (showImport) {
      await tick();
      importTextarea?.scrollIntoView({ block: "nearest" });
      importTextarea?.focus({ preventScroll: true });
    }
  }

  function setEv(stat: keyof EvSpread, val: number) {
    if (editingIndex == null) return;
    const i = editingIndex;
    const s = sets[i] ?? initSet();
    const clamped = clamp(val, 0, 252);
    const evs = setEvValue(s.evs, stat, val);
    evWarning = evs[stat] !== clamped ? "Total EVs cannot exceed 510" : "";
    updateSetAt(i, { evs });
  }

  /** Patch one team member's set immutably. */
  function updateSetAt(i: number, patch: Partial<TeamSet>) {
    sets = sets.map((set, idx) => (idx === i ? { ...set, ...patch } : set));
  }

  /** Fetch a species into the team (deduped by id), pad its set, and preload
      its move/ability metadata. False when the detail fetch failed. */
  async function addTeamMember(name: string): Promise<boolean> {
    try {
      const d = await getPokemonDetail(name);
      if (!team.some((t) => t.id === d.id)) {
        team = [...team, d];
        while (sets.length < team.length) sets = [...sets, initSet()];
      }
    } catch {
      return false;
    }
    if (!metaCache[name]) {
      try {
        const meta = await getPokemonMetadata(name);
        metaCache[name] = { moves: meta.moves, abilities: meta.abilities };
      } catch {}
    }
    return true;
  }

  async function editPokemon(i: number) {
    evWarning = "";
    if (editingIndex === i) {
      editingIndex = null;
      return;
    }
    editingIndex = i;
    const p = team[i];
    while (sets.length <= i) sets = [...sets, initSet()];
    if (metaCache[p.name]) {
      moveOptions = metaCache[p.name].moves;
      abilityOptions = metaCache[p.name].abilities;
      return;
    }
    editLoading = true;
    try {
      const meta = await getPokemonMetadata(p.name);
      metaCache[p.name] = { moves: meta.moves, abilities: meta.abilities };
      moveOptions = meta.moves;
      abilityOptions = meta.abilities;
    } catch {
    } finally {
      editLoading = false;
    }
  }

  function pickMove(slot: number, name: string) {
    if (editingIndex == null) return;
    const s = sets[editingIndex];
    if (!s) return;

    updateSetAt(editingIndex, {
      moves: s.moves.map((m, j) => (j === slot ? name : m)),
    });
  }

  function pickAbility(name: string) {
    if (editingIndex == null) return;
    updateSetAt(editingIndex, { ability: name });
  }

  function pickNature(name: string) {
    if (editingIndex == null) return;
    updateSetAt(editingIndex, { nature: name });
  }

  function pickItem(name: string) {
    if (editingIndex == null) return;
    updateSetAt(editingIndex, { item: name });
  }

  function moveSlot(from: number, delta: -1 | 1) {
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
    syncUrl();
  }

  async function loadSavedTeam(t: SavedTeam) {
    loadingTeam = true;
    editingIndex = null;
    team = [];
    sets = [];
    teamName = t.name;
    try {
      for (const n of t.names.slice(0, 6)) {
        await addTeamMember(n);
      }
      sets = team.map((_, idx) => ({
        moves: padMoves(t.moves[idx] ?? []),
        ability: t.ability[idx] ?? "",
        nature: t.nature[idx] ?? "",
        evs: t.evs[idx] ? { ...zeroEvs(), ...t.evs[idx] } : zeroEvs(),
        item: t.item?.[idx] ?? "",
      }));
      syncUrl();
    } finally {
      loadingTeam = false;
    }
  }

  function removeSavedTeam(name: string) {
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
    editingIndex = null;
    syncUrl();
  }

  async function loadTeamFromUrl() {
    const p = page.url.searchParams.get("p");
    if (!p) {
      dockSyncEnabled = true;
      return;
    }
    const names = p.split(",").filter(Boolean).slice(0, 6);
    const currentNames = new Set(team.map((t) => t.name));
    const rawSets = page.url.searchParams.get("s");
    if (names.every((n) => currentNames.has(n))) {
      // Same members. Only URL-carried set data that differs from the board
      // still needs applying (a shared link whose movesets differ); when the
      // encoded sets match - e.g. after our own syncUrl() - there's nothing
      // to load.
      if (!rawSets || rawSets === encodeSets()) {
        dockSyncEnabled = true;
        return;
      }
    }
    const decoded = rawSets ? decodeSets(rawSets) : [];
    loadingTeam = true;
    try {
      for (const n of names) {
        if (team.some((t) => t.name === n)) continue;
        await addTeamMember(n);
      }
      while (sets.length < decoded.length)
        sets = [
          ...sets,
          ...decoded.slice(sets.length).map((d) => ({ ...initSet(), ...d })),
        ];
      for (let i = 0; i < Math.min(sets.length, decoded.length); i++) {
        if (decoded[i])
          sets = sets.map((s, idx) =>
            idx === i ? { ...s, ...decoded[i] } : s,
          );
      }
    } finally {
      loadingTeam = false;
      dockSyncEnabled = true;
    }
  }

  let lastTeamUrl = "";
  $effect(() => {
    const url = page.url.href;
    if (loadingTeam) return;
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
    if (!dockSyncEnabled || loadingTeam) return;
    teamDock.replace(snapshot);
  });

  function encodeSets() {
    return sets
      .slice(0, team.length)
      .map((s) => {
        const parts = [
          s.moves.join("|"),
          s.ability || "_",
          s.nature || "_",
          evsEncode(s.evs),
        ];
        if (s.item) parts.push(s.item);
        return parts.join("~");
      })
      .join(",");
  }

  function padMoves(moves: string[]) {
    const p = moves.slice(0, 4);
    while (p.length < 4) p.push("");
    return p;
  }

  function decodeSets(raw: string) {
    const parts = raw.split(",");
    const decoded: TeamSet[] = [];
    for (const part of parts) {
      const [movesRaw, ability, nature, evsRaw, item] = part.split("~");
      decoded.push({
        moves: padMoves((movesRaw || "").split("|").slice(0, 4)),
        ability: ability === "_" ? "" : ability,
        nature: nature === "_" ? "" : nature,
        evs: evsDecode(evsRaw || "0"),
        item: !item || item === "_" ? "" : item,
      });
    }
    return decoded;
  }

  /** Does a single set carry any user-chosen content? */
  function setHasContent(s: TeamSet | undefined): boolean {
    return (
      !!s &&
      (s.moves.some((m) => m) ||
        !!s.ability ||
        !!s.nature ||
        !!s.item ||
        evTotal(s.evs) > 0)
    );
  }

  function hasSets() {
    return sets.some(setHasContent);
  }

  /** Current team + sets as share/query params. */
  function buildParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (team.length) params.set("p", team.map((t) => t.name).join(","));
    if (hasSets()) params.set("s", encodeSets());
    return params;
  }

  function syncUrl() {
    sync.push(buildParams());
  }

  async function addToTeam(name: string) {
    if (team.length >= 6) return;
    search = "";
    slotError = "";
    await selectPokemonSlot(name, {
      setLoading: (v) => (loading = v),
      apply: (detail) => {
        if (!team.some((t) => t.id === detail.id)) {
          team = [...team, detail];
          sets = [...sets, initSet()];
          syncUrl();
        }
      },
      onError: (msg) => (slotError = msg),
    });
  }

  function removeFromTeam(id: number) {
    const idx = team.findIndex((p) => p.id === id);
    team = team.filter((p) => p.id !== id);
    sets = sets.filter((_, i) => i !== idx);
    if (editingIndex === idx) editingIndex = null;
    syncUrl();
  }

  function exportTeam() {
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
    const parsed = parseShowdownTeam(importText);
    if (parsed.length === 0) {
      importError = "No Pokémon sets found in the pasted text.";
      return;
    }
    importError = "";
    importLoading = true;
    try {
      const resolved: { set: (typeof parsed)[number]; name: string | null }[] =
        [];
      for (const set of parsed) {
        const slug = showdownNameToApi(set.species);
        resolved.push({ set, name: await resolveImportSpecies(slug) });
      }
      const missing = resolved.filter((r) => !r.name).map((r) => r.set.species);
      if (missing.length > 0) {
        importError = `Couldn't recognize: ${missing.join(", ")}.`;
        return;
      }
      for (const { name } of resolved) {
        const n = name!;
        if (team.length >= 6) break;
        if (team.some((t) => t.name === n)) continue;
        if (!(await addTeamMember(n))) continue;
      }
      const bySpecies = new Map(resolved.map((r) => [r.name!, r.set]));
      sets = sets.map((s, i) => {
        const name = team[i]?.name;
        const parsedSet = bySpecies.get(name);
        if (!parsedSet) return s;
        const meta = metaCache[name];
        const moves = parsedSet.moves
          .map(moveNameToApi)
          .filter((m) => meta?.moves.some((o) => o.name === m))
          .slice(0, 4);
        return {
          ...s,
          item: parsedSet.item || s.item,
          moves: padMoves(moves),
          ability: meta?.abilities.some((a) => a.name === parsedSet.ability)
            ? parsedSet.ability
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
      syncUrl();
      showImport = false;
      importText = "";
    } finally {
      importLoading = false;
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

  /** Best type-effectiveness multiplier of the team's chosen moves per defending type. */
  let offense = $derived.by(() => {
    const best: Record<string, number> = {};
    for (const t of ALL_TYPES) best[t] = 0;
    for (let i = 0; i < team.length; i++) {
      const meta = metaCache[team[i].name];
      const set = sets[i];
      if (!meta || !set) continue;
      for (const moveName of set.moves.filter(Boolean)) {
        const m = meta.moves.find((o) => o.name === moveName);
        if (!m) continue;
        const chart = TYPE_CHART[m.type];
        if (!chart) continue;
        for (const [defType, mult] of Object.entries(chart)) {
          if (mult > best[defType]) best[defType] = mult;
        }
      }
    }
    return best;
  });
  let teamStrong = $derived(ALL_TYPES.filter((t) => offense[t] >= 2));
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
      if (teamBlind.length > 0) {
        const shown = teamBlind.slice(0, 4).map(formatName).join(", ");
        out.push({
          tone: "weak",
          text: `No super-effective move vs ${shown}${teamBlind.length > 4 ? ` +${teamBlind.length - 4} more` : ""}`,
        });
      } else {
        out.push({
          tone: "good",
          text: "Your chosen moves hit every type super effectively.",
        });
      }
      if (moveSplit.total > 0) {
        const physPct = Math.round(
          (moveSplit.physical / moveSplit.total) * 100,
        );
        if (physPct >= 75 || physPct <= 25) {
          out.push({
            tone: "info",
            text: `Attack split is ${physPct}% physical / ${100 - physPct}% special and status — consider mixing damage types.`,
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
      empty: "None — nice!",
    },
    {
      title: "Resistances",
      color: styles.sectionGreen,
      types: teamSafe,
      empty: "None",
    },
    {
      title: "Strong coverage",
      color: styles.sectionGreen,
      types: teamStrong,
      empty: teamHasMoves
        ? "Nothing hits super effectively"
        : "Pick moves to see coverage",
    },
    {
      title: "Blind spots",
      color: styles.sectionRed,
      types: teamBlind,
      empty: teamHasMoves
        ? "None — great coverage!"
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
  <title>Team Builder — PokéRemote</title>
</svelte:head>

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
        disabled={team.length === 0}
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
        disabled={team.length === 0}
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
        aria-expanded={showImport}
        {...stylex.attrs(styles.secondaryButton)}
        >{showImport ? "Close import" : "Import from Showdown"}</button
      >
      <ClearButton onclick={clearState} />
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
      disabled={team.length >= 6}
      placeholder={team.length >= 6 ? "Team is full" : "Add a Pokémon..."}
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
          aria-label="Paste a Pokémon Showdown team"
          placeholder={"Paste a Showdown team here, e.g.\n\nGarchomp @ Rocky Helmet\nAbility: Rough Skin\nEVs: 252 HP / 4 Atk / 252 Spe\nJolly Nature\n- Earthquake\n- Stealth Rock\n- Dragon Claw\n- Swords Dance"}
          {...stylex.attrs(styles.importTextarea)}></textarea>
        {#if importError}<p {...stylex.attrs(styles.errorText)} role="alert">
            {importError}
          </p>{/if}
        <div {...stylex.attrs(styles.importActions)}>
          <button
            onclick={importShowdown}
            disabled={importLoading || !importText.trim()}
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

  <div {...stylex.attrs(styles.slotsGrid)}>
    {#each Array(6) as _, i}
      {#if team[i]}
        {@const p = team[i]}
        {@const color = typeColor(p.types)}
        {@const hasSet = setHasContent(sets[i])}
        <div {...stylex.attrs(styles.slotWrap)}>
          <button
            type="button"
            {...stylex.attrs(
              shared.panel,
              styles.slotButton,
              dynamic.boxShadow(`inset 0 0 0 1px ${color}40`),
            )}
            onclick={(e) => {
              if (e.shiftKey) quickInspector.open(p.name);
              else editPokemon(i);
            }}
            title={hoverTitle(i)}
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
              disabled={i === 0}
              onclick={() => moveSlot(i, -1)}
              aria-label="Move slot left"
              title="Move left"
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
              disabled={i >= team.length - 1}
              onclick={() => moveSlot(i, 1)}
              aria-label="Move slot right"
              title="Move right"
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
            onclick={() => removeFromTeam(p.id)}
            aria-label="Remove from team"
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

  {#if editingIndex != null && team[editingIndex]}
    {@const i = editingIndex}
    {@const p = team[i]}
    {@const s = sets[i] ?? initSet()}
    {@const color = typeColor(p.types)}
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
                      meta: `${m.power ?? "—"}/${m.accuracy ?? "—"}/${m.pp ?? "—"}`,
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
                            >{move.power ?? "—"}/{move.accuracy ??
                              "—"}/{move.pp ?? "—"}</span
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
                  if (editingIndex == null) return;
                  evWarning = "";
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
          {...stylex.attrs(styles.accentButton)}>Try a sample team</button
        >
        <button
          type="button"
          onclick={surpriseTeam}
          {...stylex.attrs(styles.secondaryButton)}>Surprise me</button
        >
        <button
          type="button"
          onclick={toggleImport}
          {...stylex.attrs(styles.secondaryButton)}>Paste Showdown</button
        >
        <button
          type="button"
          onclick={focusTeamSearch}
          {...stylex.attrs(styles.secondaryButton)}>Add from Pokédex</button
        >
      </div>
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
                      dynamic.color(TYPE_COLORS[t]),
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
              Coverage gap finder — types covering shared weaknesses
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
        {#if saved.length}
          <div>
            <h3 {...stylex.attrs(styles.savedTitle)}>
              Saved teams (click to load)
            </h3>
            <div {...stylex.attrs(styles.savedList)}>
              {#each saved.slice(0, 6) as t}
                <div {...stylex.attrs(styles.savedItem)}>
                  <button
                    type="button"
                    onclick={() => loadSavedTeam(t)}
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
            Assign moves to teammates to see Physical vs Special balance.
          </p>
        {:else}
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
                            {s.ability ? formatName(s.ability) : "—"}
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
                            {s.nature || "—"}</span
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
