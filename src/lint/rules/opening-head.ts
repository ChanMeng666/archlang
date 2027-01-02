/**
 * An opening's head against the declared slopes over it (`RRoof.surfaces`, the sloped-ceilings design
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`):
 *
 *  - `W_OPENING_ABOVE_LINING` — the head stands above the room-side lining somewhere in the width.
 *  - `W_OPENING_ABOVE_ROOF` — the head stands above the outer roof plane somewhere in the width.
 *  - no finding, a coverage skip — part of the width no declared plane settles.
 *
 * The three are told apart and never folded: one opening can raise both warnings, and file a skip for
 * the part of its width neither could be read on.
 *
 * **Which plane governs.** The LINING is read on the room side: at each face of the host wall, the
 * ceiling patch standing over the floor just off that face (a lining stops at the bearing walls' inner
 * faces, so an exterior wall has one on its inner face only, a partition one on each). The ROOF is read
 * over the wall itself: the exterior plane above the wall's body at each face and along every edge of a plane
 * inside the thickness (a gutter there is lower than both faces), the lowest governing, because the opening is
 * cut through the whole thickness. Heights are mm above this storey's finished floor, as the head is.
 *
 * **Which head.** The one the statement WRITES (`_head`), before the host wall's height clamps it. A
 * default head is a drafting convention, not a known height, so an opening that writes none is silent. A door
 * on a stair landing writes its `head` from the landing, so the landing's height is added to it; that height is a
 * share of the storey's, so where the storey writes no `height` such a door is silent too.
 *
 * **Across the whole width.** A plane is straight along a straight wall, so the width is cut at both jambs,
 * at every patch edge, and wherever two heights cross; between two cuts nothing changes sides. Nothing is
 * sampled.
 *
 * **Whose plane it is.** Where two roofs stand over one place (a dormer on a main roof), nothing says which
 * owns it: a conflict is reported only when every one of them agrees, a drawn roof with no planes agreeing
 * with none. Nor does a roof prove anything alone where a wing meets it, the junction being undeclared: in an
 * opening between two rooms in the wall it bears on, or on the edge of its outline, and in a wall of the wing
 * itself, which only its eaves reach over. An `overhang` roof's own walls are the ring it follows and what
 * stands inside it. A `polygon` names no wall, so there the wing is a room that runs out from under the
 * declared outlines taken together, where that roof already has a whole room or wall ring under it; a room most of
 * which that roof covers is no wing but one with a bay, and its walls under the outlines are the roof's own. All are
 * coverage skips, never a guess. Two `polygon` roofs that share out the two rooms an opening joins leave nothing
 * undeclared: each side has its plane, and a head above both is a conflict.
 *
 * With no room drawn, a door in the wall of the block a roof stands on is judged under that roof, wherever it leads:
 * nothing drawn says that another part of the building begins there.
 *
 * **Where the junction is settled.** A wing the core joins to the main roof (`src/analyze/roof-valleys.ts`) is read
 * as the two leave each other: the main planes stop at the wing, and the ceiling between is the higher lining. An
 * opening in the wall the two rings share is then judged under them, though it joins two rooms, and so is one
 * inside the main ring where the wing's roof runs on over it.
 *
 * Under a wall dormer (`RRoof.dormers`) the planes and the lining over the opening are the dormer's, and the hint
 * names the dormer's clauses.
 *
 * **Under the roof of a storey below** ({@link underRoofsBelow}, RM9.290): a storey that declares no plane of its own
 * is read against the roofs carried up onto it (`src/analyze/carried-roof.ts`, the surface the clear-height facts read,
 * wings run in). One surface stands over each floor there, so one warning is raised for it: the lining where it is
 * declared above this floor, else the outer planes. A room is under the roofs that record gives it, and one that has
 * the roof on one face only is judged by it only where the opening's own room is on that face. What is not carried
 * (hips, a `polygon`, no written storey height, a roof outline over the room) is the `roof-not-carried` skip. On a
 * storey with planes of its own, an opening one of its own roofs stands over is read against those alone, and the
 * rest as if the storey had none (RM9.503).
 *
 * No fix is machine-applicable: lowering the head, moving the opening and raising the roof are all the
 * author's, and the first can leave a door too low to use. The hint quotes the highest whole head that clears
 * the warning, and offers a move or a raised clause only where that can help: nothing under a `flat` collar is
 * higher than the collar. Raising a wing far enough to part it from its main roof is said with what the main roof
 * needs ({@link mainRise}); a wing's lining that would clear the head if it met the main one, with what makes it
 * ({@link hintAtWings}).
 *
 * Work is charged to a step meter of the storey's own before it runs: a box test of every roof for each
 * opening, and the ring reads, crossings and cuts of only the roofs whose boxes meet it.
 */

import { followsWalls, followsWall } from "../../roof-support.js";
import { noteAnalysisSteps } from "../../analysis-steps.js";
import {
  type CarriedRoof,
  ceilingOver,
  dormered,
  layersDown,
  type Rising,
  risingRoofs,
  surfacesOver,
} from "../../analyze/carried-roof.js";
import { dormerOf, joinRoofs, type RoofMeeting, withDormers } from "../../analyze/roof-valleys.js";
import { pointInRoomBox } from "../../analyze.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { planeOf, zAt } from "../../geometry/roof-plane.js";
import { standingRoof } from "../../elements/standing-roof.js";
import { inDormer } from "../../elements/roof-dormer-exterior.js";
import { chargeSteps } from "../../expr.js";
import {
  clippedArea,
  distPointToSegment,
  pointInPolygon,
  polygonSignedArea2,
  RING_READS_PER_STEP,
  VERTEX_EPS,
} from "../../geometry/polygon.js";
import {
  arcCutJambs,
  distPointToWallSegment,
  hasClosingSegment,
  segmentDirAt,
  segmentLength,
  segmentsOfWall,
  type WallSegment,
} from "../../geometry.js";
import { roomRing } from "../../geometry/room-ring.js";
import type { ResolvedElement, ResolvedPlan, RRoof, RRoofDormer, RRoofSurface, RRoom } from "../../ir.js";
import type { LintContext, LintRule, RoofsAbove } from "../context.js";
import { drawStorey } from "../plan-steps.js";
import { meterStorey } from "../storey-steps.js";
import type { LintSkipReason } from "../coverage.js";
import { type Hosted, openingName } from "../element-phrases.js";
import { inLineRunOf } from "../in-line-run.js";
import { deficitMm, mm } from "../measure.js";
import { citeValues } from "../values-ref.js";
import { atDblDig, plainDigits } from "../../num-format.js";
import { raiseWords } from "./stair-under-roof.js";
import { maxOf, minOf, pushAll } from "../../many.js";

/** A stretch `u0..u1` of the width (mm from the first jamb) under one patch, with the height at each end. */
interface Run {
  u0: number;
  u1: number;
  z0: number;
  z1: number;
}

/** One roof over one face of the wall: over the wall's body, and over the floor just off the face. */
interface Over {
  /** The runs of each patch on its own, `body` being all of them. */
  patches: Run[][];
  body: Run[];
  off: Run[];
  lining: Run[];
}

/** One roof of the storey; `planes` is empty on an outline drawn without any. */
interface Cover {
  roof: RRoof;
  planes: { ring: Point[]; z: number[]; source?: string; datum?: RRoofSurface["datum"] }[];
  linings: { ring: Point[]; z: number[]; source?: string; datum?: RRoofSurface["datum"] }[];
  /**
   * The planes as the plan writes them, on a roof joined to another whose linings are not: beside the wall, what a
   * roof with no lining there leaves open is read off these.
   */
  written?: { ring: Point[]; z: number[] }[];
  /** The roofs this one's lining is joined to: over any floor of theirs only one of the two has a lining. */
  partners: ReadonlySet<RRoof>;
  /** What a roof with no {@link planes} covers, where that is not its own outline. */
  outline?: readonly (readonly Point[])[];
  /** The box of the outline and of every plane and lining: least x, least y, greatest x, greatest y. */
  box: Box;
  /** How many vertices its rings have, all together. */
  vertices: number;
}

type Box = readonly [number, number, number, number];

const boxOf = (ps: readonly Point[]): Box => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of ps) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return [x0, y0, x1, y1];
};

/** The roofs of `covers` whose boxes meet the box of `ps`, `by` mm larger. Charged before it runs. */
function near(covers: readonly Cover[], ps: readonly Point[], by: number): Cover[] {
  charge(4 * covers.length);
  const [x0, y0, x1, y1] = boxOf(ps);
  return covers.filter(({ box: b }) => b[0] <= x1 + by && x0 - by <= b[2] && b[1] <= y1 + by && y0 - by <= b[3]);
}

const charge = (reads: number): void => chargeSteps(Math.ceil(reads / RING_READS_PER_STEP));

/**
 * The stretches of the line from `p` along `d`, `w` long, that `ring` covers just off it on the `m` side.
 * A vertex ON the line counts as off the ring's side, so an edge lying along the wall's face covers the side
 * the ring is on and not the other. A height is read on the ring's own edges, never off a fitted plane.
 */
function runsOver(ring: readonly Point[], z: readonly number[], p: Point, d: Point, m: Point, w: number): Run[] {
  const off = ring.map((q) => {
    const s = (q.x - p.x) * m.x + (q.y - p.y) * m.y;
    return Math.abs(s) <= VERTEX_EPS ? 0 : s;
  });
  const along = ring.map((q) => (q.x - p.x) * d.x + (q.y - p.y) * d.y);
  const hits: { u: number; z: number }[] = [];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    if (off[i]! > 0 === off[j]! > 0) continue;
    const k = off[i]! / (off[i]! - off[j]!);
    hits.push({ u: along[i]! + k * (along[j]! - along[i]!), z: z[i]! + k * (z[j]! - z[i]!) });
  }
  hits.sort((a, b) => a.u - b.u);
  const out: Run[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) {
    const [a, b] = [hits[i]!, hits[i + 1]!];
    const u0 = Math.max(0, a.u);
    const u1 = Math.min(w, b.u);
    if (u1 - u0 <= VERTEX_EPS) continue;
    const at = (u: number): number => (a.z === b.z ? a.z : a.z + ((b.z - a.z) * (u - a.u)) / (b.u - a.u));
    out.push({ u0, u1, z0: at(u0), z1: at(u1) });
  }
  return out;
}

/**
 * The stretches of the wall's width over which an edge of `ring` lies inside its thickness, off both faces: where two
 * planes meet, or one ends, between the faces the heights are read at. `p` is the first jamb on the centreline. An
 * edge straight across the wall adds nothing, as its heights are between those at the faces.
 */
function edgesWithin(
  { ring, z }: { ring: readonly Point[]; z: readonly number[] },
  { p, d, n, half, w }: { p: Point; d: Point; n: Point; half: number; w: number },
): Run[] {
  const at = ring.map((q, i) => ({
    u: (q.x - p.x) * d.x + (q.y - p.y) * d.y,
    s: (q.x - p.x) * n.x + (q.y - p.y) * n.y,
    z: z[i]!,
  }));
  return at.flatMap((a, i): Run[] => {
    const b = at[(i + 1) % at.length]!;
    let [t0, t1] = [0, 1];
    for (const [from, by, least, most] of [
      [a.s, b.s - a.s, -half, half],
      [a.u, b.u - a.u, 0, w],
    ] as const) {
      if (Math.abs(by) <= VERTEX_EPS) {
        if (from < least || from > most) return [];
        continue;
      }
      const [k, l] = [(least - from) / by, (most - from) / by];
      t0 = Math.max(t0, Math.min(k, l));
      t1 = Math.min(t1, Math.max(k, l));
    }
    const [u0, u1] = [a.u + (b.u - a.u) * t0, a.u + (b.u - a.u) * t1];
    // On a face, it is the edge of what is read there already.
    const mid = a.s + ((b.s - a.s) * (t0 + t1)) / 2;
    if (t1 <= t0 || Math.abs(u1 - u0) <= VERTEX_EPS || half - Math.abs(mid) <= VERTEX_EPS) return [];
    const [z0, z1] = [a.z + (b.z - a.z) * t0, a.z + (b.z - a.z) * t1];
    return [u0 < u1 ? { u0, u1, z0, z1 } : { u0: u1, u1: u0, z0: z1, z1: z0 }];
  });
}

const heightIn = (r: Run, u: number): number =>
  r.z0 === r.z1 ? r.z0 : r.z0 + ((r.z1 - r.z0) * (u - r.u0)) / (r.u1 - r.u0);

/** Where the conflict with one kind of plane is, over the whole width. */
interface Conflict {
  /** The lowest governing height under the head, and where along the width it is. */
  z: number;
  u: number;
  /** How much of the width stands under a plane lower than the head. */
  width: number;
  /** The roof whose plane that is. */
  by: Cover;
  /** For a lining, the face of the wall it was read at: 0 on the side `n` points to, 1 on the other. */
  side: number;
  /** Every face the same roof is too low at: a gable's ridge can lie in the wall, one side of it over each face. */
  sides?: readonly number[];
}

/** What one opening's comparison found. */
interface Reading {
  lining: Conflict | null;
  roof: Conflict | null;
  /** Some of the width stands under no declared plane. */
  bare: boolean;
  /** Does no roof stand over any of the width? */
  clear: boolean;
  /** Some of the width stands under a plane lower than the head that another roof does not bear out. */
  unsure: boolean;
}

/**
 * `el`'s written `head` against every roof in `covers`. `p` is the first jamb on the host's centreline, `d` the
 * wall's direction, `n` its normal and `half` half its thickness. `joins` says a roof proves nothing alone
 * there; it is asked only of a roof lower than the head. Two ends whose heights differ by no more than `tie` are
 * level, and the first is quoted: a valley's rounded corners tilt a level run by less than a rounding error.
 */
function readHead(
  covers: readonly Cover[],
  joins: (c: Cover) => boolean,
  g: {
    p: Point;
    d: Point;
    n: Point;
    half: number;
    w: number;
    head: number;
    tie: number;
  },
): Reading {
  const { p, d, n, half, w, head, tie } = g;
  // Both faces: the outlines over the body and off the face, and the lining off it.
  charge(6 * covers.reduce((t, c) => t + c.vertices, 0));
  const faces = [1, -1].map((side) => {
    const m = { x: n.x * side, y: n.y * side };
    const inward = { x: -m.x, y: -m.y };
    const q = { x: p.x + m.x * half, y: p.y + m.y * half };
    return covers.map((c): Over => {
      // An outline with no planes is there, at no height.
      const outline =
        c.planes.length > 0
          ? c.planes
          : (c.outline ?? [c.roof.ring]).map((ring) => ({ ring, z: ring.map(() => Number.NaN) }));
      const patches = outline.map((s) => runsOver(s.ring, s.z, q, d, inward, w));
      return {
        patches,
        body: patches.flat(),
        off: (c.written ?? outline).flatMap((s) => runsOver(s.ring, s.z, q, d, m, w)),
        lining: c.linings.flatMap((s) => runsOver(s.ring, s.z, q, d, m, w)),
      };
    });
  });
  // A patch over the same stretches of both faces has no edge along the wall between them, and is not read again.
  const alike = (a: readonly Run[], b: readonly Run[]): boolean =>
    a.length === b.length &&
    a.every((x, i) => Math.abs(x.u0 - b[i]!.u0) <= VERTEX_EPS && Math.abs(x.u1 - b[i]!.u1) <= VERTEX_EPS);
  const seams = covers.map((c, k) => {
    const split = c.planes.filter((_, i) => !alike(faces[0]![k]!.patches[i]!, faces[1]![k]!.patches[i]!));
    if (split.length > 0) charge(2 * split.reduce((t, s) => t + s.ring.length, 0));
    return split.flatMap((s) => edgesWithin(s, g));
  });
  const runs = [...faces.flatMap((f) => f.flatMap((o) => [...o.body, ...o.off, ...o.lining])), ...seams.flat()];
  // The cuts: every end, and every place two heights, or a height and the head, cross. At most one cut per
  // pair. Between two cuts every run is looked up, each roof's six lists are read (`covers`, which holds
  // only the roofs near the opening) and the heights there are compared. Charged before either list is built.
  const most = 2 + 2 * runs.length + (runs.length * (runs.length + 1)) / 2;
  charge(most * (4 * runs.length + 6 * covers.length + Math.ceil(Math.log2(most + 1))));
  const cuts = [0, w, ...runs.flatMap((r) => [r.u0, r.u1])];
  const level: Run = { u0: 0, u1: w, z0: head, z1: head };
  runs.forEach((a, i) => {
    for (const b of [level, ...runs.slice(i + 1)]) {
      const [lo, hi] = [Math.max(a.u0, b.u0), Math.min(a.u1, b.u1)];
      if (hi - lo <= VERTEX_EPS) continue;
      const [l, h] = [heightIn(a, lo) - heightIn(b, lo), heightIn(a, hi) - heightIn(b, hi)];
      if (l < 0 !== h < 0 && l !== h) cuts.push(lo + ((hi - lo) * l) / (l - h));
    }
  });
  cuts.sort((a, b) => a - b);

  const out: Reading = { lining: null, roof: null, bare: false, clear: true, unsure: false };
  const over = (rs: readonly Run[], u: number): Run | undefined => rs.find((r) => r.u0 < u && u < r.u1);
  /**
   * One stretch judged against one kind of plane: `owners` are the roofs there, each with the planes of this
   * kind it declares there. Adds to `into`, or marks the reading unsure.
   */
  const judge = (
    lo: number,
    hi: number,
    owners: { by: Cover; planes: Run[] }[],
    into: Conflict | null,
    side = 0,
  ): Conflict | null => {
    const u = (lo + hi) / 2;
    const under = (o: { planes: Run[] }, v: number): number => minOf(o.planes.map((r) => heightIn(r, v)));
    const breaks = owners.filter((o) => head - under(o, u) > VERTEX_EPS);
    if (breaks.length === 0) return into;
    if (breaks.length < owners.length || owners.every((o) => joins(o.by))) {
      out.unsure = true;
      return into;
    }
    // Every roof there is lower than the head; the highest of them is what must still be cleared.
    const at = (v: number): number => maxOf(owners.map((o) => under(o, v)));
    const [zl, zh] = [at(lo), at(hi)];
    const low = zl <= zh + tie ? { z: zl, u: lo } : { z: zh, u: hi };
    const width = (into?.width ?? 0) + hi - lo;
    const by = owners.find((o) => under(o, low.u) === low.z)!.by;
    return into && into.z <= low.z ? { ...into, width } : { ...low, width, by, side };
  };
  const known = (rs: Run[]): Run[] => rs.filter((r) => !Number.isNaN(r.z0));
  const linings: (Conflict | null)[] = [null, null];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [lo, hi] = [cuts[i]!, cuts[i + 1]!];
    if (hi - lo <= VERTEX_EPS) continue;
    const u = (lo + hi) / 2;
    const here = faces.map((f) =>
      f.map((o) => ({ body: over(o.body, u), off: over(o.off, u), lining: over(o.lining, u) })),
    );
    const lined = here.map((f) => f.some((o) => o.lining));
    here.forEach((f, side) => {
      if (!lined[side]) return;
      const has = f.flatMap((o, c) => (o.lining ? [covers[c]!] : []));
      const owners = f.flatMap((o, c) => {
        const by = covers[c]!;
        if (!o.lining && (!o.off || has.some((h) => h.partners.has(by.roof)))) return [];
        return [{ by, planes: o.lining ? [o.lining] : [] }];
      });
      linings[side] = judge(lo, hi, owners, linings[side]!, side);
    });
    // Over the wall's body, or over the room beside it.
    const owners = covers.flatMap((by, c) => {
      const bodies = [...here.flatMap((f) => f[c]!.body ?? []), ...seams[c]!.filter((r) => r.u0 < u && u < r.u1)];
      return bodies.length > 0 || here.some((f, side) => lined[side] && f[c]!.off)
        ? [{ by, planes: known(bodies) }]
        : [];
    });
    if (owners.length > 0 || lined.includes(true)) out.clear = false;
    out.roof = judge(lo, hi, owners, out.roof);
    if (!lined.includes(true) && owners.every((o) => o.planes.length === 0)) out.bare = true;
  }
  const [a, b] = linings as [Conflict | null, Conflict | null];
  out.lining = a && b ? (b.z < a.z ? b : a) : (a ?? b);
  if (a && b && a.by === b.by) out.lining!.sides = [0, 1];
  // An outer plane is read over the wall's body, from both its faces.
  if (out.roof) out.roof.sides = [0, 1];
  return out;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** What {@link compareHeads} found, as keys of an opening's place among the elements and its verdict there. */
interface Verdicts {
  found: Set<string>;
  /** The lining warnings a wing whose lining does not join the one read could clear ({@link lowered}). */
  apart: { warning: Diagnostic; at: number; meetings: RoofMeeting[] }[];
}

/** An opening whose written head can be compared, in its host wall. */
interface Placed {
  host: WallSegment;
  w: number;
  head: number;
  /** The first jamb and the centre on the host's centreline, its direction and its normal. */
  p: Point;
  centre: Point;
  d: Point;
  n: Point;
  /** A point off each face, half again the wall's thickness from the centreline, and the room there. */
  probes: Point[];
  beside: (RRoom | undefined)[];
}

/** Where `e` stands and the head it writes; undefined for one that writes none, or has no wall to be read on. */
function placedOf(ctx: LintContext, e: LintContext["ir"]["elements"][number]): Placed | undefined {
  if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") return undefined;
  const el = e as Hosted;
  const { host, width: w, _head: own } = el;
  // A landing's height is a share of the storey's: a convention too where the storey writes none.
  const head =
    own === undefined || ((onLanding(el) ?? 0) > 0 && !ctx.ir._heightWritten) ? undefined : own + standsAt(el);
  if (head === undefined || !host || !(w > 0)) return undefined;
  // Off every wall: its host is only the nearest one, and it has a warning of its own.
  if (distPointToWallSegment(el.at, host) > half(host) + Math.max(host.thickness, 1)) return undefined;
  // The rooms on its two faces: whom a skip is about, and whether it joins two of them.
  charge(2 * ctx.rooms.length);
  if (segmentLength(host) === 0) return undefined;
  // The curved-host skip belongs to the rooms across the local normal, even on a major arc.
  const d = segmentDirAt(host, el.at);
  const n = { x: -d.y, y: d.x };
  const along = (el.at.x - host.a.x) * d.x + (el.at.y - host.a.y) * d.y;
  const centre = host.arc ? el.at : { x: host.a.x + d.x * along, y: host.a.y + d.y * along };
  const h = half(host);
  const probes = [1, -1].map((s) => ({ x: centre.x + n.x * 3 * h * s, y: centre.y + n.y * 3 * h * s }));
  const beside = probes.map((q) => ctx.rooms.find((r) => pointInRoomBox(q, ctx.roomRects.get(r.id)!)));
  const p = { x: centre.x - (d.x * w) / 2, y: centre.y - (d.y * w) / 2 };
  return { host, w, head, p, centre, d, n, probes, beside };
}

/** Files `reason` for each of `rooms`, or for the storey with none. */
function skipFor(ctx: LintContext, rooms: readonly RRoom[], reason: LintSkipReason): void {
  if (rooms.length === 0) ctx.skip(reason);
  for (const r of rooms) ctx.skip(reason, r);
}

/** The openings no roof of their own storey stands over, with the rooms beside each. */
type BareOpenings = Map<ResolvedElement, readonly RRoom[]>;

/** The storey's openings, each written head compared, warnings onto `out` as they are found. An opening no roof of
 *  the storey stands over goes into `bare`, where there is a storey below: a roof of it may still stand there. */
function compareHeads(ctx: LintContext, out: Diagnostic[], verdicts: Verdicts, bare: BareOpenings): void {
  const { elements } = ctx.ir;
  charge(elements.length);
  const joinedRoofs = joinRoofs(elements.filter(standingRoof), ctx.ir.walls);
  const tie = joinedRoofs.meetings.length > 0 ? VERTEX_EPS : 0;
  const apart = joinedRoofs.meetings.filter((m) => !m.lining);
  // Whether two roofs meet is read off their own planes, whatever dormer stands between them.
  const declared = joinedRoofs.meetings.map((m) => {
    const valleys = joinedRoofs.whole.get(m);
    return valleys ? { ...m, valleys } : m;
  });
  const covers = elements.flatMap((roof): Cover[] => {
    if (!standingRoof(roof) || roof.ring.length < 3) return [];
    const of = (kind: "roof" | "ceiling") =>
      (joinedRoofs.surfaces.get(roof) ?? roof.surfaces ?? []).filter((s) => s.kind === kind);
    const [planes, linings] = [of("roof"), of("ceiling")];
    charge(joinedRoofs.meetings.length);
    const mine = joinedRoofs.meetings.filter((m) => m.main === roof || m.wing === roof);
    const partners = new Set(mine.flatMap((m) => (m.lining ? [m.main === roof ? m.wing : m.main] : [])));
    const written =
      mine.length > partners.size
        ? { written: (roof.dormers ? withDormers(roof) : roof.surfaces!).filter((s) => s.kind === "roof") }
        : undefined;
    const rings = [...planes, ...linings, ...(written?.written ?? [])];
    const vertices = roof.ring.length + rings.reduce((k, s) => k + s.ring.length, 0);
    charge(vertices);
    const reach = mine.length > 0 ? [...roof.ring, ...rings.flatMap((s) => s.ring)] : roof.ring;
    return [{ roof, planes, linings, partners, ...written, box: boxOf(reach), vertices }];
  });
  const planed = covers.filter((c) => c.planes.length > 0);
  const top = (of: (c: Cover) => Cover["linings"]): number =>
    covers.reduce((t, c) => of(c).reduce((u, s) => s.z.reduce((v, z) => Math.max(v, z), u), t), 0);
  const peaks = { lining: top((c) => c.linings), roof: top((c) => c.planes) };
  // Once per roof and room, however many openings the room has.
  const mostly = new Map<Cover, Map<RRoom, boolean>>();
  const fills = (c: Cover, room: RRoom): boolean => {
    const rows = mostly.get(c) ?? new Map<RRoom, boolean>();
    mostly.set(c, rows);
    const known = rows.get(room) ?? mostlyUnder(c, roomRing(room));
    rows.set(room, known);
    return known;
  };
  for (const [at, e] of elements.entries()) {
    const place = placedOf(ctx, e);
    if (!place) continue;
    const el = e as Hosted;
    const { host, w, head, p, centre, d, n, probes } = place;
    const h = half(host);
    const rooms = place.beside.flatMap((r) => r ?? []);
    const skip = (reason: LintSkipReason): void => skipFor(ctx, rooms, reason);
    if (host.arc) {
      skip("curved-opening-host");
      continue;
    }
    const joined = new Map<Cover, boolean>();
    const joins = (c: Cover): boolean => {
      const known = joined.get(c) ?? meets(c);
      joined.set(c, known);
      return known;
    };
    const meets = (c: Cover): boolean => {
      const { ring } = c.roof;
      charge(2 * ring.length);
      const [a, b] = probes.map((q) => pointInPolygon(q.x, q.y, ring));
      if (settled(c.roof)) return false;
      if (rooms.length > 1 && (followsWall(c.roof, host.wallId) || (a !== b && !shared(c, probes[a ? 1 : 0]!))))
        return true;
      return !followsWalls(c.roof) ? elsewhere(ctx, c, planed, rooms, host, fills) : outside(ctx, centre, c.roof, host);
    };
    /**
     * Does another roof that names no wall declare planes over `q`, the side of the opening `c` leaves open, and over
     * the wall along the whole width? One that only comes up to the wall is not compared there, so it settles nothing.
     */
    const shared = (c: Cover, q: Point): boolean => {
      if (followsWalls(c.roof)) return false;
      const others = near(planed, [q], 0).filter((o) => o !== c && !followsWalls(o.roof));
      charge(3 * others.reduce((t, o) => t + o.roof.ring.length, 0));
      return others.some(({ roof: { ring } }) => {
        if (!pointInPolygon(q.x, q.y, ring)) return false;
        const level = ring.map(() => 0);
        return [1, -1].some((s) => {
          const face = { x: p.x + n.x * h * s, y: p.y + n.y * h * s };
          const over = runsOver(ring, level, face, d, { x: -n.x * s, y: -n.y * s }, w);
          return over.some((r) => r.u0 <= VERTEX_EPS && w - r.u1 <= VERTEX_EPS);
        });
      });
    };
    const ends = [p, { x: p.x + d.x * w, y: p.y + d.y * w }];
    /**
     * Is what stands over the opening settled by a meeting of `roof`: the whole of it in the wall the two rings
     * share, or inside the main roof's ring, where the wing's roof runs on over the main one's rooms?
     */
    const settled = (roof: RRoof): boolean => meetingOf(roof) !== undefined;
    const meetingOf = (roof: RRoof): RoofMeeting | undefined => {
      charge(4 * joinedRoofs.meetings.length);
      return joinedRoofs.meetings.find((m) => {
        if (m.main !== roof && m.wing !== roof) return false;
        if (m.walls.some(([s, t]) => ends.every((q) => distPointToSegment(q, s, t) <= half(host)))) return true;
        if (followsWall(m.main, host.wallId) || followsWall(m.wing, host.wallId)) return false;
        charge(ctx.ir.walls.length);
        const ring = m.main._wallRing?.points ?? ctx.ir.walls.find((v) => v.id === m.main._follows)!.points;
        charge(4 * ring.length * 4);
        return [...ends, ...probes].every((q) => pointInPolygon(q.x, q.y, ring));
      });
    };
    const close = near(covers, ends, host.thickness);
    const r = readHead(close, joins, { p, d, n, half: h, w, head, tie });
    if (r.clear && ctx.building.underRoofs && !close.some((c) => overBeside(c, place))) {
      bare.set(e, rooms);
      continue;
    }
    /** Is the wing drawn as its own roof already, there: the opening is in a shared wall, or the wing's roof is over it? */
    const drawn = (c: Conflict, met: RoofMeeting | undefined): boolean =>
      met !== undefined &&
      joinedRoofs.meetings.some((m) => {
        if (m.main !== c.by.roof && m.wing !== c.by.roof) return false;
        if (m.walls.some(([s, t]) => ends.every((q) => distPointToSegment(q, s, t) <= half(host)))) return true;
        const over = joinedRoofs.surfaces.get(m.wing) ?? [];
        charge(16 * over.reduce((k, s) => k + s.ring.length, 0));
        return over.some((s) => [...ends, ...probes].some((q) => pointInPolygon(q.x, q.y, s.ring)));
      });
    if (r.lining) {
      const m = meetingOf(r.lining.by.roof);
      const main = m?.lining && m.wing === r.lining.by.roof ? m.main : undefined;
      const warning = report(ctx, peaks.lining, el, head, r.lining, "lining", p, d, n, drawn(r.lining, m), {
        main,
        meetings: declared,
      });
      out.push(warning);
      verdicts.found.add(`${at} lining`);
      charge(apart.length);
      const meetings = apart.filter((x) => x.main === r.lining!.by.roof);
      if (meetings.length > 0) verdicts.apart.push({ warning, at, meetings });
    }
    if (r.roof) {
      const over = drawn(r.roof, meetingOf(r.roof.by.roof));
      out.push(
        report(ctx, peaks.roof, el, head, r.roof, "roof", p, d, n, over, {
          meetings: declared,
        }),
      );
      verdicts.found.add(`${at} roof`);
    }
    if (r.bare) skip("no-roof-plane");
    if (r.unsure) {
      skip("roof-junction");
      verdicts.found.add(`${at} unsure`);
    }
  }
}

const half = (s: WallSegment): number => s.thickness / 2;

/** Does the outline of `c` cover any of the floor along the opening, on a side with a room (on either, with none)? A
 *  roof drawn to the wall's inner face stands over that room, though not over the wall. */
function overBeside({ roof: { ring } }: Cover, { host, p, d, n, w, beside }: Placed): boolean {
  charge(2 * ring.length);
  const level = ring.map(() => 0);
  const h = half(host);
  return [1, -1].some((s, i) => {
    if (!beside[i] && beside.some((r) => r)) return false;
    const face = { x: p.x + n.x * h * s, y: p.y + n.y * h * s };
    return runsOver(ring, level, face, d, { x: n.x * s, y: n.y * s }, w).length > 0;
  });
}

/** Is `p`, on a wall that is not the ring `id` a roof follows, off that ring's floor and off its walls? */
function outside(ctx: LintContext, p: Point, roof: RRoof, host: WallSegment): boolean {
  if (followsWall(roof, host.wallId)) return false;
  if (roof._wallRing) {
    const { points, ids } = roof._wallRing;
    charge(ids.length + ctx.ir.walls.length + 4 * points.length);
    const set = new Set(ids);
    return (
      !pointInPolygon(p.x, p.y, points) &&
      ctx.ir.walls.every(
        (w) => !set.has(w.id) || segmentsOfWall(w).every((s) => distPointToWallSegment(p, s) > half(s) + VERTEX_EPS),
      )
    );
  }
  const id = roof._follows;
  charge(ctx.ir.walls.length);
  const ring = ctx.ir.walls.find((w) => w.id === id);
  if (!ring) return true;
  charge(4 * ring.points.length);
  return (
    !pointInPolygon(p.x, p.y, ring.points) &&
    segmentsOfWall(ring).every((s) => distPointToWallSegment(p, s) > half(s) + VERTEX_EPS)
  );
}

/**
 * Is the whole length of every edge of the ring `ps` under the outlines of `covers` taken together? Each end of a
 * link between two blocks can be under another block's eaves with its middle under neither, and two half roofs
 * that abut cover a room neither covers alone. `tol` lets an outline drawn to a wall's inner face pass.
 */
function beneath(covers: readonly Cover[], ps: readonly Point[], tol: number): boolean {
  const roofs = near(covers, ps, tol);
  const reads = roofs.reduce((t, c) => t + c.roof.ring.length, 0);
  return ps.every((a, i) => {
    const b = ps[(i + 1) % ps.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= VERTEX_EPS) return true;
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const n = { x: -d.y, y: d.x };
    // The stretches inside each outline, and those beside each of its edges: at most two an edge, then sorted.
    charge(reads * (2 + Math.ceil(Math.log2(2 * reads + 1))));
    const runs = roofs.flatMap(({ roof: { ring } }) => [
      ...runsOver(
        ring,
        ring.map(() => 0),
        a,
        d,
        n,
        len,
      ).map((r): [number, number] => [r.u0, r.u1]),
      ...ring.flatMap((q, k) => beside(q, ring[(k + 1) % ring.length]!, a, d, len, tol)),
    ]);
    runs.sort((x, y) => x[0] - y[0]);
    let reached = 0;
    for (const [u0, u1] of runs) {
      if (u0 > reached + VERTEX_EPS) return false;
      reached = Math.max(reached, u1);
    }
    return reached >= len - VERTEX_EPS;
  });
}

/** The stretch of the line from `p` along `d`, `w` long, within `tol` of the edge `a`-`b`, carried on by `tol` at each end. */
function beside(a: Point, b: Point, p: Point, d: Point, w: number, tol: number): [number, number][] {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l === 0) return [];
  const e = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  const q = { x: p.x - a.x, y: p.y - a.y };
  let [lo, hi] = [0, w];
  // Along the edge, then across it: `at` at the line's start, and `by` more for each mm along the line.
  for (const [at, by, least, most] of [
    [q.x * e.x + q.y * e.y, d.x * e.x + d.y * e.y, -tol, l + tol],
    [q.y * e.x - q.x * e.y, d.y * e.x - d.x * e.y, -tol, tol],
  ] as const) {
    if (Math.abs(by) * w <= VERTEX_EPS) {
      if (at < least - VERTEX_EPS || at > most + VERTEX_EPS) return [];
      continue;
    }
    const [u, v] = [(least - at) / by, (most - at) / by];
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
  }
  return hi > lo ? [[lo, hi]] : [];
}

/**
 * Does `c`, a roof that names no wall, belong to another part of the building than the opening? So it does
 * when it has a whole room or closed wall ring under it, and the opening's own `rooms` (or with none, its
 * wall) reach out from under the declared outlines. Not so for a room `c` covers more than half of, in a wall that
 * is under the outlines over its whole straight run: what reaches out there is a bay, on another wall.
 */
function elsewhere(
  ctx: LintContext,
  c: Cover,
  planed: readonly Cover[],
  rooms: readonly RRoom[],
  host: WallSegment,
  /** {@link mostlyUnder}, remembered. */
  fills: (c: Cover, room: RRoom) => boolean,
): boolean {
  const own = rooms.length > 0 ? rooms.map(roomRing) : [[host.a, host.b]];
  const tol = host.thickness;
  if (own.every((ps) => beneath(planed, ps, tol))) return false;
  if (rooms.length === 1 && fills(c, rooms[0]!)) {
    const { run } = inLineRunOf(ctx, host);
    if (beneath(planed, [run.a, run.b], tol)) return false;
  }
  charge(ctx.rooms.length + ctx.ir.walls.length);
  return (
    ctx.rooms.some((r) => beneath([c], roomRing(r), tol)) ||
    ctx.ir.walls.some((v) => hasClosingSegment(v) && beneath([c], v.points, tol))
  );
}

/**
 * Does `c`'s outline cover more than half of the ring `ps`? Said only of a convex outline. The shared area is the signed
 * sum, over the ring's edges, of what the outline shares with the triangle from the ring's first corner to that edge.
 * A convex outline stays convex under the three cuts and gains at most a corner at each, so the work is known
 * beforehand; the ring cut by the outline could gain corners at every cut.
 */
function mostlyUnder(c: Cover, ps: readonly Point[]): boolean {
  const { ring } = c.roof;
  charge(ring.length + ps.length);
  const turns = ring.map((a, i) => {
    const [b, e] = [ring[(i + 1) % ring.length]!, ring[(i + 2) % ring.length]!];
    return (b.x - a.x) * (e.y - b.y) - (b.y - a.y) * (e.x - b.x);
  });
  if (turns.some((t) => t > 0) && turns.some((t) => t < 0)) return false;
  charge(6 * ps.length * (ring.length + 3));
  let shared = 0;
  for (let i = 1; i + 1 < ps.length; i++) {
    const part = [ps[0]!, ps[i]!, ps[i + 1]!];
    const turn = polygonSignedArea2(part);
    if (turn !== 0) shared += Math.sign(turn) * clippedArea(ring, part);
  }
  // Exactly half is not more, whatever the sum rounds to.
  return 4 * Math.abs(shared) > Math.abs(polygonSignedArea2(ps)) * (1 + 1e-9);
}

/** A sloped plane carried on past its patch: the height it starts at, its rise over run, and how far up its slope a point lies. */
interface Slope {
  from: number;
  /** Nobody wrote {@link from}: it is the storey's height. */
  unwritten?: true;
  rise: number;
  run(q: Point): number;
}

const slopesOf = (patches: Cover["linings"]): Slope[] =>
  patches.flatMap((s) => {
    if (s.source === "flat" || !s.datum?.line) return [];
    const [a, b] = s.datum.line;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const off = (q: Point): number => ((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / l;
    // Any corner off the support line gives the rise.
    const i = s.z.reduce((m, z, k) => (z > s.z[m]! ? k : m), 0);
    const top = off(s.ring[i]!);
    const rise = (s.z[i]! - s.datum.z) / Math.abs(top);
    return [
      {
        from: s.datum.z,
        rise,
        run: (q) => off(q) * Math.sign(top),
        ...(s.source === "storey" ? { unwritten: true } : {}),
      },
    ];
  });

/**
 * A gable with one side's lining level at the collar: that side's `plane` and how far up it the inner wall `face` is, the
 * `other` side's plane and its lining, `side`, and the height of the `collar`.
 */
function levelSide(roof: RRoof): { plane: Slope; other: Slope; side: Slope; face: number; collar: number } | undefined {
  const declared = roof.surfaces!;
  // Two planes, one slope and the collar.
  if (declared.length !== 4) return undefined;
  const own = (kind: RRoofSurface["kind"]) => declared.filter((s) => s.kind === kind);
  const linings = own("ceiling");
  const [sides, planes] = [slopesOf(linings), slopesOf(own("roof"))];
  const flat = linings.find((s) => s.source === "flat");
  const start = linings.find((s) => s.source !== "flat")?.datum.line?.[0];
  if (!flat || !start || sides.length !== 1 || planes.length !== 2) return undefined;
  const [a, b] = [planes[0]!, planes[1]!];
  const [plane, other] = a.run(start) > b.run(start) ? [a, b] : [b, a];
  return { plane, other, side: sides[0]!, face: minOf(flat.ring.map(plane.run)), collar: flat.z[0]! };
}

/**
 * The slopes a cover's linings rise along. A gable's side whose `ceiling` is its `flat` has none of its own
 * (`up … ceiling 2240` under `flat 2240`): it is added as the slope that would start at the collar, along its
 * inner wall face, were the collar higher. It rises as its own roof plane does, or at a common `slope`, which
 * is the other side's: the resolved roof does not say which, so the lower is taken.
 *
 * The sides are counted on the roof as declared: where a wing meets a main roof, one side's lining is several patches.
 */
function liningSlopes(c: Pick<Cover, "linings" | "roof">): Slope[] {
  const slopes = slopesOf(c.linings);
  const level = levelSide(c.roof);
  if (!level) return slopes;
  const { plane, side, face, collar } = level;
  return [...slopes, { from: collar, rise: Math.min(plane.rise, side.rise), run: (q) => plane.run(q) - face }];
}

/**
 * How far above `roof`'s own planes its lining would come, with a `flat` at `to`: 0 where it stays under them. Each slope
 * is carried on to that height, and read against the plane that rises the same way over it. Only a lining whose `slope`
 * is steeper than the roof can come through. A gable's side level at the collar rises from it at the common `slope`, where
 * the other side's shows that there is one.
 */
function throughRoof(roof: RRoof, to: number): number {
  const surfaces = roof.surfaces ?? [];
  charge(8 * surfaces.length * surfaces.length + surfaces.reduce((t, s) => t + s.ring.length, 0));
  const planes = slopesOf(surfaces.filter((s) => s.kind === "roof"));
  const level = levelSide(roof);
  const steep = level && Math.abs(level.side.rise - level.other.rise) > 1e-9 ? level.side.rise : 0;
  const least =
    level && steep > 0
      ? Math.max(0, to - (level.plane.from + level.plane.rise * (level.face + (to - level.collar) / steep)))
      : 0;
  return surfaces.reduce((most, s) => {
    const start = s.datum.line?.[0];
    const [lining] = s.kind === "ceiling" && start ? slopesOf([s]) : [];
    if (!lining || !start || !(lining.rise > 0)) return most;
    const way = (r: Slope): Point => ({
      x: r.run({ x: start.x + 1, y: start.y }) - r.run(start),
      y: r.run({ x: start.x, y: start.y + 1 }) - r.run(start),
    });
    const e = way(lining);
    const over = planes.filter((r) => way(r).x * e.x + way(r).y * e.y > 1 - 1e-9);
    if (over.length === 0) return most;
    // Two of an L's sides can rise one way: the plane is the one whose support is the nearer.
    const plane = over.reduce((x, y) => (Math.abs(y.run(start)) < Math.abs(x.run(start)) ? y : x));
    const run = plane.run(start) + (to - lining.from) / lining.rise;
    return Math.max(most, to - (plane.from + plane.rise * run));
  }, least);
}

/**
 * How high a rising (mono-pitch) wing's lining, raised by `by`, stands where a slope of the main lining `mains` comes up
 * to it: the two meet only while the main one goes on rising that far. None for a wing whose lining is level that
 * way, as a gable's is, none for one that stops at a collar of its own, which is then its highest, and none against a
 * slope that never catches it up.
 */
function meetingHeights(wing: RRoof, mains: readonly RRoofSurface[], by: number): number[] {
  const own = (wing.surfaces ?? []).filter((s) => s.kind === "ceiling");
  const w = own.length === 1 && own[0]!.source !== "flat" ? planeOf(own[0]!) : undefined;
  if (!w) return [];
  charge(8 * mains.length);
  return mains.flatMap((s) => {
    const m = s.source === "flat" ? undefined : planeOf(s);
    if (!m) return [];
    const steep = Math.hypot(m.gx, m.gy);
    const e = { x: m.gx / steep, y: m.gy / steep };
    const rise = w.gx * e.x + w.gy * e.y;
    if (!(rise > 1e-9 && steep - rise > 1e-9)) return [];
    // From a corner of the main slope, along its rise, to where the two are level.
    const p = s.ring[0]!;
    return [zAt(m, p) + (steep * (zAt(w, p) + by - zAt(m, p))) / (steep - rise)];
  });
}

/**
 * How much higher the main roof must go, mm, for a wing whose planes with the eaves heights `raised` go up by `by` to go
 * on meeting it: a valley that reached the top of the main face would leave the two as declared (`roof-valleys.ts`),
 * with nothing settled over the wall they share. Under 0 where there is room as it is.
 */
function riseNeeded({ main, wing, valleys }: RoofMeeting, raised: (from: number) => boolean, by: number): number {
  charge(valleys.length * 8 * (main.surfaces!.length + wing.surfaces!.length));
  const faces = valleys.flatMap((v) => {
    const face = (r: RRoof, z: readonly number[]) =>
      r.surfaces!.flatMap((s) => {
        const plane = s.kind === "roof" ? planeOf(s) : undefined;
        return plane && v.line.every((q, i) => Math.abs(zAt(plane, q) - z[i]!) <= 1e-3) ? [{ s, plane }] : [];
      })[0];
    const [m, w] = [face(main, v.main), face(wing, v.wing)];
    if (!m || !w) return [];
    const top = v.main[0]! > v.main[1]! ? 0 : 1;
    return [{ m, w, up: raised(w.s.datum.z), top: v.line[top]!, z: v.main[top]! }];
  });
  return faces.reduce((most, { m, w, up, top, z }, i) => {
    // A gable's two valleys end where its ridge meets the main face: there each side has its say.
    const other = faces.find((f, k) => k !== i && Math.hypot(f.top.x - top.x, f.top.y - top.y) <= 1e-3);
    const steep = Math.hypot(m.plane.gx, m.plane.gy);
    // Up the main face from the valley: `1 / a` along its rise for each mm a wing plane alone goes up.
    const climb = (g: { gx: number; gy: number }) => (g.gx * m.plane.gx + g.gy * m.plane.gy) / steep;
    const alone = steep / (steep - climb(w.plane));
    if (!other) return Math.max(most, (up ? by : 0) - (maxOf(m.s.z) - z) / alone);
    // The point where the main face and both sides are level, each side's own rise `d` with the main roof left as it is.
    const level = (d1: number, d2: number): number => {
      const [ax, ay] = [m.plane.gx - w.plane.gx, m.plane.gy - w.plane.gy];
      const [bx, by2] = [m.plane.gx - other.w.plane.gx, m.plane.gy - other.w.plane.gy];
      const det = ax * by2 - ay * bx;
      return (m.plane.gx * (d1 * by2 - d2 * ay) + m.plane.gy * (ax * d2 - bx * d1)) / det;
    };
    const all = level(1, 1);
    const mine = level(up ? 1 : 0, other.up ? 1 : 0);
    if (!(all > 0) || !Number.isFinite(mine)) return most;
    return Math.max(most, (by * mine - (maxOf(m.s.z) - z)) / all);
  }, Number.NEGATIVE_INFINITY);
}

/** The clause a wing's `eaves` can take with it, as {@link remedy} says it. */
const RUNS_INTO = "the `eaves` of the roof it runs into, on every side,";

/**
 * How much higher the roofs a wing runs into must go, in whole mm, when those of its `eaves` that stand at a height
 * `raised` go up by `by`, for them to go on meeting; 0 for nothing.
 */
function mainRise(
  wing: RRoof,
  meetings: readonly RoofMeeting[],
  by: number,
  raised: (from: number) => boolean = () => true,
): number {
  // The opening's own look-up has charged for a pass over the meetings.
  const need = meetings.reduce(
    (l, m) => (m.wing === wing ? Math.max(l, riseNeeded(m, raised, by)) : l),
    Number.NEGATIVE_INFINITY,
  );
  return need < -VERTEX_EPS ? 0 : Math.floor(need + VERTEX_EPS) + 1;
}

/**
 * `wing` with its `ceiling` lowered to the highest whole millimetre at which its lining meets the slope of the main lining
 * `mains` no higher than that one goes. Only for a mono-pitch wing whose lining stops at no collar, the one kind whose
 * lining keeps its outline when it is lowered; none where it is low enough already.
 */
function lowered(wing: RRoof, mains: readonly RRoofSurface[]): { roof: RRoof; from: number; to: number } | undefined {
  const top = maxOf(mains.flatMap((s) => s.z));
  const high = maxOf(meetingHeights(wing, mains, 0));
  const drop = (high - top) / (high - maxOf(meetingHeights(wing, mains, -1)));
  if (!(drop > 0 && Number.isFinite(drop))) return undefined;
  const from = wing.surfaces!.find((s) => s.kind === "ceiling")!.datum.z;
  // A `ceiling` may be written with a fraction, and the figure to write instead is whole.
  const to = Math.floor(from - drop + VERTEX_EPS);
  const by = from - to;
  if (!(by > 0 && to > 0)) return undefined;
  const down = (s: RRoofSurface): RRoofSurface =>
    s.kind === "ceiling"
      ? {
          ...s,
          z: s.z.map((z) => z - by),
          datum: { ...s.datum, z: s.datum.z - by },
        }
      : s;
  return {
    roof: { ...wing, surfaces: wing.surfaces!.map(down) },
    from,
    to,
  };
}

/**
 * Adds to each of the warnings `apart` the wing whose lining, a little lower, would join the main one and stand over the
 * opening. The storey is compared again with that wing: said only where the opening is then clear for certain and no
 * other opening is worse off. Once per wing, all on one step meter of their own, so that they take nothing from the
 * comparison itself; past it, or the plan's total, no more is said. Returns the steps spent.
 */
function hintAtWings(ctx: LintContext, { found, apart }: Verdicts): number {
  let used = 0;
  const tried = new Map<RoofMeeting, { from: number; to: number; found: Set<string>; worse: boolean } | undefined>();
  const tryLower = ({ wing, main }: RoofMeeting) => {
    charge(ctx.ir.elements.length);
    const low = lowered(
      wing,
      main.surfaces!.filter((s) => s.kind === "ceiling"),
    );
    if (!low) return undefined;
    const elements = ctx.ir.elements.map((e) => (e === wing ? low.roof : e));
    const then: Verdicts = { found: new Set(), apart: [] };
    compareHeads({ ...ctx, ir: { ...ctx.ir, elements }, skip: () => {} }, [], then, new Map());
    charge(then.found.size);
    return {
      ...low,
      found: then.found,
      worse: [...then.found].some((k) => !found.has(k)),
    };
  };
  for (const { warning, at, meetings } of apart)
    for (const m of meetings) {
      if (!tried.has(m)) {
        const run = drawStorey(ctx.building.planSteps, used, () => tryLower(m));
        used += run.spent;
        if (run.stop) return used;
        tried.set(m, run.value);
      }
      const t = tried.get(m);
      if (!t || t.worse || t.found.has(`${at} lining`) || t.found.has(`${at} unsure`)) continue;
      warning.hints!.push(
        `Or lower the wing's \`ceiling\` of ${plainDigits(atDblDig(t.from))} mm to ${mm(t.to)}: its lining is still above this one where this one stops rising, so the two do not meet and only this one is read here; once they meet, the wing's, the higher of the two, is the ceiling over the opening.`,
      );
      break;
    }
  return used;
}

/** The roofs beside the one that is too low, for what raising it asks of them. */
interface Joined {
  /** The main roof whose lining the wing's meets there, when the wing's is the one too low. */
  main?: RRoof;
  meetings: readonly RoofMeeting[];
}

/**
 * What else clears a conflict, as the hint says it: only what can. `peak` is the storey's highest plane of its kind, and
 * `ends` the width's ends on every face the roof is too low at. `main` is the main roof whose lining a wing's meets over
 * the opening: the two are joined only while the wing's stays under the main one's top, so a wing raised past that
 * takes the main roof with it.
 */
function remedy(
  peak: number,
  c: Conflict,
  lining: boolean,
  head: number,
  ref: string,
  ends: Point[],
  dormer: RRoofDormer | undefined,
  { main, meetings }: Joined,
): string {
  const flat = lining ? c.by.linings.find((s) => s.source === "flat") : undefined;
  const collar = flat?.datum?.z;
  // What stands over the opening: the dormer's own surfaces, or the roof's without any dormer's.
  const own = (ss: Cover["linings"]): Cover["linings"] => {
    const dormers = c.by.roof.dormers;
    if (dormers) charge(ss.length * dormers.reduce((k, x) => k + x.surfaces.length, 0));
    return dormers ? ss.filter((s) => !s.datum || !dormerOf(dormers, { datum: s.datum })) : ss;
  };
  const slopes = dormer
    ? slopesOf(dormer.surfaces.filter((s) => s.kind === (lining ? "ceiling" : "roof")))
    : lining
      ? liningSlopes({ roof: c.by.roof, linings: own(c.by.linings) })
      : slopesOf(own(c.by.planes));
  const whose = dormer ? "dormer" : "roof";
  // Lowest at an end of the width, as a gable's are, on the face where the plane is lower.
  const least = slopes.map((s) => minOf(ends.map((q) => s.from + s.rise * s.run(q))));
  // A lining level at the collar all over has no slope of its own: its `ceiling` is what stops at the collar.
  const slope = least.length === 0 ? Number.NEGATIVE_INFINITY : minOf(least);
  const to = Math.ceil(head - VERTEX_EPS);
  // Where a gable's sides start at heights of their own, the clause to raise is named by its value: that holds
  // in a placed plan too, whose `up` may stand on another side of this page.
  const alike = slopes.every((s) => s.from === slopes[0]!.from);
  const low = slopes.filter((_, i) => least[i]! <= Math.max(slope, to));
  const figures = [
    ...new Set(low.map((s) => `${mm(s.from)} mm${s.unwritten ? " (the storey's height: none is written)" : ""}`)),
  ];
  // Sides alike because one writes the common value again: raising the common clause alone leaves that side as low.
  const again = !dormer && c.by.roof._again?.includes(lining ? "ceiling" : "eaves");
  const of = !alike ? ` of ${figures.join(" and ")}` : again ? ", a side's own where it writes one," : "";
  /** What a wing's lining asks of the main roof once raised by `by`, `highest` at its highest. */
  const withMain = (highest: number, by: number): string => {
    const linings = main?.surfaces?.filter((s) => s.kind === "ceiling") ?? [];
    const top = Math.max(highest, maxOf(meetingHeights(c.by.roof, linings, by)));
    if (dormer || linings.length === 0 || top <= maxOf(linings.flatMap((s) => s.z)) + VERTEX_EPS) return "";
    const level = linings.some((s) => s.source === "flat");
    // A rising lining asks more of the main one than it is raised by, so how far it is raised is said too.
    const far = top > highest ? `, by ${mm(by)} mm` : "";
    return `${far}, and the main roof's \`${level ? "flat" : "ceiling"}\` with it, until that lining reaches ${mm(Math.ceil(top - VERTEX_EPS))} mm: the two linings meet only while the wing's is no higher`;
  };
  if (collar !== undefined && head > collar + VERTEX_EPS) {
    const through = slope > to ? throughRoof(c.by.roof, to) : 0;
    if (through > VERTEX_EPS) {
      // Every side by as much, so that the ridge stays where it is.
      const eaves = [
        ...new Set(slopesOf(own(c.by.roof.surfaces!.filter((s) => s.kind === "roof"))).map((s) => s.from)),
      ];
      const which =
        eaves.length > 1
          ? ` of ${eaves.map((z) => `${mm(z)} mm`).join(" and ")}, each`
          : c.by.roof._again?.includes("eaves")
            ? ", a side's own where it writes one,"
            : "";
      const up = Math.ceil(through + VERTEX_EPS);
      const more = mainRise(c.by.roof, meetings, up);
      const along = more > 0 ? `, ${RUNS_INTO} by ${mm(more)} mm or more,` : " or more";
      return `raise the roof's \`eaves\`${which} by ${mm(up)} mm${along} and its \`flat\` to ${to}${withMain(to, 0)}: a lining this steep would come through the roof as it is before it reached ${to} mm`;
    }
    return slope > to
      ? `raise the roof's \`flat\` to ${to} or more${withMain(to, 0) || `: nothing under that collar is higher than ${mm(collar)} mm`}`
      : `raise the ${whose}'s \`ceiling\`${of} and ${dormer ? "the roof's" : "its"} \`flat\` collar, at ${mm(collar)} mm, together${withMain(to, 0)}`;
  }
  // By whole millimetres, as the clause is written: a fraction less is not enough for the main roof beside it.
  const by = Math.ceil(to - slope - VERTEX_EPS);
  const top = collar ?? maxOf(c.by.roof.surfaces!.flatMap((s) => (s.kind === "ceiling" ? s.z : []))) + by;
  const more =
    lining || dormer ? 0 : mainRise(c.by.roof, meetings, by, (from) => alike || low.some((s) => s.from === from));
  const along =
    more > 0
      ? `, by ${mm(by)} mm, and with it ${RUNS_INTO} by ${mm(more)} mm or more: the two meet only while the wing's roof comes in below the top of that roof's slope`
      : "";
  const raise = `raise the ${whose}'s \`${lining ? "ceiling" : "eaves"}\`${of.replace(/,$/, "")}${lining ? withMain(top, by) : along}`;
  return peak >= head ? `move ${ref} to where the ${lining ? "ceiling" : "roof"} is higher, or ${raise}` : raise;
}

/** How a hint names an opening to edit: its id when the author wrote one, else the phrase a message uses. */
function refOf(ctx: LintContext, el: Hosted): string {
  // An `open between` clause's opening keeps it on the clause.
  const named = (el.kind === "opening" && el._derived?.idAuthored) || el._idAuthored === true;
  return named ? `\`${el.id}\`` : openingName(ctx, el);
}

/** How far above the storey's floor `el`'s `head` is counted from: 0 but for a door on a stair landing and an
 *  opening of a room with a `floor_offset`, which is below 0 where that floor is sunken. */
const standsAt = (el: Hosted): number => onLanding(el) ?? el._floor ?? 0;
/** What a height in a message stands above, said where it is not the floor the `head` is written from. */
const aboveWhich = (el: Hosted): string =>
  el._floor ? " above the storey floor" : standsAt(el) > 0 ? " above the floor" : "";
const onLanding = (el: Hosted): number | undefined => (el.kind === "door" ? el.sill : undefined);

function report(
  ctx: LintContext,
  peak: number,
  el: Hosted,
  head: number,
  c: Conflict,
  kind: "lining" | "roof",
  p: Point,
  d: Point,
  n: Point,
  /** The wing over it is drawn as a `roof` of its own already. */
  drawn: boolean,
  joined: Joined,
): Diagnostic {
  const m = deficitMm(head, c.z);
  const part =
    el.width - c.width <= VERTEX_EPS
      ? `its whole ${mm(el.width)} mm width`
      : `${mm(Math.max(1, c.width))} mm of its ${mm(el.width)} mm width`;
  const where = `(${mm(p.x + d.x * c.u)}, ${mm(p.y + d.y * c.u)})`;
  const lining = kind === "lining";
  // The highest whole head, as the statement writes it, under every plane it conflicts with, quoted only where it leaves an opening.
  const clears = Math.floor(c.z - standsAt(el) + VERTEX_EPS);
  const sill = el.kind === "window" ? el.sill : 0;
  const ref = refOf(ctx, el);
  // The width's two ends on each face the roof is too low at; the place quoted is on the lower one.
  const off = half(el.host!) * (c.side === 0 ? 1 : -1);
  const ends = (c.sides ?? [c.side]).flatMap((side) => {
    const o = half(el.host!) * (side === 0 ? 1 : -1);
    return [0, el.width].map((u) => ({ x: p.x + d.x * u + n.x * o, y: p.y + d.y * u + n.y * o }));
  });
  // The dormer over the place the conflict is quoted at, read a hair inside the width.
  const u = Math.min(Math.max(c.u, Math.min(1, el.width / 2)), el.width - Math.min(1, el.width / 2));
  const q = { x: p.x + d.x * u + n.x * off, y: p.y + d.y * u + n.y * off };
  const dormers = c.by.roof.dormers;
  if (dormers) charge(8 * dormers.length + 8 * dormers.reduce((k, x) => k + x.surfaces.length, 0));
  const dormer = dormers?.find((x) => inDormer(x, q));
  const other = remedy(peak, c, lining, head, ref, ends, dormer, joined);
  const found: Diagnostic = {
    severity: "warning",
    ...(lining ? { code: "W_OPENING_ABOVE_LINING" } : { code: "W_OPENING_ABOVE_ROOF" }),
    ...ctx.at(el),
    message:
      `${cap(openingName(ctx, el))} has its head above ${lining ? "the sloped ceiling" : "the roof"}: the head is at ${m.required} mm${aboveWhich(el)}, ` +
      `and over ${part} the ${lining ? "ceiling lining" : "roof plane"} is lower, down to ${m.available} mm at ${where} (${m.short} mm too high).`,
    hints: [
      ...(clears > sill ? [`Write \`head ${clears}\` or less on ${ref}, which clears this warning.`] : []),
      `${clears > sill ? `Or ${other}` : cap(other)}.${drawn || dormer ? "" : " If a dormer or a wing covers it, draw that part as its own `roof`."}`,
    ],
  };
  return citeValues(found, { subject: el, measured: m.required, limit: m.available, residual: m.short });
}

/** A roof carried onto the storey as {@link readHead} takes it. */
interface Below {
  roof: CarriedRoof;
  covers: Cover[];
  /** Its floor under no surface another roof stands against: nothing is known there. */
  open: Cover[];
  /** Its highest place, mm above this floor. */
  peak: number;
}

/** A cover of `patches`, with no roof beside it to be joined to: lining, outer planes, or neither where nothing is known. */
function coverOf(roof: RRoof, kind: "lining" | "roof" | "unknown", patches: { ring: Point[]; z: number[] }[]): Cover {
  const rings = patches.map((s) => s.ring);
  const vertices = rings.reduce((t, r) => t + r.length, 0);
  charge(2 * vertices);
  return {
    roof,
    planes: kind === "roof" ? patches : [],
    linings: kind === "lining" ? patches : [],
    outline: rings,
    partners: new Set(),
    box: boxOf(rings.flat()),
    vertices: 2 * vertices,
  };
}

/** Marks a roof as `roofs` has it, at no height. */
const unknown = (roof: RRoof, rings: readonly (readonly Point[])[]): Cover[] =>
  rings.length === 0
    ? []
    : [
        coverOf(
          roof,
          "unknown",
          rings.map((ring) => ({ ring: [...ring], z: [] })),
        ),
      ];

function belowOf(roof: CarriedRoof): Below {
  const { surfaces, open } = surfacesOver(roof);
  return {
    roof,
    covers: surfaces
      .filter((s) => s.patches.length > 0)
      .map((s) => coverOf(s.roof, s.lined ? "lining" : "roof", s.patches)),
    open: unknown(roof.roof, open),
    peak: surfaces.reduce((t, s) => s.patches.reduce((u, q) => q.z.reduce((v, z) => Math.max(v, z), u), t), 0),
  };
}

/** Whether one of `roofs`, at most `deepest` storeys down, stands over the opening's hole: `ends` apart, `h` either side. */
function standsUnder(roofs: readonly Rising[], deepest: number, ends: readonly Point[], n: Point, h: number): boolean {
  if (roofs.length === 0) return false;
  const off = (q: Point, s: number): Point => ({ x: q.x + n.x * h * s, y: q.y + n.y * h * s });
  const [a, b] = [ends[0]!, ends[1]!];
  const hole = [off(a, 1), off(b, 1), off(b, -1), off(a, -1)];
  // Edges that only touch share no floor.
  const least = VERTEX_EPS * (Math.hypot(b.x - a.x, b.y - a.y) + 2 * h);
  return roofs.some((r) => {
    charge(1);
    if (r.down > deepest) return false;
    return r.pieces.some((ring) => {
      charge(5 * ring.length);
      return clippedArea(ring, hole) > least;
    });
  });
}

/** The openings among `elements`, none under a plane of their own storey, each written head against the roofs
 *  `roofs` carries onto it. */
function compareBelow(
  ctx: LintContext,
  elements: readonly ResolvedElement[],
  storeys: readonly ResolvedPlan[],
  roofs: RoofsAbove | undefined,
  out: Diagnostic[],
  bare?: BareOpenings,
): void {
  charge(elements.length);
  const layers = layersDown(storeys, roofs?.layers);
  const rising = risingRoofs(layers);
  if (!roofs && rising.length === 0) {
    for (const rooms of bare?.values() ?? []) skipFor(ctx, rooms, "no-roof-plane");
    return;
  }
  // Roofs with planes that no record carries here: a head under one is not compared with it, whatever else it is.
  const uncarried = rising.filter((r) => !r.carried && r.roof.surfaces);
  const others = new Map(rising.map((r) => [r, unknown(r.roof, r.pieces)]));
  const read = new Map<CarriedRoof, Below>();
  const below = (c: CarriedRoof): Below => {
    const b = read.get(c) ?? belowOf(c);
    read.set(c, b);
    return b;
  };
  const settled = new Map<RRoom, ReturnType<typeof ceilingOver>>();
  for (const e of elements) {
    const place = placedOf(ctx, e);
    if (!place) continue;
    const el = e as Hosted;
    const { host, w, head, p, d, n, probes, beside } = place;
    const h = half(host);
    // Before filing the skip, the carried-roof lookup also needs the two actual jambs.
    const ends = (host.arc && arcCutJambs(host, el.at, w, el.jambs)) ?? [p, { x: p.x + d.x * w, y: p.y + d.y * w }];
    const rooms = beside.flatMap((r) => r ?? []);
    const skip = (reason: LintSkipReason): void => skipFor(ctx, rooms, reason);
    // With no room drawn, the floor either side of it stands for one.
    const ofRoom = (r: RRoom): ReturnType<typeof ceilingOver> => {
      const known = settled.get(r) ?? ceilingOver(layers, roomRing(r));
      settled.set(r, known);
      return known;
    };
    const found =
      rooms.length > 0
        ? rooms.map(ofRoom)
        : [
            ceilingOver(
              layers,
              [1, -1].flatMap((s) =>
                (s > 0 ? ends : [...ends].reverse()).map((q) => ({
                  x: q.x + 3 * h * n.x * s,
                  y: q.y + 3 * h * n.y * s,
                })),
              ),
            ),
          ];
    const under = new Set(found.flatMap((f) => f.over));
    const over = [...under];
    // Only the storey whose roofs are read, and those above it, are over this floor.
    const deepest = over.reduce((t, c) => Math.max(t, c.onto - c.from), over.length > 0 ? 0 : Number.POSITIVE_INFINITY);
    const unread = found.some((f) => f.unread) || standsUnder(uncarried, deepest, ends, n, h);
    if (unread) skip("roof-not-carried");
    if (over.length === 0) {
      if ((roofs || bare) && !unread) skip("no-roof-plane");
      continue;
    }
    if (host.arc) {
      skip("curved-opening-host");
      continue;
    }
    const mine = over.map(below);
    charge(rising.length + mine.length);
    const covers = [
      ...mine.flatMap((b) => [...b.covers, ...b.open]),
      ...rising.flatMap((r) => (r.down > deepest || (r.carried && under.has(r.carried)) ? [] : others.get(r)!)),
    ];
    const owners = new Map(mine.flatMap((b) => b.covers.map((c) => [c, b] as const)));
    const owner = (c: Cover): Below => owners.get(c)!;
    // A roof proves something only where it stands over the floor on the opening's own side: past its ring is another
    // part of the building, or a wall that looks out over that roof.
    const sides = rooms.length > 0 ? probes.filter((_, i) => beside[i]) : probes;
    const joins = (c: Cover): boolean => {
      const [x0, y0, x1, y1] = owner(c).roof.box;
      return !sides.every((q) => x0 <= q.x && q.x <= x1 && y0 <= q.y && q.y <= y1);
    };
    const g = { p, d, n, half: h, w, head, tie: VERTEX_EPS };
    const r = readHead(near(covers, ends, host.thickness), joins, g);
    for (const kind of ["lining", "roof"] as const) {
      const c = r[kind];
      if (!c) continue;
      const b = owner(c.by);
      out.push(reportBelow(ctx, el, place, c, kind, b, roofs!.levelOf(b.roof)));
    }
    if (r.bare) skip("no-roof-plane");
    if (r.unsure) skip("roof-junction");
  }
}

/** The warning for a head above the surface of `level`'s roof over it, whose clauses stand on that storey. */
function reportBelow(
  ctx: LintContext,
  el: Hosted,
  { w, head, p, d }: Placed,
  c: Conflict,
  kind: "lining" | "roof",
  { roof, covers, peak }: Below,
  level: number,
): Diagnostic {
  const lining = kind === "lining";
  const stands = standsAt(el);
  const m = deficitMm(head, c.z);
  const part =
    w - c.width <= VERTEX_EPS
      ? `its whole ${mm(w)} mm width`
      : `${mm(Math.max(1, c.width))} mm of its ${mm(w)} mm width`;
  const where = `(${mm(p.x + d.x * c.u)}, ${mm(p.y + d.y * c.u)})`;
  const low =
    c.z > VERTEX_EPS
      ? `down to ${m.available} mm at ${where} (${m.short} mm too high)`
      : `and does not stand above this floor at all at ${where}`;
  const clears = Math.floor(c.z - stands + VERTEX_EPS);
  const ref = refOf(ctx, el);
  const lower = clears > (el.kind === "window" ? el.sill : 0);
  const move =
    peak >= head
      ? `move ${ref} to a place, if there is one, where that ${lining ? "ceiling" : "roof"} is ${m.required} mm high over its whole width, or `
      : "";
  // The clauses named are the roof's own: another surface may be the one that stands there.
  const beside =
    covers.length > 1 || dormered(roof) ? ", or its dormer or the wing's roof that stands over the opening" : "";
  const other = `${move}${raiseWords(roof)}${beside}, or, where a dormer or a higher part of the house covers it, draw that as this \`level\`'s own \`roof\` with a \`pitch\`: a storey's own roof is read first`;
  const found: Diagnostic = {
    severity: "warning",
    ...(lining ? { code: "W_OPENING_ABOVE_LINING" } : { code: "W_OPENING_ABOVE_ROOF" }),
    ...ctx.at(el),
    message:
      `${cap(openingName(ctx, el))} has its head above ${lining ? "the sloped ceiling" : "the roof"} of level ${level}: the head is at ${m.required} mm${aboveWhich(el)}, ` +
      `and over ${part} the ${lining ? "ceiling lining" : "roof plane"} is lower, ${low}.`,
    hints: [
      ...(lower ? [`Write \`head ${clears}\` or less on ${ref}, which clears this warning.`] : []),
      `${lower ? `Or ${other}` : cap(other)}.`,
      ...(lining
        ? []
        : [
            "That roof declares no ceiling lining above this floor, so its outer surface is read: a finished lining stands lower by the roof's build-up.",
          ]),
    ],
  };
  // A surface under this floor has no height here to state.
  const over = c.z > VERTEX_EPS ? { limit: m.available, residual: m.short } : {};
  return citeValues(found, { subject: el, measured: m.required, ...over });
}

export const openingHeadSlope: LintRule = {
  name: "opening-head-slope",
  family: "openings",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_OPENING_ABOVE_LINING", "W_OPENING_ABOVE_ROOF"],
  check: (ctx: LintContext): Diagnostic[] => openingHeadMetered(ctx, 0),
};

/** {@link openingHeadSlope}'s check, the storey's meter starting at `used` steps.
 *
 *  @internal Exported for the skip-reason test, which starts it near the limit. */
export function openingHeadMetered(ctx: LintContext, used: number): Diagnostic[] {
  // A storey that declares no plane is read against the roofs below it; with none there either it spends nothing.
  if (!ctx.ir.elements.some((e) => standingRoof(e) && e.surfaces)) return underRoofsBelow(ctx, used, ctx.ir.elements);
  // Past the budget the openings not yet compared are not judged; the warnings already found stand.
  const out: Diagnostic[] = [];
  const verdicts: Verdicts = { found: new Set(), apart: [] };
  const bare: BareOpenings = new Map();
  const { spent, stop } = meterStorey(ctx.building.planSteps, used, () => compareHeads(ctx, out, verdicts, bare));
  if (stop) ctx.skip(stop === "budget" ? "slope-budget" : stop);
  else if (verdicts.apart.length > 0) noteAnalysisSteps(hintAtWings(ctx, verdicts));
  // A roof over one window leaves the others under the roof they were under before it was drawn (RM9.503).
  if (!stop && bare.size > 0) pushAll(out, underRoofsBelow(ctx, used + spent, [...bare.keys()], bare));
  return out;
}

/** {@link openingHeadMetered} for `elements`, the openings of a storey with no plane of its own over them, under
 *  the roofs of the storeys below. `bare` holds them where the storey has planes over others: one no roof below
 *  stands over either is then the `no-roof-plane` skip. */
function underRoofsBelow(
  ctx: LintContext,
  used: number,
  elements: readonly ResolvedElement[],
  bare?: BareOpenings,
): Diagnostic[] {
  const { underRoofs, planSteps } = ctx.building;
  const heads = (e: LintContext["ir"]["elements"][number]): boolean =>
    (e.kind === "door" || e.kind === "window" || e.kind === "opening") && (e as Hosted)._head !== undefined;
  if (!underRoofs || !ctx.ir.elements.some(heads)) return [];
  // Read before this storey's meter: the roofs draw on the plan's total themselves.
  const roofs = ctx.building.roofs?.();
  if (typeof roofs === "string") {
    ctx.skip(roofs === "budget" ? "roof-line-budget" : roofs);
    return [];
  }
  const out: Diagnostic[] = [];
  const { stop } = meterStorey(planSteps, used, () => compareBelow(ctx, elements, underRoofs, roofs, out, bare));
  if (stop) ctx.skip(stop === "budget" ? "slope-budget" : stop);
  return out;
}
