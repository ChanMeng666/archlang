/**
 * The derivation behind `walls from rooms` (ADR 0028 §3, plan decision D5): one group's
 * rectangular and rectilinear rooms in, its exterior ring(s) and its partitions out, or a refusal
 * naming the rooms at fault. Pure: no diagnostics, no ids beyond the internal names, no `RWall`
 * (the element module `src/elements/walls-from-rooms.ts` builds those).
 *
 * A rectilinear polygon is rectangles of one owner ({@link ringParts}): every interval below
 * belongs to a room, not to a rectangle, and an edge with one room on both sides is no wall. So
 * runs and boundary pieces merge across a seam, what is derived depends on the ring and not on
 * how it was cut, and a pair of rooms may share several runs.
 *
 * The pairwise wall forms (ADR 0028 §4) reuse steps 1–5 through {@link sweepRooms} and
 * {@link linkRings}: `wall … between` is one pair's shared run ({@link deriveBetween}) and
 * `wall … around` the outer ring of a listed set with no hole ({@link deriveAround}).
 *
 * Every decision is exact on the resolved coordinates; there is no tolerance anywhere
 * (`===`/`<` only). The work is charged to the evaluator's step meter (`MAX_EVAL_STEPS`)
 * BEFORE it is done or allocated, so any input returns within the budget.
 *
 * ## The algorithm
 *
 * 1. A `circle` room, or a `polygon` room with a slanted edge, refuses
 *    (`E_ROOM_NOT_RECTANGLE`); nothing else is decided around it (it has no edge lines).
 * 2. Overlap: a sweep over the rooms sorted by left edge, comparing each room with the rooms
 *    still open at its left edge (`E_ROOMS_OVERLAP`, every pair named). The rest of the
 *    algorithm relies on the rooms being interior-disjoint, so an overlap stops here.
 * 3. Every room edge lies on one line (`x = c` or `y = c`) with the room on one side of it.
 *    One sort of the edges per axis groups them by line; on each line a merge of the two
 *    sides' intervals (each side's intervals are disjoint, because the rooms are) yields:
 *    the runs where both sides hold a room (a shared run: one PARTITION between that pair),
 *    and the runs where one side only does (a BOUNDARY piece, oriented so the floor is on
 *    its right on the page: top edges run `+x`, right edges `+y`, bottom edges `-x`, left
 *    edges `-y`).
 * 4. The boundary pieces link end to start into rings. A vertex with two outgoing pieces is
 *    a pinch (the union touches itself, or its hole, at a single point): `E_ROOMS_NOT_TILING`.
 *    At a ring's vertex with the smallest `y`, then `x`, the outgoing piece runs `+x` on an
 *    outer ring (clockwise on the page) and `+y` on a hole ring (counter-clockwise), so the
 *    orientation is read exactly, with no area sum. More than one outer ring is more than
 *    one edge-connected component: `E_ROOMS_NOT_TILING`.
 * 5. A hole is legal only when the group's `outdoor` surfaces, or its `void`s, cover it
 *    exactly (one kind; every cover wholly inside the hole or wholly outside it), decided on
 *    a compressed grid of the hole's and the covers' edge coordinates. An `outdoor` hole is a
 *    courtyard and keeps its ring (an inner exterior wall); a `void` hole derives no wall.
 * 6. A shared run shorter than its partition's thickness refuses (`E_PARTITION_TOO_SHORT`);
 *    a pair clause naming two rooms that share no run refuses (`E_WALL_BETWEEN_NOT_ADJACENT`).
 * 7. Coexistence: where an authored straight wall segment lies exactly on the line of a
 *    derived segment and overlaps it with positive length, the derived wall is dropped over
 *    that span (the author's wall wins) and every dropped span is reported. What remains of
 *    a ring is one or more open runs, in ring order. On a pair declared `open` an authored
 *    wall is refused instead (`E_WALL_BETWEEN_OPEN`): the run is already voided.
 * 8. An `open` pair's opening spans the CLEAR SPAN of its run: from each end, the run is
 *    cut back by half the thickness of the thickest wall that meets it there (a derived or
 *    authored straight wall perpendicular to the run whose centreline passes through the
 *    end), so a jamb lies on a meeting wall's face and carries no nib. With a `width`, the
 *    opening is centred on that span and must fit in it (`E_WALL_BETWEEN_WIDTH`).
 *
 * ## Direction and names (ADR 0028 §3)
 *
 * The outer ring starts at its vertex with the smallest `y`, then `x`, and runs clockwise
 * (first along `+x`); a courtyard ring starts the same way and runs counter-clockwise (first
 * along `+y`); a partition runs from its end with the smaller `y`, then `x`. Names no
 * identifier can spell: `exterior` (the outer ring), `exterior#2`, `exterior#3`, … (courtyard
 * rings, by start vertex), `A|B` (a partition, the two room ids in source order), and `A|B#2`,
 * `A|B#3`, … for the later runs of a pair that shares several, numbered by start point. A derived
 * wall that an authored wall splits keeps its name on the first remaining run, and the later
 * runs are `<name>~2`, `<name>~3`, ….
 *
 * `extremeRuns` is what a side of a rectilinear room means, and `runPicks` and `pickAt` say which
 * shared run a position selects.
 */

import { pointAt } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { echoName } from "./element-name.js";
import { chargeSteps } from "./expr.js";
import { polygonsOverlap, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { decOf, decSub, fmtMessage, fmt3 as numStr } from "./num-format.js";
import { maxOf, minOf, pushAll } from "./many.js";

/** An axis-aligned rectangle `[x0, x1] × [y0, y1]`. */
export interface TileRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * One room of the set, in source order: a rectangle, or the interior-disjoint rectangles of a
 * rectilinear polygon ({@link ringParts}). A room with neither is a slanted polygon or a circle.
 */
export interface TileRoom {
  id: string;
  rect?: TileRect;
  /** The resolved size before adding it to the corner to get the rectangle's far edges. */
  size?: { w: number; h: number };
  parts?: readonly TileRect[];
  /** Why it has neither: a circle, a polygon with an `arc` edge (card ARC2), or a slanted polygon. */
  shape?: "polygon" | "circle" | "arc";
  /** A polygon's ring, for the words {@link runPicks} may quote when no rectangle picks a run. */
  ring?: readonly Point[];
}

/** An `outdoor` surface or a `void` of the group: a rectangle or a ring. */
export interface TileCover {
  kind: "outdoor" | "void";
  /** The polygon to identify in a coverage refusal. */
  id?: string;
  rect?: TileRect;
  poly?: Point[];
}

/** One straight segment of an authored wall of the group. */
export interface TileWallSeg {
  a: Point;
  b: Point;
  wallId: string;
  /** The wall's thickness: read only to find the face of a wall that meets an `open` run (`0`: none). */
  thickness?: number;
}

/**
 * A pair clause of the statement, already checked to name two distinct rectangles of the set
 * and no pair twice: `open` voids the pair's run with an opening (`width` absent: across the
 * whole clear span), `thickness` sets that one partition's thickness.
 */
export type TilePair =
  | { kind: "open"; a: string; b: string; width?: number }
  | { kind: "thickness"; a: string; b: string; thickness: number };

/** What the derivation reads beyond the rooms, covers, walls and partition thickness. */
export interface TileOptions {
  /** The exterior ring's thickness (the face an `open` run's clear span stops at). */
  tExt?: number;
  /** The pair clauses, in source order; a refusal about one names its index (`clause`). */
  pairs?: readonly TilePair[];
}

export type TilingCode =
  | "E_ROOM_NOT_RECTANGLE"
  | "E_ROOMS_OVERLAP"
  | "E_ROOMS_NOT_TILING"
  | "E_PARTITION_TOO_SHORT"
  | "E_ELEMENT_LIMIT"
  | "E_OPENING_HOST_AMBIGUOUS"
  | "E_WALL_BETWEEN_NOT_ADJACENT"
  | "E_WALL_BETWEEN_OPEN"
  | "E_WALL_BETWEEN_WIDTH";

/** A refusal: its code, the rooms it names (source order) and the reason, in words. */
export interface TilingRefusal {
  code: TilingCode;
  rooms: string[];
  why: string;
  /** The pair clause at fault (its index in {@link TileOptions.pairs}), when one is. */
  clause?: number;
  /** A clause on a pair with several runs: what picks each run, in the order they number. */
  picks?: RunPick[];
  /** `E_ROOMS_OVERLAP`: each pair that overlaps, as `"a b"` (RM9.4: the root of a door between them). */
  overlaps?: string[];
}

/** The opening an `open` pair derives: centred at `at`, `width` along its run. */
export interface DerivedOpeningSpec {
  /** The clause's index in {@link TileOptions.pairs}. */
  clause: number;
  at: Point;
  width: number;
  /** Present when the opening spans the run's whole clear span, however the clause wrote it:
   *  no length of wall is left on the run for anything to meet. */
  whole?: true;
}

/** One derived wall before coexistence, with what is left of it. */
export interface DerivedWallSpec {
  /** Internal name: `exterior`, `exterior#<k>`, `A|B` or `A|B#<k>`. */
  name: string;
  role: "exterior" | "partition";
  /** Rings only: the outer ring, or a courtyard ring. */
  ring?: "outer" | "inner";
  /** Partitions only: the two rooms, in source order. */
  between?: [string, string];
  /** Partitions only: the pair's own thickness (`between … thickness`), when a clause sets it. */
  thickness?: number;
  /** Partitions only: the opening an `open between` clause voids the run with. */
  open?: DerivedOpeningSpec;
  /** The runs that remain after coexistence, in the wall's direction. The first keeps the
   *  name; the later ones are `<name>~2`, …. A ring with nothing dropped is one closed run. */
  pieces: Array<{ name: string; points: Point[]; closed: boolean }>;
  /** The spans an authored wall took over, in the wall's direction. */
  dropped: Array<{ x1: number; y1: number; x2: number; y2: number; by: string }>;
}

export type TilingResult =
  | { ok: false; refusals: TilingRefusal[] }
  | { ok: true; walls: DerivedWallSpec[]; counts: { partitions: number; ringVertices: number } };

/** The step cost of sorting `m` items: `m log2 m`, rounded up (at least `m`). */
export function sortSteps(m: number): number {
  return m <= 1 ? 1 : Math.ceil(m * Math.log2(m));
}

interface Interval {
  s: number;
  e: number;
  room: number;
}

/** A directed boundary piece on one line, floor on its right; `owners` the rooms along it. */
export interface TilePiece {
  a: Point;
  b: Point;
  owners: number[];
}

/** A shared run on one line between two rooms (`lo`/`hi` their indices, by side), `a`→`b`
 *  along the line's growing coordinate. */
export interface TileRun {
  a: Point;
  b: Point;
  lo: number;
  hi: number;
}

/** A run as a position reads it: its line (`x = c` when `vertical`), and its ends `r0 < r1`. */
export interface RunLine {
  vertical: boolean;
  c: number;
  r0: number;
  r1: number;
}

/** One run of a pair, and what picks it. */
export interface RunPick {
  run: RunLine;
  /** `bed.top`: an edge of the pair that meets this run at an end and no other run. Absent when
   *  none does: an edge meeting two runs at once, or a run only a polygon's notch reaches. */
  from?: string;
  /** The end of the run `from` meets, which an offset from it is measured from. */
  end?: "r0" | "r1";
}

const key = (p: Point): string => `${p.x},${p.y}`;

/** A run's ends as coordinates along its line. */
const lineOfRun = (r: TileRun): RunLine =>
  r.a.x === r.b.x
    ? { vertical: true, c: r.a.x, r0: r.a.y, r1: r.b.y }
    : { vertical: false, c: r.a.y, r0: r.a.x, r1: r.b.x };

/** The available length and its comparison with a width or thickness (RM9.711).
 * A rectangle's far edge may already have lost digits in the addition to its corner.
 * Measure from its resolved size less the stagger when it supplies that end. Otherwise
 * use the run endpoints, as for a polygon. A relative placement can round the near
 * end too. Only call a run longer or shorter if the placed faces and the decimal
 * calculation agree on which side of the limit it falls. No tolerance is added.
 * The sweep, junctions and opening centre keep their actual coordinates. */
function measureRun(a: Point, b: Point, first: TileRoom, second: TileRoom, required = 0, start = 0, end = 0) {
  const vertical = a.x === b.x;
  const lo = vertical ? a.y : a.x;
  const hi = vertical ? b.y : b.x;
  const endsHere = (r: TileRoom) => r.size && (vertical ? r.rect?.y1 : r.rect?.x1) === hi;
  const room = endsHere(first) ? first : endsHere(second) ? second : undefined;
  const origin = room ? (vertical ? room.rect!.y0 : room.rect!.x0) : 0;
  const length = room ? (vertical ? room.size!.h : room.size!.w) : hi;
  const raw = length - (lo - origin) - start - end;
  let spare = hi - end - (lo + start) - required;
  // The range check follows wall derivation. Never pass an overflow to BigInt.
  if (spare && Number.isFinite(spare) && Number.isFinite(raw)) {
    const run = decSub(decOf(length), decSub(decOf(lo), decOf(origin)));
    const span = decSub(decSub(run, decOf(start)), decOf(end));
    // Only the sign of this integer matters. A zero or opposite sign means a fit at the boundary.
    const exact = Number(decSub(span, decOf(required)).units);
    if (spare * exact <= 0) spare = 0;
  }
  return { length: raw, spare };
}

/** A pair's runs in the order they number: the walls' `A|B`, `A|B#2`, …. The sort is stable, so
 *  where two runs start at one point the vertical one, which `sweepRooms` lists first, is first. */
const numbered = (runs: readonly TileRun[]): TileRun[] => [...runs].sort((u, v) => u.a.y - v.a.y || u.a.x - v.a.x);

/** `on x 3000, y 3000–6000`: a run, as a reader looks it up. */
export function runText(r: RunLine): string {
  const [line, along] = r.vertical ? ["x", "y"] : ["y", "x"];
  return `on ${line} ${numStr(r.c)}, ${along} ${numStr(r.r0)}–${numStr(r.r1)}`;
}

/**
 * The position that stands an opening in the middle of a pick's run, as it is written: `1500 from
 * bed.top`, measured from the end that edge meets, or the point `(3000,4500)`. Every position snaps
 * as it resolves (ADR 0004), so this is where the middle lands on the plan's grid, and a quoted
 * position resolves to what it says. `off` is how far the grid moved it.
 */
export function pickAt({ run, from, end }: RunPick, snap: (p: Point) => Point): { at: string; off: number } {
  const mid = (run.r0 + run.r1) / 2;
  const p = snap(run.vertical ? pointAt(run.c, mid) : pointAt(mid, run.c));
  const t = run.vertical ? p.y : p.x;
  const at = from
    ? `${numStr(end === "r1" ? run.r1 - t : t - run.r0)} from ${from}`
    : `(${numStr(p.x)},${numStr(p.y)})`;
  return { at, off: Math.abs(t - mid) };
}

/**
 * The end of `run` an edge meets, or `undefined`: an edge perpendicular to the run, through one
 * of its ends (ADR 0028 §5). The rule `at <mm> from <room>.<edge>` is judged by, and what picks a
 * run of a pair that shares several.
 */
export function runEndMet(
  edge: { vertical: boolean; c: number; lo: number; hi: number },
  run: RunLine,
): "r0" | "r1" | undefined {
  const crosses = edge.vertical !== run.vertical && edge.lo <= run.c && run.c <= edge.hi;
  if (crosses && edge.c === run.r0) return "r0";
  return crosses && edge.c === run.r1 ? "r1" : undefined;
}

/**
 * What picks each of a pair's runs: the first edge of the pair's rectangles, in the order
 * top, bottom, left, right, that meets this run and no other; failing a rectangle, a polygon's
 * side with one run, in the same order. Charged before it reads them.
 */
export function runPicks(pair: readonly TileRoom[], runs: readonly RunLine[]): RunPick[] {
  chargeSteps(8 * runs.length + 1);
  const picks: RunPick[] = runs.map((run) => ({ run }));
  const offer = (id: string, word: string, edge: EdgeLine): void => {
    const met = picks.filter((p) => runEndMet(edge, p.run) !== undefined);
    const pick = met.length === 1 ? met[0]! : undefined;
    if (pick && pick.from === undefined) {
      pick.from = `${id}.${word}`;
      pick.end = runEndMet(edge, pick.run);
    }
  };
  for (const room of pair) {
    const r = room.rect;
    if (!r) continue;
    offer(room.id, "top", { vertical: false, c: r.y0, lo: r.x0, hi: r.x1 });
    offer(room.id, "bottom", { vertical: false, c: r.y1, lo: r.x0, hi: r.x1 });
    offer(room.id, "left", { vertical: true, c: r.x0, lo: r.y0, hi: r.y1 });
    offer(room.id, "right", { vertical: true, c: r.x1, lo: r.y0, hi: r.y1 });
  }
  if (picks.every((p) => p.from !== undefined)) return picks;
  for (const room of pair) {
    if (!room.ring) continue;
    for (const word of ["top", "bottom", "left", "right"] as const) {
      const sides = extremeRuns(room.ring, word);
      if (sides.length === 1) offer(room.id, word, sides[0]!);
    }
  }
  return picks;
}

/**
 * Derive one group's walls. `rooms` in source order (that order names the partitions and
 * the rooms a refusal lists); `covers` the group's `outdoor`/`void` shapes; `walls` the
 * group's authored straight segments (coexistence); `tInt` the partition thickness.
 */
export function deriveWallsFromRooms(
  rooms: readonly TileRoom[],
  covers: readonly TileCover[],
  walls: readonly TileWallSeg[],
  tInt: number,
  /** Count the walls (and openings) about to be derived toward the element budget
   *  (`MAX_ELEMENTS`); false past it, and nothing is derived (`E_ELEMENT_LIMIT`). Absent: no
   *  budget. */
  budget?: (walls: number) => boolean,
  opts: TileOptions = {},
): TilingResult {
  const clausePairs = opts.pairs ?? [];
  const swept = sweepRooms(rooms);
  if (!swept.ok) return swept;
  const { ids, named, pieces, runs } = swept;

  const notTiling: string[] = [];
  const tilingRooms: number[] = [];

  // The pair clauses against the runs: each names the runs its two rooms share, or none. Two
  // rectangles share at most one, a polygon may share several. `thickness` sets all of a pair's
  // runs; `open` derives one opening, so it needs one run.
  chargeSteps(runs.length + clausePairs.length + 1);
  const index0 = new Map(ids.map((id, i) => [id, i]));
  const pairKey = (i: number, j: number): string => (i < j ? `${i}|${j}` : `${j}|${i}`);
  const runsOfPair = new Map<string, TileRun[]>();
  for (const r of runs) {
    const k = pairKey(r.lo, r.hi);
    const list = runsOfPair.get(k);
    if (list) list.push(r);
    else runsOfPair.set(k, [r]);
  }
  /** Each run's pair clause, by the run's pair key. */
  const clauseOf = new Map<string, number>();
  const unpaired: TilingRefusal[] = [];
  clausePairs.forEach((p, k) => {
    const i = index0.get(p.a)!;
    const j = index0.get(p.b)!;
    const onPair = runsOfPair.get(pairKey(i, j));
    if (onPair && p.kind === "open" && onPair.length > 1) {
      unpaired.push(severalRuns(p, onPair, named([i, j]), k, [rooms[i]!, rooms[j]!]));
    } else if (onPair) clauseOf.set(pairKey(i, j), k);
    else
      unpaired.push({
        code: "E_WALL_BETWEEN_NOT_ADJACENT",
        rooms: named([i, j]),
        why: `"${p.a}" and "${p.b}" share no edge, so there is no partition between them to ${p.kind === "open" ? "open" : "set the thickness of"}`,
        clause: k,
      });
  });
  /** A run's partition thickness: its pair's own, else the statement's. */
  const thick = (r: TileRun): number => {
    const k = clauseOf.get(pairKey(r.lo, r.hi));
    const p = k === undefined ? undefined : clausePairs[k];
    return p?.kind === "thickness" ? p.thickness : tInt;
  };

  // 4–5. The rings, the pinches, the components and the holes.
  const ringed = linkRings(pieces, covers, ids, named, notTiling, tilingRooms);
  if (ringed.pinched) {
    return {
      ok: false,
      refusals: [...refusalsOf(notTiling, tilingRooms, shortRuns(runs, thick, rooms), named), ...unpaired],
    };
  }
  const { outers, courtyards } = ringed;

  // 6. Short runs, and the pair clauses that name no run.
  const short = shortRuns(runs, thick, rooms);
  if (notTiling.length > 0 || short || unpaired.length > 0)
    return { ok: false, refusals: [...refusalsOf(notTiling, tilingRooms, short, named), ...unpaired] };

  // 7. The walls, then coexistence.
  const outer = outers[0];
  const specs: Array<
    Omit<DerivedWallSpec, "pieces" | "dropped"> & { path: Point[]; closed: boolean; openClause?: number }
  > = [];
  if (outer) specs.push({ name: "exterior", role: "exterior", ring: "outer", path: outer.pts, closed: true });
  courtyards.forEach((pts, k) => {
    specs.push({ name: `exterior#${k + 2}`, role: "exterior", ring: "inner", path: pts, closed: true });
  });
  const partitionSpecs = runs
    .map((r) => {
      const [a, b] = r.lo < r.hi ? [r.lo, r.hi] : [r.hi, r.lo];
      return { a, b, path: [r.a, r.b], clause: clauseOf.get(pairKey(r.lo, r.hi)), t: thick(r) };
    })
    .sort((p, q) => p.a - q.a || p.b - q.b || p.path[0]!.y - q.path[0]!.y || p.path[0]!.x - q.path[0]!.x);
  // A pair's runs are numbered in that order. Two of them can start at one point, a reflex corner
  // of a polygon: `runs` holds the vertical lines first and the sort is stable, so the vertical
  // run is the earlier.
  const nth = new Map<string, number>();
  for (const p of partitionSpecs) {
    const kind = p.clause === undefined ? undefined : clausePairs[p.clause]!.kind;
    const pair = `${ids[p.a]}|${ids[p.b]}`;
    const k = (nth.get(pair) ?? 0) + 1;
    nth.set(pair, k);
    specs.push({
      name: k === 1 ? pair : `${pair}#${k}`,
      role: "partition",
      between: [ids[p.a]!, ids[p.b]!],
      ...(kind === "thickness" ? { thickness: p.t } : {}),
      ...(kind === "open" ? { openClause: p.clause } : {}),
      path: p.path,
      closed: false,
    });
  }
  const index = authoredIndex(walls);
  // An authored wall on a run the author declared `open` is refused, not coexisted with: the
  // run is already voided, so the wall would close what the clause opened.
  const openRefusals: TilingRefusal[] = [];
  for (const s of specs) {
    if (s.openClause === undefined) continue;
    const on = overlapping(s.path, index);
    if (on.length === 0) continue;
    const [a, b] = s.between!;
    openRefusals.push({
      code: "E_WALL_BETWEEN_OPEN",
      rooms: [a, b],
      why: `${on.map((w) => `wall "${w}"`).join(", ")} lies on the edge "${a}" and "${b}" share, which the clause declares open`,
      clause: s.openClause,
    });
  }
  if (openRefusals.length > 0) return { ok: false, refusals: openRefusals };
  // Coexistence splits a derived run once per authored wall lying on it, so the number of
  // walls derived is bounded by the cuts, not by the rooms: counted (and charged to the
  // element budget) before any piece is allocated, with one opening per `open` pair.
  let derivedCount = 0;
  for (const s of specs) derivedCount += pieceBound(s.path, s.closed, index) + (s.openClause === undefined ? 0 : 1);
  if (budget && !budget(derivedCount)) {
    return {
      ok: false,
      refusals: [
        {
          code: "E_ELEMENT_LIMIT",
          rooms: [],
          why: `it would derive up to ${derivedCount} walls (every authored wall lying on a derived line splits it)`,
        },
      ],
    };
  }
  const result: DerivedWallSpec[] = specs.map((s) => {
    const { path, closed, openClause: _o, ...rest } = s;
    return { ...rest, ...coexist(s.name, path, closed, index) };
  });
  // 8. The openings of the `open` pairs, across each run's clear span.
  const opened = specs.flatMap((s, k) => (s.openClause === undefined ? [] : [k]));
  if (opened.length > 0) {
    const faces = faceIndex(result, walls, tInt, opts.tExt ?? tInt);
    const bad: TilingRefusal[] = [];
    for (const k of opened) {
      const s = specs[k]!;
      const clause = s.openClause!;
      const p = clausePairs[clause] as Extract<TilePair, { kind: "open" }>;
      const [a, b] = [s.path[0]!, s.path[1]!];
      const vertical = a.x === b.x;
      const t0 = vertical ? a.y : a.x;
      const t1 = vertical ? b.y : b.x;
      const start = faceAt(a, vertical, faces);
      const end = faceAt(b, vertical, faces);
      // Use the partition's room order for either spelling of the pair.
      const [first, second] = s.between!;
      const { length: clear, spare } = measureRun(
        a,
        b,
        rooms[index0.get(first)!]!,
        rooms[index0.get(second)!]!,
        p.width,
        start,
        end,
      );
      const width = p.width ?? clear;
      if (!(clear > 0) || spare < 0 || (p.width === undefined && !spare)) {
        bad.push({
          code: "E_WALL_BETWEEN_WIDTH",
          rooms: [...s.between!],
          why:
            clear > 0
              ? `an opening ${fmtMessage(width)} mm wide does not fit the ${fmtMessage(clear)} mm clear between the walls that meet the edge "${p.a}" and "${p.b}" share`
              : `the walls that meet the edge "${p.a}" and "${p.b}" share leave no clear span on it to open`,
          clause,
        });
        continue;
      }
      const mid = (t0 + start + (t1 - end)) / 2;
      result[k]!.open = {
        clause,
        at: vertical ? pointAt(a.x, mid) : pointAt(mid, a.y),
        width,
        ...(p.width === undefined || !spare ? { whole: true as const } : {}),
      };
    }
    if (bad.length > 0) return { ok: false, refusals: bad };
  }
  const ringVertices = (outer?.pts.length ?? 0) + courtyards.reduce((t, r) => t + r.length, 0);
  return { ok: true, walls: result, counts: { partitions: partitionSpecs.length, ringVertices } };
}

/** An `open` clause on a pair with several runs: refused, naming each, in the order they number. */
function severalRuns(
  p: Extract<TilePair, { kind: "open" }>,
  runs: readonly TileRun[],
  rooms: string[],
  clause: number,
  pair: readonly TileRoom[],
): TilingRefusal {
  chargeSteps(sortSteps(runs.length));
  const lines = numbered(runs).map(lineOfRun);
  return {
    code: "E_OPENING_HOST_AMBIGUOUS",
    rooms,
    why: `"${p.a}" and "${p.b}" share ${runs.length} edges (${lines.map(runText).join("; ")}), and one clause derives one opening on one edge`,
    clause,
    picks: runPicks(pair, lines),
  };
}

/** What {@link sweepRooms} finds in a set of rooms with disjoint interiors. */
export interface SweptRooms {
  ok: true;
  /** The rooms' ids, in source order (a room's index is its place here). */
  ids: string[];
  /** The distinct room indices of `set`, sorted, as ids. */
  named: (set: Iterable<number>) => string[];
  /** The oriented boundary pieces (floor on the right of travel). */
  pieces: TilePiece[];
  /** The shared runs, each between two rooms, running from its smaller coordinate. */
  runs: TileRun[];
}

/**
 * Steps 1–3 of the algorithm, shared by `walls from rooms` and the pairwise wall forms
 * (`wall … between`, `wall … around`, ADR 0028 §4), which hand it rectangles only: refuse a room
 * that is no rectangle and no rectilinear polygon, then any overlap, then sort the edges per axis
 * and merge each line into shared runs and boundary pieces. Charged before each stage
 * (`n log n + 3n` for the edge sweep, with `n` the 4·rectangles edges). A polygon's rectangles
 * were paid for when it was cut ({@link ringParts}), so listing them here is not charged again.
 */
export function sweepRooms(rooms: readonly TileRoom[]): { ok: false; refusals: TilingRefusal[] } | SweptRooms {
  chargeSteps(rooms.length + 1);
  // 1. Neither a rectangle nor a rectilinear polygon.
  const nonRect = rooms.filter((r) => !r.rect && !r.parts);
  if (nonRect.length > 0) {
    return {
      ok: false,
      refusals: [
        {
          code: "E_ROOM_NOT_RECTANGLE",
          rooms: nonRect.map((r) => r.id),
          why: nonRect
            .map((r) =>
              r.shape === "circle"
                ? `"${r.id}" is a circle room`
                : r.shape === "arc"
                  ? `"${r.id}" is a polygon room with an arc edge`
                  : `"${r.id}" is a polygon room with an edge that is neither horizontal nor vertical`,
            )
            .join("; "),
        },
      ],
    };
  }
  // The rectangles, each with the room that owns it: from here on an interval's room is its owner.
  const R: TileRect[] = [];
  const ownerOf: number[] = [];
  rooms.forEach((r, i) => {
    for (const part of r.parts ?? [r.rect!]) {
      R.push(part);
      ownerOf.push(i);
    }
  });
  const n = R.length;
  const ids = rooms.map((r) => r.id);
  const named = (set: Iterable<number>): string[] => [...new Set(set)].sort((a, b) => a - b).map((i) => ids[i]!);

  // 2. Overlap: sweep by left edge.
  chargeSteps(sortSteps(n) + n);
  const byX = R.map((_, i) => i).sort((a, b) => R[a]!.x0 - R[b]!.x0 || a - b);
  const pairs: Array<[number, number]> = [];
  let active: number[] = [];
  for (const i of byX) {
    const r = R[i]!;
    chargeSteps(2 * active.length + 1);
    active = active.filter((j) => R[j]!.x1 > r.x0);
    for (const j of active) {
      const q = R[j]!;
      if (Math.min(r.x1, q.x1) > Math.max(r.x0, q.x0) && Math.min(r.y1, q.y1) > Math.max(r.y0, q.y0)) {
        const [oi, oj] = [ownerOf[i]!, ownerOf[j]!];
        pairs.push(oi < oj ? [oi, oj] : [oj, oi]);
      }
    }
    active.push(i);
  }
  if (pairs.length > 0) {
    pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    // Several rectangles of one polygon can overlap one room: the pair is named once.
    const once = pairs.filter((p, k) => k === 0 || p[0] !== pairs[k - 1]![0] || p[1] !== pairs[k - 1]![1]);
    return {
      ok: false,
      refusals: [
        {
          code: "E_ROOMS_OVERLAP",
          rooms: named(once.flat()),
          why: once.map(([a, b]) => `"${ids[a]}" overlaps "${ids[b]}"`).join("; "),
          overlaps: once.map(([a, b]) => `${ids[a]} ${ids[b]}`),
        },
      ],
    };
  }

  // 3. Edges by line: one sort per axis, then a merge on each line. Charged before
  //    allocating: the sort of 4n edges plus three passes over them.
  const m = 4 * n;
  chargeSteps(sortSteps(m) + 3 * m);
  // Vertical lines x = c: `lo` = the room is on the -x side (its right edge), `hi` = +x side.
  const vEdges: Array<{ c: number; side: 0 | 1; iv: Interval }> = [];
  const hEdges: Array<{ c: number; side: 0 | 1; iv: Interval }> = [];
  R.forEach((r, i) => {
    if (!(r.x1 > r.x0 && r.y1 > r.y0)) return; // no area: no edge to derive from
    const room = ownerOf[i]!;
    vEdges.push({ c: r.x1, side: 0, iv: { s: r.y0, e: r.y1, room } });
    vEdges.push({ c: r.x0, side: 1, iv: { s: r.y0, e: r.y1, room } });
    hEdges.push({ c: r.y1, side: 0, iv: { s: r.x0, e: r.x1, room } });
    hEdges.push({ c: r.y0, side: 1, iv: { s: r.x0, e: r.x1, room } });
  });
  const order = (p: { c: number; iv: Interval }, q: { c: number; iv: Interval }): number =>
    p.c - q.c || p.iv.s - q.iv.s || p.iv.room - q.iv.room;
  vEdges.sort(order);
  hEdges.sort(order);

  const pieces: TilePiece[] = [];
  const runs: TileRun[] = [];
  const sweepAxis = (edges: typeof vEdges, vertical: boolean): void => {
    let k = 0;
    while (k < edges.length) {
      const c = edges[k]!.c;
      const lo: Interval[] = [];
      const hi: Interval[] = [];
      while (k < edges.length && edges[k]!.c === c) {
        const ed = edges[k]!;
        (ed.side === 0 ? lo : hi).push(ed.iv);
        k++;
      }
      sweepLine(c, lo, hi, vertical, pieces, runs);
    }
  };
  sweepAxis(vEdges, true);
  sweepAxis(hEdges, false);
  return { ok: true, ids, named, pieces, runs };
}

/** What {@link linkRings} finds: the outer rings and the courtyard rings, canonical. */
export interface LinkedRings {
  /** A vertex with two outgoing pieces was found; nothing past step 4 was decided. */
  pinched: boolean;
  outers: Array<{ pts: Point[]; owners: number[] }>;
  /** The holes covered exactly by `outdoor` surfaces (each a counter-clockwise ring). */
  courtyards: Point[][];
}

/**
 * Steps 4–5: link the boundary pieces into rings, refuse a pinch and more than one outer
 * ring, and judge each hole. `covers` are the group's `outdoor`/`void` shapes; `null` means
 * the caller draws one ring and no hole is legal (`wall … around`, ADR 0028 §4). The reasons
 * a tiling fails are appended to `notTiling`, and the rooms they name to `tilingRooms`.
 */
export function linkRings(
  pieces: readonly TilePiece[],
  covers: readonly TileCover[] | null,
  ids: readonly string[],
  named: (set: Iterable<number>) => string[],
  notTiling: string[],
  tilingRooms: number[],
): LinkedRings {
  // 4. Link the boundary pieces into rings; a vertex with two outgoing pieces is a pinch.
  chargeSteps(2 * pieces.length + 1);
  const out = new Map<string, number[]>();
  pieces.forEach((p, i) => {
    const k = key(p.a);
    const list = out.get(k);
    if (list) list.push(i);
    else out.set(k, [i]);
  });
  const pinches: string[] = [];
  for (const [k, list] of out) {
    if (list.length < 2) continue;
    chargeSteps(pieces.length + 1);
    pinches.push(`(${k.replace(",", ", ")})`);
    for (const i of list) pushAll(tilingRooms, pieces[i]!.owners);
    for (const p of pieces) if (key(p.b) === k) pushAll(tilingRooms, p.owners);
  }
  if (pinches.length > 0) {
    notTiling.push(
      `the rooms touch at a single point ${pinches.slice(0, 4).join(" ")}${pinches.length > 4 ? " …" : ""} (a pinch)`,
    );
    return { pinched: true, outers: [], courtyards: [] };
  }
  const seen = new Uint8Array(pieces.length);
  const rings: Array<{ pts: Point[]; owners: number[]; outer: boolean }> = [];
  for (let i0 = 0; i0 < pieces.length; i0++) {
    if (seen[i0]) continue;
    const pts: Point[] = [];
    const owners: number[] = [];
    let i = i0;
    // Every vertex has exactly one outgoing piece here (no pinch), and every piece ends
    // where another starts (a boundary of a union of rectangles is closed), so this walk
    // returns to its start.
    while (!seen[i]) {
      seen[i] = 1;
      const p = pieces[i]!;
      pts.push(p.a);
      pushAll(owners, p.owners);
      const next = out.get(key(p.b));
      if (!next) break;
      i = next[0]!;
    }
    // Canonical start: smallest y, then x.
    let s = 0;
    for (let j = 1; j < pts.length; j++) {
      const p = pts[j]!;
      const q = pts[s]!;
      if (p.y < q.y || (p.y === q.y && p.x < q.x)) s = j;
    }
    const ring = [...pts.slice(s), ...pts.slice(0, s)];
    rings.push({ pts: ring, owners, outer: ring[1]!.y === ring[0]!.y });
  }
  const outers = rings.filter((r) => r.outer);
  if (outers.length > 1) {
    const one = outers.map((r) => minOf(r.owners));
    pushAll(tilingRooms, one);
    notTiling.push(
      `the rooms form ${outers.length} separate parts (one room from each: ${one.map((i) => `"${ids[i]}"`).join(", ")}); rooms touching only at a corner are not connected`,
    );
  }

  // 5. Holes: each must be covered exactly by one kind of cover (none, for one ring).
  const holes = rings.filter((r) => !r.outer).sort((p, q) => p.pts[0]!.y - q.pts[0]!.y || p.pts[0]!.x - q.pts[0]!.x);
  const courtyards: Point[][] = [];
  for (const h of holes) {
    const bounds = ringBounds(h.pts);
    const [verdict, excluded] = covers ? holeCover(h.pts, bounds, covers) : [];
    if (verdict === "outdoor") courtyards.push(h.pts);
    else if (verdict !== "void") {
      pushAll(tilingRooms, h.owners);
      const box = `x ${fmtMessage(bounds.x0)}–${fmtMessage(bounds.x1)}, y ${fmtMessage(bounds.y0)}–${fmtMessage(bounds.y1)}`;
      const by = named(h.owners)
        .map((x) => `"${x}"`)
        .join(", ");
      const remedy = !covers
        ? "an `around` wall is one ring, so it cannot also go round a hole"
        : excluded?.id
          ? `${excluded.kind === "void" ? "void" : "outdoor surface"} "${echoName(excluded.id)}" has a slanted edge, so it does not count; cover the whole hole with surfaces whose edges are all horizontal or vertical`
          : "a hole must be covered exactly by `outdoor` surfaces out to the wall centrelines (a courtyard) or by a `void`";
      notTiling.push(
        `the rooms enclose a hole ${box}${verdict ? ` that is ${verdict}` : ""} (bounded by ${by}); ${remedy}`,
      );
    }
  }
  return { pinched: false, outers, courtyards };
}

/**
 * `door|opening between <A> and <B>` when either room is a polygon (ADR 0028 §5): every run the
 * two share, by the sweep `walls from rooms` runs, in the order its walls number them. Refusals:
 * `E_ROOMS_OVERLAP`, since two rooms that share floor have no edge to stand on.
 */
export function sharedRuns(
  a: TileRoom,
  b: TileRoom,
): { ok: false; refusal: TilingRefusal } | { ok: true; runs: RunLine[] } {
  const swept = sweepRooms([a, b]);
  if (!swept.ok) return { ok: false, refusal: swept.refusals[0]! };
  chargeSteps(sortSteps(swept.runs.length));
  return { ok: true, runs: numbered(swept.runs).map(lineOfRun) };
}

/**
 * `wall … between <A> and <B>` (ADR 0028 §4): the one shared run of two rectangles, by the
 * same sweep `walls from rooms` runs, as a two-point path from its end with the smaller `y`,
 * then `x` (§3's partition direction). Refusals: `E_ROOM_NOT_RECTANGLE`, `E_ROOMS_OVERLAP`,
 * `E_WALL_BETWEEN_NOT_ADJACENT` (no run) and `E_PARTITION_TOO_SHORT` (a run shorter than
 * `thickness`; not judged when `thickness` is not positive, which the wall reports itself).
 * Two interior-disjoint rectangles share at most one run, so nothing is chosen.
 */
export function deriveBetween(
  a: TileRoom,
  b: TileRoom,
  thickness: number,
): { ok: false; refusal: TilingRefusal } | { ok: true; points: [Point, Point] } {
  const swept = sweepRooms([a, b]);
  if (!swept.ok) return { ok: false, refusal: swept.refusals[0]! };
  const run = swept.runs[0];
  if (!run) {
    return {
      ok: false,
      refusal: {
        code: "E_WALL_BETWEEN_NOT_ADJACENT",
        rooms: [a.id, b.id],
        why: `"${a.id}" and "${b.id}" share no edge`,
      },
    };
  }
  const { length: len, spare } = measureRun(run.a, run.b, a, b, thickness);
  if (thickness > 0 && spare < 0) {
    return {
      ok: false,
      refusal: {
        code: "E_PARTITION_TOO_SHORT",
        rooms: [a.id, b.id],
        why: `"${a.id}" and "${b.id}" share a run of ${fmtMessage(len)} mm, from (${fmtMessage(run.a.x)}, ${fmtMessage(run.a.y)}) to (${fmtMessage(run.b.x)}, ${fmtMessage(run.b.y)}), shorter than the ${fmtMessage(thickness)} mm wall`,
      },
    };
  }
  return { ok: true, points: [{ ...run.a }, { ...run.b }] };
}

/**
 * `wall … around [<A> <B> …]` (ADR 0028 §4): the rectilinear outline of the rooms' union, by
 * the same sweep and ring linking `walls from rooms` runs, as one closed ring from its vertex
 * with the smallest `y`, then `x`, running clockwise on the page (§3's outer-ring direction).
 * Refusals: `E_ROOM_NOT_RECTANGLE`, `E_ROOMS_OVERLAP` and `E_ROOMS_NOT_TILING` (a pinch, a
 * second edge-connected component, or ANY hole: one wall is one ring, and the hole covers
 * `walls from rooms` reads are not resolved before an authored wall, so a hole is refused
 * whatever covers it rather than drawn round or left open).
 */
export function deriveAround(
  rooms: readonly TileRoom[],
): { ok: false; refusals: TilingRefusal[] } | { ok: true; points: Point[] } {
  const swept = sweepRooms(rooms);
  if (!swept.ok) return swept;
  const notTiling: string[] = [];
  const tilingRooms: number[] = [];
  const ringed = linkRings(swept.pieces, null, swept.ids, swept.named, notTiling, tilingRooms);
  const outer = ringed.outers[0];
  if (notTiling.length > 0 || !outer) {
    return {
      ok: false,
      refusals: [
        {
          code: "E_ROOMS_NOT_TILING",
          rooms: swept.named(tilingRooms),
          why: notTiling.join("; ") || "the rooms have no floor to go round",
        },
      ],
    };
  }
  return { ok: true, points: outer.pts.map((p) => ({ ...p })) };
}

function refusalsOf(
  notTiling: string[],
  tilingRooms: number[],
  short: TilingRefusal | undefined,
  named: (s: Iterable<number>) => string[],
): TilingRefusal[] {
  const out: TilingRefusal[] = [];
  if (notTiling.length > 0)
    out.push({ code: "E_ROOMS_NOT_TILING", rooms: named(tilingRooms), why: notTiling.join("; ") });
  if (short) out.push(short);
  return out;
}

function shortRuns(
  runs: readonly TileRun[],
  thick: (r: TileRun) => number,
  rooms: readonly TileRoom[],
): TilingRefusal | undefined {
  const measure = (r: TileRun) => measureRun(r.a, r.b, rooms[r.lo]!, rooms[r.hi]!, thick(r));
  const short = runs
    .filter((r) => measure(r).spare < 0)
    .map((r) => (r.lo < r.hi ? { ...r, p: r.lo, q: r.hi, t: thick(r) } : { ...r, p: r.hi, q: r.lo, t: thick(r) }))
    .sort((u, v) => u.p - v.p || u.q - v.q);
  if (short.length === 0) return undefined;
  const ids = [...new Set(short.flatMap((r) => [r.p, r.q]))].sort((a, b) => a - b).map((i) => rooms[i]!.id);
  return {
    code: "E_PARTITION_TOO_SHORT",
    rooms: ids,
    why: short
      .map(
        (r) =>
          `"${rooms[r.p]!.id}" and "${rooms[r.q]!.id}" share a run of ${fmtMessage(measure(r).length)} mm, from (${fmtMessage(r.a.x)}, ${fmtMessage(r.a.y)}) to (${fmtMessage(r.b.x)}, ${fmtMessage(r.b.y)}), shorter than the ${fmtMessage(r.t)} mm partition`,
      )
      .join("; "),
  };
}

/**
 * One line's merge: `lo` holds the intervals of rooms on the line's lower side (left of a
 * vertical line, above a horizontal one), `hi` those on its upper side, each sorted and
 * disjoint. Emits shared runs and oriented boundary pieces; where one room is on both sides
 * the line is a seam inside a polygon, and neither.
 */
function sweepLine(
  c: number,
  lo: Interval[],
  hi: Interval[],
  vertical: boolean,
  pieces: TilePiece[],
  runs: TileRun[],
): void {
  const at = (t: number): Point => (vertical ? pointAt(c, t) : pointAt(t, c));
  // The sorted, distinct endpoints of both sides (each side's sequence is already sorted).
  const ends: number[] = [];
  let i = 0;
  let j = 0;
  const seq = (list: Interval[], k: number): number => (k % 2 === 0 ? list[k >> 1]!.s : list[k >> 1]!.e);
  while (i < 2 * lo.length || j < 2 * hi.length) {
    const v = j >= 2 * hi.length || (i < 2 * lo.length && seq(lo, i) <= seq(hi, j)) ? seq(lo, i++) : seq(hi, j++);
    if (ends.length === 0 || ends[ends.length - 1] !== v) ends.push(v);
  }
  let pl = 0;
  let ph = 0;
  // The open piece/run being extended: its kind and its start.
  let cur: { kind: "lo" | "hi" | "run"; s: number; e: number; owners: number[]; lo?: number; hi?: number } | null =
    null;
  const flush = (): void => {
    if (!cur) return;
    if (cur.kind === "run") {
      runs.push({ a: at(cur.s), b: at(cur.e), lo: cur.lo!, hi: cur.hi! });
    } else {
      // Floor on the right of travel: a `lo` piece (floor at -x or -y) runs +y on a vertical
      // line and -x on a horizontal one; a `hi` piece the opposite way.
      const forward = vertical ? cur.kind === "lo" : cur.kind === "hi";
      pieces.push({
        a: at(forward ? cur.s : cur.e),
        b: at(forward ? cur.e : cur.s),
        owners: cur.owners,
      });
    }
    cur = null;
  };
  for (let k = 0; k + 1 < ends.length; k++) {
    const s = ends[k]!;
    const e = ends[k + 1]!;
    while (pl < lo.length && lo[pl]!.e <= s) pl++;
    while (ph < hi.length && hi[ph]!.e <= s) ph++;
    const L = pl < lo.length && lo[pl]!.s <= s ? lo[pl]!.room : -1;
    const H = ph < hi.length && hi[ph]!.s <= s ? hi[ph]!.room : -1;
    const kind = L >= 0 && H >= 0 ? (L === H ? null : "run") : L >= 0 ? "lo" : H >= 0 ? "hi" : null;
    const same = cur !== null && kind === cur.kind && cur.e === s && (kind !== "run" || (cur.lo === L && cur.hi === H));
    if (!same) flush();
    if (kind === null) continue;
    if (cur === null) {
      cur = { kind, s, e, owners: [], ...(kind === "run" ? { lo: L, hi: H } : {}) };
    } else cur.e = e;
    const owner = kind === "lo" ? L : kind === "hi" ? H : -1;
    if (owner >= 0 && cur.owners[cur.owners.length - 1] !== owner) cur.owners.push(owner);
  }
  flush();
}

/** Even-odd test of a point that lies on no edge of the rectilinear `ring` (vertical edges only). */
function inRing(px: number, py: number, ring: readonly Point[]): boolean {
  let inside = false;
  // All callers require rectilinear rings. The endpoints of a horizontal
  // edge are always on the same side of the ray.
  let prev = ring.at(-1)!;
  for (const p of ring) {
    if (prev.y > py !== p.y > py && px < p.x) inside = !inside;
    prev = p;
  }
  return inside;
}

/** Is every edge of the ring horizontal or vertical? Exact: `===` on the resolved coordinates. */
export const rectilinear = (ring: readonly Point[]): boolean =>
  ring.every((p, i) => {
    const q = ring.at(i - 1)!;
    return p.x === q.x || p.y === q.y;
  });

/** A straight axis-aligned line `x = c` (`vertical`) or `y = c`, with an extent on it. */
export interface EdgeLine {
  vertical: boolean;
  c: number;
  lo: number;
  hi: number;
}

/** The sides of a shape, as the language's edge words name them. */
export type SideWord = "top" | "bottom" | "left" | "right";

/**
 * The runs of a rectilinear ring on one of its four extreme lines, in order along the line, each
 * edge the ring has there merged across a redundant vertex. This is what a side of a polygon
 * means: one run names it, and several (the prongs of a U) name nothing, so a reader refuses. An
 * end of such a run is always a convex corner, since the ring cannot cross an extreme line.
 *
 * Charged here, at the read, so a ring nothing reads this way costs nothing.
 */
export function extremeRuns(ring: readonly Point[], side: SideWord): EdgeLine[] {
  chargeSteps(Math.ceil(ring.length / RING_READS_PER_STEP));
  const vertical = side === "left" || side === "right";
  const at = (p: Point): number => (vertical ? p.x : p.y);
  const along = (p: Point): number => (vertical ? p.y : p.x);
  let c = at(ring[0]!);
  for (const p of ring) c = side === "top" || side === "left" ? Math.min(c, at(p)) : Math.max(c, at(p));
  const found: Array<[number, number]> = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    if (at(p) !== c || at(q) !== c || along(p) === along(q)) return;
    found.push([Math.min(along(p), along(q)), Math.max(along(p), along(q))]);
  });
  found.sort((u, v) => u[0] - v[0]);
  const runs: EdgeLine[] = [];
  for (const [lo, hi] of found) {
    const last = runs[runs.length - 1];
    if (last && last.hi === lo) last.hi = hi;
    else runs.push({ vertical, c, lo, hi });
  }
  return runs;
}

/** `x 6000, y 0–2000 and y 4000–6000`: the runs on one extreme line, as a reader looks them up. */
export function runsText(runs: readonly EdgeLine[]): string {
  const first = runs[0];
  if (!first) return "no edge lies on that line";
  const [line, along] = first.vertical ? ["x", "y"] : ["y", "x"];
  const spans = runs.map((r) => `${along} ${numStr(r.lo)}–${numStr(r.hi)}`);
  return `${line} ${numStr(first.c)}, ${spans.join(" and ")}`;
}

/**
 * A run as the degenerate rectangle whose edge it is: the shape the wall scans read
 * (`backingWallForRoomEdge`, `innerFaceOfRoomEdge`), which take an edge of a rectangle. Reading the
 * run, not the box, is the point: all four edge words of it land on the same line.
 */
export const runRect = (r: EdgeLine): { x: number; y: number; w: number; h: number } =>
  r.vertical ? { x: r.c, y: r.lo, w: 0, h: r.hi - r.lo } : { x: r.lo, y: r.c, w: r.hi - r.lo, h: 0 };

/** Float dust: what a sum of two lengths may land past a ring's line and still touch it. */
const RING_DUST_MM = 1e-6;

/**
 * Does the rectangle lie on the floor of a rectilinear ring? No edge of the ring passes through
 * its interior, which then lies wholly in or wholly out, and its centre, on no edge, says which.
 * A rectangle's own edge may lie on the ring. Exact but for {@link RING_DUST_MM}. Charged here.
 */
export function rectInRing(rect: { x: number; y: number; w: number; h: number }, ring: readonly Point[]): boolean {
  chargeSteps(Math.ceil(ring.length / RING_READS_PER_STEP));
  const [x0, x1, y0, y1] = [rect.x, rect.x + rect.w, rect.y, rect.y + rect.h];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (a.x === b.x) {
      if (
        a.x > x0 + RING_DUST_MM &&
        a.x < x1 - RING_DUST_MM &&
        Math.max(a.y, b.y) > y0 + RING_DUST_MM &&
        Math.min(a.y, b.y) < y1 - RING_DUST_MM
      )
        return false;
    } else if (
      a.y > y0 + RING_DUST_MM &&
      a.y < y1 - RING_DUST_MM &&
      Math.max(a.x, b.x) > x0 + RING_DUST_MM &&
      Math.min(a.x, b.x) < x1 - RING_DUST_MM
    )
      return false;
  }
  return inRing((x0 + x1) / 2, (y0 + y1) / 2, ring);
}

/**
 * A rectilinear ring as interior-disjoint rectangles of its floor, or `undefined` for a ring with
 * a slanted edge. Horizontal slabs: one between each two neighbouring `y`s of the ring, cut at
 * the vertical edges that cross it, alternately in and out. Any ring gives disjoint rectangles,
 * one that touches itself included, so the sweep needs no guard; the statement hands it none, since
 * a room that reported its own ring is left out of the set.
 *
 * The test allocates nothing and reads a ring the room's own resolution paid for, so it is free:
 * a slanted polygon costs what it always cost. The cut is what a polygon adds, charged before it
 * allocates: the sort, then one pass over the ring per slab (quadratic on a staircase).
 */
export function ringParts(ring: readonly Point[]): TileRect[] | undefined {
  if (!rectilinear(ring)) return undefined;
  const v = ring.length;
  chargeSteps(sortSteps(v) + v + 1);
  const ys = [...new Set(ring.map((p) => p.y))].sort((a, b) => a - b);
  chargeSteps(ys.length * (v + 1));
  const out: TileRect[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const y0 = ys[j]!;
    const y1 = ys[j + 1]!;
    // No vertex lies strictly between y0 and y1, so a vertical edge spans the slab or misses it.
    const xs: number[] = [];
    for (let k = 0; k < v; k++) {
      const a = ring[k]!;
      const b = ring[(k + 1) % v]!;
      if (a.x === b.x && Math.min(a.y, b.y) <= y0 && y1 <= Math.max(a.y, b.y)) xs.push(a.x);
    }
    chargeSteps(sortSteps(xs.length) + xs.length);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (xs[k + 1]! > xs[k]!) out.push({ x0: xs[k]!, y0, x1: xs[k + 1]!, y1 });
    }
  }
  return out;
}

function ringBounds(ring: readonly Point[]) {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  return { x0: minOf(xs), x1: maxOf(xs), y0: minOf(ys), y1: maxOf(ys) };
}

/**
 * Is the hole bounded by `ring` covered exactly by one kind of cover? Decided on a
 * compressed grid of the hole's and the touching covers' edge coordinates: every cell of the
 * hole must be covered, by one kind only, and every cover must lie wholly inside the hole or
 * wholly outside it. A non-rectilinear cover covers no cell exactly and is left out.
 */
function holeCover(ring: readonly Point[], hb: TileRect, covers: readonly TileCover[]): [string, TileCover?] {
  chargeSteps(1);
  const slanted: TileCover[] = [];
  // Process the hole first. The leading step above pays for its slot.
  const near: [bit: number, box: TileRect, poly?: readonly Point[]][] = [[4, hb, ring]];
  for (const c of covers) {
    // A slot in just one list, plus testing, bounds and both axes.
    chargeSteps(1 + 4 * (c.poly?.length ?? 0));
    if (c.poly && !rectilinear(c.poly)) {
      slanted.push(c);
      continue;
    }
    const b = c.rect ?? ringBounds(c.poly!);
    if (Math.min(b.x1, hb.x1) > Math.max(b.x0, hb.x0) && Math.min(b.y1, hb.y1) > Math.max(b.y0, hb.y0))
      near.push([c.kind === "outdoor" ? 1 : 2, b, c.poly]);
  }
  // Only explain a failed cover. Name one actual overlap, never a surface
  // just touching the hole or a diagonal across an unrelated corner of its box.
  let kinds = 0;
  const gap = (): [string, TileCover?] => [
    kinds ? "partly covered" : "uncovered",
    slanted.find((c) => {
      // Pay for the box test. polygonsOverlap charges the remaining edge reads.
      chargeSteps(ring.length + c.poly!.length);
      return polygonsOverlap(ring, c.poly!, 0);
    }),
  ];
  if (near.length === 1) return gap();
  // A cut has one entry, irrespective of how many covers touch it.
  // Once sorted, the same entry gives the cell index at that cut.
  function axis(key: "x" | "y") {
    const positions = new Map<number, number>();
    for (const [, box, poly] of near) {
      if (poly) {
        for (const p of poly) positions.set(p[key], 0);
      } else positions.set(box[`${key}0`], 0).set(box[`${key}1`], 0);
    }
    chargeSteps(sortSteps(positions.size));
    const cuts = [...positions.keys()].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length; i++) positions.set(cuts[i]!, i);
    return [cuts, positions] as const;
  }
  const [xs, xi] = axis("x");
  const [ys, yi] = axis("y");
  const nx = xs.length - 1;
  const N = nx * (ys.length - 1);
  chargeSteps(N * (ring.length + 2) + 1);
  // One mask per cell. Bit 4 marks the hole, 1 outdoor and 2 void.
  // Visit only the cells in each outline's box. Keep the full grid charge.
  const mask = new Uint8Array(N);
  for (const [bit, b, poly] of near) {
    const i0 = xi.get(b.x0)!;
    const i1 = xi.get(b.x1)!;
    const j0 = yi.get(b.y0)!;
    const j1 = yi.get(b.y1)!;
    if (bit < 4) chargeSteps((i1 - i0) * (j1 - j0) * ((poly?.length ?? 0) + 1) + 1);
    // Bit 1 inside the hole, bit 2 outside. A cover may not straddle it.
    let sides = 0;
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        if (poly && !inRing((xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2, poly)) continue;
        const cell = j * nx + i;
        sides |= mask[cell]! & 4 ? 1 : 2;
        mask[cell]! |= bit;
      }
    }
    if (sides === 3) return ["covered, but a cover spills past it"];
  }
  // 4 alone is a gap. OR only the covered cells inside the hole:
  // 5 = outdoor, 6 = void, 7 = both. The order still decides the first gap.
  for (const cell of mask) {
    if (cell === 4) return gap();
    if (cell > 4) kinds |= cell;
  }
  return [kinds === 5 ? "outdoor" : kinds === 7 ? "covered by both outdoor and void" : "void"];
}

/** One side `a`–`b` of a derived path: which way it runs, its stretch along its line, and the authored
 *  segments on that line, charged one step each. */
function sideOf(
  a: Point,
  b: Point,
  index: ReadonlyMap<string, Array<{ s: number; e: number; by: string }>>,
): {
  vertical: boolean;
  list: Array<{ s: number; e: number; by: string }>;
  t0: number;
  t1: number;
  lo: number;
  hi: number;
} {
  const vertical = a.x === b.x;
  const list = index.get(vertical ? `v:${a.x}` : `h:${a.y}`) ?? [];
  chargeSteps(list.length + 1);
  const [t0, t1] = vertical ? [a.y, b.y] : [a.x, b.x];
  return { vertical, list, t0, t1, lo: Math.min(t0, t1), hi: Math.max(t0, t1) };
}

/** The authored walls lying on a derived path with positive overlap, by id (first seen first). */
function overlapping(
  path: readonly Point[],
  index: ReadonlyMap<string, Array<{ s: number; e: number; by: string }>>,
): string[] {
  const by: string[] = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k]!;
    const b = path[k + 1]!;
    const { list, lo, hi } = sideOf(a, b, index);
    for (const w of list) if (Math.min(hi, w.e) > Math.max(lo, w.s) && !by.includes(w.by)) by.push(w.by);
  }
  return by;
}

/** Enter the axis-aligned segment `a`–`b` in `idx` under its line (`v:<x>` / `h:<y>`), with `rest`; any other is left out. */
function addOnLine<T>(idx: Map<string, Array<{ s: number; e: number } & T>>, a: Point, b: Point, rest: T): void {
  const vertical = a.x === b.x;
  if (vertical === (a.y === b.y)) return;
  const [p, q] = vertical ? [a.y, b.y] : [a.x, b.x];
  const k = vertical ? `v:${a.x}` : `h:${a.y}`;
  const entry = { s: Math.min(p, q), e: Math.max(p, q), ...rest };
  const list = idx.get(k);
  if (list) list.push(entry);
  else idx.set(k, [entry]);
}

/** Every straight axis-aligned wall segment of the group's final set (the derived pieces and
 *  the authored walls), by line, with its half-thickness: what an `open` run's ends meet.
 *  Charged one step per segment before it is built. */
function faceIndex(
  derived: readonly DerivedWallSpec[],
  authored: readonly TileWallSeg[],
  tInt: number,
  tExt: number,
): Map<string, Array<{ s: number; e: number; half: number }>> {
  let n = authored.length + 1;
  for (const d of derived) for (const p of d.pieces) n += p.points.length;
  chargeSteps(n);
  const segs: Array<{ a: Point; b: Point; t: number }> = [];
  for (const d of derived) {
    const t = d.role === "exterior" ? tExt : (d.thickness ?? tInt);
    for (const p of d.pieces) {
      const m = p.closed ? p.points.length : p.points.length - 1;
      for (let k = 0; k < m; k++) segs.push({ a: p.points[k]!, b: p.points[(k + 1) % p.points.length]!, t });
    }
  }
  for (const w of authored) if (w.thickness !== undefined) segs.push({ a: w.a, b: w.b, t: w.thickness });
  const idx = new Map<string, Array<{ s: number; e: number; half: number }>>();
  for (const { a, b, t } of segs) addOnLine(idx, a, b, { half: t / 2 });
  return idx;
}

/** How far an `open` run's end `p` is cut back: half the thickness of the thickest wall
 *  perpendicular to the run whose centreline passes through `p` (0 when none does). */
function faceAt(
  p: Point,
  vertical: boolean,
  faces: ReadonlyMap<string, Array<{ s: number; e: number; half: number }>>,
): number {
  // A vertical run is met by horizontal walls on the line y = p.y, and the other way round.
  const list = faces.get(vertical ? `h:${p.y}` : `v:${p.x}`) ?? [];
  chargeSteps(list.length + 1);
  const t = vertical ? p.x : p.y;
  let half = 0;
  for (const w of list) if (w.s <= t && t <= w.e && w.half > half) half = w.half;
  return half;
}

/** An upper bound on the runs coexistence leaves of one derived path: one, plus one per
 *  authored segment that overlaps one of its sides. Charged per authored segment read. */
function pieceBound(
  path: readonly Point[],
  closed: boolean,
  index: ReadonlyMap<string, Array<{ s: number; e: number; by: string }>>,
): number {
  let n = 1;
  const sides = closed ? path.length : path.length - 1;
  for (let k = 0; k < sides; k++) {
    const a = path[k]!;
    const b = path[(k + 1) % path.length]!;
    const { list, lo, hi } = sideOf(a, b, index);
    for (const w of list) if (Math.min(hi, w.e) > Math.max(lo, w.s)) n++;
  }
  return n;
}

/** The group's authored straight axis-aligned segments, by line (`v:<x>` / `h:<y>`). */
function authoredIndex(walls: readonly TileWallSeg[]): Map<string, Array<{ s: number; e: number; by: string }>> {
  chargeSteps(walls.length + 1);
  const idx = new Map<string, Array<{ s: number; e: number; by: string }>>();
  for (const w of walls) addOnLine(idx, w.a, w.b, { by: w.wallId });
  return idx;
}

/**
 * Coexistence (ADR 0028 §3): drop every span of the derived path that an authored wall
 * lies on exactly, and return what remains as runs in the path's direction.
 */
function coexist(
  name: string,
  path: readonly Point[],
  closed: boolean,
  index: ReadonlyMap<string, Array<{ s: number; e: number; by: string }>>,
): Pick<DerivedWallSpec, "pieces" | "dropped"> {
  const sides = closed ? path.length : path.length - 1;
  const dropped: DerivedWallSpec["dropped"] = [];
  /** Kept sub-runs of each side, in travel order. */
  const kept: Array<Array<[Point, Point]>> = [];
  let anyDrop = false;
  for (let k = 0; k < sides; k++) {
    const a = path[k]!;
    const b = path[(k + 1) % path.length]!;
    const { vertical, list, t0, t1, lo, hi } = sideOf(a, b, index);
    const at = (t: number): Point => (vertical ? pointAt(a.x, t) : pointAt(t, a.y));
    const cuts: Array<[number, number]> = [];
    for (const w of list) {
      const s = Math.max(lo, w.s);
      const e = Math.min(hi, w.e);
      if (e <= s) continue;
      cuts.push([s, e]);
      const [p, q] = t0 < t1 ? [at(s), at(e)] : [at(e), at(s)];
      dropped.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, by: w.by });
    }
    if (cuts.length === 0) {
      kept.push([[a, b]]);
      continue;
    }
    anyDrop = true;
    cuts.sort((u, v) => u[0] - v[0]);
    const free: Array<[number, number]> = [];
    let t = lo;
    for (const [s, e] of cuts) {
      if (s > t) free.push([t, s]);
      t = Math.max(t, e);
    }
    if (hi > t) free.push([t, hi]);
    const runs = free.map(([s, e]) => [at(s), at(e)] as [Point, Point]);
    kept.push(t0 < t1 ? runs : runs.reverse().map(([p, q]) => [q, p] as [Point, Point]));
  }
  if (!anyDrop) return { pieces: [{ name, points: path.map((p) => ({ ...p })), closed }], dropped };
  // Chain the kept sub-runs: consecutive ones that meet continue one run.
  const chains: Point[][] = [];
  for (const side of kept) {
    for (const [p, q] of side) {
      const last = chains[chains.length - 1];
      const end = last?.[last.length - 1];
      if (last && end && end.x === p.x && end.y === p.y) last.push(q);
      else chains.push([p, q]);
    }
  }
  // A closed path whose first and last runs meet at the start vertex is one run across it.
  if (closed && chains.length > 1) {
    const first = chains[0]!;
    const last = chains[chains.length - 1]!;
    const end = last[last.length - 1]!;
    if (end.x === first[0]!.x && end.y === first[0]!.y) {
      chains.pop();
      chains[0] = [...last, ...first.slice(1)];
    }
  }
  return {
    pieces: chains.map((points, k) => ({ name: k === 0 ? name : `${name}~${k + 1}`, points, closed: false })),
    dropped,
  };
}
