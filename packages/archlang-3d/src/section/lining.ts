/**
 * The finished lining under a pitched roof, where a section cuts it (card RM9.315): one thin line, as the plan
 * declares it (`roof … ceiling`), opened at each roof window and at each floor void over it, with the sides of those
 * openings. The preview shows no lining, so none of this comes from the mesh.
 *
 * A roof window's sides stand square to the slope. They run from the room side of its frame, whose outer faces the
 * preview sets plumb through the roof, to the lining. Behind a floor in between, the lining goes on. A floor void's are plumb, from the slab over it to the lining.
 * Only what the plane cuts is here: no lining and no opening beyond it.
 */
import { heightOf, ROOF_BUILDUP_MM } from "../mesh/roof.js";
import { isLevelSlope } from "../mesh/sloped-pieces.js";
import type { Surface } from "../scene3d/roof-valleys.js";
import type { Level, Pt, Um } from "../scene3d/types.js";
import type { Band } from "./envelope.js";

/** `[u0, z0, u1, z1]` in µm, as a `ViewLine`'s. */
export type LiningLine = readonly [Um, Um, Um, Um];

/** What of one storey is read. */
export interface Lined {
  level: Level;
  /** Each roof's lining, by its id: the core's `ceiling` patches, mm over the storey's floor. */
  linings: ReadonlyMap<string, readonly Surface[]>;
  /** The underside of the slab over the storey, where it has one. */
  slabFoot?: Um;
  /** The voids in that slab. */
  voids: Level["voids"];
  /** The surfaces of the dormers that declare no lining, in a roof that does. */
  bare: ReadonlyArray<{ roof: string; surface: Surface }>;
}

export interface CutLining {
  lines: LiningLine[];
  /** `L<level>/<id>` of every roof a line of whose lining is drawn, and of every roof window with a side. */
  roofs: Set<string>;
  windows: Set<string>;
  /** The roof windows all of whose way to the lining a floor crosses: neither sides nor an opening. */
  barred: Set<string>;
  /** The roofs whose lining lies, in part, inside the thickness the roof is drawn at. */
  buried: Set<string>;
  /** The roofs whose lining is cut together with a dormer that declares none: it ends free at the dormer's sides. */
  loose: Set<string>;
}

const MM = 1000;
/** What is shorter than this (µm) is a rounding, and is not drawn. */
const LEAST_UM = 100;
/** Two things this near (µm) are at one place: each is rounded, or worked out from what was. */
const NEAR_UM = 2;

type P = readonly [u: number, z: number];
/** Not below 0 on the side that is kept: affine in `u` and `z`. */
type Half = (p: P) => number;
type Piece = readonly [P, P];

const along = ([a, b]: Piece, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** The part of `s` inside every one of `halves` (a convex shape), as its two parameters. */
function within(s: Piece, halves: readonly Half[]): readonly [number, number] | undefined {
  let [t0, t1] = [0, 1];
  for (const f of halves) {
    const [a, b] = [f(s[0]), f(s[1])];
    if (a < 0 && b < 0) return undefined;
    if (a < 0) t0 = Math.max(t0, a / (a - b));
    else if (b < 0) t1 = Math.min(t1, a / (a - b));
  }
  return t0 < t1 ? [t0, t1] : undefined;
}
/** `s` without what lies inside any of `shapes`: each is read once, however many pieces are left. */
function without(s: Piece, shapes: ReadonlyArray<readonly Half[]>): Piece[] {
  const gone = shapes.flatMap((halves) => within(s, halves) ?? []);
  if (gone.length === 0) return [s];
  const spans = Array.from({ length: gone.length / 2 }, (_, i) => [gone[2 * i], gone[2 * i + 1]] as [number, number]);
  spans.sort((a, b) => a[0] - b[0]);
  const out: Piece[] = [];
  let from = 0;
  for (const [t0, t1] of spans) {
    if (t0 > from) out.push([along(s, from), along(s, t0)]);
    from = Math.max(from, t1);
  }
  if (from < 1) out.push([along(s, from), s[1]]);
  return out;
}
const longEnough = ([a, b]: Piece): boolean => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) >= LEAST_UM;

/** What the cut line `d = 0` crosses of a patch, as pieces in the view. A side that lies on it belongs to one patch only. */
function crossed(ring: readonly { x: number; y: number }[], z: readonly number[], view: (p: Pt) => Pt, e: Um): Piece[] {
  const at = ring.map((p, i): readonly [number, number, number] => {
    const [u, d] = view([p.x * MM, p.y * MM]);
    return [u, d, e + (z[i] as number) * MM];
  });
  const hits: P[] = [];
  at.forEach((a, i) => {
    const b = at[(i + 1) % at.length] as (typeof at)[number];
    if (a[1] < 0 === b[1] < 0) return;
    const t = a[1] / (a[1] - b[1]);
    hits.push([a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]);
  });
  hits.sort((p, q) => p[0] - q[0]);
  const out: Piece[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i] as P, hits[i + 1] as P]);
  return out;
}

/** How far `p` is to the left of `s`, times its length: over it, where `s` runs to the right. No slope is divided by. */
const leftOf =
  ([a, b]: Piece): Half =>
  (p) =>
    (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

const height = ([a, b]: Piece, u: number): number => a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);

/** `s` where it stands over one of `floor`: over its line, not under it, and only where there is one. */
function above(s: Piece, floor: readonly Piece[], spend: (n: number) => boolean): Piece[] {
  if (!spend(floor.length)) return [];
  const [u0, u1] = [Math.min(s[0][0], s[1][0]) - NEAR_UM, Math.max(s[0][0], s[1][0]) + NEAR_UM];
  const under = floor.filter(([a, b]) => b[0] > a[0] && a[0] <= u1 && b[0] >= u0);
  if (!spend(3 * (under.length + 1) * under.length)) return [];
  const cuts = [0, 1];
  const [du, dz] = [s[1][0] - s[0][0], s[1][1] - s[0][1]];
  const add = (t: number): void => {
    if (t > 0 && t < 1) cuts.push(t);
  };
  for (const f of under) {
    if (du !== 0) for (const p of f) add((p[0] - s[0][0]) / du);
    // Where the two lines meet: the height of `s` over `f` is affine along `s`.
    const [h0, h1] = [s[0][1] - height(f, s[0][0]), s[0][1] + dz - height(f, s[1][0])];
    if (h0 !== h1) add(h0 / (h0 - h1));
  }
  cuts.sort((a, b) => a - b);
  const out: Piece[] = [];
  let from: number | undefined;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [t0, t1] = [cuts[i] as number, cuts[i + 1] as number];
    if (t0 === t1) continue;
    const [u, h] = along(s, (t0 + t1) / 2);
    // Two patches that meet share a corner rounded in each: one that ends a µm short still holds a plumb side there.
    const over = under.some((f) => u >= f[0][0] - NEAR_UM && u <= f[1][0] + NEAR_UM && h >= height(f, u));
    if (over) from ??= t0;
    if (from !== undefined && !(over && i + 2 < cuts.length)) {
      out.push([along(s, from), along(s, over ? t1 : t0)]);
      from = undefined;
    }
  }
  return out;
}

/** The part of a convex shape inside every one of `halves`. */
function clipped(ring: readonly P[], halves: readonly Half[]): P[] {
  let out = [...ring];
  for (const f of halves) {
    const at = out.map(f);
    out = out.flatMap((a, i): P[] => {
      const [b, fa, fb] = [out[(i + 1) % out.length] as P, at[i] as number, at[(i + 1) % out.length] as number];
      const keep = fa >= 0 ? [a] : [];
      return fa >= 0 === fb >= 0 ? keep : [...keep, along([a, b], fa / (fa - fb))];
    });
  }
  return out;
}

/** A stretch across a window's way to the lining that a floor stands in, and the lowest point of that at either end. */
interface Shade {
  v0: number;
  v1: number;
  low0: P;
  low1: P;
}

/** The plumb steps between two patches of the lining that end at one place with different heights: a dormer's sides, a wing's. */
function steps(floor: ReadonlyArray<{ roof: string; piece: Piece }>): Array<{ roof: string; piece: Piece }> {
  const ends = floor.flatMap(({ roof, piece }) => [
    { u: piece[0][0], z: piece[0][1], first: true, roof },
    { u: piece[1][0], z: piece[1][1], first: false, roof },
  ]);
  ends.sort((a, b) => a.u - b.u);
  const out: Array<{ roof: string; piece: Piece }> = [];
  for (let i = 0; i < ends.length; ) {
    let j = i + 1;
    while (j < ends.length && (ends[j] as { u: number }).u - (ends[i] as { u: number }).u <= NEAR_UM) j++;
    const here = ends.slice(i, j).sort((a, b) => a.z - b.z);
    i = j;
    // Those that meet at one height, one ending where the other starts, are one line. What is left on either side is the step.
    const left: typeof here = [];
    for (const one of here) {
      const last = left[left.length - 1];
      if (last && last.first !== one.first && one.z - last.z < LEAST_UM) left.pop();
      else left.push(one);
    }
    const [a, b] = left;
    if (left.length === 2 && a && b && a.first !== b.first)
      out.push({
        roof: a.roof,
        piece: [
          [a.u, a.z],
          [a.u, b.z],
        ],
      });
  }
  return out;
}

function push<T>(to: Map<number, T[]>, k: number, v: T): void {
  const had = to.get(k);
  if (had) had.push(v);
  else to.set(k, [v]);
}

/** The structure cut on the sheet but for the roofs, as convex shapes, and where each storey's own roofs are cut. */
function cutsOf(bands: readonly Band[], pay: (n: number) => boolean) {
  const solid: Array<{ halves: Half[]; ring: P[]; slab: boolean }> = [];
  const filled = new Map<number, Half[][]>();
  const over = new Map<number, Array<[number, number]>>();
  for (const b of bands) {
    if (!pay(b.cells.length)) return undefined;
    for (const c of b.cells) {
      if (!c.cut) continue;
      const [a0, a1] = [c.top?.u0 ?? c.u0, c.top?.u1 ?? c.u1];
      const roof = /^L(-?\d+)\/roof:/.exec(c.key);
      // A roof window's frame and glass close the roof over the lining, and are no structure.
      if (roof) push(over, Number(roof[1]), [Math.min(c.u0, a0), Math.max(c.u1, a1)]);
      if (c.cls !== "structure") continue;
      const high = b.z1 - b.z0;
      const side = (z: number, u0: number, u1: number): number => u0 + ((u1 - u0) * (z - b.z0)) / high;
      /** Inside the cut, or no more than `by` µm outside it. */
      const grown = (by: number): Half[] => [
        ([, z]) => z - b.z0 + by,
        ([, z]) => b.z1 - z + by,
        ([u, z]) => u - side(z, c.u0, a0) + by,
        ([u, z]) => side(z, c.u1, a1) - u + by,
      ];
      // A dormer's side boards are no part of the roof's thickness: its lining runs through them.
      if (roof && !c.key.endsWith(":cheek")) push(filled, Number(roof[1]), grown(-LEAST_UM));
      else if (!roof)
        solid.push({
          // What lies on a face is the cut's own line.
          halves: grown(NEAR_UM),
          ring: [
            [c.u0, b.z0],
            [c.u1, b.z0],
            [a1, b.z1],
            [a0, b.z1],
          ],
          slab: /^L-?\d+\/slab:/.test(c.key),
        });
    }
  }
  for (const [k, list] of over) {
    list.sort((p, q) => p[0] - q[0]);
    const one: Array<[number, number]> = [];
    for (const [a, b] of list) {
      const last = one[one.length - 1];
      if (last && a <= last[1] + LEAST_UM) last[1] = Math.max(last[1], b);
      else one.push([a, b]);
    }
    over.set(k, one);
  }
  return { solid, over, filled };
}

/** The voids of a slab the plane cuts, as stretches: those that touch or overlap are one opening. */
function holes(voids: Lined["voids"], toView: (p: Pt) => Pt): Array<[number, number]> {
  const cut = voids.flatMap((v): Array<[number, number]> => {
    const [p, q] = [toView(v.at), toView([v.at[0] + v.size.w, v.at[1] + v.size.h])];
    return p[1] < 0 === q[1] < 0 ? [] : [[Math.min(p[0], q[0]), Math.max(p[0], q[0])]];
  });
  cut.sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of cut) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + NEAR_UM) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * The lining lines a section cuts. `drawn` says whether a roof window (`<id>(L<level>)`) is on the sheet: one that is
 * not opens nothing. `pay` is asked for each piece against each shape before it is read; `undefined` once it refuses.
 */
export function cutLining(
  storeys: readonly Lined[],
  toView: (p: Pt) => Pt,
  bands: readonly Band[],
  drawn: ReadonlySet<string>,
  pay: (n: number) => boolean,
): CutLining | undefined {
  const out: CutLining = {
    lines: [],
    roofs: new Set(),
    windows: new Set(),
    barred: new Set(),
    buried: new Set(),
    loose: new Set(),
  };
  const cuts = cutsOf(bands, pay);
  if (!cuts) return undefined;
  const floors = cuts.solid.filter((o) => o.slab);
  let spent = false;
  const spend = (n: number): boolean => {
    spent ||= !pay(n);
    return !spent;
  };
  /** The plan point of the cut line at `u`: the view's axes are square and as long as the plan's. */
  const [[, depth], x1, y1] = [toView([0, 0]), toView([1, 0]), toView([0, 1])];
  const [ux, uy, dx, dy] = [x1[0], y1[0], x1[1] - depth, y1[1] - depth];
  const planAt = (u: number): Pt => [ux * u - dx * depth, uy * u - dy * depth];

  for (const { level, linings, slabFoot, voids, bare } of storeys) {
    const e = level.elevation;
    const floor: Array<{ roof: string; piece: Piece }> = [];
    for (const [roof, patches] of linings) {
      if (!pay(patches.reduce((n, s) => n + s.ring.length, 1))) return undefined;
      for (const s of patches)
        for (const piece of crossed(s.ring, s.z, toView, e)) if (longEnough(piece)) floor.push({ roof, piece });
    }
    if (floor.length === 0) continue;
    const lining = floor.map((f) => f.piece);
    if (!spend(bare.reduce((n, d) => n + d.surface.ring.length, 0))) return undefined;
    for (const { roof, surface } of bare)
      if (linings.has(roof) && crossed(surface.ring, surface.z, toView, e).some(longEnough))
        out.loose.add(`L${level.level}/${roof}`);
    /** What the lining is open in, each a convex shape, and the sides of those openings. */
    const open: Half[][] = [];
    const sides: Array<{ window?: string; piece: Piece }> = [];
    const clear = (piece: Piece): Piece[] =>
      spend(cuts.solid.length)
        ? without(
            piece,
            cuts.solid.map((o) => o.halves),
          )
        : [];

    for (const w of level.roofWindows ?? []) {
      if (!drawn.has(`${w.id}(L${level.level})`)) continue;
      const plane = level.roofs.find((r) => r.id === w.roof)?.planes?.[w.plane];
      if (!plane) continue;
      const z = heightOf(plane.ring, plane.z);
      const o = w.footprint[0] as Pt;
      // Rounded heights on a clipped roof can give a level direction a small apparent slope.
      // Use the same gradient for the shaft's depth test and the projection onto its foot.
      const slope = (p: Pt): number => {
        const g = (z(p) - z(o)) / 1e6;
        return isLevelSlope(g) ? 0 : g;
      };
      const [gx, gy] = [slope([o[0] + 1e6, o[1]]), slope([o[0], o[1] + 1e6])];
      const top: Half = ([u, h]) => e + z(planAt(u)) - h;
      const under: Half = (p) => top(p) - ROOF_BUILDUP_MM * MM;
      /** The place on the roof's underside a point is square under. */
      const foot = (p: P): Pt => {
        const [x, y] = planAt(p[0]);
        const t = under(p) / (1 + gx * gx + gy * gy);
        return [x - t * gx, y - t * gy];
      };
      const n = w.footprint.length;
      const fore = toView(o)[1] < 0;
      let straddles = false;
      const area = w.footprint.reduce((s, p, i) => {
        const q = w.footprint[(i + 1) % n] as Pt;
        straddles ||= toView(q)[1] < 0 !== fore;
        return s + (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
      }, 0);
      // If the shaft keeps the frame's depth, both must straddle the cut as in crossed(): d < 0 on
      // the viewer's side, d >= 0 beyond. A shaft leaning in depth can be cut past the frame.
      if (gx * dx + gy * dy === 0 && !straddles) continue;
      /** Inside each side of the window: how far, in µm of plan. */
      const inside = w.footprint.map((a, i) => {
        const b = w.footprint[(i + 1) % n] as Pt;
        const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
        const k = Math.sign(area) / Math.hypot(ex, ey);
        return (p: Pt): number => k * (ex * (p[1] - a[1]) - ey * (p[0] - a[0]));
      });
      const shaft = inside.map(
        (f): Half =>
          (p) =>
            f(foot(p)),
      );
      // Within the roof thickness the opening is plumb, even when the shaft below leans.
      if (straddles) {
        const hole = inside.map(
          (f): Half =>
            (p) =>
              f(planAt(p[0])),
        );
        open.push([...hole, top, (p) => -under(p)]);
      }
      const id = `L${level.level}/${w.id}`;

      // What floors stand in the window's way to the lining, by where it is across that way: `v` is level along the slope's
      // own square as the sheet shows it, so a shade has the same `v` all the way down.
      const lean = -(gx * ux + gy * uy);
      const across = ([u, h]: P): number => u - lean * (h - e);
      if (!spend(cuts.solid.length)) return undefined;
      const way = [...shaft, under];
      const inWay = floors.flatMap(({ ring }) => {
        const part = clipped(ring, way);
        return part.length > 2 ? [{ ring: part }] : [];
      });
      if (!spend(lining.length)) return undefined;
      const met = lining.flatMap((f) => {
        const t = within(f, way);
        return t && f[1][0] > f[0][0] ? [{ f, t }] : [];
      });
      if (!spend(4 * (met.length + 4) * (inWay.length + 1))) return undefined;
      /** The shades of what stands on the `over` side of a line, joined where they touch, left to right across the way. */
      const shades = (over: Half): Shade[] => {
        const found = inWay.flatMap(({ ring }): Shade[] => {
          const part = clipped(ring, [over]);
          if (part.length < 3) return [];
          let [a, b] = [part[0] as P, part[0] as P];
          for (const p of part) {
            const [d0, d1] = [across(p) - across(a), across(p) - across(b)];
            if (d0 < -NEAR_UM || (d0 <= NEAR_UM && p[1] < a[1])) a = p;
            if (d1 > NEAR_UM || (d1 >= -NEAR_UM && p[1] < b[1])) b = p;
          }
          const one = { v0: across(a), v1: across(b), low0: a, low1: b };
          return one.v1 - one.v0 >= LEAST_UM ? [one] : [];
        });
        found.sort((a, b) => a.v0 - b.v0);
        const out: Shade[] = [];
        for (const s of found) {
          const last = out[out.length - 1];
          if (!last || s.v0 > last.v1 + NEAR_UM) {
            out.push({ ...s });
            continue;
          }
          if (Math.abs(s.v0 - last.v0) <= NEAR_UM && s.low0[1] < last.low0[1]) last.low0 = s.low0;
          if (s.v1 > last.v1 + NEAR_UM || (s.v1 >= last.v1 - NEAR_UM && s.low1[1] < last.low1[1]))
            [last.v1, last.low1] = [Math.max(s.v1, last.v1), s.low1];
        }
        return out;
      };
      /** The roof's side of a line across the way is that of the way, however steep the line is on the sheet. */
      const lit = ([a, b]: Piece): Piece[] =>
        without(
          [a, b],
          shades(leftOf(across(a) < across(b) ? [a, b] : [b, a])).map(({ v0, v1 }): Half[] => [
            (p) => across(p) - v0,
            (p) => v1 - across(p),
          ]),
        );
      let opened = false;
      for (const { f, t } of met) {
        const part: Piece = [along(f, t[0]), along(f, t[1])];
        const dark = shades(leftOf(f));
        const free = without(
          part,
          dark.map(({ v0, v1 }): Half[] => [(p) => across(p) - v0, (p) => v1 - across(p)]),
        );
        for (const [p, q] of free.filter(longEnough)) {
          opened = true;
          open.push([...way, (x) => across(x) - across(p), (x) => across(q) - across(x)]);
          // Where the way ends at a floor's edge, the opening's side goes on down from there.
          for (const [end, low] of dark.flatMap(({ v0, v1, low0, low1 }) => [
            [v0, low0],
            [v1, low1],
          ]) as Array<[number, P]>)
            for (const at of [p, q])
              if (Math.abs(across(at) - end) <= NEAR_UM) sides.push({ window: id, piece: [at, low] });
        }
      }
      if (met.length > 0 && !opened) {
        out.barred.add(id);
        continue;
      }
      shaft.forEach((f, k) => {
        // The line in which the side meets the cut: `f` is affine, so three values give it.
        const [c, fu, fz] = [f([0, 0]), f([1e6, 0]), f([0, 1e6])];
        const [a, b] = [(fu - c) / 1e6, (fz - c) / 1e6];
        const long = Math.hypot(a, b);
        if (long < 1e-9) return;
        const mid = o[0] * ux + o[1] * uy;
        const near: P = [mid, e + z(o)];
        const off = f(near) / (long * long);
        const foot0: P = [near[0] - a * off, near[1] - b * off];
        const [vu, vz] = [-b / long, a / long];
        const REACH = 1e9;
        const whole: Piece = [
          [foot0[0] - vu * REACH, foot0[1] - vz * REACH],
          [foot0[0] + vu * REACH, foot0[1] + vz * REACH],
        ];
        const t = within(whole, [...shaft.filter((_, i) => i !== k), under]);
        if (!t) return;
        const [p, q] = [along(whole, t[0]), along(whole, t[1])];
        const side: Piece = p[1] > q[1] ? [p, q] : [q, p];
        for (const s of above(side, lining, spend)) {
          if (Math.abs(across(s[0]) - across(s[1])) > LEAST_UM) {
            // Across the way: what stands over it hides it.
            for (const piece of lit(s)) sides.push({ window: id, piece });
            continue;
          }
          // Down the way: one a floor stands across is no side of the room below. A wall just hides its part of it.
          // Asked just inside the opening: a floor that ends flush with the side from without is no bar.
          const inner = (p: P): P => [p[0] + (a / long) * LEAST_UM, p[1] + (b / long) * LEAST_UM];
          const free = without(
            [inner(s[0]), inner(s[1])],
            floors.map((o) => o.halves),
          );
          const length = ([a, b]: Piece): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (free.reduce((n, x) => n + length(x), 0) >= length(s) - LEAST_UM) sides.push({ window: id, piece: s });
        }
      });
    }
    if (!spend(voids.length)) return undefined;
    if (slabFoot !== undefined)
      for (const [a, b] of holes(voids, toView)) {
        open.push([([u]) => u - a, ([u]) => b - u, ([, h]) => slabFoot - h]);
        const plumb = (u: number): Piece => [
          [u, slabFoot],
          [u, e],
        ];
        for (const u of [a, b]) for (const piece of above(plumb(u), lining, spend)) sides.push({ piece });
      }

    const put = (pieces: readonly Piece[]): boolean => {
      const kept = pieces.filter(longEnough);
      for (const [p, q] of kept)
        out.lines.push([Math.round(p[0]), Math.round(p[1]), Math.round(q[0]), Math.round(q[1])]);
      return kept.length > 0;
    };
    // A chimney goes up through the lining as through the roof: no line where no roof of the storey is cut over it.
    const roofed = (piece: Piece): Piece[] =>
      (cuts.over.get(level.level) ?? []).flatMap(([a, b]): Piece[] => {
        const t = within(piece, [([u]) => u - a, ([u]) => b - u]);
        return t ? [[along(piece, t[0]), along(piece, t[1])]] : [];
      });
    const lines = [...floor, ...steps(floor)];
    const roofs = cuts.over.get(level.level) ?? [];
    const filled = cuts.filled.get(level.level) ?? [];
    if (!spend(lines.length * (open.length + roofs.length + filled.length))) return undefined;
    for (const { roof, piece } of lines) {
      const key = `L${level.level}/${roof}`;
      const left = without(piece, open).flatMap(roofed);
      if (put(left.flatMap(clear))) out.roofs.add(key);
      if (!spend(left.length * filled.length)) return undefined;
      const inRoof = left.some((p) =>
        filled.some((halves) => {
          const t = within(p, halves);
          return t !== undefined && longEnough([along(p, t[0]), along(p, t[1])]);
        }),
      );
      if (inRoof) out.buried.add(key);
    }
    for (const { window, piece } of sides) if (put(clear(piece)) && window) out.windows.add(window);
    if (spent) return undefined;
  }
  return out;
}
