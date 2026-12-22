import {
  evsDecode,
  evsEncode,
  evTotal,
  zeroEvs,
  type EvSpread,
} from "#lib/storage.js";

export type TeamSet = {
  moves: string[];
  ability: string;
  nature: string;
  evs: EvSpread;
  item: string;
};

export function initSet(): TeamSet {
  return {
    moves: ["", "", "", ""],
    ability: "",
    nature: "",
    evs: zeroEvs(),
    item: "",
  };
}

export function padMoves(moves: string[]): string[] {
  const padded = moves.slice(0, 4);
  while (padded.length < 4) padded.push("");
  return padded;
}

/** Encode the first `count` sets for the `s` query parameter. */
export function encodeSets(sets: TeamSet[], count = sets.length): string {
  return sets
    .slice(0, count)
    .map((s) => {
      const parts = [
        s.moves.join("|"),
        s.ability || "_",
        s.nature || "_",
        evsEncode(s.evs),
      ];
      if (s.item) parts.push(s.item);
      return parts.join("~");
    })
    .join(",");
}

export function decodeSets(raw: string): TeamSet[] {
  const parts = raw.split(",");
  const decoded: TeamSet[] = [];
  for (const part of parts) {
    const [movesRaw, ability, nature, evsRaw, item] = part.split("~");
    decoded.push({
      moves: padMoves((movesRaw || "").split("|").slice(0, 4)),
      ability: !ability || ability === "_" ? "" : ability,
      nature: !nature || nature === "_" ? "" : nature,
      evs: evsDecode(evsRaw || "0"),
      item: !item || item === "_" ? "" : item,
    });
  }
  return decoded;
}

/** Does a single set carry any user-chosen content? */
export function setHasContent(s: TeamSet | undefined): boolean {
  return (
    !!s &&
    (s.moves.some((m) => m) ||
      !!s.ability ||
      !!s.nature ||
      !!s.item ||
      evTotal(s.evs) > 0)
  );
}
