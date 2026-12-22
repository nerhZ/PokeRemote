const ART_TRANSITION_KEY = "pokeremote:art-transition";

interface ArmedTransition {
  id: number;
  name: string;
}

let armedForNextNavigation = false;
let awaitingReady = false;
let ready = false;
let readyResolver: (() => void) | null = null;
let readinessTimer: ReturnType<typeof setTimeout> | undefined;
let transitionGeneration = 0;

function clearReadinessTimer() {
  if (readinessTimer !== undefined) {
    clearTimeout(readinessTimer);
    readinessTimer = undefined;
  }
}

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
 * detail page can adopt the matching `view-transition-name` on its immediate
 * loading placeholder, before any network request finishes.
 */
export function armPokemonTransition(id: number, name: string): boolean {
  if (!canAnimatePokemonTransition()) return false;
  try {
    sessionStorage.setItem(
      ART_TRANSITION_KEY,
      JSON.stringify({ id, name } satisfies ArmedTransition),
    );
  } catch {
    return false;
  }
  clearReadinessTimer();
  transitionGeneration++;
  readyResolver = null;
  armedForNextNavigation = true;
  awaitingReady = true;
  ready = false;
  return true;
}

export function viewTransitionNameForPokemon(id: number): string {
  return `poke-art-${id}`;
}

/** Whether the next navigation was armed by a card click and has not claimed it yet. */
export function isPokemonTransitionArmed(): boolean {
  return armedForNextNavigation;
}

/**
 * Claim the armed transition for this detail route and return its Pokémon id.
 * Only matches when a card click armed the navigation and the route name
 * matches, so stale sessionStorage cannot affect a normal page load.
 */
export function takePokemonTransition(name: string): number | null {
  if (!armedForNextNavigation) return null;
  armedForNextNavigation = false;
  try {
    const raw = sessionStorage.getItem(ART_TRANSITION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ArmedTransition> | null;
    if (parsed && parsed.name === name && typeof parsed.id === "number") {
      sessionStorage.removeItem(ART_TRANSITION_KEY);
      return parsed.id;
    }
  } catch {
    try {
      sessionStorage.removeItem(ART_TRANSITION_KEY);
    } catch {}
  }
  return null;
}

/**
 * Wait (bounded) for the detail page to flush its loading placeholder, so the
 * new view-transition snapshot contains the matching artwork slot instead of
 * the previous page. Never waits on network data.
 */
export function waitForPokemonTransitionReady(timeoutMs = 600): Promise<void> {
  if (!awaitingReady || ready) return Promise.resolve();
  const generation = transitionGeneration;
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearReadinessTimer();
      if (readyResolver === finish) readyResolver = null;
      resolve();
    };
    readyResolver = finish;
    clearReadinessTimer();
    readinessTimer = setTimeout(() => {
      if (generation === transitionGeneration) awaitingReady = false;
      finish();
    }, timeoutMs);
  });
}

export function signalPokemonTransitionReady() {
  ready = true;
  awaitingReady = false;
  readyResolver?.();
}

export function clearPokemonTransition() {
  clearReadinessTimer();
  transitionGeneration++;
  const finish = readyResolver;
  armedForNextNavigation = false;
  awaitingReady = false;
  ready = false;
  readyResolver = null;
  try {
    sessionStorage.removeItem(ART_TRANSITION_KEY);
  } catch {}
  finish?.();
}
