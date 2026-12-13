<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    getPokemonMoves,
    getAutocompleteList,
    baseSpeciesName,
  } from "#lib/api.js";
  import { pageUrlSync, selectPokemonSlot } from "#lib/url-state.js";
  import {
    TYPE_COLORS,
    TYPE_CHART,
    NATURES,
    NATURE_OPTIONS,
    NATURES_MODIFIERS,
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
  import {
    EV_STATS,
    zeroEvs,
    evTotal,
    evsEncode,
    evsDecode,
    setEvValue,
    type EvSpread,
  } from "#lib/storage.js";
  import PokemonSearch from "#lib/components/PokemonSearch.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import MoveTooltip from "#lib/components/MoveTooltip.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import EVInput from "#lib/components/EVInput.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import ClearButton from "#lib/components/ClearButton.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import { clamp } from "#lib/utils.js";
  import { onMount, untrack } from "svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  let allNames: { name: string; id: number }[] = $state([]);
  let attacker = $state<PokemonDetail | null>(null);
  let defender = $state<PokemonDetail | null>(null);
  let moveList = $state<PokemonMoves | null>(null);
  let movesError = $state(false);
  let searchAtt = $state("");
  let searchDef = $state("");
  let selectedMove = $state<any>(null);
  let attLevel = $state(50);
  let defLevel = $state(50);
  let loadingAtt = $state(false);
  let loadingDef = $state(false);
  let attError = $state("");
  let defError = $state("");
  let moveFilter = $state("");
  let effectGen = 0;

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

  function clampInt(raw: string, min: number, max: number, fallback: number) {
    const v = parseInt(raw, 10);
    return Number.isNaN(v) ? fallback : clamp(v, min, max);
  }

  /** A Pokémon's base stat by API name, 0 when absent. */
  function baseStat(p: PokemonDetail, name: string): number {
    return p.stats.find((s) => s.name === name)?.base_stat ?? 0;
  }

  /** Not fully evolved: its species sits in its own evolution chain with at
      least one further stage (Eviolite only works on such Pokémon). Chain
      nodes are compared as base species names because regional-form views
      mirror node names to their variants ("rattata-alola"). */
  function isNfe(p: PokemonDetail): boolean {
    const target = baseSpeciesName(p.species_name);
    function hasChildren(stage: EvolutionStage): boolean {
      if (baseSpeciesName(stage.name) === target)
        return stage.children.length > 0;
      return stage.children.some(hasChildren);
    }
    return p.evolution ? hasChildren(p.evolution) : false;
  }

  const sync = pageUrlSync("/damage-calc");

  onMount(async () => {
    allNames = (await getAutocompleteList()).results;
  });

  $effect(() => {
    const gen = ++effectGen;
    const att = page.url.searchParams.get("att");
    const def = page.url.searchParams.get("def");
    const mv = page.url.searchParams.get("move");
    const al = page.url.searchParams.get("al");
    const dl = page.url.searchParams.get("dl");
    const n = page.url.searchParams.get("n");
    const ai = page.url.searchParams.get("ai");
    const di = page.url.searchParams.get("di");
    const ae = page.url.searchParams.get("ae");
    const de = page.url.searchParams.get("de");
    const it = page.url.searchParams.get("it");
    const dt = page.url.searchParams.get("dt");
    const w = page.url.searchParams.get("w");
    const ter = page.url.searchParams.get("ter");
    const c = page.url.searchParams.get("c");
    const brn = page.url.searchParams.get("brn");
    const ref = page.url.searchParams.get("ref");
    const ls = page.url.searchParams.get("ls");
    const asg = page.url.searchParams.get("asg");
    const dsg = page.url.searchParams.get("dsg");
    const dn = page.url.searchParams.get("dn");
    const r = page.url.searchParams.get("r");
    if (al) attLevel = clampInt(al, 1, 100, 50);
    else attLevel = 50;
    if (dl) defLevel = clampInt(dl, 1, 100, 50);
    else defLevel = 50;
    if (n && n in NATURE_STAT_MODS) attNature = n;
    else attNature = "";
    if (ai) attIv = clampInt(ai, 0, 31, 31);
    else attIv = 31;
    if (di) defIv = clampInt(di, 0, 31, 31);
    else defIv = 31;
    if (ae) attEvs = evsDecode(ae);
    else attEvs = zeroEvs();
    if (de) defEvs = evsDecode(de);
    else defEvs = zeroEvs();
    attItem = it ?? "";
    defItem = dt ?? "";
    weather = w && WEATHER_OPTIONS.some((o) => o.value === w) ? w : "";
    terrain = ter && TERRAIN_OPTIONS.some((o) => o.value === ter) ? ter : "";
    crit = c === "1";
    burned = brn === "1";
    reflect = ref === "1";
    lightScreen = ls === "1";
    attStage = asg ? clampInt(asg, -6, 6, 0) : 0;
    defStage = dsg ? clampInt(dsg, -6, 6, 0) : 0;
    defNature = dn && dn in NATURE_STAT_MODS ? dn : "";
    roll = r === "min" || r === "max" ? r : "random";
    if (!att && !def) {
      attacker = null;
      defender = null;
      searchAtt = "";
      searchDef = "";
      selectedMove = null;
      moveList = null;
      movesError = false;
      attError = "";
      defError = "";
      return;
    }
    (async () => {
      if (att && untrack(() => attacker?.name) !== att)
        await selectAttacker(att, mv, gen, true);
      if (def && untrack(() => defender?.name) !== def)
        await selectDefender(def, gen, true);
    })();
  });

  function syncUrl() {
    const params = new URLSearchParams();
    if (attacker) params.set("att", attacker.name);
    if (defender) params.set("def", defender.name);
    if (selectedMove) params.set("move", selectedMove.name);
    if (attLevel !== 50) params.set("al", String(attLevel));
    if (defLevel !== 50) params.set("dl", String(defLevel));
    if (attNature) params.set("n", attNature);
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
    if (defNature) params.set("dn", defNature);
    if (roll !== "random") params.set("r", roll);
    sync.push(params);
  }

  function clearState() {
    sync.clear();
  }

  async function swapSides() {
    if (!attacker && !defender) return;
    const prevAtt = attacker;
    const prevDef = defender;
    const prevAttLevel = attLevel;
    const prevDefLevel = defLevel;
    const prevAttNature = attNature;
    const prevDefNature = defNature;
    const prevAttIv = attIv;
    const prevDefIv = defIv;
    const prevAttEvs = { ...attEvs };
    const prevDefEvs = { ...defEvs };
    const prevAttStage = attStage;
    const prevDefStage = defStage;

    attLevel = prevDefLevel;
    defLevel = prevAttLevel;
    attNature = prevDefNature;
    defNature = prevAttNature;
    attIv = prevDefIv;
    defIv = prevAttIv;
    attEvs = prevDefEvs;
    defEvs = prevAttEvs;
    attStage = prevDefStage;
    defStage = prevAttStage;
    attItem = "";
    defItem = "";
    selectedMove = null;
    moveList = null;

    defender = prevAtt;
    searchDef = prevAtt?.name ?? "";
    if (prevDef) {
      await selectAttacker(prevDef.name, null, undefined, true);
    } else {
      attacker = null;
      searchAtt = "";
    }
    syncUrl();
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

  async function selectAttacker(
    name: string,
    preferMove?: string | null,
    gen?: number,
    skipSync?: boolean,
  ) {
    searchAtt = name;
    attError = "";
    moveFilter = "";
    await selectPokemonSlot(name, {
      gen,
      effectGen,
      setLoading: (v) => (loadingAtt = v),
      apply: async (p) => {
        attacker = p;
        selectedMove = null;
        moveList = null;
        movesError = false;
        const fetchName = name;
        try {
          let m = await getPokemonMoves(name);
          if (
            (!m || flattenMoves(m).length === 0) &&
            p.name !== p.species_name
          ) {
            m = await getPokemonMoves(p.species_name);
          }
          // Discard stale results: switching attackers (or clearing) while
          // this fetch is in flight changes attacker.name.
          if (attacker?.name !== fetchName) return;
          moveList = m;
          if (preferMove && m) {
            selectedMove =
              flattenMoves(m).find((mv) => mv.name === preferMove) ?? null;
          }
        } catch {
          if (attacker?.name !== fetchName) return;
          movesError = true;
        }
        if (!skipSync) syncUrl();
      },
      onError: (msg) => (attError = msg),
    });
  }

  async function selectDefender(
    name: string,
    gen?: number,
    skipSync?: boolean,
  ) {
    searchDef = name;
    defError = "";
    await selectPokemonSlot(name, {
      gen,
      effectGen,
      setLoading: (v) => (loadingDef = v),
      apply: (p) => {
        defender = p;
        if (!skipSync) syncUrl();
      },
      onError: (msg) => (defError = msg),
    });
  }

  function pickMove(m: any) {
    selectedMove = m;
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
    | { noDamage: true; label: string }
    | {
        noDamage: false;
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

  function computeMove(move: any): DamageResult | null {
    if (!attacker || !defender) return null;
    if (!move.power)
      return {
        noDamage: true as const,
        label: "This move deals no direct damage.",
      };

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

    const atk = statValue(baseAtk, attLevel, {
      iv: attIv,
      ev: atkEv,
      nature,
      statKey: atkKey,
    });
    const defNatureMods = defNature ? NATURE_STAT_MODS[defNature] : null;
    const def = statValue(baseDef, defLevel, {
      iv: defIv,
      ev: defEv,
      nature: defNatureMods,
      statKey: defKey,
    });
    const hp = statValue(baseHp, defLevel, {
      iv: defIv,
      ev: hpEv,
      hp: true,
      nature: null,
    });

    // Defender-typed environment bonuses: sand boosts Rock SpD (Gen IV+,
    // still active in Gen IX), snow boosts Ice Def (Gen IX). Gen VII+
    // critical hits ignore those boosts, so crits compute against the base
    // defense (items still apply; crits don't ignore items).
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

    // Immunity: no damage is dealt at all, so report it like a status move
    // instead of a 0-damage roll.
    if (effectiveness === 0)
      return {
        noDamage: true as const,
        label: `${formatName(defender.name)} is immune to ${formatName(move.type)} moves - no effect.`,
      };

    const stab = attacker.types.includes(move.type);

    const wm = weatherMult(move.type);
    const tm = terrainMult(move.type);

    function calc(isCritical: boolean) {
      const itemMult = attackItemMult(effectiveness, isSpecial, move.type);
      // Crits ignore negative attacker stages, positive defender stages, and screens.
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
        level: attLevel,
        power: move.power,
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
      noDamage: false as const,
    };
  }

  let damageResult = $derived(selectedMove ? computeMove(selectedMove) : null);

  /** All learnable moves narrowed by the move-filter input (name substring). */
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
          result: Extract<DamageResult, { noDamage: false }>;
        } =>
          !!x.result &&
          !x.result.noDamage &&
          // Moves that compute to zero damage (floor rounding at extreme
          // level gaps); exclude them and keep the bar denominator > 0.
          x.result.max > 0,
      )
      .sort((a, b) => b.result.max - a.result.max)
      .slice(0, 5);
  });

  let attSpeed = $derived(
    attacker
      ? statValue(baseStat(attacker, "speed"), attLevel, {
          iv: attIv,
          ev: attEvs.spe,
          nature: attNature ? NATURE_STAT_MODS[attNature] : null,
          statKey: "speed",
        })
      : 0,
  );
  let defSpeed = $derived(
    defender
      ? statValue(baseStat(defender, "speed"), defLevel, {
          iv: defIv,
          ev: defEvs.spe,
          nature: defNature ? NATURE_STAT_MODS[defNature] : null,
          statKey: "speed",
        })
      : 0,
  );
</script>

<svelte:head>
  <title>Damage Calculator — PokéRemote</title>
</svelte:head>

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

<div {...stylex.attrs(shared.toolShell, styles.shell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <div {...stylex.attrs(styles.heroRow)}>
      <div>
        <h1 {...stylex.attrs(shared.toolHeroTitle)}>Damage Calculator</h1>
        <p {...stylex.attrs(shared.toolHeroText)}>
          Attacker + move + defender with natures, EVs, IVs, items, STAB, type
          effectiveness, KO estimates, and best-move suggestions. Shareable via
          query params.
        </p>
      </div>
      <div {...stylex.attrs(styles.heroActions)}>
        <button
          type="button"
          onclick={swapSides}
          disabled={!attacker && !defender}
          {...stylex.attrs(styles.swapButton)}
        >
          <Icon name="swap" size="xs" />
          <span>Swap sides</span>
        </button>
        <ClearButton onclick={clearState} />
      </div>
    </div>
  </div>

  <div {...stylex.attrs(styles.attackerDefenderGrid)}>
    <div {...stylex.attrs(shared.panel)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Attacker</h2>
      <PokemonSearch
        bind:value={searchAtt}
        options={allNames}
        onselect={(n) => selectAttacker(n)}
      />
      {#if loadingAtt}<div {...stylex.attrs(styles.loadingWrap)}>
          <Pokeball spinning sx={styles.pokeballSm} />
        </div>{/if}
      {#if attError}<p {...stylex.attrs(styles.errorText)} role="alert">
          {attError}
        </p>{/if}
      {#if attacker}
        {@render selectedCard(attacker)}
        {#if moveList}
          <div {...stylex.attrs(styles.levelRow)}>
            <span {...stylex.attrs(styles.levelLabel)}>Level</span>
            <input
              type="number"
              bind:value={attLevel}
              onchange={syncUrl}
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
          <div {...stylex.attrs(styles.evWrap)}>
            <EVInput
              evs={attEvs}
              oninput={setAttEv}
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
          {@const attNatureMods = attNature
            ? NATURE_STAT_MODS[attNature]
            : null}
          {@const attAtkVal = statValue(
            baseStat(attacker, "attack"),
            attLevel,
            {
              iv: attIv,
              ev: attEvs.atk,
              nature: attNatureMods,
              statKey: "attack",
            },
          )}
          {@const attSpaVal = statValue(
            baseStat(attacker, "special-attack"),
            attLevel,
            {
              iv: attIv,
              ev: attEvs.spa,
              nature: attNatureMods,
              statKey: "special-attack",
            },
          )}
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
          <div {...stylex.attrs(styles.moveFilterWrap)}>
            <input
              type="search"
              bind:value={moveFilter}
              placeholder={`Filter ${allMoves.length} moves (level, TM, tutor, egg)...`}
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
        {/if}
      {/if}
    </div>

    <div {...stylex.attrs(shared.panel)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Defender</h2>
      <PokemonSearch
        bind:value={searchDef}
        options={allNames}
        onselect={selectDefender}
      />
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
            bind:value={defLevel}
            onchange={syncUrl}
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
        <div {...stylex.attrs(styles.stageRow)}>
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
        {@const defNatureMods = defNature ? NATURE_STAT_MODS[defNature] : null}
        {@const defHp = statValue(baseStat(defender, "hp"), defLevel, {
          iv: defIv,
          ev: defEvs.hp,
          hp: true,
        })}
        {@const defDef = statValue(baseStat(defender, "defense"), defLevel, {
          iv: defIv,
          ev: defEvs.def,
          nature: defNatureMods,
          statKey: "defense",
        })}
        {@const defSpd = statValue(
          baseStat(defender, "special-defense"),
          defLevel,
          {
            iv: defIv,
            ev: defEvs.spd,
            nature: defNatureMods,
            statKey: "special-defense",
          },
        )}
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

    <div {...stylex.attrs(shared.panel, styles.panelMb6)}>
      <h2 {...stylex.attrs(styles.panelTitle)}>Conditions</h2>
      <div {...stylex.attrs(styles.conditionsRow)}>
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
      {#if damageResult && !damageResult.noDamage && damageResult.conditions.length > 0}
        <p {...stylex.attrs(styles.conditionsNote)}>
          Conditions: {damageResult.conditions.join(" · ")}
        </p>
      {/if}
    </div>
  {/if}

  {#if !attacker || !defender}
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
      <div {...stylex.attrs(shared.panel, styles.errorPanel)}>
        <p {...stylex.attrs(styles.errorMessage)}>
          Couldn't load {formatName(attacker.name)}'s moves — check your
          connection.
        </p>
        <button
          onclick={() => attacker && selectAttacker(attacker.name)}
          {...stylex.attrs(styles.retryButton)}>Try again</button
        >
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
        No damaging moves available for {formatName(attacker.name)} against{" "}
        {formatName(defender.name)}.
      </div>
    {/if}
  {:else if damageResult?.noDamage}
    <div {...stylex.attrs(shared.panel, styles.noDamagePanel)}>
      {damageResult.label}
    </div>
  {:else if damageResult && !damageResult.noDamage}
    <div {...stylex.attrs(shared.panel)}>
      <div {...stylex.attrs(styles.resultHeader)}>
        <h2 {...stylex.attrs(styles.resultTitle)}>Result</h2>
        <span {...stylex.attrs(styles.resultKoBadge)}>{damageResult.ko}</span>
      </div>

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
          <span {...stylex.attrs(styles.damageHp)}>/ {damageResult.hp} HP</span>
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
              (damageResult.effectiveness ?? 1) >= 2
                ? styles.resultStrong
                : (damageResult.effectiveness ?? 1) < 1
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

  {#if bestMoves.length > 0 && damageResult?.noDamage}
    <div {...stylex.attrs(shared.panel, styles.panelMt6)}>
      {@render bestMovesList()}
    </div>
  {/if}
</div>
