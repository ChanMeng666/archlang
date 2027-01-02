/**
 * Where an edge of the access graph is measured, and how much of a pair of leaves is open (`./door-pairs.ts` joins them).
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this.
 */
import type { Point } from "../ast.js";
import type { AccessEdge } from "../analyze.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { maxOf } from "../many.js";
import { DEFAULT_CLEAR_ALLOWANCE_MM } from "./connectors.js";

/** A door as the widths of its leaf are read here. */
interface LeafWidths {
  width: number;
  leaf?: number;
  clearOpening?: number;
}

/** Does the door state a size of its own, so that `width` is not all there is to read? */
const stated = (d: LeafWidths | undefined): boolean => d?.leaf !== undefined || d?.clearOpening !== undefined;

/** The clear width of one hinged leaf: as written, or less the allowance. */
const ownClear = (d: LeafWidths): number =>
  d.clearOpening ?? Math.max(0, (d.leaf ?? d.width) - DEFAULT_CLEAR_ALLOWANCE_MM);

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
  byId: { get(id: string): LeafWidths | undefined },
): number | undefined {
  if (!e.leaves) return undefined;
  const [a, b] = e.leaves.map((id) => byId.get(id));
  // Both leaves as they are, less what the one that gives up more does.
  if (a && b && (stated(a) || stated(b))) {
    const [la, lb] = [a.leaf ?? a.width, b.leaf ?? b.width];
    return la + lb - Math.max(la - ownClear(a), lb - ownClear(b));
  }
  const wider = maxOf(e.leaves.map((id) => byId.get(id)?.width ?? 0));
  return e.nominalWidth - (wider - e.estimatedClearWidth);
}

/**
 * {@link pairSpan} of a `door … double`, walked only where furniture leaves less than one leaf's
 * width of its middle (card RM9.519).
 * `undefined` for any other door: only one panel of a `sliding` or `glazed_sliding` door is open at a time.
 */
export function doubleSpan(
  e: Pick<AccessEdge, "doorId" | "leaves" | "nominalWidth" | "estimatedClearWidth" | "clearOpening" | "on">,
  byId: { get(id: string): (LeafWidths & { doorKind?: string }) | undefined },
): number | undefined {
  const d = byId.get(e.doorId);
  if (e.leaves || e.on || d?.doorKind !== "double") return undefined;
  // Written, it is the width of both leaves open already.
  if (e.clearOpening !== undefined) return undefined;
  if (d.leaf !== undefined) return d.leaf + e.estimatedClearWidth;
  return e.nominalWidth - (e.nominalWidth / 2 - e.estimatedClearWidth);
}

/**
 * What one leaf of a `double` door leaves of its written `clear opening`, which is the width with both open: half
 * of it. The walk reads this where furniture stands before part of the doorway. `undefined` for any other door.
 */
export function oneLeafClear(
  e: Pick<AccessEdge, "doorId" | "clearOpening" | "on">,
  byId: { get(id: string): (LeafWidths & { doorKind?: string }) | undefined },
): number | undefined {
  if (e.on || e.clearOpening === undefined || byId.get(e.doorId)?.doorKind !== "double") return undefined;
  return e.clearOpening / 2;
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
  byId: { get(id: string): (LeafWidths & { at: Point }) | undefined },
): NarrowerLeaf | undefined {
  const [a, b] = (e.leaves ?? []).map((id) => byId.get(id));
  if (!a || !b) return undefined;
  const sized = stated(a) || stated(b);
  const size = (d: LeafWidths): number => (sized ? ownClear(d) : d.width);
  if (size(a) === size(b)) return undefined;
  const [wide, narrow] = size(a) > size(b) ? [a, b] : [b, a];
  const dx = wide.at.x - narrow.at.x;
  const dy = wide.at.y - narrow.at.y;
  const len = Math.hypot(dx, dy);
  const clear = sized ? ownClear(narrow) : Math.max(0, narrow.width - (wide.width - e.estimatedClearWidth));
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
