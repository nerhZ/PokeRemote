<script module lang="ts">
  /** Query parameters owned by the damage calculator (excluded from a/b). */
  export const CALC_PARAM_KEYS = [
    "move",
    "al",
    "dl",
    "n",
    "dn",
    "ai",
    "di",
    "ae",
    "de",
    "it",
    "dt",
    "w",
    "ter",
    "c",
    "brn",
    "ref",
    "ls",
    "asg",
    "dsg",
    "r",
  ];
</script>

<script lang="ts">
  import { navigating, page } from "$app/state";
  import { resolve } from "$app/paths";
  import { getPokemonMoves } from "#lib/api.js";
  import { pageUrlSync } from "#lib/url-state.js";
  import {
    TYPE_CHART,
    NATURE_OPTIONS,
    NATURE_STAT_MODS,
    calculateDamage,
    statValue,
    statStageMultiplier,
    formatName,
    multiplierLabel,
    type EvolutionStage,
    type MoveInfo,
    type PokemonDetail,
    type PokemonMoves,
  } from "#lib/pokemon-types.js";
  import { baseSpeciesName } from "#lib/api.js";
  import {
    EV_STATS,
    zeroEvs,
    evTotal,
    evsEncode,
    evsDecode,
    setEvValue,
    getSavedTeams,
    type EvSpread,
    type SavedTeam,
  } from "#lib/storage.js";
  import PokemonSearch from "#lib/components/PokemonSearch.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import MoveTooltip from "#lib/components/MoveTooltip.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import EVInput from "#lib/components/EVInput.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import { clamp } from "#lib/utils.js";
  import { onDestroy, onMount, untrack } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../styles/dynamic.stylex";
  import { normalizeDefEvs, swapCalcParams } from "./calc-params";
  import { styles } from "./DamageCalcPanel.styles";

  let {
    allNames,
    searchAtt = $bindable(""),
    searchDef = $bindable(""),
    attacker,
    defender,
    loadingAtt,
    loadingDef,
    attError,
    defError,
    onSelectAttacker,
    onSelectDefender,
    sync,
  }: {
    allNames: { name: string; id: number }[];
    searchAtt: string;
    searchDef: string;
    attacker: PokemonDetail | null;
    defender: PokemonDetail | null;
    loadingAtt: boolean;
    loadingDef: boolean;
    attError: string;
    defError: string;
    onSelectAttacker: (name: string) => void;
    onSelectDefender: (name: string) => void;
    sync: ReturnType<typeof pageUrlSync>;
  } = $props();

  let savedTeams = $state<SavedTeam[]>([]);
  let moveList = $state<PokemonMoves | null>(null);
  let movesError = $state(false);
  let selectedMove = $state<MoveInfo | null>(null);
  type PendingMove = { name: string | null; forName: string | null };
  let pendingMove: PendingMove | null = null;
  let attLevel = $state(50);
  let defLevel = $state(50);
  let attLevelDraft = $state("50");
  let defLevelDraft = $state("50");
  let moveFilter = $state("");

  let attNature = $state("");
  let attItem = $state("");
  let defItem = $state("");
  let attIv = $state(31);
  let defIv = $state(31);
  let attEvs = $state<EvSpread>(zeroEvs());
  let defEvs = $state<EvSpread>(zeroEvs());

  let weather = $state("");
  let terrain = $state("");
  let crit = $state(false);
  let burned = $state(false);
  let reflect = $state(false);
  let lightScreen = $state(false);
  let attStage = $state(0);
  let defStage = $state(0);
  let defNature = $state("");
  let roll = $state<"random" | "min" | "max">("random");

  const STAGE_OPTIONS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];

  const WEATHER_OPTIONS = [
    { value: "rain", label: "Rain" },
    { value: "sun", label: "Sun" },
    { value: "sand", label: "Sandstorm" },
    { value: "snow", label: "Snow" },
  ];

  const TERRAIN_OPTIONS = [
    { value: "electric", label: "Electric Terrain" },
    { value: "grassy", label: "Grassy Terrain" },
    { value: "psychic", label: "Psychic Terrain" },
    { value: "misty", label: "Misty Terrain" },
  ];

  const ROLL_OPTIONS = [
    { value: "random", label: "Random roll (85–100%)" },
    { value: "min", label: "Min roll (85%)" },
    { value: "max", label: "Max roll (100%)" },
  ];

  type CalcItem = {
    label: string;
    mult: number;
    stat?: "physical" | "special";
    type?: string;
    eff2x?: boolean;
  };

  const ATTACK_ITEMS: CalcItem[] = [
    { label: "Life Orb", mult: 1.3 },
    { label: "Choice Band", mult: 1.5, stat: "physical" },
    { label: "Choice Specs", mult: 1.5, stat: "special" },
    { label: "Expert Belt", mult: 1.2, eff2x: true },
    { label: "Muscle Band", mult: 1.1, stat: "physical" },
    { label: "Wise Glasses", mult: 1.1, stat: "special" },
    { label: "Silk Scarf", mult: 1.2, type: "normal" },
    { label: "Charcoal", mult: 1.2, type: "fire" },
    { label: "Mystic Water", mult: 1.2, type: "water" },
    { label: "Miracle Seed", mult: 1.2, type: "grass" },
    { label: "Magnet", mult: 1.2, type: "electric" },
    { label: "Never-Melt Ice", mult: 1.2, type: "ice" },
    { label: "Black Belt", mult: 1.2, type: "fighting" },
    { label: "Poison Barb", mult: 1.2, type: "poison" },
    { label: "Soft Sand", mult: 1.2, type: "ground" },
    { label: "Sharp Beak", mult: 1.2, type: "flying" },
    { label: "Twisted Spoon", mult: 1.2, type: "psychic" },
    { label: "Silver Powder", mult: 1.2, type: "bug" },
    { label: "Hard Stone", mult: 1.2, type: "rock" },
    { label: "Spell Tag", mult: 1.2, type: "ghost" },
    { label: "Dragon Fang", mult: 1.2, type: "dragon" },
    { label: "Metal Coat", mult: 1.2, type: "steel" },
    { label: "Black Glasses", mult: 1.2, type: "dark" },
    { label: "Pixie Plate", mult: 1.2, type: "fairy" },
  ];

  const DEFENSE_ITEMS: CalcItem[] = [
    { label: "Assault Vest", mult: 1.5, stat: "special" },
    { label: "Eviolite", mult: 1.5 },
  ];

  function serializeCalcParams(sp: Pick<URLSearchParams, "get">): string {
    return CALC_PARAM_KEYS.map((k) => `${k}=${sp.get(k) ?? ""}`).join("&");
  }

  function matchCalcItem(items: CalcItem[], raw: string): string {
    if (!raw) return "";
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return items.find((i) => norm(i.label) === norm(raw))?.label ?? "";
  }

  function clampInt(raw: string, min: number, max: number, fallback: number) {
    const v = parseInt(raw, 10);
    return Number.isFinite(v) ? clamp(v, min, max) : fallback;
  }

  function parseLevel(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const v = Number(trimmed);
    if (!Number.isFinite(v)) return null;
    return clamp(Math.trunc(v), 1, 100);
  }

  function clampLevel(v: number, fallback = 50): number {
    return Number.isFinite(v) ? clamp(Math.trunc(v), 1, 100) : fallback;
  }

  function setAttLevel(v: number) {
    attLevel = clampLevel(v);
    attLevelDraft = String(attLevel);
  }

  function setDefLevel(v: number) {
    defLevel = clampLevel(v);
    defLevelDraft = String(defLevel);
  }

  function handleAttLevelInput(input: HTMLInputElement) {
    const raw = input.value;
    const parsed = parseLevel(raw);
    if (parsed === null) {
      attLevelDraft = raw;
      return;
    }
    attLevel = parsed;
    const next = String(parsed);
    attLevelDraft = next;
    if (raw !== next) input.value = next;
  }

  function handleDefLevelInput(input: HTMLInputElement) {
    const raw = input.value;
    const parsed = parseLevel(raw);
    if (parsed === null) {
      defLevelDraft = raw;
      return;
    }
    defLevel = parsed;
    const next = String(parsed);
    defLevelDraft = next;
    if (raw !== next) input.value = next;
  }

  function commitAttLevel(input: HTMLInputElement) {
    const parsed = parseLevel(input.value);
    attLevel = parsed ?? clampLevel(attLevel);
    attLevelDraft = String(attLevel);
    if (input.value !== attLevelDraft) input.value = attLevelDraft;
    syncUrl();
  }

  function commitDefLevel(input: HTMLInputElement) {
    const parsed = parseLevel(input.value);
    defLevel = parsed ?? clampLevel(defLevel);
    defLevelDraft = String(defLevel);
    if (input.value !== defLevelDraft) input.value = defLevelDraft;
    syncUrl();
  }

  function normalizeAttLevel(input: HTMLInputElement) {
    const parsed = parseLevel(input.value);
    attLevel = parsed ?? clampLevel(attLevel);
    attLevelDraft = String(attLevel);
    if (input.value !== attLevelDraft) input.value = attLevelDraft;
  }

  function normalizeDefLevel(input: HTMLInputElement) {
    const parsed = parseLevel(input.value);
    defLevel = parsed ?? clampLevel(defLevel);
    defLevelDraft = String(defLevel);
    if (input.value !== defLevelDraft) input.value = defLevelDraft;
  }

  let attLevelSafe = $derived(clampLevel(attLevel));
  let defLevelSafe = $derived(clampLevel(defLevel));

  function baseStat(p: PokemonDetail, name: string): number {
    return p.stats.find((s) => s.name === name)?.base_stat ?? 0;
  }

  function isNfe(p: PokemonDetail): boolean {
    const target = baseSpeciesName(p.species_name);
    function hasChildren(stage: EvolutionStage): boolean {
      if (baseSpeciesName(stage.name) === target)
        return stage.children.length > 0;
      return stage.children.some(hasChildren);
    }
    return p.evolution ? hasChildren(p.evolution) : false;
  }

  onMount(() => {
    savedTeams = getSavedTeams().filter((t) => t.names.length > 0);
  });

  const matchupPath = resolve("/matchup");
  let destroyed = false;
  function isOnMatchup() {
    return !destroyed && page.url.pathname === matchupPath;
  }
  function isLeavingMatchup() {
    const target = navigating?.to?.url.pathname;
    return !!target && target !== matchupPath;
  }
  function isActiveMatchup() {
    return isOnMatchup() && !isLeavingMatchup();
  }
  function activeCalcSearchParams() {
    const pending =
      navigating?.to?.url.pathname === page.url.pathname
        ? navigating.to.url.searchParams
        : null;
    return pending ?? page.url.searchParams;
  }

  onDestroy(() => {
    destroyed = true;
    pendingMove = null;
  });

  let lastCalcQuery = "";
  $effect(() => {
    const sp = activeCalcSearchParams();
    if (!isActiveMatchup()) return;
    const serialized = serializeCalcParams(sp);
    if (serialized === lastCalcQuery) return;
    lastCalcQuery = serialized;

    const mv = sp.get("move");
    const al = sp.get("al");
    const dl = sp.get("dl");
    const n = sp.get("n");
    const dn = sp.get("dn");
    const ai = sp.get("ai");
    const di = sp.get("di");
    const ae = sp.get("ae");
    const de = sp.get("de");
    const it = sp.get("it");
    const dt = sp.get("dt");
    const w = sp.get("w");
    const ter = sp.get("ter");
    const c = sp.get("c");
    const brn = sp.get("brn");
    const ref = sp.get("ref");
    const ls = sp.get("ls");
    const asg = sp.get("asg");
    const dsg = sp.get("dsg");
    const r = sp.get("r");

    setAttLevel(al ? clampInt(al, 1, 100, 50) : 50);
    setDefLevel(dl ? clampInt(dl, 1, 100, 50) : 50);
    attNature = n && n in NATURE_STAT_MODS ? n : "";
    defNature = dn && dn in NATURE_STAT_MODS ? dn : "";
    attIv = ai ? clampInt(ai, 0, 31, 31) : 31;
    defIv = di ? clampInt(di, 0, 31, 31) : 31;
    attEvs = ae ? evsDecode(ae) : zeroEvs();
    defEvs = de ? normalizeDefEvs(evsDecode(de)) : zeroEvs();
    attItem = it ? matchCalcItem(ATTACK_ITEMS, it) || it : "";
    defItem = dt ? matchCalcItem(DEFENSE_ITEMS, dt) || dt : "";
    weather = w && WEATHER_OPTIONS.some((o) => o.value === w) ? w : "";
    terrain = ter && TERRAIN_OPTIONS.some((o) => o.value === ter) ? ter : "";
    crit = c === "1";
    burned = brn === "1";
    reflect = ref === "1";
    lightScreen = ls === "1";
    attStage = asg ? clampInt(asg, -6, 6, 0) : 0;
    defStage = dsg ? clampInt(dsg, -6, 6, 0) : 0;
    roll = r === "min" || r === "max" ? r : "random";

    if (mv) {
      if (moveList) {
        selectedMove =
          flattenMoves(moveList).find((m) => m.name === mv) ?? selectedMove;
        pendingMove = null;
      } else {
        pendingMove = {
          name: mv,
          forName: untrack(() => attacker?.name) ?? null,
        };
      }
    } else {
      pendingMove = null;
      selectedMove = null;
    }
  });

  function buildCalcParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (selectedMove) params.set("move", selectedMove.name);
    if (attLevelSafe !== 50) params.set("al", String(attLevelSafe));
    if (defLevelSafe !== 50) params.set("dl", String(defLevelSafe));
    if (attNature) params.set("n", attNature);
    if (defNature) params.set("dn", defNature);
    if (attIv !== 31) params.set("ai", String(attIv));
    if (defIv !== 31) params.set("di", String(defIv));
    if (evTotal(attEvs) > 0) params.set("ae", evsEncode(attEvs));
    if (evTotal(defEvs) > 0) params.set("de", evsEncode(defEvs));
    if (attItem) params.set("it", attItem);
    if (defItem) params.set("dt", defItem);
    if (weather) params.set("w", weather);
    if (terrain) params.set("ter", terrain);
    if (crit) params.set("c", "1");
    if (burned) params.set("brn", "1");
    if (reflect) params.set("ref", "1");
    if (lightScreen) params.set("ls", "1");
    if (attStage !== 0) params.set("asg", String(attStage));
    if (defStage !== 0) params.set("dsg", String(defStage));
    if (roll !== "random") params.set("r", roll);
    return params;
  }

  function syncUrl() {
    if (!isActiveMatchup()) return;
    const params = buildCalcParams();
    lastCalcQuery = serializeCalcParams(params);
    sync.pushMerged(params, CALC_PARAM_KEYS);
  }

  /**
   * Swap attacker/defender-specific inputs and return the new calc query
   * params. The parent combines them with the swapped `a`/`b` values in one
   * URL update so the two navigations cannot race or resurrect stale params.
   */
  export function swapSides(): URLSearchParams {
    const params = swapCalcParams(buildCalcParams());
    const prevAttLevel = attLevelSafe;
    const prevDefLevel = defLevelSafe;
    const prevAttNature = attNature;
    const prevDefNature = defNature;
    const prevAttIv = attIv;
    const prevDefIv = defIv;
    const prevAttEvs = { ...attEvs };
    const prevDefEvs = { ...defEvs };
    const prevAttStage = attStage;
    const prevDefStage = defStage;

    setAttLevel(prevDefLevel);
    setDefLevel(prevAttLevel);
    attNature = prevDefNature;
    defNature = prevAttNature;
    attIv = prevDefIv;
    defIv = prevAttIv;
    attEvs = normalizeDefEvs(prevDefEvs);
    // The defender EV grid only exposes HP / Def / SpD / Spe, so drop the
    // attacker's Atk / SpA EVs when moving them into the defender slot.
    defEvs = normalizeDefEvs(prevAttEvs);
    attStage = prevDefStage;
    defStage = prevAttStage;
    attItem = "";
    defItem = "";
    selectedMove = null;
    pendingMove = null;
    moveList = null;
    loadedAttName = "";
    lastCalcQuery = serializeCalcParams(params);
    return params;
  }

  export function resetCalc() {
    setAttLevel(50);
    setDefLevel(50);
    attNature = "";
    defNature = "";
    attItem = "";
    defItem = "";
    attIv = 31;
    defIv = 31;
    attEvs = zeroEvs();
    defEvs = zeroEvs();
    weather = "";
    terrain = "";
    crit = false;
    burned = false;
    reflect = false;
    lightScreen = false;
    attStage = 0;
    defStage = 0;
    roll = "random";
    selectedMove = null;
    pendingMove = null;
    moveList = null;
    movesError = false;
    moveFilter = "";
    loadedAttName = "";
    lastCalcQuery = serializeCalcParams(new URLSearchParams());
  }

  /** Flatten all learn methods (level-up, TM, tutor, egg) into one deduplicated move list. */
  function flattenMoves(m: PokemonMoves | null): MoveInfo[] {
    if (!m) return [];
    const seen = new Set<string>();
    const out: MoveInfo[] = [];
    for (const group of [m.level_up, m.machine, m.tutor, m.egg]) {
      for (const mv of group) {
        if (!seen.has(mv.name)) {
          seen.add(mv.name);
          out.push(mv);
        }
      }
    }
    return out;
  }

  let allMoves = $derived(flattenMoves(moveList));

  let loadedAttName = "";
  async function loadAttackerMoves(p: PokemonDetail) {
    if (destroyed || !untrack(() => isActiveMatchup())) return;
    const fetchName = p.name;
    selectedMove = null;
    moveList = null;
    movesError = false;
    moveFilter = "";
    try {
      let m = await getPokemonMoves(fetchName);
      if (!isActiveMatchup()) return;
      if ((!m || flattenMoves(m).length === 0) && p.name !== p.species_name) {
        m = await getPokemonMoves(p.species_name);
        if (!isActiveMatchup()) return;
      }
      if (untrack(() => attacker?.name) !== fetchName) return;
      moveList = m;
      const currentPending = pendingMove;
      const matchesPending =
        currentPending !== null &&
        (currentPending.forName === null ||
          currentPending.forName === fetchName ||
          currentPending.forName === p.species_name);
      const targetMove = matchesPending
        ? currentPending.name
        : untrack(() => page.url.searchParams.get("move"));
      if (matchesPending) pendingMove = null;
      selectedMove =
        targetMove && m
          ? (flattenMoves(m).find((mv) => mv.name === targetMove) ?? null)
          : null;
      if (matchesPending) syncUrl();
    } catch {
      if (!isActiveMatchup()) return;
      if (untrack(() => attacker?.name) !== fetchName) return;
      movesError = true;
    }
  }

  $effect(() => {
    const p = attacker;
    const name = p?.name ?? "";
    if (name === loadedAttName) return;
    loadedAttName = name;
    if (!p) {
      pendingMove = null;
      selectedMove = null;
      moveList = null;
      movesError = false;
      return;
    }
    if (
      pendingMove &&
      pendingMove.forName !== null &&
      pendingMove.forName !== name &&
      pendingMove.forName !== p.species_name
    ) {
      pendingMove = null;
    }
    void loadAttackerMoves(p);
  });

  function applySavedTeammate(side: "att" | "def", rawValue: string) {
    if (!isActiveMatchup() || !rawValue) return;
    const [tiRaw, miRaw] = rawValue.split(":");
    const t = savedTeams[Number(tiRaw)];
    const mi = Number(miRaw);
    const memberName = t?.names[mi];
    if (!t || !memberName) return;

    const nature = t.nature[mi] ?? "";
    const evs = t.evs[mi] ? { ...t.evs[mi] } : zeroEvs();
    const rawItem = t.item[mi] ?? "";
    if (side === "att") {
      attNature = nature in NATURE_STAT_MODS ? nature : "";
      attEvs = evs;
      attItem = matchCalcItem(ATTACK_ITEMS, rawItem);
      const firstMove = t.moves[mi]?.find(Boolean) ?? null;
      const alreadyCurrent = attacker?.name === memberName;
      if (alreadyCurrent) {
        searchAtt = memberName;
        selectedMove = null;
        if (moveList) {
          selectedMove = firstMove
            ? (flattenMoves(moveList).find((mv) => mv.name === firstMove) ??
              null)
            : null;
          pendingMove = null;
        } else {
          pendingMove = { name: firstMove, forName: memberName };
          if (attacker && movesError) void loadAttackerMoves(attacker);
        }
      } else {
        selectedMove = null;
        pendingMove = { name: firstMove, forName: memberName };
        onSelectAttacker(memberName);
      }
    } else {
      defNature = nature in NATURE_STAT_MODS ? nature : "";
      defEvs = normalizeDefEvs(evs);
      defItem = matchCalcItem(DEFENSE_ITEMS, rawItem);
      onSelectDefender(memberName);
    }
    syncUrl();
  }

  function pickMove(m: MoveInfo) {
    selectedMove = m;
    pendingMove = null;
    syncUrl();
  }

  function setAttEv(key: keyof EvSpread, val: number) {
    attEvs = setEvValue(attEvs, key, val);
    syncUrl();
  }

  function setDefEv(key: keyof EvSpread, val: number) {
    defEvs = setEvValue(defEvs, key, val);
    syncUrl();
  }

  function estimateKO(min: number, max: number, hp: number): string {
    if (min >= hp) return "OHKO";
    if (max >= hp) return "OHKO (high roll)";
    if (min * 2 >= hp) return "2HKO";
    if (max * 2 >= hp) return "2HKO (high roll)";
    if (min * 3 >= hp) return "3HKO";
    return "4HKO+";
  }

  function effectivenessLabel(effectiveness: number): string {
    if (effectiveness === 0) return "No effect";
    if (effectiveness < 1)
      return `Not very effective (${multiplierLabel(effectiveness)})`;
    if (effectiveness > 1)
      return `Super effective (${multiplierLabel(effectiveness)})`;
    return "Normal (1×)";
  }

  function attackItemMult(
    effectiveness: number,
    isSpecial: boolean,
    moveType: string,
  ): number {
    const item = ATTACK_ITEMS.find((i) => i.label === attItem);
    if (!item) return 1;
    if (item.type && moveType !== item.type) return 1;
    if (item.stat && (item.stat === "special") !== isSpecial) return 1;
    if (item.eff2x && effectiveness < 2) return 1;
    return item.mult;
  }

  function defenseItemMult(isSpecial: boolean): number {
    const item = DEFENSE_ITEMS.find((i) => i.label === defItem);
    if (!item || !defender) return 1;
    // Eviolite only boosts Pokémon that can still evolve.
    if (item.label === "Eviolite" && !isNfe(defender)) return 1;
    if (item.stat && (item.stat === "special") !== isSpecial) return 1;
    return item.mult;
  }

  type DamageResult =
    | { kind: "message"; label: string }
    | {
        kind: "damage";
        min: number;
        max: number;
        minPct: number;
        maxPct: number;
        effectiveness: number;
        effLabel: string;
        stab: boolean;
        isSpecial: boolean;
        atk: number;
        def: number;
        hp: number;
        ko: string;
        critRange: { min: number; max: number } | null;
        conditions: string[];
      };

  function weatherMult(moveType: string): number {
    if (weather === "rain")
      return moveType === "water" ? 1.5 : moveType === "fire" ? 0.5 : 1;
    if (weather === "sun")
      return moveType === "fire" ? 1.5 : moveType === "water" ? 0.5 : 1;
    return 1;
  }

  function terrainMult(moveType: string): number {
    if (terrain === "electric" && moveType === "electric") return 1.3;
    if (terrain === "grassy" && moveType === "grass") return 1.3;
    if (terrain === "psychic" && moveType === "psychic") return 1.3;
    if (terrain === "misty" && moveType === "dragon") return 0.5;
    return 1;
  }

  function computeMove(move: MoveInfo): DamageResult | null {
    if (!attacker || !defender) return null;
    if (move.damage_class === "status")
      return {
        kind: "message",
        label: "This move deals no direct damage.",
      };
    if (move.power == null || move.power <= 0)
      return {
        kind: "message",
        label: `${formatName(move.name)} has variable power, which this calculator doesn't support yet. Pick a fixed-power move.`,
      };
    const power = move.power;

    const isSpecial = move.damage_class === "special";
    const atkKey = isSpecial ? "special-attack" : "attack";
    const defKey = isSpecial ? "special-defense" : "defense";
    const baseAtk = baseStat(attacker, atkKey);
    const baseDef = baseStat(defender, defKey);
    const baseHp = baseStat(defender, "hp");

    const nature = attNature ? NATURE_STAT_MODS[attNature] : null;
    const atkEv = attEvs[isSpecial ? "spa" : "atk"];
    const defEv = defEvs[isSpecial ? "spd" : "def"];
    const hpEv = defEvs.hp;

    const atk = statValue(baseAtk, attLevelSafe, {
      iv: attIv,
      ev: atkEv,
      nature,
      statKey: atkKey,
    });
    const defNatureMods = defNature ? NATURE_STAT_MODS[defNature] : null;
    const def = statValue(baseDef, defLevelSafe, {
      iv: defIv,
      ev: defEv,
      nature: defNatureMods,
      statKey: defKey,
    });
    const hp = statValue(baseHp, defLevelSafe, {
      iv: defIv,
      ev: hpEv,
      hp: true,
      nature: null,
    });

    const envDefMult =
      (weather === "sand" && isSpecial && defender.types.includes("rock")) ||
      (weather === "snow" && !isSpecial && defender.types.includes("ice"))
        ? 1.5
        : 1;

    const baseEffectiveDef = Math.floor(def * defenseItemMult(isSpecial));
    let effectiveness = 1;
    for (const dt of defender.types) {
      const mult = TYPE_CHART[move.type]?.[dt];
      if (mult !== undefined) effectiveness *= mult;
    }

    if (effectiveness === 0)
      return {
        kind: "message",
        label: `${formatName(defender.name)} is immune to ${formatName(move.type)} moves - no effect.`,
      };

    const stab = attacker.types.includes(move.type);

    const wm = weatherMult(move.type);
    const tm = terrainMult(move.type);

    function calc(isCritical: boolean) {
      const itemMult = attackItemMult(effectiveness, isSpecial, move.type);
      const effectiveAttStage = isCritical ? Math.max(0, attStage) : attStage;
      const effectiveDefStage = isCritical ? Math.min(0, defStage) : defStage;
      const stagedAtk = Math.max(
        1,
        Math.floor(atk * statStageMultiplier(effectiveAttStage)),
      );
      const stagedDefBase = Math.max(
        1,
        Math.floor(baseEffectiveDef * statStageMultiplier(effectiveDefStage)),
      );
      const burnMult = !isSpecial && burned ? 0.5 : 1;
      const screenMult = isCritical
        ? 1
        : !isSpecial && reflect
          ? 0.5
          : isSpecial && lightScreen
            ? 0.5
            : 1;
      return calculateDamage({
        level: attLevelSafe,
        power,
        attack: stagedAtk,
        defense: isCritical
          ? stagedDefBase
          : Math.max(1, Math.floor(stagedDefBase * envDefMult)),
        stab,
        typeEffectiveness: effectiveness,
        isCritical,
        modifiers: [itemMult, wm, tm, burnMult, screenMult],
      });
    }

    const { min, max } = calc(crit);
    const critRange = crit ? null : calc(true);
    const ko = estimateKO(min, max, hp);

    const conditions: string[] = [];
    if (weather)
      conditions.push(
        WEATHER_OPTIONS.find((o) => o.value === weather)?.label ?? weather,
      );
    if (terrain)
      conditions.push(
        TERRAIN_OPTIONS.find((o) => o.value === terrain)?.label ?? terrain,
      );
    if (attStage !== 0)
      conditions.push(`Atk ${attStage > 0 ? `+${attStage}` : attStage}`);
    if (defStage !== 0)
      conditions.push(`Def ${defStage > 0 ? `+${defStage}` : defStage}`);
    if (burned && !isSpecial) conditions.push("Burned (0.5×)");
    if (reflect && !isSpecial && !crit) conditions.push("Reflect (0.5×)");
    if (lightScreen && isSpecial && !crit)
      conditions.push("Light Screen (0.5×)");
    if (crit) conditions.push("Critical hit");
    if (roll !== "random")
      conditions.push(roll === "min" ? "Min roll" : "Max roll");

    return {
      kind: "damage",
      min,
      max,
      minPct: Math.round((min / hp) * 100),
      maxPct: Math.round((max / hp) * 100),
      effectiveness,
      effLabel: effectivenessLabel(effectiveness),
      stab,
      isSpecial,
      atk: Math.max(
        1,
        Math.floor(
          atk * statStageMultiplier(crit ? Math.max(0, attStage) : attStage),
        ),
      ),
      def: Math.max(
        1,
        Math.floor(
          baseEffectiveDef *
            statStageMultiplier(crit ? Math.min(0, defStage) : defStage) *
            (crit ? 1 : envDefMult),
        ),
      ),
      hp,
      ko,
      critRange,
      conditions,
    };
  }

  let damageResult = $derived(selectedMove ? computeMove(selectedMove) : null);

  let attAdvancedCount = $derived(
    (evTotal(attEvs) > 0 ? 1 : 0) +
      (attIv !== 31 ? 1 : 0) +
      (attStage !== 0 ? 1 : 0),
  );
  let defAdvancedCount = $derived(
    (evTotal(defEvs) > 0 ? 1 : 0) +
      (defIv !== 31 ? 1 : 0) +
      (defStage !== 0 ? 1 : 0),
  );
  let activeConditionCount = $derived(
    (weather ? 1 : 0) +
      (terrain ? 1 : 0) +
      (attStage !== 0 ? 1 : 0) +
      (defStage !== 0 ? 1 : 0) +
      (burned ? 1 : 0) +
      (reflect ? 1 : 0) +
      (lightScreen ? 1 : 0) +
      (crit ? 1 : 0) +
      (roll !== "random" ? 1 : 0),
  );

  let filteredMoveList = $derived.by(() => {
    const q = moveFilter.trim().toLowerCase();
    return q
      ? allMoves.filter(
          (m) =>
            m.name.includes(q) || formatName(m.name).toLowerCase().includes(q),
        )
      : allMoves;
  });

  let bestMoves = $derived.by(() => {
    if (!attacker || !defender || allMoves.length === 0) return [];
    return allMoves
      .map((m) => ({ move: m, result: computeMove(m) }))
      .filter(
        (
          x,
        ): x is {
          move: MoveInfo;
          result: Extract<DamageResult, { kind: "damage" }>;
        } => !!x.result && x.result.kind === "damage" && x.result.max > 0,
      )
      .sort((a, b) => b.result.max - a.result.max)
      .slice(0, 5);
  });

  let attSpeed = $derived(
    attacker
      ? statValue(baseStat(attacker, "speed"), attLevelSafe, {
          iv: attIv,
          ev: attEvs.spe,
          nature: attNature ? NATURE_STAT_MODS[attNature] : null,
          statKey: "speed",
        })
      : 0,
  );
  let defSpeed = $derived(
    defender
      ? statValue(baseStat(defender, "speed"), defLevelSafe, {
          iv: defIv,
          ev: defEvs.spe,
          nature: defNature ? NATURE_STAT_MODS[defNature] : null,
          statKey: "speed",
        })
      : 0,
  );
</script>

{#snippet savedTeamSelect(side: "att" | "def", ariaLabel: string)}
  {#if savedTeams.length > 0}
    <select
      data-branded
      value=""
      onchange={(e) => {
        const val = e.currentTarget.value;
        e.currentTarget.value = "";
        applySavedTeammate(side, val);
      }}
      aria-label={ariaLabel}
      {...stylex.attrs(shared.nativeSelect, styles.savedTeamSelect)}
    >
      <option value="">Load from Saved Team…</option>
      {#each savedTeams as team, ti}
        <optgroup label={team.name}>
          {#each team.names as name, mi}
            <option value={`${ti}:${mi}`}>
              {formatName(name)}{team.item[mi]
                ? ` @ ${formatName(team.item[mi])}`
                : ""}
            </option>
          {/each}
        </optgroup>
      {/each}
    </select>
  {/if}
{/snippet}

{#snippet bestMovesList(
  footer = "Click a move to apply it to the calculation above.",
)}
  <h2 {...stylex.attrs(styles.bestMovesTitle)}>
    Best moves vs {formatName(defender!.name)}
  </h2>

  <div {...stylex.attrs(styles.bestMovesList)}>
    {#each bestMoves as { move, result }}
      <button
        onclick={() => pickMove(move)}
        {...stylex.attrs(
          styles.bestMoveButton,
          selectedMove?.name === move.name
            ? styles.bestMoveSelected
            : styles.bestMoveIdle,
        )}
      >
        <TypeBadge type={move.type} size="xs" tooltip={false} link={false} />
        <span {...stylex.attrs(styles.bestMoveName)}
          >{formatName(move.name)}</span
        >
        <span {...stylex.attrs(styles.bestMoveRange)}
          >{result.min}–{result.max}</span
        >
        <div {...stylex.attrs(styles.bestMoveTrack)}>
          <div
            {...stylex.attrs(
              styles.bestMoveFill,
              dynamic.width(`${(result.max / bestMoves[0].result.max) * 100}%`),
            )}
          ></div>
        </div>
        <span {...stylex.attrs(styles.koBadge)}>{result.ko}</span>
      </button>
    {/each}
  </div>
  {#if footer}
    <p {...stylex.attrs(styles.bestMovesFooter)}>{footer}</p>
  {/if}
{/snippet}

{#snippet selectedCard(p: PokemonDetail)}
  <a href={resolve(`pokemon/${p.name}`)} {...stylex.attrs(styles.selectedCard)}>
    <PokemonImage
      src={p.sprites.other["official-artwork"].front_default}
      id={p.id}
      alt={p.name}
      sx={styles.selectedCardImage}
    />
    <div>
      <div {...stylex.attrs(styles.selectedCardName)}>
        {formatName(p.name)}
      </div>
      <div {...stylex.attrs(styles.selectedCardTypes)}>
        {#each p.types as t}<TypeBadge type={t} size="xs" link={false} />{/each}
      </div>
    </div>
  </a>
{/snippet}

<div {...stylex.attrs(styles.calcFlow)}>
  <div {...stylex.attrs(styles.resultArea)}>
    {#if (!attacker || !defender) && (loadingAtt || loadingDef)}
      <div {...stylex.attrs(shared.panel, styles.loadingPanel)}>
        <Pokeball spinning sx={styles.pokeballMd} />
      </div>
    {:else if !attacker || !defender}
      <EmptyState
        title="Set up a calculation"
        subtitle="Choose attacker, a damaging move, and a defender to see damage ranges."
      />
    {:else if !selectedMove}
      {#if moveList === null && !movesError}
        <div {...stylex.attrs(shared.panel, styles.loadingPanel)}>
          <Pokeball spinning sx={styles.pokeballMd} />
        </div>
      {:else if movesError}
        <div {...stylex.attrs(shared.panel, styles.noMovesPanel)}>
          Move suggestions are unavailable because {formatName(attacker.name)}'s
          moves didn't load. Use Retry in the Attacker panel below.
        </div>
      {:else if bestMoves.length > 0}
        <div {...stylex.attrs(shared.panel)}>
          <p {...stylex.attrs(styles.prompt)}>
            Pick a damaging move to see the damage calculation — or click a
            suggestion below.
          </p>
          {@render bestMovesList("")}
        </div>
      {:else}
        <div {...stylex.attrs(shared.panel, styles.noMovesPanel)}>
          No fixed-power damaging moves available for {formatName(
            attacker.name,
          )}
          against {formatName(defender.name)}.
        </div>
      {/if}
    {:else if damageResult?.kind === "message"}
      <div {...stylex.attrs(shared.panel, styles.resultMessagePanel)}>
        {damageResult.label}
      </div>
    {:else if damageResult?.kind === "damage"}
      <div {...stylex.attrs(shared.panel)}>
        <div {...stylex.attrs(styles.resultHeader)}>
          <h2 {...stylex.attrs(styles.resultTitle)}>Result</h2>
          <span {...stylex.attrs(styles.resultKoBadge)}>{damageResult.ko}</span>
        </div>
        {#if damageResult.conditions.length > 0}
          <p {...stylex.attrs(styles.resultConditionsNote)}>
            Includes: {damageResult.conditions.join(" · ")}
          </p>
        {/if}

        <div {...stylex.attrs(styles.resultBody)}>
          <div {...stylex.attrs(styles.hpLabels)}>
            <span>HP damage</span>
            <span>{damageResult.minPct}% – {damageResult.maxPct}%</span>
          </div>
          <div {...stylex.attrs(styles.hpTrack)}>
            <div
              {...stylex.attrs(
                styles.hpFillMax,
                dynamic.width(`${Math.min(100, damageResult.maxPct)}%`),
              )}
            ></div>
            <div
              {...stylex.attrs(
                styles.hpFillMin,
                dynamic.width(`${Math.min(100, damageResult.minPct)}%`),
              )}
            ></div>
          </div>
          <div {...stylex.attrs(styles.damageTotal)}>
            {roll === "max"
              ? damageResult.max
              : roll === "min"
                ? damageResult.min
                : `${damageResult.min} – ${damageResult.max}`}
            <span {...stylex.attrs(styles.damageHp)}
              >/ {damageResult.hp} HP</span
            >
          </div>
          {#if damageResult.critRange && !crit}
            <p {...stylex.attrs(styles.critRange)}>
              With a critical hit: {damageResult.critRange.min} – {damageResult
                .critRange.max}
            </p>
          {/if}
        </div>

        <div {...stylex.attrs(styles.resultStats)}>
          <div {...stylex.attrs(styles.resultStatTile)}>
            <div {...stylex.attrs(styles.resultStatLabel)}>Effectiveness</div>
            <div
              {...stylex.attrs(
                styles.resultStatValue,
                damageResult.effectiveness >= 2
                  ? styles.resultStrong
                  : damageResult.effectiveness < 1
                    ? styles.resultResist
                    : styles.resultNeutral,
              )}
            >
              {damageResult.effLabel}
            </div>
          </div>
          <div {...stylex.attrs(styles.resultStatTile)}>
            <div {...stylex.attrs(styles.resultStatLabel)}>STAB</div>
            <div
              {...stylex.attrs(
                styles.resultStatValue,
                damageResult.stab ? styles.resultResist : styles.resultNeutral,
              )}
            >
              {damageResult.stab ? "Yes (+50%)" : "No"}
            </div>
          </div>
          <div {...stylex.attrs(styles.resultStatTile)}>
            <div {...stylex.attrs(styles.resultStatLabel)}>
              {damageResult.isSpecial ? "SpA / SpD" : "Atk / Def"}
            </div>
            <div {...stylex.attrs(styles.resultStatValue)}>
              {damageResult.atk} / {damageResult.def}
            </div>
          </div>
        </div>

        {#if bestMoves.length > 0}
          <div {...stylex.attrs(styles.resultBestMoves)}>
            {@render bestMovesList()}
          </div>
        {/if}
      </div>
    {/if}

    {#if bestMoves.length > 0 && damageResult?.kind === "message"}
      <div {...stylex.attrs(shared.panel)}>
        {@render bestMovesList()}
      </div>
    {/if}
  </div>
  <div {...stylex.attrs(styles.attackerDefenderGrid)}>
    <div {...stylex.attrs(shared.panel)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Attacker</h2>
      <PokemonSearch
        bind:value={searchAtt}
        options={allNames}
        onselect={onSelectAttacker}
      />
      {@render savedTeamSelect("att", "Load attacker from saved team")}
      {#if loadingAtt}<div {...stylex.attrs(styles.loadingWrap)}>
          <Pokeball spinning sx={styles.pokeballSm} />
        </div>{/if}
      {#if attError}<p {...stylex.attrs(styles.errorText)} role="alert">
          {attError}
        </p>{/if}
      {#if attacker}
        {@render selectedCard(attacker)}
        <div {...stylex.attrs(styles.levelRow)}>
          <span {...stylex.attrs(styles.levelLabel)}>Level</span>
          <input
            type="number"
            value={attLevelDraft}
            oninput={(e) => handleAttLevelInput(e.currentTarget)}
            onchange={(e) => commitAttLevel(e.currentTarget)}
            onblur={(e) => normalizeAttLevel(e.currentTarget)}
            min={1}
            max={100}
            aria-label="Attacker level"
            {...stylex.attrs(styles.levelInput)}
          />
        </div>
        <div {...stylex.attrs(styles.natureItemGrid)}>
          <select
            data-branded
            value={attNature}
            onchange={(e) => {
              attNature = e.currentTarget.value;
              syncUrl();
            }}
            aria-label="Attacker nature"
            {...stylex.attrs(shared.nativeSelect)}
          >
            <option value="">Neutral nature</option>
            {#each NATURE_OPTIONS as opt}
              <option value={opt.value}
                >{opt.value}{opt.meta ? ` (${opt.meta})` : ""}</option
              >
            {/each}
          </select>
          <select
            data-branded
            value={attItem}
            onchange={(e) => {
              attItem = e.currentTarget.value;
              syncUrl();
            }}
            aria-label="Attacker held item"
            {...stylex.attrs(shared.nativeSelect)}
          >
            <option value="">No item</option>
            {#each ATTACK_ITEMS as item}
              <option value={item.label}>{item.label}</option>
            {/each}
          </select>
        </div>
        {@const attNatureMods = attNature ? NATURE_STAT_MODS[attNature] : null}
        {@const attAtkVal = statValue(
          baseStat(attacker, "attack"),
          attLevelSafe,
          {
            iv: attIv,
            ev: attEvs.atk,
            nature: attNatureMods,
            statKey: "attack",
          },
        )}
        {@const attSpaVal = statValue(
          baseStat(attacker, "special-attack"),
          attLevelSafe,
          {
            iv: attIv,
            ev: attEvs.spa,
            nature: attNatureMods,
            statKey: "special-attack",
          },
        )}
        <details {...stylex.attrs(styles.advancedBox)}>
          <summary {...stylex.attrs(styles.advancedSummary)}>
            EVs, IVs, stat stage &amp; computed stats
            {#if attAdvancedCount > 0}
              <span {...stylex.attrs(styles.summaryBadge)}
                >{attAdvancedCount} custom</span
              >
            {/if}
          </summary>
          <div {...stylex.attrs(styles.evWrap, styles.advancedBody)}>
            <EVInput
              evs={attEvs}
              oninput={setAttEv}
              onpreset={(evs) => {
                attEvs = evs;
                syncUrl();
              }}
              iv={attIv}
              onIvInput={(v) => (attIv = v)}
              onIvChange={syncUrl}
            />
          </div>
          <div {...stylex.attrs(styles.stageRow)}>
            <span {...stylex.attrs(styles.levelLabel)}>Offense Stage</span>
            <select
              data-branded
              bind:value={attStage}
              onchange={syncUrl}
              aria-label="Attacker stat stage"
              {...stylex.attrs(styles.stageSelect)}
            >
              {#each STAGE_OPTIONS as st}
                <option value={st}>{st > 0 ? `+${st}` : st}</option>
              {/each}
            </select>
          </div>
          <div {...stylex.attrs(styles.statGrid, styles.evWrap)}>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>Attack</div>
              <div {...stylex.attrs(styles.statValue)}>{attAtkVal}</div>
            </div>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>Sp. Atk</div>
              <div {...stylex.attrs(styles.statValue)}>{attSpaVal}</div>
            </div>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>Speed</div>
              <div {...stylex.attrs(styles.statValue)}>{attSpeed}</div>
            </div>
          </div>
        </details>
        {#if moveList}
          <div {...stylex.attrs(styles.moveFilterWrap)}>
            <input
              type="search"
              bind:value={moveFilter}
              placeholder={`Search ${allMoves.length} moves (level, TM, tutor, egg)…`}
              aria-label="Filter attacker's moves"
              {...stylex.attrs(styles.moveFilter)}
            />
          </div>
          <div {...stylex.attrs(styles.moveGrid, styles.moveGridScroll)}>
            {#each filteredMoveList as m}
              <MoveTooltip move={m}>
                {#snippet children()}
                  <button
                    onclick={() => pickMove(m)}
                    {...stylex.attrs(
                      styles.moveButton,
                      selectedMove?.name === m.name
                        ? styles.moveButtonSelected
                        : styles.moveButtonIdle,
                    )}
                  >
                    <TypeBadge
                      type={m.type}
                      size="xs"
                      tooltip={false}
                      link={false}
                    />
                    <span {...stylex.attrs(styles.moveName)}
                      >{formatName(m.name)}</span
                    >
                    <span {...stylex.attrs(styles.movePower)}
                      >{m.power ?? "—"}</span
                    >
                  </button>
                {/snippet}
              </MoveTooltip>
            {/each}
          </div>
        {:else if movesError}
          <div {...stylex.attrs(styles.moveListStatus)}>
            <p {...stylex.attrs(styles.moveListStatusText)}>
              Couldn't load {formatName(attacker.name)}'s moves. Check your
              connection and try again.
            </p>
            <button
              type="button"
              onclick={() => attacker && loadAttackerMoves(attacker)}
              {...stylex.attrs(styles.moveListRetry)}
            >
              Retry
            </button>
          </div>
        {:else}
          <div {...stylex.attrs(styles.moveListStatus)}>
            <Pokeball spinning sx={styles.pokeballSm} />
            <p {...stylex.attrs(styles.moveListStatusText)}>
              Loading {formatName(attacker.name)}'s moves…
            </p>
          </div>
        {/if}
      {/if}
    </div>

    <div {...stylex.attrs(shared.panel)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Defender</h2>
      <PokemonSearch
        bind:value={searchDef}
        options={allNames}
        onselect={onSelectDefender}
      />
      {@render savedTeamSelect("def", "Load defender from saved team")}
      {#if loadingDef}<div {...stylex.attrs(styles.loadingWrap)}>
          <Pokeball spinning sx={styles.pokeballSm} />
        </div>{/if}
      {#if defError}<p {...stylex.attrs(styles.errorText)} role="alert">
          {defError}
        </p>{/if}
      {#if defender}
        {@render selectedCard(defender)}
        <div {...stylex.attrs(styles.levelRowDef)}>
          <span {...stylex.attrs(styles.levelLabel)}>Level</span>
          <input
            type="number"
            value={defLevelDraft}
            oninput={(e) => handleDefLevelInput(e.currentTarget)}
            onchange={(e) => commitDefLevel(e.currentTarget)}
            onblur={(e) => normalizeDefLevel(e.currentTarget)}
            min={1}
            max={100}
            aria-label="Defender level"
            {...stylex.attrs(styles.levelInput)}
          />
        </div>
        <select
          data-branded
          value={defItem}
          onchange={(e) => {
            defItem = e.currentTarget.value;
            syncUrl();
          }}
          aria-label="Defender held item"
          {...stylex.attrs(shared.nativeSelect, styles.dropdownWide)}
        >
          <option value="">No item</option>
          {#each DEFENSE_ITEMS as item}
            <option value={item.label}>{item.label}</option>
          {/each}
        </select>
        <select
          data-branded
          value={defNature}
          onchange={(e) => {
            defNature = e.currentTarget.value;
            syncUrl();
          }}
          aria-label="Defender nature"
          {...stylex.attrs(shared.nativeSelect, styles.dropdownMax)}
        >
          <option value="">Neutral nature (defender)</option>
          {#each NATURE_OPTIONS as opt}
            <option value={opt.value}
              >{opt.value}{opt.meta ? ` (${opt.meta})` : ""}</option
            >
          {/each}
        </select>
        {@const defNatureMods = defNature ? NATURE_STAT_MODS[defNature] : null}
        {@const defHp = statValue(baseStat(defender, "hp"), defLevelSafe, {
          iv: defIv,
          ev: defEvs.hp,
          hp: true,
        })}
        {@const defDef = statValue(
          baseStat(defender, "defense"),
          defLevelSafe,
          {
            iv: defIv,
            ev: defEvs.def,
            nature: defNatureMods,
            statKey: "defense",
          },
        )}
        {@const defSpd = statValue(
          baseStat(defender, "special-defense"),
          defLevelSafe,
          {
            iv: defIv,
            ev: defEvs.spd,
            nature: defNatureMods,
            statKey: "special-defense",
          },
        )}
        <details {...stylex.attrs(styles.advancedBox)}>
          <summary {...stylex.attrs(styles.advancedSummary)}>
            EVs, IVs, stat stage &amp; computed stats
            {#if defAdvancedCount > 0}
              <span {...stylex.attrs(styles.summaryBadge)}
                >{defAdvancedCount} custom</span
              >
            {/if}
          </summary>
          <div {...stylex.attrs(styles.stageRow, styles.advancedBody)}>
            <span {...stylex.attrs(styles.levelLabel)}>Defense Stage</span>
            <select
              data-branded
              bind:value={defStage}
              onchange={syncUrl}
              aria-label="Defender stat stage"
              {...stylex.attrs(styles.stageSelect)}
            >
              {#each STAGE_OPTIONS as st}
                <option value={st}>{st > 0 ? `+${st}` : st}</option>
              {/each}
            </select>
          </div>
          <div {...stylex.attrs(styles.evWrap)}>
            <EVInput
              evs={defEvs}
              oninput={setDefEv}
              onpreset={(evs) => {
                defEvs = normalizeDefEvs(evs);
                syncUrl();
              }}
              iv={defIv}
              onIvInput={(v) => (defIv = v)}
              onIvChange={syncUrl}
              label="Defender EVs"
              stats={EV_STATS.filter(
                (s) =>
                  s.key === "hp" ||
                  s.key === "def" ||
                  s.key === "spd" ||
                  s.key === "spe",
              )}
              cols={2}
            />
          </div>
          <div {...stylex.attrs(styles.statGrid)}>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>HP</div>
              <div {...stylex.attrs(styles.statValue)}>{defHp}</div>
            </div>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>Defense</div>
              <div {...stylex.attrs(styles.statValue)}>{defDef}</div>
            </div>
            <div {...stylex.attrs(styles.statTile)}>
              <div {...stylex.attrs(styles.statLabel)}>Sp. Def</div>
              <div {...stylex.attrs(styles.statValue)}>{defSpd}</div>
            </div>
          </div>
        </details>
      {/if}
    </div>
  </div>

  {#if attacker && defender}
    <div {...stylex.attrs(styles.speedBanner)}>
      <span>
        Speed check: {formatName(attacker.name)} ({attSpeed}) vs {formatName(
          defender.name,
        )} ({defSpeed})
      </span>
      {#if attSpeed > defSpeed}
        <span {...stylex.attrs(styles.speedBadgeFaster)}>
          {formatName(attacker.name)} outspeeds by +{attSpeed - defSpeed}
        </span>
      {:else if defSpeed > attSpeed}
        <span {...stylex.attrs(styles.speedBadgeSlower)}>
          {formatName(defender.name)} outspeeds by +{defSpeed - attSpeed}
        </span>
      {:else}
        <span {...stylex.attrs(styles.speedBadgeTie)}>Speed tie</span>
      {/if}
    </div>

    <details {...stylex.attrs(shared.panel, styles.panelMb6)}>
      <summary {...stylex.attrs(styles.conditionsSummary)}>
        <span {...stylex.attrs(styles.conditionsTitle)}>Conditions</span>
        {#if activeConditionCount > 0}
          <span {...stylex.attrs(styles.summaryBadge)}
            >{activeConditionCount} active</span
          >
        {:else}
          <span {...stylex.attrs(styles.conditionsHint)}
            >Weather, terrain, rolls, crit, screens</span
          >
        {/if}
      </summary>
      <div {...stylex.attrs(styles.conditionsRow, styles.advancedBody)}>
        <select
          data-branded
          value={weather}
          onchange={(e) => {
            weather = e.currentTarget.value;
            syncUrl();
          }}
          aria-label="Weather condition"
          {...stylex.attrs(shared.nativeSelect, styles.ddW36)}
        >
          <option value="">No weather</option>
          {#each WEATHER_OPTIONS as w}
            <option value={w.value}>{w.label}</option>
          {/each}
        </select>
        <select
          data-branded
          value={terrain}
          onchange={(e) => {
            terrain = e.currentTarget.value;
            syncUrl();
          }}
          aria-label="Terrain condition"
          {...stylex.attrs(shared.nativeSelect, styles.ddW44)}
        >
          <option value="">No terrain</option>
          {#each TERRAIN_OPTIONS as t}
            <option value={t.value}>{t.label}</option>
          {/each}
        </select>
        <select
          data-branded
          value={roll}
          onchange={(e) => {
            roll = e.currentTarget.value as typeof roll;
            syncUrl();
          }}
          aria-label="Damage roll"
          {...stylex.attrs(shared.nativeSelect, styles.ddW52)}
        >
          {#each ROLL_OPTIONS as r}
            <option value={r.value}>{r.label}</option>
          {/each}
        </select>
        <label {...stylex.attrs(styles.critLabel)}>
          <input
            type="checkbox"
            checked={crit}
            onchange={(e) => {
              crit = e.currentTarget.checked;
              syncUrl();
            }}
            {...stylex.attrs(styles.critCheckbox)}
          />
          Critical hit (×1.5)
        </label>
        <label {...stylex.attrs(styles.critLabel)}>
          <input
            type="checkbox"
            checked={burned}
            onchange={(e) => {
              burned = e.currentTarget.checked;
              syncUrl();
            }}
            {...stylex.attrs(styles.critCheckbox)}
          />
          Attacker burned
        </label>
        <label {...stylex.attrs(styles.critLabel)}>
          <input
            type="checkbox"
            checked={reflect}
            onchange={(e) => {
              reflect = e.currentTarget.checked;
              syncUrl();
            }}
            {...stylex.attrs(styles.critCheckbox)}
          />
          Reflect
        </label>
        <label {...stylex.attrs(styles.critLabel)}>
          <input
            type="checkbox"
            checked={lightScreen}
            onchange={(e) => {
              lightScreen = e.currentTarget.checked;
              syncUrl();
            }}
            {...stylex.attrs(styles.critCheckbox)}
          />
          Light Screen
        </label>
      </div>
      {#if damageResult?.kind === "damage" && damageResult.conditions.length > 0}
        <p {...stylex.attrs(styles.conditionsNote)}>
          Conditions: {damageResult.conditions.join(" · ")}
        </p>
      {/if}
    </details>
  {/if}
</div>
