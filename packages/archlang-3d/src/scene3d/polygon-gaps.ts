/**
 * Why roof polygons were not read for a room they lie over (cards RM9.505, RM9.502): a narrow gap between them,
 * such as a valley leaves whose corners were rounded, or one that stops a few millimetres short of the room's edge. Nothing in the model follows from it. `polygon-carry.ts` decides
 * which roofs act, and this only says what kept them from it: which roofs, how wide the gap is and where.
 *
 * A row is written when closing the narrow gaps would be enough: the roofs that rise over the room leave it open by
 * nothing wider than {@link NARROW_UM}. A courtyard, a terrace or a missing roof is wider, and then nothing is said, not
 * even of a narrow gap beside it.
 */
import { type RoofCuts, roofField } from "../mesh/roof.js";
import { cornersOf, planArea, type SlabSplit } from "../mesh/slab.js";
import { FLOOR_OVERLAP_MIN_UM2 } from "./overlap.js";
import type { Assumption, Level, Polygon, Pt, Roof } from "./types.js";
import { contact, edged } from "./undrawn.js";

/**
 * The widest gap (µm) taken for a slip. Two outlines rounded to whole centimetres part by 14.2 mm at most, 7.1 each;
 * no opening is drawn as narrow as this.
 */
export const NARROW_UM = 20_000;
/** A width is found to this (µm). */
const WIDTH_STEP_UM = 1;
/** What the disc between two edges costs, against the rest of a `RoofCuts` allowance. */
const RADIUS_WORK = 4;
/** An edge of the gap lies on a roof's outline this near (µm): as far as a cut moves a point. */
const ON_UM = 2;

/** A room or an undrawn area that polygons of storey `from` lie over, none of them covering it alone. */
export interface PartlyCovered {
  area: { polygon: Polygon; id: string } | { polygon: Polygon; index: number };
  from: number;
  parts: ReadonlyArray<{ roof: Roof; outline: Polygon; corners: number; least: number; area: number }>;
}

type Cut = (room: Polygon, parts: readonly Polygon[], cuts: RoofCuts) => SlabSplit | null | undefined;

const lengthOf = (p: Polygon): number =>
  edged(p).edges.reduce((n, [a, b]) => n + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

/**
 * Whether `open` µm² is too much for narrow gaps between `parts` in `room`. No region has more area than its widest
 * disc's radius times its outline, and the gaps' outlines are stretches of these.
 */
const tooOpen = (open: number, room: Polygon, parts: readonly Polygon[]): boolean =>
  open > (NARROW_UM / 2) * (lengthOf(room) + parts.reduce((n, p) => n + lengthOf(p), 0));

/** An edge from (`ax`, `ay`) to (`bx`, `by`), `length` long along the unit vector (`dx`, `dy`). */
interface Side {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dx: number;
  dy: number;
  length: number;
}

/** The radius of the disc that touches one edge at (`x`, `y`), on the side of its unit normal (`nx`, `ny`), and also `s`. */
function touching(x: number, y: number, nx: number, ny: number, s: Side): number {
  const [ux, uy, vx, vy] = [s.ax - x, s.ay - y, s.bx - x, s.by - y];
  // How far ahead of the edge touched the two ends of `s` are.
  const a = ux * nx + uy * ny;
  const b = vx * nx + vy * ny;
  if (a <= 0 && b <= 0) return Infinity;
  const throughA = a > 0 ? (ux * ux + uy * uy) / (2 * a) : Infinity;
  const throughB = b > 0 ? (vx * vx + vy * vy) / (2 * b) : Infinity;
  // The normal of `s` on the side of (x, y), and the distance from its line.
  let [mx, my] = [-s.dy, s.dx];
  let from = -ux * mx - uy * my;
  if (from < 0) [mx, my, from] = [-mx, -my, -from];
  const off = 1 - (nx * mx + ny * my);
  if (off < 1e-12) return Math.min(throughA, throughB);
  const r = from / off;
  const along = (r * (nx - mx) - ux) * s.dx + (r * (ny - my) - uy) * s.dy;
  // At a shared corner the disc is a point, whatever rounding makes of where it lies.
  return along < -1e-3 ? throughA : along > s.length + 1e-3 ? throughB : r;
}

/**
 * The widest disc inside `gap` that lies against one of its edges: its diameter and its centre. `undefined` past the
 * allowance, and as soon as it is known to be wider than {@link NARROW_UM}, `Infinity`. Along one edge the radius up to
 * any other is convex, so on a stretch it is at most the smallest, over the others, of the larger of its two ends:
 * a stretch that cannot beat the best so far is dropped, any other is halved.
 */
export function widest(gap: Polygon, cuts: Pick<RoofCuts, "charge">): { width: number; at: Pt } | undefined {
  const rings = [gap.outer, ...(gap.holes ?? [])];
  /** The edges with some length, and on which side of each the gap is: 1 the left, -1 the right. */
  const sides: Array<Side & { inner: 1 | -1 }> = [];
  for (const [i, ring] of rings.entries()) {
    let turn = 0;
    const from = sides.length;
    for (const [j, [ax, ay]] of ring.entries()) {
      const [bx, by] = ring[(j + 1) % ring.length] as Pt;
      const length = Math.hypot(bx - ax, by - ay);
      turn += ax * by - bx * ay;
      if (length > 0) sides.push({ ax, ay, bx, by, dx: (bx - ax) / length, dy: (by - ay) / length, length, inner: 1 });
    }
    // An outline that runs anticlockwise has the gap on its left, a hole on its right.
    if (turn > 0 !== (i === 0)) for (let k = from; k < sides.length; k++) sides[k]!.inner = -1;
  }
  let radius = 0;
  let at = gap.outer[0] as Pt;
  for (const [k, own] of sides.entries()) {
    const [nx, ny] = [-own.dy * own.inner, own.dx * own.inner];
    /** The radius at `t` up to every edge, or `undefined` past the allowance. */
    const radii = (t: number): Float64Array | undefined => {
      if (!cuts.charge(RADIUS_WORK * sides.length)) return undefined;
      const [x, y] = [own.ax + own.dx * t, own.ay + own.dy * t];
      const all = new Float64Array(sides.length);
      let least = Infinity;
      for (let e = 0; e < sides.length; e++) {
        const r = e === k ? Infinity : touching(x, y, nx, ny, sides[e] as Side);
        all[e] = r;
        if (r < least) least = r;
      }
      if (least > radius) [radius, at] = [least, [x + nx * least, y + ny * least]];
      return all;
    };
    const [first, last] = [radii(0), radii(own.length)];
    if (!first || !last) return undefined;
    const work = [{ from: 0, to: own.length, low: first, high: last }];
    for (let w = work.pop(); w; w = work.pop()) {
      if (radius > NARROW_UM / 2 + WIDTH_STEP_UM) return { width: Infinity, at };
      const { from, to, low, high } = w;
      let most = Infinity;
      for (let e = 0; e < low.length; e++) most = Math.min(most, Math.max(low[e] as number, high[e] as number));
      if (most <= radius + WIDTH_STEP_UM / 2 || to - from <= WIDTH_STEP_UM) continue;
      const mid = (from + to) / 2;
      const half = radii(mid);
      if (!half) return undefined;
      work.push({ from, to: mid, low, high: half }, { from: mid, to, low: half, high });
    }
  }
  return { width: 2 * radius, at };
}

/** A gap between the same roofs, in as many pieces as the room cuts it into. */
interface Gap {
  roofs: Roof[];
  area: number;
  width: number;
  at: Pt;
}

/** The narrow gaps that keep these roofs from one area; none when something wider does, `undefined` past the allowance. */
function gapsOver({ area, parts }: PartlyCovered, cuts: RoofCuts, cut: Cut): Gap[] | undefined {
  const room = area.polygon;
  const whole = planArea([room]);
  const open = (ps: PartlyCovered["parts"]): boolean =>
    tooOpen(
      whole - ps.reduce((n, p) => n + p.area, 0),
      room,
      ps.map((p) => p.outline),
    );
  if (!cuts.charge(cornersOf([room]) + parts.reduce((n, p) => n + p.outline.outer.length, 0))) return undefined;
  if (open(parts)) return [];
  const rising: Array<PartlyCovered["parts"][number]> = [];
  for (const p of parts) {
    if (!cuts.charge((p.corners + cornersOf([room])) ** 2)) return undefined;
    const under = roofField([p.roof])?.underside([room]);
    if (under && under.high >= p.least) rising.push(p);
  }
  if (!rising.length || open(rising)) return [];
  const outlines = rising.map((p) => p.outline);
  const split = cut(room, outlines, cuts);
  if (split === undefined) return undefined;
  // A cut that does not resolve tells nothing of the gap.
  if (split === null) return [];
  let left = planArea(split.clear);
  if (left <= FLOOR_OVERLAP_MIN_UM2) return [];
  const sides = outlines.map(edged);
  const gaps = new Map<string, Gap>();
  for (const piece of split.clear) {
    const w = widest(piece, cuts);
    if (!w) return undefined;
    if (w.width === Infinity) return [];
    const own = edged(piece);
    const beside: number[] = [];
    for (const [i, side] of sides.entries()) {
      const run = contact(side, [own], cuts, ON_UM);
      if (run === undefined) return undefined;
      if (run > ON_UM) beside.push(i);
    }
    const key = beside.join();
    const gap = gaps.get(key);
    const size = planArea([piece]);
    if (!gap) gaps.set(key, { roofs: beside.map((i) => rising[i]!.roof), area: size, ...w });
    else {
      gap.area += size;
      if (w.width > gap.width) Object.assign(gap, w);
    }
  }
  // The largest first, down to what a room may stay open by.
  const out: Gap[] = [];
  for (const gap of [...gaps.values()].sort((a, b) => b.area - a.area)) {
    if (left <= FLOOR_OVERLAP_MIN_UM2) break;
    out.push(gap);
    left -= gap.area;
  }
  return out;
}

const rounded = (um: number, to: number): number => Math.round(um / to) / (1000 / to);

/**
 * A row for each narrow gap over the areas of `partly`, those of storey `lv`. `cuts` is an allowance of its own, so that
 * asking never changes which roofs act. Past it a row says that the rest of this storey was not looked at.
 */
export function tellGaps(
  lv: Level,
  levels: readonly Level[],
  partly: readonly PartlyCovered[],
  cuts: RoofCuts,
  cut: Cut,
  ledger: Assumption[],
): void {
  for (const p of partly) {
    const gaps = gapsOver(p, cuts, cut);
    if (!gaps) {
      ledger.push({
        kind: "roof",
        field: `gap(L${lv.level})`,
        value: "not looked for in every room: past the geometry budget",
        provenance: "derived",
        rule: "roof-polygon-gap-allowance",
      });
      return;
    }
    for (const g of gaps)
      ledger.push({
        kind: "roof",
        field: `gap(L${lv.level})`,
        value: {
          ...("id" in p.area ? { room: p.area.id } : { undrawn: p.area.index }),
          storey: (levels[p.from] as Level).level,
          roofs: g.roofs.map((r) => r.id),
          width_mm: rounded(g.width, 1),
          at_mm: [rounded(g.at[0], 100), rounded(g.at[1], 100)],
        },
        provenance: "derived",
        rule: "roof-polygon-gap",
      });
  }
}
