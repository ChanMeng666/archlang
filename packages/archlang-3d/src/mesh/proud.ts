/**
 * An attic's floor under the roof carried onto it from below (card RM9.380): which parts of its slab, and of the
 * finish on it, end inside that roof, so that neither stands out of the slope.
 *
 * A roof is asked where its top is less than {@link ROOF_COVER_MM} over the slab's. There it is either at the slab
 * (its body, from the slab's underside up) or passes beneath it. Going down the slope from the body, the part above
 * the roof is the end of the floor at the eaves: it goes too, when it ends over that roof with nothing on it. It
 * stays, and the body's part with it, when a wall stands on the way down: the floor behind it is indoors. It stays
 * also when the floor runs on past the roof's edge or to a part the storey roofs itself, and wherever the roof only
 * passes beneath a floor it never meets.
 *
 * Every scan and cut is charged to a {@link RoofCuts} allowance before it is made. When that runs out, nothing is
 * cut and the caller says so.
 */
import { overlapArea } from "../scene3d/overlap.js";
import type { Polygon, Pt, Roof, RoofPlane, Um } from "../scene3d/types.js";
import { tidyRings, where } from "./extrude.js";
import { cutUnder, type SlabSplit } from "./slab.js";
import {
  areaOf,
  type Cell,
  cellsOf,
  centreOf,
  contour,
  cutCells,
  edgesOf,
  type FollowedSolid,
  type Face,
  heightOf,
  type Line,
  OVERLAP_MIN_UM2,
  type Overhead,
  Points,
  ROOF_BUILDUP_MM,
  type RoofCuts,
  roofField,
  SAME_Z_UM,
  thinStrip,
} from "./roof.js";

const MM = 1000;

/**
 * How far under a roof's top a slab or a finish must end, mm: in the middle of the build-up. An edge in the roof's own
 * plane, or just under it, is still drawn on it when it is seen along the slope.
 */
export const ROOF_COVER_MM = ROOF_BUILDUP_MM / 2;

/** What stands on the slab and so keeps its foot. */
export interface Stand {
  plan: Polygon;
  /** Whether it closes the floor behind it from outside: a wall does, a stack with no floor in it does not. */
  closes: boolean;
}

/** Where solids laid at a storey's floor come out through the roofs carried onto it. */
export interface Proud {
  /** `poly` with its top at `level` (µm over the floor): the part that comes out of the roof and the rest. */
  split(poly: Polygon, level: number): SlabSplit | null;
  /** The solid over a part that comes out, from the slab's underside to `level` at the most, its top on the roof's underside. */
  lowered(poly: Polygon, level: number, e: number): FollowedSolid;
  /** The plan of what {@link lowered} builds over such parts. */
  wedge(parts: readonly Polygon[]): Polygon[];
  /** The roofs that parts at `level` come out of, by storey and id. */
  roofs(parts: readonly Polygon[], level: number): string[];
}

/** One plane at one level, cut into the part at the slab, the part beneath it, and the part over it. */
interface Bands {
  ring: readonly Pt[];
  top: (p: Pt) => number;
  /** The unit vector down the slope; absent on a level plane. */
  down?: Pt;
  body: Polygon[];
  beneath: Polygon[];
  over: Polygon[];
}

/** A piece of the slab over one plane's body or over the plane, free of whatever keeps its place. */
interface Part {
  poly: Polygon;
  of: Bands;
  roof: string;
  slab: Polygon;
  body: boolean;
}

/** How far apart (µm) two cuts of one line can be rounded. */
const NEAR_UM = 5;

const boxOf = (ring: readonly Pt[]) =>
  [0, 1]
    .flatMap((k) => ring.reduce((m, p) => Math.min(m, p[k] as number), Infinity))
    .concat([0, 1].map((k) => ring.reduce((m, p) => Math.max(m, p[k] as number), -Infinity))) as [
    number,
    number,
    number,
    number,
  ];
const edgesIn = (p: Polygon): Line[] => [p.outer, ...(p.holes ?? [])].flatMap(edgesOf);
const count = (ps: readonly Polygon[]): number => ps.reduce((n, p) => n + edgesIn(p).length, 0);
const nameOf = (r: Overhead): string => (r.level === undefined ? r.id : `L${r.level}/${r.id}`);

/** The distances (µm) at which the ray from `c` along `d` crosses the polygon's edges, nearest first. */
function crossings(c: Pt, d: Pt, poly: Polygon): number[] {
  const out: number[] = [];
  for (const [a, b] of edgesIn(poly)) {
    const side = (q: Pt): number => (q[0] - c[0]) * d[1] - (q[1] - c[1]) * d[0];
    const [u, v] = [side(a), side(b)];
    if (u > 0 === v > 0) continue;
    const t = u / (u - v);
    const at = (a[0] + (b[0] - a[0]) * t - c[0]) * d[0] + (a[1] + (b[1] - a[1]) * t - c[1]) * d[1];
    if (at > 0) out.push(at);
  }
  return out.sort((x, y) => x - y);
}

/** The stretches of that ray inside the polygon. */
function stretches(c: Pt, d: Pt, poly: Polygon): Array<[number, number]> {
  const at = crossings(c, d, poly);
  if (at.length % 2 === 1) at.unshift(0);
  return at.flatMap((x, i) => (i % 2 === 0 ? [[x, at[i + 1] as number] as [number, number]] : []));
}

/** Whether two polygons share a stretch of edge longer than a millimetre. */
function abut(a: Polygon, b: Polygon): boolean {
  return edgesIn(a).some(([p, q]) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < MM) return false;
    const [x, y] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const off = (r: Pt): number => Math.abs((r[0] - p[0]) * y - (r[1] - p[1]) * x);
    const along = (r: Pt): number => (r[0] - p[0]) * x + (r[1] - p[1]) * y;
    return edgesIn(b).some(([u, v]) => {
      if (off(u) > NEAR_UM || off(v) > NEAR_UM) return false;
      return Math.min(len, Math.max(along(u), along(v))) - Math.max(0, Math.min(along(u), along(v))) > MM;
    });
  });
}

/**
 * `carried` are the roofs carried onto the storey, `own` its own; `stands` gives what stands on the slab over a
 * region, `null` when it could not be asked. `slab` is the storey's whole slab, `bottom` its underside (µm over the
 * floor, so below 0). `undefined` when nothing is carried.
 */
export function proudOf(
  carried: readonly Overhead[],
  own: readonly Roof[],
  stands: (region: readonly Polygon[]) => Stand[] | null,
  slab: readonly Polygon[],
  bottom: Um,
  cuts: RoofCuts,
): Proud | undefined {
  const field = roofField(carried.map(({ rooms: _, ...r }) => r));
  if (!field) return undefined;

  const bandsOf = (p: RoofPlane, clear: number): Bands => {
    const top = heightOf(p.ring, p.z);
    const face: Face = { roof: 0, ring: p.ring, under: top };
    const pts = new Points();
    let cells: Cell[] = cellsOf({ outer: p.ring }, pts);
    for (const z of [clear, bottom]) {
      const line = contour(face, z, cells, pts);
      if (line) cells = cutCells(cells, line, pts);
    }
    const [x, y] = p.ring[0] as Pt;
    const grade: Pt = [top([x + 1e6, y]) - top([x, y]), top([x, y + 1e6]) - top([x, y])];
    const g = Math.hypot(...grade);
    const out: Bands = {
      ring: p.ring,
      top,
      ...(g > 1 ? { down: [-grade[0] / g, -grade[1] / g] } : {}),
      body: [],
      beneath: [],
      over: [],
    };
    for (const c of cells) {
      const at = top(centreOf(c, pts));
      const low = Math.min(...c.map((i) => top(pts.at[i] as Pt))) < clear - SAME_Z_UM && at < clear;
      (low ? (at < bottom ? out.beneath : out.body) : out.over).push({ outer: c.map((i) => pts.at[i] as Pt) });
    }
    return out;
  };

  /** `cutUnder`, over the polygons of `region` that lie on `poly`, paid for first. */
  const cut = (poly: Polygon, region: readonly Polygon[]): SlabSplit | null => {
    if (!cuts.charge(edgesIn(poly).length * (1 + count(region)))) return null;
    // A sliver two roundings of one line leave is no overlap; but what touches `poly` goes in with what overlaps it.
    if (!region.some((c) => overlapArea(poly, c) > OVERLAP_MIN_UM2)) return { under: [], clear: [poly] };
    const here = boxOf(poly.outer);
    const near = region.filter((c) => {
      const b = boxOf(c.outer);
      return (
        here[0] <= b[2] + NEAR_UM && b[0] <= here[2] + NEAR_UM && here[1] <= b[3] + NEAR_UM && b[1] <= here[3] + NEAR_UM
      );
    });
    if (!cuts.charge((edgesIn(poly).length + count(near)) ** 2)) return null;
    return cutUnder(poly, near, "roof");
  };
  const solidPart = (q: Polygon): boolean => areaOf(q) > OVERLAP_MIN_UM2 && !thinStrip(q);

  type Gone = Array<{ roof: string; poly: Polygon }>;
  const work = (level: number): Gone | null => {
    const clear = level + ROOF_COVER_MM * MM;
    const bands = carried.map((r) => ({ roof: nameOf(r), of: (r.planes ?? []).map((p) => bandsOf(p, clear)) }));
    const all = bands.flatMap((b) => b.of);
    const rings = all.map((b) => ({ outer: b.ring as Pt[] }));
    const low = all.flatMap((b) => [...b.body, ...b.beneath]);
    if (!low.length) return [];
    if (!cuts.charge(count(slab) * count(low))) return null;
    if (!slab.some((s) => low.some((c) => overlapArea(s, c) > 0))) return [];
    const standing = stands(low);
    if (!standing) return null;
    // What this storey roofs or walls off itself: the floor runs on to it, and does not end at the eaves.
    const rooms = [
      ...own.flatMap((r) => (r.planes ?? []).flatMap((p) => bandsOf(p, clear).over)),
      ...own.flatMap((r) => (r.planes ? [] : [{ outer: r.ring }])),
      ...carried.flatMap((r) => r.rooms?.outlined ?? []),
    ];
    const covers = [...all.flatMap((b) => b.over), ...rooms];
    const kept = [...covers, ...standing.map((s) => s.plan)];
    const walls = standing.flatMap((s) => (s.closes ? [s.plan] : []));
    const beside = [...rooms, ...walls, ...rings];

    const parts: Part[] = [];
    for (const s of slab)
      for (const { roof, of } of bands)
        for (const b of of)
          for (const body of [true, false]) {
            const region = body ? b.body : b.beneath;
            if (!region.length) continue;
            const under = cut(s, region)?.under;
            if (!under) return null;
            for (const u of under) {
              const free = kept.length ? cut(u, kept)?.clear : [u];
              if (!free) return null;
              parts.push(...free.filter(solidPart).map((poly) => ({ poly, of: b, roof, slab: s, body })));
            }
          }
    const ends = eavesEnds(
      parts.filter((p) => !p.body),
      covers,
    );
    if (!ends) return null;

    const out: Gone = [];
    for (const part of parts) {
      const { poly, of, roof, body } = part;
      if (!body && !ends.has(part)) continue;
      const { down } = of;
      // A level plane has no way down to look along: nothing is known to close the floor off.
      if (!down) {
        if (body) out.push({ roof, poly });
        continue;
      }
      // Cut along the slope wherever something begins or ends beside it, so that one line down speaks for a cell.
      const across = (q: Pt): number => q[0] * down[1] - q[1] * down[0];
      const [from, to] = [Math.min(...poly.outer.map(across)), Math.max(...poly.outer.map(across))];
      const marks = [part.slab, ...beside]
        .flatMap((p) => edgesIn(p).map(([q]) => q))
        .filter((q) => across(q) > from + MM && across(q) < to - MM)
        .sort((p, q) => across(p) - across(q));
      const lines = marks.filter((q, i) => i === 0 || across(q) - across(marks[i - 1] as Pt) > MM);
      const reads = count([part.slab, ...beside]);
      if (!cuts.charge(reads + (lines.length + 1) * (edgesIn(poly).length + lines.length + reads))) return null;
      const pts = new Points();
      let cells = cellsOf(poly, pts);
      for (const q of lines) cells = cutCells(cells, [q, [q[0] + down[0] * 1e6, q[1] + down[1] * 1e6]], pts);
      if (!cuts.charge(cells.length * reads)) return null;
      const goes = cells.filter((c) => {
        const at = centreOf(c, pts);
        const end = crossings(at, down, part.slab)[0] ?? 0;
        const meets = (k: Polygon): boolean => stretches(at, down, k).some(([a, b]) => Math.min(b, end) - a > MM);
        if (walls.some(meets)) return false;
        if (body) return true;
        if (rooms.some(meets)) return false;
        let over = 0;
        for (const [a, b] of rings.flatMap((r) => stretches(at, down, r)).sort((x, y) => x[0] - y[0]))
          if (a <= over + MM) over = Math.max(over, b);
        return over >= end - MM;
      });
      if (goes.length === cells.length) out.push({ roof, poly });
      else out.push(...goes.map((c) => ({ roof, poly: { outer: c.map((i) => pts.at[i] as Pt) } })));
    }
    return out;
  };

  /** The parts over a roof that hang on to where that roof meets the slab; the others it only passes beneath. */
  const eavesEnds = (parts: readonly Part[], covers: readonly Polygon[]): Set<Part> | null => {
    const n = count(parts.map((p) => p.poly));
    if (!cuts.charge(n * n + n * count(covers))) return null;
    const work = parts.filter(({ poly, of, slab: s }) =>
      edgesIn(poly).some(([a, b]) => {
        const { down } = of;
        if (!down || Math.hypot(b[0] - a[0], b[1] - a[1]) < MM) return false;
        if (Math.abs(of.top(a) - bottom) > NEAR_UM || Math.abs(of.top(b) - bottom) > NEAR_UM) return false;
        const up: Pt = [(a[0] + b[0]) / 2 - down[0] * MM, (a[1] + b[1]) / 2 - down[1] * MM];
        const within = (p: Polygon): boolean =>
          where(up, p.outer) === true && !(p.holes ?? []).some((h) => where(up, h) !== false);
        return within({ outer: of.ring as Pt[] }) && within(s) && !covers.some(within);
      }),
    );
    const out = new Set(work);
    while (work.length) {
      const at = work.pop() as Part;
      for (const p of parts)
        if (!out.has(p) && abut(at.poly, p.poly)) {
          out.add(p);
          work.push(p);
        }
    }
    return out;
  };

  const known = new Map<number, Gone | null>();
  const goneAt = (level: number): Gone | null => {
    let at = known.get(level);
    if (at === undefined) {
      at = work(level);
      known.set(level, at);
    }
    return at;
  };
  return {
    split: (poly, level) => {
      const gone = goneAt(level);
      const split =
        gone &&
        cut(
          poly,
          gone.map((g) => g.poly),
        );
      return split && [...split.under, ...split.clear].every((p) => tidyRings(p)) ? split : null;
    },
    lowered: (poly, level, e) => field.solid(poly, bottom, e, { cap: level }),
    wedge: (parts) => {
      const deep = carried.flatMap((r) =>
        (r.planes ?? []).flatMap((p) => bandsOf(p, bottom + ROOF_BUILDUP_MM * MM).over),
      );
      return parts.flatMap((p) => cut(p, deep)?.under ?? [p]);
    },
    roofs: (parts, level) => [
      ...new Set((goneAt(level) ?? []).filter((g) => parts.some((p) => overlapArea(p, g.poly) > 0)).map((g) => g.roof)),
    ],
  };
}
