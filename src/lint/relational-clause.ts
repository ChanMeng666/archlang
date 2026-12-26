/**
 * The `between` or `on <room>.<edge>` clause that puts an opening at a point: what a lint hint
 * quotes. Apart from `src/opening-relation.ts` (card RM9.500), which resolves the
 * relation and which every compile loads.
 */

import type { Point } from "../ast.js";
import { resolvedFarEdges } from "../decimal-reading.js";
import type { OpeningRelation } from "../ir.js";
import type { RoomDatums } from "../room-datums.js";
import { COMPASS_DATUM_ALIASES, splitDatum } from "../room-datums.js";
import {
  type EdgeLine,
  extremeRuns,
  rectilinear,
  ringParts,
  sharedRuns,
  type SideWord,
  type TileRoom,
} from "../room-tiling.js";
import { rectOf, type Run, sharedRun, type OnRun, relationText, legalText } from "../opening-relation.js";
import { standsOn } from "./stands-on.js";

/**
 * The relational clause that puts an opening's centre at `centre` (a plan point on its run):
 * `between a and b at 600 from start`, `on r.top at 1200 from start`. What a lint hint quotes
 * for a relational opening, so it never names the internal id of a derived host (ADR 0028
 * §3). Read from the rooms the relation names (rectangles and rectilinear rings in plan
 * coordinates, as lint holds them); `undefined` when they no longer give a run. Of a pair with
 * several runs it reads the one `centre` stands on, and the edge the author wrote keeps picking it.
 */
export function relationalClause(
  r: OpeningRelation,
  rooms: ReadonlyArray<{ id: string; at: Point; size: { w: number; h: number }; poly?: readonly Point[] }>,
  centre: Point,
): string | undefined {
  const lines = (id: string): RoomDatums | undefined => {
    const room = rooms.find((x) => x.id === id);
    if (!room || room.poly) return undefined;
    const { x, y } = room.at;
    const { w, h } = room.size;
    const far = resolvedFarEdges(room);
    return { top: y, bottom: far.y, left: x, right: far.x, cx: x + w / 2, cy: y + h / 2 };
  };
  const tile = (id: string): TileRoom | undefined => {
    const l = lines(id);
    if (l) return { id, rect: rectOf(l) };
    const ring = rooms.find((x) => x.id === id)?.poly;
    const parts = ring ? ringParts(ring) : undefined;
    return parts ? { id, parts } : undefined;
  };
  const edgeLine = (datum: string): EdgeLine | undefined => {
    const d = splitDatum(datum);
    const word = d ? (COMPASS_DATUM_ALIASES[d.word] ?? d.word) : undefined;
    if (!d || !word || word === "cx" || word === "cy") return undefined;
    const side = word as SideWord;
    const l = lines(d.room);
    if (l) {
      const vertical = side === "left" || side === "right";
      return { vertical, c: l[side], lo: vertical ? l.top : l.left, hi: vertical ? l.bottom : l.right };
    }
    const ring = rooms.find((x) => x.id === d.room)?.poly;
    const runs = ring && rectilinear(ring) ? extremeRuns(ring, side) : [];
    return runs.length === 1 ? runs[0] : undefined;
  };
  let run: Run | undefined;
  if (r.between) {
    const a = lines(r.between[0]);
    const b = lines(r.between[1]);
    if (a && b) run = sharedRun(a, b);
    else {
      const [ta, tb] = [tile(r.between[0]), tile(r.between[1])];
      const got = ta && tb ? sharedRuns(ta, tb) : undefined;
      if (got?.ok) run = got.runs.find((u) => standsOn(centre, u));
    }
  } else if (r.edge) {
    const e = edgeLine(r.edge);
    if (e) run = { vertical: e.vertical, c: e.c, r0: e.lo, r1: e.hi };
  }
  if (!run) return undefined;
  const t = run.vertical ? centre.y : centre.x;
  // Keep the anchor the author wrote (`from end`, `from <room>.<edge>` at an end of the run),
  // as E_OPENING_NIB's hint does; `center`, an axis or no position read from the start.
  const from = /\bfrom\s+(\S+)$/.exec(r.at ?? "")?.[1];
  const datum = from !== undefined && from !== "start" && from !== "end" ? edgeLine(from) : undefined;
  const meets = datum !== undefined && datum.vertical !== run.vertical;
  let anchor: OnRun["anchor"] = { end: "r0", word: "start" };
  if (from === "end") anchor = { end: "r1", word: "end" };
  else if (meets && datum.c === run.r0) anchor = { end: "r0", word: from! };
  else if (meets && datum.c === run.r1) anchor = { end: "r1", word: from! };
  return `${relationText({ ...r, at: undefined })} at ${legalText(anchor, t, run)}`;
}
