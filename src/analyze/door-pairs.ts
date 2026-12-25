/**
 * A pair of door leaves written by hand is one doorway (RM1.3c, ruling RM-D137): two hinged `door`s
 * on one straight run of wall, each hinged on its outer jamb, whose leaves close onto one shared
 * latch jamb. A person passes through it as through a `door … double`, so the access graph gives it
 * ONE edge ({@link pairLeaves}) and every reader of that edge measures the pair's own span
 * ({@link edgeConnector}). Its threshold is walked across its whole width ({@link pairSpan}): either
 * leaf is a way through when furniture stands before the other, as at a `double` door
 * ({@link doubleSpan}). The two `door`s stay two elements everywhere else: what is drawn, and
 * the rules about one leaf (its swing, its width), do not read this module.
 *
 * The pair is the one `isDoubleDoorPair` (`src/geometry/swing-overlap.ts`) names, read here off the
 * doors' positions along their run: that module is kept out of the compile path, which this one is
 * on (the caption counts the entrances). `test/door-leaf-pairs.test.ts` holds the two together.
 */
import type { Point } from "../ast.js";
import type { AccessEdge } from "../analyze.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor } from "../ir.js";
import { maxOf } from "../many.js";

/** The ids of the door, opening or leaves an edge stands for: both leaves of a pair, in source order. */
export const edgeIds = (e: Pick<AccessEdge, "doorId" | "leaves">): readonly string[] => e.leaves ?? [e.doorId];

/** {@link edgeIds} as a hint names them, each written by `quote` (bare by default). */
export const edgeNames = (
  e: Pick<AccessEdge, "doorId" | "leaves">,
  quote: (id: string) => string = (id) => id,
): string => edgeIds(e).map(quote).join(" and ");

/**
 * The connector an edge is measured at: the element itself, or, for a pair of leaves, its first leaf
 * standing on the pair's whole span (its centre and both widths). `undefined` when `byId` has none.
 */
export function edgeConnector<C extends { at: Point; width: number }>(
  e: Pick<AccessEdge, "doorId" | "leaves">,
  byId: { get(id: string): C | undefined },
): C | undefined {
  const a = byId.get(e.doorId);
  const b = e.leaves && byId.get(e.leaves[1]);
  if (!a || !b) return a;
  // The leaves meet end to end, so their centres are half of each width apart; the span's centre
  // lies off their midpoint by a quarter of the difference, toward the wider leaf.
  const width = a.width + b.width;
  const k = 0.5 + (b.width - a.width) / (2 * width);
  return { ...a, at: { x: a.at.x + (b.at.x - a.at.x) * k, y: a.at.y + (b.at.y - a.at.y) * k }, width };
}

/**
 * How much of a pair's doorway is open with both leaves open: the doorway less the one allowance its
 * clear width gives up. It is what the walk probes across ({@link AccessEdge.estimatedClearWidth}
 * stays one leaf's): a fixture before one leaf leaves the other to walk through. `undefined` for an
 * edge that is no pair.
 */
export function pairSpan(
  e: Pick<AccessEdge, "doorId" | "leaves" | "nominalWidth" | "estimatedClearWidth">,
  byId: { get(id: string): { width: number } | undefined },
): number | undefined {
  if (!e.leaves) return undefined;
  const wider = maxOf(e.leaves.map((id) => byId.get(id)?.width ?? 0));
  return e.nominalWidth - (wider - e.estimatedClearWidth);
}

/**
 * {@link pairSpan} of a `door … double`, walked only where furniture leaves less than one leaf's
 * width of its middle (card RM9.519).
 * `undefined` for any other door: only one panel of a `glazed_sliding` door is open at a time.
 */
export function doubleSpan(
  e: Pick<AccessEdge, "doorId" | "leaves" | "nominalWidth" | "estimatedClearWidth" | "on">,
  byId: { get(id: string): { width: number; doorKind?: string } | undefined },
): number | undefined {
  if (e.leaves || e.on || byId.get(e.doorId)?.doorKind !== "double") return undefined;
  return e.nominalWidth - (e.nominalWidth / 2 - e.estimatedClearWidth);
}

/** The narrower leaf of an unequal pair ({@link narrowerLeaf}). */
export interface NarrowerLeaf {
  /** Its own clear width, by the allowance its edge gives up. */
  clear: number;
  /** Does furniture leave only this leaf to walk through? `spots` are the places inside the doorway a
   *  body of radius `bodyRadius` can stand on one side of it. */
  isLeft(spots: readonly Point[], bodyRadius: number): boolean;
}

/**
 * The narrower leaf of a pair whose two widths differ: an edge's clear width is the wider leaf's, so
 * where furniture leaves only this one to walk through the walk reads this one's (card RM9.519).
 * `undefined` for an edge that is no pair, and for equal leaves.
 *
 * It is the one left when a body can stand before it and what is left of the wider leaf is less than
 * its clear width. A body that stands somewhere has its radius free on both sides, so each unbroken
 * run of spots before the wider leaf leaves that leaf open from a radius short of the run to a radius
 * past it, inside the leaf.
 */
export function narrowerLeaf(
  e: Pick<AccessEdge, "doorId" | "leaves" | "estimatedClearWidth">,
  byId: { get(id: string): { at: Point; width: number } | undefined },
): NarrowerLeaf | undefined {
  const [a, b] = (e.leaves ?? []).map((id) => byId.get(id));
  if (!a || !b || a.width === b.width) return undefined;
  const [wide, narrow] = a.width > b.width ? [a, b] : [b, a];
  const dx = wide.at.x - narrow.at.x;
  const dy = wide.at.y - narrow.at.y;
  const len = Math.hypot(dx, dy);
  const clear = Math.max(0, narrow.width - (wide.width - e.estimatedClearWidth));
  // Millimetres from the jamb the leaves share into the wider leaf; the narrower one is below zero.
  const into = (p: Point): number => ((p.x - narrow.at.x) * dx + (p.y - narrow.at.y) * dy) / len - narrow.width / 2;
  return {
    clear,
    isLeft: (spots, bodyRadius) => {
      const along = spots.map(into).sort((p, q) => p - q);
      if (!(along[0]! <= VERTEX_EPS)) return false;
      let widest = 0;
      let from: number | undefined;
      let last = 0;
      for (const p of along) {
        if (p <= VERTEX_EPS) continue;
        if (from === undefined || p - last > bodyRadius) from = p;
        last = p;
        widest = Math.max(widest, Math.min(wide.width, p + bodyRadius) - Math.max(0, from - bodyRadius));
      }
      return widest < clear;
    },
  };
}

/** A hinged leaf on a straight run: its latch jamb, and the way from there to its hinge. */
interface Leaf {
  i: number;
  latch: Point;
  toHinge: Point;
}

/** Unpaired leaves kept at one latch jamb. A doorway has two; more are doors drawn over one another,
 *  and the count keeps a stack of them from being compared pair by pair. */
const MAX_LEAVES_AT_A_JAMB = 16;

/** The whole millimetres a coordinate rounds to, both of them within {@link VERTEX_EPS} of a half. */
const nearMm = (v: number): number[] => [...new Set([Math.round(v - VERTEX_EPS), Math.round(v + VERTEX_EPS)])];

/** Do two leaves close onto one point from opposite ways along one line (`isDoubleDoorPair`)? */
const closeOntoOne = (p: Leaf, q: Leaf): boolean =>
  Math.hypot(p.latch.x - q.latch.x, p.latch.y - q.latch.y) <= VERTEX_EPS &&
  p.toHinge.x * q.toHinge.x + p.toHinge.y * q.toHinge.y < 0 &&
  Math.abs(p.toHinge.x * q.toHinge.y - p.toHinge.y * q.toHinge.x) / Math.hypot(p.toHinge.x, p.toHinge.y) <= VERTEX_EPS;

/**
 * `edges` with the two leaves of each pair joined into one edge, at the first leaf's place and with
 * its id: `leaves` names both, `nominalWidth` is the whole doorway, and `estimatedClearWidth` is the
 * wider leaf's (one active leaf, as a `double` door is read). `edges[i]` is `doors[i]`'s edge for
 * every door, whatever follows. A pair is joined only where its leaves hang in one wall along one
 * straight line (a point of the wall where it does not turn may lie between them), join the same two
 * spaces, open onto the same balcony or none (`balconyOf`), and neither is ambiguous, straddles two
 * rooms or stands on a stair landing.
 *
 * A leaf is looked up by its wall and the millimetre its latch jamb stands in, so each door meets
 * only the unpaired leaves closing there. The same array when there is no pair.
 */
export function pairLeaves(
  edges: AccessEdge[],
  doors: readonly RDoor[],
  balconyOf: (d: RDoor) => unknown = () => undefined,
): AccessEdge[] {
  const waiting = new Map<string, Leaf[]>();
  const joined = new Map<number, AccessEdge>();
  const dropped = new Set<number>();
  doors.forEach((d, i) => {
    const h = d.host;
    if (!h || h.arc || d.on || (d.doorKind !== undefined && d.doorKind !== "hinged")) return;
    const len = Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y);
    if (!(len > 0)) return;
    // Hinged `left`, the leaf hangs on the jamb nearer the run's start and closes onto the far one.
    const k = ((d.hinge === "left" ? 1 : -1) * d.width) / (2 * len);
    const half = { x: (h.b.x - h.a.x) * k, y: (h.b.y - h.a.y) * k };
    const leaf: Leaf = {
      i,
      latch: { x: d.at.x + half.x, y: d.at.y + half.y },
      toHinge: { x: -2 * half.x, y: -2 * half.y },
    };
    const keyAt = (x: number, y: number): string => `${h.wallId}|${x},${y}`;
    for (const x of nearMm(leaf.latch.x))
      for (const y of nearMm(leaf.latch.y)) {
        const there = waiting.get(keyAt(x, y));
        const at = there?.findIndex((p) => closeOntoOne(p, leaf) && sameWay(p.i, i)) ?? -1;
        if (at < 0) continue;
        const first = there!.splice(at, 1)[0]!.i;
        const a = edges[first]!;
        const b = edges[i]!;
        joined.set(first, {
          ...a,
          leaves: [a.doorId, b.doorId],
          nominalWidth: a.nominalWidth + b.nominalWidth,
          estimatedClearWidth: Math.max(a.estimatedClearWidth, b.estimatedClearWidth),
        });
        dropped.add(i);
        return;
      }
    const key = keyAt(Math.round(leaf.latch.x), Math.round(leaf.latch.y));
    const list = waiting.get(key);
    if (!list) waiting.set(key, [leaf]);
    else if (list.length < MAX_LEAVES_AT_A_JAMB) list.push(leaf);
  });
  return joined.size === 0 ? edges : edges.map((e, i) => joined.get(i) ?? e).filter((_, i) => !dropped.has(i));

  /** Do two leaves join the same two spaces, with nothing about either left open? */
  function sameWay(i: number, j: number): boolean {
    const a = edges[i]!;
    const b = edges[j]!;
    return (
      !a.ambiguous &&
      !b.ambiguous &&
      !a.straddles &&
      !b.straddles &&
      a.onto === b.onto &&
      a.closedGround === b.closedGround &&
      a.between.every((n) => b.between.includes(n)) &&
      b.between.every((n) => a.between.includes(n)) &&
      (!a.exterior || balconyOf(doors[i]!) === balconyOf(doors[j]!))
    );
  }
}
