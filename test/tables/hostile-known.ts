/**
 * The laws of the hostile-input table that are broken today, each with its cause (card RM9.580).
 *
 * A finding here is a defect that is registered, not accepted: the suites fail when a reader breaks
 * a law that is not listed, and fail again when a listed finding stops happening, so a fix has to
 * delete its row. Never add a row to turn a suite green without writing the cause; a new finding
 * goes to the card's owner first.
 */

import { HOSTILE, SCALED } from "./hostile-inputs.js";
import type { Law } from "../helpers/hostile-laws.js";

export interface Known {
  /** The readers it shows in: an exact name, or every reader whose name starts with a prefix ending in `*`. */
  readonly readers: readonly string[];
  readonly law: Law;
  /** The rows, or `all` for every hand-written and scaled row of the table. */
  readonly rows: readonly string[] | "all";
  /** What goes wrong and where the cause is. */
  readonly why: string;
}

export const KNOWN: readonly Known[] = [
  {
    readers: ["compile", "toScene", "toDxf"],
    law: "moved-across",
    rows: "all",
    why: "the wall fabric's outline starts at another vertex and runs the other way after a move that changes how many digits a wall face's coordinate has (99900 against 100100): `chainLoops` in `src/geometry/joinery.ts` picks the start by sorting the vertex keys as text. The drawn shape is the same and the bytes are not. Changing the order moves every SVG pin, so it is not this card's to change. The CLI and MCP suites do not run this move (`noAcross`): they print what these three return.",
  },
  {
    readers: ["cli lint --profile=accessibility-advisory", "cli validate --profile=accessibility-advisory"],
    law: "echoes",
    rows: ["long-argument"],
    why: "the accessibility profile's route warnings each quote the room's label in full, in the message, the hints and the fix text: a 60 thousand character label comes back more than 8 times (77 kB of output for 9.1 kB more label). The MCP tools shorten a quoted name (`echoName`); `lint()` does not. Shortening names inside diagnostics changes pinned message text, so it is not this card's to change.",
  },
];

/** Row claims (`RowClaim` in `hostile-inputs.ts`) that do not hold today: `row` and the claim's name, with the cause. */
export const KNOWN_CLAIMS: readonly { row: string; claim: string; why: string }[] = [
  {
    row: "enclosed-courtyard",
    claim: "the door into the walled yard is not an entrance: nobody can reach the yard from outside",
    why: "`describe().access` calls any door with a room on one side and no room on the other an entrance, so a door into a yard the building encloses reads `between: [exterior, n]` and leads the caption (`entrances via yard, front`), while `lint()` reports the same yard as walled floor in no room (`W_FLOOR_UNASSIGNED`). Telling an enclosed yard from the outside is a design decision about what `exterior` means; it is not this card's to make.",
  },
];

/** Is this claim listed as broken? */
export const claimKnown = (row: string, claim: string): boolean =>
  KNOWN_CLAIMS.some((k) => k.row === row && k.claim === claim);

const ALL_ROWS: readonly string[] = [...HOSTILE.map((r) => r.name), ...SCALED.map((r) => `${r.name}×${r.sizes[1]}`)];

/** The known finding keys among the given reader names, each with its cause. */
export function knownKeys(readers: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const k of KNOWN)
    for (const reader of readers) {
      const hit = k.readers.some((p) => (p.endsWith("*") ? reader.startsWith(p.slice(0, -1)) : reader === p));
      if (!hit) continue;
      for (const row of k.rows === "all" ? ALL_ROWS : k.rows) out.set(`${reader} | ${row} | ${k.law}`, k.why);
    }
  return out;
}
