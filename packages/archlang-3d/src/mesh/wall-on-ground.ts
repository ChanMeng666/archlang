/**
 * The walls that run round no room (`freeWalls`), on a storey whose outdoor ground is not its floor (card RM9.557): a
 * garden wall and a retaining wall are no part of the house's slab, and stand on the ground they are drawn on.
 *
 * As a post outdoors does (`postOn`): the wall goes to the ground whole, its height measured from there, and one that
 * carries something, or stands in part on a deck, keeps its top and only reaches further down: a gate in it goes down
 * and its lintel reaches up. The flat roof the preview assumes is nothing it carries: that lies on the house.
 *
 * A wall has one foot, on the lowest ground under it, so none of it hangs on a slope; the ground climbs along it from
 * there. In a courtyard or whole on a deck it is at the floor.
 *
 * Every height here and in what is built from it is over the storey's floor, never over the wall's own foot: a wall is
 * laid once, with the top it is built to (`WallMove.wall`), before anything reads it. What of it fills a joint in the
 * house's own wall is that wall's from there on, and ends where that wall does.
 */
import { pushAll } from "../many.js";
import { FLOOR_OVERLAP_MIN_UM2 } from "../scene3d/overlap.js";
import { insideTriangle } from "../scene3d/terrain.js";
import type { Assumption, Level, Opening, Polygon, Pt, Um, Wall } from "../scene3d/types.js";
import { wallArea } from "../scene3d/free-walls.js";
import type { StoreyGround } from "./site-ground.js";
import { planArea } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";
import { staysAtFloor } from "./steps.js";
import { outsideTerrain, type TerrainField } from "./terrain.js";

/** A storey as the mesh lays it: `footprint` is the house's outline, `garden` its walls that are left out of that. */
export interface LaidLevel extends Level {
  garden?: ReadonlySet<string>;
}

/** The storey without its free walls in the outline the slab is laid by; itself where it has none. */
export const houseLevel = (lv: Level, free: ReadonlySet<Wall>): LaidLevel =>
  lv.house ? { ...lv, footprint: lv.house, garden: new Set([...free].map((w) => w.id)) } : lv;

/** The storey the assumed flat roof is laid over: the house's, whose walls carry it, and not its garden's. */
export const underAssumedRoof = (lv: LaidLevel): Level =>
  lv.garden ? { ...lv, walls: lv.walls.filter((w) => !lv.garden?.has(w.id)) } : lv;

/** How one wall goes to the ground. */
export interface WallMove {
  /** How far the wall goes with what is in it, µm; 0 for one that keeps its top. */
  by: Um;
  /** Where the wall starts, on the levels' z. An opening on the floor in a wall that keeps its top goes down to it too. */
  foot: Um;
  /** The wall as it is laid: its `height` is where it ends over the storey's floor. */
  wall: Wall;
  /** Its parts in the house's own walls, each with the wall of the house it is laid in. */
  joints: ReadonlyArray<{ part: Polygon; to: Wall }>;
}

/** The storey with its walls as `moves` lay them, and the moves by those walls. */
export function laidWalls(lv: LaidLevel, moves: ReadonlyMap<Wall, WallMove>): [LaidLevel, Map<Wall, WallMove>] {
  if (moves.size === 0) return [lv, new Map()];
  const joints = new Map<Wall, Polygon[]>();
  for (const { joints: found } of moves.values())
    for (const { part, to } of found) joints.set(to, [...(joints.get(to) ?? []), part]);
  const laid = (w: Wall): Wall => {
    const parts = joints.get(w);
    if (!parts) return moves.get(w)?.wall ?? w;
    // One with a height of its own may be a chimney, which is read off its whole plan.
    return {
      ...w,
      body: [...w.body, ...parts],
      ...(w.heightAuthored ? {} : { footprint: [...w.footprint, ...parts] }),
    };
  };
  return [
    { ...lv, walls: lv.walls.map(laid), ...(lv.demolished ? { demolished: lv.demolished.map(laid) } : {}) },
    new Map([...moves.values()].map((m) => [m.wall, m] as const)),
  ];
}

/**
 * How far an opening goes to the ground: with its wall, or, in a wall that keeps its top, on its own where it stands
 * on the floor. A window there keeps the height it is written at.
 */
export const openingDown = (o: Pick<Opening, "sill">, move: WallMove | undefined, e: Um): Um =>
  move ? move.by || (o.sill === 0 ? move.foot - e : 0) : 0;

/** What may lie on a wall: a roof, or part of the storey above. */
export interface Load {
  /** Its plan; the shares of its pieces count together. */
  plan: readonly Polygon[];
  /** Any real overlap is enough, as on a post: a flat roof. */
  any?: boolean;
  /**
   * The underside (µm over the wall's floor) of the storey above: no wall that goes down with its top ends in it, and
   * one that goes up is cut there, as any wall is.
   */
  bottom?: Um;
  /** Whether the wall, with its top at `top`, is as high as what of it lies over the wall; `undefined`: not paid for. */
  reached(w: Wall, top: Um): boolean | undefined;
}

/** What the walls of a storey may carry. */
export interface Loads {
  loads: readonly Load[];
  /** Whether the wall is built up to the pitched roofs over it, all of them together; `undefined` when that is not paid for. */
  follows(w: Wall): boolean | undefined;
}

/** How much of a wall lies under pitched roofs and the storeys above, taken together, for it to carry them. */
const CARRIES = 0.5;
/** How much of a wall stands on a deck or a balcony for its top to stay with that. */
const ON_DECK = 0.25;

/** Two sides this near (µm) are one: a cut rounds its corners to the micrometre. */
const BESIDE_UM = 10;

const sides = ({ outer }: Polygon): Array<readonly [Pt, Pt]> =>
  outer.map((a, i) => [a, outer[(i + 1) % outer.length] as Pt] as const);
const between = (a: Pt, b: Pt, t: number): Pt => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
];

/** How much (µm) of the side `t` lies along the side `s`, a rounding apart at most. */
function shares([a, b]: readonly [Pt, Pt], [c, d]: readonly [Pt, Pt]): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const off = (p: Pt): number => Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx);
  if (len === 0 || Math.max(off(c), off(d)) > BESIDE_UM * len) return 0;
  const at = (p: Pt): number => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
  return Math.max(0, Math.min(len, Math.max(at(c), at(d))) - Math.max(0, Math.min(at(c), at(d))));
}

/**
 * The lowest ground under a wall (`low` is absent where none of it is on the ground) and a point of it past the
 * terrain; `null` where it is not paid for.
 */
function footOf(w: Wall, ground: StoreyGround, field: TerrainField | undefined, cuts: SlabCuts) {
  let low: Um | undefined;
  let past: Pt | undefined;
  const take = (z: Um): void => {
    low = Math.min(low ?? z, z);
  };
  const all = w.footprint.flatMap(sides);
  /** The sides off the triangles for no more than the wall's thickness: it stands across a gap in them, a retained edge. */
  const across: typeof all = [];
  const flatUnder = ([a, b]: readonly [Pt, Pt]): void => {
    const three = [between(a, b, 0.5), a, b];
    past ??= field && three.find(ground.past);
    if (three.some((p) => field?.under(p) === undefined && ground.at(p))) take(ground.flat);
  };
  for (const side of all) {
    const [a, b] = side;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const { found, reads } = field?.along(a, b) ?? { found: [], reads: 0 };
    const looks = 3 * (found.length + 2) * (ground.reads + (field?.deepest ?? 0));
    if (!cuts.charge(reads + looks)) return null;
    let on = 0;
    for (const tri of found) {
      const s = insideTriangle(a, b, (field as TerrainField).plans[tri] as Pt[]);
      if (!s) continue;
      const [p, q] = [between(a, b, s[0]), between(a, b, s[1])];
      on += (s[1] - s[0]) * len;
      if (![between(a, b, (s[0] + s[1]) / 2), p, q].some(ground.at)) continue;
      for (const c of [p, q]) take((field as TerrainField).height(tri, c));
    }
    if (field && len - on <= w.thickness) across.push(side);
    else flatUnder(side);
    // The flat ground is one height.
    if (low !== undefined && !field) break;
  }
  // A pier is no longer than that on any side: it stands past the triangles, not across a gap.
  if (low === undefined && past === undefined) across.forEach(flatUnder);
  return { low, past };
}

/**
 * How the walls `free` of `lv` go to the ground. `loads`: what may lie on them. Each is paid for in `cuts`: past them a
 * wall stays at the floor, or keeps its top, and is said.
 */
export function wallMoves(
  lv: Level,
  free: ReadonlySet<Wall>,
  ground: StoreyGround,
  field: TerrainField | undefined,
  { loads, follows }: Loads,
  cuts: SlabCuts,
  ledger: Assumption[],
): Map<Wall, WallMove> {
  const out = new Map<Wall, WallMove>();
  const e = lv.elevation;
  const house = lv.footprint.map((outer): Polygon => ({ outer: [...outer] }));
  const decks = lv.outdoor.filter(staysAtFloor).map((o) => o.polygon);
  const openings = new Map(lv.openings.map((o) => [o.id, o] as const));
  /** Whether more than `least` of `w` lies on `plan`; `undefined` when the allowance does not reach to tell. */
  const lies = (w: Wall, plan: readonly Polygon[], least: number): boolean | undefined => {
    let on = 0;
    for (const q of plan)
      for (const p of w.footprint) {
        const area = cuts.shared(p, q);
        if (area === undefined) return undefined;
        on += area;
        if (on > Math.max(FLOOR_OVERLAP_MIN_UM2, least)) return true;
      }
    return false;
  };
  /** Whether more than `least` of `w` lies on `plans` together, each part counted once however many of them cover it. */
  const liesOnAll = (w: Wall, plans: readonly Polygon[], least: number): boolean | undefined => {
    const over = lies(w, plans, least);
    if (!over || plans.length < 2) return over;
    let on = 0;
    for (const p of w.footprint) {
      const parts = cuts.cut(p, plans, "roof");
      if (!parts) return undefined;
      on += planArea(parts.under);
    }
    return on > least;
  };
  /** Whether the wall's top stays where it is when it goes to the ground by `by`; `undefined` when that is not paid for. */
  const keepsTop = (w: Wall, by: Um): boolean | undefined => {
    // A door on a stair's landing stands at the landing's height, and its wall with it.
    if (w.cuts.some((id) => openings.get(id)?.on)) return true;
    const up = follows(w);
    if (up !== false) return up;
    const area = wallArea(w);
    const onDeck = lies(w, decks, ON_DECK * area);
    if (onDeck !== false) return onDeck;
    // One that goes on past the storey is a stack: it stands in what it meets up there.
    const share = w.heightAuthored && w.height > lv.storeyHeight ? 0 : CARRIES * area;
    const together: Polygon[] = [];
    let unread = false;
    for (const { plan, any, bottom, reached } of loads) {
      const near = plan.filter((q) => {
        const met = lies(w, [q], 0);
        unread ||= met === undefined;
        return met;
      });
      if (near.length === 0) continue;
      const carries = reached(w, w.height);
      // Going up with the ground it would end in a roof or a balcony that it is written to stay under.
      if (by > 0 && bottom === undefined && carries === false) {
        const meets = reached(w, w.height + by);
        if (meets) return true;
        unread ||= meets === undefined;
      }
      unread ||= carries === undefined;
      // Under the storey above for its whole height less the way down: its top would end in that slab.
      if (carries && (any || (by < 0 && bottom !== undefined && w.height + by > bottom))) return true;
      if (carries) pushAll(together, near);
    }
    const carries = together.length > 0 && liesOnAll(w, together, share);
    return carries || (unread || carries === undefined ? undefined : false);
  };
  /** `polys` in the house's own walls and clear of them; `undefined` when they cannot be cut. */
  const atHouse = (polys: readonly Polygon[]) => {
    const parts = polys.map((p) =>
      house.some((h) => (cuts.shared(p, h) ?? 1) > 0) ? cuts.cut(p, house, "roof") : { under: [], clear: [p] },
    );
    return parts.includes(null)
      ? undefined
      : { under: parts.flatMap((p) => p?.under ?? []), clear: parts.flatMap((p) => p?.clear ?? []) };
  };
  /** The wall of the house that `part` of a wall fills a joint in: the one it shares most of its outline with. */
  const houseWallAt = (part: Polygon, walls: readonly Wall[]): Wall | undefined => {
    let [most, to]: [number, Wall | undefined] = [0, undefined];
    for (const o of walls) {
      if (free.has(o)) continue;
      let along = 0;
      for (const p of o.footprint) {
        if (!cuts.charge(part.outer.length * p.outer.length)) return undefined;
        for (const s of sides(p)) for (const t of sides(part)) along += shares(s, t);
      }
      if (along > most) [most, to] = [along, o];
    }
    return to;
  };
  for (const w of free) {
    const found = footOf(w, ground, field, cuts);
    const row = (value: unknown, provenance: Assumption["provenance"]): void => {
      ledger.push({
        kind: "wall",
        id: w.id,
        field: `foot_mm(L${lv.level})`,
        value,
        provenance,
        rule: "wall-on-ground",
      });
    };
    if (found === null) {
      row(
        { foot: e / 1000, why: "at the floor: finding the ground under it takes more than the allowance" },
        "default",
      );
      continue;
    }
    const { low: foot, past } = found;
    if (past) ledger.push(outsideTerrain("wall", w.id, lv.level, ground.zAt(past), !ground.at(past)));
    if (foot === undefined || foot === e) continue;
    const gone = !lv.walls.includes(w);
    const [body, plan] = [atHouse(w.body), atHouse(w.footprint)];
    const joints = (body?.under ?? []).map((part) => ({
      part,
      to: houseWallAt(part, gone ? (lv.demolished ?? []) : lv.walls),
    }));
    // A wall to be taken down beside a house that stays: the house's own wall fills the joint already.
    const settled = gone ? joints.filter((j) => j.to) : joints;
    const cut = body && plan && settled.every((j) => j.to);
    const clear = cut ? { ...w, body: body.clear, footprint: plan.clear } : w;
    // Wholly in the house's walls, nothing of it is out on the ground.
    if (clear.footprint.length === 0) continue;
    const read = keepsTop(clear, foot - e);
    const kept = read !== false;
    const why = read === undefined ? "finding what lies on it takes more than the allowance" : undefined;
    if (kept && foot > e) {
      row(
        {
          foot: e / 1000,
          top: "kept",
          ground: foot / 1000,
          why: why ?? "it carries what lies on it, or stays under it",
        },
        why ? "default" : "derived",
      );
      continue;
    }
    const by = kept ? 0 : foot - e;
    out.set(w, {
      by,
      foot,
      wall: { ...clear, height: w.height + by },
      joints: cut ? (settled as Array<{ part: Polygon; to: Wall }>) : [],
    });
    row(
      {
        foot: foot / 1000,
        top: kept ? "kept" : "moved with it",
        ...(why ? { why } : {}),
        ...(cut ? {} : { joint: "not cut at the house: the wall goes to the ground there too" }),
      },
      why || !cut ? "default" : "derived",
    );
  }
  return out;
}

/** The move of the wall a piece hung outdoors is on: the nearest of `walls` whose face is within its reach, or 0. */
export function hungOn(
  walls: readonly Wall[],
  moves: ReadonlyMap<Wall, WallMove>,
  { centre, size }: { centre: Pt; size: { w: number; d: number } },
  cuts: SlabCuts,
): Um {
  let nearest = Math.max(size.w, size.d) / 2 + 50_000;
  let by = 0;
  for (const w of moves.size > 0 ? walls : [])
    for (const p of w.footprint) {
      if (!cuts.charge(p.outer.length)) return by;
      for (const [a, b] of sides(p)) {
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, ((centre[0] - a[0]) * dx + (centre[1] - a[1]) * dy) / len2)) : 0;
        const away = Math.hypot(a[0] + dx * t - centre[0], a[1] + dy * t - centre[1]);
        if (away >= nearest) continue;
        nearest = away;
        by = moves.get(w)?.by ?? 0;
      }
    }
  return by;
}
