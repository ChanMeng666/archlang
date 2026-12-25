/**
 * A stair as stepped solids (card X3, `stairSolid`) and in its parts (card RM8.6, `stairDetail`:
 * what the mesh builds), from the Scene3D's flights and landings, which are the core's own
 * (`scene3d/build.ts`): nothing here re-derives a stair from its bounding box. The solid:
 *
 * - Risers: one per tread the plan draws on a flight, plus one more at its head, because a flight's
 *   last riser lands on the landing or the floor above. So a stair of flights with `n₁ … n_F` treads
 *   climbs its rise in `R = Σ (nᵢ + 1)` equal risers, and riser `k` tops out at `z0 + round(rise·k/R)`
 *   (whole micrometres; the last is exactly `z0 + rise`, the floor above).
 * - A flight: one closed prism whose side section is its steps, extruded across the flight band
 *   (the stair's `width`, centred across the flight, as the drawing centres it), each tread
 *   `run / treads` deep, on the drawing's tread lines. It is solid down to the stair's floor `z0`.
 * - A landing: a closed box over its rectangle, from `z0` up to the riser its flight ends on.
 * - A `winders <n>` landing (card RM1.2g): its `n` tapered treads (`StairLanding.winders`, cut by
 *   the lines the core draws across it), each a closed prism from `z0`, the first at the riser its
 *   flight ends on and each next one riser higher. So it climbs `n - 1` risers more than a level
 *   landing, one per line the plan draws across it, the risers `W_STAIR_RISER_TOO_HIGH` counts.
 *
 * Every shell is closed and wound outward (`prism`), in integer micrometres and glTF axes.
 *
 * A section draws a stair as other solids (card DS15, `stairParts`): closed steps over an assumed waist, on the
 * same risers, each part with a foot naming its stair.
 */
import type { Level, Polygon, Pt, Side, Stair, StairFlight, StairLanding, Wall } from "../scene3d/types.js";
import { clipToConvex, prism, rect } from "./extrude.js";
import { BoxIndex } from "./plan-index.js";
import { boxOf, cornersOf, inRing, type Rect } from "./slab.js";
import type { Foot } from "./solids.js";
import type { SlabOver } from "./stair-rail-slab.js";
import type { Shell } from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";

type Obstacle = { box: Rect } & (
  | { wall: Wall; body: Polygon }
  | { opening: Level["openings"][number] }
  | { column: true }
);

/** Build one index per storey, keeping bodies before columns before openings. Only
 * local candidates need the old exact tests. Undefined means the allowance ran out. */
export function railObstacles(lv: Level, pay: (n: number) => boolean) {
  const index = new BoxIndex<Obstacle>(pay);
  if (!pay(lv.walls.length + lv.columns.length + lv.openings.length)) return;
  for (const wall of lv.walls) {
    if (!pay(wall.body.length)) return;
    for (const body of wall.body) {
      if (!pay(body.outer.length)) return;
      index.add({ wall, body, box: boxOf(body.outer) });
    }
  }
  for (const {
    at: [x, y],
    size,
  } of lv.columns)
    index.add({ column: true, box: [x, y, x + size.w, y + size.h] });
  for (const opening of lv.openings) {
    if (!pay(opening.cut.length)) return;
    index.add({ opening, box: boxOf(opening.cut) });
  }
  return (p: Pt, stands: (w: Wall) => boolean): boolean | Level["openings"][number] | undefined => {
    const [x, y] = p;
    // Include points exactly on the box. The ring test, not the index, owns its boundary convention.
    const near = index.near([x - 1, y - 1, x + 1, y + 1]);
    if (!near) return;
    for (const o of near) {
      if ("wall" in o) {
        const b = o.body;
        if (!pay((b.holes?.length ?? 0) + 1) || !pay(cornersOf([b]))) return;
        if (inRing(p, b.outer) && !b.holes?.some((r) => inRing(p, r)) && stands(o.wall)) return true;
      } else if ("column" in o) {
        const [x0, y0, x1, y1] = o.box;
        if (x > x0 && x < x1 && y > y0 && y < y1) return true;
      } else {
        if (!pay(o.opening.cut.length)) return;
        if (inRing(p, o.opening.cut)) return o.opening;
      }
    }
    return false;
  };
}

/**
 * How many risers a stair of these flights climbs: each flight's treads plus its head riser, and
 * on each `winders <n>` landing between two of them (card RM1.2g) `n - 1` more, one per line the
 * plan draws across it. The winders a stair ends on (`exit`, card ST.4) climb one more again, off the
 * last of them onto the floor above, as a last flight's head does.
 */
export function stairRisers(
  flights: readonly Pick<StairFlight, "treads">[],
  landings: readonly Pick<StairLanding, "winders" | "exit">[] = [],
): number {
  return (
    flights.reduce((n, f) => n + f.treads + 1, 0) +
    landings
      .filter((l, i) => climbedAt(flights, l, i))
      .reduce((n, l) => n + Math.max(0, (l.winders?.length ?? 1) - 1) + (l.exit ? 1 : 0), 0)
  );
}

/** Whether landing `i` is climbed: one between two flights, or the winders the stair ends on. */
const climbedAt = (flights: readonly unknown[], l: Pick<StairLanding, "exit">, i: number): boolean =>
  i < flights.length - 1 || (i === flights.length - 1 && l.exit !== undefined);

/** The landing climbed after flight `i`, if any. */
function landingAfter(stair: Stair, i: number): StairLanding | undefined {
  const l = stair.landings?.[i];
  return l && climbedAt(stair.flights ?? [], l, i) ? l : undefined;
}

/**
 * The plan rings a landing is built over, in climbing order: its tapered treads, or its rectangle.
 * An empty `winders` is a level landing, as {@link stairRisers} counts it.
 */
function landingSteps(l: StairLanding): Pt[][] {
  return l.winders?.length ? l.winders : [rect(l.at[0], l.at[1], l.at[0] + l.size.w, l.at[1] + l.size.h).outer];
}

/** A stair's solids, how many risers it climbs, and the height each landing stands at. */
export interface StairSolid {
  shells: Shell[];
  risers: number;
  /** The top of each landing (µm), in climbing order. */
  landingTops: number[];
  /** The top of the highest tread (µm): one riser below `z0 + rise`. */
  top: number;
}

/** Along a flight's run from its foot (`d` µm in) to the plan coordinate on its run axis. */
function runCoordinate(f: StairFlight, d: number): number {
  const [x, y] = f.at;
  switch (f.foot) {
    case "bottom":
      return y + f.size.h - d;
    case "top":
      return y + d;
    case "right":
      return x + f.size.w - d;
    case "left":
      return x + d;
  }
}

const alongY = (foot: Side): boolean => foot === "top" || foot === "bottom";

/**
 * A prism over a section in the vertical plane through a flight's run, extruded across it from
 * `c0` to `c1`: built upright by `prism` (section as its plan ring, the cross axis as its height),
 * then relabelled. A run along plan y maps (u, h, v) → (h, v, u), a cyclic permutation, so the
 * winding stays outward; a run along plan x maps (u, h, v) → (u, v, h), a swap, so each triangle is
 * turned back over (as `partShell` does for a sideways part).
 */
function sideways(section: Pt[], c0: number, c1: number, runAlongY: boolean): Shell | null {
  const up = prism({ outer: section }, c0, c1);
  if (!up) return null;
  const positions: number[] = [];
  for (let i = 0; i < up.positions.length; i += 3) {
    const [u, h, v] = [up.positions[i] as number, up.positions[i + 1] as number, up.positions[i + 2] as number];
    if (runAlongY) positions.push(h, v, u);
    else positions.push(u, v, h);
  }
  const indices = [...up.indices];
  if (!runAlongY) {
    for (let t = 0; t < indices.length; t += 3) {
      const b = indices[t + 1] as number;
      indices[t + 1] = indices[t + 2] as number;
      indices[t + 2] = b;
    }
  }
  return { positions, indices };
}

/**
 * The stepped solids of `stair` climbing `rise` µm from `z0`, or `null` when it carries no flights
 * (a Scene3D the core gave no tread count) or `rise` is not positive. A shell that would be
 * degenerate is left out and counted in `dropped`.
 */
export function stairSolid(stair: Stair, z0: number, rise: number): (StairSolid & { dropped: number }) | null {
  const flights = stair.flights;
  if (!flights?.length || !(rise > 0)) return null;
  const R = stairRisers(flights, stair.landings);
  const riserTop = (k: number): number => z0 + Math.round((rise * k) / R);
  const shells: Shell[] = [];
  const landingTops: number[] = [];
  let dropped = 0;
  let climbed = 0;
  flights.forEach((f, i) => {
    const n = f.treads;
    const yRun = alongY(f.foot);
    const run = yRun ? f.size.h : f.size.w;
    // The flight band, centred across the flight (the drawing's `runFrame` centres it there).
    const [lo, extent] = yRun ? [f.at[0], f.size.w] : [f.at[1], f.size.h];
    const width = Math.min(stair.width, extent);
    const c0 = lo + Math.round((extent - width) / 2);
    const c1 = c0 + width;
    const at = (t: number): number => runCoordinate(f, Math.round((run * t) / n));
    // The steps' side section, (run coordinate, height): up the first riser, then tread by tread.
    const section: Pt[] = [[at(0), z0]];
    for (let t = 0; t < n; t++) {
      const h = riserTop(climbed + t + 1);
      section.push([at(t), h], [at(t + 1), h]);
    }
    section.push([at(n), z0]);
    const s = sideways(section, c0, c1, yRun);
    if (s) shells.push(s);
    else dropped++;
    climbed += n + 1;
    const landing = landingAfter(stair, i);
    if (landing) {
      landingTops.push(riserTop(climbed));
      // A level landing is one step; a winder landing's treads climb one riser each.
      const steps = landingSteps(landing);
      steps.forEach((ring, k) => {
        const box = prism({ outer: ring }, z0, riserTop(climbed + k));
        if (box) shells.push(box);
        else dropped++;
      });
      climbed += steps.length - 1;
    }
  });
  return { shells, risers: R, landingTops, top: riserTop(R - 1), dropped };
}

// ── Card DS15: the stair as a section draws it ──────────────────────────────────────────────────

/**
 * A stair's waist in a section (mm): from a step's inner corner straight down to the soffit
 * (`docs/plans/drawing-set/design/section.md` § 9.4; ledgered `section-stair-waist-default`). At about 35° it is
 * some 120 mm square to the soffit.
 */
export const SECTION_WAIST_MM = 150;

/** One solid of a stair as a section draws it: a convex plan ring from `z0` to `z1`, under it its `foot`. */
export interface StairPart {
  ring: Pt[];
  z0: number;
  z1: number;
  foot: Foot;
}

/**
 * `stair` climbing `rise` µm from `z0` as the solids a section draws (card DS15; design
 * `docs/plans/drawing-set/design/section.md` § 9), its feet naming `name`: closed steps over a waist, no
 * handrail, no baluster, no stringer. The risers are `stairRisers`', all equal: riser `k` tops out at
 * `z0 + round(rise·k/R)`, as the mesh's do, so the top step is one riser under `z0 + rise`.
 *
 * - A flight: a box over each tread from `z0` up to its tread's top, all over one plane foot, the flight's soffit,
 *   which runs one waist (`SECTION_WAIST_MM`) under the inner corners of its steps: under the foot of its first
 *   riser and the foot of its head riser, and so under every one between.
 * - A level landing: a slab one waist thick under its top (never below `z0`), its foot level. Under it the flight
 *   that comes up to it goes on, one going further along its own soffit, up to the slab's underside and no higher:
 *   the fold, a solid of its own under the slab, so no two of the stair's solids overlap.
 * - A `winders` landing: each tapered tread from `z0` up to its top, over a fan foot about the corner its treads
 *   share, from the side it shares with the tread or flight before it, a waist under that one's top, to the side it
 *   shares with the next, a waist under its own: one riser a fan.
 *
 * Every part carries a foot naming `name`, a level one where it does not slope, so the section reads them all as one
 * stair (`section/lines.ts`). In integer micrometres; a stair `stairSolid` refuses gives none.
 */
export function stairParts(stair: Stair, z0: number, rise: number, name: string): StairPart[] {
  const flights = stair.flights;
  if (!flights?.length || !(rise > 0)) return [];
  const R = stairRisers(flights, stair.landings);
  const riserTop = (k: number): number => z0 + Math.round((rise * k) / R);
  const waist = SECTION_WAIST_MM * 1000;
  const out: StairPart[] = [];
  let climbed = 0;
  flights.forEach((f, i) => {
    const n = f.treads;
    const yRun = alongY(f.foot);
    const run = yRun ? f.size.h : f.size.w;
    const [lo, extent] = yRun ? [f.at[0], f.size.w] : [f.at[1], f.size.h];
    const width = Math.min(stair.width, extent);
    const c0 = lo + Math.round((extent - width) / 2);
    const c1 = c0 + width;
    const line = (t: number): number => Math.round((run * t) / n);
    const planAt = (d: number, a: number): Pt => (yRun ? [a, runCoordinate(f, d)] : [runCoordinate(f, d), a]);
    /** The plan rectangle over run `d0..d1` across the flight band, wound as `rect` winds it. */
    const band = (d0: number, d1: number): Pt[] => {
      const [p, q] = [planAt(d0, c0), planAt(d1, c1)];
      return rect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])).outer;
    };
    const soffit: Foot = {
      kind: "plane",
      from: planAt(0, c0),
      to: planAt(run, c0),
      z0: riserTop(climbed) - waist,
      z1: riserTop(climbed + n) - waist,
      stair: name,
    };
    for (let t = 0; t < n; t++)
      out.push({ ring: band(line(t), line(t + 1)), z0, z1: riserTop(climbed + t + 1), foot: soffit });
    climbed += n + 1;
    const landing = landingAfter(stair, i);
    if (!landing) return;
    const top = riserTop(climbed);
    if (landing.winders?.length) {
      const treads = landing.winders;
      // Each tread's ring is `[corner, end on the side before, (far corner), end on the side after]`: the order
      // `treadRings` (`scene3d/build.ts`) builds every winder in, sorted by angle from the side the flight before
      // stands against. So the fan turns about the corner, from the side it shares with what comes before to the one
      // it shares with what comes after, read off the ring, never off coordinates compared for equality.
      treads.forEach((ring, k) => {
        out.push({
          ring,
          z0,
          z1: riserTop(climbed + k),
          foot: {
            kind: "fan",
            apex: ring[0] as Pt,
            from: ring[1] as Pt,
            to: ring[ring.length - 1] as Pt,
            z0: riserTop(climbed + k - 1) - waist,
            z1: riserTop(climbed + k) - waist,
            stair: name,
          },
        });
      });
      climbed += treads.length - 1;
      return;
    }
    const ring = rect(
      landing.at[0],
      landing.at[1],
      landing.at[0] + landing.size.w,
      landing.at[1] + landing.size.h,
    ).outer;
    const under = Math.max(z0, top - waist);
    out.push({
      ring,
      z0: under,
      z1: top,
      foot: { kind: "plane", from: ring[0] as Pt, to: ring[1] as Pt, z0: under, z1: under, stair: name },
    });
    // The fold: the flight's soffit one going on under the landing, no further than the landing goes.
    const going = Math.min(Math.round(run / n), yRun ? landing.size.h : landing.size.w);
    if (under > z0 && going > 0) out.push({ ring: band(run, run + going), z0, z1: under, foot: soffit });
  });
  return out;
}

/**
 * The plan a stair's foot stands on (card RM9.502): across its first flight, and along it the whole treads under which
 * the solids a section draws ({@link stairParts}) and the stringers reach the floor. `undefined` for a stair that
 * `stairSolid` refuses.
 */
export function stairFoot(stair: Stair, rise: number): Polygon | undefined {
  const f = stair.flights?.[0];
  if (!f || !(rise > 0)) return undefined;
  const riser = rise / stairRisers(stair.flights as StairFlight[], stair.landings);
  const treads = Math.min(f.treads, Math.ceil((SECTION_WAIST_MM * 1000) / riser));
  const yRun = alongY(f.foot);
  const [run, extent, lo] = yRun ? [f.size.h, f.size.w, f.at[0]] : [f.size.w, f.size.h, f.at[1]];
  const width = Math.min(stair.width, extent);
  const c0 = lo + Math.round((extent - width) / 2);
  const [d0, d1] = [runCoordinate(f, 0), runCoordinate(f, Math.round((run * treads) / f.treads))];
  const [a, b] = [Math.min(d0, d1), Math.max(d0, d1)];
  return yRun ? rect(c0, a, c0 + width, b) : rect(a, c0, b, c0 + width);
}

// ── Product-roadmap card RM8.6: the stair in its parts ──────────────────────────────────────────

const clampMm = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/**
 * The drafting defaults a stair's parts are built to (mm), each a clamped share of its own geometry
 * (design `docs/plans/product-roadmap/design/visual-language.md` §2.3): `r` the riser (`rise / R`),
 * `g` a flight's going (`run / treads`), `W` the flight band's width. They are drawing defaults,
 * never a check against any regulation.
 */
export const STAIR_DETAIL = {
  /** A tread board, 0.25 r in [30, 50] thick (never more than half a riser). */
  tread: (r: number): number => Math.min(clampMm(Math.round(0.25 * r), 30, 50), Math.max(1, Math.floor(r / 2))),
  /** Its nosing past the front edge (not on a flight's first tread), 0.1 g in [15, 30]. */
  nosing: (g: number): number => clampMm(Math.round(0.1 * g), 15, 30),
  /** A stringer, 0.05 W in [40, 60] wide (at most a quarter of the band). */
  stringer: (W: number): number => Math.min(clampMm(Math.round(0.05 * W), 40, 60), Math.max(1, Math.floor(W / 4))),
  /** The stringer's band: 0.3 r in [40, 60] over the nosing line, 1.2 r in [150, 250] under it. */
  above: (r: number): number => clampMm(Math.round(0.3 * r), 40, 60),
  below: (r: number): number => clampMm(Math.round(1.2 * r), 150, 250),
  /** The handrail's top over the nosing line (measured upright), and its 50 × 50 section. */
  railHeight: 900,
  rail: 50,
  /** A baluster a tread, 0.03 W in [20, 30] square. */
  baluster: (W: number): number => clampMm(Math.round(0.03 * W), 20, 30),
  /** A newel at each end of a flight, 0.06 W in [60, 90] square, this far over the handrail. */
  newel: (W: number): number => clampMm(Math.round(0.06 * W), 60, 90),
  newelAbove: 100,
  /**
   * Beside the slab above, how far inside the stringer's outer face and end a newel stands, and how far inside that
   * face the handrail does: no two of the three share a plane.
   */
  newelInset: 1,
  railInset: 2,
  /** A landing's open edge: its handrail's top over the landing; balusters a going apart. */
  landingRailHeight: 1000,
  /** How far past an edge the wall probe looks. */
  probe: 100,
  /** A flight's edge beside another flight this many risers lower, or more, carries a balustrade (card RM9.559). */
  drop: 3,
} as const;

/**
 * Nominal winder slab depth in µm. Adjacent rounded tops can be a full ceil(rise / risers)
 * apart, even when the stringer's depth stops at 250 mm. Leave no gap at their shared edge.
 */
export function winderSlabDepth(rise: number, risers: number, below: number): number {
  return Math.max(below, Math.ceil(rise / risers));
}

/** What a flight's long edge, or a landing's edge, has past it (the probe's answer). */
export interface StairSide {
  /** `flight <k>` or `landing <k>`, 1-based in climbing order. */
  of: string;
  side: Side;
  /**
   * `flight` / `landing`: the stair's other flights (and landings) lie past the whole edge; `newel`: a
   * landing edge open past it, but wholly held by the flights' newels standing on it; `omitted`: open
   * past it (or high over another flight), but the plan's `rail` clause does not name the side (`Stair.rail`), so it
   * carries none.
   */
  against: "wall" | "open" | "flight" | "landing" | "newel" | "omitted";
  /** The stretches of a `wall` side that carry a balustrade all the same, µm of run from the flight's foot. */
  past?: Array<[number, number]>;
  /**
   * The stretches past which another flight, or a landing of the stair (card RM9.577), lies `STAIR_DETAIL.drop` risers
   * or more lower (card RM9.559), which carry a
   * balustrade: µm of run from the flight's foot.
   */
  overFlight?: Array<[number, number]>;
}

/** A stair built in its parts (RM8.6): treads and landings, stringers, the balustrade. */
export interface StairDetail {
  /** The treads (the risers open) and the landing slabs: the stair node's own shells. */
  treads: Shell[];
  stringers: Shell[];
  /** Handrails, balusters and newels. */
  rails: Shell[];
  risers: number;
  /** Shells left out as degenerate. */
  dropped: number;
  /** Every edge the probe looked past, in climbing order. */
  sides: StairSide[];
  /** The slab above could not be read to the end: the whole railing stands where it would with no slab. */
  slabUnread?: true;
  /** The sizes used (mm). */
  dims: {
    tread: number;
    nosing: number[];
    stringer: { width: number; above: number; below: number };
    /** A level landing's slab thickness (the stringers' `below`). */
    landing: number;
    balustrade: {
      height: number;
      rail: [number, number];
      baluster: number;
      newel: number;
      newel_above: number;
      landing_height: number;
    };
  };
}

/** Whether something closes the plan point beside a tread or landing at height `z`, asked for that side of it. */
type SolidAt = (p: Pt, z: number, side: string, alone?: "wall") => boolean;

/** `[x0, y0, x1, y1]`, µm, plan axes. */
type Box2 = [number, number, number, number];

/**
 * The parts of `[s0, s1]` no interval of `taken` covers, at least `min` long: a shorter one counts as
 * covered (review of PR #732, S1: a dog-leg whose flights differ by a millimetre left a 1 mm stub of
 * rail and a newel on it).
 */
function freeRuns(
  s0: number,
  s1: number,
  taken: ReadonlyArray<readonly [number, number]>,
  min = 0,
): Array<[number, number]> {
  let runs: Array<[number, number]> = [[s0, s1]];
  for (const [a, b] of taken)
    runs = runs.flatMap(
      ([p, q]): Array<[number, number]> =>
        b <= p || a >= q
          ? [[p, q]]
          : (
              [
                [p, Math.min(a, q)],
                [Math.max(b, p), q],
              ] as Array<[number, number]>
            ).filter(([u, v]) => v > u),
    );
  return runs.filter(([u, v]) => v - u >= min);
}

/** A level rail along a landing's edge: its box, its band across the edge, its run `q0..q1`, the top it stands over. */
interface LandingRail {
  box: Box2;
  horizontal: boolean;
  across: readonly [number, number];
  q0: number;
  q1: number;
  under: number;
}

const meets = (a: Box2, b: Box2): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * The posts of a winder landing's rails (card RM9.559), each `w` square over `box`, from the rail over the tread top
 * `low` up to the one over `high`: where two rails of one edge meet at a step, on the lower one's end, and in a corner
 * of the landing where the two edges' rails stand at different heights. A rail is cut back to its posts, so that they
 * meet face to face and no two solids share room. At most `4 · (winders + 4)` rails, so its pairs are few.
 */
function railPosts(rails: LandingRail[], w: number): Array<{ box: Box2; low: number; high: number }> {
  const posts: Array<{ box: Box2; low: number; high: number }> = [];
  const cuts: Array<{ rail: LandingRail; at: 0 | 1; to: number }> = [];
  const lies = (r: LandingRail): readonly [number, number] =>
    r.horizontal ? [r.box[0], r.box[2]] : [r.box[1], r.box[3]];
  for (const [i, a] of rails.entries())
    for (const b of rails.slice(i + 1)) {
      if (a.under === b.under) continue;
      const [low, high] = [Math.min(a.under, b.under), Math.max(a.under, b.under)];
      if (a.horizontal === b.horizontal) {
        // One edge's: end to end, within the micrometre a tread's corner is rounded by.
        if (a.across[0] !== b.across[0]) continue;
        const [lower, upper] = a.under < b.under ? [a, b] : [b, a];
        const [[l0, l1], [u0, u1]] = [lies(lower), lies(upper)];
        const after = Math.abs(u0 - l1) <= 1;
        if (!after && Math.abs(u1 - l0) > 1) continue;
        const [s0, s1] = after ? [Math.max(l0, l1 - w), u0] : [u1, Math.min(l1, l0 + w)];
        const [c0, c1] = lower.across;
        posts.push({ box: lower.horizontal ? [s0, c0, s1, c1] : [c0, s0, c1, s1], low, high });
        cuts.push({ rail: lower, at: after ? 1 : 0, to: after ? s0 : s1 });
      } else {
        // Two edges' round a corner: the rail laid first runs into it, the other ends against its side.
        const [h, v] = a.horizontal ? [a, b] : [b, a];
        const corner: Box2 = [v.across[0], h.across[0], v.across[1], h.across[1]];
        const [first, second] = [a, b];
        const [f0, f1] = lies(first);
        const [s0, s1] = lies(second);
        const [k0, k1] = first.across;
        const [m0, m1] = second.across;
        if (!(f0 <= m0 && f1 >= m1) || (s0 !== k1 && s1 !== k0)) continue;
        posts.push({ box: corner, low, high });
        cuts.push(f0 === m0 ? { rail: first, at: 0, to: m1 } : { rail: first, at: 1, to: m0 });
      }
    }
  for (const { rail, at, to } of cuts) {
    const k = (rail.horizontal ? 0 : 1) + 2 * at;
    rail.box[k] = at === 0 ? Math.max(rail.box[k] as number, to) : Math.min(rail.box[k] as number, to);
  }
  return posts;
}

/**
 * The stretches of a flight's edge that carry a balustrade: those `open` past it, and those high `over` another flight.
 * Two less than half a going (or `min`) apart are one: the flight below can end within a tread.
 */
function joinRuns(
  open: ReadonlyArray<readonly [number, number]>,
  over: ReadonlyArray<readonly [number, number]>,
  gap: number,
): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  for (const [a, b] of [...open, ...over].sort((p, q) => p[0] - q[0])) {
    const last = runs[runs.length - 1];
    if (last && a - last[1] <= gap) last[1] = Math.max(last[1], b);
    else runs.push([a, b]);
  }
  return runs;
}

/**
 * `stair` climbing `rise` µm from `z0`, in its parts (product-roadmap RM8.6; design
 * `visual-language.md` §2.3), or `null` where `stairSolid` refuses one. Every tread top is
 * `stairSolid`'s riser top (`z0 + round(rise·k/R)`), so the climb is the same; the stair is built:
 *
 * - each tread a board `STAIR_DETAIL.tread` thick under its riser top, from its tread line (less
 *   the nosing, but on a flight's first tread) to the next, between the two stringers (so no face
 *   of a tread lies in a stringer's); the risers are open;
 * - two stringers on the flight band's long edges, their side section the band from `below` under
 *   to `above` over the nosing line (through the tread tops' front edges), clipped to the run and
 *   to `[z0, the flight's head]`;
 * - each level landing a slab `below` thick (the stringers' depth under the nosing line) under its
 *   top, never lower than `z0`: a box down to the floor would stand in the headroom over the flight
 *   and landing under it once the slab between them is opened for the stair (a `void`);
 * - each winder a tapered slab at least one riser deep, also clipped at the floor. The stepped
 *   underside follows the climb, leaving space for a passage or door under the turn.
 * - a balustrade on each long edge the probe finds open (`solidAt` false 100 mm past it at mid-run,
 *   or, where a wall is there, at each tread past which that wall has ended (card RM9.471); told the top of the tread
 *   or landing there and which side of what it is; the caller answers from the storey's walls, their openings
 *   and its columns): a sloping handrail centred on the
 *   stringer, a baluster under the middle of each tread from inside the stringer to inside the rail,
 *   a newel centred on each end of the flight. A stretch that stops part of the way along it (where another flight, a
 *   landing or a wall takes over, or where the flight beside it is no longer `drop` risers lower) ends on a newel just
 *   inside that end, standing on the tread there and left out where the slab above is in its place (card RM8.6c).
 *   On a landing's open edge (no flight and no wall past it) a level handrail inside the edge with balusters a going apart, stopping where a newel or an
 *   earlier rail already stands. Beside a winder landing that handrail steps up with the treads: at each step, along
 *   the edge or round its corner, a post as wide as the rail goes from the lower one up to the higher (card RM9.559).
 *   A flight's edge beside another of the stair's flights carries none where the two are nearly level, and one along
 *   the treads past which that flight is `drop` risers or more lower (a dog-leg's upper flight; card RM9.559).
 *   A landing of the stair past the edge is asked the same way (a third flight beside the landing between the first
 *   two; card RM9.577).
 *   Where the plan's `rail` clause does not name the side (`Stair.rail`, card RM9.421) an open edge carries none
 *   (`omitted`); a named side with a wall past it carries none either, for the clause only takes away.
 *   Where a newel or the handrail would stand in the slab above (`over`, card RM9.288) it stands at the edge of the
 *   opening instead: that newel wholly on its flight's run, or, where the slab is beside the flight, that long edge's
 *   newels and handrail wholly within the flight's band. The railing still reaches the end of the flight. What neither
 *   clears stays where it was: the opening is then smaller than the stair, and its treads pass through the slab too.
 *   One read of the slab that could not be paid for (`slabUnread`) leaves the stair's whole railing where it was.
 *
 * Square to the plan, integer micrometres, every shell closed and wound outward (`prism`,
 * `sideways`). Read from the shape alone: a mirrored plan probes the mirrored edges and builds the
 * mirrored stair, so nothing gains a hand.
 */
export function stairDetail(
  stair: Stair,
  z0: number,
  rise: number,
  solidAt: SolidAt,
  over: readonly SlabOver[] = [],
  pay: (n: number) => boolean = () => true,
): StairDetail | null {
  if (over.length === 0) return detailOf(stair, z0, rise, solidAt, over, pay);
  // A second making asks the probe what the first did, in the same order: it is not asked, or paid for, twice.
  const answers: boolean[] = [];
  const made = detailOf(
    stair,
    z0,
    rise,
    (...q) => {
      const a = solidAt(...q);
      answers.push(a);
      return a;
    },
    over,
    (n) => {
      const a = pay(n);
      answers.push(a);
      return a;
    },
  );
  if (!made?.slabUnread) return made;
  let k = 0;
  const again = (): boolean => answers[k++] as boolean;
  const plain = detailOf(stair, z0, rise, again, [], again);
  return plain && { ...plain, slabUnread: true };
}

/** {@link stairDetail}, once: `slabUnread` where a read of `over` was refused. */
function detailOf(
  stair: Stair,
  z0: number,
  rise: number,
  solidAt: SolidAt,
  over: readonly SlabOver[],
  pay: (n: number) => boolean,
): StairDetail | null {
  const flights = stair.flights;
  if (!flights?.length || !(rise > 0)) return null;
  const MM = 1000;
  const D = STAIR_DETAIL;
  const R = stairRisers(flights, stair.landings);
  const riserTop = (k: number): number => z0 + Math.round((rise * k) / R);
  const r = rise / R / MM;
  const W = stair.width / MM;
  const [T, above, below] = [D.tread(r) * MM, D.above(r) * MM, D.below(r) * MM];
  const [sw, bb, np] = [D.stringer(W) * MM, D.baluster(W) * MM, D.newel(W) * MM];
  const [railH, railW] = [D.railHeight * MM, D.rail * MM];
  const out: Pick<StairDetail, "treads" | "stringers" | "rails" | "sides"> & { dropped: number } = {
    treads: [],
    stringers: [],
    rails: [],
    sides: [],
    dropped: 0,
  };
  const keep = (into: Shell[], s: Shell | null): void => {
    if (s) into.push(s);
    else out.dropped++;
  };
  let slabUnread = false;
  const inPlan = (s: SlabOver, b: Box2): boolean => {
    const covered = s.covers(b);
    if (covered === undefined) slabUnread = true;
    return covered ?? false;
  };
  const nosings: number[] = [];
  /** Whether the plan lets this side of the page carry a balustrade: every side where it does not say. */
  const railed = (side: Side): boolean => stair.rail?.includes(side) ?? true;
  /** Plan point at run `d` of `f`, across coordinate `a`. */
  const planAt = (f: StairFlight, d: number, a: number): Pt =>
    alongY(f.foot) ? [a, runCoordinate(f, d)] : [runCoordinate(f, d), a];
  /** The plan rectangle over run `d0..d1` of `f` and across `a0..a1`. */
  const planBox = (f: StairFlight, d0: number, d1: number, a0: number, a1: number): Box2 => {
    const [p, q] = [planAt(f, d0, a0), planAt(f, d1, a1)];
    return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  };
  const solid = (b: Box2, za: number, zb: number): Shell | null => prism(rect(b[0], b[1], b[2], b[3]), za, zb);
  /** A side section of `f` in (d, z), extruded across `a0..a1`. */
  const section = (f: StairFlight, pts: readonly Pt[], a0: number, a1: number): Shell | null =>
    sideways(
      pts.map(([d, z]): Pt => [runCoordinate(f, d), z]),
      a0,
      a1,
      alongY(f.foot),
    );
  const flightBoxes: Box2[] = flights.map((f) => [f.at[0], f.at[1], f.at[0] + f.size.w, f.at[1] + f.size.h]);
  /** The landings the stair climbs over, each with the flight it follows. */
  const climbedLandings: Array<{ box: Box2; j: number }> = (stair.landings ?? []).flatMap((l, j) =>
    climbedAt(flights, l, j) ? [{ box: [l.at[0], l.at[1], l.at[0] + l.size.w, l.at[1] + l.size.h] as Box2, j }] : [],
  );
  const landingBoxes: Box2[] = climbedLandings.map((l) => l.box);
  /** The risers climbed before each flight. */
  const before: number[] = [];
  flights.reduce((k, f, i) => {
    before.push(k);
    const l = landingAfter(stair, i);
    return k + f.treads + 1 + (l ? landingSteps(l).length - 1 : 0);
  }, 0);
  /** The riser flight `j`'s tread tops out at beside the plan point `p`. */
  const riserAt = (j: number, p: Pt): number => {
    const f = flights[j] as StairFlight;
    const yRun = alongY(f.foot);
    const d = Math.abs((yRun ? p[1] : p[0]) - runCoordinate(f, 0));
    const t = Math.floor((d * f.treads) / (yRun ? f.size.h : f.size.w));
    return (before[j] as number) + Math.min(f.treads - 1, t) + 1;
  };
  /** Every newel's plan box and the height its foot stands at. */
  const newels: Array<{ box: Box2; foot: number }> = [];
  const landings: Array<{
    box: Box2;
    top: number;
    going: number;
    k: number;
    /** The side the stair is stepped off by, where it ends on this landing: kept clear. */
    exit?: Side;
    /** A winder landing's tapered treads (RM1.2g), each its ring and its top; absent on a level one. */
    steps?: Array<{ ring: Pt[]; top: number }>;
  }> = [];
  let climbed = 0;
  let base = z0;
  flights.forEach((f, i) => {
    const n = f.treads;
    const yRun = alongY(f.foot);
    const run = yRun ? f.size.h : f.size.w;
    const [lo, extent] = yRun ? [f.at[0], f.size.w] : [f.at[1], f.size.h];
    const width = Math.min(stair.width, extent);
    const c0 = lo + Math.round((extent - width) / 2);
    const c1 = c0 + width;
    const g = run / n / MM;
    const nos = D.nosing(g) * MM;
    nosings.push(nos / MM);
    const line = (t: number): number => Math.round((run * t) / n);
    const first = riserTop(climbed + 1);
    const head = riserTop(climbed + n + 1);
    const slope = (head - first) / run;
    /** The nosing line, through the tread tops' front edges: `first` at the foot, `head` at `run`. */
    const h = (d: number): number => first + slope * d;
    for (let t = 0; t < n; t++) {
      const top = riserTop(climbed + t + 1);
      keep(out.treads, solid(planBox(f, t === 0 ? 0 : line(t) - nos, line(t + 1), c0 + sw, c1 - sw), top - T, top));
    }
    // Its foot stands on what the flight starts from (the floor, or the landing): on a steep stair
    // (a riser over 208 mm, where `below` is held at 250 mm) the band alone would stop short of it.
    const band = clipToConvex(
      [
        [0, Math.min(Math.round(h(0) - below), base)],
        [run, Math.round(h(run) - below)],
        [run, Math.round(h(run) + above)],
        [0, Math.round(h(0) + above)],
      ],
      rect(0, z0, run, head).outer,
    );
    keep(out.stringers, band ? section(f, band.outer, c0, c0 + sw) : null);
    keep(out.stringers, band ? section(f, band.outer, c1 - sw, c1) : null);
    const edges: Array<{ side: Side; strip: [number, number]; past: number; cc: number }> = [
      { side: yRun ? "left" : "top", strip: [c0 - D.probe * MM, c0], past: c0 - D.probe * MM, cc: c0 + sw / 2 },
      { side: yRun ? "right" : "bottom", strip: [c1, c1 + D.probe * MM], past: c1 + D.probe * MM, cc: c1 - sw / 2 },
    ];
    // Along the run, `d` from the foot: the plan's run coordinate the other way round.
    const r0 = runCoordinate(f, 0);
    const dir = runCoordinate(f, 1) - r0;
    const dOf = (r: number): number => dir * (r - r0);
    for (const { side, strip, past: off, cc } of edges) {
      // The stretches of this edge that the stair's other flights or its landings lie past (a
      // dog-leg's two flights side by side, a flight beside a landing: RM8.6b n1) are taken out; each
      // stretch left is probed at its own middle, a wall closing it or nothing past it.
      const touching = (boxes: readonly Box2[]) =>
        boxes.filter(([a, b, c, d]) => {
          const [x0, x1] = yRun ? [a, c] : [b, d];
          const [y0, y1] = yRun ? [b, d] : [a, c];
          return (
            x0 < strip[1] && x1 > strip[0] && y1 > Math.min(r0, r0 + dir * run) && y0 < Math.max(r0, r0 + dir * run)
          );
        });
      const byFlight = touching(flightBoxes.filter((_, j) => j !== i)).length > 0;
      const covered = [...flightBoxes.filter((_, j) => j !== i), ...landingBoxes]
        .filter(([a, b, c, d]) => {
          const [x0, x1] = yRun ? [a, c] : [b, d];
          const [y0, y1] = yRun ? [b, d] : [a, c];
          return (
            x0 < strip[1] && x1 > strip[0] && y1 > Math.min(r0, r0 + dir * run) && y0 < Math.max(r0, r0 + dir * run)
          );
        })
        .map(([a, b, c, d]): [number, number] => {
          const [y0, y1] = yRun ? [b, d] : [a, c];
          const [da, db] = [dOf(y0), dOf(y1)].sort((x, y) => x - y) as [number, number];
          return [Math.max(0, da), Math.min(run, db)];
        });
      // A stretch shorter than the newel that would end its rail counts as covered (S1).
      const free = freeRuns(0, run, covered, np);
      const treadAt = (d: number): number => riserTop(climbed + Math.min(n, Math.floor((d * n) / run) + 1));
      const name = `flight ${i + 1}, ${side}`;
      const openAt = ([da, db]: readonly [number, number]): boolean => {
        const d = Math.round((da + db) / 2);
        return !solidAt(planAt(f, d, off), treadAt(d), name);
      };
      const bare: Array<[number, number]> = [];
      const open = free.flatMap((stretch): Array<[number, number]> => {
        if (openAt(stretch)) return [stretch];
        // A wall at its middle can end below the treads higher up, or before them (card RM9.471): each tread is asked
        // for the wall beside it, and the bare ones next to each other are a stretch. An opening is its wall here.
        const runs: Array<[number, number]> = [];
        for (let t = 0; t < n; t++) {
          const [da, db] = [Math.max(stretch[0], line(t)), Math.min(stretch[1], line(t + 1))];
          if (db <= da) continue;
          const d = Math.round((da + db) / 2);
          if (solidAt(planAt(f, d, off), riserTop(climbed + t + 1), name, "wall")) continue;
          const last = runs[runs.length - 1];
          if (last && last[1] === da) last[1] = db;
          else runs.push([da, db]);
        }
        const kept = runs.filter(([da, db]) => db - da >= np);
        pushAll(bare, kept);
        return kept;
      });
      // Beside the stair's other flights, each tread is asked for the one lying past its middle: a flight within
      // `drop` risers closes the edge, a lower one leaves it open, unless a wall stands on the line between the two
      // (an opening in it answers as one beside any other edge).
      // A landing of the stair lying past the edge is asked the same way (card RM9.577): where three flights run
      // side by side, the third passes the landing between the first two, a storey's worth lower. It stands at one
      // height, its highest step's on `winders`, so it closes the edge wherever any of it is within `drop` risers.
      const overFlight: Array<[number, number]> = [];
      const lowLandings = climbedLandings.filter(({ box, j }) => {
        const under = climbed + 1 - (before[j + 1] ?? Number.POSITIVE_INFINITY);
        return j !== i && j + 1 !== i && under >= D.drop && touching([box]).length > 0;
      });
      if (byFlight || lowLandings.length > 0) {
        const outward = off < cc ? -1 : 1;
        const edge = outward < 0 ? c0 : c1;
        const pieceBeside = (b: Box2) => {
          const [u0, u1, a0, a1] = yRun ? [b[1], b[3], b[0], b[2]] : [b[0], b[2], b[1], b[3]];
          const [da, db] = [dOf(u0), dOf(u1)].sort((x, y) => x - y) as [number, number];
          // Its near side, and a point just inside it.
          const near = outward < 0 ? Math.min(edge, a1) : Math.max(edge, a0);
          return { da, db, inside: near + outward, line: Math.round((edge + near) / 2) };
        };
        const beside: Array<ReturnType<typeof pieceBeside> & { j: number; landing?: number }> = [
          ...flightBoxes.flatMap((b, j) => (j === i || touching([b]).length === 0 ? [] : [{ j, ...pieceBeside(b) }])),
          ...lowLandings.map(({ box, j }) => ({ j, landing: before[j + 1] as number, ...pieceBeside(box) })),
        ];
        // Refused (the caller's allowance is spent): the edge is taken as closed, and the caller says so.
        const treads = beside.length > 0 && pay(n * beside.length) ? n : 0;
        for (let t = 0; t < treads; t++) {
          const [da, db] = [line(t), line(t + 1)];
          const d = Math.round((da + db) / 2);
          const own = climbed + t + 1;
          let below: number | undefined;
          let level = false;
          for (const b of beside) {
            // A tread whose middle is on the line where a flight meets a landing, at either end of it, is the
            // landing's.
            if (b.landing === undefined ? b.da >= d || b.db <= d : b.da > d || b.db < d) continue;
            const under = own - (b.landing ?? riserAt(b.j, planAt(f, d, b.inside)));
            if (Math.abs(under) < D.drop) level = true;
            else if (under > 0) below = b.line;
          }
          if (level || below === undefined || solidAt(planAt(f, d, below), riserTop(own), name)) continue;
          const last = overFlight[overFlight.length - 1];
          if (last && last[1] === da) last[1] = db;
          else overFlight.push([da, db]);
        }
      }
      const against =
        !railed(side) && overFlight.length > 0
          ? "omitted"
          : free.length === 0
            ? byFlight
              ? "flight"
              : "landing"
            : open.length === bare.length
              ? "wall"
              : railed(side)
                ? "open"
                : "omitted";
      const past = railed(side) && bare.length > 0 ? { past: bare } : {};
      const lower = railed(side) && overFlight.length > 0 ? { overFlight } : {};
      out.sides.push({ of: `flight ${i + 1}`, side, against, ...past, ...lower });
      if (!railed(side)) continue;
      const carried = overFlight.length > 0 ? joinRuns(open, overFlight, Math.max(np, Math.ceil(run / n / 2))) : open;
      const lean = Math.ceil((slope * bb) / 2) + MM;
      const ba = Math.round(cc - bb / 2);
      /**
       * This edge's railing with its line where it is, or (`within`) inside the flight's band; `left` counts what
       * still stands in the slab above.
       */
      const lineUp = (within: boolean) => {
        const inBand = (a: number, size: number, inset: number): number =>
          within ? Math.max(c0 + inset, Math.min(c1 - inset - size, a)) : a;
        const ra = inBand(Math.round(cc - railW / 2), railW, D.railInset * MM);
        const na = inBand(Math.round(cc - np / 2), np, D.newelInset * MM);
        let left = 0;
        const stretches = carried.map((stretch) => {
          const [da, db] = stretch;
          // Joined with what lies over a flight, a stretch is a new one: a wall can end it, or the flight below runs on.
          const walled = overFlight.length > 0 || bare.includes(stretch);
          // A newel centred on each end of the flight the stretch reaches: from the floor (or landing)
          // the flight starts on, and from its last tread at the head, to `newelAbove` over the
          // handrail there.
          const ends = (
            [
              [0, base],
              [run, riserTop(climbed + n)],
            ] as const
          )
            .filter(([d]) => d === da || d === db)
            .map(([d, za]) => {
              const zb = Math.round(h(d) + railH + D.newelAbove * MM);
              const boxAt = (at: number): Box2 => planBox(f, at - np / 2, at + np / 2, na, na + np);
              const inSlab = (at: number): boolean => over.some((s) => za < s.z1 && zb > s.z0 && inPlan(s, boxAt(at)));
              const reach = np / 2 + D.newelInset * MM;
              const onRun = Math.max(reach, Math.min(run - reach, d));
              const at = !inSlab(d) ? d : !inSlab(onRun) ? onRun : undefined;
              if (at === undefined) left++;
              return { d, at: at ?? d, box: boxAt(at ?? d), za, zb };
            });
          // An end part of the way along the flight has a newel too, wholly on its own stretch (card RM8.6c). Past the
          // stretch stands a wall, or the stair's other flight or a landing: where it can be a wall, inside the band.
          const nb = walled ? Math.max(c0 + D.newelInset * MM, Math.min(c1 - D.newelInset * MM - np, na)) : na;
          for (const [d, at] of [
            [da, da + np / 2],
            [db, db - np / 2],
          ] as const) {
            if (d === 0 || d === run) continue;
            const box = planBox(f, at - np / 2, at + np / 2, nb, nb + np);
            // `line` rounds, so a foot on the line between two treads is asked a micrometre up the flight from it.
            const za = Math.min(treadAt(at - np / 2 + 1), treadAt(at + np / 2 - 1));
            const zb = Math.round(h(at) + railH + D.newelAbove * MM);
            // On a stretch hardly longer than a newel the one already there ends the rail.
            if (ends.some((e) => Math.abs(e.at - at) < np)) continue;
            if (over.some((s) => za < s.z1 && zb > s.z0 && inPlan(s, box))) continue;
            ends.push({ d, at, box, za, zb });
          }
          // The handrail ends in the middle of its newel, wherever that stands, and where one newel is all a short
          // stretch has room for, at that one from either end.
          const to = (d: number): number =>
            (ends.find((e) => e.d === d) ?? ends.find((e) => Math.abs(e.at - d) < 1.5 * np))?.at ?? d;
          const [ea, eb] = [to(da), to(db)];
          // Only the run over which the sloping rail is as high as the slab counts.
          if (
            over.some((s) => {
              const d0 = Math.max(ea, Math.floor((s.z0 - railH - first) / slope));
              const d1 = Math.min(eb, Math.ceil((s.z1 - railH + railW - first) / slope));
              return d1 > d0 && inPlan(s, planBox(f, d0, d1, ra, ra + railW));
            })
          )
            left++;
          return { da, db, ea, eb, ends };
        });
        return { ra, left, stretches };
      };
      const centred = lineUp(false);
      const within = centred.left > 0 ? lineUp(true) : centred;
      const { ra, stretches } = within.left < centred.left ? within : centred;
      for (const { da, db, ea, eb, ends } of stretches) {
        // From a newel to the same one there is no rail to build.
        if (eb > ea)
          keep(
            out.rails,
            section(
              f,
              [
                [ea, Math.round(h(ea) + railH - railW)],
                [eb, Math.round(h(eb) + railH - railW)],
                [eb, Math.round(h(eb) + railH)],
                [ea, Math.round(h(ea) + railH)],
              ],
              ra,
              ra + railW,
            ),
          );
        // A baluster under the middle of each tread along the stretch: its foot inside the
        // stringer's sloping top, its head inside the rail's sloping underside (`lean` covers the
        // slope across its width).
        for (let t = 0; t < n; t++) {
          const dm = Math.round((line(t) + line(t + 1)) / 2);
          if (eb <= ea || dm - bb / 2 < da || dm + bb / 2 > db) continue;
          // Nor in a newel that ends the stretch at that tread.
          if (ends.some((e) => e.d !== 0 && e.d !== run && Math.abs(e.at - dm) < (np + bb) / 2)) continue;
          keep(
            out.rails,
            solid(
              planBox(f, dm - bb / 2, dm + bb / 2, ba, ba + bb),
              Math.round(h(dm) + above) - lean,
              Math.round(h(dm) + railH - railW) + lean,
            ),
          );
        }
        for (const { box, za, zb } of ends) {
          keep(out.rails, solid(box, za, zb));
          newels.push({ box, foot: za });
        }
      }
    }
    climbed += n + 1;
    const landing = landingAfter(stair, i);
    if (landing) {
      const exit = landing.exit ? { exit: landing.exit } : {};
      const top = riserTop(climbed);
      base = top;
      const box: Box2 = [landing.at[0], landing.at[1], landing.at[0] + landing.size.w, landing.at[1] + landing.size.h];
      if (landing.winders?.length) {
        const depth = winderSlabDepth(rise, R, below);
        const steps = landing.winders.map((ring, j) => ({ ring, top: riserTop(climbed + j) }));
        for (const st of steps) keep(out.treads, prism({ outer: st.ring }, Math.max(z0, st.top - depth), st.top));
        climbed += steps.length - 1;
        base = riserTop(climbed);
        landings.push({ box, top, going: Math.round(g * MM), k: i + 1, steps, ...exit });
      } else {
        keep(out.treads, solid(box, Math.max(z0, top - below), top));
        landings.push({ box, top, going: Math.round(g * MM), k: i + 1, ...exit });
      }
    }
  });
  // A landing's edges, once every newel stands. Along each edge, the stretches a flight arrives on or
  // leaves from (any flight whose rectangle touches the edge from outside: a dog-leg's two, side by
  // side) are taken out first (review M1 on PR #729: a single probe at the edge's middle missed
  // them); each stretch left is probed at its own middle, and an open one takes a level rail inside
  // the edge, stopping where a newel or an earlier rail already stands.
  const rails: Box2[] = [];
  for (const { box, top, going, k, steps, exit } of landings) {
    // A newel of a flight higher up, its foot over this landing's highest rail, holds nothing here (card RM9.559).
    const highest = (steps?.[steps.length - 1]?.top ?? top) + D.landingRailHeight * MM;
    const posted = newels.filter((n) => n.foot < highest).map((n) => n.box);
    const [x0, y0, x1, y1] = box;
    const p = D.probe * MM;
    /** The level rails along this landing's edges, built once all four are known: a step between two takes a post. */
    const laid: LandingRail[] = [];
    const edges: Array<{ side: Side; horizontal: boolean; at: number; out: 1 | -1 }> = [
      { side: "top", horizontal: true, at: y0, out: -1 },
      { side: "right", horizontal: false, at: x1, out: 1 },
      { side: "bottom", horizontal: true, at: y1, out: 1 },
      { side: "left", horizontal: false, at: x0, out: -1 },
    ];
    for (const { side, horizontal, at, out: dir } of edges) {
      // Where the stair ends here, that edge is its head, open as a last flight's is.
      if (side === exit) continue;
      /**
       * The pieces of `[q0, q1]` along this edge, each with the top it stands over: the whole of it
       * over a level landing; over a winder landing (RM1.2g) the stretch of each tapered tread that
       * meets the edge, so its rail steps up with the treads.
       */
      const piecesAlong = (q0: number, q1: number): Array<[number, number, number]> => {
        if (!steps) return [[q0, q1, top]];
        const pieces: Array<[number, number, number]> = [];
        for (const st of steps) {
          // The tread's vertices on the edge's line (within a micrometre of the landing's own edge).
          const on = st.ring
            .filter((p) => Math.abs((horizontal ? p[1] : p[0]) - at) <= 1)
            .map((p) => (horizontal ? p[0] : p[1]));
          if (on.length < 2) continue;
          const [p0, p1] = [Math.max(q0, minOf(on)), Math.min(q1, maxOf(on))];
          if (p1 > p0) pieces.push([p0, p1, st.top]);
        }
        return pieces.sort((a, b) => a[0] - b[0]);
      };
      const [a0, a1] = horizontal ? [x0, x1] : [y0, y1];
      // The strip `p` deep outside the edge, and the flights that overlap it.
      const [s0, s1] = dir > 0 ? [at, at + p] : [at - p, at];
      const flightRuns = flightBoxes
        .filter(([fa, fb, fc, fd]) =>
          horizontal ? fb < s1 && fd > s0 && fa < a1 && fc > a0 : fa < s1 && fc > s0 && fb < a1 && fd > a0,
        )
        .map(([fa, fb, fc, fd]): [number, number] => (horizontal ? [fa, fc] : [fb, fd]));
      const free = freeRuns(a0, a1, flightRuns, np);
      const openAt = ([r0, r1, over]: readonly [number, number, number]): boolean => {
        const m = Math.round((r0 + r1) / 2);
        return !solidAt(horizontal ? [m, at + dir * p] : [at + dir * p, m], over, `landing ${k}, ${side}`);
      };
      // Beside a winder landing each tread is asked at its own top; the open ones next to each other are one stretch.
      const open = free.flatMap(([r0, r1]): Array<[number, number]> => {
        const parts = piecesAlong(r0, r1);
        const bare = parts.filter(openAt);
        if (bare.length === parts.length) return [[r0, r1]];
        const runs: Array<[number, number]> = [];
        for (const [q0, q1] of bare) {
          const last = runs[runs.length - 1];
          if (last && q0 - last[1] <= 1) last[1] = q1;
          else runs.push([q0, q1]);
        }
        return runs;
      });
      const sideAt = out.sides.length;
      out.sides.push({
        of: `landing ${k}`,
        side,
        against: free.length === 0 ? "flight" : open.length === 0 ? "wall" : railed(side) ? "open" : "omitted",
      });
      if (!railed(side)) continue;
      let built = false;
      const across: [number, number] =
        side === "top"
          ? [y0, y0 + railW]
          : side === "bottom"
            ? [y1 - railW, y1]
            : side === "left"
              ? [x0, x0 + railW]
              : [x1 - railW, x1];
      for (const [r0, r1] of open) {
        // What a newel or an earlier rail already holds along this edge's rail band.
        const held = [...posted, ...rails]
          .filter((b) => (horizontal ? b[1] < across[1] && b[3] > across[0] : b[0] < across[1] && b[2] > across[0]))
          .map((b): [number, number] => (horizontal ? [b[0], b[2]] : [b[1], b[3]]));
        for (const [f0, f1] of freeRuns(r0, r1, held, np))
          for (const [p0, p1, under] of piecesAlong(f0, f1)) {
            // A newel moved in from the slab above leaves its inset between it and the rail beside its flight: the
            // rail goes on to it.
            const inset = D.newelInset * MM;
            const q0 = held.find(([, v]) => v < p0 && p0 - v <= inset)?.[1] ?? p0;
            const q1 = held.find(([u]) => u > p1 && u - p1 <= inset)?.[0] ?? p1;
            // One the slab moved off the landing stands past the corner, its inset away both ways: the rail goes on
            // behind it to its middle, and out to its face.
            const end = [q0, q1] as [number, number];
            const band = [...across] as [number, number];
            for (const n of posted) {
              const [u, v, w0, w1] = horizontal ? [n[0], n[2], n[1], n[3]] : [n[1], n[3], n[0], n[2]];
              const past = w0 > across[1] && w0 - across[1] <= inset;
              if (!past && !(w1 < across[0] && across[0] - w1 <= inset)) continue;
              const at = v < q0 && q0 - v <= inset ? 0 : u > q1 && u - q1 <= inset ? 1 : undefined;
              if (at === undefined) continue;
              end[at] = Math.round((u + v) / 2);
              if (past) band[1] = w0;
              else band[0] = w1;
            }
            const b: Box2 = horizontal ? [end[0], band[0], end[1], band[1]] : [band[0], end[0], band[1], end[1]];
            laid.push({ box: [...b], horizontal, across, q0, q1, under });
            rails.push(b);
            built = true;
          }
      }
      // Open, but every open stretch already held by a flight's newels (RM8.6b n4): nothing built.
      if (open.length > 0 && !built) (out.sides[sideAt] as StairSide).against = "newel";
    }
    const posts = steps ? railPosts(laid, railW) : [];
    for (const { box: b, horizontal, across, q0, q1, under } of laid) {
      const railTop = under + D.landingRailHeight * MM;
      if (b[2] > b[0] && b[3] > b[1]) keep(out.rails, solid(b, railTop - railW, railTop));
      const len = q1 - q0;
      const count = Math.max(1, Math.min(64, Math.floor(len / going)));
      const mid = Math.round((across[0] + across[1] - bb) / 2);
      for (let j = 0; j < count; j++) {
        const c = Math.round(q0 + (len * (2 * j + 1)) / (2 * count) - bb / 2);
        const bal: Box2 = horizontal ? [c, mid, c + bb, mid + bb] : [mid, c, mid + bb, c + bb];
        // Under a post that goes down past this rail, a baluster ends in the post's foot.
        const foot = posts.find((q) => meets(q.box, bal))?.low ?? under;
        keep(out.rails, solid(bal, under, Math.min(under, foot) + D.landingRailHeight * MM - railW + MM));
      }
    }
    for (const { box: b, low, high } of posts)
      keep(out.rails, solid(b, low + D.landingRailHeight * MM - railW, high + D.landingRailHeight * MM));
  }
  return {
    treads: out.treads,
    stringers: out.stringers,
    rails: out.rails,
    risers: R,
    dropped: out.dropped,
    sides: out.sides,
    ...(slabUnread ? { slabUnread: true as const } : {}),
    dims: {
      tread: T / MM,
      nosing: nosings,
      stringer: { width: sw / MM, above: above / MM, below: below / MM },
      landing: below / MM,
      balustrade: {
        height: D.railHeight,
        rail: [D.rail, D.rail],
        baluster: bb / MM,
        newel: np / MM,
        newel_above: D.newelAbove,
        landing_height: D.landingRailHeight,
      },
    },
  };
}
