/**
 * The trim of a doorway and a window (product-roadmap card RM8.6; design
 * `docs/plans/product-roadmap/design/visual-language.md` §2.1, §2.2), as parts of the opening's
 * node, every size a clamped share of the host wall's thickness `t`, rounded to a whole millimetre:
 *
 * - a door (every kind) and a cased `opening`: a lining on the two jamb faces and the head, `l` =
 *   0.1 t in [12, 25] thick along the wall; a door's in two halves across the wall, a 40 mm slot
 *   between them for the leaf (which keeps its length and place, so it stays the core's `doorLeaves`
 *   leaf); and a casing (architrave) on each wall face, `c` = 0.35 t in [50, 90] wide and `p` =
 *   0.1 t in [10, 20] proud, its legs from its threshold to the head, its head piece over the full width,
 *   cut at the wall's top (none when the head is at the top). A barn door has no casing on the face
 *   its panel hangs on (the core's `swing`), a garage door none at all, a door on a curved host no
 *   trim (its closed leaf is the chord between its jambs; a cased opening there keeps its lining,
 *   along the arc), and a leg that would stand in a wall or a column (a doorway at a corner), in
 *   standing furniture (not a rug: `FLAT_MM`), in another doorway or in another doorway's casing
 *   (two doorways round a corner: both legs) is left out, its head piece then stopping at that jamb. Two doorways of
 *   one wall with a pier between them at least one casing wide and narrower than two share the leg on it (card
 *   RM8.6c): each has the half of the pier's width on its own side, its head piece as far. A cased opening as high as
 *   its wall has neither lining nor legs at an end where none of its wall is left or another wall crosses it
 *   (`bareEnds`). A slab or sloping roof can shorten a leg. Each face has its own level head piece and two leg heights;
 * - a window: on the interior half of the cut, a reveal lining 0.075 t in [10, 20] on the jambs and
 *   the head, in the frame's colour; on its sill, an exterior sill 0.15 t in [20, 40] thick, proud
 *   of the outside face by 0.2 t and past each jamb by 0.2 t (the core's `SILL_PROJECTION` and
 *   `SILL_HORN`, of the host's own `t`), and an interior board 0.1 t in [18, 30] thick, past the
 *   inside face and each jamb by 0.1 t in [15, 30]. Which face is outside is the core's own rule
 *   (`exteriorNormal`, `src/elements/window.ts`): read both faces and take the side with no
 *   room or void of the storey there. Inside on both sides (an interior window): a reveal on both
 *   halves, no sill; on neither (a free-standing wall): nothing. A window with no sill (`sill 0`)
 *   has neither sill nor board. At a mitred end (a window run to a corner) a sill or a board stops
 *   on the mitre, past no jamb, and an end that would stand in a neighbour's doorway, casing, sill
 *   or board stops at its jamb (`window-sill-horn-omitted`); on a curved host the reveals follow the
 *   arc and the sill and the board stay inside the cut. Where that would leave them 1 mm deep or less
 *   (a host up to 62 mm thick, the frame being 60 mm deep) they stand proud of the faces along the arc,
 *   as far as a straight wall's do, and end at the jambs (cards RM9.1011 and RM9.1021).
 *
 * A storey's trim is decided all at once (`storeyTrim`), never in the order the plan writes its
 * openings: every casing before any sill or board (a casing beats a horn), and two casing legs, or
 * two windows' horns or spans, that meet are both left out or cut back (two legs on one pier: each to its half), so a plan's trim is the same whatever order
 * its openings are written in, and a mirror-symmetric plan gets mirror-symmetric trim (RM8.6b).
 *
 * Every part is square to its wall, built in its jamb frame and rounded to whole micrometres; every
 * shell closed (`prism`). Each default is ledgered per opening (ADR 0030 decision 5).
 */
import type { Assumption, Level, Opening, Polygon, Pt } from "../scene3d/types.js";
import { overlapArea } from "../scene3d/overlap.js";
import { type CutSector, cutSector, insideCut, sectorBand, where } from "./extrude.js";
import { BoxTree } from "./box-tree.js";
import { LEAF_MM } from "./door-leaf.js";
import { SlabCuts } from "./slab-cuts.js";
import { standsOn } from "./island.js";
import type { Shell } from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";
import { roundUm } from "../units.js";

const MM = 1000;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
/** A share of `t` mm, rounded to a whole millimetre and clamped (design §2). */
const share = (k: number, t: number, lo: number, hi: number): number => clamp(Math.round(k * t), lo, hi);

/** The trim's sizes (mm) for a host `t` mm thick (design §2.1, §2.2). */
export const OPENING_DETAIL = {
  /** The slot a door's lining leaves for its leaf: the leaf's own thickness (`LEAF_MM`). */
  slot: LEAF_MM,
  lining: (t: number): number => share(0.1, t, 12, 25),
  casingWidth: (t: number): number => share(0.35, t, 50, 90),
  casingProud: (t: number): number => share(0.1, t, 10, 20),
  sillThickness: (t: number): number => share(0.15, t, 20, 40),
  /** The core's `SILL_PROJECTION` and `SILL_HORN` (both 0.2 of the host's thickness). */
  sillProjection: (t: number): number => Math.round(0.2 * t),
  sillHorn: (t: number): number => Math.round(0.2 * t),
  boardThickness: (t: number): number => share(0.1, t, 18, 30),
  boardOverhang: (t: number): number => share(0.1, t, 15, 30),
  reveal: (t: number): number => share(0.075, t, 10, 20),
  /** The window frame's half depth (`FRAME_DEPTH_MM` / 2): where the reveal and the sills start. */
  frameHalfDepth: 30,
} as const;

/** One part of an opening's node: its name and its shells (a `null` one was degenerate). */
export interface TrimPart {
  part: "lining" | "casing" | "sill" | "board" | "reveal";
  shells: Array<Shell | null>;
}

/**
 * An opening's jamb frame: `u` along the centreline from `jambs[0]` to `jambs[1]` (0 … `w`), `v`
 * across it toward the core's `+normal` (the side a door's `swing in` opens to, `doorSwing`).
 */
interface JambFrame {
  w: number;
  at: (u: number, v: number) => Pt;
  /** A plan rectangle over `u0..u1` × `v0..v1` in this frame (corners in order). */
  quad: (u0: number, u1: number, v0: number, v1: number) => Polygon;
}

/** How deep a door's leaf is built (µm): its own 40 mm, or the whole of a shallower `frame`. */
export const leafDepth = (o: Opening): number =>
  Math.min(OPENING_DETAIL.slot * MM, o.frame?.depth ?? Number.POSITIVE_INFINITY);

/**
 * Where an opening's frame stands across its wall, `half` its half thickness (µm, `v` of the jamb frame): what its
 * `frame` says, inside the wall, or `deep` either side of the middle.
 */
export function frameSides(o: Opening, half: number, deep: number): [lo: number, hi: number] {
  if (!o.frame) return [-Math.min(deep, half), Math.min(deep, half)];
  const lo = Math.max(-half, Math.round(o.frame.offset - o.frame.depth / 2));
  return [lo, Math.min(half, lo + o.frame.depth)];
}

/**
 * The two jambs, moved across the wall to where the opening's `frame` stands; the jambs themselves without one. A
 * mitred end (a window run to a corner) reaches as far as the frame does there, for its cut to clip.
 */
export function frameJambs(o: Opening): [Pt, Pt] {
  const f = o.frame && jambFrame(o);
  if (!f || !o.frame) return o.jambs;
  const { offset, depth } = o.frame;
  const ends = o.jambForm === "parallel" ? null : cutEnds(o, f.w);
  /** How far along the wall end `end` of the frame reaches: the further of its two corners there. */
  const reach = (end: 0 | 1, further: (a: number, b: number) => number): number =>
    further(ends?.u(end, offset - depth / 2) ?? 0, ends?.u(end, offset + depth / 2) ?? 0);
  return [
    f.at(ends?.mitred[0] ? reach(0, Math.min) : 0, offset),
    f.at(ends?.mitred[1] ? reach(1, Math.max) : f.w, offset),
  ];
}

function jambFrame(o: Opening): JambFrame | null {
  const [j0, j1] = o.jambs;
  const dx = j1[0] - j0[0];
  const dy = j1[1] - j0[1];
  const w = Math.hypot(dx, dy);
  if (!(w > 0)) return null;
  const [ux, uy] = [dx / w, dy / w];
  const at = (u: number, v: number): Pt => [roundUm(j0[0] + u * ux - v * uy), roundUm(j0[1] + u * uy + v * ux)];
  return {
    w,
    at,
    quad: (u0, u1, v0, v1) => ({ outer: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)] }),
  };
}

/** `p` in the frame's (u, v), µm (the inverse of `at`, unrounded). */
function toFrame(o: Opening, p: Pt): [number, number] {
  const [j0, j1] = o.jambs;
  const w = Math.hypot(j1[0] - j0[0], j1[1] - j0[1]) || 1;
  const [ux, uy] = [(j1[0] - j0[0]) / w, (j1[1] - j0[1]) / w];
  const [dx, dy] = [p[0] - j0[0], p[1] - j0[1]];
  return [dx * ux + dy * uy, -dx * uy + dy * ux];
}

/**
 * Where the cut's end at `u = 0` (`end` 0) or at `u = w` (`end` 1) lies at depth `v`: a straight end
 * stays at its jamb; a mitred one (a window run to a corner, its two corners more than 1 mm apart
 * along the wall) is the line through those two corners, as the core stops the window's every line
 * on it (`cornerMitre`). `null` when the cut is not the four corners of a straight host.
 */
export function cutEnds(
  o: Opening,
  w: number,
): { mitred: [boolean, boolean]; u: (end: 0 | 1, v: number) => number } | null {
  if (o.cut.length !== 4) return null;
  const pts = o.cut.map((p) => toFrame(o, p)).sort((a, b) => a[0] - b[0]);
  const ends = [pts.slice(0, 2), pts.slice(2)] as [Array<[number, number]>, Array<[number, number]>];
  const mitred = ends.map((e) => Math.abs((e[0] as [number, number])[0] - (e[1] as [number, number])[0]) > MM) as [
    boolean,
    boolean,
  ];
  return {
    mitred,
    u: (end, v) => {
      if (!mitred[end]) return end === 0 ? 0 : w;
      const [a, b] = ends[end] as [[number, number], [number, number]];
      return a[1] === b[1] ? a[0] : a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]);
    },
  };
}

/**
 * How far (µm) two places the core has as one can lie apart here, each of them rounded to whole micrometres: a point
 * and a room's edge it is on, or a pier exactly a casing wide in a wall on a slant.
 */
const EDGE_UM = 2;

/** Whether `p` lies in a ring or on its edge, which counts as inside, as it does for the core. */
function inRing(p: Pt, ring: readonly Pt[]): boolean {
  if (where(p, ring) !== false) return true;
  return ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length] as Pt;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    const k = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(a[0] + k * dx - p[0], a[1] + k * dy - p[1]) <= EDGE_UM;
  });
}

/** Share the floor bounds across the windows of one storey. */
export function windowSides(level: Level) {
  let floors: BoxTree<{ box: ReturnType<typeof boxOf>; ring: Pt[] }> | undefined;
  function floorAt(p: Pt): boolean {
    if (!floors) {
      floors = new BoxTree();
      for (const { polygon } of level.floors) floors.add({ box: boxOf(polygon), ring: polygon.outer });
    }
    // BoxTree tests strict overlap. Include the edge tolerance on the integer lattice.
    const d = EDGE_UM + 1;
    const [x, y] = p;
    return (
      floors.near([x - d, y - d, x + d, y + d]).some(({ ring }) => inRing(p, ring)) ||
      level.voids.some((v) => x >= v.at[0] && x <= v.at[0] + v.size.w && y >= v.at[1] && y <= v.at[1] + v.size.h)
    );
  }
  return (o: Opening, t: number) => probeInside(o, t, floorAt);
}

/**
 * The side of the frame (`+1`: `+v`, `−1`: `−v`) a room or void lies on.
 * The resolved floor decides where a chord cuts off a probe. For scenes
 * without that correction, read the polygons in micrometres. On a wall at least 400 mm
 * thick, each side can find floor 1 mm past its face or one thickness
 * from the centre. The farther point can clear a chord of a curved room.
 */
export function insideOf(o: Opening, t: number, level: Level): 1 | -1 | "both" | null {
  return windowSides(level)(o, t);
}

function probeInside(o: Opening, t: number, floorAt: (p: Pt) => boolean): 1 | -1 | "both" | null {
  const f = jambFrame(o);
  if (!f) return null;
  if (o.floorSide !== undefined) return o.floorSide === "neither" ? null : o.floorSide;
  const mid = f.w / 2;
  // On a curved host the jambs are the cut's two ends (core card ARC1b), and their chord stands off
  // the opening's centre by its sagitta, which can pass a wall thickness (a 1700 mm window on R1300):
  // probe from the centre itself, as the core does. Elsewhere the centre is the chord's middle.
  const [uc, vc] = toFrame(o, o.centre);
  const [u, v] = Math.abs(vc) < MM ? [mid, 0] : [uc, vc];
  const inside = (side: number) =>
    (t >= 400 * MM && floorAt(f.at(u, v + side * (t / 2 + MM)))) || floorAt(f.at(u, v + side * Math.max(t, 1)));
  const plus = inside(1);
  const minus = inside(-1);
  return plus && minus ? "both" : plus ? 1 : minus ? -1 : null;
}

/** More overlap than this (µm², 1 mm²) is a clash; less is the rounding of two faces that touch. */
const CLASH_UM2 = 1e6;

const boxPoly = (x0: number, y0: number, x1: number, y1: number): Polygon => ({
  outer: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
});

/** `[x0, y0, x1, y1]` of a polygon's outer ring. */
function boxOf(poly: Polygon): [number, number, number, number] {
  const xs = poly.outer.map((p) => p[0]);
  const ys = poly.outer.map((p) => p[1]);
  return [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
}

/**
 * What a trim piece can stand in: one class per kind of obstacle a piece is tested against. A
 * neighbour's doorway (its cut and a casing's depth off each face) is three of them:
 * - `opening`: between its sill and its head, what a casing is tested against (above a door's head
 *   is its lintel, which a neighbour's casing may well pass in front of);
 * - `doorway`: at every height, what a sill's or a board's span is tested against;
 * - `jamb`: at every height and a millimetre wider each way along its wall, what a sill's or a
 *   board's horn is tested against. Its pier's jamb face runs from the floor to the wall's top
 *   whatever the doorway's own height, so a horn ending flush with it (a horn exactly as long as the
 *   pier is wide) would share that face at any height (RM8.6b n2; the coplanar check found it).
 */
export type ObstacleClass = "wall" | "column" | "furniture" | "opening" | "doorway" | "jamb" | "trim";

/** A trim piece in plan, over heights `z0..z1` (µm over the storey's floor level `e`). */
interface Piece {
  poly: Polygon;
  z0: number;
  z1: number;
  /** It follows an arc, so it may have very many corners and a box round much of the storey: reading it is charged. */
  curved?: true;
}

/** What a slab is said to clash with when the allowance does not reach to read its neighbours. */
const UNREAD = "check exceeds geometry budget";

/** One obstacle: its plan polygon (and box, to reject fast) and its heights over `e`. */
interface Obstacle extends Piece {
  cls: ObstacleClass;
  /** What the ledger names it: `wall`, `column`, `furniture <id>`, `opening <id>`, `casing <id>` … */
  name: string;
  /** The opening it belongs to (its own doorway and trim never block it). */
  owner?: string;
  /** The piece it was added as. */
  piece: Piece;
  box: [number, number, number, number];
}

/** A set of obstacles a piece is tested against, each test rejected by bounding box first. */
class Obstacles {
  /** One index a class, so a query reads what stands beside its piece alone, however many stand in one row (`box-tree.ts`). */
  private readonly near = new Map<ObstacleClass, BoxTree<Obstacle>>();

  /** `down`: how far (µm) the wall an opening is in goes to the ground with its trim (card RM9.557). */
  constructor(
    private readonly down: (opening: string) => number,
    /** Reads a curved piece against another, each reading paid for before it is made. */
    private readonly paid = new SlabCuts(),
  ) {}

  add(cls: ObstacleClass, name: string, piece: Piece, owner?: string): void {
    const index = this.near.get(cls) ?? new BoxTree<Obstacle>();
    this.near.set(cls, index);
    const by = owner === undefined ? 0 : this.down(owner);
    index.add({
      ...piece,
      z0: piece.z0 + by,
      z1: piece.z1 + by,
      piece,
      cls,
      name,
      ...(owner !== undefined ? { owner } : {}),
      box: boxOf(piece.poly),
    });
  }

  /**
   * What, of `classes`, a piece of `owner`'s trim would stand in, or `null`: of all it meets, the
   * name that sorts first, so the answer never depends on the order the plan writes its openings in
   * (review of PR #732, B1). {@link UNREAD} where a curved piece is too dear to read.
   */
  clash(owner: string, piece: Piece, classes: readonly ObstacleClass[]): string | null {
    const box = boxOf(piece.poly);
    let first: string | null = null;
    for (const cls of classes)
      for (const o of this.near.get(cls)?.near(box) ?? []) {
        if (first !== null && o.name >= first) continue;
        const meets = this.meets(o, owner, piece);
        if (meets === undefined) return UNREAD;
        if (meets) first = o.name;
      }
    return first;
  }

  /** The one obstacle of `cls` that a piece of `owner`'s trim would stand in; `null` where it meets none, or several. */
  only(owner: string, piece: Piece, cls: ObstacleClass): Piece | null {
    let one: Obstacle | null = null;
    for (const o of this.near.get(cls)?.near(boxOf(piece.poly)) ?? []) {
      if (!this.meets(o, owner, piece)) continue;
      if (one) return null;
      one = o;
    }
    return one?.piece ?? null;
  }

  /** `undefined`: a curved piece, and the allowance does not reach. */
  private meets(o: Obstacle, owner: string, piece: Piece): boolean | undefined {
    if (o.owner === owner) return false;
    const by = this.down(owner);
    if (!(o.z1 > piece.z0 + by && o.z0 < piece.z1 + by)) return false;
    if (!o.curved && !piece.curved) return overlapArea(o.poly, piece.poly) > CLASH_UM2;
    const shared = this.paid.shared(piece.poly, o.poly);
    return shared === undefined ? undefined : shared > CLASH_UM2;
  }
}

/** Furniture lower than this (mm) lies flat on the floor (a rug, a mat): trim passes through it. */
export const FLAT_MM = 50;

const STATIC: readonly ObstacleClass[] = ["wall", "column", "furniture", "opening"];
const TRIM: readonly ObstacleClass[] = ["trim"];

/**
 * A storey's fixed obstacles (review of PR #729, M2, m4, m7; RM8.6b n2, n3): its wall bodies and
 * columns, its furniture at the heights it is built to (a piece lower than `FLAT_MM`, a rug or a
 * mat, is passed through), and each opening's doorway, its cut and a casing's depth off each face,
 * from its sill to its head.
 */
function fixedObstacles(
  level: Level,
  furnitureZ: (f: Level["furniture"][number]) => [number, number],
  down: (opening: string) => number,
): Obstacles {
  const site = new Obstacles(down);
  const UP = Number.POSITIVE_INFINITY;
  for (const w of level.walls) for (const b of w.body) site.add("wall", "wall", { poly: b, z0: -UP, z1: UP });
  for (const c of level.columns)
    site.add("column", "column", {
      poly: boxPoly(c.at[0], c.at[1], c.at[0] + c.size.w, c.at[1] + c.size.h),
      z0: -UP,
      z1: UP,
    });
  for (const f of level.furniture) {
    const [z0, z1] = furnitureZ(f);
    if (z1 - z0 < FLAT_MM * MM) continue;
    for (const poly of standsOn(f)) site.add("furniture", `furniture ${f.id}`, { poly, z0, z1 });
  }
  const thick = new Map(level.walls.map((w) => [w.id, w.thickness] as const));
  const reach = OPENING_DETAIL.casingProud(Number.POSITIVE_INFINITY) * MM;
  for (const b of level.openings) {
    const fb = jambFrame(b);
    const hb = (thick.get(b.host) ?? 0) / 2 + reach;
    if (!fb) continue;
    // A corner partner touches this cut on the mitre. Only a free jamb has a clearance past it.
    const ends =
      b.kind === "window" &&
      b.jambForm !== "parallel" &&
      b.cut.length === 4 &&
      !cutSector(b.cut, b.jambs, b.centre, b.jambForm, b.hostCircle)
        ? cutEnds(b, fb.w)
        : null;
    const band = jambBand(fb, -hb, hb, 0, ends);
    site.add("opening", `opening ${b.id}`, { poly: band, z0: b.sill, z1: b.head }, b.id);
    site.add("doorway", `opening ${b.id}`, { poly: band, z0: -UP, z1: UP }, b.id);
    site.add("jamb", `opening ${b.id}`, { poly: jambBand(fb, -hb, hb, MM, ends), z0: -UP, z1: UP }, b.id);
  }
  return site;
}

/**
 * Each opening's doorway as a curved sill or board meets it: on a curved host the band of its arc between the jambs'
 * points on the centreline, its ends radial. A door or a cased opening there has parallel jambs, which leave the
 * band's ends by a little at the two faces and meet them on the centreline. The `doorway` of `fixedObstacles` lies
 * along the chord between the jambs, which a wide opening on an arc stands far off.
 */
function curvedDoorways(level: Level, down: (opening: string) => number, paid: SlabCuts): Obstacles {
  const site = new Obstacles(down, paid);
  const UP = Number.POSITIVE_INFINITY;
  const thick = new Map(level.walls.map((w) => [w.id, w.thickness] as const));
  const reach = OPENING_DETAIL.casingProud(Number.POSITIVE_INFINITY) * MM;
  for (const b of level.openings) {
    const f = jambFrame(b);
    if (!f) continue;
    const h = (thick.get(b.host) ?? 0) / 2 + reach;
    const arc = cutSector(b.cut, b.jambs, b.centre, b.hostCircle ? "radial" : b.jambForm, b.hostCircle);
    const poly = arc ? sectorBand(arc, Math.max(-arc.r, -h), h) : jambBand(f, -h, h, 0);
    site.add("doorway", `opening ${b.id}`, { poly, z0: -UP, z1: UP }, b.id);
  }
  return site;
}

/** An opening's cut, as {@link cutOverlap} looks for it. */
interface Cut {
  id: string;
  poly: Polygon;
  box: ReturnType<typeof boxOf>;
}

/**
 * The other opening of the storey whose cut overlaps this one's (two walls drawn over each other,
 * each with its opening there), or `null`: such an opening gets no trim, since each one's lining
 * would stand in the other's.
 */
function cutOverlap(o: Opening, cuts: BoxTree<Cut>): string | null {
  const own = { outer: o.cut };
  // Of all it overlaps, the id that sorts first: never the order the plan writes them in.
  let first: string | null = null;
  for (const { id, poly } of cuts.near(boxOf(own))) {
    if (id === o.id || (first !== null && id >= first)) continue;
    if (overlapArea(poly, own) > CLASH_UM2) first = id;
  }
  return first;
}

/** A wall body of the storey, as {@link bareEnds} looks for it. */
interface Body {
  id: string;
  poly: Polygon;
  height: number;
  thickness: number;
  box: ReturnType<typeof boxOf>;
}

/** The storey's wall bodies, indexed when first asked for. */
function wallBodies(level: Level): () => BoxTree<Body> {
  let index: BoxTree<Body> | undefined;
  return () => {
    if (index) return index;
    index = new BoxTree<Body>();
    for (const { id, body, height, thickness } of level.walls)
      for (const poly of body) index.add({ id, poly, height, thickness, box: boxOf(poly) });
    return index;
  };
}

/** How far past a wall's face (µm) another wall must reach for the face there to be that wall's. */
const FACE_UM = 10 * MM;

/**
 * A wall met past one face of this one leads on from the opening when its line turns off by less than this (cosine):
 * at 75° and more its side is close to flush with the opening's end, and is what the opening ends on.
 */
const LEADS_ON = Math.cos((75 * Math.PI) / 180);

/**
 * The ends of an opening as high as its wall that have nothing of this wall to line (card RM8.6c), each as the ledger
 * says it, `null` where a piece is left: none of the wall is left there, or another wall crosses it there. The opening
 * then ends on the side of another wall, or on nothing, and a lining would stand alone on a plain face. Read from the
 * shape of the walls that reach the head, not from whose they are. A millimetre past the jamb, or a little more where the
 * other wall's side is up to 15° off square, and with no more than a millimetre of this wall left before it,
 * - nothing is wall: `no wall`;
 * - another wall runs on past both faces of this one: its side is the end;
 * - one does past one face alone. Where it turns off by less than 75° (`LEADS_ON`) it is this wall's next stretch, and a
 *   piece is left. Otherwise it is a wall across the end of this one (a corner), unless this one goes on behind it: as
 *   far on as it is thick, measured on the slant, there is wall on this line and none beside it (a thicker wall in
 *   line, flush on one face, has wall beside it there).
 *
 * Not told apart: a wall in line that stands out by 10 mm or less past a face (`FACE_UM`) reads as this one going on;
 * and a second wall close behind the one across, at the very point looked at, reads as a thicker wall in line does.
 *
 * `t` is the wall's thickness, `head` the opening's (µm over the floor) where it is built, as the walls' heights are:
 * a wall that went to the ground took its openings along. Seven points an end at most.
 */
function bareEnds(o: Opening, t: number, head: number, walls: BoxTree<Body>): [string | null, string | null] {
  const f = jambFrame(o);
  if (!f) return [null, null];
  const sector = cutSector(o.cut, o.jambs, o.centre, o.jambForm, o.hostCircle);
  const [j0, j1] = o.jambs;
  /** At jamb `k`: the way out of the opening along the wall, and the `+v` side across it. */
  const axes = (k: 0 | 1): { out: Pt; side: Pt } => {
    const away = k === 0 ? -1 : 1;
    let [ux, uy] = [(j1[0] - j0[0]) / f.w, (j1[1] - j0[1]) / f.w];
    if (sector) {
      // Square to the arc at its jamb. The chord between the two points the other way past half a turn.
      const turn = Math.sign(sector.sweep);
      const j = o.jambs[k];
      const r = Math.hypot(j[0] - sector.c[0], j[1] - sector.c[1]) || 1;
      [ux, uy] = [(-turn * (j[1] - sector.c[1])) / r, (turn * (j[0] - sector.c[0])) / r];
    }
    return { out: [ux * away, uy * away], side: [-uy, ux] };
  };
  /** The walls at the point `d` past jamb `k` along the wall, round its arc if it has one, and `v` off the centreline. */
  const at = (k: 0 | 1, d: number, v: number): Body[] => {
    const j = o.jambs[k];
    const { out, side } = axes(k);
    let p: Pt = [roundUm(j[0] + out[0] * d + side[0] * v), roundUm(j[1] + out[1] * d + side[1] * v)];
    if (sector) {
      const [x, y] = [j[0] + side[0] * v - sector.c[0], j[1] + side[1] * v - sector.c[1]];
      const a = ((k === 0 ? -1 : 1) * Math.sign(sector.sweep) * d) / sector.r;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      p = [roundUm(sector.c[0] + x * cos - y * sin), roundUm(sector.c[1] + x * sin + y * cos)];
    }
    return walls
      .near([p[0], p[1], p[0], p[1]])
      .filter(
        (b) =>
          b.height >= head &&
          where(p, b.poly.outer) !== false &&
          !(b.poly.holes ?? []).some((h) => where(p, h) === true),
      );
  };
  /**
   * How the side of `b` that faces the opening runs, `v` off the centreline and at most `within` past the jamb: the sine
   * and cosine of the angle it turns off this wall's line by, going away from that line, and how much of this wall it
   * leaves between the jamb and itself on that line. Square across at the jamb where no such side is found.
   */
  const slant = (b: Body, k: 0 | 1, v: number, within: number): { sin: number; cos: number; left: number } => {
    const j = o.jambs[k];
    const { out, side } = axes(k);
    const local = (p: Pt): Pt => {
      const [x, y] = [p[0] - j[0], p[1] - j[1]];
      return [x * out[0] + y * out[1], (x * side[0] + y * side[1]) * Math.sign(v)];
    };
    const h = Math.abs(v);
    let near = Number.NEGATIVE_INFINITY;
    let found = { sin: 1, cos: 0, left: 0 };
    // A closed wall's inner side is its hole's ring.
    for (const r of [b.poly.outer, ...(b.poly.holes ?? [])]) {
      const ring = r.map(local);
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length] as Pt;
        const [lo, hi] = p[1] < q[1] ? [p, q] : [q, p];
        if (lo[1] > h || hi[1] <= h) return;
        const [du, dv] = [hi[0] - lo[0], hi[1] - lo[1]];
        const u = lo[0] + (du * (h - lo[1])) / dv;
        if (u > within + MM || u <= near) return;
        near = u;
        const len = Math.hypot(du, dv);
        found = { sin: dv / len, cos: du / len, left: u - (du * h) / dv };
      });
    }
    return found;
  };
  const end = (k: 0 | 1): string | null => {
    let low = -t / 2,
      high = t / 2;
    const chord = o.jambForm === "parallel";
    if (chord) {
      // Probe just beyond the two actual ends of the jamb. A chord crosses
      // the band obliquely, so half the thickness may still be inside it.
      let lo = Infinity,
        hi = -Infinity;
      for (const p of o.cut) {
        const [u, v] = toFrame(o, p);
        if (Math.abs(u - k * f.w) > EDGE_UM) continue;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      if (!(lo < hi)) return "no wall";
      low = lo;
      high = hi;
    }
    const middle = (low + high) / 2;
    if (!at(k, MM, middle).length) return "no wall";
    const reach = Math.max(high, -low) + FACE_UM;
    // A side a little off square starts a little further on there than at the jamb.
    const within = reach * LEADS_ON + MM;
    const beside = (v: number) =>
      [...new Set([...at(k, MM, v), ...at(k, within, v)])]
        .filter((b) => !chord || b.id !== o.host)
        .map((b) => ({ b, v, ...slant(b, k, v, within) }))
        .filter((m) => m.left <= MM);
    const [plus, minus] = [beside(high + FACE_UM), beside(low - FACE_UM)];
    const met = [...plus, ...minus];
    if (met.length === 0) return null;
    if (plus.length === 0 || minus.length === 0) {
      if (met.some((m) => m.cos > LEADS_ON)) return null;
      const past = maxOf(met.map((m) => (m.b.thickness + reach * Math.max(0, m.cos)) / m.sin)) + FACE_UM;
      if (at(k, past, middle).length > 0 && at(k, past, (met[0] as { v: number }).v).length === 0) return null;
    }
    return `wall ${met.map((m) => m.b.id).sort()[0]}`;
  };
  return [end(0), end(1)];
}

/** A lining of thickness `l` on a curved host: the jambs of `at` and the head, across `[v0, v1]`. */
function curvedLining(
  sector: CutSector,
  l: number,
  bands: ReadonlyArray<readonly [number, number]>,
  z0: number,
  head: number,
  withHead: boolean,
  prism: Prism,
  at: readonly [boolean, boolean] = [true, true],
): Array<Shell | null> {
  const f = Math.min(0.5, l / (sector.r * Math.abs(sector.sweep)));
  return bands.flatMap(([v0, v1]) => [
    ...(at[0] ? [prism(sectorBand(sector, v0, v1, 0, f), z0, head)] : []),
    ...(at[1] ? [prism(sectorBand(sector, v0, v1, 1 - f, 1), z0, head)] : []),
    ...(withHead && f < 0.5 ? [prism(sectorBand(sector, v0, v1, f, 1 - f), head - l, head)] : []),
  ]);
}

/** The extruder `build.ts` counts degenerate holes with. */
export type Prism = (poly: Polygon, z0: number, z1: number) => Shell | null;

/** One opening the storey's trim is built for. */
export interface TrimInput {
  o: Opening;
  /** The host's thickness (µm). */
  t: number;
  /** The head as built (µm over `e`; the opening's head capped at the host's built top). */
  head: number;
  /** The host's built top over the opening (µm over `e`). */
  top: number;
  /** The local limit over one piece of trim and what set it, from the same probe. */
  topAt: (poly: Polygon, wallBand: () => Polygon) => { height: number; under: string };
}

/** An opening's trim: its parts (each a part of its node) and the ledger rows that say what was assumed. */
export interface TrimResult {
  parts: TrimPart[];
  ledger: Assumption[];
  /** How many of the parts' `null` shells were refused for the size of their caps, not as degenerate (card RM9.570). */
  tooLarge?: number;
}

const END = ["start", "end"] as const;

/** A casing's face, as planned: its legs and head piece before anything is decided. */
interface Face {
  s: 1 | -1;
  name: "+face" | "-face";
  v0: number;
  v1: number;
  /** Each leg's candidate piece, and whether it stands: `false` from the start at a bare end (`bareEnds`). */
  legs: [Piece, Piece];
  keep: [boolean, boolean];
  /** The head piece's two ends past the jambs and its span between them, when it has one. */
  ends: [Piece, Piece] | null;
  mid: Piece | null;
  endKeep: [boolean, boolean];
  midKeep: boolean;
  /** How far the leg and the head piece go past each jamb: a casing's width, or half of a pier two doorways share. */
  past: [number, number];
}

interface DoorPlan {
  kind: "door";
  input: TrimInput;
  f: JambFrame;
  result: TrimResult;
  faces: Face[];
  omitted: string[];
  /** The legs it shares with the doorway across a pier (`pierLeg`), as the ledger says them. */
  shared: Array<{ leg: string; width: number }>;
  c: number;
  p: number;
}

/** Between two linear ends. A narrow return can run out before a projecting
 * board or the clearance past the wall face does. Stop at the tip in that case. */
function bandBetween(
  f: JambFrame,
  v0: number,
  v1: number,
  start: (v: number) => number,
  end: (v: number) => number,
): Polygon {
  const [a, b, c, d] = [start(v0), end(v0), end(v1), start(v1)];
  const w0 = b - a;
  const w1 = c - d;
  if (w0 > 0 !== w1 > 0) {
    const v = v0 + ((v1 - v0) * w0) / (w0 - w1);
    const tip = f.at(start(v), v);
    return { outer: w0 > 0 ? [f.at(a, v0), f.at(b, v0), tip] : [tip, f.at(c, v1), f.at(d, v1)] };
  }
  return { outer: [f.at(a, v0), f.at(b, v0), f.at(c, v1), f.at(d, v1)] };
}

/** Extend only a free end by `past`. A corner end follows the cut at each depth. */
function jambBand(f: JambFrame, v0: number, v1: number, past: number, ends?: ReturnType<typeof cutEnds>): Polygon {
  return bandBetween(
    f,
    v0,
    v1,
    (v) => (ends?.mitred[0] ? ends.u(0, v) : -past),
    (v) => (ends?.mitred[1] ? ends.u(1, v) : f.w + past),
  );
}

/** A leg or horn can meet its room at just the inside corner. Ask which rooms
 * screen a carried roof over the opening and both ends together.
 * A mitred end stops at the mitre. Heights still use each piece's own footprint. */
function trimBand(f: JambFrame, half: number, past: number, ends?: ReturnType<typeof cutEnds>): () => Polygon {
  let band: Polygon | undefined;
  return () => (band ??= jambBand(f, -half, half, past, ends));
}

/** A window's sill or board, as planned: its span between the jambs, and its horn past each. */
interface Slab {
  part: "sill" | "board";
  core: Piece;
  horns: [Piece | null, Piece | null];
  hornKeep: [boolean, boolean];
  hornWhy: [string, string];
  coreKeep: boolean;
  coreWhy: string;
  /** The built polygon, once decided. */
  built: Polygon | null;
  thickness: number;
}

interface WindowPlan {
  kind: "window";
  input: TrimInput;
  wallBand: () => Polygon;
  result: TrimResult;
  slabs: Slab[];
  /** Builds the window's trim as decided (the reveal's foot is the board's top, if it stands). */
  finish: () => void;
}

/**
 * The trim of every opening of a storey (product-roadmap RM8.6, RM8.6b), decided all at once so it
 * never depends on the order the plan writes its openings in (review of PR #729, S1):
 *
 * 0. A cased opening as high as its wall plans nothing at an end where none of its wall is left or another wall
 *    crosses it (`bareEnds`).
 * 1. Each doorway's casing legs are tested against the storey's fixed obstacles (`fixedObstacles`)
 *    and every OTHER doorway's casing legs as planned. A leg that meets one is left out, never
 *    shortened; two legs that meet each other are both left out, so neither doorway wins by coming
 *    first and a symmetric plan stays symmetric. Except where the two stand on one pier, between two
 *    doorways of one wall, at least one casing wide and narrower than two, and meet nothing else:
 *    then each is built to the pier's middle, and the two are one leg as wide as the pier (card RM8.6c).
 * 2. Each head piece's two ends past the jambs, one at a time (S3): an end is cut back to its jamb
 *    when its leg was left out, or when it meets a fixed obstacle (a neighbour's doorway above this
 *    one's head, a wall, a column, tall furniture); its span between the jambs is left out when it
 *    meets a fixed obstacle. Another doorway's casing cannot reach either: an end stands over its own
 *    leg, which met that casing first, and the span over its own doorway, which that casing's leg met
 *    first.
 * 3. Only then each window's sill and board, a casing beating a horn: each horn past a jamb is cut
 *    back when it meets a neighbour's jamb (`jamb`), any built casing, or another window's sill or
 *    board as planned (both cut); a sill or board whose span meets a neighbour's doorway
 *    (`doorway`), a built casing or another window's span is left out. The reveal stands on the
 *    board, or on the sill block when the board is left out.
 *
 * Every omission is ledgered with what it met, end by end.
 *
 * The parts are all built here, before any is given a node. `refused`, when given, is how many shells `prism` has
 * refused so far for the size of their caps: each opening's result carries its own count of them (`tooLarge`), so
 * that the reason stays with the opening whose part it was. `paid` is what reading a curved sill or board against its
 * neighbours may spend.
 */
export function storeyTrim(
  level: Level,
  inputs: readonly TrimInput[],
  e: number,
  build: Prism,
  furnitureZ: (f: Level["furniture"][number]) => [number, number],
  down: (opening: string) => number = () => 0,
  refused?: () => number,
  paid = new SlabCuts(),
): Map<string, TrimResult> {
  const sideOf = windowSides(level);
  const site = fixedObstacles(level, furnitureZ, down);
  const out = new Map<string, TrimResult>();
  /** The opening whose part is being built. */
  let owner = "";
  const prism: Prism = (poly, z0, z1) => {
    const before = refused?.() ?? 0;
    const shell = build(poly, z0, z1);
    const result = out.get(owner);
    if (refused && result && refused() > before) result.tooLarge = (result.tooLarge ?? 0) + refused() - before;
    return shell;
  };
  const doors: DoorPlan[] = [];
  const windows: WindowPlan[] = [];
  const cuts = new BoxTree<Cut>();
  for (const { id, cut } of level.openings) cuts.add({ id, poly: { outer: cut }, box: boxOf({ outer: cut }) });
  const walls = wallBodies(level);
  for (const input of inputs) {
    // The result is made before its first part: a part built while planning is counted against it too.
    const result: TrimResult = { parts: [], ledger: [] };
    out.set(input.o.id, result);
    owner = input.o.id;
    const plan =
      input.o.kind === "window"
        ? planWindow(input, sideOf, cuts, e, prism, result)
        : planDoor(input, cuts, walls, e, prism, down(input.o.id), result);
    if (plan.kind === "door") doors.push(plan);
    else if (plan.kind === "window") windows.push(plan);
  }
  // 1. Legs: against the fixed obstacles and every other doorway's legs as planned.
  const plannedLegs = new Obstacles(down);
  for (const d of doors)
    for (const face of d.faces)
      face.legs.forEach((leg, k) => {
        if (face.keep[k]) plannedLegs.add("trim", `casing ${d.input.o.id}`, leg, d.input.o.id);
      });
  /** Each leg by the piece it is planned as, with its doorway, its face and its end. */
  const legs = new Map<Piece, PlannedLeg>();
  for (const d of doors)
    for (const face of d.faces)
      for (const k of [0, 1] as const) if (face.keep[k]) legs.set(face.legs[k], { d, face, k, leg: face.legs[k] });
  // Settled for all of them first: halving one must not change what the next one meets.
  const piers = new Map<Piece, number>();
  for (const own of legs.values()) {
    const { d, leg } = own;
    const met = plannedLegs.only(d.input.o.id, leg, "trim");
    const other = met && legs.get(met);
    if (!other || plannedLegs.only(other.d.input.o.id, other.leg, "trim") !== leg) continue;
    if ([own, other].some((x) => site.clash(x.d.input.o.id, x.leg, STATIC))) continue;
    const pier = pierLeg(own, other);
    if (pier !== undefined) piers.set(leg, pier);
  }
  for (const d of doors) {
    const id = d.input.o.id;
    for (const face of d.faces)
      face.legs.forEach((leg, k) => {
        if (!face.keep[k]) return;
        const pier = piers.get(leg);
        if (pier !== undefined) {
          const of = legs.get(plannedLegs.only(id, leg, "trim") as Piece) as PlannedLeg;
          const width = Math.floor(pier / 2) / MM;
          d.shared.push({ leg: `${face.name}:${END[k]}:casing ${of.d.input.o.id}`, width });
          narrow(d, face, k as 0 | 1, Math.floor(pier / 2));
          return;
        }
        const what = site.clash(id, leg, STATIC) ?? plannedLegs.clash(id, leg, TRIM);
        if (what) {
          face.keep[k] = false;
          d.omitted.push(`${face.name}:${END[k]}:${what}`);
        }
      });
  }
  // 2. Head pieces: their ends one at a time, then their spans, against the fixed obstacles.
  for (const d of doors) {
    const id = d.input.o.id;
    for (const face of d.faces) {
      if (!face.ends || !face.mid) continue;
      const heads: string[] = [];
      face.ends.forEach((end, k) => {
        if (!face.keep[k]) {
          face.endKeep[k] = false;
          return;
        }
        const what = site.clash(id, end, STATIC);
        if (what) {
          face.endKeep[k] = false;
          heads.push(`${face.name}:head-${END[k]}:${what}`);
        }
      });
      const what = site.clash(id, face.mid, STATIC);
      if (what) {
        // Its span left out: the whole head piece goes, so its ends' rows would say nothing more.
        face.midKeep = false;
        d.omitted.push(`${face.name}:head:${what}`);
      } else pushAll(d.omitted, heads);
    }
  }
  const casings = new Obstacles(down, paid);
  for (const d of doors) {
    owner = d.input.o.id;
    finishDoor(d, casings, e, prism);
  }
  // 3. Sills and boards: a casing beats a horn; two windows' horns or spans that meet are both cut.
  const plannedSlabs = new Obstacles(down, paid);
  const plannedCores = new Obstacles(down, paid);
  for (const w of windows)
    for (const sl of w.slabs) {
      plannedCores.add("trim", `${sl.part} ${w.input.o.id}`, sl.core, w.input.o.id);
      plannedSlabs.add("trim", `${sl.part} ${w.input.o.id}`, sl.core, w.input.o.id);
      for (const h of sl.horns) if (h) plannedSlabs.add("trim", `${sl.part} ${w.input.o.id}`, h, w.input.o.id);
    }
  const NEAR: readonly ObstacleClass[] = ["jamb"];
  const arcs = windows.some((w) => w.slabs.some((sl) => sl.core.curved)) ? curvedDoorways(level, down, paid) : site;
  for (const w of windows) {
    const id = w.input.o.id;
    const obstruction = (piece: Piece) => {
      const { height, under } = w.input.topAt(piece.poly, w.wallBand);
      return height < piece.z1 ? under : null;
    };
    for (const sl of w.slabs) {
      sl.horns.forEach((h, k) => {
        if (!h) return;
        const what =
          obstruction(h) ?? site.clash(id, h, NEAR) ?? casings.clash(id, h, TRIM) ?? plannedSlabs.clash(id, h, TRIM);
        if (what) {
          sl.hornKeep[k] = false;
          sl.hornWhy[k] = what;
        }
      });
      const what =
        obstruction(sl.core) ??
        (sl.core.curved ? arcs : site).clash(id, sl.core, ["doorway"]) ??
        casings.clash(id, sl.core, TRIM) ??
        plannedCores.clash(id, sl.core, TRIM);
      if (what) {
        sl.coreKeep = false;
        sl.coreWhy = what;
      }
    }
  }
  for (const w of windows) {
    owner = w.input.o.id;
    w.finish();
  }
  return out;
}

/** A casing leg as planned: its doorway, its face, which jamb it stands at and its piece. */
interface PlannedLeg {
  d: DoorPlan;
  face: Face;
  k: 0 | 1;
  leg: Piece;
}

/**
 * The width (µm) of the pier the legs `a` and `b` share, `undefined` where they share none: two doorways of one
 * wall, the legs on the same face of it and either side of one pier at least a casing wide (card RM8.6c).
 */
function pierLeg(a: PlannedLeg, b: PlannedLeg): number | undefined {
  const [o, p] = [a.d.input.o, b.d.input.o];
  if (o.host !== p.host) return undefined;
  const [u, v] = toFrame(o, p.jambs[b.k]);
  const [far, w] = toFrame(o, p.jambs[(1 - b.k) as 0 | 1]);
  // On one straight run (a wall's two runs at a corner are not), the same side of the wall for both frames.
  if (Math.abs(v) > MM || Math.abs(w) > MM) return undefined;
  if (a.face.s !== b.face.s * (far > u === b.k < 1 ? 1 : -1)) return undefined;
  const pier = a.k === 0 ? -u : u - a.d.f.w;
  // Measured the same from either doorway, whatever their frames round to.
  const wide = Math.round(pier);
  return wide + EDGE_UM >= Math.min(a.d.c, b.d.c) ? wide : undefined;
}

/** Ends `face`'s leg at jamb `k`, and its head piece there, `past` µm from the jamb. */
function narrow(d: DoorPlan, face: Face, k: 0 | 1, past: number): void {
  const { w, quad } = d.f;
  const poly = k === 0 ? quad(-past, 0, face.v0, face.v1) : quad(w, w + past, face.v0, face.v1);
  face.past[k] = past;
  face.legs[k] = { ...face.legs[k], poly };
  if (face.ends) face.ends[k] = { ...face.ends[k], poly };
}

/** Clip the actual cut to a strip parallel to the jambs. Keep both curved
 * faces, including any change of radius under the head. Coordinates are µm. */
function liningStrip(o: Opening, lo: number, hi: number): Polygon {
  const clip = (ring: readonly Pt[], edge: number, sign: number): Pt[] => {
    const out: Pt[] = [];
    for (const [i, p] of ring.entries()) {
      const q = ring[(i + 1) % ring.length]!;
      const a = (toFrame(o, p)[0] - edge) * sign;
      const b = (toFrame(o, q)[0] - edge) * sign;
      if (a >= -1) out.push(p);
      if ((a > 1 && b < -1) || (a < -1 && b > 1)) {
        const f = a / (a - b);
        out.push([roundUm(p[0] + f * (q[0] - p[0])), roundUm(p[1] + f * (q[1] - p[1]))]);
      }
    }
    return out;
  };
  return { outer: clip(clip(o.cut, lo, 1), hi, -1) };
}

/** Plans a doorway's lining (built at once: it stands in its own cut) and its casing's candidates. */
function planDoor(
  input: TrimInput,
  cuts: BoxTree<Cut>,
  walls: () => BoxTree<Body>,
  e: number,
  prism: Prism,
  down: number,
  result: TrimResult,
): DoorPlan | { kind: "none"; result: TrimResult } {
  const { o, t, head, top } = input;
  const { parts, ledger } = result;
  const f = jambFrame(o);
  if (!f) return { kind: "none", result };
  const tm = t / MM;
  const kind = o.kind;
  const door = kind === "door";
  const sector = cutSector(o.cut, o.jambs, o.centre, o.jambForm, o.hostCircle);
  // No trim where it cannot stand: a cut another opening's overlaps, or a door on a curved host,
  // whose closed leaf is the chord between its jambs (inside the arc's lining).
  const blocked = cutOverlap(o, cuts);
  if (blocked || (door && (sector || o.jambForm === "parallel"))) {
    ledger.push({
      kind,
      id: o.id,
      field: "trim",
      value: blocked ? `cut overlaps ${blocked}` : "curved host",
      provenance: "default",
      rule: "door-trim-omitted",
    });
    return { kind: "none", result };
  }
  const l = OPENING_DETAIL.lining(tm) * MM;
  const slot = (OPENING_DETAIL.slot * MM) / 2;
  const half = t / 2;
  const [near, far] = frameSides(o, half, half);
  const leafAt = o.frame?.offset ?? 0;
  // At a written frame the lining is the stop the leaf closes on: none on the side a swung leaf opens to, where it
  // would stand in the leaf's way.
  const opens = o.frame && o.leaves?.length ? (o.swing === "out" ? -1 : 1) : 0;
  const z0 = e + o.sill;
  const zh = e + head;
  const withHead = head < top;
  const bare = door || withHead ? ([null, null] as const) : bareEnds(o, t, head + down, walls());
  if (bare.some((x) => x !== null))
    ledger.push({
      kind,
      id: o.id,
      field: "trim",
      value: bare.flatMap((x, k) => (x === null ? [] : [`${END[k]}:${x}`])),
      provenance: "default",
      rule: "opening-end-bare",
    });
  if (bare.every((x) => x !== null)) return { kind: "none", result };
  const stands: [boolean, boolean] = [bare[0] === null, bare[1] === null];
  // A door's lining is in two halves either side of its leaf's slot; a cased opening's is whole.
  const bands: Array<[number, number]> = door
    ? (
        [
          [near, leafAt - slot, -1],
          [leafAt + slot, far, 1],
        ] as const
      ).flatMap(([a, b, s]): Array<[number, number]> => (b - a >= MM && s !== opens ? [[a, b]] : []))
    : [[-half, half]];
  // What the row says is what was built: no head where the sides leave no room for one (card RM9.1058).
  let headBuilt = false;
  const headOf = (shell: Shell | null): Shell | null => {
    if (shell) headBuilt = true;
    return shell;
  };
  const headed = withHead && f.w > 2 * l;
  const perBand = stands.filter(Boolean).length;
  const lining: Array<Shell | null> =
    o.jambForm === "parallel"
      ? [
          ...(stands[0] ? [prism(liningStrip(o, 0, l), z0, zh)] : []),
          ...(stands[1] ? [prism(liningStrip(o, f.w - l, f.w), z0, zh)] : []),
          ...(headed ? [headOf(prism(liningStrip(o, l, f.w - l), zh - l, zh))] : []),
        ]
      : sector
        ? // One band, a cased opening's: the sides that stand, then the head.
          curvedLining(sector, l, bands, z0, zh, withHead, prism, stands).map((s, i) => (i < perBand ? s : headOf(s)))
        : bands.flatMap(([v0, v1]) => [
            ...(stands[0] ? [prism(f.quad(0, l, v0, v1), z0, zh)] : []),
            ...(stands[1] ? [prism(f.quad(f.w - l, f.w, v0, v1), z0, zh)] : []),
            ...(headed ? [headOf(prism(f.quad(l, f.w - l, v0, v1), zh - l, zh))] : []),
          ]);
  if (lining.length) parts.push({ part: "lining", shells: lining });
  const built = lining.some((s) => s !== null);
  ledger.push({
    kind,
    id: o.id,
    field: "lining_mm",
    value: built
      ? {
          thickness: l / MM,
          ...(door ? { slot: OPENING_DETAIL.slot } : {}),
          head: headBuilt,
          ...(o.frame ? { depths: bands.map(([a, b]) => (b - a) / MM) } : {}),
        }
      : "omitted",
    provenance: "default",
    rule: built ? "door-lining-default" : "door-lining-omitted",
  });
  // The casing, on each face the kind takes it on.
  const why = o.doorKind === "garage" ? "garage" : sector || o.jambForm === "parallel" ? "curved" : null;
  if (why) {
    ledger.push({ kind, id: o.id, field: "casing", value: why, provenance: "default", rule: "door-casing-omitted" });
    return { kind: "none", result };
  }
  const c = OPENING_DETAIL.casingWidth(tm) * MM;
  const p = OPENING_DETAIL.casingProud(tm) * MM;
  // A barn door's panel hangs on its `swing` face (the core's `door-panels.ts`): `in` is `+v`.
  const panel = o.doorKind === "barn" ? (o.swing === "out" ? -1 : 1) : 0;
  const omitted: string[] = [];
  const faces: Face[] = [];
  const wallBand = trimBand(f, half, c);
  for (const s of [1, -1] as const) {
    const name: Face["name"] = s > 0 ? "+face" : "-face";
    if (s === panel) {
      omitted.push(`${name}:barn`);
      continue;
    }
    // A casing covers the joint of a frame flush with its face, and there is none round a frame set back.
    if ((s > 0 ? half - far : half + near) >= MM) {
      omitted.push(`${name}:set back`);
      continue;
    }
    const [v0, v1] = s > 0 ? [half, half + p] : [-half - p, -half];
    // Each leg rests on its own half of the wall and projects past that face.
    // Only the lower of this face's ends limits its single horizontal bar.
    const over = (a: number, b: number) => input.topAt(f.quad(a, b, Math.min(0, v0), Math.max(0, v1)), wallBand).height;
    const start = over(-c, 0);
    const end = over(f.w, f.w + c);
    const barTop = Math.min(head + c, top, start, end, over(0, f.w));
    const bar = barTop > head;
    faces.push({
      s,
      name,
      v0,
      v1,
      legs: [
        { poly: f.quad(-c, 0, v0, v1), z0: o.sill, z1: Math.min(head, start) },
        { poly: f.quad(f.w, f.w + c, v0, v1), z0: o.sill, z1: Math.min(head, end) },
      ],
      keep: [...stands],
      ends: bar
        ? [
            { poly: f.quad(-c, 0, v0, v1), z0: head, z1: barTop },
            { poly: f.quad(f.w, f.w + c, v0, v1), z0: head, z1: barTop },
          ]
        : null,
      mid: bar ? { poly: f.quad(0, f.w, v0, v1), z0: head, z1: barTop } : null,
      endKeep: [true, true],
      midKeep: true,
      past: [c, c],
    });
  }
  return { kind: "door", input, f, result, faces, omitted, shared: [], c, p };
}

/** Builds a doorway's casing as decided, registers what stands in `casings`, and ledgers it. */
function finishDoor(d: DoorPlan, casings: Obstacles, e: number, prism: Prism): void {
  const { o, head } = d.input;
  const { f, c, p } = d;
  const shells: Array<Shell | null> = [];
  const id = o.id;
  for (const face of d.faces) {
    face.legs.forEach((leg, k) => {
      if (!face.keep[k]) return;
      shells.push(prism(leg.poly, e + leg.z0, e + leg.z1));
      casings.add("trim", `casing ${id}`, leg, id);
    });
    if (face.mid && face.midKeep) {
      const barTop = face.mid.z1;
      const u0 = face.endKeep[0] ? -face.past[0] : 0;
      const u1 = face.endKeep[1] ? f.w + face.past[1] : f.w;
      const bar = { poly: f.quad(u0, u1, face.v0, face.v1), z0: head, z1: barTop };
      shells.push(prism(bar.poly, e + head, e + barTop));
      casings.add("trim", `casing ${id}`, bar, id);
    }
  }
  const { parts, ledger } = d.result;
  if (shells.length) {
    const [first, other] = d.faces;
    /** The heights of a face's legs, `null` for one that is not built. */
    const heights = (face: Face) => face.legs.map((l, k) => (face.keep[k] ? l.z1 / MM : null));
    /** Those lower than the head. A leg left out has its own row, and does not alone set the two faces apart. */
    const low = (face: Face) => heights(face).map((z) => (z !== null && z < head / MM ? z : null));
    const different =
      other && (Boolean(first?.mid) !== Boolean(other.mid) || low(other).some((z, k) => first && z !== low(first)[k]));
    parts.push({ part: "casing", shells });
    ledger.push({
      kind: o.kind,
      id,
      field: "casing_mm",
      value: {
        width: c / MM,
        proud: p / MM,
        head: d.faces.some((face) => face.mid !== null),
        ...(different
          ? {
              faces: d.faces.map((face) => ({
                face: face.name,
                legs: heights(face),
                head: face.mid !== null,
              })),
            }
          : first && low(first).some((z) => z !== null)
            ? { legs: heights(first) }
            : {}),
      },
      provenance: "default",
      rule: "door-casing-default",
    });
  }
  if (d.shared.length)
    ledger.push({
      kind: o.kind,
      id,
      field: "casing_on_pier",
      value: d.shared,
      provenance: "default",
      rule: "door-casing-shared",
    });
  if (d.omitted.length)
    ledger.push({
      kind: o.kind,
      id,
      field: "casing",
      value: d.omitted,
      provenance: "default",
      rule: "door-casing-omitted",
    });
}

/**
 * Plans a window's reveal, sill and board: the unsilled case, and the curved one with room in its cut, are built at
 * once.
 */
function planWindow(
  input: TrimInput,
  sideOf: ReturnType<typeof windowSides>,
  cuts: BoxTree<Cut>,
  e: number,
  prism: Prism,
  result: TrimResult,
): WindowPlan | { kind: "none"; result: TrimResult } {
  const { o, t, head, top } = input;
  const { parts, ledger } = result;
  const f = jambFrame(o);
  if (!f) return { kind: "none", result };
  const tm = t / MM;
  const half = t / 2;
  const [near, far] = frameSides(o, half, OPENING_DETAIL.frameHalfDepth * MM);
  /** The frame's face toward side `s` of the wall, and the wall left beyond it there. */
  const ff = (s: 1 | -1): number => (s > 0 ? far : -near);
  const room = (s: 1 | -1): number => half - ff(s);
  const inside = sideOf(o, t);
  ledger.push({
    kind: "window",
    id: o.id,
    field: "inside",
    value: inside === null ? "neither" : inside === "both" ? "both" : inside > 0 ? "+normal" : "-normal",
    provenance: "derived",
    rule: "window-inside-probe",
  });
  if (inside === null) return { kind: "none", result };
  const blocked = cutOverlap(o, cuts);
  if (blocked) {
    ledger.push({
      kind: "window",
      id: o.id,
      field: "trim",
      value: `cut overlaps ${blocked}`,
      provenance: "default",
      rule: "window-trim-omitted",
    });
    return { kind: "none", result };
  }
  const sector = cutSector(o.cut, o.jambs, o.centre, o.jambForm, o.hostCircle);
  // A curved host whose frame is flush with a face, or all but 1 mm: no sill or board has room in the cut there.
  const proud = sector !== null && (room(1) <= MM || room(-1) <= MM);
  const ends = sector ? null : cutEnds(o, f.w);
  const hasSill = o.sill > 0;
  const zs = e + o.sill;
  const zh = e + head;
  const withHead = head < top;
  const bt = OPENING_DETAIL.boardThickness(tm) * MM;
  const st = OPENING_DETAIL.sillThickness(tm) * MM;
  const rl = OPENING_DETAIL.reveal(tm) * MM;
  const sides: Array<1 | -1> = inside === "both" ? [1, -1] : [inside];
  // The reveal: the interior half (both halves of an interior window), from the board, if it stands
  // (RM8.6b n5), or the sill block, to the head; none at a mitred end, where the window turns the
  // corner and has no jamb.
  const reveal = (boardBuilt: boolean): void => {
    const shells: Array<Shell | null> = [];
    // What the row says is what was built: no side or head a micrometre deep that rounded away (card RM9.1049).
    let headBuilt = false;
    for (const s of sides) {
      if (sector ? room(s) > MM : room(s) >= MM) {
        const [v0, v1] = s > 0 ? [ff(s), half] : [-half, -ff(s)];
        const base = boardBuilt ? zs + bt : zs;
        if (sector) {
          // A millimetre off the frame: the arc's chords differ between the two bands, and the reveal
          // would otherwise overlap the frame by a sliver in the plane of its head.
          const k = sectorSign(o, sector);
          const [a, b] = s > 0 ? [ff(s) + MM, half] : [-half, -ff(s) - MM];
          const band = [a * k, b * k].sort((x, y) => x - y) as [number, number];
          // One band: its two sides, then its head.
          const built = curvedLining(sector, rl, [band], base, zh, withHead, prism);
          if (built[2]) headBuilt = true;
          pushAll(shells, built);
          continue;
        }
        const m0 = ends?.mitred[0] ?? false;
        const m1 = ends?.mitred[1] ?? false;
        // Clip both head and free jamb. On a short return even the jamb can reach the mitre.
        const band = m0 || m1 ? jambBand(f, v0, v1, 0, ends) : null;
        const line = (a: number, b: number, z: number): boolean => {
          const strip = f.quad(a, b, v0, v1);
          const poly = band ? insideCut(strip, band.outer) : strip;
          if (!poly) return false;
          const shell = prism(poly, z, zh);
          shells.push(shell);
          return shell !== null;
        };
        if (!m0) line(0, rl, base);
        if (!m1) line(f.w - rl, f.w, base);
        const [a, b] = [m0 ? 0 : rl, m1 ? f.w : f.w - rl];
        if (withHead && b > a && line(a, b, zh - rl)) headBuilt = true;
      }
    }
    // The reveal comes first among the window's parts and rows.
    // One of which nothing is left is no part, unless its caps were too large: that has a row of its own.
    const some = shells.some((s) => s !== null);
    if (some || (shells.length && result.tooLarge)) parts.unshift({ part: "reveal", shells });
    ledger.splice(1, 0, {
      kind: "window",
      id: o.id,
      field: "reveal_mm",
      value: some ? { thickness: rl / MM, head: headBuilt } : "omitted",
      provenance: "default",
      rule: "window-reveal-lining",
    });
  };
  if (inside === "both" || !hasSill) {
    reveal(false);
    ledger.push({
      kind: "window",
      id: o.id,
      field: "sill",
      value: inside === "both" ? "interior window" : "sill 0",
      provenance: "derived",
      rule: "window-sill-omitted",
    });
    return { kind: "none", result };
  }
  const sIn = inside;
  const sOut = -inside as 1 | -1;
  if (sector && !proud) {
    const k = sectorSign(o, sector);
    const band = (s: 1 | -1): [number, number] =>
      (s > 0 ? [ff(s) * k, half * k] : [-half * k, -ff(s) * k]).sort((a, b) => a - b) as [number, number];
    const [o0, o1] = band(sOut);
    const [i0, i1] = band(sIn);
    reveal(true);
    parts.push({ part: "sill", shells: [prism(sectorBand(sector, o0, o1), zs, zs + st)] });
    parts.push({ part: "board", shells: [prism(sectorBand(sector, i0, i1), zs, zs + bt)] });
    ledger.push({
      kind: "window",
      id: o.id,
      field: "sill_mm",
      value: { thickness: st / MM, board: bt / MM },
      provenance: "default",
      rule: "window-sill-curved-inside-cut",
    });
    return { kind: "none", result };
  }
  const proj = OPENING_DETAIL.sillProjection(tm) * MM;
  const horn = OPENING_DETAIL.sillHorn(tm) * MM;
  const over = OPENING_DETAIL.boardOverhang(tm) * MM;
  /** A slab on side `s` from the frame's face to `reach` past the wall's, its ends at `u0`/`u1`. */
  const quadAt = (s: 1 | -1, reach: number, u0: (v: number) => number, u1: (v: number) => number): Polygon => {
    const [va, vb] = s > 0 ? [ff(s), half + reach] : [-half - reach, -ff(s)];
    return bandBetween(f, va, vb, u0, u1);
  };
  /** The same along the arc of a thin curved host, from jamb to jamb. */
  const bandAt = (arc: CutSector, s: 1 | -1, reach: number): Polygon => {
    const k = sectorSign(o, arc);
    const [a, b] = [ff(s) * s * k, (half + reach) * s * k].sort((x, y) => x - y) as [number, number];
    return sectorBand(arc, Math.max(-arc.r, a), b);
  };
  const jamb0 = (v: number): number => (ends?.mitred[0] ? ends.u(0, v) : 0);
  const jamb1 = (v: number): number => (ends?.mitred[1] ? ends.u(1, v) : f.w);
  const slabOf = (part: "sill" | "board", s: 1 | -1, reach: number, past: number, thickness: number): Slab => {
    const z = { z0: o.sill, z1: o.sill + thickness };
    const core: Piece = sector
      ? { poly: bandAt(sector, s, reach), ...z, curved: true }
      : { poly: quadAt(s, reach, jamb0, jamb1), ...z };
    return {
      part,
      core,
      // No horn at a mitred end (a window run to a corner stops on the mitre), nor on a curved host.
      horns: [
        sector || ends?.mitred[0]
          ? null
          : {
              poly: quadAt(
                s,
                reach,
                () => -past,
                () => 0,
              ),
              ...z,
            },
        sector || ends?.mitred[1]
          ? null
          : {
              poly: quadAt(
                s,
                reach,
                () => f.w,
                () => f.w + past,
              ),
              ...z,
            },
      ],
      hornKeep: [true, true],
      hornWhy: ["", ""],
      coreKeep: true,
      coreWhy: "",
      built: null,
      thickness,
    };
  };
  const slabs = [slabOf("sill", sOut, proj, horn, st), slabOf("board", sIn, over, over, bt)];
  const finish = (boardBuilt: boolean): void => {
    reveal(boardBuilt);
    for (const sl of slabs) {
      if (!sl.built) continue;
      parts.push({ part: sl.part, shells: [prism(sl.built, zs, zs + sl.thickness)] });
    }
    const [sill, board] = slabs as [Slab, Slab];
    if (sill.built)
      ledger.push({
        kind: "window",
        id: o.id,
        field: "sill_mm",
        value: {
          thickness: st / MM,
          projection: proj / MM,
          horn: sector ? 0 : horn / MM,
          mitred: ends?.mitred ?? [false, false],
          ...(sector ? { curved: true } : {}),
        },
        provenance: "default",
        rule: "window-sill-exterior",
      });
    if (board.built)
      ledger.push({
        kind: "window",
        id: o.id,
        field: "board_mm",
        value: {
          thickness: bt / MM,
          overhang: over / MM,
          // A mitred end (a window run to a corner) stops on the mitre, the board's as the sill's.
          ...(ends?.mitred.some(Boolean) ? { mitred: ends.mitred } : {}),
          ...(sector ? { curved: true } : {}),
        },
        provenance: "default",
        rule: "window-board-interior",
      });
  };
  return {
    kind: "window",
    input,
    wallBand: sector ? () => ({ outer: o.cut }) : trimBand(f, half, Math.max(horn, over), ends),
    result,
    slabs,
    finish: () => {
      // Each slab as decided: its span, with each horn that stands; or left out, ledgered.
      for (const sl of slabs) {
        if (!sl.coreKeep) {
          ledger.push({
            kind: "window",
            id: o.id,
            field: sl.part,
            value: `clash ${sl.coreWhy}`,
            provenance: "derived",
            rule: sl.part === "sill" ? "window-sill-omitted" : "window-board-omitted",
          });
          continue;
        }
        const cut = END.flatMap((name, k) => (sl.horns[k] && !sl.hornKeep[k] ? [`${name}:${sl.hornWhy[k]}`] : []));
        if (cut.length)
          ledger.push({
            kind: "window",
            id: o.id,
            field: `${sl.part}_horn`,
            value: cut,
            provenance: "derived",
            rule: "window-sill-horn-omitted",
          });
        const s = sl.part === "sill" ? sOut : sIn;
        const reach = sl.part === "sill" ? proj : over;
        const past = sl.part === "sill" ? horn : over;
        sl.built = sector
          ? sl.core.poly
          : quadAt(
              s,
              reach,
              sl.horns[0] && sl.hornKeep[0] ? () => -past : jamb0,
              sl.horns[1] && sl.hornKeep[1] ? () => f.w + past : jamb1,
            );
      }
      finish((slabs[1] as Slab).built !== null);
    },
  };
}

/**
 * On a curved host, how the frame's `+v` reads radially: `+1` when `+v` points away from the arc's
 * centre at the opening (a band at `r + d` is then on the `+v` side for `d > 0`), else `−1`.
 */
export function sectorSign(o: Opening, sector: CutSector): 1 | -1 {
  const [j0, j1] = o.jambs;
  const [dx, dy] = [j1[0] - j0[0], j1[1] - j0[1]];
  const [nx, ny] = [-dy, dx];
  const [rx, ry] = [o.centre[0] - sector.c[0], o.centre[1] - sector.c[1]];
  return nx * rx + ny * ry >= 0 ? 1 : -1;
}
