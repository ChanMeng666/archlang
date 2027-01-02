/**
 * Scene3D → Mesh3D (archlang-3d M1a, card A2). Every solid is a closed prism over a Scene3D polygon
 * (`extrude.ts`); no boolean is computed here, because the core's joinery already gave each wall its
 * owned pieces with the openings removed (`Wall.body`) and each opening its cut. What the plan does
 * not state is a labelled default in the ledger (ADR 0005).
 *
 * Per storey, at its elevation `e` (µm):
 * - slab: the rooms ∪ the storey's wall outline ∪ what of its outdoor surfaces lies over a room of the storey
 *   below (`slab-outdoor.ts`, card RM9.558), less its voids, [e − t, e] (Q6, `slab.ts`), `t` the
 *   storey's own `level … slab` when the plan writes one (`Level.slab`, card RM6.1b), else 200 mm
 *   (ledgered `slab-default-200`); an authored slab that reaches the floor of the storey below is laid
 *   down to that floor (ledgered `slab-above-too-thick`); where a roof carried onto the storey has its
 *   top below them, the slab and the finishes end inside that roof (`proud.ts`, card RM9.380);
 * - floor: each room, a 5 mm finish [e, e + 5 mm], a void inside it as a hole; a room overlapping
 *   an earlier one is lifted 0.5 mm per step (V-GEO-05, `Floor.lift`); laid in the finish its author
 *   wrote (`room … floor <word>`, `Floor.pattern`, `wordFinish`, card RM8.7), else the one its `uses`
 *   give it (`floorFinish`, ledgered `floor-finish-default`); either way in `extras.finish`;
 * - column: its box, [e, e + storey height]; under a declared roof plane it stops at (or reaches) the
 *   plane's underside, as a wall does;
 * - wall: its body pieces [e, e + h]; a wall or column whose whole plan lies under the slab of the
 *   storey above stops at that slab's underside, so the two never overlap or share a face (ledgered
 *   `stops-under-slab-above`). The stop truncates: a wall declared taller than its storey is cut at
 *   the underside too, and an opening in it whose head is past the underside is cut there, the slab
 *   its lintel (ledgered `head-at-slab-above`). A wall only part of whose plan lies under that slab is
 *   cut along the slab's edge (`cutUnder`, card RM9.206): the part under it stops at the underside and
 *   the rest keeps its height (one row, `part-stops-under-slab-above`, the part's outline in its value);
 *   an opening any of whose cut lies under the slab has its head cut there too. One left no room over
 *   its sill, by the slab or by a roof, is not built and the wall is solid there (ledgered
 *   `opening-omitted-at-slab-above`, `opening-omitted-at-roof`). Under each cut a sill
 *   [e, e + sill], over it a lintel
 *   [e + head, e + h] (§4.1 step 2; a cased opening's head at the wall top makes no lintel). The
 *   body's vertical edges are split at every sill and head that meets them, so body, sill and
 *   lintel meet vertex to vertex (no T-junction);
 * - under declared roof planes (card RM9.77, `roof.ts`): a wall more than half of whose plan lies under
 *   them and whose height is its storey's follows their underside, a gable end to its peak, an eaves
 *   wall to its slope, a wall that runs on past the roof back to its own height (ledgered
 *   `top-follows-roof`), its lintels with it and an opening's head no higher (`head-at-roof`); where a
 *   slab or any of the storey above stands over it, it is cut by the planes and never raised. A wall
 *   or a post only partly under the storey above is cut where that ends, and the rest goes up to the
 *   roof (card RM9.418); a ledge that a thicker wall shows beside the wall above it does not. A wall
 *   the plan writes a `height` on keeps it (ruling RM-D291), and a wall mostly outside the roof keeps
 *   its storey's: where the roof is lower it stands through it (`wall-through-roof`), where it is
 *   higher the gap stays open (`wall-below-roof`). A roof of a storey below that the core carries onto
 *   this one, or a `roof polygon` covering a whole room here alone or with others from its storey
 *   (`Level.carried`), is this storey's too. Under the same rule (`roofsOver`), an attic's gables
 *   follow it to the slope (ledgered `roof-over-storey-above`);
 * - a demolished wall (B3a): its own pieces [e, e + h], a ghost keyed `wall:<id>:demolish` with
 *   `extras.status` "demolish", never one of the standing walls;
 * - door: leaves 40 mm thick, [e + sill, e + head]; standing open, a bypass panel is 18 mm and a
 *   pocket's leaf at most half its wall (ledgered `door-leaf-thinner`). Closed by default (Q11): the
 *   core's leaves for a swinging door, two of half the width for a `slide both` pair (card RM9.431),
 *   one panel across the jambs for every other kind. `doors: "plan"` (`--doors plan`)
 *   swings each of the core's leaves to the pose the plan draws (`openLeaf`) and stands a door that
 *   slides at its `open` (`door-slide.ts`, card RM9.145); a `bifold` or `garage` door,
 *   or a `glazed_sliding` one with `slide both` (or an older
 *   Scene3D without the leaf's open tip or the door's `open`) keeps its closed panel, ledgered. The
 *   panel of a garage door that writes `lift` is in sections (`door-lift.ts`, card RM9.340). The 3D
 *   leaf is a fixed 40 mm (at most half the leaf) where the core draws max(40 mm, 2 pens) capped at
 *   6 % of the width, so the two slabs can differ by a few mm in thickness; both share the hinge
 *   edge on the open radius and lie inside the one sector (not a misalignment). A `glazed_sliding`
 *   door's panel, which the core draws in glass, is a 40 mm frame the leaf's depth (stiles, rails
 *   between them and a meeting stile where its two panels meet, `door:<id>:frame`) round two
 *   16 mm glass lites (`door:<id>:glass`), every piece meeting the next face to face (card SR0b,
 *   ledgered `door-glazed-frame-default`). Its trim (card
 *   RM8.6, `openings.ts`): a lining on the jambs and head in two halves either side of the leaf's
 *   slot (`door:<id>:lining`) and a casing on each face (`door:<id>:casing`); a cased `opening` gets
 *   the same, its lining whole;
 * - window: a 16 mm glass pane across the jambs and a 40 × 60 mm frame (§4.3), every part kept
 *   inside its cut; on a curved host both follow the arc from jamb face to jamb face (`cutSector`).
 *   Its trim (card RM8.6, `openings.ts`): a reveal lining on the inside half (`window:<id>:reveal`),
 *   an exterior sill proud of the outside face and past the jambs (`sill`) and an interior board
 *   (`board`), the outside found as the core finds it for its sill;
 * - furniture: a T0 parametric piece (`t0.ts`) fitted to its footprint for the families it covers
 *   (on the floor finish, or hung at its family's mount), each part's shell carrying its material
 *   slot (`materials.ts`), else a grey box on the floor finish, its height a per-family default;
 * - stair (card X3; in its parts since card RM8.6, `stairDetail`): tread boards with open risers and
 *   landing slabs (`stair:<id>`; a `winders` landing as its tapered treads, one riser each, card
 *   RM1.2g), two stringers a flight (`stair:<id>:stringer`) and a balustrade
 *   on each edge with no wall past it (`stair:<id>:rail`; where the plan writes `stair … rail`, on the
 *   sides it names alone, `stair-rail-from-plan`; a plinth under a foot over a lower ground,
 *   `stair:<id>:plinth`), on the floor finish of the storey it
 *   climbs from, up to the floor finish of the nearest storey above that draws a stair of its id (`stair.ts`,
 *   `stair-climb.ts`; the next storey where none does): a `dir up` stair climbs from its own storey; a `dir down`
 *   one is the same stair seen from above when the storey below holds a `dir up` stair of its id
 *   (built there, once), else it is built from the storey below. The void above stays as the plan
 *   puts it. A stair on the top storey climbs that storey's height; a `dir down` stair on the lowest
 *   storey has nothing to climb from and is not built; both are ledgered;
 * - roof window: the hole through its plane, a frame of four 40 mm members the slab's depth and a pane (`roofLight`,
 *   `roof:<id>:frame` and `:glass`), hidden with the roof;
 * - roof: hidden (Q7, D3) until the viewer shows it. Declared planes are built where the plan puts
 *   them (card RM9.77, `roof.ts`): each a slab whose top is the declared plane, 150 mm thick measured
 *   vertically (`roof:<id>:plane-<i>`), with a board along its eaves (`roof:<id>:fascia`) and its
 *   verges (`roof:<id>:verge`) and none where it dies into a wall. The outer face of a closed chimney
 *   opens both slab and boards (`roof-opened-for-chimney`). Where a wing's roof meets the main one the
 *   planes end at the core's valleys (card RM9.314), and a board closes the main roof's end under the
 *   wing's eaves (`roof:<id>:cheek`, `roof-cheek-board-default`). A roof without planes is a 150 mm
 *   flat slab on its ring, at the height of what carries it (`flat-roof.ts`, card RM9.417): the wall a
 *   `roof overhang` follows; for a `roof polygon` the storey height over a column or a wall without a
 *   `height` of its own, else the height the greatest length of wall under it has. Where the top
 *   storey needs a default slab, it covers what has a room and no written roof over it (`flatRoofPlan`),
 *   at the storey height, or on the tallest wall that is no chimney where all are lower. A
 *   taller wall goes through either (`wall-through-roof`), the slab stopping at its faces, and a closed
 *   chimney opens it as in a sloped roof;
 * - outdoor surface (card RM8.3): a thin slab [e - 50 mm, e], its top the floor level, lifted a step
 *   where it overlaps the slab, a floor or an earlier surface; fence: its style's posts (on the core's
 *   ticks), rails and pickets on the floor level (`outdoor.ts`, every default ledgered);
 * - void railing (card RM9.134): on each edge of a floor void the core rails (`Level.voidRails`),
 *   the balcony's railing on the hole's side, as the plan draws it, its foot on the floor finish's
 *   level [e + 5 mm, e + 5 mm + 1100 mm] (`voidRailPieces`, every default ledgered); over a stretch
 *   where a stair built below stands in its room, only its top rail, unless a stair solid stands in
 *   that too (`void-rail-trimmed-at-stair`).
 * On a storey at a ground the plan declares, what lies or stands outdoors is on that ground instead of the
 * floor (card RM9.427, `site-ground.ts`).
 * The ground round the building is the viewer's, never a node (`GROUND_PLANE`, `materials.ts`); the
 * ledger says so.
 */
import { fillsItsBox, standsOn, WORKTOP_UNDERSIDE_MM } from "./island.js";
import { SLAB_MM, slabBottom, slabTooThick } from "../scene3d/slab-height.js";
import { fromBelow, threshold } from "../scene3d/landing-doors.js";
import { outdoorReach } from "../scene3d/steps.js";
import {
  BALCONY_RAIL_PALETTE,
  floorFinish,
  GROUND_PLANE,
  GROUND_WASH,
  STAIR_MATERIAL,
  STAIR_RAIL_MATERIAL,
  TRIM_MATERIAL,
  wordFinish,
} from "../materials.js";
import { GROUND_Z_RULES } from "../scene3d/ground.js";
import { FLOOR_LIFT_UM, FLOOR_OVERLAP_MIN_UM2, overlapArea, overlapTest } from "../scene3d/overlap.js";
import { freeWalls } from "../scene3d/free-walls.js";
import type { Assumption, Level, Polygon, Pt, Roof, RoofPlane, Scene3D, Stair, Um, Wall } from "../scene3d/types.js";
import { EARTH_SURFACES, type OffRooms, offRooms } from "./over-rooms.js";
import {
  houseLevel,
  hungOn,
  type LaidLevel,
  laidWalls,
  type Load,
  type Loads,
  openingDown,
  underAssumedRoof,
  type WallMove,
  wallMoves,
} from "./wall-on-ground.js";
import {
  cutSector,
  degenerateHoles,
  insideCut,
  prism as extrude,
  rect,
  sectorBand,
  slab2d,
  where as ringWhere,
} from "./extrude.js";
import { capsOf } from "./caps.js";
import { pastParts } from "./parts-budget.js";
import { type OpenAir, openAir, outerRings, voidsToSky } from "./open-air.js";
import {
  besidePlanes,
  carriedUp,
  type BesideRoof,
  besideRoof,
  defaultRoofPieces,
  layBeside,
  pastSlab,
} from "./roof-beside.js";
import { BoxTree } from "./box-tree.js";
import { BoxIndex } from "./plan-index.js";
import { type Cell, filledRanges, sharedCells, type Unread } from "./shared-cuts.js";
import { SlabCuts } from "./slab-cuts.js";
import { type StoreySlab, storeySlab, withinAdded } from "./slab-outdoor.js";
import {
  ANNEXE_REASON,
  type HouseStack,
  houseStack,
  nestedExterior,
  outsideChain,
  sharedStack,
  stackCovers,
  toCentre,
} from "./stack.js";
import { heightsMm, layOn, layTerrain, leaning, outsideTerrain, type TerrainField } from "./terrain.js";
import { StepsPlace } from "./steps-place.js";
import { openOverFloor } from "./open-over-floor.js";
import { flightFoot, lowestFoot, openedFlights, settleSteps, solidSteps, treadsOf } from "./steps.js";
import {
  declaredPlane,
  dugUnder,
  footUnder,
  hanging,
  stairsOnGround,
  storeyGround,
  type StoreyGround,
} from "./site-ground.js";
import {
  boxOf,
  type ClearWall,
  coveredBy,
  cutUnder,
  boxesNear,
  cornersOf,
  extentOf,
  isPost,
  isSliver,
  overWall,
  planArea,
  POST_REACH,
  inRing,
  lessVoids,
  rectPolygon,
  type SlabSplit,
  slabRegion,
} from "./slab.js";
import { LEAF_MM } from "./door-leaf.js";
import { type LiftSection, liftSections } from "./door-lift.js";
import { BYPASS_LEAF_MM, glazedPanel, slidLeaves } from "./door-slide.js";
import {
  cutEnds,
  frameJambs,
  leafDepth,
  OPENING_DETAIL,
  sectorSign,
  storeyTrim,
  type TrimInput,
  windowSides,
} from "./openings.js";
import { plinthValue, STAIR_PLINTH_RULE, stairPlinth } from "./stair-plinth.js";
import { climbFrom, climbsFromLower, stopAbove } from "./stair-climb.js";
import { slabOver } from "./stair-rail-slab.js";
import { railObstacles, STAIR_DETAIL, stairDetail, stairParts, winderSlabDepth } from "./stair.js";
import { throughRoof, wallsBehind } from "./furniture-fit.js";
import { assumedHeight, type ChimneyKind, flatHeight, type FlatHeight, gapUnder, ROOF_MM } from "./flat-roof.js";
import {
  CORE_POST_PITCH_MM,
  BALCONY_RAIL_HEIGHT_MM,
  BALCONY_RAIL_PROFILE,
  CORE_RAIL_PITCH_MM,
  FENCE_HEIGHT_MM,
  FENCE_PROFILES,
  type FenceProfile,
  fenceColour,
  balconyRailPieces,
  fencePieces,
  fencePosts,
  OUTDOOR_MM,
  outdoorColour,
  extentInBox,
  tintOf,
  type VoidRailBand,
  voidRailPieces,
} from "./outdoor.js";
import {
  fittedFurniture,
  isHung,
  T0_DEFAULTS,
  T0_HEIGHT_MM,
  T0_HUNG_FROM_TOP,
  T0_MATERIALS,
  T0_MOUNT_MM,
  t0Reach,
} from "./t0.js";
import { type Proud, proudOf, type Stand } from "./proud.js";
import {
  areaUnder,
  coversRoom,
  type Overhead,
  type Follow,
  type FollowedSolid,
  OVERLAP_MIN_UM2,
  ROOF_BOARD_MM,
  ROOF_BUILDUP_MM,
  ROOF_COVERS,
  roofsOver,
  wallFollows,
  RoofCuts,
  roofField,
  type BehindBoard,
  behindBoards,
  cheekBoards,
  isRoofWindow,
  type RoofLight,
  roofLight,
  roofParts,
  type StoreyOver,
  thinStrip,
  ThroughVoid,
  type Underside,
  type RoofField,
  type WallPart,
} from "./roof.js";
import { drawAs, type DrawnAs, type PlanePiece, type TopPiece } from "./sloped-pieces.js";
import { type LeftOut, type RoofStop, type Solid, SolidSink, type Standing } from "./solids.js";
import { type Mesh3D, type MeshNode, type NodeKind, nameOf, type Shell, type Stage } from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";
import { roundUm } from "../units.js";

const MM = 1000;

export { SLAB_MM, slabBottom };
export const FLOOR_FINISH_MM = 5;

/**
 * How far (µm) a void's railing band is shrunk on every side before a stair's solid is looked for in
 * it (card RM9.134): half a millimetre, so a solid that only touches the band (the top tread's top on
 * the floor finish, a stringer's face on the edge) leaves the railing whole.
 */
const RAIL_CLEAR_UM = 500;
export const GLASS_MM = 16;
export const FRAME_WIDTH_MM = 40;
export const FRAME_DEPTH_MM = 60;

/** Leave at least 1 mm of visible pane, or a third of a sub-3 mm aperture.
 * In a cut of just one or two µm only the jambs fit. */
function railHeight(height: number): number {
  const pane = Math.min(MM, Math.ceil(height / 3));
  return Math.max(0, Math.min(FRAME_WIDTH_MM * MM, Math.floor((height - pane) / 2)));
}

/** A `glazed_sliding` door's frame member, face width (mm): the window frame's 40 (card SR0b). Its
 *  depth is the leaf's (`LEAF_MM`), so the frame sits in the lining's slot; ledgered
 *  `door-glazed-frame-default` with `GLASS_MM`'s pane. */
export const GLAZED_FRAME_MM = FRAME_WIDTH_MM;
export const FURNITURE_DEFAULT_MM = 750;

/**
 * Grey-box heights (mm) by catalogue family: rounded typical heights, drafting defaults, not
 * measurements of any product. A family not listed stands {@link FURNITURE_DEFAULT_MM} high.
 *
 * Every family listed here now has a T0 generator (cards V3, V5, V6), so the table is read only
 * when a T0 piece is built as a grey box after all: at a turn that is not a quarter turn (a
 * hand-made Scene3D; the core turns furniture by quarter turns only), or for a family that draws its
 * own seats beside an older core without `symbolSeating` (`seatingUnread`). It stays for those, and
 * because it is a public export of this package (removing it would break a consumer).
 */
export const FURNITURE_HEIGHT_MM: Readonly<Record<string, number>> = {
  bed: 500,
  double_bed: 500,
  bunk_bed: 1600,
  sofa: 800,
  armchair: 800,
  chair: 850,
  table: 750,
  dining_table: 750,
  desk: 750,
  wardrobe: 2000,
  bookshelf: 1800,
  fridge: 1800,
  stove: 900,
  hob: 900,
  cooktop: 900,
  kitchen_sink: 900,
  counter: 900,
  dishwasher: 850,
  washing_machine: 850,
  wc: 750,
  basin: 850,
  bath: 550,
  shower: 50,
  tv: 600,
  rug: 10,
};

const STAGE: Record<NodeKind, Stage> = {
  slab: "brief",
  floor: "rooms",
  column: "walls",
  wall: "walls",
  roof: "walls",
  door: "openings",
  window: "openings",
  opening: "openings",
  furniture: "fixtures",
  stair: "walls",
  // The site (card RM8.3): its surfaces are laid out with the slab, before the rooms; a fence rises
  // with the storey's walls.
  outdoor: "brief",
  fence: "walls",
};

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Point `t` along a→b by `d` µm. */
function along(a: Pt, b: Pt, d: number): Pt {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [roundUm(a[0] + ((b[0] - a[0]) / len) * d), roundUm(a[1] + ((b[1] - a[1]) / len) * d)];
}

/** How the doors stand: `closed` (the default, Q11) or swung as the plan draws them (`plan`). */
export type DoorPose = "closed" | "plan";
export const DOOR_POSES: readonly DoorPose[] = ["closed", "plan"];

export interface MeshOptions {
  /** Default `closed`: every leaf across its doorway. `plan`: each swinging or sliding leaf as the plan draws it. */
  doors?: DoorPose;
  /**
   * The caller's view starts with the roof shown (`archlang3d view --roof`, card RM9.77): ledgered, as
   * an explicit choice, when the plan builds a roof. The roof's nodes are the same, `hidden` included: which the viewer shows is its
   * own (`ReplayOptions.roof`).
   */
  roofShown?: boolean;
}

/**
 * A leaf swung open as the core draws it: the slab along the open radius hinge → `end`, its
 * thickness `t` laid off toward the far jamb `f` (inside the quarter-disc, where the core's own
 * `leafSlab` puts it), the outer corner pulled onto the swing circle less a micrometre, so every
 * corner, rounded, stays inside the sector the leaf sweeps. `[hinge, end, tip, heel]`.
 */
export function openLeaf(h: Pt, f: Pt, end: Pt, t: number): Polygon {
  const r = Math.hypot(end[0] - h[0], end[1] - h[1]);
  const c = Math.hypot(f[0] - h[0], f[1] - h[1]);
  if (r === 0 || c === 0) return { outer: [h, h, h] };
  const tt = Math.min(t, r / 2);
  const ox = (end[0] - h[0]) / r;
  const oy = (end[1] - h[1]) / r;
  const ax = (f[0] - h[0]) / c;
  const ay = (f[1] - h[1]) / c;
  const reach = Math.sqrt(r * r - tt * tt) - 1;
  const p = (x: number, y: number): Pt => [roundUm(x), roundUm(y)];
  return {
    outer: [h, end, p(h[0] + ox * reach + ax * tt, h[1] + oy * reach + ay * tt), p(h[0] + ax * tt, h[1] + ay * tt)],
  };
}

/**
 * Whether an open leaf (`openLeaf`'s quadrilateral) passes through a standing wall: a point of its
 * mid-thickness line, sampled every twentieth of the way from the hinge to just short of the tip
 * (columns are not tested), strictly inside a
 * body piece and not in one of its holes. The hinge's own jamb is free (the cut removed the host
 * there), so the host needs no exception. The leaf is still built as the plan draws it; the caller
 * ledgers it (card A9: stress `s5-door-on-arc` swings a leaf through its curved host).
 */
export function leafThroughWall(leaf: Polygon, walls: ReadonlyArray<{ body: Polygon[] }>): boolean {
  const [h, end, , inner] = leaf.outer;
  if (!h || !end || !inner) return false;
  const ox = (inner[0] - h[0]) / 2;
  const oy = (inner[1] - h[1]) / 2;
  for (let k = 1; k <= 19; k++) {
    const s = k / 20;
    const p: Pt = [h[0] + (end[0] - h[0]) * s + ox, h[1] + (end[1] - h[1]) * s + oy];
    for (const w of walls)
      for (const piece of w.body)
        if (inRing(p, piece.outer) && !(piece.holes ?? []).some((r) => inRing(p, r))) return true;
  }
  return false;
}

/**
 * Whether a parked leaf stands in a wall: their plan areas overlap by more than 1 mm². Read off the
 * outlines, never at sample points, so no wall is thin enough to slip between two of them.
 */
const leafInWall = (leaf: Polygon, walls: ReadonlyArray<{ body: Polygon[] }>): boolean =>
  walls.some((w) => w.body.some((piece) => overlapArea(leaf, piece) > TOUCH_UM2));

/** A stair's solids a void's railing must stand clear of, and the box they fill (mesh axes). */
interface Guard {
  id: string;
  shells: Shell[];
  lo: [number, number, number];
  hi: [number, number, number];
}

function guardOf(id: string, shells: Shell[]): Guard {
  const lo: [number, number, number] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const hi: [number, number, number] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const sh of shells)
    for (let i = 0; i < sh.positions.length; i++) {
      const k = i % 3;
      const x = sh.positions[i] as number;
      if (x < lo[k]!) lo[k] = x;
      if (x > hi[k]!) hi[k] = x;
    }
  return { id, shells, lo, hi };
}

/** The ledger rule of {@link MeshOptions.roofShown}. */
export const ROOF_VIEW_SHOWN_RULE = "roof-view-shown";

export { roofsOver } from "./roof.js";

interface FlatRoofPlan {
  gaps: Polygon[];
  coverFootprint: boolean;
  /** What of the storey's outline is not open to the sky (card RM9.547). */
  footprint: readonly Polygon[];
  /** The walls that stand in the open: they carry none of the roof. */
  out?: ReadonlySet<Level["walls"][number]>;
  /** Beside a carried `roof polygon` (card RM9.420), and beside planes over half the storey, areas settle what is laid. */
  beside?: BesideRoof;
}

/**
 * What of the top storey gets the assumed flat slab: what has a room and no written roof over it (card RM9.574).
 *
 * - No roof over the storey: its outline, less what `open-air.ts` finds open to the sky, whether a lower storey
 *   writes a roof or none does, and less what of its voids ends on such a face of a storey `below`.
 * - Planes of its own over less than half of the walls' whole outline, and of what is left of it without what is
 *   open to the sky: that outline outside the planes.
 * - Planes over half of the whole outline or more: room by room (`besidePlanes`), with the walls along the rooms laid
 *   over. A room they cover half of or more gets none, and the ledger gives what of it is left open.
 * - Planes over less than half of the whole outline only for a walled garden in it: every room they do not cover
 *   whole keeps the slab outside them, as it did when the garden was roofed too.
 *
 * Under a roof carried up from below the outline stays whole, as it was. A room screened from a carry can need its
 * own slab regardless of the half-footprint test. Keep both decisions for the cut around that slab.
 */
function flatRoofPlan(
  lv: Level,
  roofs: readonly Overhead[],
  ledger: Assumption[],
  below: readonly Level[],
): FlatRoofPlan | undefined {
  const { floors } = lv;
  if (roofs.length === 0) return { gaps: [], coverFootprint: true, ...outlineUnderRoof(lv, ledger, below) };
  if (!roofs.some((r) => r.planes)) return undefined;
  if (roofs.some((r) => r.polygon)) {
    const beside = besideRoof(lv, roofs);
    return beside && { gaps: beside.gaps, coverFootprint: false, footprint: outlineOf(lv), beside };
  }
  // A lower outline can screen an entire room even when the rest of the storey
  // clears the half-footprint test. Only roofs still over that room count.
  const gaps: Polygon[] = [];
  if (roofs.some((r) => r.rooms)) {
    for (const { polygon } of floors) {
      const over = roofs.filter((r) => coversRoom(r, polygon));
      if (over.length === roofs.length) continue;
      const cover = over.map((r) => ({ outer: r.ring }));
      if (!cover.length || !coveredBy(polygon.outer, cover)) gaps.push(polygon);
    }
  }
  const rings = roofs.map((r) => r.ring);
  const untold = new Set<string>();
  /** Whether the roofs leave more than half of `outline` bare. Not told: taken for covered, and the ledger says so. */
  const bare = (outline: readonly Polygon[]): boolean => {
    const share = coversShare(outline, rings, planArea(outline) * ROOF_COVERS);
    if (share.covers === undefined && !untold.has(share.reason)) {
      untold.add(share.reason);
      ledger.push({
        kind: "roof",
        id: `L${lv.level}`,
        field: "footprint_beside",
        value: { reason: share.reason },
        provenance: "derived",
        rule: "roof-cover-unresolved",
      });
    }
    return share.covers === false;
  };
  // The share is asked of the walls' whole outline, a walled garden in it, as it always was: a house that kept its
  // slab beside the planes keeps it. What is open to the sky is then left out of what is laid, and said.
  const open: Assumption[] = [];
  const all = outlineOf(lv);
  const under = roofs.some(carriedUp) ? { footprint: all } : outlineUnderRoof(lv, open);
  const half = bare(all);
  // With the garden left out the planes may cover half of the house or more: it is the garden that made the share
  // small. Then every room they do not cover whole keeps the slab outside them, and nothing else is laid.
  const coverFootprint = half && (!under.out || bare(under.footprint));
  if (coverFootprint) pushAll(ledger, open);
  // Half the storey is no word on the rooms of the other half (card RM9.471).
  const beside = coverFootprint ? undefined : besidePlanes(lv, roofs, gaps, half ? 1 : ROOF_COVERS, ledger);
  if (beside && half) pushAll(ledger, open);
  // `out` with it: the slab lies on the walls of the house, not on a garden's higher ones.
  if (beside) return { gaps: beside.gaps, coverFootprint, ...under, beside };
  return coverFootprint || gaps.length ? { gaps, coverFootprint, ...under } : undefined;
}

/** Whether a wall of `of` is a chimney, as {@link openAir} asks; `undefined` past the allowance of `cuts`. */
const chimneyOf =
  (of: Level, cuts: SlabCuts) =>
  (w: Level["walls"][number]): ChimneyKind | undefined => {
    const refused = cuts.refused;
    const stack = flue(w, of, cuts);
    if (cuts.refused > refused) return;
    return stack ? "free" : "none";
  };

/** What of a storey the assumed roof leaves open to the sky ({@link openAir}): one reading for the roof and the walk. */
export const openToSky = (lv: Level, cuts = new SlabCuts()): OpenAir | undefined =>
  openAir(lv, chimneyOf(lv, cuts), cuts);

/**
 * The storey's outline without its courtyards, gardens and the walls out there, and without what of its voids ends on
 * such a face of a storey `below` (`open-air.ts`), said in the ledger.
 */
function outlineUnderRoof(
  lv: Level,
  ledger: Assumption[],
  below: readonly Level[] = [],
): Pick<FlatRoofPlan, "footprint" | "out"> {
  const cuts = new SlabCuts();
  const open = openToSky(lv, cuts);
  const row = (field: string, value: Assumption["value"], rule: string): void => {
    ledger.push({ kind: "roof", id: `L${lv.level}`, field, value, provenance: "derived", rule });
  };
  const mm2 = (area: number): number => Math.round(area / (MM * MM));
  const untold = "not told: past the geometry budget, or a cut does not resolve";
  if (!open) row("open_to_sky", untold, "roof-open-to-sky-unresolved");
  // The storeys below have an allowance of their own: what they cost takes nothing from the top storey's.
  const under = open && lv.voids.length && below.length ? new SlabCuts(cuts.curveTolMm) : undefined;
  const through = under && voidsToSky([...below, lv], (of) => chimneyOf(of, under), under, open);
  if (under && !through) row("open_to_sky", untold, "roof-open-to-sky-unresolved");
  const left = through?.roofed;
  if (open?.roofed || left)
    row(
      "open_to_sky",
      {
        ...(open && open.area > 0 ? { area_mm2: mm2(open.area) } : {}),
        ...(open?.out.size ? { walls: [...open.out].map((w) => w.id) } : {}),
        ...(open?.part.size ? { walls_in_part: [...open.part].map((w) => w.id) } : {}),
        ...(left && through ? { voids: through.voids, under_voids_mm2: mm2(through.area) } : {}),
      },
      "roof-open-to-sky",
    );
  // A void that ends on nothing the plan draws as open: the roof stays over it.
  if (through?.untold)
    row(
      "over_void",
      { voids: through.untold.voids, area_mm2: mm2(through.untold.area) },
      "roof-over-void-not-told-open",
    );
  // An area with no room that the roof is now open over is not one it covers.
  const unmarked = (open?.unmarked ?? []).filter(
    (p) =>
      !left ||
      !through ||
      !(through.open.reduce((n, q) => n + (under?.shared(p, q) ?? 0), 0) >= ROOF_COVERS * planArea([p])),
  );
  if (unmarked.length)
    row("over_no_room", { areas: unmarked.length, area_mm2: mm2(planArea(unmarked)) }, "roof-over-no-room");
  if (left) return { footprint: left, out: open?.out ?? new Set() };
  return open?.roofed ? { footprint: open.roofed, out: open.out } : { footprint: outlineOf(lv) };
}

/**
 * The storey's outline for the assumed slab. A closed ring of walls inside the house has a ring of its own in
 * `Level.footprint`, which lies in the house's: laid too, it would be a second slab in the first (card RM9.574).
 * Past the allowance, which takes some thousands of rings, the rings stay as they are.
 */
function outlineOf(lv: Level): Polygon[] {
  const rings = lv.footprint.length > 1 ? (outerRings(lv.footprint, new SlabCuts()) ?? lv.footprint) : lv.footprint;
  return rings.map((outer) => ({ outer }));
}

/**
 * The most edges of roof outlines that `coversShare` asks `areaUnder` with (card RM9.280): it cuts by every edge's
 * whole line, so its cells grow with their square (`areaUnder` alone, 800 edges of a saw-tooth outline: 2.2 s; 256
 * some 0.2 s).
 */
export const MAX_UNION_EDGES = 256;

/**
 * Whether `rings` together lie over at least `least` (µm²) of `footprint`. The union cuts the footprint by every edge
 * of every ring, so it is only asked where neither the largest single ring nor the sum of all settles it. Longer
 * outlines are cut along their own edges, out of one `SlabCuts`. `undefined` where that does not tell.
 */
function coversShare(
  footprint: readonly Polygon[],
  rings: readonly Pt[][],
  least: number,
): { covers: boolean } | { covers?: undefined; reason: string } {
  const [most, sum] = rings.reduce(
    ([m, n], ring) => {
      const area = footprint.reduce((s, f) => s + overlapArea(f, { outer: ring }), 0);
      return [Math.max(m, area), n + area];
    },
    [0, 0],
  );
  const margin = least * 1e-6;
  if (most > least + margin) return { covers: true };
  if (sum < least - margin) return { covers: false };
  if (rings.reduce((n, r) => n + r.length, 0) <= MAX_UNION_EDGES)
    return { covers: footprint.reduce((s, f) => s + areaUnder(f, rings), 0) >= least };
  const cuts = new SlabCuts();
  const outlines = rings.map((outer) => ({ outer }));
  let under = 0;
  for (const piece of footprint) {
    const cut = cuts.cut(piece, outlines, "roof");
    if (!cut) return { reason: cuts.refused ? "exceeds the geometry budget" : "a cut does not resolve" };
    under += planArea(cut.under);
  }
  return { covers: under >= least };
}

/** `lv` without the walls `out` in the open; all of them where none else stands. */
const openWalls = (lv: Level, out: FlatRoofPlan["out"]): Level =>
  out?.size && out.size < lv.walls.length ? { ...lv, walls: lv.walls.filter((w) => !out.has(w)) } : lv;

/** The ledger's row where it could not be told how far a wall's band of slab stays under a slope (card RM9.574). */
export const BANDS_UNRESOLVED_RULE = "roof-default-bands-unresolved";
export const WHOLE_ROOF = "wall footprint";
/** {@link WHOLE_ROOF} less `open-air.ts`'s yards and walls (card RM9.547). */
export const OPENED_ROOF = "wall footprint but what is open to the sky";
export const OUTLINED_ROOF = "uncovered rooms above a lower outline and exposed wall footprint";
export const PARTIAL_ROOF = "wall footprint outside declared planes plus walls keeping storey height";

/** Cut the slab once around the union of the planes, leaving the full-height wall
 * bands in place under what of a plane stays below the slab's top (`z`: its underside), a canopy's or the eaves of a
 * roof. Where a plane of the storey's own roof comes up through that top no band is left: it would stand in the
 * slope (`pastSlab`, card RM9.574).
 * Subtract from the planes first: adding caps back afterwards
 * would leave seams, and change even a whole slab under a porch roof. */
function clearOfPlanes(
  p: Polygon,
  planes: ReadonlyArray<{ plane: RoofPlane; own: boolean }>,
  standing: Polygon[],
  z: number,
  cuts: SlabCuts,
  untold: () => void,
): Polygon[] | null {
  const remove: Polygon[] = [];
  for (const { plane: x, own } of planes) {
    const plane = { outer: x.ring };
    if (!(overlapArea(p, plane) > 0)) continue;
    const walls = standing.filter((w) => overlapArea(plane, w) > 0);
    if (!walls.length) {
      remove.push(plane);
      continue;
    }
    // A roof carried up from below acts on the rooms it is over alone: under it the bands stay as they were. So do
    // they past the allowance, and the ledger says that they may stand in the slope.
    const whole = { past: [], beneath: [plane] };
    const told = own ? pastSlab(x, z, ROOF_MM * MM, cuts) : whole;
    if (!told) untold();
    const split = told ?? whole;
    pushAll(remove, split.past);
    for (const low of split.beneath) {
      const under = cutUnder(low, walls, "roof");
      if (!under) return null;
      pushAll(remove, under.clear);
    }
  }
  if (!remove.length) return [p];
  const split = cutUnder(p, remove, "roof");
  if (!split) return null;
  return split.under.length ? split.clear : [p];
}

/** Leave the original rings and their order alone when the planes miss them (including a canopy
 * flush with the wall). Cut against the union once, so a ridge or overlapping roofs leave no seam. */
function defaultRoof(
  lv: Level,
  roofs: readonly Overhead[],
  { gaps, coverFootprint, footprint, out, beside }: FlatRoofPlan,
  following: ReadonlyMap<string, Follow>,
  ledger: Assumption[],
  widths: SlabCuts,
  z: number,
): Polygon[] {
  if (beside) return layBeside(lv, roofs, beside, following, ledger, ROOF_MM * MM, z, widths.curveTolMm);
  const planes = roofs.flatMap((r) => (r.planes ?? []).map((plane) => ({ plane, own: !carriedUp(r) })));
  const standing = planes.length
    ? lv.walls.flatMap((w) => (!w.heightAuthored && !following.has(w.id) ? w.footprint : []))
    : [];
  let partial = false;
  let bands = false;
  const { omit, keep: checked } = defaultRoofPieces(lv, widths, ledger);
  const pieces: Polygon[] = [];
  const keep = (p: Polygon, clear: Polygon[] | null): Polygon[] => {
    if (!clear) {
      omit(p);
      return [];
    }
    return clear.flatMap(checked);
  };
  // Open wall runs need not enclose the floor. Lay each uncovered room first,
  // then trim wall caps against it, so even a narrow lap cannot stand twice.
  for (const room of gaps) {
    const cover = roofs.filter((r) => coversRoom(r, room)).map((r) => ({ outer: r.ring }));
    pushAll(pieces, keep(room, cutUnder(room, [...cover, ...pieces], "roof")?.clear ?? null));
  }
  // Below half coverage, other floors may extend past the last plane.
  // Exclude them only when adding wall caps to the screened rooms alone.
  const laid = gaps.length
    ? [
        ...pieces,
        ...(coverFootprint ? [] : lv.floors.filter((f) => !gaps.includes(f.polygon)).map((f) => f.polygon)),
        ...roofs.filter((r) => !r.planes).map((r) => ({ outer: r.ring })),
      ]
    : [];
  for (const p of footprint) {
    const clear = clearOfPlanes(p, planes, standing, z, widths, () => {
      bands = true;
    });
    if (!laid.length && clear?.[0] === p) pushAll(pieces, out ? checked(p) : [p]);
    else {
      partial = true;
      if (!clear) omit(p);
      for (const q of clear ?? []) {
        const kept = keep(q, laid.length ? (cutUnder(q, laid, "roof")?.clear ?? null) : [q]);
        pushAll(pieces, kept);
        // A separate partition footprint can sit inside a closed exterior run.
        if (gaps.length && coverFootprint) pushAll(laid, kept);
      }
    }
  }
  if (bands)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "wall_bands",
      value: { reason: "exceeds the geometry budget", kept: "under every slope" },
      provenance: "derived",
      rule: BANDS_UNRESOLVED_RULE,
    });
  if (pieces.length)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "ring",
      value: gaps.length ? OUTLINED_ROOF : partial ? PARTIAL_ROOF : out ? OPENED_ROOF : WHOLE_ROOF,
      provenance: "default",
      rule: "roof-default-footprint",
    });
  return pieces;
}

/**
 * Whether an opening still closes its wall `host` beside a stair's tread `tread` µm over the storey's floor
 * (card RM9.425).
 * A window does with wall under it: its wall, frame and glass stand along the climb, whether its sill is over
 * the tread or, further up, under it. A window down to the floor, a door and a passage are open, until the
 * tread is at their head or over it: the wall over them is beside the climb there. Only while the wall itself
 * stands beside the tread is this asked.
 */
const openingCloses = (o: Level["openings"][number], tread: number): boolean =>
  (o.kind === "window" && o.sill > 0) || o.head <= tread;

/** A casing over less than this (µm², 1 mm²) of what stands under the slab above only touches it. */
const TOUCH_UM2 = 1e6;
/** Two edges this near (µm) one line are on it: each end was rounded to the micrometre. */
const LEVEL_UM = 3;

interface Stack {
  plan: Polygon;
  /** The id of the stack whose side this one shares. */
  on?: string;
  /** The exterior wall that owns one of its sides (card RM9.321). */
  house?: string;
  reason?: string;
}

/** A cut needs an independent loop. A nested exterior ring is distinguishable
 * from the building shell by the surrounding exterior wall. One built on a house
 * wall is closed by that wall, and is one only where it is narrow ({@link annexe}). */
function flue(w: Level["walls"][number], lv: Level, cuts: Pick<RoofCuts, "charge">): Stack | undefined {
  if (!w.heightAuthored || w.cuts.length) return;
  const piece = w.footprint[0];
  // A house wall can stand between two parts of the chimney built through it.
  const onHouse = (): HouseStack | undefined => {
    const stack = houseStack(w, lv, cuts);
    return stack?.annexe ? undefined : stack;
  };
  if (w.footprint.length > 1) return onHouse();
  if (!piece || (piece.holes?.length ?? 0) > 1) return;
  if (!piece.holes?.length) return sharedStack(w, lv, cuts) ?? onHouse();
  if (houseStack(w, lv, cuts)?.annexe) return;
  const plan: Polygon = { outer: piece.outer };
  let reason: string | undefined;
  if (w.category === "exterior") {
    if (!nestedExterior(w, lv, cuts)) return;
    reason = "exterior wall";
  }
  for (const f of lv.floors) {
    const room = stackCovers(f.polygon.outer, plan, cuts);
    if (room === undefined) return { plan, reason: "room check exceeds geometry budget" };
    if (room) return;
  }
  return { plan, reason };
}

/** What the ledger adds of a wall that is no chimney ({@link flue}) for its width alone. */
function annexe(w: Level["walls"][number], lv: Level, cuts: Pick<RoofCuts, "charge">): { no_chimney?: string } {
  const asked = w.heightAuthored && !w.cuts.length;
  return asked && houseStack(w, lv, cuts)?.annexe ? { no_chimney: ANNEXE_REASON } : {};
}

/**
 * The stacks beside one of a row (card RM9.440): `w` was left without the side it shares with them, and closed
 * against their outer faces it goes round more than itself and round no room. Its side may lie half on each
 * of two stacks, or against one whose own closure is unknown. Empty when there is none.
 */
function besides(w: Level["walls"][number], lv: Level, charge: (n: number) => boolean): Level["walls"][number][] {
  const alone = (o: Level["walls"][number]): readonly Pt[] | undefined =>
    o.heightAuthored && !o.cuts.length && o.footprint.length === 1 ? o.footprint[0]?.outer : undefined;
  const ring = alone(w);
  if (!ring || w.footprint[0]?.holes?.length || !charge(lv.walls.length)) return [];
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  const [x0, y0, x1, y1] = [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
  /** The edges of `w` that lie on an edge of another stack. */
  const contacts: Array<{ k: number; a: Pt; b: Pt; on: Level["walls"][number] }> = [];
  for (const o of lv.walls) {
    const other = o === w ? undefined : alone(o);
    if (!other) continue;
    if (!charge(other.length)) return [];
    if (other.every((p) => p[0] < x0) || other.every((p) => p[0] > x1)) continue;
    if (other.every((p) => p[1] < y0) || other.every((p) => p[1] > y1)) continue;
    if (!charge(other.length * ring.length)) return [];
    other.forEach((a, i) => {
      const edge = [a, other[(i + 1) % other.length] as Pt];
      const touch = ring.map((p) => ringWhere(p, edge) === null);
      touch.forEach((t, k) => {
        if (t && touch[(k + 1) % ring.length]) contacts.push({ k, a, b: edge[1] as Pt, on: o });
      });
    });
  }
  // Two contacts are the ends of an open side; more, or one, close nothing.
  const [c, d] = contacts;
  if (contacts.length !== 2 || !c || !d || c.k === d.k) return [];
  const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
  const off = (p: Pt): number =>
    Math.abs((c.b[0] - c.a[0]) * (p[1] - c.a[1]) - (c.b[1] - c.a[1]) * (p[0] - c.a[0])) / len;
  if (Math.max(off(d.a), off(d.b)) > LEVEL_UM) return [];
  if (!charge(ring.length + lv.floors.length)) return [];
  const loop = outsideChain(ring, c.k, d.k);
  if (!loop) return [];
  const enclosure = toCentre(loop, Math.min(c.on.thickness, d.on.thickness));
  for (const f of lv.floors) {
    if (stackCovers(f.polygon.outer, enclosure, { charge }) !== false) return [];
  }
  return c.on === d.on ? [c.on] : [c.on, d.on];
}

interface Chimney extends Stack {
  level: number;
  wall: string;
  /** Where it ends, on the scene's z. */
  top: Um;
  /** Why it opens no roof, whichever that is. */
  never?: string;
}

/** A roof window as the plan writes it: one that overlaps an earlier one has the `row` that says so and is not built. */
interface Light {
  id: string;
  opening: Polygon;
  row?: Assumption;
  nodes: MeshNode[];
}

/** roofsOver lowers a carried roof's z values but shares the original plan ring. Roof ids
 * alone are not unique across storeys. */
class Chimneys extends Map<Roof["ring"], Chimney[]> {
  readonly rising = new ThroughVoid();
  readonly cuts = new RoofCuts();
  /** The flat roofs' own allowance, so none of theirs is taken from the sloped ones. */
  readonly flat = new RoofCuts();
  /** The roof windows' own too, and the windows of a roof they opened, in the plan's order, for a chimney's rebuild of it. */
  readonly lights = new RoofCuts();
  readonly opened = new Map<Roof["ring"], Light[]>();
  /** What stands under the storey above, and its cuts (`SlabCuts`). */
  readonly atSlab: SlabCuts;
  /** What a stair's railing may spend reading the slab above (card RM9.288), apart, so no wall's cut runs short of it. */
  readonly atRail = new SlabCuts();
  /** What finding the walls behind a wing's boards may spend (card RM9.558), apart for the same reason. */
  readonly atBoards = new SlabCuts();
  /** What finding the floors under the stairs' feet, and the ground beside them, may cost (card RM9.502). */
  readonly atPlinth = new SlabCuts();
  /** What parting the openings that overlap along their wall may cost (card RM9.968). */
  readonly atLaps: SlabCuts;
  /** What telling which furniture stands through a roof, or over its wall, may cost (card RM9.982). */
  readonly atPieces = new SlabCuts();
  /** What reading the sills and boards of thin curved walls against their neighbours may cost (card RM9.1011). */
  readonly atTrim = new SlabCuts();
  constructor(curveTolMm?: number) {
    super();
    this.atSlab = new SlabCuts(curveTolMm);
    this.atLaps = new SlabCuts(curveTolMm);
  }
}

export const FRAME_RULE = "roof-window-frame-default";

/** The row of a roof window that is not built. */
const windowOmitted = (level: number, id: string, reason: string): Assumption => ({
  kind: "roof_window",
  id,
  field: `geometry(L${level})`,
  value: { omitted: reason },
  provenance: "derived",
  rule: "roof-window-omitted",
});

/** A roof probe reads each plane boundary and splits the footprint at the edges it meets. */
function probeEdges(roofs: readonly Overhead[], cuts: Pick<RoofCuts, "charge">): number | undefined {
  if (!cuts.charge(roofs.length)) return;
  let edges = 0;
  for (const r of roofs) {
    if (!cuts.charge(r.planes?.length ?? 0)) return;
    for (const p of r.planes ?? []) edges += p.ring.length;
  }
  return edges;
}

/**
 * A stair reads a small patch and a casing only its own reach. File the actual planes
 * (a carried roof can use different planes) once, in declaration order. The box query
 * pays for candidates, then only the local edge pairs are charged before cutting.
 * A null result is clear of roofs. Undefined means the query could not be paid for.
 */
function localRoofProbes(roofs: readonly Overhead[], cuts: SlabCuts) {
  type Entry = { roof: Overhead; edges: number; box: ReturnType<typeof boxOf> };
  const index = new BoxIndex<Entry>((n) => cuts.charge(n));
  if (!cuts.charge(roofs.length)) return;
  for (const roof of roofs) {
    if (!roof.planes?.length) continue;
    const edges = probeEdges([roof], cuts);
    if (edges === undefined || !cuts.charge(edges)) return;
    index.add({ roof, edges, box: boxOf(roof.planes.flatMap((p) => p.ring)) });
  }
  const single = new Map<Overhead, RoofField>();
  return (plan: readonly Polygon[], wall = false): RoofField | null | undefined => {
    if (!cuts.charge(plan.length) || !cuts.charge(plan.reduce((n, p) => n + (p.holes?.length ?? 0), 0))) return;
    const corners = cornersOf(plan);
    if (!corners) return null;
    if (!cuts.charge(corners)) return;
    const near = index.near(boxOf(plan.flatMap((p) => p.outer)));
    if (!near) return;
    if (!near.length) return null;
    const edges = near.reduce((n, c) => n + c.edges, 0);
    // For the whole host, wallFollows asks only for its covered share.
    if (!cuts.charge(wall ? corners * edges : (corners + edges) ** 2)) return;
    const one = near.length === 1 ? near[0]?.roof : undefined;
    const known = one && single.get(one);
    if (known) return known;
    if (!cuts.charge(near.reduce((n, c) => n + (c.roof.higherWith?.size ?? 0) + (c.roof.sharesWith?.length ?? 0), 0)))
      return;
    const field = roofField(near.map((c) => c.roof));
    if (one && field) single.set(one, field);
    return field ?? null;
  };
}

/** Why a stack that ends at `top` opens no roof whose underside over it is `high` at the highest. */
const closedAt = (stack: { reason?: string }, top: Um, high: Um): string | undefined =>
  stack.reason ?? (top <= high + ROOF_BUILDUP_MM * MM ? "top does not clear the entire roof thickness" : undefined);

/**
 * A storey reads a roof below that is carried onto it, and one with a wing that is not as its plan declares it: whole,
 * with the wing's part in it (`CarriedRoof.planes`). A chimney of that storey is given to the roofs as built here: to
 * the wing where it comes up there, and no longer to a roof that is open under the wing.
 */
function toBuiltRoofs(scene: Scene3D, chimneys: Chimneys): void {
  for (const lv of scene.levels) {
    if (lv.roofs.length < 2) continue;
    const over = (r: Roof, h: Chimney): number | undefined => {
      let sum = 0;
      for (const p of r.planes ?? []) {
        const a = chimneys.cuts.shared({ outer: p.ring }, h.plan);
        if (a === undefined) return undefined;
        sum += a;
      }
      return sum;
    };
    const fields = new Map<Roof, RoofField | undefined>();
    for (const r of lv.roofs) {
      const stacks = chimneys.get(r.ring);
      if (!r.planes || !stacks) continue;
      const kept = stacks.filter((h) => {
        if (h.level === lv.level) return true;
        const here = over(r, h);
        const whole = planArea([{ outer: h.plan.outer }]);
        if (here === undefined || here >= whole - OVERLAP_MIN_UM2) return true;
        if (!chimneys.cuts.charge(lv.roofs.length)) return true;
        for (const o of lv.roofs) {
          const list = chimneys.get(o.ring) ?? [];
          if (o === r) continue;
          if (!chimneys.cuts.charge(list.length)) return true;
          if (list.some((x) => x.level === h.level && x.wall === h.wall)) continue;
          if (!((over(o, h) ?? 0) > OVERLAP_MIN_UM2)) continue;
          const edges = probeEdges([o], chimneys.cuts);
          if (!edges || !chimneys.cuts.charge((edges + h.plan.outer.length) ** 2)) return true;
          if (!fields.has(o)) fields.set(o, roofField([o]));
          const at = fields.get(o)?.underside([h.plan]);
          const top = h.top - lv.elevation;
          if (!at || top <= at.low) continue;
          list.push({ ...h, reason: closedAt({ reason: h.never }, top, at.high) });
          chimneys.set(o.ring, list);
        }
        return here > OVERLAP_MIN_UM2;
      });
      if (kept.length < stacks.length) chimneys.set(r.ring, kept);
    }
  }
}

/** All walls have now been measured, including those on storeys above the roof's own.
 * Rebuild only roofs they pierce. Keep the old nodes, order and section omissions, updating
 * the shell count when a notch divides a board, and dropping a part eaten up entirely. */
function openRoofs(
  scene: Scene3D,
  nodes: MeshNode[],
  chimneys: Chimneys,
  ledger: Assumption[],
  sink?: SolidSink,
): void {
  toBuiltRoofs(scene, chimneys);
  const changed = new Map<string, Map<string, Shell[]>>();
  const gone = new Set<string>();
  /** The chimneys on a house wall, and whether every roof they meet was opened for them. */
  const onHouse = new Map<string, { h: Chimney; open: boolean }>();
  for (const lv of scene.levels)
    for (const r of lv.roofs) {
      const stacks = chimneys.get(r.ring);
      if (!stacks?.length) continue;
      const rings = stacks.filter((h) => !h.reason);
      const met = stacks
        .filter((h) => h.house !== undefined)
        .map((h) => {
          const key = `L${h.level}/${h.wall}`;
          const known = onHouse.get(key) ?? { h, open: true };
          onHouse.set(key, known);
          return { known, was: known.open && !h.reason };
        });
      for (const m of met) m.known.open = false;
      const windows = chimneys.opened.get(r.ring) ?? [];
      const beforeChecks = chimneys.cuts.refused;
      const meets = (w: Light, h: Chimney): boolean => (chimneys.cuts.shared(w.opening, h.plan) ?? 0) > OVERLAP_MIN_UM2;
      let field: RoofField | undefined;
      /** Whether a chimney that does not open the roof still comes up into the window's hole. */
      const standsIn = (w: Light, h: Chimney): boolean => {
        if (!h.reason || !meets(w, h)) return false;
        const both = chimneys.cuts.divide(w.opening, [h.plan])?.under ?? [w.opening];
        const edges = probeEdges([r], chimneys.cuts);
        if (!edges || !chimneys.cuts.charge((edges + cornersOf(both)) ** 2)) return false;
        field ??= roofField([r]);
        const under = field?.underside(both);
        return !!under && h.top - lv.elevation > under.low;
      };
      /** Why a window goes, and its hole with it: the chimney stands there. */
      const struck = new Map<Light, string>();
      /** The closed ones that stand in a window that is built. */
      const closed = new Set<Chimney>();
      if (windows.length && chimneys.cuts.charge(stacks.length + windows.length)) {
        // Keep the first matching stack in plan order. An open stack still wins over every closed one.
        const index = new BoxIndex<{ stack: Chimney; box: ReturnType<typeof boxOf> }>((n) => chimneys.cuts.charge(n));
        for (const stack of stacks) {
          if (!chimneys.cuts.charge(stack.plan.outer.length)) break;
          index.add({ stack, box: boxOf(stack.plan.outer) });
        }
        for (const w of windows) {
          if (chimneys.cuts.refused !== beforeChecks || !chimneys.cuts.charge(w.opening.outer.length)) break;
          const near = index.near(boxOf(w.opening.outer));
          if (!near) break;
          if (near.some(({ stack }) => !stack.reason && meets(w, stack))) struck.set(w, "a chimney passes through it");
          else {
            const inIt = near.find(({ stack }) => standsIn(w, stack))?.stack;
            if (inIt) {
              struck.set(w, "a chimney stands in it");
              if (!w.row) closed.add(inIt);
            }
          }
        }
      }
      for (const { level, wall, reason } of stacks)
        if (reason)
          ledger.push({
            kind: "roof",
            id: r.id,
            field: `opening(L${lv.level})`,
            value: { level, wall, reason },
            provenance: "derived",
            rule: "roof-chimney-closed",
          });
      if (chimneys.cuts.refused !== beforeChecks) {
        for (const { level, wall } of stacks)
          ledger.push({
            kind: "roof",
            id: r.id,
            field: `opening(L${lv.level})`,
            value: { level, wall, reason: "window check exceeds geometry budget" },
            provenance: "default",
            rule: "roof-chimney-cut-unresolved",
          });
        continue;
      }
      const lost = windows.some((w) => !w.row && struck.has(w));
      if (!rings.length && !lost) continue;
      // Without the ones that go, the rest are chosen as they were: the first the plan writes, of two that overlap.
      const why = new Map<Light, string>();
      const standing: Light[] = [];
      const before = chimneys.lights.refused;
      if (lost)
        for (const w of windows) {
          const first = standing.find((l) => chimneys.lights.lightsOverlap(l.opening, w.opening));
          const reason = first ? `overlaps roof window ${first.id}` : struck.get(w);
          if (reason) why.set(w, reason);
          else standing.push(w);
        }
      // Nothing to choose, or the allowance does not reach to: those built stay, less the ones that go.
      if (!lost || chimneys.lights.refused > before) {
        why.clear();
        standing.length = 0;
        for (const w of windows) {
          const reason = (w.row?.value as { omitted: string } | undefined)?.omitted ?? struck.get(w);
          if (reason) why.set(w, reason);
          else standing.push(w);
        }
      }
      const openings = [...standing.map((w) => w.opening), ...rings.map((h) => h.plan)];
      const { parts, failed, tooLarge } = roofParts(r, lv.elevation, chimneys.cuts, openings);
      if (!failed) sink?.roof(`L${lv.level}/roof:${r.id}`, lv.level, r, lv.elevation, openings);
      // The roof as opened replaces the one built: so does the count of its pieces past the cap's allowance.
      if (!failed) {
        const said = ledger.find((a) => a.kind === "roof" && a.id === r.id && a.rule === "shell-caps-too-large");
        if (said) said.value = tooLarge;
        else if (tooLarge > 0)
          ledger.push({
            kind: "roof",
            id: r.id,
            field: "shells_dropped",
            value: tooLarge,
            provenance: "derived",
            rule: "shell-caps-too-large",
          });
        if (said && tooLarge === 0) ledger.splice(ledger.indexOf(said), 1);
      }
      for (const w of failed ? [] : windows) {
        const reason = why.get(w);
        if (!w.row && reason) {
          gone.add(`L${lv.level}/roof:${w.id}`);
          ledger.push(windowOmitted(lv.level, w.id, reason));
        } else if (w.row && reason) w.row.value = { omitted: reason };
        else if (w.row) {
          ledger.splice(ledger.indexOf(w.row), 1);
          pushAll(nodes, w.nodes);
          for (const n of w.nodes) sink?.node(n);
        }
      }
      // The roof keeps its windows: one with a closed stack in it is as wrong as before, and the row says so.
      for (const h of failed ? closed : [])
        ledger.push({
          kind: "roof",
          id: r.id,
          field: `opening(L${lv.level})`,
          value: {
            level: h.level,
            wall: h.wall,
            reason: "it stands in a roof window, and the roof could not be cut again",
          },
          provenance: "derived",
          rule: "roof-chimney-cut-unresolved",
        });
      if (!failed) changed.set(`L${lv.level}/roof:${r.id}`, new Map(parts.map((p) => [p.part, p.shells])));
      for (const { level, wall } of rings)
        ledger.push({
          kind: "roof",
          id: r.id,
          field: `opening(L${lv.level})`,
          value: { level, wall, flashing: "not modelled", fire_clearance: "not modelled" },
          provenance: "derived",
          rule: failed ? "roof-chimney-cut-unresolved" : "roof-opened-for-chimney",
        });
      if (!failed) for (const m of met) m.known.open = m.was;
    }
  // Its opening says that such a chimney goes through (ruling RM-D438). The other row is of one that stays closed.
  for (const { h, open } of onHouse.values()) {
    const row = open
      ? ledger.findIndex(
          (a) =>
            a.rule === "wall-through-roof" &&
            a.id === h.wall &&
            a.field === `top_mm(L${h.level})` &&
            !("roof" in (a.value as object)),
        )
      : -1;
    if (row >= 0) ledger.splice(row, 1);
  }
  const keep = (n: MeshNode | LeftOut): boolean => {
    if (n.kind !== "roof" || !n.part) return true;
    if (isRoofWindow(n)) return !gone.has(`L${n.level}/roof:${n.id}`);
    const parts = changed.get(`L${n.level}/roof:${n.id}`);
    // The boards under a wing's eaves are not the slab's own parts, and no chimney opens them.
    if (!parts || n.part === "cheek") return true;
    const shells = parts.get(n.part);
    if (!shells?.length) return false;
    if ("why" in n) n.shells = shells.length;
    else n.shells = shells;
    return true;
  };
  const update = <T extends MeshNode | LeftOut>(entries: T[]): void => {
    let count = 0;
    for (const entry of entries) if (keep(entry)) entries[count++] = entry;
    entries.length = count;
  };
  update(nodes);
  if (sink) {
    update(sink.leftOut);
    update(sink.standing.leftOut);
  }
  // No window is left for the default frame to be of.
  const frame = nodes.some(isRoofWindow) ? -1 : ledger.findIndex((a) => a.rule === FRAME_RULE);
  if (frame >= 0) ledger.splice(frame, 1);
}

/** The underside of the part above a short landing door is the top of its wall. */
interface SlabLayer extends SlabSplit {
  bottom: Um;
}

/** A storey's slab as laid: what of it is whole, and what a roof carried onto the storey cuts (card RM9.380). */
interface LaidSlab extends SlabLayer {
  overDoors: SlabLayer[];
  proud?: Proud;
  /** Its pieces before the roof carried onto the storey took any of it. */
  pieces: Polygon[];
  /** The plan of all that stands at its underside: what a wall of the storey below stops at. */
  foot: Polygon[];
  /** What outdoor surfaces added to it, and the walls below that go on up past that (card RM9.558). */
  added?: StoreySlab["added"];
  /** A room can reach into the wall. Stop its finish where the slab stops. */
  clearDoors?: (pieces: Polygon[], ledger: Assumption[], keep?: (bottom: Um, pieces: Polygon[]) => void) => Polygon[];
  /** The rows of its making, for its own storey to write. */
  ledger: Assumption[];
}

/** The slab and finishes share their allowance. A failed cut belongs only
 * to this build, so record it here without mutating the scene or scanning
 * the ledger in either of the two replay consumers. */
class ThresholdCuts extends RoofCuts {
  blocked?: Record<number, true>;
}

/** Per storey of a building, the landing doors whose doorway starts in the storey under it: read once. */
const underSlab = new WeakMap<readonly Level[], Array<Array<{ o: Level["openings"][number]; own: Level }>>>();

/** Carry a clear well through the threshold, including any gap to the wall face.
 * Leave a slab that covers the landing as written. */
export function landingSlots(levels: readonly Level[], at: number, cuts: ThresholdCuts): LaidSlab["clearDoors"] {
  const lv = levels[at] as Level;
  // The doors whose doorway starts in the storey under this slab: that storey's own, and those of a stair that
  // climbs past storeys, written further down (`on.from`, card RM9.576).
  let all = underSlab.get(levels);
  if (!all) {
    all = levels.map(() => []);
    levels.forEach((own, j) => {
      for (const o of own.openings)
        if (o.on?.top !== undefined && !o.on.slab && !o.on.unbuilt) all?.[j + (o.on.from ?? 0) + 1]?.push({ o, own });
    });
    underSlab.set(levels, all);
  }
  const doors = all[at] ?? [];
  if (!doors.length) return;
  const upper = new Map(lv.openings.filter(fromBelow).map((o) => [o.source.id, o.cut]));
  const slots = doors.map(({ o, own }) => {
    const on = o.on!;
    const landing = own.stairs.find((s) => s.id === on.stair)?.landings?.[on.landing - 1];
    return { slot: rectPolygon(threshold(o, landing, upper.get(o.id))), top: own.elevation + on.top!, own };
  });
  return (pieces, rows, keep) => {
    // Charge each local cut. Cutting all slots at once would pay the square of
    // all their corners even along an otherwise straight gallery.
    const blocked = () => {
      cuts.blocked ??= {};
      for (const { own } of slots) cuts.blocked[own.level] = true;
      rows.push({
        kind: "slab",
        id: "slab",
        field: `landing(L${lv.level})`,
        value: "The slab or its finish could not be cut clear of every landing door.",
        provenance: "derived",
        rule: "landing-door-slab-crosses",
      });
      return pieces;
    };
    if (!cuts.charge(slots.length)) return blocked();
    for (const { slot, top } of slots) {
      // A wall ending within the slab leaves the slab over its lintel and
      // the finish intact. Keep only what the cut actually removed, never
      // filling a void. Commit that layer only if the entire slot succeeded.
      const short = top < lv.elevation;
      if (short && !keep) continue;
      if (!cuts.charge(pieces.length)) return blocked();
      const retained: Polygon[] = [];
      const opened = pieces.map((p) => {
        if (!short) return cuts.split(p, [slot]);
        const split = cuts.divide(p, [slot]);
        if (!split || !cuts.charge(split.under.length)) return null;
        for (const part of split.under) {
          if (!cuts.charge(cornersOf([part]) ** 2)) return null;
          retained.push(part);
        }
        return split.clear;
      });
      if (!opened.every((ps) => ps !== null)) return blocked();
      if (retained.length) keep?.(top, retained);
      pieces = opened.flat();
    }
    return pieces;
  };
}

function laidSlab(
  levels: readonly Level[],
  at: number,
  covering: readonly Overhead[],
  cuts: ThresholdCuts,
  outdoors: SlabCuts,
): LaidSlab {
  const lv = levels[at] as Level;
  const below = levels[at - 1];
  const ledger: Assumption[] = [];
  const bottom = slabBottom(lv, below);
  const { region, pieces: initial, added } = storeySlab(levels, at, ledger, outdoors, { stackOf: flue })!;
  let pieces = initial;
  const clearDoors = landingSlots(levels, at, cuts);
  const retained: { bottom: Um; parts: Polygon[] }[] = [];
  if (clearDoors) {
    pieces = clearDoors(pieces, ledger, (z, parts) => retained.push({ bottom: Math.max(bottom, z), parts }));
  }
  // Where a roof carried onto this storey is lower than the slab, or than the finish on it, neither may come
  // out of it (card RM9.380): the slab stops under the roof there and the finish is left out.
  const proud = proudUnder(lv, covering, region, bottom - lv.elevation, cuts);
  const cut = roofCut(proud, 0);
  const split = cut.layer(pieces);
  if (!retained.length) cut.record(lv, ledger, "slab", "slab");
  const foot = split.under.length && proud ? [...split.clear, ...proud.wedge(split.under)] : pieces;
  // A raised underside does not stop the walls below at the ordinary slab bottom.
  const overDoors = retained.map(({ bottom, parts }) => ({ bottom, ...cut.layer(parts) }));
  if (retained.length) cut.record(lv, ledger, "slab", "slab");
  return { ...split, bottom, proud, pieces, foot, added, ledger, clearDoors, overDoors };
}

/** Where this storey's slab and finishes come out of a roof carried onto it, less what stands through that roof. */
function proudUnder(
  lv: Level,
  covering: readonly Overhead[],
  slab: readonly Polygon[],
  bottom: Um,
  cuts: RoofCuts,
): Proud | undefined {
  if (!lv.carried) return undefined;
  const own = lv.roofs;
  const stands = (region: readonly Polygon[]): Stand[] | null => {
    const field = roofField(covering);
    if (!field) return [];
    const corners = (ps: readonly Polygon[]): number =>
      ps.reduce((n, p) => n + p.outer.length + (p.holes ?? []).reduce((m, h) => m + h.length, 0), 0);
    const floors = corners(lv.floors.map((f) => f.polygon));
    const out: Stand[] = [];
    for (const w of lv.walls) {
      const n = corners(w.footprint);
      const outlines = w.footprint.map((p): Polygon => ({ outer: p.outer }));
      let met = false;
      for (const p of outlines)
        for (const c of region) {
          if (met) break;
          const area = cuts.shared(p, c);
          if (area === undefined) return null;
          met = area > 0;
        }
      if (!met) continue;
      if (
        !cuts.charge(n * (corners(covering.flatMap((r) => (r.planes ?? []).map((p) => ({ outer: p.ring })))) + floors))
      )
        return null;
      if (w.followsRoof ?? wallFollows(field, w, w.footprint)) {
        // Beside a room an outline takes from the roof, or past the roof's edge, a part of it keeps its height.
        const parts: WallPart[] = [];
        // Of a wall whose cap is past the allowance no part is known: nothing is cut to it (card RM9.570).
        for (const p of w.footprint)
          if (field.solid(p, 0, 0, { thickness: w.thickness, outside: w.height, parts }).tooLarge) return null;
        pushAll(
          out,
          parts.flatMap((p) => (p.roof ? [] : [{ plan: p.poly, closes: true }])),
        );
        continue;
      }
      for (const p of w.footprint) {
        // A closed stack holds no floor: the slab inside it is its own too.
        const before = cuts.refused;
        const closed =
          w.heightAuthored &&
          !!p.holes?.length &&
          !lv.floors.some((f) => stackCovers(f.polygon.outer, { outer: p.outer }, cuts) !== false);
        if (cuts.refused !== before) return null;
        out.push(closed ? { plan: { outer: p.outer }, closes: false } : { plan: p, closes: true });
      }
    }
    return out;
  };
  return proudOf(
    // Only what is built can be stood out of: under a wing the main roof is open, and the wing is there (RM9.314).
    covering.flatMap((r) =>
      own.includes(r) ? [] : (r.built?.map((b): Overhead => ({ ...b, rooms: r.rooms, level: r.level })) ?? [r]),
    ),
    own,
    stands,
    slab,
    bottom,
    cuts,
  );
}

/** All layers of one slab (or one finish) have the same top. Keep their separate
 * undersides for the solids, but measure and name the roof cuts together once. */
function roofCut(proud: Proud | undefined, level: number) {
  const under: Polygon[] = [];
  let whole = false;
  function layer(polys: readonly Polygon[]): SlabSplit {
    const split: SlabSplit = { under: [], clear: [] };
    for (const p of polys) {
      const s = proud ? proud.split(p, level) : { under: [], clear: [p] };
      if (!s) whole = true;
      else if (s.under.length) {
        pushAll(split.under, s.under);
        pushAll(under, s.under);
      }
      pushAll(split.clear, s?.clear ?? [p]);
    }
    return split;
  }
  function record(lv: Level, ledger: Assumption[], kind: "slab" | "floor", id: string) {
    const row = (value: Assumption["value"], provenance: "default" | "derived", rule: string) =>
      ledger.push({ kind, id, field: `cut(L${lv.level})`, value, provenance, rule });
    if (proud && under.length)
      row(
        {
          area_mm2: Math.round(planArea(under) / (MM * MM)),
          roofs: proud.roofs(under, level).join(" "),
          // The viewer's walk reads the rooms as declared.
          ...(kind === "floor" ? { walk_mode: "still walked on" } : {}),
        },
        "derived",
        `${kind}-cut-under-carried-roof`,
      );
    if (whole) row("not cut to the roof carried onto this storey", "default", `${kind}-not-cut-under-carried-roof`);
  }
  return { layer, record };
}

/** A placed piece `by` µm higher. */
function shifted(piece: ReturnType<typeof fittedFurniture>[number], by: number): typeof piece {
  if (!piece) return piece;
  const up = (s: Shell): Shell => ({ ...s, positions: s.positions.map((v, k) => (k % 3 === 1 ? v + by : v)) });
  return { ...piece, shells: piece.shells.map((s) => s && up(s)) };
}

/** The outdoor surfaces on the declared ground so far, over every storey, and how many steps above it each lies. */
interface GroundSurfaces {
  /** The flat ground, where the plan writes one. */
  z?: number;
  /** The terrain the surfaces' `on` pieces lie in. */
  field?: TerrainField;
  laid: Array<{ polys: readonly Polygon[]; step: number }>;
}

/** A wall's plan with its flue, if it is a stack: over a stack the roof's boards close as over its walls. */
const withFlue = (w: Level["walls"][number], stack: Stack | null | undefined): readonly Polygon[] => {
  if (!stack) return w.footprint;
  return w.footprint[0]?.holes?.length ? [stack.plan] : [...w.footprint, stack.plan];
};

/** The storey above as the boards under a wing's eaves meet it (card RM9.314). */
function storeyOver(
  above: Level,
  levels: readonly Level[],
  slab: readonly Polygon[],
  bottom: number,
  e: number,
  allowance: RoofCuts,
): StoreyOver {
  const field = roofField(roofsOver(above, levels));
  const top = above.elevation - e;
  const walls = above.walls.map((w) => ({
    plan: withFlue(w, flue(w, above, allowance)),
    ...(field && (w.followsRoof ?? wallFollows(field, w, w.footprint)) ? {} : { top: top + w.height }),
  }));
  return { slab, bottom, top, walls };
}

function levelNodes(
  lv: LaidLevel,
  ledger: Assumption[],
  defaulted: Set<string>,
  flatRoof: FlatRoofPlan | undefined,
  doors: DoorPose,
  chimneys: Chimneys,
  levels: readonly Level[],
  slabs: ReadonlyArray<() => LaidSlab>,
  at: number,
  guards: Guard[] = [],
  sink?: SolidSink,
  covering: readonly Overhead[] = lv.roofs,
  ground?: StoreyGround,
  onGround?: GroundSurfaces,
  place?: StepsPlace,
  moves: ReadonlyArray<ReadonlyMap<Wall, WallMove>> = [],
  off?: OffRooms,
  boxed = false,
): MeshNode[] {
  const laid = (slabs[at] as () => LaidSlab)();
  const below = levels[at - 1];
  const above = levels[at + 1];
  const e = lv.elevation;
  const walls: ReadonlyMap<Wall, WallMove> = moves[at] ?? new Map();
  const out: MeshNode[] = [];
  /**
   * Degenerate holes `extrude` left out of the shells built since the last `node` call (and the
   * holes a T0 part was built without, `t0Shells`: degenerate, or touching its outline). Every
   * shell below is built in the arguments of (or just before) the `node` call it belongs to, so
   * `node` reads and resets this count for its own shells.
   */
  let holesLeftOut = 0;
  /** The shells since the last `node` call that `extrude` refused for the size of their caps (`MAX_CAP_SPLIT_WORK`). */
  let capsTooLarge = 0;
  const prism: typeof extrude = (poly, z0, z1, splits) => {
    const s = extrude(poly, z0, z1, splits, () => capsTooLarge++);
    if (s) {
      holesLeftOut += degenerateHoles(poly);
      sink?.prism(s, poly, z0, z1);
    }
    return s;
  };
  /** An opening is built in its wall as written, and goes to the ground by this much (card RM9.557). */
  let moveBy = 0;
  const onItsGround = (s: Shell): Shell => {
    if (moveBy === 0) return s;
    const to = { ...s, positions: s.positions.map((v, k) => (k % 3 === 1 ? v + moveBy : v)) };
    sink?.moved(s, to, moveBy);
    return to;
  };
  const node = (
    kind: NodeKind,
    id: string,
    order: number,
    shells: Array<Shell | null>,
    extras: MeshNode["extras"] = {},
    part?: string,
  ): void => {
    const ok = shells.flatMap((s) => (s === null ? [] : [onItsGround(s)]));
    // A shell left out for the size of its caps is said apart from a degenerate one (card RM9.570).
    const large = Math.min(capsTooLarge, shells.length - ok.length);
    capsTooLarge = 0;
    if (large > 0) {
      ledger.push({
        kind,
        id,
        field: "shells_dropped",
        value: large,
        provenance: "derived",
        rule: "shell-caps-too-large",
      });
    }
    // A refused shell (degenerate, or a hole touching its ring) is never dropped silently.
    if (shells.length - ok.length > large) {
      ledger.push({
        kind,
        id,
        field: "shells_dropped",
        value: shells.length - ok.length - large,
        provenance: "derived",
        rule: "shell-degenerate-or-touching-hole",
      });
    }
    // Nor is a degenerate hole a shell was built without (it cut nothing).
    if (holesLeftOut > 0) {
      ledger.push({
        kind,
        id,
        field: "holes_dropped",
        value: holesLeftOut,
        provenance: "derived",
        rule: "hole-degenerate",
      });
      holesLeftOut = 0;
    }
    if (ok.length === 0) return;
    const made: MeshNode = {
      key: `L${BigInt(lv.level)}/${kind}:${nameOf(id)}${part ? `:${part}` : ""}`,
      level: lv.level,
      kind,
      id,
      ...(part ? { part } : {}),
      stage: STAGE[kind],
      order,
      ...(kind === "roof" ? { hidden: true } : {}),
      extras,
      shells: ok,
    };
    out.push(made);
    sink?.node(made);
  };

  // Slab: the rooms ∪ the storey's wall outline, less its voids, below the floor level (§4.2), as
  // thick as the storey's own `level … slab` when the plan writes one (card RM6.1b), else 200 mm. An
  // authored slab that reaches the floor of the storey below stops at that floor: the core accepts
  // the plan (its clear height below is omitted, `slab-above-too-thick`), and so does the preview.
  const { bottom } = laid;
  if (below && slabTooThick(lv, below)) {
    ledger.push({
      kind: "slab",
      id: "slab",
      field: `bottom_mm(L${lv.level})`,
      value: {
        storey_below: below.level,
        slab_mm: (lv.slab as number) / MM,
        storey_below_height_mm: (e - below.elevation) / MM,
        bottom_mm: bottom / MM,
      },
      provenance: "derived",
      rule: "slab-above-too-thick",
    });
  }
  const { proud } = laid;
  pushAll(ledger, laid.ledger);
  const slabShells = ({ clear, under, bottom }: SlabLayer) => [
    ...clear.map((p) => prism(p, bottom, e)),
    // Its top slopes: a view that draws no roof does not draw it either, and its sheet counts it as left out.
    ...under.flatMap((p) => {
      const tops = sink && ([] as TopPiece[]);
      const lowered = proud?.lowered(p, 0, e, tops, bottom - e);
      if (lowered?.tooLarge) capsTooLarge++;
      const shells = lowered?.shells ?? [];
      const pieces = (tops ?? []).map((t): PlanePiece => ({ ...t, z0: bottom }));
      const drawn: DrawnAs = new Map();
      drawAs(
        drawn,
        shells.filter((s): s is Shell => s !== null),
        pieces,
      );
      sink?.drawn(drawn);
      return shells;
    }),
  ];
  const slab = slabShells(laid);
  node("slab", "slab", 0, laid.overDoors.length ? slab.concat(laid.overDoors.flatMap(slabShells)) : slab, {
    thickness_mm: lv.slab === undefined ? SLAB_MM : (e - bottom) / MM,
  });

  // Floors: each room less the voids that fall in it.
  /** What an outdoor surface on a floor finds of it: the room, less what a carried roof took. */
  const finishes = new Map<Level["floors"][number], readonly Polygon[]>();
  const floorLifts = new Map<string, number>();
  const raised = new BoxTree<{ box: ReturnType<typeof boxOf>; polygon: Polygon; lift: number }>();
  lv.floors.forEach((f, i) => {
    if (f.lift) floorLifts.set(f.id, f.lift);
    let pieces = f.polygon.holes?.length ? [f.polygon] : lessVoids(f.polygon.outer, lv.voids, `floor:${f.id}`, ledger);
    if (laid.clearDoors) pieces = laid.clearDoors(pieces, ledger);
    const z0 = e + (f.lift ?? 0);
    // Its finish: the author's `floor` word when the plan wrote one (card RM8.7), a stated fact and
    // so not ledgered; else from its declared uses (visual-assets V9), a drafting default, ledgered
    // per floor. A word this package does not know (a hand-made Scene3D) falls back to the default.
    const authored = wordFinish(f.pattern);
    const finish = authored ?? floorFinish(f.uses);
    if (authored === undefined)
      ledger.push({
        kind: "floor",
        id: f.id,
        field: "finish",
        value: finish,
        provenance: "default",
        rule: "floor-finish-default",
      });
    const cut = roofCut(proud, z0 - e + FLOOR_FINISH_MM * MM);
    const { clear } = cut.layer(pieces);
    cut.record(lv, ledger, "floor", f.id);
    finishes.set(f, proud ? clear : [f.polygon]);
    if (f.lift) for (const polygon of clear) raised.add({ box: boxOf(polygon.outer), polygon, lift: f.lift });
    node(
      "floor",
      f.id,
      i,
      clear.map((p) => prism(p, z0, z0 + FLOOR_FINISH_MM * MM)),
      {
        ...(f.uses?.length ? { uses: f.uses.join(" ") } : {}),
        ...(f.lift ? { lift_mm: f.lift / MM } : {}),
        finish,
      },
    );
  });

  // Under the storey above's slab, a wall or a column stops at the slab's underside (public-surfaces
  // X4 follow-up): the slab, [above − its thickness, above] (the storey above's own `slab` when
  // written, card RM6.1b, else 200 mm), would otherwise share its outer face over that band, two
  // coplanar faces that fight in depth (a sliver along the storey joint in the assembled view), and
  // the two solids would overlap. It is stopped when its whole plan (a wall's
  // body pieces and its openings' cuts) lies in or on the slab above, less its voids (`coveredBy`:
  // a wall across a notch of the storey above, or under a stair's void, keeps its height). An
  // opening whose head reaches past the underside is cut there too: the slab is its lintel (ledgered
  // `head-at-slab-above`). A wall declared taller than its storey is cut at the underside all the
  // same: what the plan declares above it would stand inside the slab and the storey above. With no
  // storey above (one storey, or the top one), nothing is stopped. An authored slab above that
  // reaches this storey's floor (`slab-above-too-thick`) is laid down to it, so the underside is the
  // floor itself and what stands under that slab stops there, at no height, inside nothing.
  const ceiling = above ? slabBottom(above, lv) - e : 0;
  const filled = above !== undefined && slabTooThick(above, lv);
  const laidAbove = above && (ceiling > 0 || filled) ? (slabs[at + 1] as () => LaidSlab)() : undefined;
  const slabAbove = laidAbove?.foot ?? [];
  const { atSlab, atRail, atPlinth } = chimneys;
  let withoutAdded: { foot: Polygon[]; pieces: Polygon[] } | undefined;
  /**
   * The slab above as `w` meets it. What an outdoor surface added to it stops at the faces of a wall that goes on up
   * past it (card RM9.558): all of that wall's edges lie on it, and it stops under none of it.
   */
  const slabOverWall = (w: Level["walls"][number]): { foot: Polygon[]; pieces: Polygon[] } => {
    const added = laidAbove?.added;
    if (!laidAbove || !added?.past.has(w.id)) return { foot: slabAbove, pieces: laidAbove?.pieces ?? [] };
    if (withoutAdded) return withoutAdded;
    const before = atSlab.refused;
    const own = (ps: Polygon[]): Polygon[] => ps.filter((p) => !withinAdded(p, added.parts, atSlab));
    const foot = own(laidAbove.foot);
    const made = { foot, pieces: laidAbove.pieces === laidAbove.foot ? foot : own(laidAbove.pieces) };
    // Read again for each wall once the allowance is out, so that each has its row.
    if (atSlab.refused === before) withoutAdded = made;
    return made;
  };
  /**
   * A closed stack that the slab above was declared over and the roof left a part of: it stops whole. One side of it
   * alone would go up through the roof, open on the slab's side.
   */
  const straddles = (w: Level["walls"][number], rings: ReadonlyArray<readonly Pt[]>): boolean =>
    laidAbove !== undefined &&
    laidAbove.foot !== laidAbove.pieces &&
    w.heightAuthored === true &&
    rings.every((r) => atSlab.covers(r, slabOverWall(w).pieces)) &&
    (w.footprint.some(
      (p) => (p.holes?.length ?? 0) > 0 && !lv.floors.some((f) => atSlab.covers(f.polygon.outer, [{ outer: p.outer }])),
    ) ||
      flue(w, lv, chimneys.cuts) !== undefined);
  const stopped = (height: number, rings: ReadonlyArray<readonly Pt[]>, slab = slabAbove): boolean =>
    height > ceiling && (ceiling > 0 || filled) && rings.every((r) => atSlab.covers(r, slab));
  const uncut = new Set<string>();
  /**
   * The row of a wall or a column that keeps its height because it is not cut, and whether the work's limit is why.
   * One a storey for each: past the limit the same one can be refused at the slab, and again at the storey above.
   */
  const notCut = (kind: "wall" | "column", id: string, at: "slab" | "storey", limit: boolean): void => {
    if (uncut.has(`${kind}:${id}`)) return;
    uncut.add(`${kind}:${id}`);
    ledger.push({
      kind,
      id,
      field: `top_mm(L${lv.level})`,
      value: `not cut at the ${at} above${limit ? ": past the limit on the work" : ""}`,
      provenance: "default",
      rule: `part-under-${at}-above-not-cut`,
    });
  };
  /** A piece of a wall's plan: whether it stands under the slab above, or free of the storey above. */
  type Piece = { poly: Polygon; stop: boolean; free?: boolean; graze?: boolean };
  // A narrow contact stops its own wall solid, but cannot lower the whole opening.
  const stopsHead = (x: Piece): boolean => x.stop && !x.graze;
  /** A plan cut along the slab's edge, `null` when it cannot be. */
  const cutAtSlab = (
    p: Polygon,
    kind: "wall" | "column" | "opening" | "trim" = "wall",
    region: readonly Polygon[] = slabAbove,
  ): Piece[] | null => {
    const samples = kind === "wall" || kind === "opening" ? lv.wallArcPoints : undefined;
    const s = atSlab.cut(p, region, "slab", samples);
    if (!s) return null;
    const partial = (kind === "opening" || kind === "trim") && s.clear.length > 0 && s.under.length > 0;
    if (partial && !atSlab.charge(s.under.length)) return null;
    const down: Piece[] = [];
    for (const poly of s.under) {
      if (partial && !atSlab.charge(poly.outer.length + (poly.holes?.length ?? 0))) return null;
      if (partial && !atSlab.charge(cornersOf([poly]))) return null;
      const graze =
        partial &&
        (planArea([poly]) <= FLOOR_OVERLAP_MIN_UM2 ||
          isSliver(poly, s.arcUnder?.has(poly) ? atSlab.curveTolMm : undefined));
      down.push({ poly, stop: true, graze });
    }
    return [...s.clear.map((poly) => ({ poly, stop: false })), ...down];
  };
  /** {@link cutAtSlab} for the column `id`: whole when nothing reaches the slab, and, with a row, when it is not cut. */
  const splitAtSlab = (id: string, poly: Polygon): Piece[] => {
    const before = atSlab.refused;
    const cut = ceiling <= 0 ? undefined : cutAtSlab(poly, "column");
    if (cut === null) notCut("column", id, "slab", atSlab.refused !== before);
    return cut ?? [{ poly, stop: false }];
  };
  /**
   * A wall only part of whose plan lies under the slab above (card RM9.206): its body pieces, its
   * openings' cuts and its whole owned plan, each cut along the slab's edge (`cutUnder`). `undefined`
   * when less than 1 cm² of it lies under the slab, `null` when a piece cannot be cut.
   */
  const partOf = (w: Level["walls"][number], cut: Level["openings"]) => {
    const beyond = w.height > ceiling && (ceiling > 0 || filled);
    if (!beyond) return undefined;
    const slab = slabOverWall(w).foot;
    let under = 0;
    for (const p of [...w.body, ...cut.map((o) => ({ outer: o.cut }))]) {
      let own = 0;
      for (const r of slab) {
        const area = atSlab.shared(p, r);
        if (area === undefined) return undefined;
        own += area;
      }
      under += own;
    }
    if (!(under > FLOOR_OVERLAP_MIN_UM2)) return undefined;
    const body = w.body.map((p) => cutAtSlab(p, "wall", slab));
    const cuts = cut.map((o) => cutAtSlab({ outer: o.cut }, "opening", slab));
    const plan = w.footprint.map((p) => cutAtSlab(p, "wall", slab));
    if ([...body, ...cuts, ...plan].some((p) => p === null)) return null;
    const stands = (ps: Array<Piece[] | null>): Piece[] => ps.flatMap((p) => p ?? []);
    return {
      body: stands(body),
      cuts: new Map(cut.map((o, k) => [o.id, cuts[k] as Piece[]] as const)),
      plan: stands(plan).flatMap((p) => (p.stop ? [p.poly] : [])),
      clear: planArea(stands(plan).flatMap((p) => (p.stop ? [] : [p.poly]))),
    };
  };
  // The storey is in the field: an id may stand on several storeys.
  const stopLedger = (kind: string, id: string): void => {
    ledger.push({
      kind,
      id,
      field: `top_mm(L${lv.level})`,
      value: ceiling / MM,
      provenance: "derived",
      rule: "stops-under-slab-above",
    });
  };

  // The declared roof planes over the storey (card RM9.77): its own, then a roof of a storey below that the
  // core carries onto it (`roofsOver`). What stands under them ends at their underside, by one rule whichever
  // storey writes the roof. Absent on a storey under none, where every top below is as it always was.
  const field = roofField(covering);
  /** A solid built under the planes, told to the sink with its lowest and highest top, and its top past the roof's edge. */
  const underRoof = (
    poly: Polygon,
    bottom: number,
    built: FollowedSolid,
    outside?: number,
    capped = false,
    pieces?: TopPiece[],
  ): FollowedSolid => {
    // Counted here, where it is built for a node, and never where a solid is only asked about.
    if (built.tooLarge) capsTooLarge++;
    const tops = { low: e + built.low, high: e + built.high, capped, ...(pieces ? { pieces } : {}) };
    sink?.follows(built.shells, poly, e + bottom, tops, outside === undefined ? undefined : e + outside);
    return built;
  };
  /** Where the pieces of a top are kept for the sink; none is asked for without one. */
  const topsOf = (): { tops: TopPiece[] } | undefined => (sink ? { tops: [] } : undefined);
  const overhead = field && above ? slabRegion(above.footprint, above.floors, []).map(({ outer }) => ({ outer })) : [];
  /**
   * How the top of a wall or a column follows the roof, `undefined` when it keeps its own `height`.
   * Under a slab, or under anything of the storey above, the roof only lowers it. A wall or a post only
   * partly under it is cut there first, and the rest goes up to the roof (card RM9.418, `clearOf`).
   */
  const followOf = (polys: readonly Polygon[], height: number, stop: boolean): Follow => {
    if (stop) return { cap: ceiling, outside: ceiling };
    const under = overhead.some((r) =>
      polys.some((p) => (atSlab.shared(p, r) ?? Number.POSITIVE_INFINITY) > FLOOR_OVERLAP_MIN_UM2),
    );
    return { ...(under ? { cap: height } : {}), outside: height };
  };
  /**
   * Pieces that follow the roof, those not under the slab cut again where the storey above ends:
   * past it a piece is `free` of it and goes up to the roof. `undefined` when less than 1 cm² is
   * free, or when a piece cannot be cut, which is ledgered: then the whole keeps its height.
   */
  const clearOf = (
    kind: "wall" | "column",
    id: string,
    plan: ReadonlyArray<readonly Piece[]>,
    over: readonly Polygon[] | undefined,
  ): Piece[][] | undefined => {
    const before = over ? atSlab.refused : -1;
    // Two storeys can divide one curved wall into different chords, up to the scene's curve tolerance apart.
    const samples = kind === "wall" ? lv.wallArcPoints : undefined;
    const cut = plan.map((ps) =>
      ps.map((x) => {
        if (x.stop) return [x];
        const s = over ? atSlab.cut(x.poly, over, "slab", samples) : null;
        return (
          s && [...s.clear.map((poly) => ({ ...x, poly, free: true })), ...s.under.map((poly) => ({ ...x, poly }))]
        );
      }),
    );
    if (cut.flat().some((p) => p === null)) {
      notCut(kind, id, "storey", atSlab.refused !== before);
      return undefined;
    }
    const pieces = cut.map((ps) => ps.flatMap((p) => p ?? []));
    const free = planArea(pieces.flat().flatMap((x) => (x.free ? [x.poly] : [])));
    return free > FLOOR_OVERLAP_MIN_UM2 ? pieces : undefined;
  };
  const met = new Map<Level["walls"][number], Polygon[] | undefined>();
  /**
   * The storey above as the wall `w`, whose plan is `polys`, meets it, a ledge beside the wall above included
   * (`overWall`); worked out once.
   */
  const overOf = (w: Level["walls"][number], polys: readonly Polygon[]): Polygon[] | undefined => {
    if (!above) return undefined;
    if (!met.has(w)) {
      const upper = above.footprint.map((outer) => ({ outer }));
      met.set(
        w,
        overWall(overhead, upper, above.walls, polys, w.thickness, (n) => atSlab.charge(n)),
      );
    }
    return met.get(w);
  };
  const clearWalls = new Map<Level["walls"][number], ClearWall | undefined>();
  /** What of a wall is clear of the storey above, `undefined` when it cannot be cut there. */
  const clearWall = (w: Level["walls"][number], polys: readonly Polygon[]): ClearWall | undefined => {
    if (!clearWalls.has(w)) {
      const down = overOf(w, polys);
      const cut = down && polys.map((p) => atSlab.cut(p, down, "slab", lv.wallArcPoints));
      const free = cut?.every((c) => c !== null) ? cut.flatMap((c) => c?.clear ?? []) : undefined;
      clearWalls.set(w, down && free && { plan: polys, thickness: w.thickness, down, free });
    }
    return clearWalls.get(w);
  };
  /** The storey's walls that take their height from it, each with its box; read once, when a post is first looked for. */
  let wallBoxes: Array<{ o: Level["walls"][number]; box: readonly [number, number, number, number] }> | undefined;
  /** What of `w` would stand up alone at a corner of the storey above (`isPost`), and so stays down with the rest there. */
  const postsOf = (w: Level["walls"][number], polys: readonly Polygon[], pieces: readonly Piece[]): Polygon[] => {
    const reach = POST_REACH * w.thickness;
    const small = pieces.some((x) => x.free && extentOf(x.poly) <= reach);
    const own = small ? clearWall(w, polys) : undefined;
    if (!own) return [];
    if (!wallBoxes) {
      const takers = lv.walls.filter((o) => !o.heightAuthored);
      if (!atSlab.charge(takers.reduce((n, o) => n + cornersOf(o.footprint), 0))) return [];
      wallBoxes = takers.map((o) => ({ o, box: boxOf(o.footprint.flatMap((p) => p.outer)) }));
    }
    const boxes = wallBoxes;
    if (!atSlab.charge(cornersOf(own.free))) return [];
    return own.free.filter((p) => {
      if (extentOf(p) > reach || !atSlab.charge(boxes.length)) return false;
      const near = boxes.filter((b) => b.o !== w && boxesNear(b.box, boxOf(p.outer), reach));
      const walls = near.map(({ o }) => clearWall(o, o.footprint));
      // A neighbour that is not cut goes up or stays whole: nothing is known of a post beside it.
      return walls.every((o) => o !== undefined) && isPost(p, [own, ...walls], (n) => atSlab.charge(n));
    });
  };
  /** {@link clearOf} for a wall whose plan is `polys`, a ledge of it beside the wall above left down (`overWall`). */
  const wallClearOf = (
    w: Level["walls"][number],
    polys: readonly Polygon[],
    plan: ReadonlyArray<readonly Piece[]>,
  ): Piece[][] | undefined => {
    if (!above) return undefined;
    const over = overOf(w, polys);
    const pieces = clearOf("wall", w.id, plan, over);
    const posts = pieces && over ? postsOf(w, polys, pieces.flat()) : [];
    return over && posts.length ? clearOf("wall", w.id, plan, [...over, ...posts]) : pieces;
  };
  const followLedger = (kind: "wall" | "column", id: string, low: number, high: number): void => {
    ledger.push({
      kind,
      id,
      field: `top_mm(L${lv.level})`,
      value: { low: low / MM, high: high / MM },
      provenance: "derived",
      rule: "top-follows-roof",
    });
  };
  /**
   * Two pitched roofs of one storey one over the other: a top follows the first written (of two that share a
   * wall, the higher: `Roof.sharesWith`) up through a lower one (RM9.280). Not told: a flat roof, which has no planes to follow, and a
   * lower roof that `shapers` leaves out, where a polygon that covers the rooms of the storey is there too.
   */
  const throughLedger = (kind: "wall" | "column", id: string, built: readonly FollowedSolid[]): void => {
    const lower = new Set(built.flatMap((b) => [...(b.through ?? [])]));
    if (lower.size > 0)
      ledger.push({
        kind,
        id,
        field: `through(L${lv.level})`,
        value: [...lower].sort(),
        provenance: "derived",
        rule: "top-through-lower-roof",
      });
  };

  /**
   * How far a post outdoors goes to the ground (µm over the floor; card RM9.427), its foot and its top. One
   * that carries something keeps its top, and its foot only goes down; one with nothing over it moves whole.
   */
  const postOn = (id: string, box: Polygon, centre: Pt): { foot: number; top: number } => {
    if (ground?.past(centre))
      ledger.push(outsideTerrain("column", id, lv.level, ground.zAt(centre), !ground.at(centre)));
    const foot = ground && footUnder(ground, centre, box);
    if (foot === undefined) return { foot: 0, top: 0 };
    const to = foot - e;
    const load = [
      ...covering.map((r) => ({ outer: r.ring })),
      ...(above ? [...above.footprint.map((outer) => ({ outer })), ...above.floors.map((f) => f.polygon)] : []),
      ...(above?.outdoor ?? []).map(outdoorReach),
    ].some((q) => overlapArea(box, q) > FLOOR_OVERLAP_MIN_UM2);
    const moved = load ? { foot: Math.min(0, to), top: 0 } : { foot: to, top: to };
    if (moved.foot !== 0)
      ledger.push({
        kind: "column",
        id,
        field: `foot_mm(L${lv.level})`,
        value: { foot: (e + moved.foot) / MM, top: load ? "kept" : "moved with it" },
        provenance: "derived",
        rule: "column-on-ground",
      });
    return moved;
  };
  lv.columns.forEach((c, i) => {
    const box = rect(c.at[0], c.at[1], c.at[0] + c.size.w, c.at[1] + c.size.h);
    const post = postOn(c.id, box, [c.at[0] + c.size.w / 2, c.at[1] + c.size.h / 2]);
    const before = atSlab.refused;
    const stop = stopped(lv.storeyHeight, [box.outer]);
    if (atSlab.refused !== before) notCut("column", c.id, "slab", true);
    if (field?.over([c.at[0] + c.size.w / 2, c.at[1] + c.size.h / 2])) {
      // A post belongs to the roof its centre is under, and its whole top lies in that roof's plane.
      const { cap } = followOf([box], lv.storeyHeight, stop);
      // As it belongs to the storey above when its centre is under that; else only what is under it stops there.
      const centre: Pt = [c.at[0] + c.size.w / 2, c.at[1] + c.size.h / 2];
      const pieces =
        cap === undefined || stop || overhead.some((r) => ringWhere(centre, r.outer) !== false)
          ? undefined
          : clearOf("column", c.id, [splitAtSlab(c.id, box)], overhead)?.[0];
      if (pieces) {
        const built = pieces.map((x) => {
          const tops = topsOf();
          const to = { ...(x.free ? {} : { cap: x.stop ? ceiling : (cap as number) }), ...tops };
          return underRoof(x.poly, post.foot, field.solid(x.poly, post.foot, e, to), undefined, !x.free, tops?.tops);
        });
        const [low, high] = [minOf(built.map((b) => b.low)), maxOf(built.map((b) => b.high))];
        followLedger("column", c.id, low, high);
        throughLedger("column", c.id, built);
        node(
          "column",
          c.id,
          i,
          built.flatMap((b) => b.shells),
          { top_low_mm: low / MM, top_high_mm: high / MM },
        );
        return;
      }
      const tops = topsOf();
      const to = { ...(cap !== undefined ? { cap } : {}), ...tops };
      const s = underRoof(box, post.foot, field.solid(box, post.foot, e, to), undefined, false, tops?.tops);
      if (stop && s.high === ceiling) stopLedger("column", c.id);
      followLedger("column", c.id, s.low, s.high);
      throughLedger("column", c.id, [s]);
      node("column", c.id, i, s.shells, { top_low_mm: s.low / MM, top_high_mm: s.high / MM });
      return;
    }
    if (stop) stopLedger("column", c.id);
    node("column", c.id, i, [prism(box, e + post.foot, e + (stop ? ceiling : lv.storeyHeight) + post.top)]);
  });

  // Stairs (card X3): each climb is built once, on the storey it climbs from. This storey's own
  // `dir up` stairs climb to the storey above (or this storey's height on the top storey); a
  // `dir down` stair of the storey above with no `dir up` stair of its id here climbs from here
  // too. A `dir down` stair here is the top of a climb built below, or, on the lowest storey, one
  // with nothing to climb from.
  const climbs: Array<{ s: Stair; order: number; rise: number; from: "own" | "above"; top?: number }> = [];
  lv.stairs.forEach((s, i) => {
    if (s.dir === "up") {
      // The storey the core has it climb to: one between that draws no stair of its id is passed (card RM9.576).
      const top = stopAbove(levels, at, s.id);
      const to = top === undefined ? above : (levels[top] as Level);
      climbs.push({
        s,
        order: i,
        rise: to ? to.elevation - e : lv.storeyHeight,
        from: "own",
        ...(top !== undefined && top > at + 1 ? { top } : {}),
      });
      if (to && to !== above)
        ledger.push({
          kind: "stair",
          id: s.id,
          field: `rise(L${lv.level})`,
          value: { to_level: to.level, rise_mm: (to.elevation - e) / MM },
          provenance: "derived",
          rule: "stair-rise-past-storey",
        });
      if (!above) {
        ledger.push({
          kind: "stair",
          id: s.id,
          field: "rise_mm",
          value: lv.storeyHeight / MM,
          provenance: "default",
          rule: "stair-rise-storey-height",
        });
      }
    } else if (!below) {
      ledger.push({
        kind: "stair",
        id: s.id,
        field: "geometry",
        value: "omitted",
        provenance: "default",
        rule: "stair-down-no-storey-below",
      });
    }
  });
  // A `rail` clause on the upper stop of a climb built from the storey below is not read: the climb is
  // its `dir up` statement's, and that one's clause (or none) decides.
  for (const s of lv.stairs)
    if (
      s.dir === "down" &&
      s.rail &&
      (below?.stairs.some((t) => t.id === s.id && t.dir === "up") || climbFrom(levels, at, s.id) !== undefined)
    )
      ledger.push({
        kind: "stair",
        id: s.id,
        field: `rail(L${lv.level})`,
        value: "not-read",
        provenance: "default",
        rule: "stair-rail-on-upper-stop",
      });
  (above?.stairs ?? []).forEach((s, i) => {
    const partnered = lv.stairs.some((t) => t.id === s.id && t.dir === "up");
    if (s.dir === "down" && !partnered && above && !climbsFromLower(levels, at, s.id))
      climbs.push({ s, order: lv.stairs.length + i, rise: above.elevation - e, from: "above" });
  });
  const openings = new Map(lv.openings.map((o) => [o.id, o] as const));
  const hostOf = new Map(lv.walls.map((w) => [w.id, w] as const));
  /** How far an opening of the storey `levels[j]` goes to the ground (card RM9.557), `hosts` being its walls. */
  const downIn =
    (j: number, hosts: ReadonlyMap<string, Wall>) =>
    (o: Level["openings"][number]): number => {
      const host = hosts.get(o.host);
      return host ? openingDown(o, moves[j]?.get(host), (levels[j] as Level).elevation) : 0;
    };
  const downOf = downIn(at, hostOf);
  /** Where a wall starts, and an opening as it is built, over the storey's floor as every other height is. */
  const footAt = (w: Level["walls"][number] | undefined): number => ((w && walls.get(w)?.foot) ?? e) - e;
  const sillOf = (o: Level["openings"][number]): number => o.sill + downOf(o);
  const headOf = (o: Level["openings"][number]): number => o.head + downOf(o);
  const obstacles = climbs.length ? railObstacles(lv, (n) => atSlab.charge(n)) : undefined;
  const stairFloor = e + FLOOR_FINISH_MM * MM;
  // The slab above and its finish, which a stair's railing stands clear of (card RM9.288).
  const overRails =
    climbs.length && above && laidAbove
      ? [
          { foot: slabAbove, bottom: laidAbove.bottom },
          ...laidAbove.overDoors.map((x) => ({ foot: [...x.clear, ...x.under], bottom: x.bottom })),
        ].map((x) => slabOver(x.foot, x.bottom, above.elevation + FLOOR_FINISH_MM * MM, (n) => atRail.charge(n)))
      : [];
  // The probe a stair's balustrade asks (card RM8.6): is this plan point inside a wall's body or a
  // column of the storey, or in an opening that closes the wall beside the tread there (`openingCloses`)?
  // A wall that ends lower than the tread is beside nothing: a low one, or one the roof cuts.
  let probeLimit = false;
  const probe = field && (climbs.length || lv.openings.length) ? localRoofProbes(covering, atSlab) : undefined;
  const unreadProbe = (): true => {
    probeLimit = true;
    return true;
  };
  /**
   * Whether a wall of a storey stands beside a tread `tread` over that storey's floor at `p`, read under the roofs
   * over that storey (`roofs`, `under`): one for the storey the climb starts on, one for each it passes.
   */
  const besideIn = (
    under: typeof field,
    roofs: typeof probe,
    cutsOf: ReadonlyMap<string, Level["openings"][number]>,
    reach: number,
  ) => {
    const atRoof = new Map<Level["walls"][number], boolean>();
    return (w: Level["walls"][number], p: Pt, tread: number): boolean => {
      let top = w.height;
      if (under) {
        let follows = w.followsRoof ?? atRoof.get(w);
        if (follows === undefined) {
          if (!atSlab.charge(w.cuts.length + w.body.length)) return unreadProbe();
          const plan = [
            ...w.body,
            ...w.cuts.flatMap((id) => {
              const o = cutsOf.get(id);
              return o ? [{ outer: o.cut }] : [];
            }),
          ];
          const local = roofs?.(plan, true);
          if (local === undefined) return unreadProbe();
          follows = !!local && wallFollows(local, w, plan);
          atRoof.set(w, follows);
        }
        if (follows) {
          // Over 2 x 2 cm about the point, wider than a sliver the roof does not read.
          const r = 10 * MM;
          const patch = [rect(p[0] - r, p[1] - r, p[0] + r, p[1] + r)];
          const local = roofs?.(patch);
          if (local === undefined) return unreadProbe();
          const low = local?.underside(patch);
          if (low) top = (low.low + low.high) / 2;
        }
      }
      // One that reaches the storey's height is beside every tread: the last stand beside the slab above it.
      return top > tread || top >= reach;
    };
  };
  const besideTread = besideIn(field, probe, openings, above ? Math.min(ceiling, lv.storeyHeight) : lv.storeyHeight);
  // A climb that passes a storey (card RM9.576) stands beside that storey's walls, columns and openings from its
  // floor up, and under each slab it passes: every tread asks the storey it stands in.
  interface Passed {
    e: Um;
    obstacles: ReturnType<typeof railObstacles>;
    hosts: Map<string, Level["walls"][number]>;
    beside: (w: Level["walls"][number], p: Pt, tread: number) => boolean;
    /** How far an opening there goes to the ground: a storey a cellar stair passes may lie on it (card RM9.557). */
    down: (o: Level["openings"][number]) => number;
  }
  const own: Passed = { e, obstacles, hosts: hostOf, beside: besideTread, down: downOf };
  const passed = new Map<number, Passed>();
  const storeyOf = (z: number, top: number | undefined): Passed => {
    let j = at;
    if (top !== undefined) while (j + 1 < top && (levels[j + 1] as Level).elevation + FLOOR_FINISH_MM * MM <= z) j++;
    if (j === at) return own;
    let read = passed.get(j);
    if (!read) {
      const [here, over] = [levels[j] as Level, levels[j + 1] as Level];
      // As on the storey the climb starts on: a wall is read under the roofs over its storey, and one that
      // reaches the slab over it is beside every tread there.
      const reach = Math.min(slabBottom(over, here) - here.elevation, here.storeyHeight);
      const roofs = roofsOver(here, levels);
      const under = roofField(roofs);
      const hosts = new Map(here.walls.map((w) => [w.id, w] as const));
      read = {
        e: here.elevation,
        obstacles: railObstacles(here, (n) => atSlab.charge(n)),
        hosts,
        down: downIn(j, hosts),
        beside: besideIn(
          under,
          under ? localRoofProbes(roofs, atSlab) : undefined,
          new Map(here.openings.map((o) => [o.id, o] as const)),
          reach,
        ),
      };
      passed.set(j, read);
    }
    return read;
  };
  /** The slabs a climb to `levels[top]` passes and arrives at, the first of them `overRails`. */
  const oversTo = new Map<number, typeof overRails>();
  const oversOf = (top: number | undefined): typeof overRails => {
    if (top === undefined) return overRails;
    let all = oversTo.get(top);
    if (!all) {
      all = [...overRails];
      for (let k = at + 2; k <= top; k++) {
        const [slab, here, under] = [(slabs[k] as () => LaidSlab)(), levels[k] as Level, levels[k - 1] as Level];
        if (slabBottom(here, under) <= under.elevation && !slabTooThick(here, under)) continue;
        for (const x of [
          { foot: slab.foot, bottom: slab.bottom },
          ...slab.overDoors.map((d) => ({ foot: [...d.clear, ...d.under], bottom: d.bottom })),
        ])
          all.push(slabOver(x.foot, x.bottom, here.elevation + FLOOR_FINISH_MM * MM, (n) => atRail.charge(n)));
      }
      oversTo.set(top, all);
    }
    return all;
  };
  for (const { s, order, rise, from, top: arrives } of climbs) {
    probeLimit = false;
    /** The openings the balustrade's probe met, by the field of their row in the ledger. */
    const beside = new Map<string, Assumption>();
    const solidAt = (p: Pt, z: number, at: string, alone?: "wall"): boolean => {
      const storey = storeyOf(z, arrives);
      // Over the floor of the storey the tread stands in, as a sill and a head are.
      const tread = z - storey.e;
      if (probeLimit) return true;
      const hit = storey.obstacles?.(p, (w) => storey.beside(w, p, tread));
      if (hit === undefined) return unreadProbe();
      if (typeof hit === "boolean") return hit;
      const o = hit;
      const host = storey.hosts.get(o.host);
      // `alone`: the wall itself is asked about, with its openings as part of it and no row for them.
      if (alone) return !!host && storey.beside(host, p, tread);
      // The door guards its own landing edge. A rail here would run across the threshold. Where the climb has
      // passed a storey, the doorway is the cut the door makes in that storey's wall.
      const on = (fromBelow(o) ? openings.get(o.source.id) : o)?.on;
      if (on?.stair === s.id && at.startsWith(`landing ${on.landing},`)) return true;
      const down = storey.down(o);
      const closes = (!host || storey.beside(host, p, tread)) && openingCloses(o, tread - down);
      const field = `beside(${o.id}, ${at})`;
      // What needs no word: a door or a passage open beside the climb, a window wholly over the handrail.
      // Of two stretches of one side at one opening, the open one: the side is open then.
      const told = o.kind === "window" ? o.sill + down < tread + STAIR_DETAIL.railHeight * MM : closes;
      if (told && !(closes && beside.has(field)))
        beside.set(field, {
          kind: "stair",
          id: s.id,
          field,
          value: {
            sill: (o.sill + down) / MM,
            head: (o.head + down) / MM,
            tread: tread / MM,
            read_as: closes ? "wall" : "open",
          },
          provenance: "derived",
          rule: "stair-side-beside-opening",
        });
      return closes;
    };
    const solid = stairDetail(
      s,
      stairFloor,
      rise,
      solidAt,
      oversOf(arrives),
      (n) => atSlab.charge(n) || !unreadProbe(),
    );
    if (solid?.slabUnread)
      ledger.push({
        kind: "stair",
        id: s.id,
        field: "balustrade_at_slab",
        provenance: "default",
        value: "not moved clear of the slab above: exceeds the geometry budget",
        rule: "stair-rail-slab-unread",
      });
    if (probeLimit)
      ledger.push({
        kind: "stair",
        id: s.id,
        field: "balustrade",
        provenance: "default",
        value: "unread stretches taken as closed: exceeds the geometry budget",
        rule: "stair-side-unresolved",
      });
    if (!solid) {
      ledger.push({
        kind: "stair",
        id: s.id,
        field: "geometry",
        value: "omitted",
        provenance: "default",
        rule: s.flights?.length ? "stair-rise-not-positive" : "stair-no-flights",
      });
      continue;
    }
    // Whether the plan's `rail` clause leaves this stair no balustrade at all: no default of one is assumed then.
    const bare = solid.rails.length === 0 && solid.sides.some((x) => x.against === "omitted");
    if (!defaulted.has("stair:defaults")) {
      defaulted.add("stair:defaults");
      ledger.push({
        kind: "stair",
        field: "material",
        value: STAIR_MATERIAL,
        provenance: "default",
        rule: "stair-material-default",
      });
    }
    // Card RM8.6: the handrails, balusters and newels in the walnut of the palette.
    if (!bare && !defaulted.has("stair:rail-defaults")) {
      defaulted.add("stair:rail-defaults");
      ledger.push({
        kind: "stair",
        field: "material(rail)",
        value: STAIR_RAIL_MATERIAL,
        provenance: "default",
        rule: "stair-rail-material-default",
      });
    }
    // One riser per tread the plan draws, and one at each flight's head: derived, never assumed.
    ledger.push({
      kind: "stair",
      id: s.id,
      field: "risers",
      value: solid.risers,
      provenance: "derived",
      rule: "stair-risers-from-treads",
    });
    // Card RM1.2g: a winder landing is built as the tapered treads the plan's lines cut it into, one
    // riser each (counted in `risers` above). Only the slab form and nominal depth are defaults.
    const d = solid.dims;
    (s.landings ?? []).forEach((l, k) => {
      if (l.winders?.length)
        ledger.push(
          {
            kind: "stair",
            id: s.id,
            field: `winders(landing ${k + 1})`,
            value: l.winders.length,
            provenance: "derived",
            rule: "stair-winders-from-drawing",
          },
          {
            kind: "stair",
            id: s.id,
            field: `risers_form(landing ${k + 1})`,
            value: { form: "slab", thickness_mm: winderSlabDepth(rise, solid.risers, d.landing * MM) / MM },
            provenance: "default",
            rule: "stair-winders-slab",
          },
        );
    });
    // Its parts' sizes, each a share of its own riser, going and width (card RM8.6, design
    // `visual-language.md` §2.3), and what each probed edge met: the stair's own facts, per stair.
    pushAll(ledger, [
      {
        kind: "stair",
        id: s.id,
        field: "tread_mm",
        value: { thickness: d.tread, nosing: d.nosing },
        provenance: "default",
        rule: "stair-tread-default",
      },
      { kind: "stair", id: s.id, field: "risers_form", value: "open", provenance: "default", rule: "stair-open-riser" },
      {
        kind: "stair",
        id: s.id,
        field: "stringer_mm",
        value: d.stringer,
        provenance: "default",
        rule: "stair-stringer-default",
      },
      // Level landings share one depth. Winders carry their own depth per landing above.
      ...(s.landings?.some((l) => !l.winders?.length)
        ? [
            {
              kind: "stair",
              id: s.id,
              field: "landing_mm",
              value: d.landing,
              provenance: "default" as const,
              rule: "stair-landing-slab",
            },
          ]
        : []),
      ...(bare
        ? []
        : [
            {
              kind: "stair",
              id: s.id,
              field: "balustrade_mm",
              value: d.balustrade,
              provenance: "default" as const,
              rule: "stair-balustrade-default",
            },
          ]),
      // The sides the plan names (card RM9.421), as written; then what each edge met. A side left bare
      // by the clause is the author's word; every other answer is read from the shape.
      ...(s.rail
        ? [
            {
              kind: "stair",
              id: s.id,
              field: "rail",
              value: s.rail.length ? s.rail.join(" ") : "none",
              provenance: "authored" as const,
              rule: "stair-rail-from-plan",
            },
          ]
        : []),
      ...solid.sides.map((x) => ({
        kind: "stair",
        id: s.id,
        field: `side(${x.of}, ${x.side})`,
        value: x.against,
        provenance: x.against === "omitted" ? ("authored" as const) : ("derived" as const),
        rule: x.against === "omitted" ? "stair-rail-omitted-by-plan" : "stair-balustrade-side",
      })),
      // Where the wall of a side ends below the treads, or before them: from the flight's foot, along its run.
      ...solid.sides.flatMap((x) =>
        x.past
          ? [
              {
                kind: "stair",
                id: s.id,
                field: `balustrade_run_mm(${x.of}, ${x.side})`,
                value: x.past.map((q) => q.map((v) => v / MM)),
                provenance: "derived" as const,
                rule: "stair-balustrade-past-wall",
              },
            ]
          : [],
      ),
      // Where a flight's side lies high over another of the stair's flights (card RM9.559), read as the row above is.
      ...solid.sides.flatMap((x) =>
        x.overFlight
          ? [
              {
                kind: "stair",
                id: s.id,
                field: `balustrade_over_flight_mm(${x.of}, ${x.side})`,
                value: x.overFlight.map((q) => q.map((v) => v / MM)),
                provenance: "derived" as const,
                rule: "stair-balustrade-over-flight",
              },
            ]
          : [],
      ),
      ...beside.values(),
      // The stair builds no guard of its own round the void of the storey above; a railing the plan
      // draws round that void is the void's (`void-rail-*`, card RM9.134), built with the storey above.
      ...(above
        ? [
            {
              kind: "stair",
              id: s.id,
              field: "void_guard",
              value: "omitted",
              provenance: "default" as const,
              rule: "stair-void-guard-omitted",
            },
          ]
        : []),
    ]);
    // What its foot stands on over a lower outdoor ground (card RM9.502): assumed, the plan says nothing of it.
    const plinth = ground ? stairPlinth(s, rise, e, ground, atPlinth) : [];
    if (!plinth || plinth.length > 0)
      ledger.push({
        kind: "stair",
        id: s.id,
        field: `plinth_mm(L${lv.level})`,
        value: plinth ? plinthValue(plinth, e) : "none: what its foot stands on could not be told",
        provenance: "default",
        rule: plinth ? STAIR_PLINTH_RULE : "stair-plinth-unresolved",
      });
    // A section draws the stair as its own closed solids on the drawn floor, which has no 5 mm finish (card DS15).
    const name = `L${lv.level}/stair:${s.id}`;
    const base = (plinth ?? []).map(({ poly, foot }) => ({
      rings: [poly.outer, ...(poly.holes ?? [])],
      z0: foot,
      z1: e,
    }));
    sink?.stair(name, lv.level, s.id, stairParts(s, e, rise, name), base);
    node("stair", s.id, order, [...solid.treads, ...Array.from({ length: solid.dropped }, () => null)], {
      dir: s.dir,
      width_mm: s.width / MM,
      flights: s.flights?.length ?? 0,
      risers: solid.risers,
      rise_mm: rise / MM,
      ...(from === "above" ? { from_storey_above: true } : {}),
    });
    node("stair", s.id, order, solid.stringers, {}, "stringer");
    if (solid.rails.length) node("stair", s.id, order, solid.rails, {}, "rail");
    if (plinth?.length)
      node(
        "stair",
        s.id,
        order,
        plinth.map((p) => prism(p.poly, p.foot, stairFloor)),
        {},
        "plinth",
      );
    guards.push(guardOf(s.id, [...solid.treads, ...solid.stringers, ...solid.rails]));
  }

  /** The walls that follow the roof (card RM9.77), and the lowest top over each of their openings. */
  const following = new Map<string, Follow>();
  const topOver = new Map<string, number>();
  /**
   * The openings with no room left under the built top over them (the slab above's underside, or the
   * roof): no window, frame or trim, and the wall solid across them.
   */
  const closed = new Set<string>();
  // A door on a landing over its own storey that could not be opened there (`openLandingDoors` says why).
  for (const o of lv.openings) if (o.on?.unbuilt) closed.add(o.id);
  /** Ledgers an opening whose head is past the built top over it: cut there, or not built at all. */
  const lowered = (o: Level["openings"][number], low: number, under: "slab-above" | "roof"): void => {
    const row = (field: string, value: Assumption["value"], rule: string): void => {
      ledger.push({ kind: o.kind, id: o.id, field: `${field}(L${lv.level})`, value, provenance: "derived", rule });
    };
    // Under a slab, railHeight fits the rails to any positive clearance, just as for a written
    // short window. Keep the two full members required by the roof cut.
    const least = under === "roof" && o.kind === "window" ? 2 * FRAME_WIDTH_MM * MM : 0;
    if (low - sillOf(o) > least) {
      row("head_mm", low / MM, `head-at-${under}`);
      return;
    }
    closed.add(o.id);
    row(
      "geometry",
      { omitted: "no room over the sill", sill_mm: sillOf(o) / MM, top_mm: low / MM },
      `opening-omitted-at-${under}`,
    );
  };
  /** One opening per roof the stack meets. A stack from below keeps
   * the level of its wall, while its height is measured from the roof's storey. */
  const register = (
    w: Level["walls"][number],
    ring: Stack,
    top: number,
    floor: number,
    ranges: Map<Roof, Underside>,
  ) => {
    const built = top - floor;
    for (const [roof, { low, high }] of ranges) {
      if (built <= low) continue;
      const covers = stackCovers(roof.ring, ring.plan, chimneys.cuts);
      if (covers) continue;
      const reason = covers === undefined ? "chimney check exceeds geometry budget" : closedAt(ring, built, high);
      const list = chimneys.get(roof.ring) ?? [];
      const { plan, house } = ring;
      list.push({ plan, level: lv.level, wall: w.id, reason, top, never: ring.reason, ...(house ? { house } : {}) });
      chimneys.set(roof.ring, list);
    }
  };
  /** Whether a wall follows the roof, and the ledger's row where it keeps its height and meets one. */
  const followsRoof = (w: Level["walls"][number], polys: readonly Polygon[], built: number, ring?: Stack): boolean => {
    if (!field) return false;
    if (w.followsRoof ?? wallFollows(field, w, polys)) return true;
    const ranges = ring && new Map<Roof, Underside>();
    const under = field.underside(polys, ranges, w.thickness);
    if (!under) return false;
    const row = (rule: string, value: Assumption["value"]): void => {
      ledger.push({
        kind: "wall",
        id: w.id,
        field: `top_mm(L${lv.level})`,
        value,
        provenance: w.heightAuthored ? "authored" : "default",
        rule,
      });
    };
    if (built > under.low)
      row("wall-through-roof", {
        top: built / MM,
        roof_underside_low: under.low / MM,
        ...(ring ? {} : annexe(w, lv, chimneys.cuts)),
      });
    if (ring && ranges) register(w, ring, e + built, e, ranges);
    if (built < under.high) row("wall-below-roof", { top: built / MM, roof_underside_high: under.high / MM });
    return false;
  };
  /** A stack that stands on past the storey above meets the roofs up there. `parts`: its body where the slab stops some. */
  const passes = (w: Level["walls"][number], parts?: readonly Piece[]): void => {
    const top = e + w.height;
    const standing = parts?.flatMap((x) => (x.stop ? [] : [x.poly]));
    if (standing?.length === 0) return;
    for (const [k, upper] of levels.slice(at + 1).entries()) {
      if (top <= upper.elevation) break;
      const unread = (): void => {
        ledger.push({
          kind: "wall",
          id: w.id,
          field: `opening(L${upper.level})`,
          provenance: "derived",
          value: { level: lv.level, wall: w.id, reason: "chimney check exceeds geometry budget" },
          rule: "roof-chimney-cut-unresolved",
        });
      };
      const before = atSlab.refused;
      const ring = rising.get(w.id) ?? flue(w, lv, atSlab);
      if (!ring) {
        if (atSlab.refused !== before) unread();
        break;
      }
      // Only an independent stack in a whole void opens the next storey's roof. Any other stands through a roof
      // that stays closed, and so does each of them two storeys up.
      const reason =
        ring.reason ??
        (k > 0
          ? "it starts more than one storey below this roof"
          : rising.has(w.id)
            ? undefined
            : "it does not come up through a void of the storey above");
      const stack = { level: lv.level, wall: w.id, top, plan: ring.plan, reason, standing };
      const ranges = chimneys.rising.add(upper, stack, chimneys.cuts);
      if (ranges && chimneys.cuts.charge(ranges.size)) register(w, { ...ring, reason }, top, upper.elevation, ranges);
      else unread();
    }
  };
  /** The walls partly under the slab above, as cut along its edge (card RM9.206). */
  const parted = new Map<string, NonNullable<ReturnType<typeof partOf>>>();
  /** A wall's body, and an opening's cut, in the pieces they are built in. */
  const bodyOf = (w: Level["walls"][number]): Piece[] =>
    parted.get(w.id)?.body ?? w.body.map((poly) => ({ poly, stop: false }));
  const cutOf = (o: Level["openings"][number]): Piece[] =>
    parted.get(o.host)?.cuts.get(o.id) ?? [{ poly: { outer: o.cut }, stop: false }];
  /** What a piece under the slab above follows: the roof where that is lower, else the underside. */
  const underSlab: Follow = { cap: ceiling, outside: ceiling };
  /** What each piece of a wall follows: a piece free of the storey above has no `cap`. */
  const pieceFollow = (x: Piece, to: Follow, thickness: number): Follow => {
    if (x.stop) return { ...underSlab, thickness, ...(to.behind ? { behind: to.behind } : {}) };
    if (!x.free) return to;
    const { cap: _, ...free } = to;
    return free;
  };
  const cutsIn = (w: Level["walls"][number]) => w.cuts.flatMap((id) => openings.get(id) ?? []);
  /** How a wall stands to the slab above: all `under` it, a part of it (`reaches`), and whether it stops `whole`. */
  type Standing = { under: boolean; reaches?: NonNullable<ReturnType<typeof partOf>>; whole: boolean };
  const stands = new Map<string, Standing>();
  /** How a wall stands by itself, whatever stands beside it. */
  const rising = new Map<string, Stack>();
  const standsAlone = new Map<string, Standing & { limit: boolean }>();
  const alone = (w: Level["walls"][number]): Standing & { limit: boolean } => {
    const known = standsAlone.get(w.id);
    if (known) return known;
    const cut = cutsIn(w);
    const rings = [...w.body.map((p) => p.outer), ...cut.map((o) => o.cut)];
    const before = atSlab.refused;
    // At an exact fit, all four edges also lie on the slab. Check the
    // inside of the declared void before accepting a boundary-only stop.
    if (
      above?.voids.length &&
      w.heightAuthored &&
      w.footprint[0]?.holes?.length === 1 &&
      e + w.height > above.elevation
    ) {
      const stack = flue(w, lv, atSlab);
      if (stack && !stack.reason && chimneys.rising.admits(above, stack.plan, slabAbove, atSlab))
        rising.set(w.id, stack);
    }
    const under = !rising.has(w.id) && stopped(w.height, rings, slabOverWall(w).foot);
    const reaches = under || rising.has(w.id) ? undefined : partOf(w, cut);
    const whole = under || (!!reaches && straddles(w, rings));
    const limit = atSlab.refused !== before;
    if (limit || reaches === null) notCut("wall", w.id, "slab", limit);
    const made = { under, ...(limit || !reaches ? {} : { reaches }), whole: whole && !limit, limit };
    standsAlone.set(w.id, made);
    return made;
  };
  /** The stacks a wall was left open towards: the closed one it shares a side with, or those of a row. */
  const opens = new Map<string, { to: Level["walls"][number][]; limit: boolean }>();
  const paidAtSlab = { charge: (n: number) => atSlab.charge(n) };
  const openTo = (
    w: Level["walls"][number],
    cuts: Pick<RoofCuts, "charge">,
  ): { to: Level["walls"][number][]; limit: boolean } => {
    const known = opens.get(w.id);
    if (known) return known;
    const refusals = (): number => atSlab.refused + chimneys.cuts.refused;
    const before = refusals();
    const on = flue(w, lv, cuts)?.on;
    const to = on === undefined ? besides(w, lv, paidAtSlab.charge) : lv.walls.filter((o) => o.id === on);
    // Kept with what was found: whoever asks for it later is told that the work's limit cut it short.
    const made = { to, limit: refusals() !== before };
    opens.set(w.id, made);
    return made;
  };
  const standing = (w: Level["walls"][number]): Standing => {
    const known = stands.get(w.id);
    if (known) return known;
    const { under, reaches, whole, limit } = alone(w);
    const made: Standing = { under, ...(reaches ? { reaches } : {}), whole };
    // The three sides of a stack beside one that stops would go up open on the side the two share. In a row each
    // is asked for the one it is open to, as far as the closed one the row begins at.
    // A wall that ends under the slab (a log store, a hearth's side) has no open side up there to close, and leads to none.
    if (!under && !limit && w.height > ceiling && laidAbove && laidAbove.foot !== laidAbove.pieces) {
      const before = atSlab.refused;
      const first = openTo(w, chimneys.cuts);
      let short = first.limit;
      const row = new Set(first.to);
      for (const o of row) {
        if (!(o.height > ceiling)) continue;
        const { to, limit } = openTo(o, paidAtSlab);
        short ||= limit;
        for (const next of to) row.add(next);
      }
      row.delete(w);
      const closed = [...row].some((o) => flue(o, lv, paidAtSlab) !== undefined);
      if (closed && [...row].some((o) => alone(o).whole)) made.whole = true;
      // One of the row that the limit kept from being cut keeps its height for that; so does this one, with its row.
      short ||= [...row].some((o) => alone(o).limit);
      if (short || atSlab.refused !== before) {
        notCut("wall", w.id, "slab", true);
        made.whole = whole;
      }
    }
    stands.set(w.id, made);
    return made;
  };
  let behindOf: ReadonlyMap<string, BehindBoard[]> | undefined;
  /**
   * The walls that end behind a board under a wing's eaves (card RM9.558) or at a dormer's side (RM9.584), asked for
   * once a wall follows the roof.
   */
  const behind = (): ReadonlyMap<string, BehindBoard[]> => {
    if (behindOf || !field) return behindOf ?? new Map();
    const cheeks = lv.roofs.some((r) => r.planes?.some((p) => p.dormer || p.edges.includes("cheek")));
    const plans = (cheeks ? lv.walls : []).map((w) => {
      const cuts = cutsIn(w).map((o) => o.cut);
      return { w, cuts, plan: [...w.body, ...cuts.map((outer) => ({ outer }))] };
    });
    behindOf = behindBoards(
      lv.roofs,
      plans
        .filter(({ w, plan }) => w.followsRoof ?? wallFollows(field, w, plan))
        .map(({ w, cuts, plan }) => ({ id: w.id, plan, thickness: w.thickness, cuts })),
      chimneys.atBoards,
      (roof) =>
        ledger.push({
          kind: "roof",
          id: roof.id,
          field: `cheek_walls(L${lv.level})`,
          value:
            "the walls that end in the boards under a wing's eaves or at a dormer's sides are left as they are: past the limit on the work",
          provenance: "default",
          rule: "roof-cheek-walls-unresolved",
        }),
    );
    return behindOf;
  };
  /** Where the highest of each wall was built to, for {@link builtTop}. */
  const wallHeight = new Map(
    lv.walls.map((w) => {
      const cut = cutsIn(w);
      const { under, reaches, whole } = standing(w);
      const part = whole ? undefined : reaches;
      // All but a sliver of it (1 cm²) under the slab: the whole wall stops.
      const stop = whole || (part !== undefined && !(part.clear > FLOOR_OVERLAP_MIN_UM2));
      if (part && !stop) parted.set(w.id, part);
      const partLedger = (): void => {
        ledger.push({
          kind: "wall",
          id: w.id,
          field: `top_mm(L${lv.level})`,
          value: {
            top: ceiling / MM,
            plan: (part?.plan ?? []).map((p) =>
              [p.outer, ...(p.holes ?? [])].map((r) => r.map(([x, y]) => [x / MM, y / MM])),
            ),
          },
          provenance: "derived",
          rule: "part-stops-under-slab-above",
        });
      };
      const plan = [...w.body, ...cut.map((o) => ({ outer: o.cut }))];
      // A stack that stops whole for the slab beside it ends under the roof where the roof is lower than that slab:
      // level with the slab, its top would stand out of the slope.
      const sunk = whole && !under && (field?.underside(plan)?.low ?? ceiling) < ceiling;
      if (field && (sunk || followsRoof(w, plan, stop ? ceiling : w.height, flue(w, lv, chimneys.cuts)))) {
        const strips = behind().get(w.id);
        const to = {
          ...followOf(plan, w.height, stop),
          thickness: w.thickness,
          ...(strips ? { behind: strips } : {}),
        };
        following.set(w.id, to);
        if (!stop && to.cap !== undefined) {
          const pieces = wallClearOf(w, w.footprint, [bodyOf(w), ...cut.map(cutOf)]);
          if (pieces)
            parted.set(w.id, {
              body: pieces[0] as Piece[],
              cuts: new Map(cut.map((o, k) => [o.id, pieces[k + 1] as Piece[]] as const)),
              plan: part?.plan ?? [],
              clear: part?.clear ?? 0,
            });
        }
        const solid = (x: Piece) => field.solid(x.poly, 0, e, pieceFollow(x, to, w.thickness));
        const tops = [...bodyOf(w), ...cut.flatMap(cutOf)].map(solid);
        const high = Math.max(0, maxOf(tops.map((t) => t.high)));
        if (stop && high === ceiling) stopLedger("wall", w.id);
        if (parted.get(w.id)?.body.some((x) => x.stop && solid(x).high === ceiling)) partLedger();
        followLedger("wall", w.id, Math.min(high, minOf(tops.map((t) => t.low))), high);
        throughLedger("wall", w.id, tops);
        for (const o of cut) {
          const low = minOf(cutOf(o).map((x) => solid(x.graze ? { ...x, stop: false } : x).low));
          topOver.set(o.id, low);
          if (headOf(o) > low && o.on?.top === undefined && !o.on?.unbuilt)
            lowered(o, low, (stop || cutOf(o).some(stopsHead)) && low === ceiling ? "slab-above" : "roof");
        }
        return [w.id, high] as const;
      }
      const split = parted.get(w.id);
      if (!stop && !split) {
        passes(w);
        return [w.id, w.height] as const;
      }
      if (split) {
        partLedger();
        if (!stop) passes(w, split.body);
      } else stopLedger("wall", w.id);
      const below = stop ? cut : cut.filter((o) => cutOf(o).some(stopsHead));
      if (split) for (const o of below) topOver.set(o.id, ceiling);
      for (const o of below)
        if (headOf(o) > ceiling && o.on?.top === undefined && !o.on?.unbuilt) lowered(o, ceiling, "slab-above");
      return [w.id, split ? w.height : ceiling] as const;
    }),
  );
  /**
   * Where a wall is built to, or a piece of it, µm over the storey's floor wherever its foot is: under the slab above
   * at the underside. In one that follows a roof (`following`) this is its highest, and the roof has each part's.
   */
  const builtTop = (w: Level["walls"][number], x?: Piece): number =>
    x?.stop ? ceiling : (wallHeight.get(w.id) ?? w.height);
  /** The built top over an opening (µm over `e`): its host's, or the roof's lowest over its cut. */
  const hostTop = (o: (typeof lv.openings)[number]): number | undefined =>
    o.on?.top ?? topOver.get(o.id) ?? wallHeight.get(o.host);
  // Every cut corner's sill and head heights (µm above e): where a body's vertical edge is split,
  // so the body meets its sill and lintel vertex to vertex. Keyed by the plan point, not by the
  // host wall, on purpose: another wall with a vertex at a cut corner meets that sill or lintel
  // there too, and is split for it (aquarium's `partition_8` under the rotunda door `d_rot_n`'s
  // lintel; keyed by host it would meet the lintel mid-edge, a T-junction between the two nodes).
  const splitAt = new Map<string, number[]>();
  for (const o of lv.openings) {
    const h = hostTop(o);
    if (h === undefined || closed.has(o.id)) continue;
    // Under a roof the lintel starts at the lowest top over the cut when the head is above it.
    const lintel = Math.min(headOf(o), h);
    const hs = [
      ...(sillOf(o) > footAt(hostOf.get(o.host)) ? [Math.min(sillOf(o), h)] : []),
      ...(lintel < h || topOver.has(o.id) ? [lintel] : []),
    ];
    for (const p of cutOf(o).flatMap((x) => x.poly.outer)) {
      const k = `${p[0]},${p[1]}`;
      splitAt.set(k, [...(splitAt.get(k) ?? []), ...hs]);
    }
  }
  const notParted = (o: Level["openings"][number], built: string, why: Unread): void => {
    const reason = why === "work" ? "past the limit on the work" : "the part they share could not be cut out";
    ledger.push({
      kind: o.kind,
      id: o.id,
      field: `overlap(L${lv.level})`,
      value: `${built}: ${reason}`,
      provenance: "default",
      rule: "opening-overlap-not-cut",
    });
  };
  /** The cuts of the openings that overlap another's, in parts, each filled once (card RM9.968). */
  const laps = sharedCells<Piece>(
    lv.openings.filter((o) => hostOf.get(o.host)?.cuts.includes(o.id)),
    cutOf,
    chimneys.atLaps,
    lv.wallArcPoints,
    (o, why) => notParted(o, "filled under its sill and over its head as if no other opening overlapped it", why),
  );
  /** The openings whose shared part is not divided between two walls, each told once. */
  const unsplit = new Set<string>();
  /**
   * Which wall builds each part of a cell: of the walls its openings stand in, the one that goes highest there, the
   * first of equals. One that follows a roof is compared place by place with the highest of those that keep a height.
   */
  const lapWalls = (c: Cell<Piece>): Array<[Level["walls"][number], Cell<Piece>]> => {
    const hosts = [...new Set(c.over.flatMap((o) => hostOf.get(o.host) ?? []))];
    const highest = (ws: typeof hosts): (typeof hosts)[number] | undefined =>
      ws.reduce<(typeof hosts)[number] | undefined>(
        (best, w) => (best && builtTop(best, c) >= builtTop(w, c) ? best : w),
        undefined,
      );
    const sloped = hosts.find((w) => following.has(w.id));
    const level = highest(hosts.filter((w) => !following.has(w.id)));
    const only = sloped && level ? undefined : (sloped ?? level);
    if (only) return [[only, c]];
    if (!sloped || !level || !field) return [];
    const at = builtTop(level, c);
    const under: Polygon[] = [];
    const to = pieceFollow(c, following.get(sloped.id) as Follow, sloped.thickness);
    const before = chimneys.atLaps.refused;
    const over = field.solid(c.poly, at, e, { ...to, empty: under });
    const split = over.tooLarge ? null : under.length ? chimneys.atLaps.cut(c.poly, under, "roof") : undefined;
    if (split === undefined) return [[sloped, c]];
    if (!split) {
      // Not told place by place: the one that goes highest anywhere.
      const wall = highest(hosts) as (typeof hosts)[number];
      const why = over.tooLarge || chimneys.atLaps.refused > before ? "work" : "cut";
      for (const o of c.over)
        if (!unsplit.has(o.id)) {
          unsplit.add(o.id);
          notParted(o, `filled by wall ${wall.id} alone, though another wall is higher over a part of it`, why);
        }
      return [[wall, c]];
    }
    return [
      ...split.clear.map((poly): [typeof sloped, Cell<Piece>] => [sloped, { ...c, poly }]),
      ...split.under.map((poly): [typeof level, Cell<Piece>] => [level, { ...c, poly }]),
    ];
  };
  const lapCells = new Map<string, Cell<Piece>[]>();
  for (const cells of laps.values())
    for (const [w, c] of cells.flatMap(lapWalls)) lapCells.set(w.id, [...(lapCells.get(w.id) ?? []), c]);
  /** What the openings of a cell leave open, over the storey's floor, each no higher than its own top there. */
  const openIn = (c: Cell<Piece>): Array<[number, number]> =>
    c.over.flatMap((o): Array<[number, number]> => {
      // Not built, or a doorway that starts in a storey over this one (`on.from`): the wall is whole there.
      if (closed.has(o.id) || o.on?.from) return [];
      const top = hostTop(o) ?? Infinity;
      return [[Math.min(sillOf(o), top), Math.min(headOf(o), top)]];
    });
  /** The top of a wall over an opening on a landing: the slab band over a short door is filled (card RM9.666). */
  const endOver = (w: Level["walls"][number], x: Piece, o: Level["openings"][number]): number =>
    o.on?.top !== undefined && above && !o.on.slab && !o.on.from
      ? Math.max(builtTop(w, x), Math.min(w.height, above.elevation - e))
      : builtTop(w, x);
  const splits = (p: Pt): number[] => (splitAt.get(`${p[0]},${p[1]}`) ?? []).map((h) => e + h);
  const seamOf = (at: readonly Piece[]): Set<string> =>
    new Set(at.flatMap((x) => [x.poly.outer, ...(x.poly.holes ?? [])].flat().map((p) => `${p[0]},${p[1]}`)));
  /** Where a part free of the storey above goes up past one that keeps its height (card RM9.418). */
  const ledgeOf = (pieces: readonly Piece[]): Set<string> =>
    seamOf(pieces.some((x) => x.free) ? pieces.filter((x) => !x.stop && !x.free) : []);
  /** The height the plan writes, over the wall's own foot. */
  const writtenOf = (w: Level["walls"][number]): number => w.height - (walls.get(w)?.by ?? 0);
  lv.walls.forEach((w, i) => {
    const to = following.get(w.id);
    // Along the slab's edge the part that keeps its height is split at the underside, where the part
    // under the slab ends, so the two meet vertex to vertex (card RM9.206).
    const split = parted.get(w.id);
    const pieces = split ? [...split.body, ...[...split.cuts.values()].flat()] : [];
    const start = footAt(w);
    const deep = start < 0;
    const seam = seamOf(pieces.filter((x) => x.stop));
    const ledge = ledgeOf(pieces);
    // Where it goes on past the floor beside a part that starts there.
    const onFloor = deep ? (p: Pt): number[] => [...splits(p), e] : splits;
    const splitsHere = split
      ? (p: Pt): number[] => {
          const k = `${p[0]},${p[1]}`;
          return [...onFloor(p), ...(seam.has(k) ? [e + ceiling] : []), ...(ledge.has(k) ? [e + w.height] : [])];
        }
      : onFloor;
    const underSlabHere: Record<string, number> = pieces.some((x) => x.stop) ? { top_under_slab_mm: ceiling / MM } : {};
    if (field && to) {
      const follow = (x: Piece): Follow => pieceFollow(x, to, w.thickness);
      const buildPart = (x: Piece, bottom: number, opening: readonly string[] = []) => {
        const parts = sink?.wallParts(x.poly, opening);
        const tops = topsOf();
        const top = { ...follow(x), ...tops };
        const solid = field.solid(
          x.poly,
          bottom,
          e,
          parts ? { ...top, parts } : top,
          opening.length !== 1 || split ? splitsHere : undefined,
        );
        return underRoof(x.poly, bottom, solid, top.outside, false, tops?.tops);
      };
      const built = bodyOf(w).map((x) => buildPart(x, start));
      const shells = built.flatMap((b) => b.shells);
      holesLeftOut += bodyOf(w).reduce((s, x) => s + degenerateHoles(x.poly), 0);
      for (const c of lapCells.get(w.id) ?? []) {
        const open = openIn(c);
        const from = maxOf([start, ...open.map(([, z1]) => z1)]);
        for (const [z0, z1] of filledRanges(start, from, open)) shells.push(prism(c.poly, e + z0, e + z1, splitsHere));
        const lintel = buildPart(
          c,
          from,
          c.over.map((o) => o.id),
        );
        pushAll(shells, lintel.shells);
        built.push(lintel);
      }
      for (const id of w.cuts) {
        const o = openings.get(id);
        if (!o || laps.has(id)) continue;
        // A doorway that starts in a storey over this one (`on.from`) leaves this wall whole under it.
        const low = closed.has(id) || o.on?.from ? start : (hostTop(o) ?? builtTop(w));
        for (const x of cutOf(o)) {
          const sill = Math.min(sillOf(o), low, builtTop(w, x));
          if (sill > start) shells.push(prism(x.poly, e + start, e + sill, splitsHere));
          const from = low > start ? Math.min(headOf(o), low) : start;
          const lintel = buildPart(x, from, [o.id]);
          pushAll(shells, lintel.shells);
          built.push(lintel);
        }
      }
      node("wall", w.id, i, shells, {
        ...(w.category ? { category: w.category } : {}),
        height_mm: writtenOf(w) / MM,
        thickness_mm: w.thickness / MM,
        top_low_mm: minOf(built.map((b) => b.low)) / MM,
        top_high_mm: maxOf(built.map((b) => b.high)) / MM,
        ...underSlabHere,
      });
      return;
    }
    const shells: Array<Shell | null> = bodyOf(w).map((x) => prism(x.poly, e + start, e + builtTop(w, x), splitsHere));
    for (const id of w.cuts) {
      const o = openings.get(id);
      if (!o || laps.has(id)) continue;
      // An opening that is not built is wall from the floor up: no sill, and its lintel from nothing.
      // A doorway that starts in a storey over this one (`on.from`) leaves this wall whole under it.
      const head = closed.has(id) || o.on?.from ? start : Math.min(headOf(o), hostTop(o) ?? Infinity);
      for (const x of cutOf(o)) {
        const sill = Math.min(sillOf(o), head, builtTop(w, x));
        if (sill > start) shells.push(prism(x.poly, e + start, e + sill, splitsHere));
        // Fill the slab band over a short door, retaining any taller projecting host. A doorway that starts in a
        // storey over this one opens a slab further up: the one over this wall is there (card RM9.666).
        const end = endOver(w, x, o);
        if (head < end) shells.push(prism(x.poly, e + head, e + end, split || deep ? splitsHere : undefined));
      }
    }
    for (const c of lapCells.get(w.id) ?? []) {
      const end = maxOf(c.over.map((o) => endOver(w, c, o)));
      for (const [z0, z1] of filledRanges(start, end, openIn(c)))
        shells.push(prism(c.poly, e + z0, e + z1, splitsHere));
    }
    node("wall", w.id, i, shells, {
      ...(w.category ? { category: w.category } : {}),
      height_mm: writtenOf(w) / MM,
      thickness_mm: w.thickness / MM,
      ...underSlabHere,
    });
  });

  // Demolished walls (B3a): ghosts of the plan as drawn, solid, hosting nothing. One only partly under the storey
  // above goes up to the roof past it, as a wall that stays does (card RM9.440); under it, it keeps its height.
  (lv.demolished ?? []).forEach((w, i) => {
    const to =
      field && followsRoof(w, w.body, w.height)
        ? { ...followOf(w.body, w.height, false), thickness: w.thickness }
        : undefined;
    const whole: Piece[] = w.body.map((poly) => ({ poly, stop: false }));
    const pieces = (to?.cap !== undefined && wallClearOf(w, w.body, [whole])?.[0]) || whole;
    const ledge = ledgeOf(pieces);
    const start = footAt(w);
    const splitsHere = (p: Pt): number[] => [e, ...(ledge.has(`${p[0]},${p[1]}`) ? [e + w.height] : [])];
    node(
      "wall",
      w.id,
      lv.walls.length + i,
      [
        ...(field && to
          ? pieces.flatMap((x) => {
              const built = field.solid(x.poly, start, e, pieceFollow(x, to, w.thickness), splitsHere);
              if (built.tooLarge) capsTooLarge++;
              return built.shells;
            })
          : w.body.map((p) => prism(p, e + start, e + w.height, splitsHere))),
      ],
      {
        ...(w.category ? { category: w.category } : {}),
        height_mm: writtenOf(w) / MM,
        status: "demolish",
        thickness_mm: w.thickness / MM,
      },
      "demolish",
    );
  });
  // The trim (card RM8.6, `openings.ts`): every opening's at once, so it never depends on the order
  // the plan writes them in (RM8.6b), round the storey's walls, columns, doorways and furniture,
  // each piece of furniture at the heights it is built to below (RM8.6b n3).
  const unreadTrim = new Set<string>();
  const sideOf = windowSides(lv);
  const trimInputs: TrimInput[] = lv.openings.flatMap((o) => {
    const host = hostOf.get(o.host);
    if (!host || closed.has(o.id) || fromBelow(o)) return [];
    // The lining and casing belong to the one door below, across both storeys.
    if (o.on?.top !== undefined) {
      const top = o.on.top;
      return [
        { o, t: host.thickness, head: Math.min(o.head, top), top, topAt: () => ({ height: top, under: "slab above" }) },
      ];
    }
    // A trim is built in its wall as written, and goes to the ground with the opening.
    const down = downOf(o);
    const head = Math.min(o.head, (hostTop(o) ?? Infinity) - down);
    // A projecting sill or board above the lower rail would cover the glass.
    // Keep the cut as an obstacle for neighbours, but plan no trim that cannot fit.
    if (o.kind === "window") {
      const t = host.thickness / MM;
      const rail = railHeight(head - o.sill);
      const side = rail < OPENING_DETAIL.sillThickness(t) * MM ? sideOf(o, host.thickness) : null;
      const required = o.sill > 0 && side !== "both" ? OPENING_DETAIL.sillThickness(t) : OPENING_DETAIL.reveal(t);
      if (side !== null && required * MM > rail) {
        ledger.push({
          kind: "window",
          id: o.id,
          field: `trim(L${lv.level})`,
          value: "not enough height between sill and head",
          provenance: "derived",
          rule: "window-trim-omitted",
        });
        return [];
      }
    }
    const to = following.get(o.host);
    // The lining is inside the cut. Legs, bars and sill pieces each have their own footprint.
    const top = (hostTop(o) ?? builtTop(host)) - down;
    // It hangs on the wall's face, where a board at a dormer's side is no end of it (card RM9.584).
    const kept = to && {
      ...to,
      behind: to.behind?.filter((s) => !s.dormer),
      ...(cutOf(o).every((x) => x.free) ? { cap: undefined } : {}),
    };
    const fallback = () => {
      if (!unreadTrim.has(o.id))
        ledger.push({
          kind: o.kind,
          id: o.id,
          field: `trim(L${lv.level})`,
          value: "trim omitted: local height check exceeds geometry budget",
          rule: "trim-top-unresolved",
          provenance: "default",
        });
      unreadTrim.add(o.id);
      return head;
    };
    const lowest = (p: Polygon, wallBand: () => Polygon): number | undefined => {
      if (!field || !to) return;
      const local = probe?.([p]);
      if (local === undefined) return fallback();
      const low = local ? local.solid(p, 0, e, { ...kept, thickness: to.thickness, wallBand }).low : kept?.outside;
      return low === undefined ? undefined : low - down;
    };
    const meets = (p: Polygon, region: readonly Polygon[], slab = false): boolean => {
      for (const q of region) {
        const area = atSlab.shared(p, q);
        if (area === undefined) {
          fallback();
          return true;
        }
        if (area <= TOUCH_UM2) continue;
        if (!slab) return true;
        // Measure the union so adjacent fragments of one real contact stay together.
        const pieces = cutAtSlab(p, "trim", region);
        if (!pieces) {
          fallback();
          return true;
        }
        return pieces.some(stopsHead);
      }
      return false;
    };
    const parts = parted.get(o.host);
    const plan = host.height > ceiling ? (parts?.plan ?? []) : undefined;
    const body = parts?.body ?? [];
    if (!atSlab.charge(body.length)) fallback();
    if (unreadTrim.has(o.id)) return [];
    const ledges = body.some((x) => x.free) ? overhead : [];
    const topAt = (p: Polygon, wallBand: () => Polygon) => {
      const slab = plan && (meets(p, plan, true) || meets(p, slabAbove, true));
      const limit = slab ? ceiling - down : meets(p, ledges) ? host.height - down : Infinity;
      const roof = lowest(p, wallBand);
      return {
        height: Math.min(limit, roof ?? top),
        under: roof !== undefined && roof < limit ? "roof" : "slab above",
      };
    };
    return [{ o, t: host.thickness, head, top, topAt }];
  });
  // An opening that is not built is wall to its neighbours' trim.
  const site =
    closed.size === 0
      ? lv
      : {
          ...lv,
          openings: lv.openings.filter((o) => !closed.has(o.id)),
          walls: lv.walls.map((w) => ({
            ...w,
            body: [
              ...w.body,
              ...lv.openings.filter((o) => o.host === w.id && closed.has(o.id)).map((o) => ({ outer: o.cut })),
            ],
          })),
        };
  /** Trim and furniture use the same finish. The named room wins. At an absolute
   * position take the highest finish under the centre, excluding holes in the floor. */
  const pieceOn = (f: Level["furniture"][number]): { down: number; outside: boolean } => {
    if (f.room) return { down: floorLifts.get(f.room) ?? 0, outside: false };
    if (floorLifts.size) {
      const [x, y] = f.centre;
      let highest = 0;
      for (const { polygon, lift } of raised.near([x - 1, y - 1, x + 1, y + 1])) {
        if (lift <= highest || ringWhere(f.centre, polygon.outer) === false) continue;
        if (!polygon.holes?.some((hole) => ringWhere(f.centre, hole) === true)) highest = lift;
      }
      if (highest) return { down: highest, outside: false };
    }
    if (!ground) return { down: 0, outside: false };
    const down =
      f.asset.startsWith("t0:") && isHung(f.asset.slice(3))
        ? hungOn(lv.walls, walls, f, atSlab)
        : ground.at(f.centre)
          ? ground.zAt(f.centre) - e
          : 0;
    return { down, outside: true };
  };
  const downs =
    walls.size > 0 ? new Map(lv.openings.map((o) => [o.id, downOf(o)] as const)) : new Map<string, number>();
  for (const [id, down] of downs) if (down !== 0) sink?.down.set(`${id}(L${lv.level})`, down);
  const trims = storeyTrim(
    site,
    trimInputs,
    e,
    (poly, a, b) => prism(poly, a, b),
    (f) => {
      const floor = FLOOR_FINISH_MM * MM + pieceOn(f).down;
      const reach = t0Reach(f);
      if (reach) return [floor + reach[0], floor + reach[1]];
      // A cabinet of `sections` keeps the height written at any turn.
      if (f.sections) return [floor, floor + f.sections.height];
      // A T0 piece at a turn that is not a quarter turn is built as a grey box (below), at its
      // category's grey-box height.
      return [floor, floor + (FURNITURE_HEIGHT_MM[f.category] ?? FURNITURE_DEFAULT_MM) * MM];
    },
    (id) => downs.get(id) ?? 0,
    () => capsTooLarge,
    chimneys.atTrim,
  );
  // Each opening's result carries its own count of them, to its own nodes below.
  capsTooLarge = 0;
  lv.openings.forEach((o, i) => {
    if (closed.has(o.id) || fromBelow(o)) return;
    moveBy = downOf(o);
    const [j0, j1] = frameJambs(o);
    // A landing door continued upstairs has a single full-height leaf on this level.
    const head = Math.min(o.head, (hostTop(o) ?? Infinity) - moveBy);
    const extras = { host: o.host, width_mm: o.width / MM, sill_mm: o.sill / MM, head_mm: o.head / MM };
    // The trim (card RM8.6, `openings.ts`): a doorway's lining and casing, a window's reveal, sill
    // and board, each a part of the opening's node, every size a share of the host's thickness.
    // A late probe of a leg or sill can fail after the opening itself was measured.
    const trim = unreadTrim.has(o.id) ? undefined : trims.get(o.id);
    if (trim) {
      pushAll(ledger, trim.ledger);
      let large = trim.tooLarge ?? 0;
      for (const t of trim.parts) {
        // The colour each part is built in, once per Mesh3D (card RM8.6, review m1): a drafting
        // default like every other, ledgered.
        const slot = `${o.kind}:${t.part}`;
        if (!defaulted.has(`trim:${slot}`) && t.shells.some((sh) => sh !== null)) {
          defaulted.add(`trim:${slot}`);
          ledger.push({
            kind: o.kind,
            field: `material(${t.part})`,
            value: TRIM_MATERIAL[slot as keyof typeof TRIM_MATERIAL] ?? o.kind,
            provenance: "default",
            rule: "trim-material-default",
          });
        }
        // A part refused for the size of its cap is ledgered so on this opening, and on no other.
        const refused = Math.min(large, t.shells.filter((sh) => !sh).length);
        capsTooLarge = refused;
        large -= refused;
        node(o.kind, o.id, i, t.shells, { host: o.host }, t.part);
      }
    }
    if (o.kind === "door") {
      const z0 = e + o.sill;
      const leafMm = leafDepth(o) / MM;
      // `door-leaf-40` speaks for every other leaf: a bypass panel, a pocket's leaf in a thin wall or one in a
      // frame shallower than it is thinner, and says so for its door.
      const thinner = (value: number): void => {
        if (value !== LEAF_MM)
          ledger.push({
            kind: "door",
            id: o.id,
            field: "leaf_mm",
            value,
            provenance: "default",
            rule: "door-leaf-thinner",
          });
      };
      const swung = o.leaves?.every((l) => l.length === 3) ? (o.leaves as Array<[Pt, Pt, Pt]>) : undefined;
      if (doors === "plan" && swung) {
        thinner(leafMm);
        const open = swung.map(([h, f, end]) => openLeaf(h, f, end, leafMm * MM));
        // The plan swings this leaf through a wall: reproduced as drawn, never silently.
        const through = open.some((leaf) => leafThroughWall(leaf, lv.walls));
        if (through) {
          ledger.push({
            kind: "door",
            id: o.id,
            field: "leaf",
            value: "through-wall",
            provenance: "derived",
            rule: "door-leaf-through-wall",
          });
        }
        node(
          "door",
          o.id,
          i,
          open.map((leaf) => prism(leaf, z0, e + head)),
          // `through_wall` rides on the node, so a GLB reader (whose file carries no ledger) sees it too.
          { ...extras, door_kind: o.doorKind ?? "hinged", pose: "plan", ...(through ? { through_wall: true } : {}) },
        );
        return;
      }
      if (doors === "plan") {
        const host = hostOf.get(o.host);
        const slid = host ? slidLeaves(o, host.thickness) : null;
        if (slid) {
          const z1 = e + head;
          const pose = { ...extras, door_kind: o.doorKind ?? "hinged", pose: "plan", open: o.open ?? 0 };
          thinner((slid[0]?.depth ?? leafMm * MM) / MM);
          if (o.doorKind === "glazed_sliding") {
            const panels = slid.map((l) =>
              glazedPanel(l, z0, z1, GLAZED_FRAME_MM * MM, Math.min(GLASS_MM * MM, l.depth)),
            );
            for (const part of ["glass", "frame"] as const) {
              const pieces = panels.flatMap((p) => p[part]);
              node(
                "door",
                o.id,
                i,
                pieces.map(([poly, a, b]) => prism(poly, a, b)),
                pose,
                part,
              );
            }
            ledger.push({
              kind: "door",
              id: o.id,
              field: "glazed_mm",
              value: {
                frame: [GLAZED_FRAME_MM, (slid[0]?.depth ?? BYPASS_LEAF_MM * MM) / MM],
                glass: GLASS_MM,
                panels: 2,
              },
              provenance: "default",
              rule: "door-glazed-frame-default",
            });
            return;
          }
          const slabs = slid.map((l) => slab2d(l.a, l.b, l.depth));
          // A barn door's leaf runs on the room's side of its wall, where another wall can stand in its
          // way: built as drawn and ledgered, as a swung leaf is. A pocket's leaf is in the wall by design.
          const through = o.doorKind === "barn" && slabs.some((leaf) => leafInWall(leaf, lv.walls));
          if (through) {
            ledger.push({
              kind: "door",
              id: o.id,
              field: "leaf",
              value: "through-wall",
              provenance: "derived",
              rule: "door-leaf-through-wall",
            });
          }
          node(
            "door",
            o.id,
            i,
            slabs.map((leaf) => prism(leaf, z0, z1)),
            { ...pose, ...(through ? { through_wall: true } : {}) },
          );
          return;
        }
        // No pose to draw (a bifold or garage door; four glass panels; or an older Scene3D, without the leaf's open tip or
        // the door's `open`): it stays closed, and the ledger says so.
        ledger.push({
          kind: "door",
          id: o.id,
          field: "pose",
          value: "closed",
          provenance: "default",
          rule: "door-pose-plan-no-swing",
        });
      }
      thinner(leafMm);
      // A `slide both` pair (card RM9.431) closes as two leaves of half the width that meet at the
      // doorway's middle, the one at its first jamb first, as `slidLeaves` orders them.
      const mid: Pt = [roundUm((j0[0] + j1[0]) / 2), roundUm((j0[1] + j1[1]) / 2)];
      const panels: Array<[Pt, Pt]> =
        o.slide === "both"
          ? [
              [j0, mid],
              [mid, j1],
            ]
          : [[j0, j1]];
      const leaves = o.leaves ?? panels;
      const closed = { ...extras, door_kind: o.doorKind ?? "hinged", pose: "closed" };
      if (o.doorKind === "glazed_sliding") {
        // The core draws this kind's two panels in glass (`door-panels.ts`): each leaf is glazed in
        // a slim frame, never an opaque slab (card SR0b). The frame is the leaf's depth, so it
        // stays in the lining's slot: a stile at each jamb, full height; a bottom and a top rail
        // between them; a meeting stile at the leaf's middle (where the two panels meet), between
        // the rails. Each of the two lites fills its opening in the frame. Every piece meets the
        // next face to face and none overlaps another, so no joint draws a line through a member.
        // Ledgered per door.
        const z1 = e + head;
        const fw = GLAZED_FRAME_MM * MM;
        const depth = leafMm * MM;
        const glass = Math.min(GLASS_MM * MM, depth);
        const mid = (h: Pt, f: Pt): Pt => [roundUm((h[0] + f[0]) / 2), roundUm((h[1] + f[1]) / 2)];
        node(
          "door",
          o.id,
          i,
          leaves.flatMap(([h, f]) => {
            const m = mid(h, f);
            return [
              prism(slab2d(along(h, f, fw), along(m, h, fw), glass), z0 + fw, z1 - fw),
              prism(slab2d(along(m, f, fw), along(f, h, fw), glass), z0 + fw, z1 - fw),
            ];
          }),
          closed,
          "glass",
        );
        node(
          "door",
          o.id,
          i,
          leaves.flatMap(([h, f]) => {
            const m = mid(h, f);
            const a = along(h, f, fw);
            const b = along(f, h, fw);
            return [
              prism(slab2d(h, a, depth), z0, z1),
              prism(slab2d(b, f, depth), z0, z1),
              prism(slab2d(a, b, depth), z0, z0 + fw),
              prism(slab2d(a, b, depth), z1 - fw, z1),
              prism(slab2d(along(m, h, fw), along(m, f, fw), depth), z0 + fw, z1 - fw),
            ];
          }),
          closed,
          "frame",
        );
        ledger.push({
          kind: "door",
          id: o.id,
          field: "glazed_mm",
          value: { frame: [GLAZED_FRAME_MM, leafMm], glass: GLASS_MM, panels: 2 * leaves.length },
          provenance: "default",
          rule: "door-glazed-frame-default",
        });
        return;
      }
      // A door that writes `lift` (card RM9.340): the same panel, in sections. One a lower wall stops ends there.
      const sections = liftSections(o)?.flatMap(([a, b]): LiftSection[] => {
        const top = Math.min(b, head - o.sill);
        return top > a ? [[a, top]] : [];
      });
      if (sections?.length) {
        ledger.push({
          kind: "door",
          id: o.id,
          field: "lift_sections",
          value: sections.length,
          provenance: "default",
          rule: "door-lift-sections",
        });
        const panel = slab2d(j0, j1, leafMm * MM);
        node(
          "door",
          o.id,
          i,
          sections.map(([a, b]) => prism(panel, z0 + a, z0 + b)),
          closed,
        );
        return;
      }
      node(
        "door",
        o.id,
        i,
        leaves.map(([h, f]) => prism(slab2d(h, f, leafMm * MM), z0, e + head)),
        closed,
      );
    } else if (o.kind === "window") {
      const z0 = e + o.sill;
      const z1 = e + head;
      const fw = FRAME_WIDTH_MM * MM;
      const rail = railHeight(z1 - z0);
      if (rail < fw)
        ledger.push({
          kind: "window",
          id: o.id,
          field: `rail_height_mm(L${lv.level})`,
          value: rail / MM,
          provenance: "derived",
          rule: "window-rails-reduced",
        });
      const fd = o.frame?.depth ?? FRAME_DEPTH_MM * MM;
      const pane = Math.min(GLASS_MM * MM, fd);
      const sector = cutSector(o.cut, o.jambs, o.centre, o.jambForm, o.hostCircle);
      if (sector) {
        // A curved host (red-team round 1): the jambs are the cut's two ends on the centreline (core
        // card ARC1b; before it the tangent's at the opening's centre), so a chord pane between them,
        // clipped to the cut, would stand off the arc and its jamb members all but vanish. The pane
        // and the frame follow the arc from jamb face to jamb face instead, centred on the host's
        // centreline; a jamb member spans the frame's width along the arc.
        const thickness = hostOf.get(o.host)?.thickness ?? fd;
        const band = (depth: number, f0?: number, f1?: number): Polygon => {
          const half = Math.min(depth, thickness) / 2;
          const at = o.frame ? o.frame.offset * sectorSign(o, sector) : 0;
          return sectorBand(sector, at - half, at + half, f0, f1);
        };
        const f = Math.min(0.5, fw / (sector.r * Math.abs(sector.sweep)));
        node("window", o.id, i, [prism(band(pane), z0, z1)], extras, "glass");
        node(
          "window",
          o.id,
          i,
          [
            prism(band(fd, 0, f), z0, z1),
            prism(band(fd, 1 - f, 1), z0, z1),
            ...(rail ? [prism(band(fd), z0, z0 + rail), prism(band(fd), z1 - rail, z1)] : []),
          ],
          extras,
          "frame",
        );
        return;
      }
      // A straight host: every part already lies in its cut (`insideCut` keeps it as it is).
      const fit = (p: Polygon, a: number, b: number): Shell | null => {
        const q = insideCut(p, o.cut);
        return q ? prism(q, a, b) : null;
      };
      // A mitred end meets the other pane, with no jamb there to clip away.
      const mitred = o.jambForm === "parallel" ? undefined : cutEnds(o, o.width)?.mitred;
      node("window", o.id, i, [fit(slab2d(j0, j1, pane), z0, z1)], extras, "glass");
      node(
        "window",
        o.id,
        i,
        [
          ...(mitred?.[0] ? [] : [fit(slab2d(j0, along(j0, j1, fw), fd), z0, z1)]),
          ...(mitred?.[1] ? [] : [fit(slab2d(along(j1, j0, fw), j1, fd), z0, z1)]),
          ...(rail ? [fit(slab2d(j0, j1, fd), z0, z0 + rail), fit(slab2d(j0, j1, fd), z1 - rail, z1)] : []),
        ],
        extras,
        "frame",
      );
    }
    // A cased opening (`kind: "opening"`) is the hole itself and its trim: nothing more to build.
  });
  moveBy = 0;

  const floorTop = e + FLOOR_FINISH_MM * MM;
  // The line a piece is checked against, so the ledger's "above walls" means above what is drawn.
  const tallestBuilt = lv.walls.reduce((m, w) => Math.max(m, builtTop(w)), 0) || lv.storeyHeight;
  const fitted = fittedFurniture(lv.furniture, floorTop, boxed);
  const overPieces = field && lv.furniture.length ? localRoofProbes(covering, chimneys.atPieces) : undefined;
  let untoldPieces = false;
  lv.furniture.forEach((f, i) => {
    const { down, outside } = pieceOn(f);
    if (outside && ground?.past(f.centre))
      ledger.push(outsideTerrain("furniture", f.id, lv.level, ground.zAt(f.centre), !ground.at(f.centre)));
    const parts = down === 0 ? fitted[i] : shifted(fitted[i] ?? null, down);
    if (outside && down !== 0)
      ledger.push({
        kind: "furniture",
        id: f.id,
        field: `ground_mm(L${lv.level})`,
        value: (e + down) / MM,
        provenance: "derived",
        rule: "furniture-on-ground",
      });
    const family = parts ? f.asset.slice("t0:".length) : undefined;
    // What `sections` build takes nothing of its family's: the height is written and the rest has rows of its own.
    const h = f.sections
      ? f.sections.height / MM
      : family
        ? (T0_HEIGHT_MM[family] ?? 0)
        : (FURNITURE_HEIGHT_MM[f.category] ?? FURNITURE_DEFAULT_MM);
    // Two storeys can each hold a cabinet of one id, so each row names its storey.
    for (const row of parts?.assumptions ?? []) ledger.push({ ...row, field: `${row.field}(L${lv.level})` });
    // A wall follows its lowest ground. Measure each hung piece at its own centre instead.
    const localTop =
      outside && ground && family && isHung(family) && ground.at(f.centre)
        ? ground.zAt(f.centre) + FLOOR_FINISH_MM * MM
        : floorTop + down;
    const first = !f.sections && !defaulted.has(f.category);
    if (first) {
      defaulted.add(f.category);
      ledger.push({
        kind: "furniture",
        field: `height_mm(${f.category})`,
        value: h,
        provenance: "default",
        rule: family
          ? "furniture-height-t0"
          : f.category in FURNITURE_HEIGHT_MM
            ? "furniture-height-family"
            : "furniture-height-greybox",
      });
    }
    // A fixed mount is shared only where the wall and the local finish agree.
    const mount = family ? T0_MOUNT_MM[family] : undefined;
    const offset = floorTop + down - localTop;
    const mountField = `mount_mm(${f.category})`;
    if (mount !== undefined && (offset !== 0 || !defaulted.has(mountField))) {
      if (!offset) defaulted.add(mountField);
      ledger.push({
        kind: "furniture",
        ...(offset ? { id: f.id } : {}),
        field: mountField,
        value: mount + offset / MM,
        provenance: "default",
        rule: "furniture-mount-default",
      });
    }
    // A box past the limit on the parts keeps its family's height and mount, and has no detail to tell of.
    const whole = parts?.boxed ? undefined : parts;
    if (first && !parts?.boxed) {
      // A further default the family is built with (`T0_DEFAULTS`: a pool's water at grade, RM8.9).
      for (const d of family ? (T0_DEFAULTS[family] ?? []) : []) {
        ledger.push({
          kind: "furniture",
          field: `${d.field}(${f.category})`,
          value: d.value,
          provenance: "default",
          rule: d.rule,
        });
      }
      // Its parts' materials (visual-assets V1): a property of the family, never of a label.
      const slots = family ? T0_MATERIALS[family] : undefined;
      if (slots?.length) {
        ledger.push({
          kind: "furniture",
          field: `material(${f.category})`,
          value: [...slots],
          provenance: "default",
          rule: "furniture-material-default",
        });
      }
    }
    // The stools beside an island, and the worktop's underside: what its own family does not say.
    if (f.seating && !parts?.boxed)
      for (const [field, value, rule] of [
        ["height_mm(stool)", T0_HEIGHT_MM.stool!, "furniture-height-t0"],
        ["material(stool)", [...T0_MATERIALS.stool!], "furniture-material-default"],
        ["underside_mm(worktop)", WORKTOP_UNDERSIDE_MM, "island-worktop-underside-default"],
      ] as const) {
        const family = field.startsWith("height_mm") ? "stool" : field;
        if (defaulted.has(family)) continue;
        defaulted.add(family);
        ledger.push({ kind: "furniture", field, value: value as number | string[], provenance: "default", rule });
      }
    const asset = whole ? f.asset : "greybox";
    if (parts?.boxed && f.seating && !fillsItsBox(f.seating, f.size))
      ledger.push({
        kind: "furniture",
        id: f.id,
        field: "asset",
        value: "greybox",
        provenance: "default",
        rule: "furniture-polygon-as-bounding-block",
      });
    if (!parts && f.asset !== asset) {
      // A T0 family at a turn that is not a quarter turn: the grey box stands, never silently.
      ledger.push({
        kind: "furniture",
        id: f.id,
        field: "asset",
        value: "greybox",
        provenance: "default",
        rule: "furniture-t0-not-quarter-turn",
      });
    }
    if (parts && family && isHung(family)) {
      // A piece hung by its top (a television) has an underside of its own size: ledgered per
      // piece, as built, never one figure for the family.
      if (T0_HUNG_FROM_TOP.has(family)) {
        const low = minOf(parts.shells.flatMap((s) => (s ? s.positions.filter((_, k) => k % 3 === 1) : [])));
        ledger.push({
          kind: "furniture",
          id: f.id,
          field: "mount_mm",
          value: (low - localTop) / MM,
          provenance: "default",
          rule: "furniture-mount-from-top",
        });
      }
      // Hung at its default above walls that stop lower (a low or a short storey): drawn where the
      // default puts it, and said so.
      if (floorTop + down + h * MM > e + tallestBuilt) {
        ledger.push({
          kind: "furniture",
          id: f.id,
          field: "top_mm",
          value: h,
          provenance: "default",
          rule: "furniture-hung-above-walls",
        });
      }
    } else if (parts && family && floorTop + down + h * MM > e + tallestBuilt) {
      // A standing piece whose default height is above its storey's walls (a tree in the garden,
      // visual-assets V7): built at that height, never clipped to the walls, and said so.
      ledger.push({
        kind: "furniture",
        id: f.id,
        field: "top_mm",
        value: h,
        provenance: f.sections ? "authored" : "default",
        rule: "furniture-above-walls",
      });
    }
    const [cx, cy] = f.centre;
    const box = rect(cx - f.size.w / 2, cy - f.size.d / 2, cx + f.size.w / 2, cy + f.size.d / 2);
    // A T0 part built without a hole (degenerate, or touching its outline) is ledgered by `node`.
    if (parts) holesLeftOut += parts.holesDropped;
    const shells = parts ? parts.shells : [prism(box, floorTop + down, floorTop + down + h * MM)];
    // Drawn whole where a pitched roof comes down into it, or where the wall it hangs on ends under its top, and said
    // so (card RM9.982). A wall that follows a roof ends at that roof.
    const lowRoof =
      field && (overPieces ? throughRoof(shells, parts?.boxed ? [box] : standsOn(f), e, overPieces) : null);
    // Both rows measure from the floor the piece stands on, and a roof or a wall that ends under it is at 0.
    const overFoot = (z: number): number => Math.max(0, e + z - floorTop - down) / MM;
    if (typeof lowRoof === "number")
      ledger.push({
        kind: "furniture",
        id: f.id,
        field: "top_mm",
        value: { top: h, roof: overFoot(lowRoof) },
        provenance: f.sections ? "authored" : "default",
        rule: "furniture-through-roof",
      });
    const behind =
      parts && family && isHung(family) ? wallsBehind(f, lv.walls, (n) => chimneys.atPieces.charge(n)) : undefined;
    if (behind?.length && !behind.some((w) => following.has(w.id))) {
      const wall = behind.reduce((a, b) => (builtTop(b) > builtTop(a) ? b : a));
      const top = floorTop + down + h * MM;
      if (top > e + builtTop(wall) && top <= e + tallestBuilt)
        ledger.push({
          kind: "furniture",
          id: f.id,
          field: "top_mm",
          value: { top: h, wall: wall.id, wall_top: overFoot(builtTop(wall)) },
          provenance: "default",
          rule: "furniture-hung-above-its-wall",
        });
    }
    if ((lowRoof === null || behind === null) && !untoldPieces) {
      untoldPieces = true;
      ledger.push({
        kind: "furniture",
        field: `top_mm(L${lv.level})`,
        value: "not compared with the roof over each piece or the wall behind it: past the limit on the work",
        provenance: "default",
        rule: "furniture-fit-not-compared",
      });
    }
    node("furniture", f.id, i, shells, {
      category: f.category,
      yaw_deg: f.yawDeg,
      asset,
      ...(f.room ? { room: f.room } : {}),
      ...(whole && f.mirror ? { mirror: true } : {}),
      // Hung on the wall, not standing (`isHung`): a fact of the piece as built, written with it
      // (the GLB's `extras.archlang`), so a reader needs neither the T0 tables nor the ledger, whose
      // per-piece rows name no storey. Absent on a standing piece.
      ...(parts && family && isHung(family) ? { hung: true } : {}),
    });
  });

  const flues = new Map<string, Stack | null | undefined>();
  // A refused room probe leaves the height unresolved, but the owner
  // of a shared side is already known. Keep its specific explanation.
  const unreadShared = new Map<string, string>();
  /** A wall as a chimney, `null` when the allowance does not reach to tell whether it is one. */
  const flueOf = (w: Level["walls"][number]): Stack | null | undefined => {
    if (!flues.has(w.id)) {
      const refused = chimneys.flat.refused;
      const stack = flue(w, lv, chimneys.flat);
      const unread = chimneys.flat.refused > refused;
      if (unread && stack?.on && stack.reason) unreadShared.set(w.id, stack.reason);
      flues.set(w.id, unread ? null : stack);
    }
    return flues.get(w.id);
  };
  /** {@link flueOf} as the flat roofs' heights ask it. */
  const isChimney = (w: Level["walls"][number]): ChimneyKind | undefined => {
    const stack = flueOf(w);
    if (stack) return stack.house ? "on the house" : "free";
    if (stack === null) return;
    return annexe(w, lv, chimneys.flat).no_chimney ? "annexe" : "none";
  };
  const unlit = (id: string, reason: string): void => {
    ledger.push(windowOmitted(lv.level, id, reason));
  };
  /**
   * What of a wall's plan stands solid at a flat roof, [z0, z1] over the floor: all of it but an opening that
   * is open from the slab's one face to its other, where the slab goes on or it would leave a gap.
   */
  const solidIn = (w: Level["walls"][number], z0: number, z1: number): Piece[] => {
    const closed = w.cuts.flatMap((id) => {
      const o = openings.get(id);
      return o && !laps.has(id) && (sillOf(o) > z0 || headOf(o) < z1) ? cutOf(o) : [];
    });
    // Two openings end to end may leave the whole height open between them.
    const lapped = (lapCells.get(w.id) ?? []).filter(
      (c) =>
        filledRanges(
          z0,
          z1,
          c.over.map((o) => [sillOf(o), headOf(o)]),
        ).length > 0,
    );
    return [...bodyOf(w), ...closed, ...lapped].filter((p) => !p.stop);
  };
  /**
   * What of a wall that follows a sloped roof stands higher than a flat one at `z` beside it (card RM9.440): `solid`,
   * and of that the parts with a level top past the slope's edge, each with its height. Where the wall ends under the
   * slope the sloped roof lies on it, so nothing is left for the flat one to cover. `null` when it cannot be cut.
   */
  const raisedIn = (
    w: Level["walls"][number],
    to: Follow,
    z: number,
    z1: number,
  ): { solid: Polygon[]; level: Array<{ poly: Polygon; top: number }> } | null => {
    const out = { solid: [] as Polygon[], level: [] as Array<{ poly: Polygon; top: number }> };
    const planes = covering.reduce((n, r) => (r.planes ?? []).reduce((m, p) => m + p.ring.length, n), 0);
    for (const x of solidIn(w, z, z1)) {
      // Every corner of the piece is read against every plane over the storey, for each flat roof the wall meets.
      const corners = (x.poly.holes ?? []).reduce((n, h) => n + h.length, x.poly.outer.length);
      if (!chimneys.flat.charge(corners * planes)) return null;
      const [empty, parts]: [Polygon[], WallPart[]] = [[], []];
      const built = (field as RoofField).solid(x.poly, z, e, { ...pieceFollow(x, to, w.thickness), empty, parts });
      if (built.high <= z) continue;
      const clear = empty.length ? chimneys.flat.split(x.poly, empty) : [x.poly];
      if (!clear) return null;
      pushAll(out.solid, clear);
      for (const p of parts) if (p.low === p.high && p.high > e + z) out.level.push({ poly: p.poly, top: p.high - e });
    }
    return out;
  };
  /**
   * A flat roof's slab over `pieces` (card RM9.417). A wall that stands higher goes through it: the slab stops
   * at the wall's faces, so no side of it lies in one of them, and goes over a wall that ends within its
   * thickness. A closed chimney that clears the whole thickness opens it along the chimney's outer face, as in
   * a sloped roof.
   */
  const layFlat = (id: string, order: number, pieces: Polygon[], { z, row }: FlatHeight, form: Roof["form"]): void => {
    if (row) ledger.push(row);
    const top = z + ROOF_MM * MM;
    const roofRow = (rule: string, field: string, value: Assumption["value"]): void => {
      ledger.push({ kind: "roof", id, field: `${field}(L${lv.level})`, value, provenance: "derived", rule });
    };
    const holes: Array<{ plan: Polygon; wall: string; level: number }> = [];
    /** The rows of the chimneys on a house wall, for where the slab cannot be opened (ruling RM-D438). */
    const onHouse: Array<() => void> = [];
    /** The walls under a slope that stand higher and could not be cut where they do: the slab goes on through them. */
    const unraised: string[] = [];
    /** `solid`: what the slab stops at; `level`: the parts of it that end at one height, which it may go on over. */
    const through: Array<{ wall: string; solid: Polygon[]; level: Array<{ polys: Polygon[]; top: number }> }> = [];
    const before = chimneys.flat.refused;
    const throughRow = (w: Level["walls"][number], provenance: Assumption["provenance"], built: number): void => {
      ledger.push({
        kind: "wall",
        id: w.id,
        field: `top_mm(L${lv.level})`,
        value: {
          top: built / MM,
          roof_underside_low: z / MM,
          roof: id,
          ...(following.has(w.id) || flueOf(w) !== undefined ? {} : annexe(w, lv, chimneys.flat)),
        },
        provenance,
        rule: "wall-through-roof",
      });
    };
    /** Whether `plan` lies under the slab, `undefined` when the allowance does not reach to tell. */
    const meets = (plan: readonly Polygon[]): boolean | undefined => {
      for (const p of plan)
        for (const q of pieces) {
          const area = chimneys.flat.shared(p, q);
          if (area === undefined) return undefined;
          if (area > FLOOR_OVERLAP_MIN_UM2) return true;
        }
      return false;
    };
    /** Whether more of `solid` is in the slab than the hair two outlines a rounding apart share. A cut that fails is asked again below. */
    const standsIn = (solid: Polygon[]): boolean =>
      solid.length > 0 &&
      pieces.some((q) => {
        const cut = chimneys.flat.divide(q, solid);
        return !cut || cut.under.some((p) => planArea([p]) > OVERLAP_MIN_UM2 && !thinStrip(p));
      });
    for (const w of lv.walls) {
      const built = builtTop(w);
      if (built <= z) continue;
      const to = following.get(w.id);
      let met = meets(w.footprint);
      // One that follows a slope can stand higher than this roof beside it all the same: a gable over a lean-to.
      const raised = met && to ? raisedIn(w, to, z, Math.min(built, top)) : undefined;
      if (raised === null) unraised.push(w.id);
      if (met && to) met = raised ? standsIn(raised.solid) : false;
      if (met === undefined) {
        roofRow("roof-walls-unresolved", "walls", { from: w.id, reason: "exceeds the geometry budget" });
        break;
      }
      if (!met) continue;
      if (raised) {
        throughRow(w, "derived", built);
        const level = raised.level.map((p) => ({ polys: [p.poly], top: p.top }));
        through.push({ wall: w.id, solid: raised.solid, level });
        continue;
      }
      const found = flueOf(w);
      const house = !!found?.house;
      const authored = w.heightAuthored ? "authored" : "default";
      if (!house) throughRow(w, authored, built);
      const refused = chimneys.flat.refused;
      const covered = found && pieces.every((q) => stackCovers(q.outer, found.plan, chimneys.flat));
      const stack = chimneys.flat.refused === refused ? found : null;
      if (stack !== undefined && !covered) {
        const reason =
          stack === null
            ? (unreadShared.get(w.id) ?? "chimney check exceeds geometry budget")
            : (stack.reason ?? (built <= top ? "top does not clear the entire roof thickness" : undefined));
        if (stack && !reason) {
          holes.push({ plan: stack.plan, wall: w.id, level: lv.level });
          if (house) onHouse.push(() => throughRow(w, authored, built));
          continue;
        }
        if (house) throughRow(w, authored, built);
        roofRow("roof-chimney-closed", "opening", { level: lv.level, wall: w.id, reason });
      } else if (house) throughRow(w, authored, built);
      const solid = solidIn(w, z, Math.min(built, top)).map((x) => x.poly);
      through.push({ wall: w.id, solid, level: [{ polys: solid, top: built }] });
    }
    const fromBelow = chimneys.rising.at(lv);
    // Reserve the extra hole list and the traversal of the slab pieces
    // before a stack from below can start an otherwise unnecessary split.
    if (fromBelow.length && !chimneys.flat.charge(3 * fromBelow.length + pieces.length))
      roofRow("roof-chimney-cut-unresolved", "opening", { reason: "chimney check exceeds geometry budget" });
    else
      for (const stack of fromBelow) {
        if (stack.top <= e + z) continue;
        const met = meets(stack.standing ?? [stack.plan]);
        if (met === false) continue;
        const value = { level: stack.level, wall: stack.wall };
        const refused = chimneys.flat.refused;
        const covered =
          met &&
          chimneys.flat.charge(pieces.length) &&
          pieces.every((q) => stackCovers(q.outer, stack.plan, chimneys.flat));
        if (covered) continue;
        if (met === undefined || chimneys.flat.refused !== refused)
          roofRow("roof-chimney-cut-unresolved", "opening", {
            ...value,
            reason: "chimney check exceeds geometry budget",
          });
        else if (stack.reason || stack.top <= e + top)
          roofRow("roof-chimney-closed", "opening", {
            ...value,
            reason: stack.reason ?? "top does not clear the entire roof thickness",
          });
        else holes.push(stack);
      }
    const plans = holes.map((h) => h.plan);
    const opened = plans.length ? pieces.map((q) => chimneys.flat.split(q, plans)) : pieces.map((q) => [q]);
    const failed = opened.some((c) => c === null);
    if (failed) for (const row of onHouse) row();
    for (const { wall, level } of holes)
      roofRow(failed ? "roof-chimney-cut-unresolved" : "roof-opened-for-chimney", "opening", {
        level,
        wall,
        flashing: "not modelled",
        fire_clearance: "not modelled",
      });
    const slab = failed ? pieces : opened.flatMap((c) => c ?? []);
    const refused = chimneys.flat.refused;
    const caps: Array<{ poly: Polygon; from: number }> = [];
    /** `slab` cut clear of the walls, `null` at the first piece that cannot be: it is then laid whole. */
    const cutClear = (): Polygon[] | null => {
      const solid = through.flatMap((w) => w.solid);
      const out: Polygon[] = [];
      for (const q of slab) {
        const clear = chimneys.flat.split(q, solid);
        if (!clear) return null;
        pushAll(out, clear);
        for (const l of through.flatMap((w) => w.level)) {
          if (l.top >= top) continue;
          const over = chimneys.flat.divide(q, l.polys);
          if (!over) return null;
          pushAll(
            caps,
            over.under.map((poly) => ({ poly, from: l.top })),
          );
        }
      }
      return out;
    };
    const cut = cutClear();
    if (!cut)
      roofRow("roof-walls-unresolved", "walls", {
        walls: through.map((w) => w.wall),
        reason:
          chimneys.flat.refused > refused
            ? "exceeds the geometry budget"
            : "the cut does not resolve: the outline crosses the walls too often, or its parts do not add up",
      });
    if (unraised.length)
      roofRow("roof-walls-unresolved", "walls", {
        walls: unraised,
        reason: chimneys.flat.refused > before ? "exceeds the geometry budget" : "a wall under a slope was not cut",
      });
    const kept = (q: Polygon): boolean => {
      if (planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) return true;
      roofRow("roof-flat-sliver", "omitted_mm2", planArea([q]) / (MM * MM));
      return false;
    };
    // A slab no wall goes through is laid as it is; what a cut leaves is looked at for slivers.
    const laid = cut && through.length ? cut.filter(kept) : slab;
    node(
      "roof",
      id,
      order,
      [
        ...laid.map((q) => prism(q, e + z, e + top)),
        ...(cut ? caps.filter((c) => kept(c.poly)).map((c) => prism(c.poly, e + c.from, e + top)) : []),
      ],
      { form },
    );
  };
  // Once a storey, however many of its roofs have sides to close.
  let known: StoreyOver | undefined;
  const storeyAbove = (): StoreyOver | undefined => {
    if (above) known ??= storeyOver(above, levels, slabAbove, ceiling, e, chimneys.flat);
    return known;
  };
  lv.roofs.forEach((r, i) => {
    if (!r.planes) {
      layFlat(r.id, i, [{ outer: r.ring }], flatHeight(lv, r, isChimney, chimneys.flat), r.form);
      if (r.top === undefined) return;
      // The slab is where the plan writes it: in the floor it is over, or under that (card RM9.493).
      if (r.top < ROOF_MM * MM)
        ledger.push({
          kind: "roof",
          id: r.id,
          field: "underside_below_floor_mm",
          value: ROOF_MM - r.top / MM,
          provenance: "authored",
          rule: "roof-flat-below-floor",
        });
      const gap = gapUnder(
        lv,
        r,
        (w) => Math.max(w.height, builtTop(w)),
        chimneys.flat,
        (above?.footprint ?? []).map((outer) => ({ outer })),
      );
      if (gap) ledger.push(gap);
      // Written up past a floor above, it lies in the storey there (review of card RM9.464): said, as for planes below.
      for (const upper of levels.slice(at + 1)) {
        if (e + r.top <= upper.elevation) break;
        const areas = upper.footprint.map((outer) => chimneys.flat.shared({ outer }, { outer: r.ring }));
        const met = areas.some((a) => a !== undefined && a > FLOOR_OVERLAP_MIN_UM2);
        if (!met && !areas.includes(undefined)) continue;
        ledger.push({
          kind: "roof",
          id: r.id,
          field: `over(L${upper.level})`,
          value: met ? "not cut to this roof" : "not measured: past the geometry budget",
          provenance: "default",
          rule: "roof-over-storey-above-not-read",
        });
        if (!met) break; // no storey further up would be measured either
      }
      return;
    }
    // Of the roof's kind, so that whatever hides a roof hides its windows; `element` says what it is.
    const ofWindow = { form: r.form, element: "roof_window", roof: r.id };
    /** The nodes of a window that is not built while another stands in its place (`openRoofs`). */
    const spare = (id: string, light: RoofLight): MeshNode[] =>
      (["frame", "glass"] as const).map((part) => ({
        key: `L${BigInt(lv.level)}/roof:${id}:${part}`,
        level: lv.level,
        kind: "roof",
        id,
        part,
        stage: STAGE.roof,
        order: i,
        hidden: true,
        extras: ofWindow,
        shells: light[part],
      }));
    const lights: Array<RoofLight & { id: string }> = [];
    /** Every window with glass, in the plan's order. */
    const written: Light[] = [];
    for (const w of lv.roofWindows ?? []) {
      const plane = w.roof === r.id ? r.planes?.[w.plane] : undefined;
      if (!plane) continue;
      const light = roofLight(plane, w.footprint, e, FRAME_WIDTH_MM * MM, GLASS_MM * MM);
      // Two windows cannot stand in one place: the one the plan writes first is built.
      const first = light && lights.find((l) => chimneys.lights.lightsOverlap(l.opening, light.opening));
      if (light) sink?.drawn(light.drawn);
      if (!light) {
        unlit(w.id, "no glass between the frame's members");
        continue;
      }
      if (first) unlit(w.id, `overlaps roof window ${first.id}`);
      else lights.push({ id: w.id, ...light });
      const row = first && ledger[ledger.length - 1];
      written.push({ id: w.id, opening: light.opening, ...(row ? { row, nodes: spare(w.id, light) } : { nodes: [] }) });
    }
    const holes = lights.map((l) => l.opening);
    const opened = holes.length ? roofParts(r, e, chimneys.lights, holes) : undefined;
    if (opened?.failed) for (const l of lights) unlit(l.id, "the roof could not be cut there");
    const lit = opened && !opened.failed;
    if (lit) chimneys.opened.set(r.ring, written);
    const { parts, bare, edgesBare, tooLarge } = lit ? opened : roofParts(r, e);
    for (const p of parts) node("roof", r.id, i, p.shells, { form: r.form }, p.part);
    // A piece of a plane whose cells are past the allowance is no shell at all, so `node` cannot count it.
    if (tooLarge > 0)
      ledger.push({
        kind: "roof",
        id: r.id,
        field: "shells_dropped",
        value: tooLarge,
        provenance: "derived",
        rule: "shell-caps-too-large",
      });
    sink?.roof(`L${lv.level}/roof:${r.id}`, lv.level, r, e, lit ? holes : []);
    for (const l of lit ? lights : []) {
      node("roof", l.id, i, l.frame, ofWindow, "frame");
      node("roof", l.id, i, l.glass, ofWindow, "glass");
      if (defaulted.has("roof-window")) continue;
      defaulted.add("roof-window");
      ledger.push({
        kind: "roof_window",
        field: "frame_mm",
        value: {
          face: FRAME_WIDTH_MM,
          depth_vertical: ROOF_BUILDUP_MM,
          glass_vertical: GLASS_MM,
          reveal: "not modelled",
        },
        provenance: "default",
        rule: FRAME_RULE,
      });
    }
    if (r.planes.some((p) => p.dormer || p.edges.includes("cheek"))) {
      const walls = lv.walls.map((w) => ({
        id: w.id,
        plan: withFlue(w, flueOf(w)),
        ...(following.has(w.id) ? {} : { top: builtTop(w) }),
      }));
      const { shells, left, drawn } = cheekBoards(
        r,
        lv.roofs.filter((o) => o !== r),
        walls,
        e,
        storeyAbove(),
        atSlab,
        behindOf,
      );
      sink?.drawn(drawn);
      node("roof", r.id, i, shells, { form: r.form }, "cheek");
      ledger.push({
        kind: "roof",
        id: r.id,
        field: `cheeks(L${lv.level})`,
        value: { thickness_mm: ROOF_BOARD_MM, ...(left > 0 ? { left_open: left } : {}) },
        provenance: "default",
        rule: "roof-cheek-board-default",
      });
    }
    if (edgesBare > 0)
      ledger.push({
        kind: "roof",
        id: r.id,
        field: "edges_without_boards",
        value: edgesBare,
        provenance: "derived",
        rule: "roof-strip-too-narrow-to-board",
      });
    if (bare > 0)
      ledger.push({
        kind: "roof",
        id: r.id,
        field: "planes_without_boards",
        value: bare,
        provenance: "derived",
        rule: "roof-plane-too-small-to-board",
      });
    // A high ridge elsewhere is not evidence that the roof reaches this storey.
    // Measure its top over the actual overlap, independently for each storey above.
    const rise = maxOf(r.planes.flatMap((p) => p.z));
    let fieldAbove: ReturnType<typeof roofField>;
    for (let j = at + 1; j < levels.length; j++) {
      const upper = levels[j] as Level;
      if (e + rise <= upper.elevation) break;
      if (upper.carried?.some((c) => c.level === lv.level && c.roof === i)) continue;
      fieldAbove ??= roofField([r]);
      const under = fieldAbove?.underside(upper.footprint.map((outer) => ({ outer })));
      if (!under || e + under.high + ROOF_BUILDUP_MM * MM <= upper.elevation) continue;
      ledger.push({
        kind: "roof",
        id: r.id,
        field: `over(L${upper.level})`,
        value: "not cut to these planes",
        provenance: "default",
        rule: "roof-over-storey-above-not-read",
      });
    }
  });
  // Coverage decides whether to assume a slab. Keep it over walls that retain storey height.
  const roofed = underAssumedRoof(lv);
  if (flatRoof && (flatRoof.footprint.length || flatRoof.gaps.length)) {
    // `roof`, unless the plan names one of its own so.
    const id = lv.roofs.some((r) => r.id === "roof") ? "roof-default" : "roof";
    const height = assumedHeight(openWalls(roofed, flatRoof.out), id, isChimney);
    const pieces = defaultRoof(roofed, covering, flatRoof, following, ledger, atSlab, height.z);
    if (pieces.length) layFlat(id, lv.roofs.length, pieces, height, "flat");
  }

  // The site (card RM8.3, `outdoor.ts`): each surface a thin slab whose top is the floor level; each
  // fence its style's profile. A surface never lies in the plane of a face it overlaps (review R1,
  // B1: a courtyard's patio over the slab fought it in depth): over the slab it stands one step
  // (0.5 mm, V-GEO-05's) above the slab's top; over an earlier surface one step above that one's
  // top; and it climbs a step more while its top would still meet the top of the slab, or the
  // bottom or the top of a floor, that it overlaps (> 1 cm²). Each lift is ledgered.
  const over = overlapTest();
  /** The surfaces already laid, the highest first: the first one met is the one to stand over (card RM9.471). */
  const steps: Array<{ polys: readonly Polygon[]; step: number }> = [];
  lv.outdoor.forEach((o, i) => {
    /** What of it is built: a lawn is not, over the rooms (card RM9.557). */
    const polys = off?.left.get(o.id) ?? [o.polygon];
    const under = steps.find((p) => p.polys.some((q) => polys.some((r) => over(q, r))))?.step;
    const onSlab = laid.clear.some((s) => polys.some((q) => over(s, q)));
    const floorsUnder = lv.floors.filter((f) => finishes.get(f)?.some((p) => polys.some((q) => over(p, q))));
    // Heights (µm above e) its top must not take.
    const taken = new Set<number>([
      ...(onSlab ? [0] : []),
      ...floorsUnder.flatMap((f) => [f.lift ?? 0, (f.lift ?? 0) + FLOOR_FINISH_MM * MM]),
    ]);
    let step = Math.max(onSlab ? 1 : 0, under === undefined ? 0 : 1 + under);
    while (taken.has(step * FLOOR_LIFT_UM)) step++;
    const lower = steps.findIndex((p) => p.step < step);
    steps.splice(lower < 0 ? steps.length : lower, 0, { polys, step });
    const down = ground?.parts.get(o.id);
    // On the ground there are only the other surfaces to stay clear of, a lower storey's among them.
    const groundStep = down
      ? Math.max(
          0,
          maxOf(
            (onGround?.laid ?? [])
              .filter(({ polys }) => polys.some((q) => down.clear.some((r) => over(q, r))))
              .map((p) => 1 + p.step),
          ),
        )
      : 0;
    // A storey whose floor is at the ground moves nothing, and its surfaces are there all the same.
    if (down) onGround?.laid.push({ polys: down.clear, step: groundStep });
    else if (onGround?.z === e) onGround.laid.push({ polys, step });
    const floorLift = step * FLOOR_LIFT_UM;
    const atFloor = down ? [...down.under, ...(down.past ?? []), ...(down.raised ?? [])] : [];
    // The lift that is said is the one that is built: the floor's where any of it stays there.
    const lift = down && atFloor.length === 0 ? groundStep * FLOOR_LIFT_UM : floorLift;
    if (lift > 0) {
      ledger.push({
        kind: "outdoor",
        id: o.id,
        field: "lift_mm",
        value: lift / MM,
        provenance: "derived",
        rule: "outdoor-overlap-lift",
      });
    }
    if (!defaulted.has("outdoor:thickness")) {
      defaulted.add("outdoor:thickness");
      ledger.push({
        kind: "outdoor",
        field: "thickness_mm",
        value: OUTDOOR_MM,
        provenance: "default",
        rule: "outdoor-thickness-default",
      });
      // How a theme tint becomes a 3D colour (`groundColour`): a drafting default too.
      ledger.push({
        kind: "outdoor",
        field: "wash",
        value: GROUND_WASH,
        provenance: "default",
        rule: "outdoor-colour-wash",
      });
    }
    const colour = outdoorColour(o.surface);
    if (!defaulted.has(`outdoor:${o.surface}`)) {
      defaulted.add(`outdoor:${o.surface}`);
      ledger.push({
        kind: "outdoor",
        field: `colour(${o.surface})`,
        value: colour.srgb,
        provenance: "default",
        rule: tintOf(o.surface) ? colour.rule : "outdoor-surface-unknown",
      });
    }
    // A surface steps lead down from is solid to their foot (`steps.ts`), but not through a building it stands on;
    // every other keeps the default.
    const flight = solidSteps(o);
    const thin = OUTDOOR_MM * MM;
    const deep = Math.max(thin, flight ? e + lift - flightFoot(flight, e) : 0);
    const footed = (p: Polygon): SlabSplit | null =>
      flight?.dir === "down" && place ? place.overBuilding(p, at, flightFoot(flight, e)) : { under: [], clear: [p] };
    /** Of what is built of it (`polys`), the parts over a building and clear of it; `null` where one is not cut. */
    const footings = deep > thin ? polys.map(footed) : [{ under: [], clear: polys }];
    const landing = footings.includes(null)
      ? null
      : { under: footings.flatMap((f) => f?.under ?? []), clear: footings.flatMap((f) => f?.clear ?? []) };
    const slabAt = (p: Polygon, top: number, thick = thin): Shell | null => prism(p, top - thick, top);
    const shells: Array<Shell | null> = [];
    if (ground && down) {
      const up = groundStep * FLOOR_LIFT_UM;
      const { shells: laid, tops } = layOn(down, ground, onGround?.field, OUTDOOR_MM * MM, up);
      pushAll(shells, [...atFloor.map((p) => slabAt(p, e + floorLift)), ...laid(prism)]);
      ledger.push({
        kind: "outdoor",
        id: o.id,
        field: `top_mm(L${lv.level})`,
        value: {
          ...(tops.length > 0 ? { top: heightsMm(tops) } : {}),
          ...(down.under.length > 0 ? { over_the_building: (e + floorLift) / MM } : {}),
          ...(down.raised?.length ? { over_a_deck: (e + floorLift) / MM } : {}),
          ...(down.past?.length ? { past_the_terrain: (e + floorLift) / MM } : {}),
        },
        provenance: "derived",
        rule: "outdoor-on-ground",
      });
    } else if (flight)
      pushAll(shells, [
        ...(landing?.under ?? polys).map((p) => slabAt(p, e + lift)),
        ...(landing?.clear ?? []).map((p) => slabAt(p, e + lift, deep)),
      ]);
    else
      pushAll(
        shells,
        (place?.atFloor[at]?.get(o.id) ?? polys).map((p) => slabAt(p, e + lift)),
      );
    if (ground?.uncut.has(o.id))
      ledger.push({
        kind: "outdoor",
        id: o.id,
        field: `top_mm(L${lv.level})`,
        value: `whole at the floor: ${ground.uncut.get(o.id)}`,
        provenance: "default",
        rule: "outdoor-ground-cut-unresolved",
      });
    node("outdoor", o.id, i, shells, {
      surface: o.surface,
      colour: colour.srgb,
      thickness_mm: (landing?.clear.length ? deep : thin) / MM,
      ...(lift > 0 ? { lift_mm: lift / MM } : {}),
    });
    if (flight) {
      const treads = treadsOf(o, flight, e).map((t) => ({ ...t, split: footed(t.plan) }));
      node(
        "outdoor",
        o.id,
        i,
        treads.flatMap(({ plan, z: [foot, top], split }) => [
          ...(split?.under ?? [plan]).map((p) => prism(p, Math.max(foot, top - thin), top)),
          ...(split?.clear ?? []).map((p) => prism(p, foot, top)),
        ]),
        {
          surface: o.surface,
          colour: colour.srgb,
          steps: flight.dir,
          risers: flight.risers,
          drop_mm: flight.drop / MM,
        },
        "steps",
      );
      const over = treads.filter((t) => !t.split || t.split.under.length > 0).length;
      const uncut = [landing, ...treads.map((t) => t.split)].filter((c) => c === null).length;
      if (over > 0 || !landing || landing.under.length > 0)
        ledger.push({
          kind: "outdoor",
          id: o.id,
          field: `steps_over_building(L${lv.level})`,
          value: {
            thickness_mm: OUTDOOR_MM,
            landing: !landing || landing.under.length > 0,
            treads: over,
            ...(uncut > 0 ? { whole_because_not_cut: uncut } : {}),
          },
          provenance: "default",
          rule: "outdoor-steps-over-building",
        });
    }
    // The railing the core draws round a balcony (its `rail` sides) stands on the slab's top
    // (backlog VA.2).
    const rail = o.rail?.length ? balconyRailPieces(o.polygon, o.rail) : [];
    if (rail.length > 0) {
      if (!defaulted.has("outdoor:rail")) {
        defaulted.add("outdoor:rail");
        ledger.push(
          {
            kind: "outdoor",
            field: "rail_height_mm",
            value: BALCONY_RAIL_HEIGHT_MM,
            provenance: "default",
            rule: "outdoor-rail-height-default",
          },
          {
            kind: "outdoor",
            field: "rail_profile",
            value: {
              post_mm: BALCONY_RAIL_PROFILE.post,
              post_pitch_mm: CORE_RAIL_PITCH_MM,
              rails_mm: BALCONY_RAIL_PROFILE.rails.map((r) => [...r]),
              ...(BALCONY_RAIL_PROFILE.pickets ? { pickets_mm: [...BALCONY_RAIL_PROFILE.pickets] } : {}),
            },
            provenance: "default",
            rule: "outdoor-rail-profile-default",
          },
          {
            kind: "outdoor",
            field: "rail_colour",
            value: BALCONY_RAIL_PALETTE.srgb,
            provenance: "default",
            rule: "outdoor-rail-colour-default",
          },
        );
      }
      // A fence-kind node (edgeless, raised with the walls, as a fence is), keyed to its balcony.
      node(
        "fence",
        o.id,
        i,
        rail.map((p) => prism(p.poly, e + lift + p.z[0] * MM, e + lift + p.z[1] * MM)),
        {
          style: "balcony",
          colour: BALCONY_RAIL_PALETTE.srgb,
          height_mm: BALCONY_RAIL_HEIGHT_MM,
          sides: (o.rail ?? []).join(" "),
        },
        "rail",
      );
    }
  });
  if (ground)
    for (const { surface, stair, end, z } of stairsOnGround(ground, levels, at))
      ledger.push({
        kind: "outdoor",
        id: surface,
        field: `stair(${stair})`,
        value: { stair, end, stair_mm: e / MM, surface_mm: z / MM },
        provenance: "derived",
        rule: "outdoor-on-ground-at-stair",
      });
  lv.fences.forEach((f, i) => {
    const known = f.style in FENCE_PROFILES;
    const style = known ? f.style : "picket";
    const profile = FENCE_PROFILES[style] as FenceProfile;
    const height = FENCE_HEIGHT_MM[style] as number;
    const pieces = fencePieces({ ...f, style }, profile, height, ground);
    // No run of positive length (every point the same): the core draws nothing, and nothing is built
    // (review R1, S4); said so, and its style's defaults are not claimed for it.
    if (pieces.length === 0) {
      ledger.push({
        kind: "fence",
        id: f.id,
        field: "geometry",
        value: "omitted",
        provenance: "derived",
        rule: "fence-no-run",
      });
      return;
    }
    if (!defaulted.has(`fence:${f.style}`)) {
      defaulted.add(`fence:${f.style}`);
      ledger.push(
        {
          kind: "fence",
          field: `height_mm(${f.style})`,
          value: height,
          provenance: "default",
          rule: known ? "fence-height-default" : "fence-style-unknown",
        },
        {
          kind: "fence",
          field: `profile(${f.style})`,
          value: {
            post_mm: profile.post,
            // The core's own spacing: a post on every tick it draws (`fencePosts`).
            post_pitch_mm: CORE_POST_PITCH_MM[style],
            rails_mm: profile.rails.map((r) => [...r]),
            ...(profile.pickets ? { pickets_mm: [...profile.pickets] } : {}),
          },
          provenance: "default",
          rule: "fence-profile-default",
        },
        {
          kind: "fence",
          field: `colour(${f.style})`,
          value: fenceColour(f.style),
          provenance: "default",
          rule: "fence-colour-default",
        },
      );
    }
    const feet = pieces.flatMap((p) => p.foot ?? []);
    const beyond = ground && fencePosts({ ...f, style }).find((p) => ground.past(p.at));
    if (beyond) ledger.push(outsideTerrain("fence", f.id, lv.level, ground.zAt(beyond.at), !ground.at(beyond.at)));
    if (feet.length > 0)
      ledger.push({
        kind: "fence",
        id: f.id,
        field: `foot_mm(L${lv.level})`,
        value: { foot: heightsMm(feet), ...(pieces.every((p) => p.foot) ? {} : { off_the_ground: e / MM }) },
        provenance: "derived",
        rule: "fence-on-ground",
      });
    node(
      "fence",
      f.id,
      i,
      pieces.map((p) =>
        p.foot && p.foot[0] !== p.foot[1]
          ? leaning(p.poly, p.foot, p.z[0] * MM, p.z[1] * MM)
          : prism(p.poly, (p.foot?.[0] ?? e) + p.z[0] * MM, (p.foot?.[0] ?? e) + p.z[1] * MM),
      ),
      { style: f.style, colour: fenceColour(f.style), height_mm: height, closed: f.closed },
    );
  });
  // The railing the core draws round a floor void (its `rail` sides or edges, card RM9.134): the
  // balcony's railing on the hole's side of each railed edge, as the plan draws it, its foot on the
  // floor finish's level, so its height is over the finished floor.
  (lv.voidRails ?? []).forEach((v, i) => {
    const foot = e + FLOOR_FINISH_MM * MM;
    // Where a stair's own solids (its balustrade, newels, stringers or treads, climbing through the
    // void from the storey below) stand in the room an edge's railing would take, that stretch is
    // left to the stair: the railing leaves out its posts, balusters and lower rail there, its post
    // runs ending clear of the stair, and keeps its top rail unless a solid stands in the top rail's
    // own room (ledgered per stretch).
    const trimmed: Assumption[] = [];
    // This edge's stretch rows, by stair, so the top rail's query can say whether it was kept.
    let rows: Array<{
      stair: string;
      from: number;
      to: number;
      value: Record<string, unknown>;
      broken: Array<{ from_mm: number; to_mm: number }>;
    }> = [];
    const gapsOf = (band: VoidRailBand): Array<[number, number]> => {
      const len = Math.hypot(band.b[0] - band.a[0], band.b[1] - band.a[1]);
      const u: Pt = [(band.b[0] - band.a[0]) / len, (band.b[1] - band.a[1]) / len];
      // The band's corners on the plan (the edge is horizontal or vertical): its box, shrunk by
      // RAIL_CLEAR so a solid that only touches it (a top tread at the floor finish) is not in it.
      const corner = (t: number, w: number): Pt => [
        band.a[0] + u[0] * t - band.n[0] * w,
        band.a[1] + u[1] * t - band.n[1] * w,
      ];
      const cs = [corner(band.along[0], band.inward[0]), corner(band.along[1], band.inward[1])];
      const lo: [number, number, number] = [
        Math.min(cs[0]![0], cs[1]![0]) + RAIL_CLEAR_UM,
        foot + band.height[0] * MM + RAIL_CLEAR_UM,
        Math.min(cs[0]![1], cs[1]![1]) + RAIL_CLEAR_UM,
      ];
      const hi: [number, number, number] = [
        Math.max(cs[0]![0], cs[1]![0]) - RAIL_CLEAR_UM,
        foot + band.height[1] * MM - RAIL_CLEAR_UM,
        Math.max(cs[0]![1], cs[1]![1]) - RAIL_CLEAR_UM,
      ];
      // Along the edge: plan x (mesh axis 0) or plan y (mesh axis 2).
      const axis = u[0] !== 0 ? 0 : 2;
      const dir = axis === 0 ? u[0] : u[1];
      const origin = axis === 0 ? band.a[0] : band.a[1];
      const gaps: Array<[number, number]> = [];
      if (!band.top) rows = [];
      for (const g of guards) {
        // A stair whose box misses the band's misses it; the exact clip decides the rest.
        if ([0, 1, 2].some((k) => g.hi[k]! < lo[k]! || g.lo[k]! > hi[k]!)) continue;
        const hits = g.shells.flatMap((sh) => {
          const x = extentInBox(sh, lo, hi, axis);
          return x ? [[(x[0] - origin) * dir, (x[1] - origin) * dir].sort((p, q) => p - q) as [number, number]] : [];
        });
        // One row per stretch this stair takes (its hits joined where they meet).
        hits.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        const stretches: Array<[number, number]> = [];
        for (const [h0, h1] of hits) {
          const last = stretches[stretches.length - 1];
          if (last && h0 <= last[1]) last[1] = Math.max(last[1], h1);
          else stretches.push([h0, h1]);
        }
        for (const [from, to] of stretches) {
          gaps.push([from, to]);
          // Along the edge from its first point; past a corner it runs below 0 or beyond the edge.
          const span = { from_mm: Math.round(from) / MM, to_mm: Math.round(to) / MM };
          if (band.top) {
            // The top rail is broken over this stretch: say so on each of the stair's stretch rows
            // it falls in.
            for (const r of rows)
              if (r.stair === g.id && from < r.to && to > r.from) {
                r.value.top_rail = "broken";
                r.broken.push(span);
                r.value.top_rail_broken = r.broken;
              }
            continue;
          }
          const value: Record<string, unknown> = {
            stair: g.id,
            ...span,
            omitted: "posts, balusters and lower rail",
            top_rail: "kept",
          };
          rows.push({ stair: g.id, from, to, value, broken: [] });
          trimmed.push({
            kind: "void",
            id: v.id,
            field: `rail_trimmed(${band.edge})`,
            value,
            provenance: "derived",
            rule: "void-rail-trimmed-at-stair",
          });
        }
      }
      return gaps;
    };
    const pieces = voidRailPieces(v.ring, v.edges, BALCONY_RAIL_PROFILE, BALCONY_RAIL_HEIGHT_MM, gapsOf);
    pushAll(ledger, trimmed);
    if (pieces.length === 0) return;
    if (!defaulted.has("void:rail")) {
      defaulted.add("void:rail");
      ledger.push(
        {
          kind: "void",
          field: "rail_height_mm",
          value: BALCONY_RAIL_HEIGHT_MM,
          provenance: "default",
          rule: "void-rail-height-default",
        },
        {
          kind: "void",
          field: "rail_profile",
          value: {
            post_mm: BALCONY_RAIL_PROFILE.post,
            post_pitch_mm: CORE_RAIL_PITCH_MM,
            rails_mm: BALCONY_RAIL_PROFILE.rails.map((r) => [...r]),
            ...(BALCONY_RAIL_PROFILE.pickets ? { pickets_mm: [...BALCONY_RAIL_PROFILE.pickets] } : {}),
          },
          provenance: "default",
          rule: "void-rail-profile-default",
        },
        {
          kind: "void",
          field: "rail_colour",
          value: BALCONY_RAIL_PALETTE.srgb,
          provenance: "default",
          rule: "void-rail-colour-default",
        },
      );
    }
    // A fence-kind node (edgeless, raised with the walls, as a balcony's railing is), keyed to its void.
    node(
      "fence",
      v.id,
      i,
      pieces.map((p) => prism(p.poly, foot + p.z[0] * MM, foot + p.z[1] * MM)),
      {
        style: "void",
        colour: BALCONY_RAIL_PALETTE.srgb,
        height_mm: BALCONY_RAIL_HEIGHT_MM,
        edges: v.edges.join(" "),
      },
      "rail",
    );
  });
  return out;
}

/**
 * A Scene3D → its Mesh3D: deterministic, nodes in canonical (level, kind, id, part) order. `opts`
 * left out (or `doors: "closed"`) is the default build, byte for byte.
 */
export function buildMesh(scene: Scene3D, opts: MeshOptions = {}): Mesh3D {
  return build(scene, opts);
}

/** A Mesh3D, the same bytes as `buildMesh`'s, with the prisms it is built of (card DS13). */
export interface CollectedMesh {
  mesh: Mesh3D;
  solids: Solid[];
  leftOut: LeftOut[];
  /** One entry a sloped roof with something under it. */
  roofStops: RoofStop[];
  /** How far (µm) the openings that went to the ground did, by `id(L<level>)` (card RM9.557). */
  down?: ReadonlyMap<string, number>;
  /**
   * Present where a pitched roof is built (card RM9.452): the same solids as the mesh has them, the roofs themselves
   * and every wall and post up to its roof, in place of `solids`' one height under each.
   */
  sloped?: Standing;
  /**
   * Present where {@link sloped} leaves out what this has (card RM9.453): the sides of a dormer, the sloping edge of a
   * slab under a roof, a roof window's frame and pane.
   */
  detailed?: Standing;
}
/** `buildMesh`, keeping every vertical prism as it is extruded (`solids.ts`): what a section reads. */
export function collectMesh(scene: Scene3D, opts: MeshOptions = {}): CollectedMesh {
  const sink = new SolidSink();
  const mesh = build(scene, opts, sink);
  const sloped = sink.withRoofs();
  return {
    mesh,
    solids: sink.solids,
    leftOut: sink.leftOut,
    roofStops: sink.roofStops,
    ...(sink.down.size > 0 ? { down: sink.down } : {}),
    ...(sloped ? { sloped: sloped.standing } : {}),
    ...(sloped?.detailed ? { detailed: sloped.detailed } : {}),
  };
}

/** What a wall is to a flat roof's height, asked of `cuts`; `undefined` where it does not reach to tell. */
function chimneyKind(w: Wall, lv: Level, cuts: RoofCuts): ChimneyKind | undefined {
  const before = cuts.refused;
  const stack = flue(w, lv, cuts);
  const kind = stack ? (stack.house ? "on the house" : "free") : annexe(w, lv, cuts).no_chimney ? "annexe" : "none";
  return cuts.refused > before ? undefined : kind;
}

/**
 * What may lie on the walls of each storey (card RM9.557): the roofs over it and over each storey above, those storeys,
 * and their outdoor surfaces, each at the height it is built at. The flat roof that is assumed is none of them. One
 * allowance for all storeys, and each flat roof is measured once.
 */
function loadsOver(levels: readonly Level[], cuts: SlabCuts): (i: number) => Loads {
  const flats = new RoofCuts();
  const bottoms = new Map<Roof, number>();
  /** A flat roof's underside on the levels' z. */
  const underside = (lv: Level, r: Roof): number => {
    const known = bottoms.get(r);
    if (known !== undefined) return known;
    const z = lv.elevation + flatHeight(lv, r, (w) => chimneyKind(w, lv, flats), flats).z;
    bottoms.set(r, z);
    return z;
  };
  /** The roofs over a storey, and the pitched ones as one, as the storey's walls are built under them. */
  const over = levels.map((lv) => roofsOver(lv, levels));
  const paid = (roofs: readonly Overhead[], w: Wall): boolean =>
    cuts.charge(
      roofs.reduce((n, r) => (r.planes ?? []).reduce((m, p) => m + p.ring.length, n), 0) *
        w.footprint.reduce((n, p) => n + p.outer.length, 0),
    );
  return (i) => {
    const own = levels[i] as Level;
    const e = own.elevation;
    const field = roofField(over[i] as Overhead[]);
    const loads = levels.slice(i).flatMap((lv, k): Load[] => {
      const up = lv.elevation - e;
      const roofs = (over[i + k] as Overhead[]).map((r): Load => {
        const plan = [{ outer: r.ring }];
        if (!r.planes) return { plan, any: true, reached: (_, top) => top >= underside(lv, r) - e - FLAT_REACH_UM };
        let single: ReturnType<typeof roofField>;
        return {
          plan,
          reached: (w, top) => {
            // Under a roof of its own storey a wall with no height of its own goes up to it.
            if (k === 0 && !w.heightAuthored) return true;
            if (!paid([r], w)) return undefined;
            single ??= roofField([r]);
            const under = single?.underside(w.footprint);
            return under !== undefined && up + under.low <= top;
          },
        };
      });
      if (k === 0) return roofs;
      const bottom = slabBottom(lv, levels[i + k - 1]) - e;
      const reached = (_: Wall, top: number): boolean => top >= bottom;
      return [
        ...roofs,
        { plan: lv.footprint.map((outer) => ({ outer })), bottom, reached },
        { plan: lv.floors.map((f) => f.polygon), bottom, reached },
        { plan: lv.outdoor.map(outdoorReach), reached },
      ];
    });
    return {
      loads,
      follows: (w) => {
        if (!field) return false;
        if (w.followsRoof !== undefined) return w.followsRoof;
        if (w.heightAuthored) return false;
        if (!paid(over[i] as Overhead[], w)) return undefined;
        return wallFollows(field, w, w.footprint);
      },
    };
  };
}

/** A wall this much (µm) under a flat roof carries it: two heights rounded apart. */
const FLAT_REACH_UM = 1000;

/**
 * The scene as the mesh lays it, before anything is built: the steps settled, the ground at each storey, and every wall
 * with the top it is built to over its storey's floor (`wall-on-ground.ts`).
 */
function laidOut(given: Scene3D) {
  const settled = settleSteps(given.levels);
  const written = settled.levels === given.levels ? given : { ...given, levels: settled.levels };
  // The scene's `ground-z-*` rows are about a `meta.groundZ` the plan does not write, which the mesh does
  // not read, so they stay with the scene (DS12). A ground it does write is where the outdoor surfaces lie.
  const { groundLevels, groundZ } = written.meta;
  const declared = groundLevels && groundZ !== undefined ? groundZ : undefined;
  const footOf = (i: number): number => slabBottom(written.levels[i] as Level, written.levels[i - 1]);
  const flatAt = (i: number): number | undefined =>
    declared !== undefined && groundLevels?.includes((written.levels[i] as Level).level) ? declared : undefined;
  const { terrain } = written.meta;
  const tol = written.meta.params?.curveTolMm;
  const curveTol = typeof tol === "number" && Number.isFinite(tol) && tol > 0 ? tol : undefined;
  /** The garden's walls (card RM9.557), and the house without them where a storey is at another height than the ground. */
  const garden = new SlabCuts(curveTol);
  const gardenRows: Assumption[] = [];
  const free = written.levels.map((lv) => {
    if (!lv.house && !lv.outdoor.some((o) => EARTH_SURFACES.has(o.surface))) return new Set<Wall>();
    const unread: Wall[] = [];
    const found = freeWalls(lv, garden, unread);
    if (unread.length > 0)
      gardenRows.push({
        kind: "wall",
        field: `round_no_room(L${lv.level})`,
        value: { unread: unread.length, why: "taken as the house's: reading them takes more than the allowance" },
        provenance: "default",
        rule: "wall-on-ground",
      });
    return found;
  });
  const off = written.levels.map((lv, i) => offRooms(lv, free[i] as Set<Wall>, garden, gardenRows));
  const houses = (onLand: boolean): Level[] =>
    written.levels.map((lv, i) => {
      const z = flatAt(i);
      return (z !== undefined && z !== lv.elevation) || (onLand && terrain?.levels.includes(lv.level))
        ? houseLevel(lv, free[i] as Set<Wall>)
        : lv;
    });
  const laidLand = terrain && layTerrain(terrain, houses(true), footOf, flatAt, new SlabCuts(curveTol), off);
  const land = laidLand && "field" in laidLand ? laidLand : undefined;
  const scene = free.some((s) => s.size > 0) ? { ...written, levels: houses(land !== undefined) } : written;
  /** Past the terrain's allowance the walls round no room stay on the slab after all. */
  const wholeSlabs = scene.levels.flatMap((lv) => (lv.house && !(lv as LaidLevel).garden ? [lv.level] : []));
  const grounds =
    land?.grounds ??
    scene.levels.map((lv, i) => storeyGround(lv, scene.levels.slice(0, i), flatAt(i), undefined, curveTol, off[i]));
  const overFloor = openOverFloor(scene.levels, grounds);
  // Only a plan with steps that have a height asks where they stand.
  const place = scene.levels.some((lv) => lv.outdoor.some((o) => solidSteps(o)))
    ? new StepsPlace(scene.levels, undefined, off)
    : undefined;
  const overSteps = place?.open(grounds) ?? [];
  const loads = loadsOver(scene.levels, garden);
  const moves = scene.levels.map((lv, i): Map<Wall, WallMove> => {
    const ground = grounds[i];
    if (!ground || !(lv as LaidLevel).garden) return new Map();
    const field = land && terrain?.levels.includes(lv.level) ? land.field : undefined;
    return wallMoves(lv, free[i] as Set<Wall>, ground, field, loads(i), garden, gardenRows);
  });
  const laid = scene.levels.map((lv, i) => laidWalls(lv, moves[i] as Map<Wall, WallMove>));
  return {
    scene: moves.some((m) => m.size > 0) ? { ...scene, levels: laid.map(([lv]) => lv) } : scene,
    /** By the walls of `scene`, and by those the plan writes. */
    moves: laid.map(([, by]) => by),
    written: moves,
    settled,
    declared,
    terrain,
    curveTol,
    laidLand,
    land,
    wholeSlabs,
    grounds,
    overFloor,
    overSteps,
    place,
    off,
    gardenRows,
  };
}

/**
 * The walls that went to the ground with their tops, each with where it ends over its storey's floor: what a roof plan
 * reads. As in every sheet, the ground is the flat one: none draws the terrain (`ground-z-terrain-not-read`).
 */
export function movedTops(scene: Scene3D): ReadonlyMap<Wall, number> {
  if (!scene.levels.some((lv) => lv.house)) return new Map();
  const { terrain: _, ...meta } = scene.meta;
  return new Map(
    laidOut({ ...scene, meta }).written.flatMap((m) => [...m].map(([w, { wall }]) => [w, wall.height] as const)),
  );
}

function build(given: Scene3D, opts: MeshOptions, sink?: SolidSink): Mesh3D {
  const boxed = pastParts(given);
  const {
    scene,
    moves,
    settled,
    declared,
    terrain,
    curveTol,
    laidLand,
    land,
    wholeSlabs,
    grounds,
    overFloor,
    overSteps,
    place,
    off,
    gardenRows,
  } = laidOut(given);
  const doors = opts.doors ?? "closed";
  // The pose is chosen here, so a `plan` build restates the scene's `door-pose-closed` entry.
  const asked: Assumption = {
    kind: "door",
    field: "pose",
    value: "plan",
    provenance: "user-param",
    rule: "door-pose-plan",
  };
  const onGround: GroundSurfaces | undefined =
    declared === undefined && !land ? undefined : { z: declared, field: land?.field, laid: [] };
  /** The lowest ground at the building, which a slab may hang over. */
  const lowest = (land && terrain?.walls?.[0]) ?? declared;
  /** The plan gives no ground: the viewer's plane goes down to where the lowest storey's steps end. */
  const stepsTo = declared === undefined && !land && scene.levels[0] ? lowestFoot(scene.levels[0]) : undefined;
  const opened = declared === undefined ? undefined : openedFlights(scene.levels, declared);
  const rows = scene.meta.assumptions.filter((a) => !GROUND_Z_RULES.has(a.rule));
  const pitched = scene.levels.some((l) => l.roofs.some((r) => r.planes));
  const last = scene.levels[scene.levels.length - 1];
  const besideRows: Assumption[] = [];
  // The storeys below as the plan writes them, a garden's walls in their outline: what of a void ends in a walled
  // garden is the same wherever the ground is (cards RM9.557, RM9.578).
  const flatRoof =
    last && flatRoofPlan(underAssumedRoof(last), roofsOver(last, scene.levels), besideRows, given.levels.slice(0, -1));
  const flat = scene.levels.some((l) => l.roofs.some((r) => !r.planes)) || flatRoof !== undefined;
  const ledger: Assumption[] = [
    ...(doors === "closed" ? rows : rows.map((a) => (a.rule === "door-pose-closed" ? asked : a))),
    // The default slab, while a storey lays it: a storey that writes its `slab` lays the author's
    // (card RM6.1b), a stated fact and so not ledgered.
    ...(scene.levels.some((l) => l.slab === undefined)
      ? [
          {
            kind: "slab",
            field: "thickness_mm",
            value: SLAB_MM,
            provenance: "default" as const,
            rule: "slab-default-200",
          },
        ]
      : []),
    { kind: "floor", field: "finish_mm", value: FLOOR_FINISH_MM, provenance: "default", rule: "floor-finish-5" },
    {
      kind: "window",
      field: "frame_mm",
      value: [FRAME_WIDTH_MM, FRAME_DEPTH_MM],
      provenance: "default",
      rule: "window-frame-40x60",
    },
    { kind: "door", field: "leaf_mm", value: LEAF_MM, provenance: "default", rule: "door-leaf-40" },
    // The flat roof's thickness, unless every roof the mesh builds is a pitched one (card RM9.77).
    ...(pitched && !flat
      ? []
      : [
          {
            kind: "roof",
            field: "thickness_mm",
            value: ROOF_MM,
            provenance: "default" as const,
            rule: "roof-flat-150",
          },
        ]),
    ...(opts.roofShown
      ? [
          {
            kind: "roof",
            field: "view",
            value: "shown",
            provenance: "user-param" as const,
            rule: ROOF_VIEW_SHOWN_RULE,
          },
        ]
      : []),
    ...(pitched
      ? [
          {
            kind: "roof",
            field: "pitched_thickness_mm",
            value: { vertical: ROOF_BUILDUP_MM },
            provenance: "default" as const,
            rule: "roof-pitched-buildup-default",
          },
          {
            kind: "roof",
            field: "edge_board_mm",
            value: { thickness: ROOF_BOARD_MM, depth: ROOF_BUILDUP_MM },
            provenance: "default" as const,
            rule: "roof-edge-board-default",
          },
        ]
      : []),
    // Card RM8.3 builds outdoor surfaces and fences (it replaced the two `m1-omits-outdoor-fences`
    // rows here; their defaults are ledgered per kind and style where they are built). The ground
    // plane the viewer draws round the building is in no node, so it is said here, in every Mesh3D.
    {
      kind: "ground",
      field: "plane",
      value: {
        drawn: land && declared === undefined ? "none: the terrain is the ground" : "viewer only",
        level: scene.levels[0]?.level ?? 0,
        margin_mm: GROUND_PLANE.marginMm,
        colour: GROUND_PLANE.light,
        colour_dark: GROUND_PLANE.dark,
        ...(declared !== undefined ? { z_mm: declared / MM } : {}),
        ...(stepsTo !== undefined ? { steps_foot_mm: stepsTo / MM } : {}),
      },
      provenance: "default",
      rule: "ground-plane-viewer-only",
    },
    ...(boxed ? [boxed] : []),
    ...settled.ledger,
    ...besideRows,
    ...overFloor,
    ...overSteps,
    ...(opened?.ledger ?? []),
    ...(laidLand?.ledger ?? []),
    ...gardenRows,
    // A house with no cellar over a lower ground: the gap is left, as an elevation leaves it.
    ...(lowest === undefined
      ? []
      : hanging(
          scene.levels,
          (lv, i) => (lv.footprint.length || lv.floors.length ? slabBottom(lv, scene.levels[i - 1]) : undefined),
          lowest,
        ).map(
          ({ level, gap }): Assumption => ({
            kind: "slab",
            id: "slab",
            field: `ground_gap_mm(L${level.level})`,
            value: gap / MM,
            provenance: "default",
            rule: "slab-over-ground-gap",
          }),
        )),
  ];
  const defaulted = new Set<string>();
  // Every stair built so far (the storeys are built lowest first), its solids: what a void's railing
  // on this storey or one above must stand clear of (card RM9.134).
  const guards: Guard[] = [];
  const top = scene.levels.length - 1;
  const chimneys = new Chimneys(curveTol);
  // Each storey's slab is asked for by the storey below too, which stops its walls at it.
  const slabCuts = new ThresholdCuts();
  const outdoorCuts = new SlabCuts(curveTol);
  const slabs = scene.levels.map((lv, i) => {
    let laid: LaidSlab | undefined;
    return () => (laid ??= laidSlab(scene.levels, i, roofsOver(lv, scene.levels), slabCuts, outdoorCuts));
  });
  const nodes = scene.levels.flatMap((lv, i) => {
    const over = roofsOver(lv, scene.levels);
    // A roof of a storey below that is this storey's too (card RM9.77): built once, on its own storey, and
    // read here as the core carries it, how far it is lowered and over which box.
    for (const c of lv.carried ?? [])
      ledger.push({
        kind: "roof",
        id: scene.levels.find((l) => l.level === c.level)?.roofs[c.roof]?.id ?? `L${c.level}`,
        field: `over(L${lv.level})`,
        value: { level: c.level, drop_mm: c.drop / MM, box_mm: c.box.map((v) => v / MM) },
        provenance: "derived",
        rule: "roof-over-storey-above",
      });
    sink?.storey(lv, over);
    const made = levelNodes(
      lv,
      ledger,
      defaulted,
      i === top ? flatRoof : undefined,
      doors,
      chimneys,
      scene.levels,
      slabs,
      i,
      guards,
      sink,
      over,
      grounds[i],
      onGround,
      place,
      moves,
      off[i],
      boxed !== undefined,
    );
    sink?.endStorey(lv, over);
    return made;
  });
  if (land?.node) {
    const { level, key } = land.node;
    const terrain = { ...land.node, key: `L${BigInt(level)}${key.slice(key.indexOf("/"))}` };
    nodes.push(terrain);
    sink?.node(terrain);
  }
  if (chimneys.size) openRoofs(scene, nodes, chimneys, ledger, sink);
  nodes.sort(
    (a, b) => a.level - b.level || byText(a.kind, b.kind) || byText(a.id, b.id) || byText(a.part ?? "", b.part ?? ""),
  );
  // A failed cut or the last sliver can leave no assumed slab to give a thickness.
  if (pitched && flat && !nodes.some((n) => n.kind === "roof" && n.extras.form === "flat")) {
    const row = ledger.findIndex((a) => a.rule === "roof-flat-150");
    if (row >= 0) ledger.splice(row, 1);
  }
  const ground =
    declared === undefined
      ? land
        ? { ground: { z: land.field.lowest, area: { positions: [], indices: [] } } }
        : {}
      : {
          ground: declaredPlane(
            nodes,
            declared,
            [
              ...dugUnder(scene.levels, declared, (i) => grounds[i]),
              ...(opened?.plans ?? []),
              ...(land?.outline ?? []),
            ],
            land && capsOf,
          ),
        };
  // An empty area is not drawn, and a house over no ground looks like one without a `ground` (card RM9.471).
  if (declared !== undefined && ground.ground?.area?.indices.length === 0)
    ledger.push({
      kind: "site",
      field: "ground_plane",
      value: "not drawn: it could not be opened over what is below the ground",
      provenance: "derived",
      rule: "ground-plane-cut-unresolved",
    });
  // Asked for, but the plan builds no roof: nothing is shown, so nothing is ledgered as shown.
  const assumptions = nodes.some((n) => n.kind === "roof")
    ? ledger
    : ledger.filter((a) => a.rule !== ROOF_VIEW_SHOWN_RULE);
  return {
    version: 0,
    kind: "mesh3d",
    name: scene.meta.name,
    assumptions,
    ...ground,
    nodes,
    ...(slabCuts.blocked ? { blockedLandings: slabCuts.blocked } : {}),
    ...(wholeSlabs.length > 0 ? { wholeSlabs } : {}),
  };
}
