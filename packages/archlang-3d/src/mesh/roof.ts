/**
 * The declared roof planes in the mesh (card RM9.77;
 * `docs/plans/product-roadmap/design/pitched-roofs-3d-preview.md` §3, §4, decided by RM-D197):
 *
 * - {@link roofParts}: each plane a slab whose top face is the declared plane, 150 mm thick measured
 *   vertically, so two slabs that share a ridge or a hip meet in one vertical plane through it. Along
 *   an eave and a verge the slab's outer 25 mm is a board of its own (fascia, verge), inside the
 *   declared outline; along a `wall` edge, a mono-pitch's high side and a join there is none;
 * - {@link roofLight}: a roof window's hole through its plane's slab, its frame and its pane;
 * - {@link roofField}: the planes' underside as one height over the storey, which a wall's top, an
 *   opening's lintel and a post follow ({@link RoofField.solid}).
 *
 * One solid builder serves both ({@link solidOver}): a triangulated plan region between two heights
 * given per vertex. A wall's region is first cut along the lines where its top bends (a ridge, a hip,
 * the edge of a roof that ends over it), so each piece lies under one plane and the pieces share every
 * vertex. Whole micrometres throughout, no boolean.
 */
import earcut from "earcut";
import { signedArea2 as area2 } from "../roofplan/geometry.js";
import { overlapArea, type Tri, triangles, trianglesOverlap } from "../scene3d/overlap.js";
import type { Level, Polygon, Pt, Roof, RoofEdge, RoofPlane, Wall } from "../scene3d/types.js";
import { splitTJunctions, tidyRings, where } from "./extrude.js";
import { cutUnder, rectPolygon, type SlabSplit } from "./slab.js";
import {
  drawAs,
  type DrawnAs,
  joinConvex,
  type PlanePiece,
  planePieces,
  slopeOf,
  type TopPiece,
} from "./sloped-pieces.js";
import type { SlabCuts } from "./slab-cuts.js";
import type { Shell } from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";

const MM = 1000;
/** A pitched roof's build-up (mm), measured vertically: the flat slab's 150 (ledger `roof-pitched-buildup-default`). */
export const ROOF_BUILDUP_MM = 150;
/** The fascia and verge boards' thickness (mm), inside the declared outline (ledger `roof-edge-board-default`). */
export const ROOF_BOARD_MM = 25;
/** A point this near a cutting line (µm) lies on it, so no cut leaves a sliver. */
const ON_LINE_UM = 2;
/** Two heights this near (µm) are one: a vertex snapped to a line is at most this far off either side's plane. */
export const SAME_Z_UM = 10;
/** More than this much plan overlap (µm², 1 cm²) counts as lying under a roof. */
export const OVERLAP_MIN_UM2 = 1e8;

/**
 * The share of a plan region a roof must lie over to be the roof over it (card RM9.77): more than half
 * of a wall for its top to follow the planes, at least half of the wall footprint for the top storey to
 * need no default roof. A canopy that laps the wall it leans on is neither.
 */
export const ROOF_COVERS = 0.5;

/** A strip can be long enough to pass the area limit yet fit between two
 * lines less than a millimetre (`most`, µm) apart. Project across its edge, even on a turn. */
export function thinStrip({ outer }: Polygon, most = MM): boolean {
  return outer.some(([x, y], i) => {
    const [u, v] = outer[(i + 1) % outer.length] as Pt;
    const width = most * Math.hypot(u - x, v - y);
    let lo = 0;
    let hi = 0;
    for (const [a, b] of outer) {
      const d = (u - x) * (b - y) - (v - y) * (a - x);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
      if (hi - lo >= width) return false;
    }
    return true;
  });
}

/** Only roofs reaching the floor can change plan ownership. */
export const reachesFloor = (r: Roof): boolean =>
  r.planes?.some((p) => p.z.some((z) => z - ROOF_BUILDUP_MM * MM < SAME_Z_UM)) ?? false;

/** Only a lowered copy can have rooms where the core says an outline takes precedence. */
interface Rooms {
  outlined: Polygon[];
  other: Polygon[];
  /**
   * Under a carried `roof polygon`, the storey's height (card RM9.420): a wall beside an outlined room goes up to it, for
   * the flat roof there, and on to the planes where they are higher, over its whole thickness.
   */
  keep?: number;
  /** With `keep`, how far a wall may run past such a room and still be its own: the storey's widest wall, at a corner. */
  corner?: number;
}
/**
 * `built`: where the storey reads other planes than the roof is built with (`CarriedRoof.planes`), what is built
 * there, lowered: the roof itself, and the wings joined to it that the core does not carry. `level`: the storey a
 * carried roof is written on. `polygon`: a carried `roof polygon` (`CarriedRoof.polygon`).
 */
export type Overhead = Roof & {
  rooms?: Rooms;
  built?: Roof[];
  level?: number;
  polygon?: true;
  higherWith?: ReadonlySet<string>;
};

export const valleysOf = (r: Roof): string[] =>
  (r.planes ?? []).flatMap((p) =>
    p.ring.flatMap((a, k) =>
      p.edges[k] === "valley" ? [[a, p.ring[(k + 1) % p.ring.length]].map(String).sort().join(" ")] : [],
    ),
  );

/** The lowered copy and the floor share the very same Scene3D polygon. */
export const coversRoom = (roof: Overhead, room: Polygon): boolean => !roof.rooms?.outlined.includes(room);

/**
 * The roofs a storey stands under: its own, then each pitched roof of a storey below that the core carries
 * onto it (`Level.carried`, card RM9.77), its planes lowered by the core's `drop` so their heights are over
 * this storey's floor. Without a carried roof, the storey's own list itself.
 */
export function roofsOver(lv: Level, levels: readonly Level[], pay?: (n: number) => void): Overhead[] {
  if (!lv.carried) return lv.roofs;
  const carried = lv.carried.flatMap((c): Overhead[] => {
    const roofs = levels.find((l) => l.level === c.level)?.roofs ?? [];
    const r = roofs[c.roof];
    if (!r?.planes) return [];
    // The joint pass pays for the lowered planes before copying their
    // heights and, with replacement planes, before matching valley edges.
    if (pay) {
      const reserve = (planes: readonly RoofPlane[]) => {
        pay(planes.length);
        pay(planes.reduce((n, p) => n + p.ring.length, 0));
      };
      reserve(c.planes ?? r.planes);
      if (c.planes) {
        pay(roofs.length * (1 + (lv.carried?.length ?? 0)));
        for (const other of roofs) reserve(other.planes ?? []);
      }
      pay((c.higherWith?.length ?? 0) + (c.outlinedAreas?.length ?? 0) + (c.outlinedRooms?.length ?? 0));
    }
    // What shares a wall on the roof's own storey says nothing of this one.
    const { sharesWith: _, ...roof } = r;
    const lower = (ps: readonly RoofPlane[]) => ps.map((p) => ({ ...p, z: p.z.map((z) => z - c.drop) }));
    const planes = lower(c.planes ?? r.planes);
    const seams = new Set(c.planes ? valleysOf(r) : []);
    const wings = !seams.size
      ? []
      : roofs.filter(
          (o, k) =>
            !lv.carried?.some((d) => d.level === c.level && d.roof === k) && valleysOf(o).some((key) => seams.has(key)),
        );
    const built = c.planes ? { built: [r, ...wings].map((o) => ({ ...o, planes: lower(o.planes ?? []) })) } : {};
    const from = {
      level: c.level,
      ...(c.polygon ? { polygon: c.polygon } : {}),
      ...(c.higherWith ? { higherWith: new Set(c.higherWith.map((i) => (roofs[i] as Roof).id)) } : {}),
    };
    if (!c.outlinedRooms && !c.outlinedAreas) return [{ ...roof, planes, ...from, ...built }];
    const ids = new Set(c.outlinedRooms);
    const undrawn = c.polygon ? (lv.undrawn ?? []) : [];
    const areas = new Set(c.outlinedAreas);
    const pick = (kept: boolean): Polygon[] => [
      ...lv.floors.filter((f) => ids.has(f.id) === kept).map((f) => f.polygon),
      ...undrawn.filter((_, k) => areas.has(k) === kept),
    ];
    const [outlined, other] = [pick(true), pick(false)];
    const corner = lv.walls.reduce((n, w) => (w.heightAuthored ? n : Math.max(n, w.thickness)), 0);
    return [
      {
        ...roof,
        planes,
        ...from,
        ...built,
        rooms: { outlined, other, ...(c.polygon ? { keep: lv.storeyHeight, corner } : {}) },
      },
    ];
  });
  return [...lv.roofs, ...carried];
}

export const wallFollows = (field: RoofField, w: Wall, plan: readonly Polygon[]): boolean =>
  !w.heightAuthored && field.share(plan, w.thickness) > ROOF_COVERS;

const cross = (a: Pt, b: Pt, p: Pt): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

export const areaOf = (p: Polygon): number =>
  (Math.abs(area2(p.outer)) - (p.holes ?? []).reduce((s, h) => s + Math.abs(area2(h)), 0)) / 2;

/** How far (µm) `p` is from `ring`'s nearest edge. */
const toRing = (p: Pt, ring: readonly Pt[]): number =>
  ring.reduce((least, a, k) => {
    const b = ring[(k + 1) % ring.length] as Pt;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.min(least, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }, Number.POSITIVE_INFINITY);

/** A plane's height (µm) at a plan point, off its own ring. */
type Height = (p: Pt) => number;

/** The plane through `ring` at heights `z` (Newell's normal: exact where the plane is level along an axis). */
export function heightOf(ring: readonly Pt[], z: readonly number[]): Height {
  const o = ring[0] as Pt;
  const z0 = z[0] as number;
  let [nx, ny, nz] = [0, 0, 0];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const [ax, ay, az] = [(ring[i] as Pt)[0] - o[0], (ring[i] as Pt)[1] - o[1], (z[i] as number) - z0];
    const [bx, by, bz] = [(ring[j] as Pt)[0] - o[0], (ring[j] as Pt)[1] - o[1], (z[j] as number) - z0];
    nx += ay * bz - az * by;
    ny += az * bx - ax * bz;
    nz += ax * by - ay * bx;
  }
  const [gx, gy] = nz === 0 ? [0, 0] : [-nx / nz, -ny / nz];
  return (p) => z0 + gx * (p[0] - o[0]) + gy * (p[1] - o[1]);
}

/** Plan points by index, each once: pieces cut from one region share their vertices by index. */
export class Points {
  readonly at: Pt[] = [];
  private readonly index = new Map<string, number>();
  of(p: Pt): number {
    const k = `${p[0]},${p[1]}`;
    let i = this.index.get(k);
    if (i === undefined) {
      i = this.at.length;
      this.at.push([p[0], p[1]]);
      this.index.set(k, i);
    }
    return i;
  }
}

export type Line = readonly [Pt, Pt];
/** A convex piece of the region, as point indices, counter-clockwise in plan numbers. */
export type Cell = number[];

/**
 * The region's triangles (earcut, no vertex added but the region's own), as cells; none when it is degenerate, and
 * `null` when splitting them is past `MAX_CAP_SPLIT_WORK` (card RM9.570): the two are never the same answer, so
 * that a caller says which it was and takes no region of no cells for one already cut.
 */
export function cellsOf(poly: Polygon, pts: Points): Cell[] | null {
  const rings = tidyRings(poly);
  if (!rings) return [];
  const flat: number[] = [];
  const holes: number[] = [];
  rings.forEach((r, i) => {
    if (i > 0) holes.push(flat.length / 2);
    for (const p of r) flat.push(p[0], p[1]);
  });
  const tris = splitTJunctions(earcut(flat, holes, 2), flat);
  if (!tris) return null;
  const id = (i: number): number => pts.of([flat[2 * i] as number, flat[2 * i + 1] as number]);
  const out: Cell[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const c = [id(tris[t] as number), id(tris[t + 1] as number), id(tris[t + 2] as number)];
    const turn = cross(...(c.map((i) => pts.at[i]) as [Pt, Pt, Pt]));
    if (turn !== 0) out.push(turn > 0 ? c : [c[0] as number, c[2] as number, c[1] as number]);
  }
  return out;
}

/**
 * Every cell cut along the whole of `line`. The point a line crosses an edge at is worked out from
 * that edge's own two ends in one fixed order, so the two cells that share the edge get the same point.
 */
export function cutCells(cells: readonly Cell[], line: Line, pts: Points): Cell[] {
  const [a, b] = line;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(len > 0)) return [...cells];
  const off = new Map<number, number>();
  const side = (i: number): number => {
    let d = off.get(i);
    if (d === undefined) {
      d = cross(a, b, pts.at[i] as Pt) / len;
      if (Math.abs(d) < ON_LINE_UM) d = 0;
      off.set(i, d);
    }
    return d;
  };
  const out: Cell[] = [];
  for (const c of cells) {
    const ds = c.map(side);
    if (!ds.some((d) => d > 0) || !ds.some((d) => d < 0)) {
      out.push(c);
      continue;
    }
    const left: Cell = [];
    const right: Cell = [];
    c.forEach((i, k) => {
      const j = c[(k + 1) % c.length] as number;
      const [di, dj] = [ds[k] as number, ds[(k + 1) % c.length] as number];
      if (di >= 0) left.push(i);
      if (di <= 0) right.push(i);
      if (di * dj < 0) {
        const [u, v] = i < j ? [i, j] : [j, i];
        const [p, q] = [pts.at[u] as Pt, pts.at[v] as Pt];
        const t = side(u) / (side(u) - side(v));
        const m = pts.of([Math.round(p[0] + (q[0] - p[0]) * t), Math.round(p[1] + (q[1] - p[1]) * t)]);
        // On the line by construction; its rounding must not read as a side.
        off.set(m, 0);
        left.push(m);
        right.push(m);
      }
    });
    // Near a sharp corner both edges that leave it can be crossed at points that round to one: a point
    // named twice running is one corner, and what is left with fewer than three has no area.
    for (const half of [left, right]) {
      const once = half.filter((i, k) => i !== half[(k + half.length - 1) % half.length]);
      if (once.length >= 3) out.push(once);
    }
  }
  return out;
}

export const centreOf = (c: Cell, pts: Points): Pt => {
  let [x, y] = [0, 0];
  for (const i of c) {
    x += (pts.at[i] as Pt)[0];
    y += (pts.at[i] as Pt)[1];
  }
  return [x / c.length, y / c.length];
};

/** The cells that hang together by an edge, group by group: each group is one solid. */
function connected(cells: readonly Cell[]): Cell[][] {
  const byEdge = new Map<string, number[]>();
  cells.forEach((c, k) => {
    c.forEach((i, n) => {
      const j = c[(n + 1) % c.length] as number;
      const key = i < j ? `${i},${j}` : `${j},${i}`;
      byEdge.set(key, [...(byEdge.get(key) ?? []), k]);
    });
  });
  const next: number[][] = cells.map(() => []);
  for (const ks of byEdge.values()) for (const k of ks) pushAll(next[k] as number[], ks);
  const seen = new Set<number>();
  const out: Cell[][] = [];
  cells.forEach((_, k) => {
    if (seen.has(k)) return;
    const group: number[] = [];
    const work = [k];
    seen.add(k);
    while (work.length > 0) {
      const at = work.pop() as number;
      group.push(at);
      for (const j of next[at] as number[])
        if (!seen.has(j)) {
          seen.add(j);
          work.push(j);
        }
    }
    out.push(group.sort((a, b) => a - b).map((i) => cells[i] as Cell));
  });
  return out;
}

/**
 * The closed solid over `cells` between `bottom` and `top` (µm, per point; `top ≥ bottom`). Where the
 * two meet at a point they share its vertex, so a wedge closes along that edge with no side there.
 * `splits` names heights at which a point's vertical edge is split, as `prism`'s does. The cells must
 * hang together by their edges ({@link connected}) and touch themselves at no point alone; a region
 * that does is returned as one solid per cell.
 */
function solidOver(
  cells: readonly Cell[],
  pts: Points,
  bottom: (i: number) => number,
  top: (i: number) => number,
  splits?: (p: Pt) => readonly number[],
): Shell[] {
  const full = cells.filter((c) => c.some((i) => top(i) > bottom(i)));
  if (full.length === 0) return [];
  const edges = new Map<string, readonly [number, number]>();
  for (const c of full)
    c.forEach((i, n) => {
      const j = c[(n + 1) % c.length] as number;
      if (edges.has(`${j},${i}`)) edges.delete(`${j},${i}`);
      else edges.set(`${i},${j}`, [i, j]);
    });
  const starts = new Set<number>();
  let pinched = false;
  for (const [i] of edges.values()) {
    if (starts.has(i) && top(i) > bottom(i)) pinched = true;
    starts.add(i);
  }
  if (pinched && full.length > 1) return full.flatMap((c) => solidOver([c], pts, bottom, top, splits));

  const positions: number[] = [];
  const indices: number[] = [];
  const vertex = (i: number, y: number): number => {
    const p = pts.at[i] as Pt;
    positions.push(p[0], y, p[1]);
    return positions.length / 3 - 1;
  };
  // Each point's column of vertices, bottom to top.
  const columns = new Map<number, number[]>();
  const column = (i: number): number[] => {
    let col = columns.get(i);
    if (!col) {
      const [z0, z1] = [bottom(i), top(i)];
      const hs =
        splits && starts.has(i)
          ? [...new Set(splits(pts.at[i] as Pt))].filter((h) => h > z0 && h < z1).sort((x, y) => x - y)
          : [];
      col = (z1 > z0 ? [z0, ...hs, z1] : [z0]).map((y) => vertex(i, y));
      columns.set(i, col);
    }
    return col;
  };
  const low = (i: number): number => column(i)[0] as number;
  const high = (i: number): number => column(i)[column(i).length - 1] as number;
  /**
   * The cell from a corner its triangles can all be drawn from. Three corners in a row where the solid closes to
   * nothing, a rounding off one line, make a triangle whose top is its own bottom: from a corner with height none does.
   */
  const fanned = (c: Cell): Cell => {
    const flat = c.map((i) => !(top(i) > bottom(i)));
    if (!flat[0] || !flat.some((f, k) => k > 1 && f && flat[k - 1])) return c;
    const from = flat.indexOf(false);
    return [...c.slice(from), ...c.slice(0, from)];
  };
  // Plan (x, y) is (X, Z): counter-clockwise in plan numbers faces down in the mesh's axes.
  for (const c of full.map(fanned))
    for (let k = 1; k + 1 < c.length; k++) {
      const [a, b, d] = [c[0], c[k], c[k + 1]] as [number, number, number];
      indices.push(high(a), high(d), high(b));
      indices.push(low(a), low(b), low(d));
    }
  const height = (v: number): number => positions[3 * v + 1] as number;
  for (const [i, j] of edges.values()) {
    const ci = column(i);
    const cj = column(j);
    // A ladder up the two columns, always stepping the side whose next vertex is lower.
    let [u, w] = [0, 0];
    while (u < ci.length - 1 || w < cj.length - 1) {
      const hu = u < ci.length - 1 ? height(ci[u + 1] as number) : Number.POSITIVE_INFINITY;
      const hw = w < cj.length - 1 ? height(cj[w + 1] as number) : Number.POSITIVE_INFINITY;
      if (hu <= hw) indices.push(ci[u] as number, ci[++u] as number, cj[w] as number);
      else indices.push(ci[u] as number, cj[w + 1] as number, cj[w++] as number);
    }
  }
  return [{ positions, indices }];
}

/** The planes of a roof's wall dormers (card RM9.430). */
const dormersOf = (r: Roof): RoofPlane[] => (r.planes ?? []).filter((p) => p.dormer);

/** The roof's own nodes: one slab per plane, then the fascia and the verge boards. */
export interface RoofPart {
  part: string;
  shells: Shell[];
}

/** Two edges that turn less than this (the sine, 15°) run on one into the other. */
const RUNS_ON = Math.sin(Math.PI / 12);

/**
 * Where a plane's slab ends when its eaves and verges are boarded: for each edge, the two ends of its
 * inner line, drawn in by the board's thickness where it is boarded. Two edges meet where their inner
 * lines cross; a boarded one that runs on from a bare one (a verge past the end of a wall) steps in
 * square at the vertex instead, so its board keeps its thickness and the bare edge its whole slab. A join
 * is drawn in by nothing, so two planes that share it keep sharing it, and their boards meet on it.
 * `turned` are the edges the boards beside them leave no length, `out` the ones that end outside the plane: with
 * either, the plane is too small for its boards.
 */
function drawnIn(
  p: RoofPlane,
  boarded: (k: number) => boolean,
): { edges: Array<[Pt, Pt]>; turned: number[]; out: number[] } {
  const n = p.ring.length;
  const ccw = area2(p.ring) > 0 ? 1 : -1;
  /** Edge `k`'s unit direction, and how far it is drawn in, to its left. */
  const line = (k: number): { d: Pt; w: number } => {
    const [a, b] = [p.ring[k] as Pt, p.ring[(k + 1) % n] as Pt];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], w: boarded(k) ? ROOF_BOARD_MM * MM * ccw : 0 };
  };
  /** `v` moved in square to a line. */
  const square = (v: Pt, l: { d: Pt; w: number }): Pt =>
    l.w === 0 ? [v[0], v[1]] : [Math.round(v[0] - l.d[1] * l.w), Math.round(v[1] + l.d[0] * l.w)];
  /** At vertex `k`: where the edge before it ends and where its own starts. */
  const corners = p.ring.map((v, k): [Pt, Pt] => {
    const [f, g] = [line((k + n - 1) % n), line(k)];
    const den = f.d[0] * g.d[1] - f.d[1] * g.d[0];
    const on = f.d[0] * g.d[0] + f.d[1] * g.d[1] > 0;
    if (on && f.w !== g.w && Math.abs(den) < RUNS_ON) return [square(v, f), square(v, g)];
    // Two edges in one line, both boarded or both bare.
    if (Math.abs(den) < 1e-6) return [square(v, g), square(v, g)];
    if (f.w === 0 && g.w === 0) return [square(v, g), square(v, g)];
    const o: Pt = [v[0] - f.d[1] * f.w, v[1] + f.d[0] * f.w];
    const q: Pt = [v[0] - g.d[1] * g.w, v[1] + g.d[0] * g.w];
    const t = ((q[0] - o[0]) * g.d[1] - (q[1] - o[1]) * g.d[0]) / den;
    const at: Pt = [Math.round(o[0] + f.d[0] * t), Math.round(o[1] + f.d[1] * t)];
    return [at, at];
  });
  const edges = corners.map((c, k): [Pt, Pt] => [c[1], (corners[(k + 1) % n] as [Pt, Pt])[0]]);
  // Every edge must keep its direction and every vertex stay in the plane, or the boards overlap. A
  // vertex drawn in along a slanting hip is rounded, so it may lie a hair off its plane's ring.
  const inside = (q: Pt): boolean => where(q, p.ring) !== false || toRing(q, p.ring) <= ON_LINE_UM;
  const turned: number[] = [];
  const out: number[] = [];
  edges.forEach(([q, r], k) => {
    const { d } = line(k);
    if (d[0] * (r[0] - q[0]) + d[1] * (r[1] - q[1]) <= 0) turned.push(k);
    else if (!inside(q) || !inside(r)) out.push(k);
  });
  return { edges, turned, out };
}

/**
 * The inner lines of a plane's boarded edges, and the edges that go without a board. Beside a wing a main plane can
 * end in a strip, or at a cheek, narrower than a board: the edges next to that one stay bare and the rest keep
 * theirs. The plane is drawn in at most three times, however many wings stand against it: a second time without
 * those, a third without any edge that still fails. No `edges` when it is too small even then.
 */
export function boardsOf(p: RoofPlane): { edges?: Array<[Pt, Pt]>; bare: ReadonlySet<number> } {
  const n = p.ring.length;
  const bare = new Set<number>();
  const outer = (k: number): boolean => p.edges[k] === "eave" || p.edges[k] === "verge";
  for (let pass = 0; pass < 3; pass++) {
    const { edges, turned, out } = drawnIn(p, (k) => outer(k) && !bare.has(k));
    if (!turned.length && !out.length) return { edges, bare };
    if (!p.edges.includes("cheek")) break;
    const beside = turned.flatMap((k) => [(k + n - 1) % n, (k + 1) % n]);
    for (const k of pass === 0 && turned.length ? beside : [...beside, ...turned, ...out]) if (outer(k)) bare.add(k);
  }
  return { bare: new Set() };
}

/** Every corner of a polygon, its holes' too: what a cut or a triangulation goes over. */
const cornersOf = (p: Polygon): number => (p.holes ?? []).reduce((n, h) => n + h.length, p.outer.length);

/** Charge the candidate scans and the edge pairs of each local split before doing it. One
 * allowance per mesh, including carried roofs. No line of a flue is extended across a plane. */
export class RoofCuts {
  /** How often {@link charge} has refused: what was asked for in between is not known. */
  refused = 0;
  private remaining = 8_000_000;
  private readonly boxes = new Map<Polygon, ReturnType<typeof box>>();
  private readonly cutUp = new Map<Polygon, Tri[]>();

  /** What is left of the allowance. */
  get left(): number {
    return this.remaining;
  }

  charge(n: number): boolean {
    if (n > this.remaining) {
      this.refused++;
      return false;
    }
    this.remaining -= n;
    return true;
  }

  /** The plan area (µm²) `p` and `q` share, or `undefined` when the allowance does not reach to find it. */
  shared(p: Polygon, q: Polygon): number | undefined {
    const [a, b] = [this.bounds(p), this.bounds(q)];
    if (!a || !b || !this.charge(1)) return undefined;
    if (!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1)) return 0;
    const [s, t] = [this.triangles(p), this.triangles(q)];
    return s && t && this.charge(cornersOf(p) * cornersOf(q)) ? trianglesOverlap(s, t) : undefined;
  }

  /** Roof windows are convex quadrilaterals. Test their separating axes
   * directly: a long seam can have a substantial spurious area. Each corner
   * rounds by at most 0.5 µm per coordinate, so the gap along (nx, ny) can
   * shrink by at most |nx| + |ny|. Axis-aligned contacts are exact. */
  lightsOverlap(p: Polygon, q: Polygon): boolean {
    const [a, b] = [this.bounds(p), this.bounds(q)];
    if (!a || !b || !this.charge(1)) return false;
    if (a.x0 >= b.x1 || a.x1 <= b.x0 || a.y0 >= b.y1 || a.y1 <= b.y0) return false;
    if (!this.charge(2 * p.outer.length * q.outer.length)) return false;
    // roofLight orders both rings counterclockwise in plan coordinates.
    const separated = (s: Pt[], t: Pt[]) =>
      s.some(([x, y], i) => {
        const [u, v] = s[(i + 1) % s.length]!;
        const nx = y - v;
        const ny = u - x;
        const rounding = nx && ny ? Math.abs(nx) + Math.abs(ny) : 0;
        return t.every(([tx, ty]) => nx * (tx - x) + ny * (ty - y) <= rounding);
      });
    return !separated(p.outer, q.outer) && !separated(q.outer, p.outer);
  }

  /** Broad phase after shared() has already paid for both boxes. */
  touches(p: Polygon, q: Polygon, seam: number): boolean {
    const a = this.boxes.get(p);
    const b = this.boxes.get(q);
    return !!a && !!b && a.x0 <= b.x1 + seam && b.x0 <= a.x1 + seam && a.y0 <= b.y1 + seam && b.y0 <= a.y1 + seam;
  }

  /** `p` in triangles, made once, and charged as every corner looked at for every corner, the joins of its holes included. */
  private triangles(p: Polygon): Tri[] | undefined {
    const known = this.cutUp.get(p);
    if (known || !this.charge(cornersOf(p) ** 2)) return known;
    const t = triangles(p);
    this.cutUp.set(p, t);
    return t;
  }

  private bounds(p: Polygon): ReturnType<typeof box> | undefined {
    const known = this.boxes.get(p);
    if (known || !this.charge(p.outer.length)) return known;
    const b = box(p.outer);
    this.boxes.set(p, b);
    return b;
  }

  split(poly: Polygon, openings: readonly Polygon[]): Polygon[] | null {
    return this.divide(poly, openings)?.clear ?? null;
  }

  /** `poly` cut along `openings`, the part in them kept too. One they miss is returned as it was given. */
  divide(poly: Polygon, openings: readonly Polygon[]): SlabSplit | null {
    const whole: SlabSplit = { under: [], clear: [poly] };
    if (!openings.length) return whole;
    if (!this.charge(openings.length + poly.outer.length)) return null;
    const bounds = box(poly.outer);
    const here: Polygon[] = [];
    for (const h of openings) {
      let b = this.boxes.get(h);
      if (!b) {
        if (!this.charge(h.outer.length)) return null;
        b = box(h.outer);
        this.boxes.set(h, b);
      }
      if (bounds.x0 < b.x1 && b.x0 < bounds.x1 && bounds.y0 < b.y1 && b.y0 < bounds.y1) here.push(h);
    }
    if (!here.length) return whole;
    const n = here.reduce((sum, h) => sum + cornersOf(h), cornersOf(poly));
    if (!this.charge(n * n)) return null;
    const split = cutUnder(poly, here, "roof-opening");
    if (!split?.clear.every((p) => tidyRings(p))) return null;
    return split.under.length ? split : whole;
  }
}

function box(ring: Pt[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/** Whether a node of a roof's kind is a roof window's: a roof's own parts are its planes and boards. */
export const isRoofWindow = (n: { kind: string; part?: string }): boolean =>
  n.kind === "roof" && (n.part === "frame" || n.part === "glass");

/** A roof window's frame and pane, and the hole they fill. */
export interface RoofLight {
  opening: Polygon;
  frame: Shell[];
  glass: Shell[];
  /** What a section draws them as: their own corners, in the roof's plane. */
  drawn: DrawnAs;
}

/**
 * A roof window in its plane (card RM9.282; `design/roof-window.md`, 3D): `ring` its projected corners. The
 * hole goes straight down through the slab, so its edges and the frame's faces against it are one. The frame
 * is four members `face` µm wide measured in the plane, as deep as the slab; the pane, `pane` µm thick
 * measured upright, lies in the plane between them. `undefined` when no glass is left between the members.
 */
export function roofLight(
  p: RoofPlane,
  ring: readonly Pt[],
  e: number,
  face: number,
  pane: number,
): RoofLight | undefined {
  const z = heightOf(p.ring, p.z);
  const outer = area2(ring) > 0 ? ring : [...ring].reverse();
  const n = outer.length;
  /** The way along each edge that `face` is, by the edge's true length. */
  const inset = outer.map((a, k): number => {
    const b = outer[(k + 1) % n] as Pt;
    return face / Math.hypot(b[0] - a[0], b[1] - a[1], z(b) - z(a));
  });
  if (n !== 4 || inset.some((f) => !(f < 0.5))) return undefined;
  const inner = outer.map((a, k): Pt => {
    const [b, d] = [outer[(k + 1) % n] as Pt, outer[(k + n - 1) % n] as Pt];
    const [f, g] = [inset[k] as number, inset[(k + n - 1) % n] as number];
    return [
      Math.round(a[0] + (b[0] - a[0]) * f + (d[0] - a[0]) * g),
      Math.round(a[1] + (b[1] - a[1]) * f + (d[1] - a[1]) * g),
    ];
  });
  const drawn: DrawnAs = new Map();
  const built = (r: readonly Pt[], deep: number): Shell[] => {
    const pts = new Points();
    const top = (i: number): number => e + Math.round(z(pts.at[i] as Pt));
    // A pane or a member has four corners: never past the allowance.
    const shells = solidOver(cellsOf({ outer: [...r] }, pts) ?? [], pts, (i) => top(i) - deep, top);
    drawAs(drawn, shells, planePieces(p, [{ outer: [...r] }], e, "", deep));
    return shells;
  };
  const glass = built(inner, pane);
  if (!glass.length) return undefined;
  const members = outer.map((a, k) => {
    const j = (k + 1) % n;
    return built([a, outer[j] as Pt, inner[j] as Pt, inner[k] as Pt], ROOF_BUILDUP_MM * MM);
  });
  return { opening: { outer: [...outer] }, frame: members.flat(), glass, drawn };
}

/** A pitched roof's slabs and boards at its storey's elevation `e` (µm). On a failed split
 * discard the entire attempt: never open one slope and leave a plug in its neighbour. `tooLarge` counts the pieces
 * left out because their cells are past `MAX_CAP_SPLIT_WORK`, for the caller's ledger. */
export function roofParts(roof: Roof, e: number, cuts?: RoofCuts, openings: readonly Polygon[] = []) {
  let tooLarge = 0;
  const slabs: RoofPart[] = [];
  const boards = { fascia: [] as Shell[], verge: [] as Shell[] };
  let bare = 0;
  let edgesBare = 0;
  let failed = false;
  (roof.planes ?? []).forEach((p, i) => {
    const z = heightOf(p.ring, p.z);
    const known = new Map(p.ring.map((q, k) => [`${q[0]},${q[1]}`, p.z[k] as number] as const));
    const solid = (poly: Polygon): Shell[] => {
      const pts = new Points();
      const cells = cellsOf(poly, pts);
      if (!cells) {
        tooLarge++;
        return [];
      }
      const top = (k: number): number => {
        const q = pts.at[k] as Pt;
        return e + (known.get(`${q[0]},${q[1]}`) ?? Math.round(z(q)));
      };
      return connected(cells).flatMap((g) => solidOver(g, pts, (k) => top(k) - ROOF_BUILDUP_MM * MM, top));
    };
    const build = (poly: Polygon): Shell[] => {
      if (!cuts) return solid(poly);
      if (failed) return [];
      const pieces = cuts.split(poly, openings);
      if (!pieces) failed = true;
      return pieces?.flatMap(solid) ?? [];
    };
    const any = p.edges.some((w) => w === "eave" || w === "verge");
    const { edges: inner, bare: without } = any ? boardsOf(p) : { bare: new Set<number>() };
    edgesBare += without.size;
    if (any && !inner) bare++;
    slabs.push({ part: `plane-${i}`, shells: build({ outer: inner ? inner.flat() : p.ring }) });
    if (!inner) return;
    p.ring.forEach((a, k) => {
      if ((p.edges[k] !== "eave" && p.edges[k] !== "verge") || without.has(k)) return;
      const j = (k + 1) % p.ring.length;
      const [from, to] = inner[k] as [Pt, Pt];
      const quad = { outer: [a, p.ring[j] as Pt, to, from] };
      pushAll(boards[p.edges[k] === "eave" ? "fascia" : "verge"], build(quad));
    });
  });
  return {
    failed,
    tooLarge,
    parts: [
      ...slabs,
      ...(["fascia", "verge"] as const).flatMap((part) =>
        boards[part].length > 0 ? [{ part, shells: boards[part] }] : [],
      ),
    ],
    bare,
    edgesBare,
  };
}

/** The storey over a roof's own, heights in µm over that own storey's floor. A wall without a `top` follows the roof. */
export interface StoreyOver {
  slab: readonly Polygon[];
  bottom: number;
  top: number;
  walls: ReadonlyArray<{ plan: readonly Polygon[]; top?: number }>;
}

/**
 * The boards that close a main roof's cheeks (card RM9.314), at its storey's elevation `e` (µm). The main roof
 * stops at the wing's eaves lines, and the wing's eaves stand above it from its own eaves to the foot of the
 * valley: without a board one would look into the house there. Each is {@link ROOF_BOARD_MM} thick, on the wing's
 * side of the line, from the main slab's underside up to the wing's. It gives way to a wall that follows the roof
 * (`top` left out), which reaches the wing's underside itself, and stands on one that ends lower, at `top` (µm over
 * the floor). Such a wall runs on from the line to the wing's own wall under nothing but the wing's eaves, so it is
 * closed there in the same way, over its whole thickness. Where the storey above stands in the way, a board stops at
 * its slab and goes on from it, but for that storey's walls. `left` counts the cheeks left open.
 *
 * A wall dormer's two sides (card RM9.430) are cheeks as well, against a plane of the same roof. They start at the
 * outer face of the wall its front stands on, and it has no side wall of its own for a lower wall to run on to. One
 * that ends on the line of a wing's eaves stands over the wing's plane there, or under it where the wing is higher.
 * `drawn` is what a section draws those at a dormer's side as (card RM9.453); no view draws the others.
 *
 * Over a wall `behind` says stands behind a board, that board goes on ({@link behindBoards}).
 */
export function cheekBoards(
  roof: Roof,
  others: readonly Roof[],
  walls: ReadonlyArray<{ id: string; plan: readonly Polygon[]; top?: number }>,
  e: number,
  above: StoreyOver | undefined,
  cuts: SlabCuts,
  behind?: ReadonlyMap<string, readonly BehindBoard[]>,
): { shells: Shell[]; left: number; drawn: DrawnAs } {
  const out = { shells: [] as Shell[], left: 0, drawn: new Map() as DrawnAs };
  const dormers = dormersOf(roof);
  const under = (p: RoofPlane): Height => {
    const top = heightOf(p.ring, p.z);
    return (q) => Math.round(top(q)) - ROOF_BUILDUP_MM * MM;
  };
  const short = walls.filter((o) => o.top !== undefined);
  const known = new Map<RoofPlane, Set<unknown>>();
  /** The walls that end low and have a face along the line the plane's height is measured at; looked for once a plane. */
  const frontsOf = (p: RoofPlane): Set<unknown> => {
    const [u, v] = p.datum?.line ?? [];
    let found = known.get(p);
    if (!found) {
      found = new Set(u && v ? short.filter((o) => hasFace(u, v, o.plan)) : []);
      known.set(p, found);
    }
    return found;
  };
  /** One cheek: the lower plane `p`, its line, and the turn of the ring that `a`-`b` goes round, to whose right or left it stands. */
  const cheek = ({ p, a, b, turn }: Cheek): void => {
    const { len, w, move, quad, dormer, host, wing } = cheekAt(roof, dormers, others, { p, a, b, turn });
    if (!host || !wing) {
      out.left++;
      return;
    }
    const [low, high] = [under(p), under(wing)];
    const solid = (poly: Polygon, foot = -Infinity, cap = Infinity): void => {
      const pts = new Points();
      // A board's plan is a strip between two lines: never past the allowance.
      let cells = cellsOf(poly, pts) ?? [];
      const at = (i: number): Pt => pts.at[i] as Pt;
      // The foot bends where what it stands on passes one of the two slabs, the top where it stops short of them.
      for (const at of [foot, cap].filter(Number.isFinite))
        for (const [ring, under] of [[p.ring, low] as const, [wing.ring, high] as const]) {
          const l = contour({ roof: 0, ring, under }, at, cells, pts);
          if (l) cells = cutCells(cells, l, pts);
        }
      const top = (i: number): number => Math.min(high(at(i)), cap);
      for (const group of connected(cells)) {
        const shells = solidOver(
          group,
          pts,
          (i) => e + Math.min(Math.max(low(at(i)), foot), top(i)),
          (i) => e + top(i),
        );
        pushAll(out.shells, shells);
        if (wing.dormer || p.dormer)
          drawAs(
            out.drawn,
            shells,
            boardPieces(group, pts, { ring: p.ring, z: low }, { ring: wing.ring, z: high }, foot, cap, e),
          );
      }
    };
    let open = false;
    /** `poly` cut along `region`; a cut that does not resolve or cannot be paid is not "nothing there": the cheek counts as left open. */
    const cutAt = (poly: Polygon, region: readonly Polygon[]): SlabSplit | null => {
      if (!region.length) return { clear: [poly], under: [] };
      const split = cuts.cut(poly, region, "roof");
      if (!split) open = true;
      return split;
    };
    const board = (poly: Polygon, foot = -Infinity): void => {
      const over = above && cutAt(poly, above.slab);
      if (!above || !over) {
        solid(poly, foot);
        return;
      }
      for (const q of over.clear) solid(q, foot);
      for (const q of over.under) {
        solid(q, foot, above.bottom);
        const free = cutAt(
          q,
          above.walls.flatMap((w) => w.plan),
        );
        for (const u of free?.clear ?? []) solid(u, Math.max(foot, above.top));
        for (const w of above.walls)
          if (w.top !== undefined) for (const u of cutAt(q, w.plan)?.under ?? []) solid(u, Math.max(foot, w.top));
      }
    };
    // A wall that stands behind this board is under it, not in its way, but for what of it is past a shallow strip.
    const key = cheekKey(a, b);
    const split = cutAt(
      quad,
      walls.flatMap((x) => {
        const strip = behind?.get(x.id)?.find((s) => s.cheek === key);
        if (!strip) return x.plan;
        if (!strip.shallow) return [];
        // The rest of the board is cut, not the wall. What that cannot settle leaves the board whole over the wall,
        // which ends behind it: never a wall brought down with a board that stops at it.
        const rest: Polygon = {
          outer: [strip.ring[3], strip.ring[2], quad.outer[2], quad.outer[3]].map((q) => q as Pt),
        };
        return cutAt(rest, x.plan)?.under ?? [];
      }),
    );
    for (const poly of split?.clear ?? [quad]) board(poly);
    // The main roof's own wall can have its corner past the board, between it and the wing's wall.
    const fronts = dormer ? new Set() : frontsOf(p);
    if (split && (split.under.length ? short.length : fronts.size)) {
      // From the board on, the main wall has nothing over it but the wing's eaves, as far as the wing's own wall.
      const ids = host.walls && new Set(host.walls);
      const own = ids
        ? walls.filter((o) => ids.has(o.id))
        : host.wall === undefined
          ? []
          : walls.filter((o) => o.id === host.wall);
      const face = wing.dormer ? null : wallFace(a, b, Math.sign(w), own);
      let strip: Polygon[] | null | undefined = face && [{ outer: [move(a), move(b), face[1], face[0]] }];
      if (face && !p.dormer) {
        // The valley runs on past the line's foot: up to it the wing's plane is what is over the wall.
        const far = wing.ring.reduce((m, q) => Math.max(m, Math.hypot(q[0] - a[0], q[1] - a[1])), len) / len;
        const on = (q: Pt, f: number): Pt => [
          Math.round(q[0] + (b[0] - a[0]) * f),
          Math.round(q[1] + (b[1] - a[1]) * f),
        ];
        const band: Polygon = { outer: [on(move(a), -far), on(move(b), far), on(face[1], far), on(face[0], -far)] };
        strip = cutAt(band, [{ outer: wing.ring }])?.under ?? strip;
      }
      for (const o of short) {
        const top = o.top as number;
        const across = split.under.flatMap((q) => cutAt(q, o.plan)?.under ?? []);
        for (const poly of across) board(poly, top);
        if ((!across.length && !fronts.has(o)) || strip === null) continue;
        if (!strip) {
          if (across.length) open = true;
          continue;
        }
        const rest = walls.flatMap((x) => (x === o ? [] : x.plan));
        // The strip is cut, not the wall: a house's whole wall can have any number of corners.
        for (const u of strip.flatMap((q) => cutAt(q, o.plan)?.under ?? []))
          for (const poly of cutAt(u, rest)?.clear ?? []) board(poly, top);
      }
    }
    if (open) out.left++;
  };
  cheeksOf(roof).forEach(cheek);
  const ends = dormerEnds(roof, others);
  ends.cheeks.forEach(cheek);
  out.left += ends.open;
  return out;
}

/**
 * Where a dormer ends on the line of a wing's eaves the main plane has no edge there: the board stands between the
 * dormer's plane and the wing's, on the side of the higher, and changes sides where the two cross. Where one reaches in
 * under that roof (card RM9.461) the wing's plane has the edge, and the wing the board. `open` counts the sides with no
 * plane beside them.
 */
function dormerEnds(roof: Roof, others: readonly Roof[]): { cheeks: Cheek[]; open: number } {
  const out = { cheeks: [] as Cheek[], open: 0 };
  const dormers = dormersOf(roof);
  if (!dormers.length) return out;
  const cheeks = [...cheeksOf(roof), ...others.flatMap((r) => cheeksOf(r))];
  for (const d of dormers)
    for (const [a, b, beside, turn] of sidesLeft(d, cheeks)) {
      const p = others.flatMap((r) => r.planes ?? []).find((q) => where(beside, q.ring) !== false);
      if (!p) {
        out.open++;
        continue;
      }
      const [dormer, wing] = [heightOf(d.ring, d.z), heightOf(p.ring, p.z)];
      /** How much higher the wing is. */
      const [ha, hb] = [wing(a) - dormer(a), wing(b) - dormer(b)];
      const stretch = (u: Pt, v: Pt, over: number): void => {
        if (Math.hypot(v[0] - u[0], v[1] - u[1]) <= MM) return;
        out.cheeks.push(over > 0 ? { p: d, a: v, b: u, turn } : { p, a: u, b: v, turn });
      };
      if (Math.min(ha, hb) < -MM && Math.max(ha, hb) > MM) {
        const t = ha / (ha - hb);
        const at: Pt = [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
        stretch(a, at, ha);
        stretch(at, b, hb);
      } else stretch(a, b, ha + hb);
    }
  return out;
}

/**
 * A board between two planes as a section draws it (`cheekBoards`): over `cells`, already cut where a plane passes
 * `foot` or `cap`, from the higher of `low` and `foot` up to the lower of `high` and `cap`. Where the two planes cross
 * within a cell it is cut there too, and what has no height goes.
 */
function boardPieces(
  cells: readonly Cell[],
  pts: Points,
  low: { ring: readonly Pt[]; z: Height },
  high: { ring: readonly Pt[]; z: Height },
  foot: number,
  cap: number,
  e: number,
): PlanePiece[] {
  let all = [...cells];
  const over = contour({ roof: 0, ring: low.ring, under: (q) => high.z(q) - low.z(q) }, 0, all, pts);
  if (over) all = cutCells(all, over, pts);
  const alike = new Map<string, { based: boolean; capped: boolean; cells: Cell[] }>();
  for (const c of all) {
    const at = centreOf(c, pts);
    const [based, capped] = [low.z(at) < foot, high.z(at) > cap];
    if (Math.min(high.z(at), cap) <= Math.max(low.z(at), foot)) continue;
    const k = `${based} ${capped}`;
    const g = alike.get(k) ?? { based, capped, cells: [] };
    alike.set(k, g);
    g.cells.push(c);
  }
  return [...alike.values()].flatMap(({ based, capped, cells: those }) => {
    const under = based ? undefined : slopeOf(low.ring, low.z, e);
    const head = capped ? undefined : slopeOf(high.ring, high.z, e);
    return joinConvex(those, pts).map(
      (ring): PlanePiece => ({
        ring,
        z0: e + (based ? foot : minOf(ring.map(low.z))),
        z1: e + (capped ? cap : maxOf(ring.map(high.z))),
        ...(under ? { foot: under } : {}),
        ...(head ? { head } : {}),
      }),
    );
  });
}

interface Cheek {
  p: RoofPlane;
  a: Pt;
  b: Pt;
  turn: number;
}

/** Where a cheek's board stands: its plan `quad`, off the line `a`-`b` by `move`, and the plane of `host` over it, if any. */
function cheekAt(roof: Roof, dormers: readonly RoofPlane[], others: readonly Roof[], { a, b, turn }: Cheek) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const w = (ROOF_BOARD_MM * MM * (turn > 0 ? 1 : -1)) / len;
  // Off the line, away from the plane.
  const move = (q: Pt): Pt => [Math.round(q[0] + (b[1] - a[1]) * w), Math.round(q[1] - (b[0] - a[0]) * w)];
  const quad: Polygon = { outer: [a, b, move(b), move(a)] };
  const mid: Pt = [0, 1].map((n) => quad.outer.reduce((t, q) => t + (q[n] as number), 0) / 4) as Pt;
  const dormer = dormers.find((q) => where(mid, q.ring) !== false);
  const host = dormer ? roof : others.find((r) => r.planes?.some((q) => where(mid, q.ring) !== false));
  const wing = dormer ?? host?.planes?.find((q) => where(mid, q.ring) !== false);
  return { len, w, move, quad, dormer, host, wing };
}

const cheekKey = (a: Pt, b: Pt): string => `${a} ${b}`;

/**
 * What each strip costs each piece of the wall it is in, for each it has already: all of them are looked at for each
 * piece of its top. Measured: the allowance goes to about 440 on a wall of one piece, which take 5 s.
 */
const STRIP_WORK = 2000;

/** The strip of a wall behind a wing's board: there the lower plane goes on over it, and the board stands on it. */
export interface BehindBoard {
  /** The cheek whose board it is. */
  cheek: string;
  /** The roof of the lower plane. */
  roof: Roof;
  ring: readonly Pt[];
  under: Height;
  /** Whether the strip is less deep than the board: past it the wall stands in the board's way. */
  shallow?: true;
  /** Whether the board closes a dormer's side. */
  dormer?: true;
}

/**
 * The walls that end behind a board under a wing's eaves (card RM9.558), by id. A wall that only crosses the line of
 * the board, as the main roof's own wall does on its way out from under the wing, went up to the wing's plane as far
 * as that line: its end stood in the face of the board, a patch of wall in it. It stops the board's thickness short.
 *
 * The same at a dormer's two sides (card RM9.584), on the line of a wing's eaves too (RM9.608), and under eaves
 * shallower than the board is thick, where the board goes over the wall as deep as the face of the wing's own side
 * wall.
 *
 * A board is left broken by its walls, as before, where one of them stands along it from the line in (a wing without
 * eaves: its own side wall is what closes it), and so is one over an opening, whose head the lower plane would bring down. `walls`: those
 * that follow the roof. All of it is paid for in `cuts`; what that refuses stays as it was, and `unread` is told its roof.
 */
export function behindBoards(
  roofs: readonly Roof[],
  walls: ReadonlyArray<{ id: string; plan: readonly Polygon[]; thickness: number; cuts: ReadonlyArray<readonly Pt[]> }>,
  cuts: SlabCuts,
  unread: (roof: Roof) => void = () => {},
): Map<string, BehindBoard[]> {
  const out = new Map<string, BehindBoard[]>();
  // Finding the plane over a board reads every plane there is.
  const planes = roofs.reduce((n, r) => (r.planes ?? []).reduce((m, p) => m + p.ring.length, n + 1), 0);
  const corners = walls.reduce((n, o) => n + o.plan.reduce((m, q) => m + cornersOf(q), o.cuts.length), 0);
  for (const roof of roofs) {
    const before = cuts.refused;
    const others = roofs.filter((r) => r !== roof);
    // The line of every side of a dormer is read against every cheek for the ones that end at a wing's eaves.
    const ends = cuts.charge(dormersOf(roof).length * planes) ? dormerEnds(roof, others).cheeks : [];
    for (const c of [...cheeksOf(roof).filter((x) => !x.p.dormer), ...ends]) {
      const { a, b, p } = c;
      if (!cuts.charge(planes + corners)) break;
      const { len, quad, host, wing } = cheekAt(roof, dormersOf(roof), others, c);
      if (!host || !wing) continue;
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const inner = quad.outer[3] as Pt;
      const depth = (inner[0] - a[0]) * -uy + (inner[1] - a[1]) * ux;
      /** How far along the line, and how far into the board from it. */
      const at = (q: Pt): Pt => [
        (q[0] - a[0]) * ux + (q[1] - a[1]) * uy,
        ((q[0] - a[0]) * -uy + (q[1] - a[1]) * ux) * Math.sign(depth),
      ];
      const deep = Math.abs(depth);
      const near = box(quad.outer);
      const meets = (ring: readonly Pt[]): boolean => {
        const r = box([...ring]);
        return r.x0 <= near.x1 && near.x0 <= r.x1 && r.y0 <= near.y1 && near.y0 <= r.y1;
      };
      /** How far into the board the edges are that run along it, in it or on a face of it: 0 where one is not parallel. */
      const along = (q: Polygon): number[] =>
        [q.outer, ...(q.holes ?? [])].flatMap(edgesOf).flatMap(([u, v]) => {
          const [[s0, d0], [s1, d1]] = [at(u), at(v)];
          if (Math.abs(d1 - d0) >= Math.abs(s1 - s0)) return [];
          const beside =
            Math.max(s0, s1) >= -SAME_Z_UM &&
            Math.min(s0, s1) <= len + SAME_Z_UM &&
            Math.max(d0, d1) >= -SAME_Z_UM &&
            Math.min(d0, d1) <= deep + SAME_Z_UM;
          if (!beside) return [];
          return [Math.abs(d1 - d0) > SAME_Z_UM ? 0 : Math.min(d0, d1)];
        });
      const here = walls.filter((o) => o.plan.some((q) => meets(q.outer)));
      // Where a face runs along in the board, the wing's own side wall under eaves shallower than the board is thick,
      // the board is as deep as that face only: what is past it is wall (card RM9.584).
      const face = minOf([deep, ...here.flatMap((o) => o.plan.filter((q) => meets(q.outer)).flatMap(along))]);
      if (face <= MM) continue;
      const shallow = face < deep - SAME_Z_UM;
      const into = (q: Pt, end: Pt): Pt => [
        Math.round(q[0] + ((end[0] - q[0]) * face) / deep),
        Math.round(q[1] + ((end[1] - q[1]) * face) / deep),
      ];
      const strip: Polygon = shallow ? { outer: [a, b, into(b, quad.outer[2] as Pt), into(a, inner)] } : quad;
      const crossing: string[] = [];
      const broken = here.some((o) => {
        const plan = o.plan.filter((q) => meets(q.outer));
        const split = cuts.cut(strip, plan, "roof");
        if (!split) return true;
        if (!split.under.length) return false;
        // Across the board, and not one whose length it stands in.
        const wide = split.under.some((q) => {
          const run = q.outer.map((t) => at(t)[0]);
          return maxOf(run) - minOf(run) > 2 * o.thickness;
        });
        if (wide || o.cuts.some(meets)) return true;
        if (!cuts.charge(STRIP_WORK * o.plan.length * (1 + (out.get(o.id)?.length ?? 0)))) return true;
        crossing.push(o.id);
        return false;
      });
      if (broken) continue;
      const top = heightOf(p.ring, p.z);
      // At a dormer's end on a wing's eaves the lower plane can be the wing's.
      const lower = others.find((r) => r.planes?.includes(p)) ?? roof;
      for (const id of crossing)
        out.set(id, [
          ...(out.get(id) ?? []),
          {
            cheek: cheekKey(a, b),
            roof: lower,
            ring: strip.outer,
            under: (q) => top(q) - ROOF_BUILDUP_MM * MM,
            ...(shallow ? { shallow: true as const } : {}),
            ...(wing.dormer || p.dormer ? { dormer: true as const } : {}),
          },
        ]);
    }
    if (cuts.refused !== before) unread(roof);
  }
  return out;
}

/** The edges of a roof's planes that another plane stands above. */
const cheeksOf = (roof: Roof): Cheek[] =>
  (roof.planes ?? []).flatMap((p) =>
    p.edges.flatMap((word, k): Cheek[] =>
      word === "cheek"
        ? [{ p, a: p.ring[k] as Pt, b: p.ring[(k + 1) % p.ring.length] as Pt, turn: area2(p.ring) }]
        : [],
    ),
  );

/**
 * What of a dormer's two sides, from the outer face of its wall in, no cheek of `own` stands on: each stretch as a
 * line with the dormer on its board's side, a point 1 mm past it, and the turn {@link Cheek} asks for.
 */
function sidesLeft(d: RoofPlane, own: readonly Cheek[]): Array<[Pt, Pt, Pt, number]> {
  const face = d.datum?.line;
  if (!face) return [];
  const n = d.ring.length;
  const turn = area2(d.ring);
  const off = (q: Pt, u: Pt, v: Pt): number =>
    ((v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0])) / Math.hypot(v[0] - u[0], v[1] - u[1]);
  return d.edges.flatMap((word, k) => {
    if (word !== "verge") return [];
    // Turned round, so that the board stands inside the dormer.
    const [b, a] = [d.ring[k] as Pt, d.ring[(k + 1) % n] as Pt];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [da, db] = [off(a, ...face), off(b, ...face)];
    // A side a wing cuts short may start behind the face.
    const at = Math.min(1, Math.max(0, da / (da - db)));
    // The inner end is the higher one: its roof rises all the way in.
    const inner = (d.z[(k + 1) % n] as number) > (d.z[k] as number) ? 0 : 1;
    let gaps: Array<[number, number]> = [inner === 0 ? [0, at] : [at, 1]];
    for (const c of own) {
      if (Math.max(Math.abs(off(c.a, a, b)), Math.abs(off(c.b, a, b))) > MM) continue;
      const [s, t] = [c.a, c.b]
        .map((q) => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / len ** 2)
        .sort((x, y) => x - y) as [number, number];
      gaps = gaps.flatMap(
        ([u, v]): Array<[number, number]> => [
          [u, Math.min(v, s)],
          [Math.max(u, t), v],
        ],
      );
      gaps = gaps.filter(([u, v]) => (v - u) * len > MM);
    }
    const point = (t: number, out = 0): Pt => [
      Math.round(a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / len) * out),
      Math.round(a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / len) * out),
    ];
    const past = turn > 0 ? MM : -MM;
    return gaps.map(([u, v]): [Pt, Pt, Pt, number] => [point(u), point(v), point((u + v) / 2, past), turn]);
  });
}

/** Whether a face longer than 1 mm lies in the line through `a` and `b`, to the millimetre. */
function hasFace(a: Pt, b: Pt, plan: readonly Polygon[]): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const off = (q: Pt): number => Math.abs(cross(a, b, q)) / len;
  return plan.some((q) =>
    edgesOf(q.outer).some(([u, v]) => Math.hypot(v[0] - u[0], v[1] - u[1]) > MM && off(u) <= MM && off(v) <= MM),
  );
}

/**
 * The line `a`-`b` moved out (to `side`, 1 the right of the way) to the nearest face of a wing's wall that runs along
 * it: `null` when that is within a board's thickness, `undefined` when no face does.
 */
function wallFace(a: Pt, b: Pt, side: number, walls: ReadonlyArray<{ plan: readonly Polygon[] }>) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, ny] = [((b[1] - a[1]) / len) * side, (-(b[0] - a[0]) / len) * side];
  const off = (q: Pt): number => (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
  const along = walls
    .flatMap((w) => w.plan.flatMap((q) => edgesOf(q.outer)))
    .flatMap(([u, v]) => {
      const run = Math.hypot(v[0] - u[0], v[1] - u[1]);
      // `a`-`b` can be short, and its ends are rounded: over the wall's length that turns it by so much.
      const slack = 2 * (1 + run / len);
      return run > MM && Math.abs(off(u) - off(v)) <= Math.min(slack, run / 100) ? [Math.max(off(u), off(v))] : [];
    });
  if (!along.length) return undefined;
  const d = minOf(along);
  if (d <= ROOF_BOARD_MM * MM) return null;
  return [a, b].map((q): Pt => [Math.round(q[0] + nx * d), Math.round(q[1] + ny * d)]) as [Pt, Pt];
}

/** One part of a wall as extruded, with absolute top heights and no roof on the sheltered part. */
export interface WallPart {
  poly: Polygon;
  roof: Roof | undefined;
  low: number;
  high: number;
}

/** How a top follows the roof: up to `cap` (µm over the storey's floor) at most, when there is one. */
export interface Follow {
  /** Where an outline takes precedence, keep the wall's actual roof assignments for sections. */
  parts?: WallPart[];
  /** The top in convex pieces, each under one plane, for a section to draw (card RM9.452): the cells the shells are built of. */
  tops?: TopPiece[];
  /** The full wall band behind protruding trim, used only to decide which rooms screen a carried roof. */
  wallBand?: () => Polygon;
  /** Distance between the faces of a wall, including over an opening. */
  thickness?: number;
  /** Where a board of a wing's eaves stands before it: there the lower plane is what it follows. */
  behind?: readonly BehindBoard[];
  /** Collect the cells with no height for joint ownership, without triangulating shells. */
  empty?: Polygon[];
  /** No higher than this anywhere (a slab above, or a storey above the wall). */
  cap?: number;
  /**
   * The top where no roof is overhead (a wall that runs on past the roof's edge). Left out, the nearest
   * plane runs on over it (a post whose outer half stands past the eave).
   */
  outside?: number;
}

/**
 * A region's solid under the roof: its shells (one `null` for a region no solid can be built over, as
 * `prism` returns), and its lowest and highest top (µm over the floor; the foot's where nothing stands).
 */
export interface FollowedSolid {
  shells: Array<Shell | null>;
  low: number;
  high: number;
  /** The ids of the storey's other roofs its top goes up through: lower there than the one it follows. */
  through?: Set<string>;
  /** Its one `null` shell is a cap past `MAX_CAP_SPLIT_WORK`, not a degenerate polygon (card RM9.570). */
  tooLarge?: true;
}

export interface Underside {
  low: number;
  high: number;
}

/** A storey's pitched roofs, as what stands under them sees them. Heights are µm over the storey's floor. */
export interface RoofField {
  /** How much of `poly`'s plan lies under the planes, 0…1. */
  share: (polys: readonly Polygon[], thickness?: number) => number;
  /** The least and greatest underside over the covered part of `polys`, undefined if none.
   * For a flue, also measure each overlapping roof independently on the same cells. */
  underside: (polys: readonly Polygon[], ranges?: Map<Roof, Underside>, thickness?: number) => Underside | undefined;
  /** Whether `p` lies under a plane. */
  over: (p: Pt) => boolean;
  /**
   * `poly` from `bottom` up to the underside of the planes over it (`to`), at elevation `e`. `bottom`
   * and the results are over the storey's floor; `splits` gives absolute heights, as `prism`'s does.
   */
  solid: (poly: Polygon, bottom: number, e: number, to: Follow, splits?: (p: Pt) => readonly number[]) => FollowedSolid;
}

export interface Face {
  roof: number;
  /**
   * Which of the roof's planes meet: 0 for the main ones, a number of its own for each wall dormer (card RM9.430),
   * whose sides stand over the main plane. Two parts have two heights along such a side, so no solid spans both.
   */
  part?: number;
  ring: readonly Pt[];
  under: Height;
}

/** One roof as the field reads it: its planes, where they bend (a ridge, a hip) and where they end. */
interface Cover {
  /** `Rooms.keep`, for a wall that also meets a room the planes shape. */
  keep?: number;
  partitionMask?: (p: Pt) => boolean;
  rooms?: Rooms;
  faces: Face[];
  bends: Line[];
  rims: Line[];
}

/** The edges a wall under the roof is cut along though the roof does not end there for the storey: another plane runs on. */
const BENDS: ReadonlySet<RoofEdge> = new Set(["join", "valley", "cheek"]);

/** The lines whose own span reaches `poly`'s box: each is then cut along its whole length. */
function near(poly: Polygon, lines: readonly Line[]): Line[] {
  const { x0, y0, x1, y1 } = box(poly.outer);
  return lines.filter(
    ([a, b]) =>
      Math.max(a[0], b[0]) >= x0 &&
      Math.min(a[0], b[0]) <= x1 &&
      Math.max(a[1], b[1]) >= y0 &&
      Math.min(a[1], b[1]) <= y1,
  );
}

/** `poly`'s cells cut along `lines`; `null` as {@link cellsOf} gives it. */
const cut = (poly: Polygon, lines: readonly Line[], pts: Points): Cell[] | null => {
  let cells = cellsOf(poly, pts);
  if (!cells) return null;
  for (const l of near(poly, lines)) cells = cutCells(cells, l, pts);
  return cells;
};

export const edgesOf = (ring: readonly Pt[]): Line[] => ring.map((a, k) => [a, ring[(k + 1) % ring.length] as Pt]);

/** One of the lines that lie on one another: the rooms of a row share theirs. A cut runs the whole length anyway. */
function distinct(lines: readonly Line[]): Line[] {
  const seen = new Set<string>();
  return lines.filter(([a, b]) => {
    const key = a[0] === b[0] ? `x${a[0]}` : a[1] === b[1] ? `y${a[1]}` : [a, b].map(String).sort().join(" ");
    return !seen.has(key) && seen.add(key);
  });
}

/** Rooms sometimes end at the wall face. Count a shared stretch of that
 * face, never a corner touch or the narrow remnant of an area overlap. */
function sharesFace(wall: Polygon, floor: Polygon): boolean {
  return edgesOf(wall.outer).some(([a, b]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < MM) return false;
    const along = (p: Pt) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
    return edgesOf(floor.outer).some(([u, v]) => {
      if (Math.abs(cross(a, b, u)) > ON_LINE_UM * len || Math.abs(cross(a, b, v)) > ON_LINE_UM * len) return false;
      const i = along(u);
      const j = along(v);
      return Math.min(len, Math.max(i, j)) - Math.max(0, Math.min(i, j)) >= MM;
    });
  });
}

type Span = [number, number];

/** Join contiguous room edges before asking whether they span a wall face. */
function joined(spans: Span[], bridgeSlivers = false): Span[] {
  const out: Span[] = [];
  for (const [from, to] of spans.sort(([a], [b]) => a - b)) {
    const last = out.at(-1);
    if (last && (from - last[1] <= ON_LINE_UM || (bridgeSlivers && from - last[1] < MM)))
      last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** Look along a straight piece, including a short jamb. Its faces are a wall
 * thickness apart. A room can end anywhere between them, including on the
 * face itself. Its winding tells us which side of that edge the room is on.
 * `own`: the outlined rooms alone settle it, whatever stands across the wall, and reach this far to its ends. */
function partition(
  poly: Polygon,
  thickness: number,
  outlined: Polygon[],
  other: Polygon[],
  own?: number,
): { cuts: Line[]; sheltered: (p: Pt) => boolean } | undefined {
  if (poly.holes?.length) return;
  for (const [a, b] of edgesOf(poly.outer)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < MM) continue;
    const dx = (b[0] - a[0]) / length;
    const dy = (b[1] - a[1]) / length;
    const along = (p: Pt) => (p[0] - a[0]) * dx + (p[1] - a[1]) * dy;
    const across = (p: Pt) => cross(a, b, p) / length;
    const offsets = poly.outer.map(across);
    const lo = minOf(offsets),
      hi = maxOf(offsets);
    if (Math.abs(hi - lo - thickness) > ON_LINE_UM || offsets.some((d) => d > lo + ON_LINE_UM && d < hi - ON_LINE_UM))
      continue;
    const run = poly.outer.map(along);
    const start = minOf(run),
      end = maxOf(run);
    const left: Span[] = [],
      right: Span[] = [];
    const protectedSpans: Span[] = [];
    for (const rooms of [outlined, other]) {
      for (const room of rooms) {
        const winding = Math.sign(area2(room.outer));
        for (const [u, v] of edgesOf(room.outer)) {
          const d = across(u);
          if (d < lo - ON_LINE_UM || d > hi + ON_LINE_UM || Math.abs(across(v) - d) > ON_LINE_UM) continue;
          const i = along(u),
            j = along(v);
          const from = Math.max(start, Math.min(i, j)),
            to = Math.min(end, Math.max(i, j));
          if (to <= from) continue;
          const side = (j - i) * winding > 0 ? left : right;
          const span: Span = [from, to];
          side.push(span);
          if (rooms === outlined) protectedSpans.push(span);
        }
      }
    }
    // End caps can extend half the thickness past the rooms. For a piece
    // no longer than its thickness require the actual span on both sides.
    const cap = end - start > thickness ? thickness / 2 : 0;
    const spansFace = (side: Span[]) =>
      joined(side).some(([u, v]) => u <= start + cap + ON_LINE_UM && v >= end - cap - ON_LINE_UM);
    if (own !== undefined) {
      if (!protectedSpans.length) continue;
      // A room drawn to the walls' faces ends a whole wall short of the corner.
      const past = Math.max(cap, Math.min(own, (end - start) / 2)) + ON_LINE_UM;
      for (const s of protectedSpans) {
        if (s[0] <= start + past) s[0] = start;
        if (s[1] >= end - past) s[1] = end;
      }
    } else if (!spansFace(left) || !spansFace(right)) continue;

    // The end room owns its cap. Only a change of room status warrants a
    // transverse cut. Neither side of a cut can leave a sub-millimetre strip.
    for (const side of own !== undefined ? [] : [left, right]) {
      const first = side[0] as Span,
        last = side[side.length - 1] as Span;
      first[0] = start;
      last[1] = end;
    }
    const spans = joined(protectedSpans, true).filter(([u, v]) => v - u >= MM);
    if (!spans.length) continue;
    const cuts: Line[] = [];
    for (const span of spans) {
      if (span[0] - start < MM) span[0] = start;
      if (end - span[1] < MM) span[1] = end;
      for (const at of span) {
        if (at === start || at === end) continue;
        const x = a[0] + at * dx,
          y = a[1] + at * dy;
        cuts.push([
          [x - dy * lo, y + dx * lo],
          [x - dy * hi, y + dx * hi],
        ]);
      }
    }
    return { cuts, sheltered: (p) => spans.some(([u, v]) => along(p) >= u && along(p) <= v) };
  }
}

/**
 * The area (µm²) of `poly` under at least one of `rings`: a place under two of them counts once. Of a polygon past
 * `MAX_CAP_SPLIT_WORK` none is counted: no solid can be built of it either, and that one's row says why.
 */
export function areaUnder(poly: Polygon, rings: ReadonlyArray<readonly Pt[]>): number {
  const pts = new Points();
  return (cut(poly, rings.flatMap(edgesOf), pts) ?? []).reduce((s, c) => {
    const at = centreOf(c, pts);
    return rings.some((r) => where(at, r) !== false) ? s + Math.abs(area2(c.map((i) => pts.at[i] as Pt))) / 2 : s;
  }, 0);
}

/**
 * The underside of a storey's declared planes, or `undefined` when it declares none. A region under
 * one roof alone is cut where that roof bends. Under several it is also cut where each of them ends, so
 * every piece lies under one plane of one roof; where two lie one over the other the first in the
 * plan's order is the one a wall follows, or the higher of two that share a wall (`sharesWith`, `higherWith`; two that the core joins at valleys do not:
 * each plane ends there, RM9.314).
 */
export function roofField(roofs: readonly Overhead[]): RoofField | undefined {
  let competingRoofs = false;
  const covers: Cover[] = roofs.flatMap((r, roof) => {
    if (r.higherWith || r.sharesWith) competingRoofs = true;
    const faces = (r.planes ?? []).map((p, k): Face => {
      const top = heightOf(p.ring, p.z);
      return { roof, ...(p.dormer ? { part: k } : {}), ring: p.ring, under: (q) => top(q) - ROOF_BUILDUP_MM * MM };
    });
    if (faces.length === 0) return [];
    const [bends, rims]: [Line[], Line[]] = [[], []];
    const seen = new Set<string>();
    for (const p of r.planes ?? [])
      edgesOf(p.ring).forEach(([a, b], k) => {
        const [u, v] = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [a, b] : [b, a];
        const key = `${u[0]},${u[1]},${v[0]},${v[1]}`;
        if (seen.has(key)) return;
        seen.add(key);
        // Past a dormer's side the main plane runs on at another height.
        const bend = BENDS.has(p.edges[k] as RoofEdge) || (p.dormer && p.edges[k] !== "eave");
        (bend ? bends : rims).push([u, v]);
      });
    return [{ faces, bends, rims, rooms: r.rooms }];
  });
  if (covers.length === 0) return undefined;
  const faceAt = (p: Pt, among: readonly Cover[]): Face | undefined => {
    for (const c of among) for (const f of c.faces) if (where(p, f.ring) !== false) return f;
    return undefined;
  };
  /** The face nearest to `p`: what a sliver past the roof's rounded edge, or a post's outer half, follows. */
  const nearest = (p: Pt, among: readonly Cover[]): Face => {
    const faces = among.flatMap((c) => c.faces);
    let [best, d] = [faces[0] as Face, Number.POSITIVE_INFINITY];
    for (const f of faces) {
      const at = toRing(p, f.ring);
      if (at < d) [best, d] = [f, at];
    }
    return best;
  };
  const ringsOf = (among: readonly Cover[]) => among.flatMap((c) => c.faces.map((f) => f.ring));
  const bounds = new Map<Polygon, ReturnType<typeof box>>();
  const boxOf = (p: Polygon): ReturnType<typeof box> => {
    const b = bounds.get(p) ?? box(p.outer);
    bounds.set(p, b);
    return b;
  };
  /** A gable belongs to its room across the full wall thickness. A continuous
   * wall can meet both rooms: cut its cells at the room edges. On the outside
   * half of the wall use the nearer floor edge, as for a post past the eave. */
  const over = (poly: Polygon, thickness?: number): Cover[] => {
    // A wall's share, its underside and each of its solids ask the same of one piece.
    const known = asked.get(poly) ?? new Map<number | undefined, Cover[]>();
    asked.set(poly, known);
    const found = known.get(thickness) ?? overAt(poly, thickness);
    known.set(thickness, found);
    return found;
  };
  const asked = new WeakMap<Polygon, Map<number | undefined, Cover[]>>();
  const overAt = (poly: Polygon, thickness?: number, wallBand?: () => Polygon): Cover[] => {
    let contact: Polygon | undefined;
    /** Whether the piece meets a room, asked once however many roofs lie over it. */
    const met = new Map<Polygon, boolean>();
    return covers.flatMap((c): Cover[] => {
      const covered = c.faces.reduce((s, f) => s + overlapArea(poly, { outer: [...f.ring] }), 0);
      // A wall split at a joint can leave an entire piece smaller than the
      // overlap tolerance. A slope covering that piece still cuts it down.
      if (covered <= OVERLAP_MIN_UM2 && !(thickness && covered > 0 && Math.round(areaOf(poly)) <= Math.round(covered)))
        return [];
      if (!c.rooms) return [c];
      // Keep face contacts within the same rounding tolerance as sharesFace.
      // A proud sill can miss the room that owns the wall. Use the wall for the room mask
      // and keep using the actual piece for the plane intersection and underside.
      contact ??= wallBand?.() ?? poly;
      const band = contact;
      const wall = box(band.outer);
      const nearby = (room: Polygon) => {
        const b = boxOf(room);
        return (
          wall.x0 <= b.x1 + ON_LINE_UM &&
          b.x0 <= wall.x1 + ON_LINE_UM &&
          wall.y0 <= b.y1 + ON_LINE_UM &&
          b.y0 <= wall.y1 + ON_LINE_UM
        );
      };
      const masked = c.rooms.outlined.filter(nearby);
      if (!masked.length) return [{ ...c, rooms: undefined }];
      const exposed = c.rooms.other.filter(nearby);
      // A long contact can clear the area threshold yet be too narrow to stand.
      // Keep the wall together on the side with real contact in that case.
      const meet = (p: Polygon) => {
        if (overlapArea(band, p) <= OVERLAP_MIN_UM2) return sharesFace(band, p);
        const split = cutUnder(band, [p], "roof");
        return !split || split.under.some((q) => areaOf(q) > OVERLAP_MIN_UM2 && !thinStrip(q));
      };
      const meets = (p: Polygon) => {
        const known = met.get(p) ?? meet(p);
        met.set(p, known);
        return known;
      };
      const outlined = masked.filter(meets);
      const other = exposed.filter(meets);
      if (!outlined.length) return [{ ...c, rooms: undefined }];
      if (!other.length) return [];
      const { keep, corner = 0 } = c.rooms;
      const run = thickness && partition(band, thickness, outlined, other, keep === undefined ? undefined : corner);
      if (keep !== undefined) {
        const mask = run
          ? { partitionMask: run.sheltered, bends: [...c.bends, ...run.cuts] }
          : {
              rooms: { outlined, other },
              bends: [...c.bends, ...distinct([...outlined, ...other].flatMap((p) => edgesOf(p.outer)))],
            };
        const masked: Cover = { ...c, ...mask, keep };
        const pts = new Points();
        // Nothing of it rises past the storey's height: it stands as if the planes were not there.
        const whole = cut(poly, [...masked.bends, ...masked.rims], pts);
        // Past the cap's allowance the roof is kept over it: `solid` then builds nothing there and says why.
        if (!whole) return [masked];
        const cells = levelled(whole, [masked], pts);
        return cells.some((x) => shaping([masked], centreOf(x, pts)).length) ? [masked] : [];
      }
      if (run) {
        if (!run.cuts.length) return [];
        return [{ ...c, partitionMask: run.sheltered, bends: [...c.bends, ...run.cuts] }];
      }
      return [{ ...c, rooms: { outlined, other }, bends: [...c.bends, ...outlined.flatMap((p) => edgesOf(p.outer))] }];
    });
  };
  // The carry's keepWork pays for one walk of the covers and their links per cell.
  // Index both directions once. Visiting roofs in source order keeps the old order of cuts
  // even when a link is recorded only on the later roof.
  const neighbours = new Map<number, Set<number>>();
  const later = new Map<number, number[]>();
  if (competingRoofs) {
    const ids = new Map<string, number>();
    const link = (i: number, j: number) => {
      const set = neighbours.get(i) ?? new Set<number>();
      set.add(j);
      neighbours.set(i, set);
    };
    for (const [i, r] of roofs.entries()) ids.set(`${r.level}/${r.id}`, i);
    roofs.forEach((r, i) => {
      for (const id of [...(r.higherWith ?? []), ...(r.sharesWith ?? [])]) {
        const j = ids.get(`${r.level}/${id}`);
        if (j === undefined) continue;
        link(i, j);
        link(j, i);
      }
    });
    for (const j of roofs.keys())
      for (const i of neighbours.get(j) ?? []) {
        if (i >= j) continue;
        const list = later.get(i) ?? [];
        list.push(j);
        later.set(i, list);
      }
  }

  /** Those of `among` that shape `p`: each is asked once whether it is screened there. */
  const shaping = (among: readonly Cover[], p: Pt): readonly Cover[] => {
    if (!among.some((c) => c.rooms || c.partitionMask)) return among;
    const kept = among.map((c) => screened(c, p));
    // Past the height it keeps, a screened one closes what a flat roof leaves open: not where another shapes the place.
    const risen = (c: Cover): boolean => {
      const f = c.keep === undefined ? undefined : faceAt(p, [c]);
      return f !== undefined && f.under(p) > (c.keep as number);
    };
    const free = among.some((c, k) => !kept[k] && faceAt(p, [c]) !== undefined);
    // Nor where it shares the wall with that other: the higher has it (card RM9.493).
    const open = new Set<number>();
    if (competingRoofs && free)
      among.forEach((c, k) => {
        if (kept[k] || !faceAt(p, [c])) return;
        for (const other of neighbours.get((c.faces[0] as Face).roof) ?? []) open.add(other);
      });
    const shares = (c: Cover): boolean => open.has((c.faces[0] as Face).roof);
    return among.filter((c, k) => !kept[k] || (risen(c) && (!free || shares(c))));
  };
  // Ordinary overlapping roofs keep declaration order. Only neighbours sharing a wall
  // compete for it. Each cell lies inside a single face of each participating roof.
  const rivals = (c: Cover) => {
    const r = roofs[(c.faces[0] as Face).roof];
    return r?.higherWith ?? r?.sharesWith;
  };
  const competing = (a: Face, b: Face): boolean => {
    const x = roofs[a.roof] as Overhead;
    const y = roofs[b.roof] as Overhead;
    if (x.level !== y.level) return false;
    if (x.higherWith?.has(y.id) || y.higherWith?.has(x.id)) return true;
    return x.sharesWith?.includes(y.id) === true || y.sharesWith?.includes(x.id) === true;
  };
  const ranked = (among: readonly Cover[], at: Pt): readonly Cover[] => {
    if (!competingRoofs || among.length < 2) return among;
    let best: Face | undefined;
    let winner: Cover | undefined;
    for (const c of among) {
      const f = faceAt(at, [c]);
      if (f && (!best || (competing(best, f) && f.under(at) > best.under(at)))) {
        best = f;
        winner = c;
      }
    }
    return winner && winner !== among[0] ? [winner, ...among.filter((c) => c !== winner)] : among;
  };
  /** Split a wall where two planes exchange height. Apply each cut across adjacent
   * cells too, so the two sides share their vertices. */
  const crossings = (cells: Cell[], among: readonly Cover[], pts: Points): Cell[] => {
    if (!competingRoofs || among.length < 2 || !among.some(rivals)) return cells;
    const lines: Line[] = [];
    for (const cell of cells) {
      const at = centreOf(cell, pts);
      const faces = new Map<number, Face>();
      for (const c of shaping(among, at)) {
        const f = faceAt(at, [c]);
        if (f) faces.set(f.roof, f);
      }
      for (const first of faces.values()) {
        for (const j of later.get(first.roof) ?? []) {
          const other = faces.get(j);
          if (!other) continue;
          const diff: Face = { ...first, under: (p) => first.under(p) - other.under(p) };
          const line = contour(diff, 0, [cell], pts);
          if (line) lines.push(line);
        }
      }
    }
    let out = cells;
    for (const line of distinct(lines)) out = cutCells(out, line, pts);
    return out;
  };
  /** The cells cut where the planes pass the height a wall under them keeps. */
  const levelled = (cells: Cell[], among: readonly Cover[], pts: Points): Cell[] => {
    let out = cells;
    for (const c of among)
      for (const f of c.keep === undefined ? [] : c.faces) {
        const b = box([...f.ring]);
        const inside = (p: Pt) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;
        // Only where the face passes that height over a place it would else leave.
        const here = out.filter((x) => {
          const at = centreOf(x, pts);
          return inside(at) && where(at, f.ring) !== false && screened(c, at);
        });
        if (!here.length) continue;
        const l = contour(f, c.keep as number, here, pts);
        if (l) out = cutCells(out, l, pts);
      }
    return crossings(out, among, pts);
  };
  const screened = ({ rooms, partitionMask }: Cover, p: Pt): boolean => {
    if (partitionMask) return partitionMask(p);
    if (!rooms) return false;
    const nearestOf = (floors: readonly Polygon[]): number => {
      let least = Infinity;
      for (const f of floors) {
        // No nearer than its box: most of a long wall's rooms are told by that.
        const b = boxOf(f);
        if (Math.hypot(Math.max(b.x0 - p[0], 0, p[0] - b.x1), Math.max(b.y0 - p[1], 0, p[1] - b.y1)) >= least) continue;
        least = Math.min(least, where(p, f.outer) !== false ? 0 : toRing(p, f.outer));
      }
      return least;
    };
    return nearestOf(rooms.outlined) <= nearestOf(rooms.other);
  };
  /**
   * Those of `here` that shape a place of `poly`, found one roof after another over what the ones before leave: under
   * many roofs few of them do, and only those cut the wall. A roof that shapes nothing leaves the cells as they are.
   */
  const shapers = (poly: Polygon, here: readonly Cover[]): readonly Cover[] => {
    if (here.length < 2 || !here.some((c) => c.keep !== undefined) || (competingRoofs && here.some(rivals)))
      return here;
    const known = seen.get(here);
    if (known) return known;
    const pts = new Points();
    const used = new Set<Cover>();
    const whole = cellsOf(poly, pts);
    // Past the allowance none is told from the others; `solid` then builds nothing of it and says why.
    if (!whole) return here;
    let left: Cell[] = whole;
    const take = (c: Cover, rises: boolean): void => {
      let cells = left;
      for (const l of near(poly, [...c.bends, ...c.rims])) cells = cutCells(cells, l, pts);
      if (rises) cells = levelled(cells, [c], pts);
      const rest = cells.filter((x) => {
        const at = centreOf(x, pts);
        return rises ? !shaping([c], at).length || !faceAt(at, [c]) : screened(c, at) || !faceAt(at, [c]);
      });
      if (rest.length === cells.length) return;
      used.add(c);
      left = rest;
    };
    // As `shaping` ranks them: first the roofs not screened there, then the screened ones that rise past their height.
    for (const c of here) if (left.length) take(c, false);
    for (const c of here) if (left.length && c.keep !== undefined) take(c, true);
    const found = here.filter((c) => used.has(c));
    seen.set(here, found);
    return found;
  };
  const seen = new WeakMap<readonly Cover[], readonly Cover[]>();
  const areas = new WeakMap<readonly Cover[], number>();
  /** The area of `poly` under `here`, roof after roof over what is left, as `shapers` goes. */
  const underOf = (poly: Polygon, here: readonly Cover[]): number => {
    if (here.length < 2 || !here.some((c) => c.keep !== undefined)) return areaUnder(poly, ringsOf(here));
    const known = areas.get(here);
    if (known !== undefined) return known;
    const pts = new Points();
    let left = cellsOf(poly, pts) ?? [];
    let area = 0;
    for (const c of here) {
      if (!left.length) break;
      let cells = left;
      for (const l of near(poly, ringsOf([c]).flatMap(edgesOf))) cells = cutCells(cells, l, pts);
      const rest = cells.filter((x) => !faceAt(centreOf(x, pts), [c]));
      if (rest.length === cells.length) continue;
      const kept = new Set(rest);
      for (const x of cells) if (!kept.has(x)) area += Math.abs(area2(x.map((i) => pts.at[i] as Pt))) / 2;
      left = rest;
    }
    areas.set(here, area);
    return area;
  };
  const share = (polys: readonly Polygon[], thickness?: number): number => {
    const area = polys.reduce((s, p) => s + areaOf(p), 0);
    if (!(area > 0)) return 0;
    const under = polys.reduce((s, p) => s + underOf(p, over(p, thickness)), 0);
    return area - under <= OVERLAP_MIN_UM2 ? 1 : under / area;
  };
  return {
    share,
    over: (p) =>
      faceAt(
        p,
        covers.filter((c) => !c.rooms?.outlined.some((room) => where(p, room.outer) !== false)),
      ) !== undefined,
    underside: (polys, ranges, thickness) => {
      let [low, high, under] = [Infinity, -Infinity, 0];
      for (const poly of polys) {
        const pts = new Points();
        const all = over(poly, thickness);
        const here = ranges ? all : shapers(poly, all);
        const whole = cut(
          poly,
          here.flatMap((c) => [...c.bends, ...c.rims]),
          pts,
        );
        // Past the allowance nothing of it is read as under the planes, as in `areaUnder`.
        for (const c of levelled(whole ?? [], here, pts)) {
          const at = centreOf(c, pts);
          let counted = false;
          for (const cover of ranked(shaping(here, at), at)) {
            const f = cover.faces.find((face) => where(at, face.ring) !== false);
            if (!f) continue;
            const roof = roofs[f.roof] as Roof;
            let [min, max] = [Infinity, -Infinity];
            for (const i of c) {
              const z = Math.round(f.under(pts.at[i] as Pt));
              min = Math.min(min, z);
              max = Math.max(max, z);
            }
            if (ranges) {
              const prev = ranges.get(roof);
              ranges.set(roof, {
                low: Math.min(min, prev?.low ?? Infinity),
                high: Math.max(max, prev?.high ?? -Infinity),
              });
            }
            // Only the first face owns the cell for the ordinary wall ledger.
            if (!counted) {
              under += Math.abs(area2(c.map((i) => pts.at[i] as Pt))) / 2;
              low = Math.min(low, min);
              high = Math.max(high, max);
              counted = true;
            }
            if (!ranges) break;
          }
        }
      }
      return under > OVERLAP_MIN_UM2 ? { low, high } : undefined;
    },
    solid: (poly, bottom, e, to, splits) => {
      const pts = new Points();
      const all = to.wallBand ? overAt(poly, to.thickness, to.wallBand) : over(poly, to.thickness);
      const here = to.outside === undefined ? all : shapers(poly, all);
      const roofsOver = here.length > 0 || to.outside !== undefined ? here : covers;
      // Wholly under the roofs: their rounded outer edge is followed past.
      const whole = to.outside === undefined || areaOf(poly) - underOf(poly, all) <= OVERLAP_MIN_UM2;
      // Under one roof only its bends matter; two are told apart where each of them ends.
      const lone = whole && roofsOver.length === 1;
      let cells = cut(
        poly,
        [
          ...roofsOver.flatMap((c) => (lone ? c.bends : [...c.bends, ...c.rims])),
          // Its line is the cheek, a bend of the roofs already.
          ...(to.behind ?? []).flatMap((s) => edgesOf(s.ring).slice(1)),
        ],
        pts,
      );
      if (!cells) {
        // Not degenerate: whoever builds it says the cap was too large (card RM9.570).
        return { shells: [null], low: bottom, high: bottom, tooLarge: true };
      }
      cells = levelled(cells, roofsOver, pts);
      if (cells.length === 0) return { shells: [null], low: bottom, high: bottom };
      const planes = Math.max(0, maxOf(roofs.map((r) => r.planes?.length ?? 0)));
      const strips = (to.behind ?? []).map(
        (s, k): Face => ({ roof: roofs.indexOf(s.roof), part: 1 + planes + k, ring: s.ring, under: s.under }),
      );
      const boxes = strips.map((s) => box([...s.ring]));
      const owner = (c: Cell): Face | undefined => {
        const at = centreOf(c, pts);
        const strip = strips.find((s, k) => {
          const b = boxes[k] as ReturnType<typeof box>;
          return at[0] >= b.x0 && at[0] <= b.x1 && at[1] >= b.y0 && at[1] <= b.y1 && where(at, s.ring) !== false;
        });
        if (strip) return strip;
        const available =
          to.outside !== undefined && roofsOver.some((r) => r.rooms || r.keep !== undefined)
            ? shaping(roofsOver, at)
            : roofsOver;
        // A screened cell can still lie under a local plane. Beyond that plane's
        // edge it keeps the outside height, never an extrapolated canopy.
        return (
          faceAt(at, ranked(available, at)) ??
          (whole && available.length > 0 && available.length === roofsOver.length ? nearest(at, available) : undefined)
        );
      };
      // Where a plane passes the cap or the solid's own foot, the top bends too.
      for (const level of [bottom, ...(to.cap !== undefined ? [to.cap] : [])])
        for (const f of new Set(cells.map(owner))) {
          const l = f && contour(f, level, cells, pts);
          if (l) cells = cutCells(cells, l, pts);
        }
      const through = new Set<string>();
      /** Adds the roofs over the cell `c` that the top `f` gives it passes by more than a rounding (card RM9.280). */
      const passed = (c: Cell, f: Face, top: ReadonlyMap<number, number>): void => {
        if (roofs.length < 2) return;
        const at = centreOf(c, pts);
        const own = roofs[f.roof] as Overhead;
        for (const g of shaping(roofsOver, at).flatMap((r) => faceAt(at, [r]) ?? [])) {
          const other = roofs[g.roof] as Overhead;
          // One storey's roofs alone: a storey's own roof is meant to come before one carried up from below.
          if (g.roof === f.roof || own.level !== other.level) continue;
          if (c.some((i) => (top.get(i) as number) - Math.max(bottom, g.under(pts.at[i] as Pt)) > MM))
            through.add(other.id);
        }
      };
      const snap = (z: number): number => {
        const at = Math.round(z);
        if (to.cap !== undefined && at > to.cap - SAME_Z_UM) return Math.max(bottom, to.cap);
        return at < bottom + SAME_Z_UM ? bottom : at;
      };
      // One solid per roof (its planes meet, so its tops do), one per dormer on it, and one past the roof's edge.
      const parts = 1 + planes + strips.length;
      const groups = new Map<number, { roof: number; cells: Cell[]; top: Map<number, number> }>();
      /** The tops already taken at each point: two roofs that meet there meet at one height. */
      const taken = new Map<number, number[]>();
      const meet = (i: number, z: number): number => {
        const there = taken.get(i) ?? [];
        const at = there.find((t) => Math.abs(t - z) < SAME_Z_UM);
        if (at === undefined) taken.set(i, [...there, z]);
        return at ?? z;
      };
      for (const c of cells) {
        const f = owner(c);
        const key = f ? f.roof * parts + (f.part ?? 0) : -1;
        let g = groups.get(key);
        if (!g) {
          g = { roof: f ? f.roof : -1, cells: [], top: new Map() };
          groups.set(key, g);
        }
        g.cells.push(c);
        for (const i of c)
          if (!g.top.has(i))
            g.top.set(i, meet(i, f ? snap(f.under(pts.at[i] as Pt)) : Math.max(bottom, to.outside ?? bottom)));
        if (f) passed(c, f, g.top);
      }
      const out: FollowedSolid = { shells: [], low: Infinity, high: -Infinity };
      for (const [, g] of [...groups].sort((a, b) => a[0] - b[0])) {
        for (const z of g.top.values()) {
          out.low = Math.min(out.low, z);
          out.high = Math.max(out.high, z);
        }
        if (to.parts) {
          // Keep an unbroken footprint when every cell has the same owner.
          // Otherwise use the mesh cuts across both faces of the wall.
          const roof = roofs[g.roof];
          if (groups.size === 1) to.parts.push({ poly, roof, low: e + out.low, high: e + out.high });
          else
            for (const cell of g.cells) {
              const outer = cell.map((i) => pts.at[i] as Pt);
              const heights = cell.map((i) => e + (g.top.get(i) as number));
              to.parts.push({ poly: { outer }, roof, low: minOf(heights), high: maxOf(heights) });
            }
        }
        if (to.tops) {
          // By the plane over them; level ones (at the cap) by their height. So is one past the roof's edge, at the
          // outside height, also where a corner of it took the height the roof has there, a few µm off (`meet`).
          const alike = new Map<Face | number, Cell[]>();
          for (const cell of g.cells) {
            const zs = cell.map((i) => g.top.get(i) as number);
            const level = zs.every((z) => z === zs[0]) ? (zs[0] as number) : Math.max(bottom, to.outside ?? bottom);
            const of = zs.every((z) => z === level) ? level : (owner(cell) ?? level);
            if (of !== bottom) alike.set(of, [...(alike.get(of) ?? []), cell]);
          }
          for (const [of, those] of alike)
            for (const ring of joinConvex(those, pts)) {
              const head = typeof of === "number" ? undefined : slopeOf(of.ring, of.under, e);
              const highest = typeof of === "number" ? of : maxOf(ring.map((p) => g.top.get(pts.of(p)) as number));
              to.tops.push({ ring, z1: e + highest, ...(head ? { head } : {}) });
            }
        }
        if (to.empty) {
          for (const c of g.cells)
            if (c.every((i) => g.top.get(i) === bottom)) to.empty.push({ outer: c.map((i) => pts.at[i] as Pt) });
          continue;
        }
        for (const part of connected(g.cells))
          pushAll(
            out.shells,
            solidOver(
              part,
              pts,
              () => e + bottom,
              (i) => e + (g.top.get(i) as number),
              splits,
            ),
          );
      }
      return through.size > 0 ? { ...out, through } : out;
    },
  };
}

/** The plan line where `f`'s underside is at `level`, when it passes through the cells. */
export function contour(f: Face, level: number, cells: readonly Cell[], pts: Points): Line | undefined {
  const o = f.ring[0] as Pt;
  const z = f.under(o);
  // The slope per metre along each axis.
  const gx = (f.under([o[0] + 1e6, o[1]]) - z) / 1e6;
  const gy = (f.under([o[0], o[1] + 1e6]) - z) / 1e6;
  const g2 = gx * gx + gy * gy;
  if (g2 < 1e-12) return undefined;
  const used = cells.flatMap((c) => c.map((i) => f.under(pts.at[i] as Pt) - level));
  if (!used.some((d) => d > 0) || !used.some((d) => d < 0)) return undefined;
  const t = (level - z) / g2;
  const p: Pt = [o[0] + gx * t, o[1] + gy * t];
  const l = Math.sqrt(g2);
  return [p, [p[0] - (gy / l) * 1e6, p[1] + (gx / l) * 1e6]];
}

/** A stack written below a void reaches the next storey's own roofs.
 * Require the whole outside section in the void and check the slab as
 * actually built too. A rejected void or a partly stopped wall cannot
 * open a roof. All heights here are absolute until the roof query. */
export interface RisingStack {
  level: number;
  wall: string;
  top: number;
  plan: Polygon;
  /** Why it opens no roof up there, though it stands through it. */
  reason?: string;
  /** What of it goes up, where the slab above stops the rest. */
  standing?: Polygon[];
}

export class ThroughVoid {
  private readonly stacks = new Map<Level, RisingStack[]>();
  private readonly fields = new Map<Level, RoofField | undefined>();

  at(level: Level): readonly RisingStack[] {
    return this.stacks.get(level) ?? [];
  }

  admits(upper: Level, plan: Polygon, slab: readonly Polygon[], cuts: SlabCuts): boolean {
    if (!cuts.charge(upper.voids.length + slab.length + plan.outer.length)) return false;
    const openings = upper.voids.map(({ at: [x, y], size: { w, h } }) => rectPolygon([x, y, x + w, y + h]));
    if (!cuts.covers(plan.outer, openings)) return false;
    for (const p of slab) {
      const area = cuts.shared(p, plan);
      if (area === undefined || area > OVERLAP_MIN_UM2) return false;
    }
    return true;
  }

  /** Keep the same stack for any flat roof, whose height is only known when laid. */
  add(upper: Level, stack: RisingStack, cuts: RoofCuts): Map<Roof, Underside> | undefined {
    const list = this.stacks.get(upper) ?? [];
    list.push(stack);
    this.stacks.set(upper, list);
    if (!cuts.charge(upper.roofs.length)) return;
    let edges = 0;
    for (const r of upper.roofs) {
      if (!cuts.charge(r.planes?.length ?? 0)) return;
      for (const p of r.planes ?? []) edges += p.ring.length;
    }
    const plans = stack.standing ?? [stack.plan];
    const corners = plans.reduce((n, p) => (p.holes ?? []).reduce((m, h) => m + h.length, n + p.outer.length), 0);
    if (!cuts.charge((edges + corners) ** 2)) return;
    if (!this.fields.has(upper)) this.fields.set(upper, roofField(upper.roofs));
    const ranges = new Map<Roof, Underside>();
    this.fields.get(upper)?.underside(plans, ranges);
    return ranges;
  }
}
