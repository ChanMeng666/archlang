/**
 * The laws of the hostile-input table that are broken today, each with its cause (card RM9.580).
 *
 * A finding here is a defect that is registered, not accepted: the suites fail when a reader breaks
 * a law that is not listed, and fail again when a listed finding stops happening, so a fix has to
 * delete its row. Never add a row to turn a suite green without writing the cause; a new finding
 * goes to the card's owner first.
 */

import { BAD, HOSTILE, SCALED } from "./hostile-inputs.js";
import type { Law } from "../helpers/hostile-laws.js";

/** The card that owns every finding registered so far: the fixes are its work, not this table's. */
const CARD = "RM9.590";

/** The card that will write the `egress` fact out in linear size, before the release that first ships it. */
const EGRESS_CARD = "RM9.593";
const EGRESS_WHY =
  'each room of `describe --facts egress` lists everything on its way out: a room n doors deep names all n of them in `must_pass`, and again in its one route, so a chain of n rooms prints about n² items (docs/analysis.md says so). It is bounded: every item costs one step per character before it is made, and past `MAX_EVAL_STEPS` the fact is `omitted: "budget"` (a chain of 100 rooms fits, 400 do not).';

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

/** The sources that cannot be drawn and that every reader is run over. */
const LIGHT_BAD: readonly string[] = BAD.filter((b) => !b.heavy).map((b) => b.name);

export const KNOWN: readonly Known[] = [
  {
    readers: ["compile", "toScene", "toDxf"],
    law: "moved-across",
    rows: "all",
    card: CARD,
    says: " became ",
    why: "the wall fabric's outline starts at another vertex and runs the other way after a move that changes how many digits a wall face's coordinate has (99900 against 100100): `chainLoops` in `src/geometry/joinery.ts` picks the start by sorting the vertex keys as text. The drawn shape is the same and the bytes are not. Changing the order moves every SVG pin, so it is not this table's to change. These readers are not excused from the move: they are held to the same law with every list sorted (`reorderViolations`), and a failure of that is a finding of its own. The CLI and MCP suites do not run this move (`noAcross`): they print what these three return.",
  },
  {
    readers: ["cli lint --profile=accessibility-advisory", "cli validate --profile=accessibility-advisory"],
    law: "echoes",
    rows: ["long-argument"],
    card: CARD,
    says: "more bytes of text: over 8 copies of it",
    why: "the accessibility profile's route warnings each quote the room's label in full, in the message, the hints and the fix text: a 60 thousand character label comes back more than 8 times (77 kB of output for 9.1 kB more label). The MCP tools shorten a quoted name (`echoName`); `lint()` does not. Shortening names inside diagnostics changes pinned message text, so it is not this table's to change.",
  },
  {
    readers: ["toIso"],
    law: "throws",
    rows: LIGHT_BAD,
    card: CARD,
    says: "threw TypeError: Cannot read properties of undefined (reading 'themeBase')",
    why: "`toIso([])` throws `TypeError: Cannot read properties of undefined (reading 'themeBase')`: a source that cannot be drawn resolves to no storey, and the function reads the first one without looking. `compile(…, { view })` checks first, so the CLI and the MCP tools never get here; a caller of the exported function does.",
  },
  {
    readers: ["takeoffCsv"],
    law: "throws",
    rows: LIGHT_BAD,
    card: CARD,
    says: "threw TypeError: Cannot read properties of undefined (reading 'rooms')",
    why: "`takeoffCsv(takeoffSummary(source))` throws `TypeError: Cannot read properties of undefined (reading 'rooms')` when the source cannot be drawn: `takeoffSummary` then returns a summary with no `quantities`, which its type allows, and `takeoffCsv` reads them without looking. The CLI checks for errors first; a caller of the two exported functions does not have to.",
  },
  {
    readers: ["describe facts=egress"],
    law: "grows",
    rows: ["long-chain", "ring"],
    card: EGRESS_CARD,
    says: "bytes as the plan doubled three times",
    why: `${EGRESS_WHY} On the ring \`must_pass\` stays short and the route alone grows; it is not a copy of \`must_pass\` there, since it names the rooms on the shorter way round, so it cannot simply be left out.`,
  },
  {
    readers: ["describe facts=all"],
    law: "grows",
    rows: ["long-chain"],
    card: EGRESS_CARD,
    says: "bytes as the plan doubled three times",
    why: `\`egress\` is one of the facts asked for: ${EGRESS_WHY} On the ring the other facts are most of the output, and the law does not see it.`,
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
