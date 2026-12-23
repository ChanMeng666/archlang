/**
 * What stands on the outdoor ground (card RM9.427; `docs/plans/product-roadmap/design/outdoor-ground-3d.md`).
 * Only for a plan that writes `site { ground <mm> }`: without it nothing here is asked, and the mesh is what
 * it was.
 *
 * Three tests, in this order. The kind: a `deck` and a `balcony` stay at their storey's floor. The storey:
 * only those `meta.groundLevels` names (`groundLevelsOf`). The place: whatever lies over the building, the
 * slab of its own storey or of one below it, stays at the floor. So a courtyard's patio stays on its slab,
 * and a lawn drawn over the whole lot goes down round the house and nowhere through it.
 *
 * What stands outdoors asks the same place: on a deck, a balcony or the building it stands at the floor,
 * else on the ground.
 */
import { GROUND_PLANE } from "../materials.js";
import { buried } from "../scene3d/ground.js";
import { overlapArea } from "../scene3d/overlap.js";
import type { Level, Polygon, Pt, Stair, StairFlight, Um } from "../scene3d/types.js";
import { prism, rect, where } from "./extrude.js";
import { coveredBy, cutUnder, planArea, slabRegion } from "./slab.js";
import type { Mesh3D, MeshNode } from "./types.js";

/** The kinds built over the ground, not laid on it: they stay at their storey's floor. */
export const FLOOR_SURFACES: ReadonlySet<string> = new Set(["deck", "balcony"]);

/** Within this of an outline a point is on it (µm): a post's point on a slanted edge is rounded off it. */
const ON_UM = 2;
/** A stretch of a fence shorter than this (µm) is not told apart from the one before it. */
const MIN_STRETCH_UM = 1000;
/** How far (µm) past the end of a stair the surface it meets is looked for. */
const PAST_STAIR_UM = 50_000;

/** A storey's slab as the building's plan: its outlines, voids and courtyards included. */
const plateOf = (lv: Level): Polygon[] =>
  slabRegion(lv.footprint, lv.floors, []).map((r): Polygon => ({ outer: r.outer }));

function onOutline(p: Pt, ring: readonly Pt[]): boolean {
  return ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length] as Pt;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) <= ON_UM;
  });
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
  ground: boolean;
}

/** One storey at the ground. */
export interface StoreyGround {
  /** The ground's height on the levels' z. */
  z: Um;
  /** The surfaces with a part on the ground: that part, and the part over the building. */
  parts: ReadonlyMap<string, { under: Polygon[]; clear: Polygon[] }>;
  /** The surfaces that could not be cut at the building: whole at the floor. */
  uncut: ReadonlySet<string>;
  /** Whether what stands at `p` stands on the ground. */
  at(p: Pt): boolean;
  /** The run `a`→`b`, cut where it goes from the ground to the floor or back. */
  stretches(a: Pt, b: Pt): Stretch[];
}

/** What of `lv` is on the ground at `z`, over the storeys `lower`; `undefined` when the ground is at its floor. */
export function storeyGround(lv: Level, lower: readonly Level[], z: Um): StoreyGround | undefined {
  if (z === lv.elevation) return undefined;
  const building = [lv, ...lower].flatMap(plateOf);
  const parts = new Map<string, { under: Polygon[]; clear: Polygon[] }>();
  const uncut = new Set<string>();
  for (const o of lv.outdoor) {
    if (FLOOR_SURFACES.has(o.surface)) continue;
    const cut = cutUnder(o.polygon, building);
    if (!cut) uncut.add(o.id);
    else if (cut.clear.length > 0) parts.set(o.id, cut);
  }
  const raised = lv.outdoor.filter((o) => FLOOR_SURFACES.has(o.surface) || uncut.has(o.id)).map((o) => o.polygon);
  const at = (p: Pt): boolean =>
    // On a deck's edge is on the deck; on the building's is beside it.
    !raised.some((q) => onOutline(p, q.outer) || where(p, q.outer) === true) && !inside(p, building);
  const edges = [...raised, ...building].flatMap(({ outer }) =>
    outer.map((a, i) => [a, outer[(i + 1) % outer.length] as Pt] as const),
  );
  const stretches = (a: Pt, b: Pt): Stretch[] => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    const cuts = edges.flatMap(([c, d]) => {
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
    });
    const point = (t: number): Pt => [Math.round(a[0] + dx * t), Math.round(a[1] + dy * t)];
    const out: Array<{ t0: number; t1: number; ground: boolean }> = [];
    let from = 0;
    for (const to of [...cuts, 1].sort((p, q) => p - q)) {
      if ((to - from) * len < MIN_STRETCH_UM && to < 1) continue;
      const ground = at(point((from + to) / 2));
      const last = out[out.length - 1];
      if (last && (last.ground === ground || (to - from) * len < MIN_STRETCH_UM)) last.t1 = to;
      else out.push({ t0: from, t1: to, ground });
      from = to;
    }
    return out.map(({ t0, t1, ground }) => ({
      a: t0 === 0 ? a : point(t0),
      b: t1 === 1 ? b : point(t1),
      ground,
    }));
  };
  return { z, parts, uncut, at, stretches };
}

/** The plan point just past the foot or the head of a stair's climb; `undefined` for a stair with no flights. */
function pastEnd(s: Stair, end: "foot" | "head"): Pt | undefined {
  const f: StairFlight | undefined = end === "foot" ? s.flights?.[0] : s.flights?.[s.flights.length - 1];
  if (!f) return undefined;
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
  lv: Level,
  below: Level | undefined,
  above: Level | undefined,
): Array<{ surface: string; stair: string; end: "foot" | "head" }> {
  const once = (stairs: readonly Stair[]): Stair[] => [...new Map(stairs.map((s) => [s.id, s])).values()];
  const arriving = once([
    ...(below?.stairs ?? []).filter((s) => s.dir === "up"),
    ...lv.stairs.filter((s) => s.dir === "down"),
  ]);
  const leaving = once([
    ...(above?.stairs ?? []).filter((s) => s.dir === "down"),
    ...lv.stairs.filter((s) => s.dir === "up"),
  ]);
  const met = (stairs: readonly Stair[], end: "foot" | "head") =>
    stairs.flatMap((s) => {
      const p = pastEnd(s, end);
      if (!p || !ground.at(p)) return [];
      return [...ground.parts]
        .filter(([, { clear }]) => inside(p, clear))
        .map(([surface]) => ({ surface, stair: s.id, end }));
    });
  return [...met(arriving, "head"), ...met(leaving, "foot")];
}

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
    const stairs = [
      ...lv.stairs.filter((s) => s.dir === "up"),
      ...(levels[i + 1]?.stairs ?? []).filter((s) => s.dir === "down"),
    ].flatMap((s) => [...(s.flights ?? []), ...(s.landings ?? [])]);
    return [
      ...plateOf(lv),
      // The part of a moved surface over the building is in the plate already.
      ...lv.outdoor.filter((o) => !moved?.has(o.id)).map((o) => o.polygon),
      ...stairs.map(({ at: [x, y], size }) => rect(x, y, x + size.w, y + size.h)),
    ];
  });
}

/**
 * The viewer's plane on a declared ground (`Mesh3D.ground`): whole, or its triangles where it is open over `dug`.
 * It reaches the margin past everything drawn, as `mount.ts`'s own quad does.
 */
export function declaredPlane(
  nodes: readonly MeshNode[],
  z: Um,
  dug: readonly Polygon[],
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
    if (!s) return { z, area: { positions: [], indices: [] } };
    const base = area.positions.length / 3;
    area.positions.push(...s.positions);
    // Its top cap alone.
    for (let i = 0; i < s.indices.length; i += 3) {
      const t = s.indices.slice(i, i + 3);
      if (t.every((k) => s.positions[3 * k + 1] === z)) area.indices.push(...t.map((k) => base + k));
    }
  }
  return { z, area };
}

/** The least of a storey's plan that counts as open to what is under it, µm² (0.1 m²: more than a wall's step). */
const OPEN_MIN_UM2 = 1e11;

export const ringsOf = (l: Level): Array<readonly Pt[]> => [...l.footprint, ...l.floors.map((f) => f.polygon.outer)];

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
): Array<{ level: Level; gap: Um }> {
  return levels.flatMap((level, i) => {
    const below = levels[i - 1];
    if (below && !buried(below, ground)) return [];
    const foot = footOf(level, i);
    if (foot === undefined || foot <= ground) return [];
    const plan = ringsOf(level).map((r): Polygon => ({ outer: [...r] }));
    const open = plan.some(openUnder(levels.slice(0, i).flatMap(ringsOf)));
    return open ? [{ level, gap: foot - ground }] : [];
  });
}
