import { evsDecode, evsEncode, evTotal, type EvSpread } from "#lib/storage.js";

/** The defender EV grid only exposes HP / Def / SpD / Spe. */
export function normalizeDefEvs(evs: EvSpread): EvSpread {
  return { ...evs, atk: 0, spa: 0 };
}

/**
 * Swap attacker/defender-specific calc query params and drop params that
 * cannot be carried across (move, attacker item, defender item). Mirrors the
 * local state swap in DamageCalcPanel.swapSides so both swap paths agree.
 */
export function swapCalcParams(params: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(params);
  out.delete("move");
  out.delete("it");
  out.delete("dt");

  const swap = (aKey: string, bKey: string) => {
    const aVal = out.get(aKey) ?? "";
    const bVal = out.get(bKey) ?? "";
    out.delete(aKey);
    out.delete(bKey);
    if (bVal) out.set(aKey, bVal);
    if (aVal) out.set(bKey, aVal);
  };

  swap("al", "dl");
  swap("n", "dn");
  swap("ai", "di");
  swap("asg", "dsg");

  const aeRaw = out.get("ae") ?? "";
  const deRaw = out.get("de") ?? "";
  out.delete("ae");
  out.delete("de");
  if (deRaw) {
    const attEvs = normalizeDefEvs(evsDecode(deRaw));
    if (evTotal(attEvs) > 0) out.set("ae", evsEncode(attEvs));
  }
  if (aeRaw) {
    const defEvs = normalizeDefEvs(evsDecode(aeRaw));
    if (evTotal(defEvs) > 0) out.set("de", evsEncode(defEvs));
  }

  return out;
}
