import { browser } from "$app/env";
import { ALL_TYPES, computeTypeEffectiveness } from "#lib/pokemon-types.js";
import { toast } from "#lib/toast.svelte.js";

const DOCK_KEY = "pokeremote:team-dock";

export interface DockMember {
  id: number;
  name: string;
  types: string[];
}

function loadInitial(): DockMember[] {
  if (!browser) return [];
  try {
    const raw = localStorage.getItem(DOCK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m: any) =>
          m &&
          typeof m.id === "number" &&
          typeof m.name === "string" &&
          Array.isArray(m.types),
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

function persist(list: DockMember[]) {
  if (!browser) return;
  try {
    localStorage.setItem(DOCK_KEY, JSON.stringify(list));
  } catch {}
}

function isDesktop(): boolean {
  return (
    typeof window === "undefined" ||
    window.matchMedia("(min-width: 64rem)").matches
  );
}

let members = $state<DockMember[]>(loadInitial());
// On phones the tray starts as a compact pill so it never covers the grid.
let collapsed = $state(!isDesktop());

const sharedWeaknesses = $derived.by(() => {
  if (members.length < 2) return [];
  const score: Record<string, number> = {};
  for (const t of ALL_TYPES) score[t] = 0;
  for (const m of members) {
    const e = computeTypeEffectiveness(m.types);
    for (const t of e.two_x_weak) score[t] += 1;
    for (const t of e.four_x_weak) score[t] += 2;
    for (const t of e.half_resist) score[t] -= 1;
    for (const t of e.quarter_resist) score[t] -= 2;
    for (const t of e.immune) score[t] = -99;
  }
  return ALL_TYPES.filter((t) => score[t] >= 2).slice(0, 4);
});

export const teamDock = {
  get members(): DockMember[] {
    return members;
  },
  get collapsed(): boolean {
    return collapsed;
  },
  set collapsed(v: boolean) {
    collapsed = v;
  },
  get sharedWeaknesses(): string[] {
    return sharedWeaknesses;
  },
  has(id: number): boolean {
    return members.some((m) => m.id === id);
  },
  toggle(entry: DockMember) {
    if (members.some((m) => m.id === entry.id)) {
      const next = members.filter((m) => m.id !== entry.id);
      members = next;
      persist(next);
    } else if (members.length < 6) {
      const next = [...members, entry];
      members = next;
      if (isDesktop()) collapsed = false;
      persist(next);
    } else {
      toast.show("Team tray is full (6/6). Remove a Pokémon first.");
    }
  },
  remove(id: number) {
    const next = members.filter((m) => m.id !== id);
    members = next;
    persist(next);
  },
  /** Replace the whole working team (used when Team Builder edits the roster). */
  replace(next: DockMember[]) {
    const copy = next.slice(0, 6).map((m) => ({
      id: m.id,
      name: m.name,
      types: [...m.types],
    }));
    members = copy;
    persist(copy);
  },
  clear() {
    const next: DockMember[] = [];
    members = next;
    persist(next);
  },
};
