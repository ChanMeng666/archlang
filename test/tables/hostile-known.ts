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

/** The card that owns every finding registered so far: the fixes are its work, not this table's. */
const CARD = "RM9.590";

export interface Known {
  /** The readers it shows in: an exact name, or every reader whose name starts with a prefix ending in `*`. */
  readonly readers: readonly string[];
  readonly law: Law;
  /** The rows, or `all` for every hand-written and scaled row of the table. */
  readonly rows: readonly string[] | "all";
  /** The roadmap card that will fix it. A finding nobody owns is not registered: it is reported. */
  readonly card: string;
  /**
   * Words the finding's own message must hold. A row excuses this failure and no other: a reader
   * that starts to throw something else on the same row is a new finding.
   */
  readonly says: string;
  /** What goes wrong and where the cause is. */
  readonly why: string;
}

export const KNOWN: readonly Known[] = [
  {
    readers: ["compile", "toScene", "toDxf"],
    law: "moved-across",
    rows: "all",
    card: CARD,
    says: " became ",
    why: "the wall fabric's outline starts at another vertex and runs the other way after a move that changes how many digits a wall face's coordinate has (99900 against 100100): `chainLoops`, `canonicalRotation` and `finishLoops` in `src/geometry/joinery.ts` order the vertex keys as text. The drawn shape is the same and the bytes are not. Left as it is by decision: the picture is the same, and re-pinning 2,167 rows for the order of points would hide a real change among them. These readers are not excused from the move: they are held to the same law with every list sorted (`reorderViolations`), and a failure of that is a finding of its own. The CLI and MCP suites do not run this move (`noAcross`): they print what these three return.",
  },
];

/** Row claims (`RowClaim` in `hostile-inputs.ts`) that do not hold today: `row` and the claim's name, with the card and the cause. */
export const KNOWN_CLAIMS: readonly { row: string; claim: string; card: string; why: string }[] = [
  {
    row: "enclosed-courtyard",
    claim: "the door into the walled yard is not an entrance: nobody can reach the yard from outside",
    card: CARD,
    why: "`describe().access` calls any door with a room on one side and no room on the other an entrance, so a door into a yard the building encloses reads `between: [exterior, n]` and leads the caption (`entrances via yard, front`), while `lint()` reports the same yard as walled floor in no room (`W_FLOOR_UNASSIGNED`). Telling an enclosed yard from the outside is a design decision about what `exterior` means; it is not this table's to make.",
  },
];

/** Is this claim listed as broken? */
export const claimKnown = (row: string, claim: string): boolean =>
  KNOWN_CLAIMS.some((k) => k.row === row && k.claim === claim);

const ALL_ROWS: readonly string[] = [...HOSTILE.map((r) => r.name), ...SCALED.map((r) => `${r.name}×${r.sizes[1]}`)];

/** The known finding keys among the given reader names, each with the row that registers it. */
export function knownKeys(readers: readonly string[]): Map<string, Known> {
  const out = new Map<string, Known>();
  for (const k of KNOWN)
    for (const reader of readers) {
      const hit = k.readers.some((p) => (p.endsWith("*") ? reader.startsWith(p.slice(0, -1)) : reader === p));
      if (!hit) continue;
      for (const row of k.rows === "all" ? ALL_ROWS : k.rows) out.set(`${reader} | ${row} | ${k.law}`, k);
    }
  return out;
}

const matches = (pattern: string, reader: string): boolean =>
  pattern.endsWith("*") ? reader.startsWith(pattern.slice(0, -1)) : reader === pattern;

/** The readers whose {@link ACROSS} result is compared with every list sorted, beside the strict law they are known to break. */
export const reorders = (reader: string): boolean =>
  KNOWN.some((k) => k.law === "moved-across" && k.readers.some((p) => matches(p, reader)));

/**
 * Reader names the known list gives that no reader has: a renamed or removed reader would
 * otherwise leave its row behind, excusing nothing and looking like cover. `mine` picks the
 * patterns one suite answers for (the MCP readers exist only beside the server).
 */
export function staleKnown(readers: readonly string[], mine: (pattern: string) => boolean): string[] {
  return KNOWN.flatMap((k) => k.readers)
    .filter(mine)
    .filter((p) => !readers.some((r) => matches(p, r)));
}
