/**
 * The floor under an outdoor surface over a room (card RM9.558). A storey's slab is its rooms and its wall outline
 * (`slab.ts`), so a room under the terrace of the storey above had only the 50 mm surface over it, and was drawn open
 * to the sky. What of an outdoor surface lies over a room of the storey below carries the slab of its own storey too.
 *
 * Left as it was: what lies over no room, a room under a roof the plan writes for it, a void, and what the slab covers
 * already. A wall of the storey below that goes on up past this storey's floor (a chimney, a parapet written as the
 * wall's own height) is not covered either: the slab stops at its faces, and at the outer face of a closed chimney.
 *
 * Only the storey right below is read: a room further down, or a chimney that comes up from there, changes nothing.
 */
import type { Assumption, Level, Polygon, Pt } from "../scene3d/types.js";
import { pushAll } from "../many.js";
import { roofsOver, thinStrip } from "./roof.js";
import { cornersOf, inRing, planArea, rectPolygon, slabPlan } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

/** Less than this (µm², 1 cm²) of a slab is not laid. */
const LEAST_UM2 = 1e8;
const UM2_PER_MM2 = 1e6;
/** How far in from an edge (µm) a point of a piece is taken: past the rounding of a corner. */
const INSIDE_UM = 10;

/** A chimney that `wall` closes, with its inside; `undefined` for any other wall. */
export type StackOf = (wall: Level["walls"][number], lv: Level, cuts: SlabCuts) => { plan: Polygon } | undefined;

export interface StoreySlab {
  region: Polygon[];
  pieces: Polygon[];
  /**
   * What the outdoor surfaces added to `pieces`, and the ids of the walls below that go on up past it. Those touch it
   * all round, so a check that takes an edge for covered must read the slab without it.
   */
  added?: { parts: Polygon[]; past: ReadonlySet<string> };
}

/**
 * Whether `piece` of the laid slab is of what outdoor surfaces added: a point of it, a hair in from the middle of its
 * longest edge, lies in one of the `parts`. The slab's pieces do not overlap, so one point tells. `false` when `cuts`
 * does not reach: the piece then counts as slab like any other.
 */
export function withinAdded(piece: Polygon, parts: readonly Polygon[], cuts: SlabCuts): boolean {
  const ring = piece.outer;
  if (!cuts.charge(2 * cornersOf([piece]) + cornersOf(parts))) return false;
  let [a, b, long] = [ring[0] as Pt, ring[0] as Pt, 0];
  for (const [i, p] of ring.entries()) {
    const q = ring[(i + 1) % ring.length] as Pt;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > long) [a, b, long] = [p, q, len];
  }
  if (!long) return false;
  const [nx, ny] = [(-(b[1] - a[1]) / long) * INSIDE_UM, ((b[0] - a[0]) / long) * INSIDE_UM];
  const inPoly = (p: Pt, poly: Polygon): boolean =>
    inRing(p, poly.outer) && !(poly.holes ?? []).some((h) => inRing(p, h));
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sides: Pt[] = [
    [mid[0] + nx, mid[1] + ny],
    [mid[0] - nx, mid[1] - ny],
  ];
  const at = sides.find((p) => inPoly(p, piece));
  return !!at && parts.some((p) => inPoly(at, p));
}

/**
 * The slab of the storey at `at`, what outdoor surfaces over a room add to it included, `null` when `pay` refuses.
 * Without an outdoor surface over a room it is {@link slabPlan} itself. Every cut is paid for in `cuts`: a surface it
 * does not reach is left without a slab, and the ledger says so. `carried`: roofs over the storey below that its
 * `Level.carried` does not name yet.
 */
export function storeySlab(
  levels: readonly Level[],
  at: number,
  ledger: Assumption[],
  cuts: SlabCuts,
  {
    pay,
    stackOf,
    carried = [],
  }: { pay?: (n: number) => boolean; stackOf?: StackOf; carried?: readonly Polygon[] } = {},
): StoreySlab | null {
  const lv = levels[at] as Level;
  const below = levels[at - 1];
  const own = slabPlan(lv, ledger, pay);
  if (!own || !below?.floors.length || !lv.outdoor.length) return own;
  const rooms = below.floors.map((f) => f.polygon);
  const taken: Polygon[] = [
    ...own.region,
    ...carried,
    ...roofsOver(below, levels).flatMap((r) =>
      r.planes ? r.planes.map((p): Polygon => ({ outer: p.ring })) : [{ outer: r.ring }],
    ),
    ...lv.voids.map((v) => rectPolygon([v.at[0], v.at[1], v.at[0] + v.size.w, v.at[1] + v.size.h])),
  ];
  const past = below.walls.filter((w) => w.height > lv.elevation - below.elevation);
  /** Whether the walls that go on up were all read. */
  let read: boolean | undefined;
  const readPast = (): boolean => {
    const before = cuts.refused;
    for (const w of past) {
      pushAll(taken, w.footprint);
      const stack = stackOf?.(w, below, cuts);
      if (stack) taken.push(stack.plan);
    }
    return cuts.refused === before;
  };
  const [region, pieces, parts] = [[...own.region], [...own.pieces], [] as Polygon[]];
  for (const o of lv.outdoor) {
    const over = cuts.cut(o.polygon, rooms, "roof");
    if (over && !over.under.length) continue;
    read ??= readPast();
    const free = read ? over?.under.map((p) => cuts.cut(p, taken, "roof")) : undefined;
    const row = { kind: "slab", id: o.id, field: `under_outdoor(L${lv.level})` } as const;
    if (!free || free.includes(null)) {
      ledger.push({
        ...row,
        value: "not laid: what of it lies over a room could not be cut",
        provenance: "default",
        rule: "slab-under-outdoor-unresolved",
      });
      continue;
    }
    const laid = free.flatMap((s) => s?.clear ?? []).filter((p) => planArea([p]) > LEAST_UM2 && !thinStrip(p));
    if (!laid.length) continue;
    for (const p of laid) {
      region.push(p);
      pieces.push(p);
      parts.push(p);
      taken.push(p);
    }
    ledger.push({
      ...row,
      value: { area_mm2: Math.round(planArea(laid) / UM2_PER_MM2), over_storey: below.level },
      provenance: "derived",
      rule: "slab-under-outdoor",
    });
  }
  if (!parts.length) return { region, pieces };
  return { region, pieces, added: { parts, past: new Set(past.map((w) => w.id)) } };
}
