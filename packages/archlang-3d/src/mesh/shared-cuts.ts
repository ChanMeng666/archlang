/**
 * Openings that stand on one another along their wall (card RM9.968): a light over a door, a window over a window, a
 * window that laps the doorway beside it. Each opening's cut is filled under its sill and over its head, so where two
 * cuts overlap the one would fill the other's hole. Here the overlapping cuts are parted into cells, each with every
 * opening that is cut there, and a cell is filled once, with what all of them leave (`filledRanges`).
 */
import type { Opening, Polygon } from "../scene3d/types.js";
import { pushAll } from "../many.js";
import { BoxTree } from "./box-tree.js";
import { boxOf } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

/** More overlap than this (µm², 1 mm²) is an overlap; less is the rounding of two cuts that touch. */
const LAP_UM2 = 1e6;

/** A piece of an opening's cut as the wall is built in: its plan, and how it stands to the storey above. */
interface Piece {
  poly: Polygon;
  stop: boolean;
}

/** Why an overlap is not settled: it costs more than the allowance (`work`), or the cut does not resolve (`cut`). */
export type Unread = "work" | "cut";

/** A part of the plan that the cuts of all the openings in `over` (in the storey's order) take in. */
export type Cell<P extends Piece> = P & { over: Opening[] };

/**
 * The cells of every opening whose cut overlaps another's, by the opening that builds them: a cell stands under the
 * first of its openings, and one whose parts are all under earlier openings has an empty list. An opening that is not in
 * the map overlaps none, and is built as it always was. `unread` gets each opening whose overlap is not settled, and
 * why: it is built alone too.
 */
export function sharedCells<P extends Piece>(
  openings: readonly Opening[],
  piecesOf: (o: Opening) => readonly P[],
  cuts: SlabCuts,
  arcPoints: readonly Polygon["outer"][number][] | undefined,
  unread: (o: Opening, why: Unread) => void,
): Map<string, Cell<P>[]> {
  const out = new Map<string, Cell<P>[]>();
  if (openings.length < 2) return out;
  const tree = new BoxTree<{ i: number; poly: Polygon; box: ReturnType<typeof boxOf> }>();
  const polys = openings.map((o): Polygon => ({ outer: o.cut }));
  const group = openings.map((_, i) => i);
  const root = (i: number): number => {
    let k = i;
    while (group[k] !== k) k = group[k] = group[group[k] as number] as number;
    return k;
  };
  const unsettled = new Set<number>();
  polys.forEach((poly, i) => {
    const box = boxOf(poly.outer);
    for (const other of tree.near(box)) {
      const area = cuts.shared(poly, other.poly);
      if (area === undefined) {
        unsettled.add(i);
        unsettled.add(other.i);
        // Nothing more can be read: what is left would only be refused again.
        break;
      }
      if (area > LAP_UM2) group[root(i)] = root(other.i);
    }
    tree.add({ i, poly, box });
  });
  const groups = new Map<number, number[]>();
  openings.forEach((_, i) => {
    groups.set(root(i), [...(groups.get(root(i)) ?? []), i]);
  });
  for (const members of groups.values()) {
    if (members.some((i) => unsettled.has(i))) {
      for (const i of members) unread(openings[i] as Opening, "work");
      continue;
    }
    if (members.length < 2) continue;
    const before = cuts.refused;
    const cells = partsOf(
      members.map((i) => openings[i] as Opening),
      piecesOf,
      cuts,
      arcPoints,
    );
    if (!cells) {
      for (const i of members) unread(openings[i] as Opening, cuts.refused === before ? "cut" : "work");
      continue;
    }
    for (const i of members) out.set((openings[i] as Opening).id, []);
    for (const c of cells) out.get((c.over[0] as Opening).id)?.push(c);
  }
  return out;
}

/** The pieces of `openings`, parted where they overlap, or `null` when a cut does not resolve. */
function partsOf<P extends Piece>(
  openings: readonly Opening[],
  piecesOf: (o: Opening) => readonly P[],
  cuts: SlabCuts,
  arcPoints: readonly Polygon["outer"][number][] | undefined,
): Cell<P>[] | null {
  // Two cuts of one curved wall have each their own chords: what is left between them is no part of the wall.
  const mode = openings.some((o) => o.cut.length > 4) ? "slab" : "roof";
  let cells: Cell<P>[] = [];
  for (const o of openings) {
    let rest: P[] = [...piecesOf(o)];
    const next: Cell<P>[] = [];
    for (const cell of cells) {
      if (!cuts.charge(rest.length)) return null;
      const left: P[] = [];
      let alone: Polygon[] = [cell.poly];
      const both: Polygon[] = [];
      for (const r of rest) {
        const lap = cuts.shared(cell.poly, r.poly);
        if (lap === undefined) return null;
        if (lap <= LAP_UM2) {
          left.push(r);
          continue;
        }
        const clear = cuts.cut(r.poly, [cell.poly], mode, arcPoints);
        if (!clear) return null;
        for (const poly of clear.clear) left.push({ ...r, poly });
        const kept: Polygon[] = [];
        for (const a of alone) {
          const s = cuts.cut(a, [r.poly], mode, arcPoints);
          if (!s) return null;
          pushAll(both, s.under);
          pushAll(kept, s.clear);
        }
        alone = kept;
      }
      rest = left;
      for (const poly of alone) next.push({ ...cell, poly });
      for (const poly of both) next.push({ ...cell, poly, over: [...cell.over, o] });
    }
    for (const r of rest) next.push({ ...r, over: [o] });
    cells = next;
  }
  return cells;
}

/** What of `from` … `to` the ranges of `open` leave, from the bottom up: the wall under, between and over them. */
export function filledRanges(
  from: number,
  to: number,
  open: ReadonlyArray<readonly [number, number]>,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (to <= from) return out;
  let at = from;
  for (const [z0, z1] of [...open].filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    if (z0 > at) out.push([at, Math.min(z0, to)]);
    at = Math.max(at, z1);
    if (at >= to) return out;
  }
  if (to > at) out.push([at, to]);
  return out;
}
