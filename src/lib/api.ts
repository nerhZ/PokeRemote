import {
  TOTAL_POKEMON,
  DEX_ORDER,
  artworkUrl,
  computeTypeEffectiveness,
  formatName,
  getGeneration,
  type ItemSummary,
  type MoveDetail,
  type MoveInfo,
  type PokemonDetail,
  type PokemonFormSummary,
  type PokemonMoves,
  type EvolutionStage,
} from "#lib/pokemon-types.js";

const API_BASE = "https://pokeapi.co/api/v2";
const LOAD_ERROR = "Couldn't load data. Check your connection and try again.";

// ── Internal helpers ─────────────────────────────────────────────────────────

async function fetchJson(url: string): Promise<any> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
      // Keep the raw request URL out of user-facing error messages.
      throw new Error(LOAD_ERROR);
    }
    return await res.json();
  } catch {
    throw new Error(LOAD_ERROR);
  }
}

async function fetchResourceCount(endpoint: string): Promise<number | null> {
  try {
    return await fetchListCount(endpoint);
  } catch {
    return null;
  }
}

async function fetchListCount(endpoint: string): Promise<number> {
  const { count } = await fetchJson(`${endpoint}?limit=1`);
  return count;
}

async function fetchNameIdList(
  endpoint: string,
): Promise<{ total: number; results: { name: string; id: number }[] }> {
  const count = await fetchListCount(endpoint);
  const data = await fetchJson(`${endpoint}?limit=${count}&offset=0`);
  return {
    total: data.count || count,
    results: data.results.map((p: any) => ({
      name: p.name,
      id: parseIdFromUrl(p.url),
    })),
  };
}

function parseIdFromUrl(url: string): number {
  return parseInt(url.split("/").filter(Boolean).pop() || "0", 10);
}

/** Match a raw API name or its formatted display name against a query. */
function matchesNameQuery(name: string, query: string): boolean {
  const raw = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!raw) return false;
  const slug = raw.replace(/\s+/g, "-");
  return (
    name.includes(slug) ||
    name.replace(/-/g, " ").includes(raw) ||
    formatName(name).toLowerCase().includes(raw)
  );
}

/** Memoized full name/id listing of an endpoint (fetched once per session). */
function memoizedNameList(
  endpoint: string,
): () => Promise<{ name: string; id: number }[]> {
  let cache: { name: string; id: number }[] | null = null;
  return async () => {
    cache ??= (await fetchNameIdList(endpoint)).results;
    return cache;
  };
}

async function fetchPokemonResource(name: string): Promise<any> {
  const loadError =
    "Couldn't load Pokémon data. Check your connection and try again.";
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/pokemon/${name}`, {
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error(loadError);
  }
  if (!response.ok) {
    // Some species have no /pokemon/{speciesName} resource; the default
    // variety carries a different name (basculin → basculin-red-striped,
    // basculegion → basculegion-male). Fall back to the default variety,
    // mirroring the grid cache's fetchEntry behavior.
    let fallbackFailed = false;
    try {
      const speciesRes = await fetch(`${API_BASE}/pokemon-species/${name}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (speciesRes.ok) {
        const species = await speciesRes.json();
        const variety = species.varieties?.find((v: any) => v.is_default)
          ?.pokemon?.name;
        if (variety) {
          response = await fetch(`${API_BASE}/pokemon/${variety}`, {
            signal: AbortSignal.timeout(30_000),
          });
        }
      } else if (speciesRes.status !== 404) {
        fallbackFailed = true;
      }
    } catch {
      fallbackFailed = true;
    }
    if (fallbackFailed) throw new Error(loadError);
  }
  if (!response.ok) {
    if (response.status === 404) throw new Error("Pokémon not found.");
    throw new Error(loadError);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(loadError);
  }
}

/** First English entry of a PokeAPI localized list. */
function findEnglish(entries: any[] | undefined): any | undefined {
  return entries?.find((e: any) => e.language.name === "en");
}

/** Strip the line breaks the API embeds in flavor/effect text. */
function stripLineBreaks(text: string | null | undefined): string | null {
  if (text == null) return null;
  return text.replace(/[\n\f\r]/g, " ");
}

function extractFlavorText(species: any): string | null {
  const raw = stripLineBreaks(
    findEnglish(species?.flavor_text_entries)?.flavor_text,
  );
  return raw !== null ? raw.replace(/\s+/g, " ").trim() : null;
}

function extractGenus(species: any): string | null {
  if (!species?.genera) return null;
  const entry = species.genera.find((e: any) => e.language.name === "en");
  return entry?.genus ?? null;
}

function buildEvolutionTree(chain: any): EvolutionStage | null {
  if (!chain) return null;
  const id = parseIdFromUrl(chain.species.url);
  const det = chain.evolution_details?.[0] ?? {};
  const stage: EvolutionStage = {
    name: chain.species.name,
    id,
    image: artworkUrl(id),
    min_level: det.min_level ?? null,
    trigger: det.trigger?.name ?? null,
    item: det.item?.name ?? null,
    min_happiness: det.min_happiness ?? null,
    time_of_day: det.time_of_day ?? null,
    held_item: det.held_item?.name ?? null,
    known_move: det.known_move?.name ?? null,
    location: det.location?.name ?? null,
    trade_species: det.trade_species?.name ?? null,
    needs_overworld_rain: det.needs_overworld_rain ?? false,
    gender: det.gender ?? null,
    known_move_type: det.known_move_type?.name ?? null,
    min_affection: det.min_affection ?? null,
    relative_physical_stats: det.relative_physical_stats ?? null,
    turn_upside_down: det.turn_upside_down ?? false,
    children: [],
  };
  if (chain.evolves_to && chain.evolves_to.length > 0) {
    for (const next of chain.evolves_to) {
      const child = buildEvolutionTree(next);
      if (child) stage.children.push(child);
    }
  }
  return stage;
}

const REGIONAL_SUFFIXES = ["alola", "galar", "hisui", "paldea"];

/** Regional forms whose names don't carry the region suffix. */
const REGIONAL_ALIASES: Record<string, Record<string, string>> = {
  hisui: { basculin: "basculin-white-striped" },
};

function findAliasRegion(name: string): string | null {
  for (const [region, aliases] of Object.entries(REGIONAL_ALIASES)) {
    if (Object.values(aliases).includes(name)) return region;
  }
  return null;
}

/** Strip regional-form naming back to its base species name
    ("rattata-alola" → "rattata"), including alias forms whose names carry no
    region suffix ("basculin-white-striped" → "basculin"). */
export function baseSpeciesName(name: string): string {
  for (const aliases of Object.values(REGIONAL_ALIASES)) {
    for (const [base, alias] of Object.entries(aliases)) {
      if (name === alias) return base;
    }
  }
  const segs = name.split("-");
  if (REGIONAL_SUFFIXES.includes(segs[segs.length - 1])) segs.pop();
  return segs.join("-");
}

/** Regional variant entries keyed by base name, from the cached form catalog. */
async function getRegionalVariantMap(
  region: string,
): Promise<Map<string, { name: string; id: number }>> {
  const map = new Map<string, { name: string; id: number }>();
  try {
    const { results } = await getAutocompleteList();
    for (const r of results) {
      if (r.name.endsWith(`-${region}`)) {
        map.set(r.name.slice(0, -(region.length + 1)), r);
      }
    }
    for (const [base, name] of Object.entries(REGIONAL_ALIASES[region] ?? {})) {
      const entry = results.find((r) => r.name === name);
      if (entry) map.set(base, entry);
    }
  } catch {}
  return map;
}

/** Swap chain nodes to their regional variants where they exist. */
function applyRegionalForms(
  stage: EvolutionStage,
  map: Map<string, { name: string; id: number }>,
): EvolutionStage {
  const regional = map.get(stage.name);
  const next: EvolutionStage = {
    ...stage,
    children: stage.children.map((c) => applyRegionalForms(c, map)),
  };
  if (regional) {
    next.name = regional.name;
    next.id = regional.id;
    next.image = artworkUrl(regional.id);
  }
  return next;
}

function extractEnglishAbilityEffect(data: any): string | null {
  const entry =
    findEnglish(data.effect_entries) ?? findEnglish(data.flavor_text_entries);
  return (
    entry?.short_effect ||
    entry?.effect ||
    stripLineBreaks(entry?.flavor_text) ||
    null
  );
}

async function fetchAbilityDetail(
  a: any,
): Promise<{ name: string; is_hidden: boolean; description: string | null }> {
  const data = await fetchAbilityData(a.ability.name, a.ability.url);
  return {
    name: a.ability.name,
    is_hidden: !!a.is_hidden,
    description: data?.description ?? null,
  };
}

async function fetchLocations(
  pokemonId: number,
): Promise<{ area: string; method: string; chance: number | null }[]> {
  try {
    const locData = await fetchJson(
      `${API_BASE}/pokemon/${pokemonId}/encounters`,
    );
    return locData.slice(0, 12).map((loc: any) => {
      const detail = loc.version_details?.[0]?.encounter_details?.[0];
      return {
        area: loc.location_area?.name?.replace(/-/g, " ") ?? "Unknown",
        method: detail?.method?.name?.replace(/-/g, " ") ?? "walk",
        chance: detail?.chance ?? null,
      };
    });
  } catch {}
  return [];
}

async function resolveMovesCount(
  data: any,
  forms: PokemonFormSummary[],
): Promise<number> {
  let movesCount = data.moves?.length ?? 0;
  if (movesCount === 0 && forms.length > 1) {
    const defaultForm = forms.find((f) => f.is_default);
    if (defaultForm && defaultForm.name !== data.name) {
      try {
        const defData = await fetchJson(
          `${API_BASE}/pokemon/${defaultForm.id}`,
        );
        movesCount = defData.moves?.length ?? 0;
      } catch {}
    }
  }
  return movesCount;
}

function mapVarieties(varieties: any[] | undefined): PokemonFormSummary[] {
  if (!varieties?.length) return [];
  return varieties.map((v: any) => {
    const id = parseIdFromUrl(v.pokemon.url);
    return {
      name: v.pokemon.name,
      id,
      is_default: !!v.is_default,
      image: artworkUrl(id),
    };
  });
}

/** Stand-in form summary when no varieties are known for a species. */
function defaultFormSummary(name: string, id: number): PokemonFormSummary {
  return { name, id, is_default: true, image: artworkUrl(id) };
}

async function fetchItemDetail(url: string): Promise<ItemSummary | null> {
  try {
    const d = await fetchJson(url);
    const effect = d.effect_entries?.find((e: any) => e.language.name === "en");
    return {
      name: d.name,
      id: d.id,
      sprite: d.sprites?.default ?? null,
      category: d.category?.name ?? null,
      cost: d.cost ?? 0,
      effect: effect?.short_effect ?? null,
    };
  } catch {
    return null;
  }
}

/** PokeAPI ships these moves with no text in any language; documented game effects. */
const MOVE_EFFECT_FALLBACKS: Record<string, string> = {
  "blazing-torque": "Deals damage and has a 20% chance to burn the target.",
  "wicked-torque":
    "Deals damage and has a 20% chance to make the target fall asleep.",
  "noxious-torque": "Deals damage and has a 30% chance to poison the target.",
  "combat-torque": "Deals damage and has a 30% chance to paralyze the target.",
  "magical-torque": "Deals damage and has a 30% chance to confuse the target.",
};

async function fetchMoveDetail(name: string): Promise<MoveDetail | null> {
  const cached = moveCache()[name];
  if (cached) return cached;
  try {
    const md = await fetchJson(`${API_BASE}/move/${name}`);
    const effectEntry = findEnglish(md.effect_entries);
    const flavorEntry = findEnglish(md.flavor_text_entries);
    const detail: MoveDetail = {
      name: md.name,
      type: md.type?.name ?? "???",
      power: md.power ?? null,
      accuracy: md.accuracy ?? null,
      pp: md.pp ?? null,
      damage_class: md.damage_class?.name ?? "physical",
      effect:
        MOVE_EFFECT_FALLBACKS[name] ??
        effectEntry?.short_effect ??
        effectEntry?.effect ??
        stripLineBreaks(flavorEntry?.flavor_text) ??
        null,
      learned_by_count: md.learned_by_pokemon?.length ?? 0,
    };
    moveCache()[name] = detail;
    return detail;
  } catch {
    return null;
  }
}

/** Run an async mapper over items in sequential waves of `size` concurrent requests. */
async function inBatches<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
  onBatch?: (done: number, total: number) => void,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size);
    out.push(...(await Promise.all(batch.map(fn))));
    onBatch?.(Math.min(i + batch.length, items.length), items.length);
  }
  return out;
}

async function fetchMoveDetails(
  names: string[],
): Promise<(MoveDetail | null)[]> {
  const results = await inBatches(names, 20, fetchMoveDetail);
  persistMoveCache();
  return results;
}

/** Fetch move details with one retry pass for transient detail failures. */
async function fetchMoveDetailsWithRetry(
  names: string[],
): Promise<(MoveDetail | null)[]> {
  if (names.length === 0) return [];
  const first = await fetchMoveDetails(names);
  const failedNames = names.filter((_, i) => first[i] === null);
  if (failedNames.length === 0) return first;
  await new Promise((r) => setTimeout(r, 1000));
  const retried = await fetchMoveDetails(failedNames);
  const byName = new Map<string, MoveDetail>();
  first.forEach((detail, i) => {
    if (detail) byName.set(names[i], detail);
  });
  failedNames.forEach((name, i) => {
    const detail = retried[i];
    if (detail) byName.set(name, detail);
  });
  return names.map((name) => byName.get(name) ?? null);
}

// ── Move & ability detail caches (immutable data, validated by version only) ──

const MOVE_CACHE_KEY = "pokeremote:move-cache";
const MOVE_CACHE_VERSION = 4;
const ABILITY_CACHE_KEY = "pokeremote:ability-cache";
const ABILITY_CACHE_VERSION = 4;

let _moveCache: Record<string, MoveDetail> | null = null;
let _abilityCache: Record<string, CachedAbility> | null = null;

interface CachedAbility {
  description: string | null;
  generation: string | null;
  pokemon_count: number;
}

function isValidCachedAbility(
  entry: CachedAbility | undefined,
): entry is CachedAbility {
  return (
    !!entry &&
    (entry.description != null ||
      entry.generation != null ||
      entry.pokemon_count > 0)
  );
}

function moveCache(): Record<string, MoveDetail> {
  _moveCache ??=
    readCache<{ data: Record<string, MoveDetail> }>(
      MOVE_CACHE_KEY,
      MOVE_CACHE_VERSION,
    )?.data ?? {};
  return _moveCache;
}

function abilityCache(): Record<string, CachedAbility> {
  if (!_abilityCache) {
    const raw =
      readCache<{ data: Record<string, CachedAbility> }>(
        ABILITY_CACHE_KEY,
        ABILITY_CACHE_VERSION,
      )?.data ?? {};
    _abilityCache = Object.fromEntries(
      Object.entries(raw).filter(([, entry]) => isValidCachedAbility(entry)),
    );
  }
  return _abilityCache;
}

function persistMoveCache() {
  writeCache(MOVE_CACHE_KEY, MOVE_CACHE_VERSION, { data: moveCache() });
}

function persistAbilityCache() {
  writeCache(ABILITY_CACHE_KEY, ABILITY_CACHE_VERSION, {
    data: abilityCache(),
  });
}

/** Cached ability resource fields; single fetch per ability shared by all consumers. */
async function fetchAbilityData(
  name: string,
  url: string,
): Promise<CachedAbility | null> {
  const cache = abilityCache();
  const cached = cache[name];
  if (isValidCachedAbility(cached)) return cached;
  try {
    const ad = await fetchJson(url);
    const entry: CachedAbility = {
      description: extractEnglishAbilityEffect(ad),
      generation: ad.generation?.name ?? null,
      pokemon_count: ad.pokemon?.length ?? 0,
    };
    // A fetched ability with no description (some PokeAPI event/conquest
    // abilities) is still a valid entry; only network failures are uncached.
    cache[name] = entry;
    return entry;
  } catch {
    return null;
  }
}

let _autocompleteCache: {
  total: number;
  results: { name: string; id: number }[];
} | null = null;
let _speciesIdsCache: number[] | null = null;

// ── Reverse lookups (move → learners, ability → Pokémon) ────────────────────
// The learner name lists are large, so they're cached in memory only; the
// persisted move/ability caches keep just the counts.

export type Learner = { name: string; id: number };

/** Memoized learner lookup keyed by resource name (memory only). Caches the
    in-flight promise so concurrent first calls share one request; failures are
    evicted so a later call can retry. */
function memoizedLearnerLookup(
  fetchLearners: (name: string) => Promise<Learner[]>,
): (name: string) => Promise<Learner[]> {
  const cache = new Map<string, Promise<Learner[]>>();
  return (name) => {
    let pending = cache.get(name);
    if (!pending) {
      pending = fetchLearners(name).catch((err) => {
        cache.delete(name);
        throw err;
      });
      cache.set(name, pending);
    }
    return pending;
  };
}

/** API names of every Pokémon that learns the move, with ids for sprites. Fetched on demand; errors propagate so callers can show a failure state. */
export const getMoveLearners = memoizedLearnerLookup(async (name) => {
  const md = await fetchJson(`${API_BASE}/move/${name}`);
  return (
    md.learned_by_pokemon
      ?.map((p: any) => ({ name: p.name, id: parseIdFromUrl(p.url) }))
      .filter((p: Learner) => p.name && p.id > 0) ?? []
  );
});

/** API names of every Pokémon that has the ability, with ids for sprites. Fetched on demand; errors propagate so callers can show a failure state. */
export const getAbilityPokemon = memoizedLearnerLookup(async (name) => {
  const ad = await fetchJson(`${API_BASE}/ability/${name}`);
  return (
    ad.pokemon
      ?.map((p: any) => ({
        name: p.pokemon?.name,
        id: parseIdFromUrl(p.pokemon?.url ?? ""),
      }))
      .filter((p: Learner) => p.name && p.id > 0) ?? []
  );
});

const SPECIES_IDS_CACHE_KEY = "pokeremote:species-ids";
const SPECIES_IDS_CACHE_VERSION = 1;

export async function getSpeciesIds(): Promise<number[]> {
  if (_speciesIdsCache) return _speciesIdsCache;
  const cached = readCache<{ ids: number[]; total: number }>(
    SPECIES_IDS_CACHE_KEY,
    SPECIES_IDS_CACHE_VERSION,
  );
  if (cached?.ids.length) {
    // Serve the cached ids immediately (offline-safe); validate the live
    // count in the background and rebuild only when it changed.
    _speciesIdsCache = cached.ids;
    validateInBackground(
      SPECIES_IDS_CACHE_KEY,
      SPECIES_IDS_CACHE_VERSION,
      `${API_BASE}/pokemon-species`,
      cached.total,
      async () => {
        const data = await fetchJson(
          `${API_BASE}/pokemon-species?limit=1025&offset=0`,
        );
        const ids = data.results.map((s: any) => parseIdFromUrl(s.url));
        // Never persist an empty result; it would otherwise come back as a
        // permanent "no species" cache.
        if (ids.length === 0) return null;
        _speciesIdsCache = ids;
        return { ids, total: ids.length };
      },
    );
    return _speciesIdsCache;
  }
  const data = await fetchJson(
    `${API_BASE}/pokemon-species?limit=1025&offset=0`,
  );
  const ids = data.results.map((s: any) => parseIdFromUrl(s.url));
  _speciesIdsCache = ids;
  writeCache(SPECIES_IDS_CACHE_KEY, SPECIES_IDS_CACHE_VERSION, {
    ids,
    total: ids.length,
  });
  return ids;
}

export const getPokemonDetail = (name: string): Promise<PokemonDetail> => {
  const cached = _pokemonDetailCache.get(name);
  if (cached) return cached;
  const promise = fetchPokemonDetail(name);
  _pokemonDetailCache.set(name, promise);
  promise.catch(() => _pokemonDetailCache.delete(name));
  return promise;
};

const _pokemonDetailCache = new Map<string, Promise<PokemonDetail>>();

const fetchPokemonDetail = async (name: string): Promise<PokemonDetail> => {
  const data = await fetchPokemonResource(name);

  let species: any = null;
  if (data.species?.url) {
    try {
      species = await fetchJson(data.species.url);
    } catch {}
  }

  let evolution: EvolutionStage | null = null;
  if (species?.evolution_chain?.url) {
    try {
      evolution = buildEvolutionTree(
        (await fetchJson(species.evolution_chain.url)).chain,
      );
    } catch {}
  }

  const types = data.types.map((t: any) => t.type.name);
  const forms = mapVarieties(species?.varieties);

  const [abilities, locations, movesCount] = await Promise.all([
    Promise.all((data.abilities || []).map(fetchAbilityDetail)),
    fetchLocations(data.id),
    resolveMovesCount(data, forms),
  ]);
  persistAbilityCache();

  const speciesId =
    species?.id ?? (parseIdFromUrl(data.species?.url || "") || data.id);
  const speciesName = species?.name ?? data.species?.name ?? data.name;

  // Mirror the evolution chain to the viewed form's region (e.g. alolan rattata
  // shows rattata-alola → raticate-alola) where those variants exist. The region
  // is detected from the pokemon resource name. Regional forms point at the
  // base species, so speciesName alone never carries the suffix. Region names
  // can appear in any segment (e.g. tauros-paldea-combat-breed).
  const region =
    data.name
      .split("-")
      .find((seg: string) => REGIONAL_SUFFIXES.includes(seg)) ??
    findAliasRegion(data.name);
  if (evolution && region) {
    const regional = await getRegionalVariantMap(region);
    if (regional.size > 0) evolution = applyRegionalForms(evolution, regional);
  }

  return {
    name: data.name,
    id: data.id,
    species_id: speciesId,
    species_name: speciesName,
    height: data.height,
    weight: data.weight,
    types,
    sprites: data.sprites,
    stats: data.stats.map((s: any) => ({
      name: s.stat.name,
      base_stat: s.base_stat,
    })),
    abilities,
    base_experience: data.base_experience,
    moves_count: movesCount,
    cries: data.cries?.latest ?? null,
    cries_legacy: data.cries?.legacy ?? null,
    flavor_text: extractFlavorText(species),
    genus: extractGenus(species),
    is_legendary: species?.is_legendary ?? false,
    is_mythical: species?.is_mythical ?? false,
    capture_rate: species?.capture_rate ?? null,
    base_happiness: species?.base_happiness ?? null,
    growth_rate: species?.growth_rate?.name ?? null,
    habitat: species?.habitat?.name ?? null,
    color: species?.color?.name ?? null,
    shape: species?.shape?.name ?? null,
    egg_groups: species?.egg_groups?.map((g: any) => g.name) ?? [],
    gender_rate: species?.gender_rate ?? null,
    evolution,
    type_effectiveness: computeTypeEffectiveness(types),
    locations,
    forms: forms.length ? forms : [defaultFormSummary(data.name, data.id)],
    pokedex_numbers: ((species?.pokedex_numbers ?? []) as any[])
      .map((p: any) => ({
        dex: p.pokedex?.name ?? "",
        number: p.entry_number,
      }))
      .filter((e) => e.dex && e.dex !== "national")
      .sort((a, b) => {
        const ia = DEX_ORDER.indexOf(a.dex);
        const ib = DEX_ORDER.indexOf(b.dex);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      }),
  } as PokemonDetail;
};

const VG_ORDER = [
  "red-blue",
  "yellow",
  "gold-silver",
  "crystal",
  "ruby-sapphire",
  "emerald",
  "firered-leafgreen",
  "diamond-pearl",
  "platinum",
  "heartgold-soulsilver",
  "black-white",
  "colosseum",
  "xd",
  "black-2-white-2",
  "x-y",
  "omega-ruby-alpha-sapphire",
  "sun-moon",
  "ultra-sun-ultra-moon",
  "lets-go-pikachu-lets-go-eevee",
  "sword-shield",
  "the-isle-of-armor",
  "the-crown-tundra",
  "brilliant-diamond-and-shining-pearl",
  "legends-arceus",
  "scarlet-violet",
  "the-teal-mask",
  "the-indigo-disk",
];

const _pokemonMovesCache = new Map<string, Promise<PokemonMoves>>();

export const getPokemonMoves = (
  name: string,
  opts: { levelUpOnly?: boolean } = {},
): Promise<PokemonMoves> => {
  const key = `${name}${opts.levelUpOnly ? ":level-up" : ""}`;
  const cached = _pokemonMovesCache.get(key);
  if (cached) return cached;
  const promise = fetchPokemonMoves(name, opts.levelUpOnly);
  _pokemonMovesCache.set(key, promise);
  promise.catch(() => _pokemonMovesCache.delete(key));
  return promise;
};

const fetchPokemonMoves = async (
  name: string,
  levelUpOnly = false,
): Promise<PokemonMoves> => {
  const data = await fetchPokemonResource(name);

  let latestVg: string | null = null;
  let latestIdx = -1;
  const seenVg = new Set<string>();
  for (const m of data.moves) {
    for (const det of m.version_group_details) {
      const vgName = det.version_group.name;
      if (seenVg.has(vgName)) continue;
      seenVg.add(vgName);
      const idx = VG_ORDER.indexOf(vgName);
      if (idx > latestIdx) {
        latestIdx = idx;
        latestVg = vgName;
      }
    }
  }
  if (!latestVg) latestVg = [...seenVg][0] ?? "scarlet-violet";

  const collected: { name: string; level: number; method: string }[] = [];
  for (const m of data.moves) {
    for (const det of m.version_group_details) {
      if (det.version_group.name !== latestVg) continue;
      const method = det.move_learn_method.name;
      if (method === "level-up") {
        collected.push({
          name: m.move.name,
          level: det.level_learned_at,
          method,
        });
      } else if (
        (method === "machine" || method === "egg" || method === "tutor") &&
        !levelUpOnly
      ) {
        collected.push({ name: m.move.name, level: 0, method });
      }
    }
  }
  collected.sort((a, b) => a.level - b.level);

  const fetched = await fetchMoveDetailsWithRetry(collected.map((m) => m.name));
  const detailed: MoveInfo[] = [];
  fetched.forEach((d, i) => {
    if (!d || d.type === "???") return;
    const m = collected[i];
    detailed.push({
      name: m.name,
      level: m.level,
      type: d.type,
      power: d.power,
      accuracy: d.accuracy,
      pp: d.pp,
      damage_class: d.damage_class,
      method: m.method,
      effect: d.effect,
    });
  });

  return {
    level_up: detailed.filter((m) => m.method === "level-up"),
    machine: detailed.filter((m) => m.method === "machine"),
    egg: detailed.filter((m) => m.method === "egg"),
    tutor: detailed.filter((m) => m.method === "tutor"),
  };
};

function readCache<T>(key: string, version: number): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.version !== version) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

function writeCache(
  key: string,
  version: number,
  payload: Record<string, unknown>,
) {
  try {
    localStorage.setItem(key, JSON.stringify({ version, ...payload }));
  } catch {}
}

/**
 * Background validation for a serve-from-cache payload: compare the count
 * recorded with the cache against the live resource count and let `refresh`
 * rebuild + rewrite the cache when it changed. Offline (null count) or an
 * unchanged count leaves the cache untouched.
 */
function validateInBackground(
  key: string,
  version: number,
  endpoint: string,
  cachedCount: number,
  refresh: (liveCount: number) => Promise<Record<string, unknown> | null>,
) {
  void (async () => {
    const count = await fetchResourceCount(endpoint);
    if (count === null || cachedCount === count) return;
    try {
      const payload = await refresh(count);
      if (payload) writeCache(key, version, payload);
    } catch {}
  })();
}

const AUTOCOMPLETE_CACHE_KEY = "pokeremote:autocomplete";
const AUTOCOMPLETE_CACHE_VERSION = 1;

let _autocompletePromise: Promise<{
  total: number;
  results: { name: string; id: number }[];
}> | null = null;

async function loadAutocompleteList() {
  const cached = readCache<{
    data: { total: number; results: { name: string; id: number }[] };
  }>(AUTOCOMPLETE_CACHE_KEY, AUTOCOMPLETE_CACHE_VERSION);
  if (cached) {
    // Serve the cached list immediately; refresh it in the background when
    // the live count changed (and keep it when offline).
    validateInBackground(
      AUTOCOMPLETE_CACHE_KEY,
      AUTOCOMPLETE_CACHE_VERSION,
      `${API_BASE}/pokemon`,
      cached.data.total,
      async () => ({ data: await fetchNameIdList(`${API_BASE}/pokemon`) }),
    );
    return cached.data;
  }
  try {
    const data = await fetchNameIdList(`${API_BASE}/pokemon`);
    writeCache(AUTOCOMPLETE_CACHE_KEY, AUTOCOMPLETE_CACHE_VERSION, { data });
    return data;
  } catch {
    return { total: 0, results: [] };
  }
}

/** Full Pokémon resource index (all forms). Uses live API count (≈1351). Cached in memory + localStorage. */
export const getAutocompleteList = async (): Promise<{
  total: number;
  results: { name: string; id: number }[];
}> => {
  if (_autocompleteCache) return _autocompleteCache;
  _autocompletePromise ??= loadAutocompleteList();
  const data = await _autocompletePromise;
  if (data.results.length > 0) {
    _autocompleteCache = data;
  } else {
    // transient failure, so don't cache the empty result; allow a retry next call
    _autocompletePromise = null;
  }
  return data;
};

/** Random entry from the full Pokémon resource list (includes forms). */
export const getRandomPokemon = async (): Promise<{
  name: string;
  id: number;
}> => {
  const { results } = await getAutocompleteList();
  if (results.length > 0) {
    return results[Math.floor(Math.random() * results.length)];
  }
  const total = (await fetchListCount(`${API_BASE}/pokemon`)) || TOTAL_POKEMON;
  const offset = Math.floor(Math.random() * total);
  const data = await fetchJson(`${API_BASE}/pokemon?limit=1&offset=${offset}`);
  const entry = data.results[0];
  return { name: entry.name as string, id: parseIdFromUrl(entry.url) };
};

const ITEMS_CACHE_KEY = "pokeremote:items";
const ITEMS_CACHE_VERSION = 2;

interface ItemsCache {
  version: number;
  count: number;
  results: ItemSummary[];
  nextOffset?: number;
}

function dedupeItemsById(items: ItemSummary[]): ItemSummary[] {
  const seen = new Set<number>();
  const out: ItemSummary[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function isValidItemsCache(cached: ItemsCache | null): cached is ItemsCache {
  return (
    !!cached &&
    cached.results.length > 0 &&
    cached.results.every((item) => item.id > 0 && !!item.name)
  );
}

/** Fetch item details with one retry pass for failed requests. */
async function fetchItemDetailsWithRetry(
  urls: string[],
): Promise<{ items: ItemSummary[]; failed: number }> {
  const details: (ItemSummary | null)[] = await Promise.all(
    urls.map((url) => fetchItemDetail(url)),
  );
  let failedIdx = details
    .map((detail, i) => (detail === null ? i : -1))
    .filter((i) => i >= 0);
  if (failedIdx.length > 0) {
    await new Promise((r) => setTimeout(r, 1000));
    await inBatches(failedIdx, 20, async (i) => {
      details[i] = await fetchItemDetail(urls[i]);
    });
    failedIdx = details
      .map((detail, i) => (detail === null ? i : -1))
      .filter((i) => i >= 0);
  }
  const items = dedupeItemsById(
    details.filter((detail): detail is ItemSummary => detail !== null),
  );
  return { items, failed: failedIdx.length };
}

/** Fetch one item-list page and hydrate each entry's details.
    Retries failed details once; a page with remaining failures throws so no
    partial page is persisted or skipped. */
async function fetchItemPage(
  limit: number,
  offset: number,
): Promise<{ count: number; results: ItemSummary[]; nextOffset: number }> {
  const data = await fetchJson(
    `${API_BASE}/item?limit=${limit}&offset=${offset}`,
  );
  const requested: any[] = data.results ?? [];
  const { items, failed } = await fetchItemDetailsWithRetry(
    requested.map((item: any) => item.url),
  );
  if (failed > 0) {
    throw new Error(
      "Couldn't load items. Check your connection and try again.",
    );
  }
  return {
    count: data.count ?? requested.length,
    results: items,
    nextOffset: offset + requested.length,
  };
}

export const getItemsList = async ({
  limit = 60,
  offset = 0,
}: { limit?: number; offset?: number } = {}): Promise<{
  results: ItemSummary[];
  count: number;
  next_offset: number;
}> => {
  if (offset === 0) {
    const cached = readCache<ItemsCache>(ITEMS_CACHE_KEY, ITEMS_CACHE_VERSION);
    if (isValidItemsCache(cached)) {
      // Serve the cached first page immediately (offline-safe); validate the
      // live count in the background and rebuild only when it changed.
      validateInBackground(
        ITEMS_CACHE_KEY,
        ITEMS_CACHE_VERSION,
        `${API_BASE}/item`,
        cached.count,
        async (count) => {
          const page = await fetchItemPage(limit, 0);
          // Never persist an empty or partial result; it would otherwise come
          // back as a permanent or broken "first page" cache.
          if (page.results.length === 0) return null;
          return {
            count,
            results: page.results,
            nextOffset: page.nextOffset,
          };
        },
      );
      const cachedResults = dedupeItemsById(cached.results);
      const results = cachedResults.slice(0, limit);
      return {
        results,
        count: cached.count,
        next_offset:
          results.length >= limit
            ? results.length
            : (cached.nextOffset ?? cachedResults.length),
      };
    }
  }

  const page = await fetchItemPage(limit, offset);

  if (offset === 0 && page.results.length > 0) {
    writeCache(ITEMS_CACHE_KEY, ITEMS_CACHE_VERSION, {
      count: page.count,
      results: page.results,
      nextOffset: page.nextOffset,
    });
  }

  return {
    results: page.results,
    count: page.count,
    next_offset: page.nextOffset,
  };
};

// ── Grid cache (full species preload) ────────────────────────────────────────

export interface CachedPokemonSummary {
  name: string;
  id: number;
  image: string;
  types: string[];
  /** [hp, atk, def, spa, spd, spe] base stats for inline Table View & sorting. */
  stats: number[];
  bst: number;
  base_experience: number;
  height: number;
  weight: number;
  moves_count: number;
  form_count: number;
  forms: PokemonFormSummary[];
  gen: string;
  is_legendary: boolean;
  is_mythical: boolean;
  /** True for a placeholder entry returned after a failed fetch. */
  degraded: boolean;
}

interface GridCache {
  version: number;
  speciesCount: number;
  data: CachedPokemonSummary[];
}

const GRID_CACHE_KEY = "pokeremote:grid-cache";
const GRID_CACHE_VERSION = 7;

function hasDegradedEntries(cached: GridCache): boolean {
  return (
    cached.data.length === 0 || cached.data.some((entry) => entry.degraded)
  );
}

export async function getAllPokemonSummaries(
  onProgress?: (done: number, total: number) => void,
): Promise<{ data: CachedPokemonSummary[]; fromCache: boolean }> {
  const cached = readCache<GridCache>(GRID_CACHE_KEY, GRID_CACHE_VERSION);
  if (cached && !hasDegradedEntries(cached)) {
    // Serve the cached grid immediately (no network round-trip before the
    // grid paints). Validate the species count in the background and rebuild
    // the cache only when it changed; when offline, keep what we have.
    validateInBackground(
      GRID_CACHE_KEY,
      GRID_CACHE_VERSION,
      `${API_BASE}/pokemon-species`,
      cached.speciesCount,
      async () => {
        const fresh = await buildGridCache(onProgress);
        // Never overwrite a good cache with placeholder entries.
        if (fresh.degraded > 0 || fresh.entries.length === 0) return null;
        return { speciesCount: fresh.count, data: fresh.entries };
      },
    );
    return { data: cached.data, fromCache: true };
  }

  const fresh = await buildGridCache(onProgress);
  // An all-failed fetch must surface as an error (with retry) instead of a
  // ready grid full of empty placeholders.
  if (fresh.entries.length === 0 || fresh.degraded === fresh.entries.length) {
    throw new Error(
      "Couldn't load Pokémon data. Check your connection and try again.",
    );
  }
  // Never persist a cache payload containing degraded entries; a partial
  // failure can be shown for this session and rebuilt next time.
  if (fresh.degraded === 0) {
    writeCache(GRID_CACHE_KEY, GRID_CACHE_VERSION, {
      speciesCount: fresh.count,
      data: fresh.entries,
    });
  }

  return { data: fresh.entries, fromCache: false };
}

async function buildGridCache(
  onProgress?: (done: number, total: number) => void,
): Promise<{
  count: number;
  entries: CachedPokemonSummary[];
  degraded: number;
}> {
  const { results, count } = await fetchJson(
    `${API_BASE}/pokemon-species?limit=1025&offset=0`,
  );

  const total = results.length;
  let done = 0;

  async function fetchEntry(s: any): Promise<CachedPokemonSummary> {
    const speciesId = parseIdFromUrl(s.url);
    try {
      const [speciesData, pokeData0] = await Promise.all([
        fetch(`${API_BASE}/pokemon-species/${speciesId}`).then((r) =>
          r.ok ? r.json() : null,
        ),
        fetch(`${API_BASE}/pokemon/${s.name}`).then((r) =>
          r.ok ? r.json() : null,
        ),
      ]);

      if (!speciesData) throw new Error("species fetch failed");

      const forms = mapVarieties(speciesData.varieties);
      const defaultForm = forms.find((f) => f.is_default) || forms[0];

      // Species like basculin/pumpkaboo/minior have no `/pokemon/{speciesName}`
      // resource; their default variety carries the name (basculin-red-striped),
      // so that fetch 404s. Fall back to the default form's resource.
      const pokeName = defaultForm?.name || s.name;
      const pokeData =
        pokeData0 ??
        (await fetch(`${API_BASE}/pokemon/${pokeName}`).then((r) =>
          r.ok ? r.json() : null,
        ));
      const types = pokeData ? pokeData.types.map((t: any) => t.type.name) : [];
      const statOrder = [
        "hp",
        "attack",
        "defense",
        "special-attack",
        "special-defense",
        "speed",
      ];
      const stats = statOrder.map(
        (k) =>
          pokeData?.stats?.find((st: any) => st.stat?.name === k)?.base_stat ??
          0,
      );
      const bst = stats.reduce((sum, n) => sum + n, 0);

      return {
        name: defaultForm?.name || s.name,
        id: speciesId,
        image: artworkUrl(speciesId),
        types,
        stats,
        bst,
        base_experience: pokeData?.base_experience ?? 0,
        height: pokeData?.height ?? 0,
        weight: pokeData?.weight ?? 0,
        moves_count: pokeData?.moves?.length ?? 0,
        form_count: forms.length,
        forms,
        gen: getGeneration(speciesId),
        is_legendary: speciesData.is_legendary ?? false,
        is_mythical: speciesData.is_mythical ?? false,
        degraded: !pokeData,
      } as CachedPokemonSummary;
    } catch {
      return {
        name: s.name,
        id: speciesId,
        image: artworkUrl(speciesId),
        types: [],
        stats: [0, 0, 0, 0, 0, 0],
        bst: 0,
        base_experience: 0,
        height: 0,
        weight: 0,
        moves_count: 0,
        form_count: 1,
        forms: [defaultFormSummary(s.name, speciesId)],
        gen: getGeneration(speciesId),
        is_legendary: false,
        is_mythical: false,
        degraded: true,
      } as CachedPokemonSummary;
    } finally {
      done++;
      // Retried entries can push `done` past `total`; cap it so the
      // progress bar never exceeds 100%.
      onProgress?.(Math.min(done, total), total);
    }
  }

  const entries: CachedPokemonSummary[] = [];
  // Fire the whole catalog in one parallel burst: the browser multiplexes the
  // requests over the connection, and a single tail wait beats waiting on
  // each wave's slowest request. Historically a full burst tripped rate
  // limits and dropped entries; the retry pass below recovers those.
  entries.push(...(await Promise.all(results.map(fetchEntry))));

  // Retry entries whose fetches failed (e.g. rate-limited) once, in waves.
  const failed = entries.filter((e) => e.degraded);
  if (failed.length > 0) {
    await new Promise((r) => setTimeout(r, 1000));
    await inBatches(failed, 50, async (e) => {
      try {
        const s = results.find((x: any) => parseIdFromUrl(x.url) === e.id);
        if (!s) return;
        const fixed = await fetchEntry(s);
        if (!fixed.degraded) {
          Object.assign(e, fixed);
        }
      } catch {}
    });
  }

  entries.sort((a, b) => a.id - b.id);

  const degraded = entries.filter((e) => e.degraded).length;
  return { count, entries, degraded };
}

// ── Item search ──────────────────────────────────────────────────────────────

export const getAllItemNames = memoizedNameList(`${API_BASE}/item`);
export const getAllAbilityNames = memoizedNameList(`${API_BASE}/ability`);

export async function searchItems(query: string): Promise<{
  items: ItemSummary[];
  totalMatches: number;
  truncated: boolean;
  failed: number;
}> {
  const rawQuery = query.trim().toLowerCase();
  if (!rawQuery)
    return { items: [], totalMatches: 0, truncated: false, failed: 0 };
  const allNames = await getAllItemNames();
  const matching = allNames.filter((n) => matchesNameQuery(n.name, rawQuery));
  const totalMatches = matching.length;
  const capped = matching.slice(0, 30);
  const { items, failed } = await fetchItemDetailsWithRetry(
    capped.map((m) => `${API_BASE}/item/${m.id}`),
  );
  // All candidate detail fetches failed: surface an error instead of a
  // misleading "no matches" state.
  if (capped.length > 0 && items.length === 0) {
    throw new Error(
      "Couldn't search items. Check your connection and try again.",
    );
  }
  return {
    items,
    totalMatches,
    truncated: totalMatches > capped.length,
    failed,
  };
}

const _itemCategoryCache = new Map<
  string,
  Promise<{
    items: ItemSummary[];
    total: number;
    truncated: boolean;
    failed: number;
  }>
>();

/** Fetch items belonging to one or more PokeAPI item-category slugs (memoized when complete). */
export function getItemsByCategories(slugs: string[]): Promise<{
  items: ItemSummary[];
  total: number;
  truncated: boolean;
  failed: number;
}> {
  const key = slugs.join(",");
  const cached = _itemCategoryCache.get(key);
  if (cached) return cached;
  const promise = (async () => {
    const fetchList = (slug: string) =>
      fetchJson(`${API_BASE}/item-category/${slug}`);
    const lists: (any | null)[] = await Promise.all(
      slugs.map((slug) => fetchList(slug).catch(() => null)),
    );
    const failedSlugs = slugs.filter((_, i) => lists[i] === null);
    if (failedSlugs.length > 0) {
      await new Promise((r) => setTimeout(r, 1000));
      const retried = await Promise.all(
        failedSlugs.map((slug) => fetchList(slug).catch(() => null)),
      );
      failedSlugs.forEach((slug, i) => {
        const idx = slugs.indexOf(slug);
        if (idx >= 0 && retried[i]) lists[idx] = retried[i];
      });
    }
    const okLists = lists.filter((l) => l !== null);
    if (slugs.length > 0 && okLists.length < slugs.length) {
      throw new Error(
        "Couldn't load this item category. Check your connection and try again.",
      );
    }
    const urls: string[] = [];
    const seen = new Set<string>();
    for (const l of okLists) {
      for (const it of l.items ?? []) {
        if (!seen.has(it.name)) {
          seen.add(it.name);
          urls.push(it.url);
        }
      }
    }
    const total = urls.length;
    const capped = urls.slice(0, 120);
    const { items, failed } = await fetchItemDetailsWithRetry(capped);
    if (capped.length > 0 && items.length === 0) {
      throw new Error(
        "Couldn't load this item category. Check your connection and try again.",
      );
    }
    const result = { items, total, truncated: total > capped.length, failed };
    // Never memoize a partial category result; retry should refetch missing rows.
    if (failed > 0) _itemCategoryCache.delete(key);
    return result;
  })();
  _itemCategoryCache.set(key, promise);
  promise.catch(() => _itemCategoryCache.delete(key));
  return promise;
}

type AbilitySummary = { name: string; description: string | null };
export type { AbilitySummary };

export async function getPokemonMetadata(name: string): Promise<{
  moves: MoveDetail[];
  abilities: AbilitySummary[];
}> {
  try {
    const data = await fetchPokemonResource(name);
    const ownMoves = Array.isArray(data.moves) ? data.moves : [];
    // Some forms (e.g. Gigantamax) expose no moves on their own /pokemon
    // resource; fall back to the base species resource like the detail page.
    let movesSource = ownMoves;
    if (
      ownMoves.length === 0 &&
      data.species?.name &&
      data.species.name !== data.name
    ) {
      try {
        const base = await fetchPokemonResource(data.species.name);
        if (Array.isArray(base.moves) && base.moves.length > 0) {
          movesSource = base.moves;
        }
      } catch {}
    }
    const moveNames: string[] = Array.from(
      new Set(movesSource.map((m: any) => m.move.name)),
    );
    const moves = (await fetchMoveDetailsWithRetry(moveNames)).filter(
      (m): m is MoveDetail => m !== null,
    );

    const abilities = await Promise.all(
      (data.abilities ?? []).map(async (a: any): Promise<AbilitySummary> => ({
        name: a.ability.name,
        description:
          (await fetchAbilityData(a.ability.name, a.ability.url))
            ?.description ?? null,
      })),
    );
    persistAbilityCache();

    return { moves, abilities };
  } catch {
    return { moves: [], abilities: [] };
  }
}

// ── Abilities dex ────────────────────────────────────────────────────────────

export interface AbilityEntry {
  name: string;
  generation: string | null;
  effect: string | null;
  pokemon_count: number;
}

const ABILITIES_CACHE_KEY = "pokeremote:abilities";
const ABILITIES_CACHE_VERSION = 5;

function isValidAbilityEntry(entry: AbilityEntry): boolean {
  return (
    entry.effect != null || entry.generation != null || entry.pokemon_count > 0
  );
}

async function fetchAbilityEntry(name: string): Promise<AbilityEntry | null> {
  try {
    const data = await fetchAbilityData(name, `${API_BASE}/ability/${name}`);
    if (!data) return null;
    return {
      name,
      generation: data.generation,
      effect: data.description,
      pokemon_count: data.pokemon_count,
    };
  } catch {
    return null;
  }
}

/** Full ability dex from the live API; keeps the raw list length for cache
    validation even when individual detail fetches fail. */
async function buildAbilityEntries(): Promise<{
  entries: AbilityEntry[];
  total: number;
  failed: number;
}> {
  const { results } = await fetchNameIdList(`${API_BASE}/ability`);
  const fetched = await inBatches(results, 20, (a) =>
    fetchAbilityEntry(a.name),
  );
  const entries: AbilityEntry[] = [];
  const failedNames: string[] = [];
  fetched.forEach((entry, i) => {
    if (entry) entries.push(entry);
    else failedNames.push(results[i].name);
  });
  // Retry failed abilities once in waves, mirroring the grid rebuild.
  if (failedNames.length > 0) {
    await new Promise((r) => setTimeout(r, 1000));
    const retried = await inBatches(failedNames, 20, (name) =>
      fetchAbilityEntry(name),
    );
    for (const entry of retried) {
      if (entry) entries.push(entry);
    }
  }
  persistAbilityCache();
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const failed = Math.max(0, results.length - entries.length);
  return { entries, total: results.length, failed };
}

/** Full ability dex with details, cached in localStorage (validated by live count). */
export async function getAllAbilities(): Promise<{
  entries: AbilityEntry[];
  total: number;
  failed: number;
}> {
  const cached = readCache<{ data: AbilityEntry[]; total: number }>(
    ABILITIES_CACHE_KEY,
    ABILITIES_CACHE_VERSION,
  );
  if (
    cached &&
    cached.data.length > 0 &&
    cached.data.length === cached.total &&
    cached.data.every(isValidAbilityEntry)
  ) {
    // Serve the cached dex immediately (offline-safe); validate the live
    // count in the background and rebuild only when it changed.
    validateInBackground(
      ABILITIES_CACHE_KEY,
      ABILITIES_CACHE_VERSION,
      `${API_BASE}/ability`,
      cached.total,
      async () => {
        const { entries, total, failed } = await buildAbilityEntries();
        // Never persist an empty or partially failed dex.
        if (failed > 0 || entries.length === 0) return null;
        return { data: entries, total };
      },
    );
    return { entries: cached.data, total: cached.total, failed: 0 };
  }
  const { entries, total, failed } = await buildAbilityEntries();
  if (entries.length === 0) {
    throw new Error(
      "Couldn't load abilities. Check your connection and try again.",
    );
  }
  // Never persist ability list data when any row failed.
  if (failed === 0) {
    writeCache(ABILITIES_CACHE_KEY, ABILITIES_CACHE_VERSION, {
      data: entries,
      total,
    });
  }
  return { entries, total, failed };
}

// ── Moves dex ────────────────────────────────────────────────────────────────

export const getAllMoveNames = memoizedNameList(`${API_BASE}/move`);
let _sortedMoveNames: string[] | null = null;

export async function getMovesTotal(): Promise<number> {
  return (await getAllMoveNames()).length;
}

/** Search across all PokeAPI moves (not limited to the loaded infinite-scroll slices). */
export async function searchMoves(query: string): Promise<{
  moves: MoveDetail[];
  totalMatches: number;
  truncated: boolean;
  failed: number;
}> {
  const rawQuery = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!rawQuery)
    return { moves: [], totalMatches: 0, truncated: false, failed: 0 };
  const all = await getAllMoveNames();
  const matching = all.filter((m) => matchesNameQuery(m.name, rawQuery));
  const totalMatches = matching.length;
  const matches = matching.slice(0, 60).map((m) => m.name);
  const fetched = await fetchMoveDetailsWithRetry(matches);
  const moves = fetched.filter((m): m is MoveDetail => m !== null);
  // All candidate detail fetches failed: surface an error instead of a
  // misleading "no matches" state.
  if (matches.length > 0 && moves.length === 0) {
    throw new Error(
      "Couldn't search moves. Check your connection and try again.",
    );
  }
  return {
    moves,
    totalMatches,
    truncated: totalMatches > matches.length,
    failed: fetched.length - moves.length,
  };
}

/** A name-sorted slice of move details; already-fetched moves come from cache.
    Failed details are retried once, and the slice throws if any remain failed
    so the caller never advances past missing moves or mistakes failure for
    catalog exhaustion. */
export async function getMovesSlice(
  offset: number,
  limit: number,
): Promise<{ moves: MoveDetail[]; nextOffset: number; requested: number }> {
  _sortedMoveNames ??= (await getAllMoveNames()).map((r) => r.name).sort();
  const names = _sortedMoveNames.slice(offset, offset + limit);
  if (names.length === 0) {
    return { moves: [], nextOffset: offset, requested: 0 };
  }
  const fetched = await fetchMoveDetailsWithRetry(names);
  const moves = fetched.filter((m): m is MoveDetail => m !== null);
  if (moves.length !== names.length) {
    throw new Error(
      "Couldn't load moves. Check your connection and try again.",
    );
  }
  return {
    moves,
    nextOffset: offset + names.length,
    requested: names.length,
  };
}
