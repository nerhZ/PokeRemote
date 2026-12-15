import { goto } from "$app/navigation";
import { page } from "$app/state";
import { resolve } from "$app/paths";
import { getRandomPokemon } from "#lib/api.js";
import { TOTAL_SPECIES } from "#lib/pokemon-types.js";

const BACK_LABELS: Record<string, string> = {
  "/": "Pokédex",
  "/team-builder": "Team Builder",
  "/matchup": "Compare & Calc",
  "/compare": "Compare",
  "/rankings": "Rankings",
  "/damage-calc": "Damage Calc",
  "/reference": "Moves, Abilities & Items",
  "/items": "Items",
  "/abilities": "Abilities",
  "/moves": "Moves",
  "/type-chart": "Type Chart",
  "/quiz": "Quiz",
};

function backLabel(url: string | null): string {
  if (!url) return "Pokédex";
  const path = url.split("?")[0];
  return BACK_LABELS[path] ?? "Back";
}

/** Fallback path when the random Pokémon API call fails. */
function randomFallbackPath(): `pokemon/${number}` {
  return `pokemon/${Math.floor(Math.random() * TOTAL_SPECIES) + 1}`;
}

/** Back-navigation target and label resolved from the stored previous route. */
export function backTarget(raw: string | null): { url: string; label: string } {
  if (!raw) return { url: resolve("/"), label: "Pokédex" };
  const base = resolve("/");
  return {
    url: base === "/" ? raw : base.slice(0, -1) + raw,
    label: backLabel(raw),
  };
}

/** Whether the current route matches the given resolved path. */
export function isActive(path: string): boolean {
  if (path === resolve("/")) return page.url.pathname === path;
  return page.url.pathname.startsWith(path);
}

/** Navigate to a random Pokémon, falling back to a random species id. */
export async function gotoRandomPokemon() {
  try {
    const r = await getRandomPokemon();
    goto(resolve(`pokemon/${r.name}`));
  } catch {
    goto(resolve(randomFallbackPath()));
  }
}
