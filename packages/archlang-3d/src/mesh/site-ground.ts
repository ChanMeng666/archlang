/**
 * What stands on the outdoor ground (card RM9.427; `docs/plans/product-roadmap/design/outdoor-ground-3d.md`).
 * Only for a plan that writes `site { ground <mm> }` or a `terrain` (card RM9.428, `terrain.ts`): without either
 * nothing here is asked, and the mesh is what it was.
 *
 * Three tests, in this order. The kind: a `deck`, a `balcony` and a surface whose steps have a height (`steps.ts`)
 * stay at their storey's floor. The storey:
 * only those `meta.groundLevels` names (`groundLevelsOf`). The place: whatever lies over the building, the
 * slab of its own storey or of one below it, stays at the floor. So a courtyard's patio stays on its slab,
 * and a lawn drawn over the whole lot goes down round the house and nowhere through it: over the rooms it is not
 * drawn at all (`over-rooms.ts`, card RM9.557). A wall that runs round no room is no part of the building and stands
 * on the ground (`wall-on-ground.ts`).
 *
 * What stands outdoors asks the same place: on a deck, a balcony or the building it stands at the floor,
 * else on the ground.
 */
import { climbFrom, climbsFromLower, stopAbove } from "./stair-climb.js";
import { GROUND_PLANE } from "../materials.js";
import { buried } from "../scene3d/ground.js";
import { overlapArea } from "../scene3d/overlap.js";
import { slabOutline } from "../scene3d/slab-height.js";
import type { Level, Polygon, Pt, Stair, StairFlight, Um } from "../scene3d/types.js";
import { prism, rect } from "./extrude.js";
import type { OffRooms } from "./over-rooms.js";
import { coveredBy, cutUnder, planArea, slabRegion } from "./slab.js";
import { staysAtFloor } from "./steps.js";
import { flightPlan } from "../scene3d/steps.js";
import type { Sloped, TerrainField } from "./terrain.js";
import type { Mesh3D, MeshNode } from "./types.js";
import { minOf, pushAll } from "../many.js";

/** Within this of an outline a point is on it (µm): a post's point on a slanted edge is rounded off it. */
const ON_UM = 2;
/** A stretch of a fence shorter than this (µm) is not told apart from the one before it. */
const MIN_STRETCH_UM = 1000;
/** How far (µm) past the end of a stair the surface it meets is looked for. */
const PAST_STAIR_UM = 50_000;

/** A storey's slab as the building's plan (of a storey at the ground, the house's: `houseLevel`): its outlines, voids and courtyards included. */
export const plateOf = (lv: Level): Polygon[] =>
  slabRegion(lv.footprint, lv.floors, []).map((r): Polygon => ({ outer: r.outer }));

function onSide(p: Pt, a: Pt, b: Pt): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) <= ON_UM;
}

/** The sides of an outline by their place along one axis: those that can matter to a point are in its bin. */
interface Bins {
  from: number;
  step: number;
  bins: Array<ReadonlyArray<readonly [Pt, Pt]>>;
}
/** The bins hold each side this many times on average at the most. */
const BIN_SHARE = 8;

/** `ring`'s sides in as many bins along axis `k` as it has corners, or fewer where long sides would fill them. */
function binned(ring: readonly Pt[], k: 0 | 1): Bins {
  const sides = ring.map((a, i) => [a, ring[(i + 1) % ring.length] as Pt] as const);
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const q of ring) [lo, hi] = [Math.min(lo, q[k]), Math.max(hi, q[k])];
  // A point this much past a side is still on it.
  const [from, to] = [lo - 2 * ON_UM, hi + 2 * ON_UM];
  for (let n = ring.length; ; n = Math.ceil(n / 2)) {
    const step = (to - from) / n;
    const at = (v: number): number => Math.max(0, Math.min(n - 1, Math.floor((v - from) / step)));
    const spans = sides.map(([a, b]) => [
      at(Math.min(a[k], b[k]) - 2 * ON_UM),
      at(Math.max(a[k], b[k]) + 2 * ON_UM),
    ]) as Array<[number, number]>;
    if (n > 1 && spans.reduce((sum, [i, j]) => sum + j - i + 1, 0) > BIN_SHARE * ring.length) continue;
    const bins = Array.from({ length: n }, (): Array<readonly [Pt, Pt]> => []);
    spans.forEach(([i, j], s) => {
      for (let m = i; m <= j; m++) bins[m]?.push(sides[s] as readonly [Pt, Pt]);
    });
    return { from, step, bins };
  }
}

/**
 * Whether a point is in an outline or on it (within {@link ON_UM}), for any number of points: a long fence over a deck of
 * thousands of corners asks for thousands. Of the two axes the one with fewer sides beside the point is read.
 */
export function onSurface(ring: readonly Pt[]): (p: Pt, read?: (sides: number) => void) => boolean {
  const axes = [binned(ring, 0), binned(ring, 1)] as const;
  return (p, read) => {
    const near = axes.map(({ from, step, bins }, k) => bins[Math.floor(((p[k] as number) - from) / step)] ?? []);
    const k = (near[0] as readonly unknown[]).length <= (near[1] as readonly unknown[]).length ? 0 : 1;
    const sides = near[k] as ReadonlyArray<readonly [Pt, Pt]>;
    read?.(sides.length);
    let within = false;
    for (const [a, b] of sides) {
      if (onSide(p, a, b)) return true;
      // Across the axis, along the other.
      if (a[k] > p[k] === b[k] > p[k]) continue;
      const j = 1 - k;
      const met = (((b[j] as number) - (a[j] as number)) * (p[k] - a[k])) / (b[k] - a[k]) + (a[j] as number);
      if ((p[j] as number) < met) within = !within;
    }
    return within;
  };
}

/**
 * Whether `p` is inside the union of `region`, further than {@link ON_UM} from its outline. A slab comes in
 * pieces that share edges, and a point on such a seam is strictly inside neither piece: the little square
 * round it is asked, against all of them together.
 */
function inside(p: Pt, region: readonly Polygon[]): boolean {
  const [x, y] = p;
  const near = region.filter(({ outer }) =>
    [0, 1].every((k) => outer.some((q) => q[k]! >= p[k]! - ON_UM) && outer.some((q) => q[k]! <= p[k]! + ON_UM)),
  );
  return coveredBy(rect(x - ON_UM, y - ON_UM, x + ON_UM, y + ON_UM).outer, near);
}

/** Part of a straight run, on the ground or at the floor all along. */
export interface Stretch {
  a: Pt;
  b: Pt;
  /** The ground's height at `a` and at `b`; absent at the floor. */
  foot?: readonly [Um, Um];
}

/** Where along the run `a`→`b` (0 to 1, its ends left out) it changes what it stands on at the side `c`→`d`. */
function cutsBy(a: Pt, b: Pt, [c, d]: readonly [Pt, Pt]): number[] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const len = Math.sqrt(len2);
  const [ex, ey] = [d[0] - c[0], d[1] - c[1]];
  const den = dx * ey - dy * ex;
  const found: number[] = [];
  if (den !== 0) {
    const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
    if (u >= 0 && u <= 1) found.push(((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den);
  }
  // An edge along the run changes what it stands on at its own ends.
  for (const p of [c, d])
    if (Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) <= ON_UM * len)
      found.push(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2);
  return found.filter((t) => t > 0 && t < 1);
}

/** The sides of an outline. */
const sidesOf = ({ outer }: Polygon): Array<readonly [Pt, Pt]> =>
  outer.map((a, i) => [a, outer[(i + 1) % outer.length] as Pt] as const);

/** Every side a run outdoors on `lv` may be cut at, over the storeys `lower`: the building's and the surfaces'. */
export const edgesOn = (lv: Level, lower: readonly Level[]): Array<readonly [Pt, Pt]> =>
  [...[lv, ...lower].flatMap(plateOf), ...lv.outdoor.map((o) => o.polygon)].flatMap(sidesOf);

/**
 * A surface's part on the ground (`clear`) and the part over the building, which stays at the floor (`under`).
 * On a terrain `on` is the first in the triangles' planes, and `off` what of it lies past them on the flat ground.
 */
export interface GroundPart {
  under: Polygon[];
  clear: Polygon[];
  on?: Sloped[];
  /** At the floor: past a terrain, on a plan that writes no `ground`. */
  past?: Polygon[];
  /** At the floor: on a deck, or on another surface that stays there, written before it (on a terrain). */
  raised?: Polygon[];
  /** Already cut at a landing or flight, before StepsPlace opens the remaining flat pieces. */
  openedOverSteps?: boolean;
  off?: Polygon[];
}

/** One storey at the ground. */
export interface StoreyGround {
  /** The flat ground's height: the plan's `ground`, else the storey's floor. */
  flat: Um;
  /** The ground's height at `p` on the levels' z, asked only where {@link at} holds. */
  zAt(p: Pt): Um;
  /** The surfaces with a part on the ground. */
  parts: Map<string, GroundPart>;
  /** The surfaces that stay whole at the floor, and why. */
  uncut: Map<string, "not cut at the building" | "not cut along the terrain" | "nothing of it is left on the ground">;
  /** Leaves a surface whole at the floor, with what stands on it. */
  keep(id: string, why: "not cut along the terrain" | "nothing of it is left on the ground"): void;
  /** Whether what stands at `p` stands on the ground. */
  at(p: Pt): boolean;
  /** Whether `p` is outdoors and past the terrain's triangles. */
  past(p: Pt): boolean;
  /** How many sides {@link at} reads for a point at the most: of the outlines of this storey and of those under it. */
  reads: number;
  /** The run `a`→`b`, cut where it goes from the ground to the floor or back. */
  stretches(a: Pt, b: Pt): Stretch[];
  /**
   * What carries a stair's foot, or stands in the way of what would: the building's plates and the surfaces that stay
   * at the floor, and the steps down from any surface. The same list until {@link keep}.
   */
  atFloor(): readonly Polygon[];
  /**
   * The lowest ground along the outline of `p`, a plan clear of {@link atFloor}: `"none"` where there is none, past a
   * terrain on a plan without a `ground`; `undefined` where `charge` refuses what reading the triangles costs.
   */
  lowestUnder(p: Polygon, charge: (n: number) => boolean): Um | "none" | undefined;
}

/**
 * Where an upright of plan `box` round `c` has its foot: on the ground at its lowest corner, so none of it hangs on
 * a slope; `undefined` when `c` is not on the ground.
 */
export function footUnder(ground: Pick<StoreyGround, "at" | "zAt">, c: Pt, box: Polygon): Um | undefined {
  if (!ground.at(c)) return undefined;
  return minOf([c, ...box.outer].filter((p) => ground.at(p)).map((p) => ground.zAt(p)));
}

/**
 * What of `lv` is on the ground, over the storeys `lower`: on the terrain `land` where its triangles are, else on
 * the flat ground at `z`; `undefined` when nothing of it leaves its floor. `off`: what is not drawn over the rooms.
 */
export function storeyGround(
  lv: Level,
  lower: readonly Level[],
  z: Um | undefined,
  land?: TerrainField,
  curveTolMm?: number,
  off?: OffRooms,
): StoreyGround | undefined {
  if (!land && (z === undefined || z === lv.elevation)) return undefined;
  const building = [lv, ...lower].flatMap(plateOf);
  // A surface drawn to a curved wall's true arc shows past its chords by up to the curve tolerance: that is no ground.
  const arcs = new Set([lv, ...lower].flatMap((l) => l.wallArcPoints ?? []).map((p) => `${p[0]},${p[1]}`));
  const parts = new Map<string, GroundPart>();
  const uncut: StoreyGround["uncut"] = new Map();
  for (const o of lv.outdoor) {
    if (staysAtFloor(o)) continue;
    const cut = cutUnder(o.polygon, building, "slab", curveTolMm, arcs.size ? arcs : undefined, "region");
    if (!cut) uncut.set(o.id, "not cut at the building");
    else if (cut.clear.length > 0) parts.set(o.id, off ? { ...cut, under: off.less(o.id, cut.under) } : cut);
  }
  const raised = lv.outdoor.filter((o) => staysAtFloor(o) || uncut.has(o.id)).map((o) => o.polygon);
  const surfaces = new Map<Polygon, ReturnType<typeof onSurface>>();
  const outdoors = (p: Pt): boolean =>
    // On a deck's edge is on the deck; on the building's is beside it.
    !raised.some((q) => {
      const on = surfaces.get(q) ?? onSurface(q.outer);
      surfaces.set(q, on);
      return on(p);
    }) && !inside(p, building);
  const at = (p: Pt): boolean => (z !== undefined || land?.under(p) !== undefined) && outdoors(p);
  const past = (p: Pt): boolean => land !== undefined && land.under(p) === undefined && outdoors(p);
  const flat = z ?? lv.elevation;
  const zAt = (p: Pt): Um => {
    const tri = land?.under(p);
    return tri === undefined ? flat : (land as TerrainField).height(tri, p);
  };
  const edges = [...raised, ...building].flatMap(sidesOf);
  const flights = lv.outdoor.flatMap((o) => (o.steps ? [flightPlan(o.polygon, o.steps)] : []));
  const floors = [...raised, ...building, ...flights];
  const keep: StoreyGround["keep"] = (id, why) => {
    const o = lv.outdoor.find((s) => s.id === id);
    if (!o || !parts.delete(id)) return;
    uncut.set(id, why);
    raised.push(o.polygon);
    floors.push(o.polygon);
    pushAll(edges, sidesOf(o.polygon));
  };
  const stretches = (a: Pt, b: Pt): Stretch[] => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.sqrt(dx * dx + dy * dy);
    const folds = (land?.along(a, b).found ?? []).flatMap((i) => sidesOf({ outer: land?.plans[i] as Pt[] }));
    const cuts = [...edges, ...folds].flatMap((side) => cutsBy(a, b, side));
    const point = (t: number): Pt => [Math.round(a[0] + dx * t), Math.round(a[1] + dy * t)];
    /** What a stretch is on: the floor, the flat ground, or the triangle of that number. */
    const on = (p: Pt): number | "floor" | "flat" => (at(p) ? (land?.under(p) ?? "flat") : "floor");
    const out: Array<{ t0: number; t1: number; ground: ReturnType<typeof on> }> = [];
    let from = 0;
    for (const to of [...cuts, 1].sort((p, q) => p - q)) {
      if ((to - from) * len < MIN_STRETCH_UM && to < 1) continue;
      const ground = on(point((from + to) / 2));
      const last = out[out.length - 1];
      if (last && (last.ground === ground || (to - from) * len < MIN_STRETCH_UM)) last.t1 = to;
      else out.push({ t0: from, t1: to, ground });
      from = to;
    }
    return out.map(({ t0, t1, ground }): Stretch => {
      const ends = [t0 === 0 ? a : point(t0), t1 === 1 ? b : point(t1)] as const;
      const foot = (p: Pt): Um => (typeof ground === "number" ? (land as TerrainField).height(ground, p) : flat);
      return { a: ends[0], b: ends[1], ...(ground === "floor" ? {} : { foot: [foot(ends[0]), foot(ends[1])] }) };
    });
  };
  const lowestUnder: StoreyGround["lowestUnder"] = (p, charge) => {
    if (!land) return z ?? "none";
    let low = Infinity;
    for (const [a, b] of sidesOf(p)) {
      if (!charge(land.readsAlong(a, b))) return undefined;
      const { found } = land.along(a, b);
      // Six cuts a triangle at the most, and between two of them a point: each looks for its own triangle.
      if (!charge((12 * found.length + 3) * land.deepest)) return undefined;
      const cuts = found.flatMap((i) => sidesOf({ outer: land.plans[i] as Pt[] })).flatMap((s) => cutsBy(a, b, s));
      const ts = [0, ...cuts, 1].sort((s, t) => s - t);
      for (const t of ts.flatMap((s, i) => (i === 0 ? [s] : [(s + (ts[i - 1] as number)) / 2, s]))) {
        const q: Pt = [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
        if (z !== undefined || land.under(q) !== undefined) low = Math.min(low, zAt(q));
      }
    }
    return low === Infinity ? "none" : low;
  };
  return {
    flat,
    zAt,
    parts,
    uncut,
    keep,
    at,
    past,
    // A surface kept at the floor later is read too.
    get reads() {
      return edges.length;
    },
    stretches,
    atFloor: () => floors,
    lowestUnder,
  };
}

/** The plan point just past the foot or the head of a stair's climb; `undefined` for a stair with no flights. */
function pastEnd(s: Stair, end: "foot" | "head"): Pt | undefined {
  const f: StairFlight | undefined = end === "foot" ? s.flights?.[0] : s.flights?.[s.flights.length - 1];
  if (!f) return undefined;
  const last = s.landings?.[s.landings.length - 1];
  if (end === "head" && last?.exit) {
    const { at, size, exit } = last;
    if (exit === "top" || exit === "bottom")
      return [at[0] + size.w / 2, exit === "top" ? at[1] - PAST_STAIR_UM : at[1] + size.h + PAST_STAIR_UM];
    return [exit === "left" ? at[0] - PAST_STAIR_UM : at[0] + size.w + PAST_STAIR_UM, at[1] + size.h / 2];
  }
  const [x, y, w, h] = [f.at[0], f.at[1], f.size.w, f.size.h];
  const low = f.foot === "top" || f.foot === "left";
  const near = (end === "foot") === low;
  return f.foot === "top" || f.foot === "bottom"
    ? [x + w / 2, near ? y - PAST_STAIR_UM : y + h + PAST_STAIR_UM]
    : [near ? x - PAST_STAIR_UM : x + w + PAST_STAIR_UM, y + h / 2];
}

/** Where a stair's climb begins or ends on a surface of `lv` that is on the ground, so a step off its floor. */
export function stairsOnGround(
  ground: StoreyGround,
  levels: readonly Level[],
  at: number,
): Array<{ surface: string; stair: string; end: "foot" | "head"; z: Um }> {
  const [lv, below] = [levels[at] as Level, levels[at - 1]];
  const once = (stairs: readonly Stair[]): Stair[] => [...new Map(stairs.map((s) => [s.id, s])).values()];
  // A climb from the storey below that passes this one (card RM9.576) has no head here, and one that arrives
  // on the storey above from further down has no foot here.
  const arriving = once([
    ...(below?.stairs ?? []).filter((s) => s.dir === "up" && (stopAbove(levels, at - 1, s.id) ?? at) === at),
    // The climb that arrives here from further down, whichever way this storey draws its own stop of it.
    ...lv.stairs.flatMap((s) => {
      const from = climbFrom(levels, at, s.id);
      return from === undefined ? [] : (levels[from] as Level).stairs.filter((t) => t.id === s.id && t.dir === "up");
    }),
    ...lv.stairs.filter((s) => s.dir === "down"),
  ]);
  const leaving = once([...startingAbove(levels, at), ...lv.stairs.filter((s) => s.dir === "up")]);
  const met = (stairs: readonly Stair[], end: "foot" | "head") =>
    stairs.flatMap((s) => {
      const p = pastEnd(s, end);
      if (!p || !ground.at(p)) return [];
      return [...ground.parts]
        .filter(([, { clear }]) => inside(p, clear))
        .map(([surface]) => ({ surface, stair: s.id, end, z: ground.zAt(p) }));
    });
  return [...met(arriving, "head"), ...met(leaving, "foot")];
}

/** The `dir down` stairs of the storey over `levels[at]` whose climb starts on `levels[at]`. */
const startingAbove = (levels: readonly Level[], at: number): Stair[] =>
  (levels[at + 1]?.stairs ?? []).filter((s) => s.dir === "down" && !climbsFromLower(levels, at, s.id));

/** The plans of the flights and landings that start on `levels[at]`. */
export const stairPlans = (levels: readonly Level[], at: number): Polygon[] =>
  [...(levels[at] as Level).stairs.filter((s) => s.dir === "up"), ...startingAbove(levels, at)]
    .flatMap((s) => [...(s.flights ?? []), ...(s.landings ?? [])])
    .map(({ at: [x, y], size }) => rect(x, y, x + size.w, y + size.h));

/**
 * The plan of everything built or dug below the ground: the storeys whose floor is under it, their surfaces
 * that stay under it, and the stairs that start there. The viewer's plane is open over it, or it would fill a cellar.
 */
export function dugUnder(
  levels: readonly Level[],
  z: Um,
  onGround: (i: number) => StoreyGround | undefined,
): Polygon[] {
  return levels.flatMap((lv, i) => {
    if (lv.elevation >= z) return [];
    const moved = onGround(i)?.parts;
    return [
      ...plateOf(lv),
      // The part of a moved surface over the building is in the plate already.
      ...lv.outdoor.filter((o) => !moved?.has(o.id)).map((o) => o.polygon),
      ...stairPlans(levels, i),
    ];
  });
}

/**
 * The viewer's plane on a declared ground (`Mesh3D.ground`): whole, or its triangles where it is open over `dug`.
 * It reaches the margin past everything drawn, as `mount.ts`'s own quad does. `capsOf` (on a terrain): for a piece
 * whose openings touch in a point.
 */
export function declaredPlane(
  nodes: readonly MeshNode[],
  z: Um,
  dug: readonly Polygon[],
  capsOf?: (p: Polygon) => ReadonlyArray<readonly [Pt, Pt, Pt]> | undefined,
): NonNullable<Mesh3D["ground"]> {
  if (dug.length === 0) return { z };
  const [lo, hi] = [
    [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ] as [Pt, Pt];
  for (const n of nodes)
    if (!n.hidden)
      for (const { positions } of n.shells)
        for (let i = 0; i < positions.length; i++) {
          if (i % 3 === 1) continue;
          const k = i % 3 === 0 ? 0 : 1;
          lo[k] = Math.min(lo[k], positions[i] as number);
          hi[k] = Math.max(hi[k], positions[i] as number);
        }
  const m = GROUND_PLANE.marginMm * 1000;
  const area = { positions: [] as number[], indices: [] as number[] };
  const cut = cutUnder(rect(lo[0] - m, lo[1] - m, hi[0] + m, hi[1] + m), dug);
  for (const piece of cut?.clear ?? []) {
    const s = prism(piece, z - 1, z);
    const base = area.positions.length / 3;
    if (!s) {
      const caps = capsOf?.(piece);
      if (!caps) return { z, area: { positions: [], indices: [] } };
      for (const [x, y] of caps.flat()) {
        area.indices.push(area.positions.length / 3);
        area.positions.push(x, z, y);
      }
      continue;
    }
    pushAll(area.positions, s.positions);
    // Its top cap alone.
    for (let i = 0; i < s.indices.length; i += 3) {
      const t = s.indices.slice(i, i + 3);
      if (t.every((k) => s.positions[3 * k + 1] === z))
        pushAll(
          area.indices,
          t.map((k) => base + k),
        );
    }
  }
  return { z, area };
}

/** The least of a storey's plan that counts as open to what is under it, µm² (0.1 m²: more than a wall's step). */
const OPEN_MIN_UM2 = 1e11;

export const ringsOf = (l: Level, mesh?: Pick<Mesh3D, "wholeSlabs">): Array<readonly Pt[]> => [
  ...slabOutline(l, mesh),
  ...l.floors.map((f) => f.polygon.outer),
];

/**
 * Whether more than a wall's step of a polygon lies under none of `rings`. Each ring takes away the area it shares,
 * one inside a larger ring nothing; where two others overlap what both cover is taken twice, so nothing is called
 * open that may not be. It costs a pair of outlines at a time, however many free-standing walls a storey has.
 */
export function openUnder(rings: ReadonlyArray<readonly Pt[]>): (p: Polygon) => boolean {
  const kept: Polygon[] = [];
  const sized = rings.map((r) => ({ outer: [...r] })).map((p) => ({ p, area: planArea([p]) }));
  for (const { p, area } of sized.sort((a, b) => b.area - a.area))
    if (!kept.some((k) => area - overlapArea(p, k) <= OPEN_MIN_UM2)) kept.push(p);
  return (p) => planArea([p]) - kept.reduce((sum, k) => sum + overlapArea(p, k), 0) > OPEN_MIN_UM2;
}

/**
 * How far the slab of a storey that should stand on the ground hangs over it (µm): the lowest storey, and the one
 * over a storey mostly buried where it reaches past that one. A storey higher up may overhang as it likes.
 * `footOf`: the underside of a storey's slab, `undefined` where it has none.
 */
export function hanging(
  levels: readonly Level[],
  footOf: (level: Level, i: number) => Um | undefined,
  ground: Um,
  mesh?: Pick<Mesh3D, "wholeSlabs">,
): Array<{ level: Level; gap: Um }> {
  return levels.flatMap((level, i) => {
    const below = levels[i - 1];
    if (below && !buried(below, ground)) return [];
    const foot = footOf(level, i);
    if (foot === undefined || foot <= ground) return [];
    const plan = ringsOf(level, mesh).map((r): Polygon => ({ outer: [...r] }));
    const open = plan.some(openUnder(levels.slice(0, i).flatMap((l) => ringsOf(l, mesh))));
    return open ? [{ level, gap: foot - ground }] : [];
  });
}
