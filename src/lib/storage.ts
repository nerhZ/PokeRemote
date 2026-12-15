import { browser } from "$app/env";
import * as stylex from "@stylexjs/stylex";
import { STAT_DEFS } from "#lib/pokemon-types.js";
import { clamp } from "#lib/utils.js";
import { lightTheme } from "#lib/styles/themes.js";

const FAV_KEY = "pokeremote:favorites";
const RECENT_KEY = "pokeremote:recent";
const THEME_KEY = "pokeremote:theme";
const TEAM_KEY = "pokeremote:teams";
const QUIZ_KEY = "pokeremote:quiz";

export type FavEntry = {
  id: number;
  name: string;
  image: string;
  types: string[];
};
export type RecentEntry = { id: number; name: string; image: string };
export type ThemeMode = "dark" | "light";

function read<T>(key: string, fallback: T): T {
  if (!browser) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (!browser) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function getFavorites(): FavEntry[] {
  return read<FavEntry[]>(FAV_KEY, []);
}

export function isFavorite(id: number): boolean {
  return getFavorites().some((f) => f.id === id);
}

export function toggleFavorite(entry: FavEntry): FavEntry[] {
  const list = getFavorites();
  const idx = list.findIndex((f) => f.id === entry.id);
  const next =
    idx >= 0
      ? list.filter((f) => f.id !== entry.id)
      : [entry, ...list].slice(0, 48);
  write(FAV_KEY, next);
  return next;
}

export function getRecent(): RecentEntry[] {
  return read<RecentEntry[]>(RECENT_KEY, []);
}

export function pushRecent(entry: RecentEntry): RecentEntry[] {
  const list = getRecent().filter((r) => r.id !== entry.id);
  const next = [entry, ...list].slice(0, 12);
  write(RECENT_KEY, next);
  return next;
}

export function clearRecent(): RecentEntry[] {
  write(RECENT_KEY, []);
  return [];
}

function getStoredTheme(): ThemeMode | null {
  if (!browser) return null;
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

function getSystemTheme(): ThemeMode {
  if (!browser) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function getTheme(): ThemeMode {
  if (!browser) return "dark";
  return getStoredTheme() ?? getSystemTheme();
}

const LIGHT_THEME_CLASSES = (stylex.attrs(lightTheme).class ?? "")
  .split(" ")
  .filter(Boolean);

function applyMode(resolved: ThemeMode, stored: ThemeMode | null) {
  const colorSchemeMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (colorSchemeMeta) {
    colorSchemeMeta.content = stored ?? "light dark";
  }
  const themeColorMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (themeColorMeta) {
    themeColorMeta.content = resolved === "light" ? "#f4f1ea" : "#0e0f12";
  }
  document.documentElement.dataset.theme = resolved;
  for (const cls of LIGHT_THEME_CLASSES) {
    document.documentElement.classList.toggle(cls, resolved === "light");
  }
}

function setTheme(mode: ThemeMode) {
  if (!browser) return;
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {}
  applyTheme();
}

export function applyTheme() {
  if (!browser) return;
  const stored = getStoredTheme();
  const resolved = stored ?? getSystemTheme();
  applyMode(resolved, stored);
}

/** Two-state header toggle: switches away from the current rendered scheme,
 *  and removes the stored override when reverting to the OS preference. */
export function toggleThemePreference(): ThemeMode {
  if (!browser) return "dark";
  const target: ThemeMode = getTheme() === "dark" ? "light" : "dark";
  try {
    if (target === getSystemTheme()) {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, target);
    }
  } catch {}
  applyMode(target, getStoredTheme());
  return target;
}

/** Sync theme across tabs and OS scheme changes without clearing a user pin. */
export function subscribeThemeChanges(
  onChange: (resolved: ThemeMode) => void,
): () => void {
  if (!browser) return () => {};
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  function sync() {
    applyTheme();
    onChange(getTheme());
  }
  function onStorage(e: StorageEvent) {
    if (e.key === THEME_KEY || e.key === null) sync();
  }
  mql.addEventListener("change", sync);
  window.addEventListener("storage", onStorage);
  return () => {
    mql.removeEventListener("change", sync);
    window.removeEventListener("storage", onStorage);
  };
}

const SPRITES_KEY = "pokeremote:sprites";
const RAIL_KEY = "pokeremote:rail";

export function getRailCollapsed(): boolean {
  if (!browser) return false;
  try {
    return localStorage.getItem(RAIL_KEY) === "true";
  } catch {
    return false;
  }
}

export function setRailCollapsed(collapsed: boolean) {
  if (!browser) return;
  try {
    localStorage.setItem(RAIL_KEY, String(collapsed));
  } catch {}
}

export function getSpritesEnabled(): boolean {
  if (!browser) return false;
  try {
    return localStorage.getItem(SPRITES_KEY) === "true";
  } catch {
    return false;
  }
}

export function setSpritesEnabled(enabled: boolean) {
  if (!browser) return;
  try {
    localStorage.setItem(SPRITES_KEY, String(enabled));
  } catch {}
}

export type EvSpread = {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
};

export const EV_STATS: { key: keyof EvSpread; label: string }[] = STAT_DEFS.map(
  (s) => ({ key: s.evKey, label: s.shortLabel }),
);

export function zeroEvs(): EvSpread {
  return { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
}

export function evTotal(evs: EvSpread): number {
  return evs.hp + evs.atk + evs.def + evs.spa + evs.spd + evs.spe;
}

/** "hp/atk/def/spa/spd/spe" display line, e.g. `252/0/4/0/0/252`. */
export function evsLine(evs: EvSpread): string {
  return `${evs.hp}/${evs.atk}/${evs.def}/${evs.spa}/${evs.spd}/${evs.spe}`;
}

/** "hp.atk.def.spa.spd.spe" URL encoding ("0" when all zero). */
export function evsEncode(evs: EvSpread): string {
  const v = EV_STATS.map((s) => evs[s.key]);
  return v.every((x) => x === 0) ? "0" : v.join(".");
}

/** Inverse of `evsEncode`; clamps each stat to 0-252 and rejects totals over 510. */
export function evsDecode(raw: string): EvSpread {
  const v = raw.split(".").map(Number);
  const evs = zeroEvs();
  EV_STATS.forEach((s, i) => {
    evs[s.key] = clamp(v[i] || 0, 0, 252);
  });
  if (evTotal(evs) > 510) return zeroEvs();
  return evs;
}

/** Sets one EV stat, clamped to 252 with a 510 total cap. */
export function setEvValue(
  evs: EvSpread,
  key: keyof EvSpread,
  val: number,
): EvSpread {
  const clamped = clamp(val, 0, 252);
  const otherTotal = evTotal(evs) - evs[key];
  const finalValue = Math.min(clamped, 510 - otherTotal);
  return { ...evs, [key]: Math.max(0, finalValue) };
}

export type SavedTeam = {
  name: string;
  ids: number[];
  names: string[];
  moves: string[][];
  ability: string[];
  nature: string[];
  evs: EvSpread[];
  item: string[];
};

export function getSavedTeams(): SavedTeam[] {
  return read(TEAM_KEY, []).map((t: any) => ({
    name: t.name,
    ids: t.ids ?? [],
    names: t.names ?? [],
    moves: t.moves ?? t.ids?.map(() => []) ?? [],
    ability: t.ability ?? t.ids?.map(() => "") ?? [],
    nature: t.nature ?? t.ids?.map(() => "") ?? [],
    evs:
      t.evs ??
      t.ids?.map(() => ({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 })) ??
      [],
    item: t.item ?? t.ids?.map(() => "") ?? [],
  }));
}

export function saveTeam(
  name: string,
  members: { id: number; name: string }[],
  moves: string[][] = [],
  ability: string[] = [],
  nature: string[] = [],
  evs: EvSpread[] = [],
  item: string[] = [],
) {
  const teams = getSavedTeams().filter((t) => t.name !== name);
  teams.unshift({
    name,
    ids: members.map((m) => m.id),
    names: members.map((m) => m.name),
    moves,
    ability,
    nature,
    evs,
    item,
  });
  write(TEAM_KEY, teams.slice(0, 12));
  return teams;
}

export function deleteSavedTeam(name: string): SavedTeam[] {
  const teams = getSavedTeams().filter((t) => t.name !== name);
  write(TEAM_KEY, teams);
  return teams;
}

/** Restore a previous list of saved teams (used to undo a delete). */
export function replaceSavedTeams(teams: SavedTeam[]): SavedTeam[] {
  write(TEAM_KEY, teams.slice(0, 12));
  return getSavedTeams();
}

export type QuizStats = {
  best: number;
  correct: number;
  rounds: number;
};

export function getQuizStats(): QuizStats {
  return read<QuizStats>(QUIZ_KEY, { best: 0, correct: 0, rounds: 0 });
}

export function saveQuizStats(stats: QuizStats) {
  write(QUIZ_KEY, stats);
}

const DAILY_QUIZ_KEY = "pokeremote:daily-quiz";

export type DailyQuizState = {
  date: string;
  results: ("correct" | "wrong")[];
  index: number;
  completed: boolean;
};

export function getDailyQuizState(date: string): DailyQuizState {
  const saved = read<DailyQuizState | null>(DAILY_QUIZ_KEY, null);
  if (saved && saved.date === date) return saved;
  return { date, results: [], index: 0, completed: false };
}

export function saveDailyQuizState(state: DailyQuizState) {
  write(DAILY_QUIZ_KEY, state);
}

/** Export user-created data (favorites, saved teams, quiz stats, preferences) as JSON. */
export function exportUserData(): string {
  return JSON.stringify(
    {
      app: "PokeRemote",
      version: 1,
      exportedAt: new Date().toISOString(),
      favorites: getFavorites(),
      teams: getSavedTeams(),
      quiz: getQuizStats(),
      theme: getTheme(),
      sprites: getSpritesEnabled(),
    },
    null,
    2,
  );
}

/** Restore user-created data from an exported JSON backup. */
export function importUserData(raw: string): {
  ok: boolean;
  error?: string;
  summary?: string;
} {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") {
      return { ok: false, error: "Invalid JSON backup file." };
    }
    let favCount = 0;
    let teamCount = 0;
    if (Array.isArray(data.favorites)) {
      const valid = data.favorites
        .filter(
          (f: any) =>
            f && typeof f.id === "number" && typeof f.name === "string",
        )
        .slice(0, 48);
      write(FAV_KEY, valid);
      favCount = valid.length;
    }
    if (Array.isArray(data.teams)) {
      const valid = data.teams
        .filter(
          (t: any) => t && typeof t.name === "string" && Array.isArray(t.names),
        )
        .slice(0, 12);
      write(TEAM_KEY, valid);
      teamCount = valid.length;
    }
    if (data.quiz && typeof data.quiz.rounds === "number") {
      saveQuizStats({
        best: Number(data.quiz.best) || 0,
        correct: Number(data.quiz.correct) || 0,
        rounds: Number(data.quiz.rounds) || 0,
      });
    }
    if (data.theme === "light" || data.theme === "dark") {
      setTheme(data.theme);
    }
    if (typeof data.sprites === "boolean") {
      setSpritesEnabled(data.sprites);
    }
    return {
      ok: true,
      summary: `Restored ${favCount} favorites and ${teamCount} teams.`,
    };
  } catch {
    return { ok: false, error: "Could not parse backup JSON." };
  }
}
