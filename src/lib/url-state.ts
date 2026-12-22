import { goto } from "$app/navigation";
import { navigating, page } from "$app/state";
import { resolve } from "$app/paths";
import { getPokemonDetail } from "#lib/api.js";
import { formatName, type PokemonDetail } from "#lib/pokemon-types.js";

/** Shared query-param sync + clear behavior for tool pages. */
export function pageUrlSync(
  path: "/" | "/matchup" | "/reference" | "/team-builder" | "/type-chart",
) {
  const base = resolve(path);
  /** Matches the key the layout writes under `pageState:${pathname}` (base-aware). */
  const clearPageState = () => {
    localStorage.removeItem(`pageState:${page.url.pathname}`);
  };
  return {
    push(params: URLSearchParams) {
      const q = params.toString();
      // A query-less URL is the canonical "nothing selected" state. Clear the
      // saved pageState first so the layout's afterNavigate restore does not
      // resurrect the previous selection (e.g. removing the last team member).
      if (!q) clearPageState();
      goto(q ? `${base}?${q}` : base, {
        replace: true,
        reset: false,
      });
    },
    /**
     * Push the given params, preserving any other current query params.
     * Keys in `deleteKeys` are removed from the merged result.
     */
    pushMerged(params: URLSearchParams, deleteKeys: string[] = []) {
      // Prefer the target of an in-flight navigation so two query updates in
      // quick succession merge instead of clobbering each other - but only
      // when that navigation targets the current page, never a nav away.
      const pendingSearch =
        navigating?.to?.url.pathname === page.url.pathname
          ? navigating.to.url.search
          : null;
      const merged = new URLSearchParams(
        pendingSearch ?? window.location.search,
      );
      for (const key of deleteKeys) merged.delete(key);
      for (const [key, value] of params) merged.set(key, value);
      this.push(merged);
    },
    clear() {
      clearPageState();
      goto(base, { replace: true });
    },
    clearPageState,
  };
}

/**
 * Standard "select a Pokémon slot" flow: sets loading, fetches the detail,
 * drops stale responses via a lazy `isCurrent` check, then applies.
 * Failures surface through `onError` so pages can show feedback instead of
 * silently stopping the spinner.
 */
export async function selectPokemonSlot(
  name: string,
  opts: {
    /** Read live state after the await; return false when superseded. */
    isCurrent?: () => boolean;
    setLoading: (loading: boolean) => void;
    apply: (pokemon: PokemonDetail) => void | Promise<void>;
    onError?: (message: string) => void;
  },
) {
  const current = () => opts.isCurrent?.() !== false;
  opts.setLoading(true);
  try {
    const pokemon = await getPokemonDetail(name);
    if (!current()) return;
    await opts.apply(pokemon);
  } catch (e) {
    if (!current()) return;
    // A failed load leaves the slot empty; tell the page so the user gets
    // feedback (and a path to retry) instead of a silent spinner stop. A
    // missing species should prompt a spelling check, not a connection retry.
    const notFound = e instanceof Error && /not found/i.test(e.message);
    opts.onError?.(
      notFound
        ? `Couldn't find ${formatName(name)} - check the spelling and try again.`
        : `Couldn't load ${formatName(name)} - check your connection and try again.`,
    );
  } finally {
    if (current()) opts.setLoading(false);
  }
}
