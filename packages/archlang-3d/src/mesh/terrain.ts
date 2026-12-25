/**
 * The plan's `site { terrain }` built (card RM9.428; `docs/plans/product-roadmap/design/outdoor-ground-3d.md`): the
 * author's triangles as thin ground, open where the building reaches down into them and where a surface lies on
 * them, and the surfaces cut along the triangles' edges and laid in their planes. A place has one ground: a bare
 * piece and a surface never share one.
 *
 * Which surfaces, posts and fences follow the ground is `site-ground.ts`'s, the same three tests as on a flat one.
 * Outside the triangles nothing is extrapolated: what lies there is on the plan's `ground` where it writes one,
 * else at its storey's floor, and has a row.
 *
 * Every cut is charged first (`SlabCuts`, an allowance of its own). When it runs out nothing of the terrain is
 * built: `layTerrain` gives only the row that says so.
 */
import { TERRAIN_COLOUR, TERRAIN_PART } from "../materials.js";
import { type Box, boxOf, heightIn, meet, TERRAIN_INCOMPLETE_RULE } from "../scene3d/terrain.js";
import type { Assumption, Fence, Level, Polygon, Pt, Terrain, TerrainCorner, Um } from "../scene3d/types.js";
import { capsOf } from "./caps.js";
import { prism } from "./extrude.js";
import { FENCE_PROFILES, type FenceProfile, fenceRuns, fenceUprights } from "./outdoor.js";
import { chained, planArea, polygonsOf, type SlabSplit } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";
import type { OffRooms } from "./over-rooms.js";
import { edgesOn, type GroundPart, plateOf, type StoreyGround, stairPlans, storeyGround } from "./site-ground.js";
import { flightsBelow, solidSteps } from "./steps.js";
import type { MeshNode, Shell } from "./types.js";
import { pushAll } from "../many.js";

/** How thick the bare ground is built, µm: as an outdoor surface, so the two show one edge. */
export const TERRAIN_UM = 50_000;
/** A point within this of a triangle (µm) is on it: a corner of a cut is rounded to the micrometre. */
const ON_UM = 2;
/** How often one upright asks for the triangle under a point: whether its centre is on the ground, then its foot. */
const UPRIGHT_LOOKUPS = 12;
/** The same for a rail, a triangle on its way: nine cuts, two at each. */
const RAIL_LOOKUPS = 18;
/** The same for one side of a deck or of the building: three cuts, two at each. */
const EDGE_LOOKUPS = 6;
/** Further than this (µm) from a run a side does not cut it. */
const NEAR_UM = 10;
/** The same for a post, a piece of furniture or a stair. */
const THING_LOOKUPS = 24;
/** How often a triangle may be filed in {@link TerrainField}'s cells, on the average. */
const FILED = 8;
/** A piece no wider than this (µm) is what rounding left of nothing. */
const NOTHING_UM = 2;

type Triangle = Terrain["triangles"][number];

/** A plan piece in one triangle's plane. */
export interface Sloped {
  poly: Polygon;
  tri: number;
}

export const perimeter = (p: Polygon): number =>
  [p.outer, ...(p.holes ?? [])].reduce(
    (s, r) =>
      s +
      r.reduce((t, a, i) => {
        const b = r[(i + 1) % r.length] as Pt;
        return t + Math.hypot(b[0] - a[0], b[1] - a[1]);
      }, 0),
    0,
  );
export const isNothing = (p: Polygon): boolean => 2 * planArea([p]) <= NOTHING_UM * perimeter(p);

/** The author's triangles, read by plan point. */
export class TerrainField {
  /** The triangles' plans, turned the one way (positive area in plan numbers). */
  readonly plans: Array<[Pt, Pt, Pt]>;
  readonly lowest: Um;
  /**
   * The triangles by square cells of the plan, each filed where its box is, in the order written. The cells are as
   * many as the triangles, or fewer where that would file them more than {@link FILED} times each: long thin ones.
   */
  private readonly cells: number[][];
  private readonly across: readonly [number, number];
  private readonly lo: Pt;
  private readonly hi: Pt;
  /** How often a triangle is filed, over all the cells. */
  readonly listed: number;
  /** The most triangles one cell has, so the most {@link under} reads. */
  readonly deepest: number;
  /** One height a plan point, whichever triangle it was asked of, so pieces that meet share their corners. */
  private readonly heights = new Map<string, Um>();

  constructor(readonly triangles: readonly Triangle[]) {
    const flat = ([x, y]: TerrainCorner): Pt => [x, y];
    this.plans = triangles.map(([a, b, c]) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
        ? [flat(a), flat(b), flat(c)]
        : [flat(a), flat(c), flat(b)],
    );
    this.lowest = triangles.reduce((low, t) => Math.min(low, t[0][2], t[1][2], t[2][2]), Infinity);
    const boxes = this.plans.map((t) => boxOf(t));
    const all = boxOf(
      boxes.flatMap(([x0, y0, x1, y1]) => [
        [x0, y0],
        [x1, y1],
      ]),
    );
    [this.lo, this.hi] = [
      [all[0] - ON_UM, all[1] - ON_UM],
      [all[2] + ON_UM, all[3] + ON_UM],
    ];
    const n = triangles.length;
    const [w, h] = [this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]];
    const side = Math.sqrt((w * h) / n);
    let across: [number, number] = [w, h].map((d) => Math.max(1, Math.min(n, Math.ceil(d / side)))) as [number, number];
    const total = (): number =>
      boxes.reduce((sum, b) => {
        const [i0, j0, i1, j1] = this.span(b, across);
        return sum + (i1 - i0 + 1) * (j1 - j0 + 1);
      }, 0);
    let listed = total();
    while (listed > FILED * n && (across[0] > 1 || across[1] > 1)) {
      across = [Math.ceil(across[0] / 2), Math.ceil(across[1] / 2)];
      listed = total();
    }
    [this.across, this.listed] = [across, listed];
    this.cells = Array.from({ length: across[0] * across[1] }, () => []);
    boxes.forEach((b, i) => {
      for (const c of this.cellsOf(b)) this.cells[c]?.push(i);
    });
    this.deepest = this.cells.reduce((m, c) => Math.max(m, c.length), 0);
  }

  /** The first and the last cell of the box, along x and y. */
  private span([x0, y0, x1, y1]: Box, across = this.across): [number, number, number, number] {
    const at = (v: number, k: 0 | 1): number => {
      const i = Math.floor(((v - this.lo[k]) / (this.hi[k] - this.lo[k])) * across[k]);
      return Math.max(0, Math.min(across[k] - 1, i));
    };
    return [at(x0 - ON_UM, 0), at(y0 - ON_UM, 1), at(x1 + ON_UM, 0), at(y1 + ON_UM, 1)];
  }

  private cellsOf(b: Box): number[] {
    const [i0, j0, i1, j1] = this.span(b);
    const out: number[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push(j * this.across[0] + i);
    return out;
  }

  /** The triangle under `p`, the first written of those it lies on the edge of. */
  under(p: Pt): number | undefined {
    if (!(p[0] >= this.lo[0] && p[0] <= this.hi[0] && p[1] >= this.lo[1] && p[1] <= this.hi[1])) return undefined;
    const [i, j] = this.span([p[0], p[1], p[0], p[1]].map((v, k) => v + (k < 2 ? ON_UM : -ON_UM)) as unknown as Box);
    return this.cells[j * this.across[0] + i]?.find((t) =>
      (this.plans[t] as [Pt, Pt, Pt]).every((a, k, tri) => {
        const b = tri[(k + 1) % 3] as Pt;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        return dx * (p[1] - a[1]) - dy * (p[0] - a[0]) >= -ON_UM * Math.hypot(dx, dy);
      }),
    );
  }

  /** The most triangles {@link under} reads for a point no further than `off` from the box. */
  deepestIn([x0, y0, x1, y1]: Box, off: Um): number {
    const near = this.cellsOf([x0 - off, y0 - off, x1 + off, y1 + off]);
    return near.reduce((m, c) => Math.max(m, (this.cells[c] as number[]).length), 1);
  }

  /** What {@link along} reads for the run `a`→`b`, known without reading a triangle. */
  readsAlong(a: Pt, b: Pt): number {
    return this.cellsOf(boxOf([a, b])).reduce((n, c) => n + 1 + (this.cells[c] as number[]).length, 0);
  }

  /** The triangles the run `a`→`b` may cross or lie along, and what finding them reads. */
  along(a: Pt, b: Pt): { found: number[]; reads: number } {
    const box = boxOf([a, b]);
    if (box[2] < this.lo[0] || box[0] > this.hi[0] || box[3] < this.lo[1] || box[1] > this.hi[1])
      return { found: [], reads: 1 };
    const cells = this.cellsOf(box);
    const filed = cells.flatMap((c) => this.cells[c] as number[]);
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const off = ON_UM * Math.hypot(dx, dy);
    const found = [...new Set(filed)]
      .filter((t) => {
        const plan = this.plans[t] as [Pt, Pt, Pt];
        if (!meet(box, boxOf(plan))) return false;
        const sides = plan.map((p) => dx * (p[1] - a[1]) - dy * (p[0] - a[0]));
        return !sides.every((s) => s > off) && !sides.every((s) => s < -off);
      })
      .sort((i, j) => i - j);
    return { found, reads: cells.length + filed.length };
  }

  /** The height at `p` in the plane of the triangle `tri`. */
  height(tri: number, p: Pt): Um {
    const key = `${p[0]},${p[1]}`;
    const known = this.heights.get(key);
    if (known !== undefined) return known;
    const z = Math.round(heightIn(this.triangles[tri] as Triangle, p));
    this.heights.set(key, z);
    return z;
  }

  /** The outline of all the triangles together; `undefined` when it does not close. */
  outline(): Polygon[] | undefined {
    const edges = this.plans.flatMap((t) => t.map((a, k) => [a, t[(k + 1) % 3] as Pt] as const));
    const name = (a: Pt, b: Pt): string => `${a[0]},${a[1]} ${b[0]},${b[1]}`;
    const ways = new Set(edges.map(([a, b]) => name(a, b)));
    const rings = chained(edges.filter(([a, b]) => !ways.has(name(b, a))));
    return (rings && polygonsOf(rings)) ?? undefined;
  }

  /** The part of the triangle `tri` at `z` and higher, in plan; none where only its edge or corner is. */
  atOrOver(tri: number, z: Um): Polygon | undefined {
    const t = this.triangles[tri] as Triangle;
    if (t.every((c) => c[2] >= z)) return { outer: this.plans[tri] as Pt[] };
    const out: Pt[] = [];
    t.forEach((a, k) => {
      const b = t[(k + 1) % 3] as TerrainCorner;
      if (a[2] >= z) out.push([a[0], a[1]]);
      if (a[2] >= z === b[2] >= z) return;
      // From the lower end, whichever way the edge is written: the triangle beside it finds the same point.
      const [low, high] = a[2] < b[2] ? [a, b] : [b, a];
      const f = (z - low[2]) / (high[2] - low[2]);
      out.push([Math.round(low[0] + (high[0] - low[0]) * f), Math.round(low[1] + (high[1] - low[1]) * f)]);
    });
    const poly = { outer: out.filter((p, k) => k === 0 || p[0] !== out[k - 1]?.[0] || p[1] !== out[k - 1]?.[1]) };
    return poly.outer.length >= 3 && !isNothing(poly) ? poly : undefined;
  }
}

/** A point is on the edge `a`→`b` of a triangle, between its ends. */
function between(p: Pt, a: Pt, b: Pt): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
  return t > 0 && t < len && Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) <= ON_UM * len;
}

/**
 * The pieces with every corner that lies on a triangle's edge in the pieces on both sides of it. A cut that only
 * touches the edge has its corner on one side alone, and the pieces would not meet along it.
 */
function meeting(field: TerrainField, pieces: readonly Sloped[]): Sloped[] {
  const name = (p: Pt): string => `${p[0]},${p[1]}`;
  const edgesOf = (tri: number) => {
    const t = field.plans[tri] as [Pt, Pt, Pt];
    return t.map((a, k) => {
      const b = t[(k + 1) % 3] as Pt;
      return { a, b, key: [name(a), name(b)].sort().join(" ") };
    });
  };
  const corners = new Map<string, Map<string, Pt>>();
  for (const { poly, tri } of pieces)
    for (const { a, b, key } of edgesOf(tri))
      for (const p of [poly.outer, ...(poly.holes ?? [])].flat())
        if (between(p, a, b)) corners.set(key, (corners.get(key) ?? new Map()).set(name(p), p));
  if (corners.size === 0) return [...pieces];
  return pieces.map(({ poly, tri }) => {
    const edges = edgesOf(tri).flatMap((e) => {
      const on = corners.get(e.key);
      return on ? [{ ...e, on: [...on.values()] }] : [];
    });
    if (edges.length === 0) return { poly, tri };
    const filled = (ring: readonly Pt[]): Pt[] =>
      ring.flatMap((p, i) => {
        const q = ring[(i + 1) % ring.length] as Pt;
        const e = edges.find(({ a, b }) =>
          [p, q].every((c) => name(c) === name(a) || name(c) === name(b) || between(c, a, b)),
        );
        if (!e) return [p];
        const far = (c: Pt): number => Math.hypot(c[0] - p[0], c[1] - p[1]);
        const more = e.on.filter((c) => name(c) !== name(p) && name(c) !== name(q) && between(c, p, q));
        return [p, ...more.sort((c, d) => far(c) - far(d))];
      });
    return {
      poly: { outer: filled(poly.outer), ...(poly.holes ? { holes: poly.holes.map(filled) } : {}) },
      tri,
    };
  });
}

/**
 * Pieces side by side as closed solids `thick` deep under their tops. Pieces that share an edge are one shell with
 * no wall between them, so no line is drawn along a fold or a cut that the ground runs over. Where a sheet meets
 * itself in one point each side has its own upright edge there. `lost`: the pieces that no triangles cover.
 */
export function sheets(
  pieces: ReadonlyArray<{ poly: Polygon; top: (p: Pt) => Um }>,
  thick: Um,
): { shells: Shell[]; lost: number } {
  const ids = new Map<string, number>();
  const tops: Array<[number, number, number]> = [];
  /** The plan points of the triangles, three a triangle: a corner of one is its place here. */
  const corners: number[] = [];
  let lost = 0;
  for (const { poly, top } of pieces) {
    const caps = capsOf(poly);
    if (!caps) lost++;
    for (const p of (caps ?? []).flat()) {
      const key = `${p[0]},${p[1]}`;
      const id = ids.get(key) ?? tops.length;
      if (id === tops.length) {
        ids.set(key, id);
        tops.push([p[0], top(p), p[1]]);
      }
      corners.push(id);
    }
  }
  const n = tops.length;
  const next = (c: number): number => (c % 3 === 2 ? c - 2 : c + 1);
  /** The corner each directed edge starts at; -1 for one that two triangles have, which joins nothing. */
  const starts = new Map<number, number>();
  const edge = (c: number): number => (corners[c] as number) * n + (corners[next(c)] as number);
  corners.forEach((_, c) => {
    starts.set(edge(c), starts.has(edge(c)) ? -1 : c);
  });
  /** The corner across the edge that starts at `c`. */
  const across = (c: number): number | undefined => {
    const back = starts.get((corners[next(c)] as number) * n + (corners[c] as number));
    return back === undefined || back < 0 || (starts.get(edge(c)) as number) < 0 ? undefined : back;
  };
  const groups = (): { join: (a: number, b: number) => void; root: (a: number) => number } => {
    const up = corners.map((_, c) => c);
    const root = (c: number): number => {
      let r = c;
      while (up[r] !== r) {
        up[r] = up[up[r] as number] as number;
        r = up[r] as number;
      }
      return r;
    };
    return {
      root,
      join: (a, b) => {
        const [p, q] = [root(a), root(b)];
        up[Math.max(p, q)] = Math.min(p, q);
      },
    };
  };
  // Corners that meet round a point by the edges between them are one vertex; triangles that do, one shell.
  const [vertex, shell] = [groups(), groups()];
  corners.forEach((_, c) => {
    if (c % 3 === 0) {
      shell.join(c, c + 1);
      shell.join(c, c + 2);
    }
    const other = across(c);
    if (other === undefined) return;
    vertex.join(c, next(other));
    vertex.join(next(c), other);
    shell.join(c, other);
  });
  const members = new Map<number, number[]>();
  for (let c = 0; c < corners.length; c += 3) {
    const of = members.get(shell.root(c));
    if (of) of.push(c);
    else members.set(shell.root(c), [c]);
  }
  const shells = [...members.values()].map((tris): Shell => {
    const local = new Map<number, number>();
    const used: number[] = [];
    const v = (c: number): number => {
      const r = vertex.root(c);
      const i = local.get(r) ?? used.length;
      if (i === used.length) {
        local.set(r, i);
        used.push(corners[c] as number);
      }
      return i;
    };
    for (const c of tris) for (const k of [c, c + 1, c + 2]) v(k);
    const m = used.length;
    const positions = [0, thick].flatMap((down) =>
      used.flatMap((id) => {
        const [x, y, z] = tops[id] as [number, number, number];
        return [x, y - down, z];
      }),
    );
    const indices = [
      ...tris.flatMap((c) => [v(c), v(c + 1), v(c + 2), v(c) + m, v(c + 2) + m, v(c + 1) + m]),
      ...tris
        .flatMap((c) => [c, c + 1, c + 2])
        .filter((c) => across(c) === undefined)
        .flatMap((c) => {
          const [a, b] = [v(c), v(next(c))];
          return [a, a + m, b + m, a, b + m, b];
        }),
    ];
    return { positions, indices };
  });
  return { shells, lost };
}

/** {@link sheets} of pieces in the triangles' planes, `lift` over them. */
export const drape = (
  field: TerrainField,
  pieces: readonly Sloped[],
  thick: Um,
  lift: Um,
): { shells: Shell[]; lost: number } =>
  sheets(
    meeting(field, pieces).map(({ poly, tri }) => ({ poly, top: (p) => field.height(tri, p) + lift })),
    thick,
  );

/** The one height of `zs`, or the lowest and the highest, mm. */
export const heightsMm = (zs: readonly Um[]): number | { low: number; high: number } => {
  let [low, high] = [Infinity, -Infinity];
  for (const z of zs) [low, high] = [Math.min(low, z), Math.max(high, z)];
  return low === high ? low / 1000 : { low: low / 1000, high: high / 1000 };
};

/**
 * A surface's part on the ground, `thick` deep and `up` over it: its pieces on the triangles, and what is on a flat
 * ground, made by the caller's own `prism`; and the heights its top has.
 */
export function layOn(
  part: GroundPart,
  ground: Pick<StoreyGround, "flat">,
  field: TerrainField | undefined,
  thick: Um,
  up: Um,
): { shells: (make: typeof prism) => Array<Shell | null>; tops: Um[] } {
  const on = field ? (part.on ?? []) : [];
  const flat = part.off ?? part.clear;
  const top = ground.flat + up;
  return {
    shells: (make) => {
      if (!field) return flat.map((p) => make(p, top - thick, top));
      const laid = [
        drape(field, on, thick, up),
        sheets(
          flat.map((poly) => ({ poly, top: () => top })),
          thick,
        ),
      ];
      return laid.flatMap(({ shells, lost }) => [...shells, ...Array<null>(lost).fill(null)]);
    },
    tops: [
      ...on.flatMap((s) => s.poly.outer.map((p) => (field as TerrainField).height(s.tri, p) + up)),
      ...flat.map(() => top),
    ],
  };
}

/**
 * What a fence's uprights and rails ask of the triangles, in triangles read: never less than they do. `edges`: every
 * side a rail may be cut at besides the triangles' (`edgesOn`), each of them read once a rail too.
 */
export function fenceReads(field: TerrainField, f: Fence, edges: ReadonlyArray<readonly [Pt, Pt]>): number {
  const style = f.style in FENCE_PROFILES ? f.style : "picket";
  const profile = FENCE_PROFILES[style] as FenceProfile;
  return fenceRuns(f).runs.reduce((sum, [a, b]) => {
    const { found, reads } = field.along(a, b);
    const deepest = field.deepestIn(boxOf([a, b]), profile.post * 1000);
    const uprights = fenceUprights({ points: [a, b], closed: false, style }, profile) * UPRIGHT_LOOKUPS * deepest;
    const [x0, y0, x1, y1] = boxOf([a, b]);
    const near: Box = [x0 - NEAR_UM, y0 - NEAR_UM, x1 + NEAR_UM, y1 + NEAR_UM];
    const crossed = edges.filter((e) => meet(near, boxOf(e))).length;
    // Once here, and once a rail; a triangle on the way cuts a rail at no more than its sides and corners.
    const lookups = 1 + found.length * RAIL_LOOKUPS + crossed * EDGE_LOOKUPS;
    return sum + uprights + reads + edges.length + profile.rails.length * (reads + edges.length + lookups * deepest);
  }, 0);
}

/** The row for what stands or lies outdoors past the triangles: at `z`, the plan's `ground` or the floor. */
export const outsideTerrain = (kind: string, id: string, level: number, z: Um, floor: boolean): Assumption => ({
  kind,
  id,
  field: `outside_terrain_mm(L${level})`,
  value: { at: floor ? "the floor" : "the plan's ground", height: z / 1000 },
  provenance: "default",
  rule: "outside-terrain",
});

export interface LaidTerrain {
  /** What of each storey is at the ground, instead of `storeyGround`'s flat reading. */
  grounds: Array<StoreyGround | undefined>;
  field: TerrainField;
  /** The outline of the triangles: the viewer's plane is open there. */
  outline: Polygon[];
  /** The bare ground, in no element of the plan. */
  node: MeshNode | undefined;
  ledger: Assumption[];
}

const notCut = (value: unknown): Assumption => ({
  kind: "site",
  field: "terrain",
  value,
  provenance: "default",
  rule: TERRAIN_INCOMPLETE_RULE,
});

/**
 * The terrain laid under `levels`. `footOf`: the underside of a storey's slab; `flatAt`: the flat ground a storey
 * is at, where the plan writes one. Where the allowance runs out, `field` and the rest are absent and `ledger` says so.
 */
export function layTerrain(
  terrain: Terrain,
  levels: readonly Level[],
  footOf: (i: number) => Um,
  flatAt: (i: number) => Um | undefined,
  cuts = new SlabCuts(),
  off: ReadonlyArray<OffRooms | undefined> = [],
): LaidTerrain | { ledger: Assumption[] } {
  const ledger: Assumption[] = [];
  const refused = { ledger: [notCut("not built: the cuts take more than the allowance")] };
  // The outline's edges, and the triangles in the field's cells.
  if (!cuts.charge((3 + FILED) * terrain.triangles.length)) return refused;
  const field = new TerrainField(terrain.triangles);
  // What stands on the ground is found by point: paid for here, before the first is asked.
  for (const [i, lv] of levels.entries()) {
    if (!terrain.levels.includes(lv.level)) continue;
    const things = lv.columns.length + lv.furniture.length + lv.stairs.length;
    if (!cuts.charge(things * THING_LOOKUPS * field.deepest)) return refused;
    if (lv.fences.length === 0) continue;
    const edges = edgesOn(lv, levels.slice(0, i));
    for (const f of lv.fences) if (!cuts.charge(fenceReads(field, f, edges))) return refused;
  }
  const outline = field.outline();
  if (!outline) return { ledger: [notCut("not built: its outline does not close")] };
  const plates = levels.map(plateOf);
  // The viewer's plane is cut along the outline too, where there is one (`declaredPlane`).
  const rim = outline.reduce((n, p) => n + p.outer.length + (p.holes ?? []).reduce((m, h) => m + h.length, 0), 0);
  if (levels.some((_, i) => flatAt(i) !== undefined) && !cuts.charge(rim ** 2)) return refused;
  const boxes = new Map<Polygon, Box>();
  const boxOnce = (q: Polygon): Box => {
    const box = boxes.get(q) ?? boxOf(q.outer);
    boxes.set(q, box);
    return box;
  };
  /** `poly` along the outlines whose boxes meet its own: most triangles meet none of them. */
  const along = (poly: Polygon, polys: readonly Polygon[]): SlabSplit | null => {
    if (!cuts.charge(polys.length)) return null;
    const box = boxOf(poly.outer);
    const near = polys.filter((q) => meet(box, boxOnce(q)));
    return near.length === 0 ? { under: [], clear: [poly] } : cuts.cut(poly, near, "roof");
  };

  /** What of `polys` lies on the triangles, piece by piece; `undefined` when a cut fails. */
  const onto = (polys: readonly Polygon[]): Sloped[] | undefined => {
    const out: Sloped[] = [];
    for (const [tri, plan] of field.plans.entries()) {
      const cut = along({ outer: plan }, polys);
      if (!cut) return undefined;
      pushAll(
        out,
        cut.under.filter((p) => !isNothing(p)).map((poly) => ({ poly, tri })),
      );
    }
    return out;
  };

  const grounds = levels.map((lv, i): StoreyGround | undefined => {
    const flat = flatAt(i);
    const here = terrain.levels.includes(lv.level);
    const ground = storeyGround(lv, levels.slice(0, i), flat, here ? field : undefined, cuts.curveTolMm, off[i]);
    if (!ground || !here) return ground;
    for (const [n, { id }] of lv.outdoor.entries()) {
      const whole = ground.parts.get(id);
      if (!whole) continue;
      // What is written after a deck lies on it. So with every surface at the floor: those before this one are settled.
      const below = lv.outdoor.slice(0, n).filter((o) => !ground.parts.has(o.id));
      const apart = whole.clear.map((p) =>
        along(
          p,
          below.map((o) => o.polygon),
        ),
      );
      if (apart.includes(null)) {
        ground.keep(id, "not cut along the terrain");
        continue;
      }
      const raised = apart.flatMap((s) => s?.under ?? []).filter((p) => !isNothing(p));
      const part: GroundPart =
        raised.length === 0
          ? whole
          : { ...whole, raised, clear: apart.flatMap((s) => s?.clear ?? []).filter((p) => !isNothing(p)) };
      if (part.clear.length === 0) {
        // At the floor whole, as without a terrain.
        ground.parts.delete(id);
        continue;
      }
      const on = onto(part.clear);
      const area = planArea(part.clear);
      // Off by no more than the cuts' corners can have been moved.
      const slack = part.clear.reduce((s, p) => s + perimeter(p), 0) * NOTHING_UM;
      const past = on && area - planArea(on.map((s) => s.poly)) > slack;
      const split = past ? part.clear.map((p) => cuts.cut(p, outline, "roof")) : [];
      if (!on || split.includes(null)) {
        ground.keep(id, "not cut along the terrain");
        continue;
      }
      const off = split.flatMap((s) => s?.clear ?? []).filter((p) => !isNothing(p));
      if (off.length > 0)
        ledger.push(outsideTerrain("outdoor", id, lv.level, flat ?? lv.elevation, flat === undefined));
      if (flat !== undefined) ground.parts.set(id, { ...part, on, off });
      else if (on.length === 0) ground.parts.delete(id);
      else {
        const clear = past ? split.flatMap((s) => s?.under ?? []) : part.clear;
        ground.parts.set(id, { ...part, past: off, clear, on, off: [] });
      }
    }
    return ground;
  });
  if (cuts.refused) return refused;

  // What the ground and the surfaces on it are open over, from the height the ground must reach there. A stair that
  // starts at the ground's own height is on it.
  type Dug = { polys: Polygon[]; from: Um; steps?: boolean; of?: { storey: number; order: number } };
  let hasSteps = false;
  const dug = levels.flatMap((lv, i): Dug[] => {
    const ground = grounds[i];
    return [
      { polys: plates[i] as Polygon[], from: footOf(i) },
      ...lv.outdoor.flatMap((o, order) =>
        ground?.parts.has(o.id)
          ? []
          : [{ polys: [o.polygon], from: lv.elevation, steps: !!solidSteps(o), of: { storey: i, order } }],
      ),
      { polys: stairPlans(lv, levels[i + 1]), from: lv.elevation + 1 },
      // Steps stand on their foot, so the ground is open over a flight from the top of its lowest tread up. So is a
      // surface written after them: unlike a deck, treads carry nothing.
      ...flightsBelow(lv, Number.POSITIVE_INFINITY).map(({ plan, top }): Dug => {
        hasSteps = true;
        return { polys: [plan], from: top, steps: true };
      }),
    ];
  });
  const covered = grounds.flatMap((g) => [...(g?.parts.values() ?? [])].flatMap((p) => (p.on ? p.clear : [])));
  /** What is open in the triangle `tri`; `undefined` when a cut fails. */
  const openIn = (tri: number): Dug[] | undefined => {
    const region: Dug[] = [];
    for (const { polys, from, of, steps } of dug) {
      const high = field.atOrOver(tri, from);
      if (!high) continue;
      if (high.outer === field.plans[tri]) {
        region.push({ polys, from, of, steps });
        continue;
      }
      const cut = along(high, polys);
      if (!cut) return undefined;
      region.push({ polys: cut.under, from, of, steps });
    }
    return region;
  };
  const open = field.plans.map((_, tri) => openIn(tri));
  const bare: Sloped[] = [];
  let missing = 0;
  for (const [tri, plan] of field.plans.entries()) {
    const region = open[tri];
    const cut = region && along({ outer: plan }, [...covered, ...region.flatMap((d) => d.polys)]);
    if (cut)
      pushAll(
        bare,
        cut.clear.filter((p) => !isNothing(p)).map((poly) => ({ poly, tri })),
      );
    else missing++;
  }
  // A surface is open there too: for a stair, and for a deck written after it. On one written before it, it lies.
  for (const [i, ground] of grounds.entries())
    for (const [order, { id }] of (levels[i] as Level).outdoor.entries()) {
      const part = ground?.parts.get(id);
      if (!ground || !part?.on) continue;
      let uncut = 0;
      let openedOverSteps = false;
      const on = part.on.flatMap(({ poly, tri }) => {
        const region = open[tri]?.filter(({ of }) => !(of?.storey === i && of.order < order));
        const cut =
          region &&
          along(
            poly,
            region.flatMap((d) => d.polys),
          );
        if (!cut) uncut++;
        if (!cut || cut.under.length === 0) return [{ poly, tri }];
        if (hasSteps && !openedOverSteps && region && cuts.charge(region.length))
          openedOverSteps = region.some((d) => d.steps && d.polys.some((q) => (cuts.shared(poly, q) ?? 0) > 0));
        return cut.clear.filter((p) => !isNothing(p)).map((p) => ({ poly: p, tri }));
      });
      if (uncut > 0)
        ledger.push({
          kind: "outdoor",
          id,
          field: `open(L${(levels[i] as Level).level})`,
          value: { pieces_not_opened: uncut },
          provenance: "default",
          rule: "outdoor-ground-cut-unresolved",
        });
      const pieces = [on, part.off, part.under, part.past, part.raised];
      if (pieces.every((p) => !p?.length)) ground.keep(id, "nothing of it is left on the ground");
      else ground.parts.set(id, { ...part, on, openedOverSteps });
    }
  if (cuts.refused) return refused;

  const { shells, lost } = drape(field, bare, TERRAIN_UM, 0);
  if (missing + lost > 0)
    ledger.push(
      notCut({
        ...(missing > 0 ? { triangles_left_out: missing } : {}),
        ...(lost > 0 ? { pieces_left_out: lost } : {}),
      }),
    );
  const level = levels[0]?.level ?? 0;
  const taken = new Set(levels.flatMap((lv) => lv.outdoor.map((o) => o.id)));
  let id = "terrain";
  while (taken.has(id)) id += "_";
  const node: MeshNode | undefined =
    shells.length === 0
      ? undefined
      : {
          key: `L${level}/outdoor:${id}:${TERRAIN_PART}`,
          level,
          kind: "outdoor",
          id,
          part: TERRAIN_PART,
          stage: "brief",
          order: 0,
          extras: {
            surface: "terrain",
            colour: TERRAIN_COLOUR,
            thickness_mm: TERRAIN_UM / 1000,
            triangles: terrain.triangles.length,
          },
          shells,
        };
  if (missing + lost === 0)
    ledger.push({
      kind: "site",
      field: "terrain",
      value: { triangles: terrain.triangles.length, thickness_mm: TERRAIN_UM / 1000, colour: TERRAIN_COLOUR },
      provenance: "default",
      rule: "terrain-as-written",
    });
  return { grounds, field, outline, node, ledger };
}

/** A box along a run (`slab2d`), its foot and top going from `z0`…`z1` over `foot[0]` to the same over `foot[1]`. */
export function leaning(poly: Polygon, foot: readonly [Um, Um], z0: Um, z1: Um): Shell | null {
  if (foot[0] === foot[1]) return prism(poly, foot[0] + z0, foot[0] + z1);
  const s = prism(poly, 0, 1);
  if (!s) return null;
  const [a, b, c, d] = poly.outer as [Pt, Pt, Pt, Pt];
  const from: Pt = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
  const [dx, dy] = [(b[0] + c[0]) / 2 - from[0], (b[1] + c[1]) / 2 - from[1]];
  const len2 = dx * dx + dy * dy;
  const positions = s.positions.map((v, k) => {
    if (k % 3 !== 1) return v;
    const t =
      (((s.positions[k - 1] as number) - from[0]) * dx + ((s.positions[k + 1] as number) - from[1]) * dy) / len2;
    return foot[t < 0.5 ? 0 : 1] + (v === 1 ? z1 : z0);
  });
  return { ...s, positions };
}
