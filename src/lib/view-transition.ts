const ART_TRANSITION_KEY = "pokeremote:art-transition";

let pendingTransition = false;
let readyResolver: (() => void) | null = null;

/** True when the browser can run a same-document view transition and motion is allowed. */
function canAnimatePokemonTransition(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Remember that the next navigation is opening this Pokémon from a card so the
 * detail hero can adopt the matching `view-transition-name`.
 */
export function armPokemonTransition(id: number): boolean {
  if (!canAnimatePokemonTransition()) return false;
  try {
    sessionStorage.setItem(ART_TRANSITION_KEY, String(id));
  } catch {
    return false;
  }
  pendingTransition = true;
  return true;
}

export function viewTransitionNameForPokemon(id: number): string {
  return `poke-art-${id}`;
}

export function consumePokemonTransition(id: number): boolean {
  try {
    if (sessionStorage.getItem(ART_TRANSITION_KEY) === String(id)) {
      sessionStorage.removeItem(ART_TRANSITION_KEY);
      return true;
    }
  } catch {}
  return false;
}

/**
 * Wait (bounded) until the detail page has rendered the shared artwork, so the
 * new view-transition snapshot contains the hero instead of the skeleton.
 */
export function waitForPokemonTransitionReady(timeoutMs = 1200): Promise<void> {
  if (!pendingTransition) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      readyResolver = null;
      resolve();
    };
    readyResolver = finish;
    setTimeout(finish, timeoutMs);
  });
}

export function signalPokemonTransitionReady() {
  pendingTransition = false;
  readyResolver?.();
}

export function clearPokemonTransition() {
  pendingTransition = false;
  readyResolver = null;
  try {
    sessionStorage.removeItem(ART_TRANSITION_KEY);
  } catch {}
}
