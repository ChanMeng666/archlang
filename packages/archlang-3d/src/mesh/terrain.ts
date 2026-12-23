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
import { type Box, boxOf, FLOOR_SURFACES, heightIn, meet } from "../scene3d/terrain.js";
import type { Assumption, Level, Polygon, Pt, Terrain, TerrainCorner, Um } from "../scene3d/types.js";
import { prism } from "./extrude.js";
import { chained, planArea, polygonsOf, type SlabSplit } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";
import { type GroundPart, plateOf, type StoreyGround, stairPlans, storeyGround } from "./site-ground.js";
import type { MeshNode, Shell } from "./types.js";

/** How thick the bare ground is built, µm: as an outdoor surface, so the two show one edge. */
export const TERRAIN_UM = 50_000;
/** A point within this of a triangle (µm) is on it: a corner of a cut is rounded to the micrometre. */
const ON_UM = 2;
/** A piece no wider than this (µm) is what rounding left of nothing. */
const NOTHING_UM = 2;

type Triangle = Terrain["triangles"][number];

/** A plan piece in one triangle's plane. */
export interface Sloped {
  poly: Polygon;
  tri: number;
}

const perimeter = (p: Polygon): number =>
  [p.outer, ...(p.holes ?? [])].reduce(
    (s, r) =>
      s +
      r.reduce((t, a, i) => {
        const b = r[(i + 1) % r.length] as Pt;
        return t + Math.hypot(b[0] - a[0], b[1] - a[1]);
      }, 0),
    0,
  );
const isNothing = (p: Polygon): boolean => 2 * planArea([p]) <= NOTHING_UM * perimeter(p);

/** The author's triangles, read by plan point. */
export class TerrainField {
  /** The triangles' plans, turned the one way (positive area in plan numbers). */
  readonly plans: Array<[Pt, Pt, Pt]>;
  readonly lowest: Um;
  private readonly bands: number[][];
  private readonly y0: number;
  private readonly y1: number;
  /** One height a plan point, whichever triangle it was asked of, so pieces that meet share their corners. */
  private readonly heights = new Map<string, Um>();

  constructor(readonly triangles: readonly Triangle[]) {
    const flat = ([x, y]: TerrainCorner): Pt => [x, y];
    this.plans = triangles.map(([a, b, c]) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
        ? [flat(a), flat(b), flat(c)]
        : [flat(a), flat(c), flat(b)],
    );
    let [lowest, y0, y1] = [Infinity, Infinity, -Infinity];
    for (const t of triangles)
      for (const [, y, z] of t) {
        lowest = Math.min(lowest, z);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    [this.lowest, this.y0, this.y1] = [lowest, y0, y1];
    this.bands = Array.from({ length: Math.ceil(Math.sqrt(triangles.length)) }, () => []);
    this.plans.forEach((t, i) => {
      const ys = t.map((p) => p[1]);
      for (let k = this.band(Math.min(...ys) - ON_UM); k <= this.band(Math.max(...ys) + ON_UM); k++)
        this.bands[k]?.push(i);
    });
  }

  private band(y: number): number {
    const n = this.bands.length;
    return Math.max(0, Math.min(n - 1, Math.floor(((y - this.y0) / (this.y1 - this.y0)) * n)));
  }

  /** The triangle under `p`, the first written of those it lies on the edge of. */
  under(p: Pt): number | undefined {
    if (!(p[1] >= this.y0 - ON_UM && p[1] <= this.y1 + ON_UM)) return undefined;
    return this.bands[this.band(p[1])]?.find((i) =>
      (this.plans[i] as [Pt, Pt, Pt]).every((a, k, t) => {
        const b = t[(k + 1) % 3] as Pt;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        return dx * (p[1] - a[1]) - dy * (p[0] - a[0]) >= -ON_UM * Math.hypot(dx, dy);
      }),
    );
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

/** Directed edges by name, without a string's cost where a shell has thousands: the pair of vertex numbers. */
const pairOf = (a: number, b: number, n: number): number => a * n + b;

/**
 * Pieces side by side as closed solids `thick` deep under their planes, `lift` over them. Pieces that share an edge
 * are one shell with no wall between them, so no line is drawn along a fold or a cut that the ground runs over.
 * `null` for a piece that is no solid.
 */
export function drape(field: TerrainField, pieces: readonly Sloped[], thick: Um, lift: Um): Array<Shell | null> {
  const ids = new Map<string, number>();
  const tops: number[][] = [];
  const idOf = (x: number, z: number, tri: number): number => {
    const key = `${x},${z}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = tops.length;
      ids.set(key, id);
      tops.push([x, field.height(tri, [x, z]) + lift, z]);
    }
    return id;
  };
  const failed: null[] = [];
  /** Each piece's cap triangles and its outline's edges, on the shared plan points, solid on the left. */
  const made: Array<{ caps: Array<[number, number, number]>; rim: Array<[number, number]> }> = [];
  for (const { poly, tri } of pieces) {
    const s = prism(poly, 0, 1);
    if (!s) {
      failed.push(null);
      continue;
    }
    const at = (v: number): number => idOf(s.positions[3 * v] as number, s.positions[3 * v + 2] as number, tri);
    const caps: Array<[number, number, number]> = [];
    for (let i = 0; i < s.indices.length; i += 3) {
      const t = s.indices.slice(i, i + 3) as [number, number, number];
      if (t.every((v) => s.positions[3 * v + 1] === 1)) caps.push([at(t[0]), at(t[1]), at(t[2])]);
    }
    made.push({ caps, rim: [] });
  }
  const n = tops.length;
  // A cap's edge with no reverse in its own piece is the piece's rim.
  const ownerOf = new Map<number, number>();
  made.forEach((m, k) => {
    const ways = new Set(m.caps.flatMap(([a, b, c]) => [pairOf(a, b, n), pairOf(b, c, n), pairOf(c, a, n)]));
    for (const w of ways) {
      const [a, b] = [Math.floor(w / n), w % n];
      if (ways.has(pairOf(b, a, n))) continue;
      m.rim.push([a, b]);
      ownerOf.set(w, k);
    }
  });
  // Pieces that share an edge are of one shell.
  const group = made.map((_, k) => k);
  const root = (k: number): number => {
    let r = k;
    while (group[r] !== r) r = group[r] as number;
    group[k] = r;
    return r;
  };
  made.forEach((m, k) => {
    for (const [a, b] of m.rim) {
      const other = ownerOf.get(pairOf(b, a, n));
      if (other !== undefined) group[root(other)] = root(k);
    }
  });
  const shellOf = (members: readonly number[]): Shell | undefined => {
    const local = new Map<number, number>();
    const used: number[] = [];
    const v = (id: number): number => {
      let i = local.get(id);
      if (i === undefined) {
        i = used.length;
        local.set(id, i);
        used.push(id);
      }
      return i;
    };
    const caps = members.flatMap((k) => (made[k] as (typeof made)[number]).caps.map((t) => t.map(v)));
    const own = new Set(members);
    const rim = members.flatMap((k) =>
      (made[k] as (typeof made)[number]).rim.filter(([a, b]) => !own.has(ownerOf.get(pairOf(b, a, n)) ?? -1)),
    );
    // Where an outline meets itself in a point, that point's upright edge would be four faces'.
    if (new Set(rim.map(([a]) => a)).size !== rim.length) return undefined;
    const m = used.length;
    const positions = [0, thick].flatMap((down) =>
      used.flatMap((id) => {
        const [x, y, z] = tops[id] as [number, number, number];
        return [x, y - down, z];
      }),
    );
    const indices = [
      ...caps.flatMap(([a, b, c]) => [a, b, c, a! + m, c! + m, b! + m] as number[]),
      ...rim.flatMap(([a, b]) => [v(a), v(a) + m, v(b) + m, v(a), v(b) + m, v(b)]),
    ];
    return { positions, indices };
  };
  const members = new Map<number, number[]>();
  made.forEach((_, k) => {
    const r = root(k);
    const of = members.get(r);
    if (of) of.push(k);
    else members.set(r, [k]);
  });
  return [...[...members.values()].flatMap((ks) => shellOf(ks) ?? ks.map((k) => shellOf([k]) ?? null)), ...failed];
}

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
    shells: (make) => [...(field ? drape(field, on, thick, up) : []), ...flat.map((p) => make(p, top - thick, top))],
    tops: [
      ...on.flatMap((s) => s.poly.outer.map((p) => (field as TerrainField).height(s.tri, p) + up)),
      ...flat.map(() => top),
    ],
  };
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
  rule: "terrain-cut-unresolved",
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
): LaidTerrain | { ledger: Assumption[] } {
  const ledger: Assumption[] = [];
  const field = new TerrainField(terrain.triangles);
  const refused = { ledger: [notCut("not built: the cuts take more than the allowance")] };
  const outline = cuts.charge(3 * field.plans.length) ? field.outline() : undefined;
  if (!outline) return cuts.refused ? refused : { ledger: [notCut("not built: its outline does not close")] };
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
      out.push(...cut.under.filter((p) => !isNothing(p)).map((poly) => ({ poly, tri })));
    }
    return out;
  };

  const grounds = levels.map((lv, i): StoreyGround | undefined => {
    const flat = flatAt(i);
    const here = terrain.levels.includes(lv.level);
    const ground = storeyGround(lv, levels.slice(0, i), flat, here ? field : undefined);
    if (!ground || !here) return ground;
    for (const [id, part] of [...ground.parts]) {
      const on = onto(part.clear);
      const area = planArea(part.clear);
      // Off by no more than the cuts' corners can have been moved.
      const slack = part.clear.reduce((s, p) => s + perimeter(p), 0) * NOTHING_UM;
      const past = on && area - planArea(on.map((s) => s.poly)) > slack;
      const split = past ? part.clear.map((p) => cuts.cut(p, outline, "roof")) : [];
      if (!on || split.includes(null)) {
        ground.parts.delete(id);
        ground.uncut.add(id);
        continue;
      }
      const off = split.flatMap((s) => s?.clear ?? []).filter((p) => !isNothing(p));
      if (off.length > 0)
        ledger.push(outsideTerrain("outdoor", id, lv.level, flat ?? lv.elevation, flat === undefined));
      if (flat !== undefined) ground.parts.set(id, { ...part, on, off });
      else if (on.length === 0) ground.parts.delete(id);
      else {
        const clear = past ? split.flatMap((s) => s?.under ?? []) : part.clear;
        ground.parts.set(id, { under: [...part.under, ...off], clear, on, off: [] });
      }
    }
    return ground;
  });
  if (cuts.refused) return refused;

  // What the ground is open over, from the height the ground must reach there.
  const dug = levels.flatMap((lv, i) => {
    const ground = grounds[i];
    const stays = lv.outdoor.filter((o) => FLOOR_SURFACES.has(o.surface) || !ground?.parts.has(o.id));
    return [
      { polys: plates[i] as Polygon[], from: footOf(i) },
      { polys: [...stays.map((o) => o.polygon), ...stairPlans(lv, levels[i + 1])], from: lv.elevation },
    ];
  });
  const covered = grounds.flatMap((g) => [...(g?.parts.values() ?? [])].flatMap((p) => (p.on ? p.clear : [])));
  const bare: Sloped[] = [];
  let missing = 0;
  for (const [tri, plan] of field.plans.entries()) {
    const region = [...covered];
    let whole = true;
    for (const { polys, from } of dug) {
      const high = field.atOrOver(tri, from);
      if (!high) continue;
      if (high.outer === plan) {
        region.push(...polys);
        continue;
      }
      const cut = along(high, polys);
      if (cut) region.push(...cut.under);
      else whole = false;
    }
    const cut = whole ? along({ outer: plan }, region) : null;
    if (cut) bare.push(...cut.clear.filter((p) => !isNothing(p)).map((poly) => ({ poly, tri })));
    else missing++;
  }
  if (cuts.refused) return refused;
  if (missing > 0) ledger.push(notCut({ triangles_left_out: missing }));

  const built = drape(field, bare, TERRAIN_UM, 0);
  const shells = built.filter((s): s is Shell => s !== null);
  if (shells.length < built.length) ledger.push(notCut({ pieces_left_out: built.length - shells.length }));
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
