/**
 * The shapes `describe()` returns: {@link SceneSummary}, the one storey's {@link LevelSummary},
 * and every row and fact block they are built from (moved verbatim from `src/describe.ts`,
 * which re-exports each one, so the public types are unchanged).
 *
 * Invariant: type-only. Nothing here has a runtime value, so importing it adds no edge to the
 * runtime import graph. It holds no code, so it charges nothing to the step meter.
 */

import type { DerivedWallRow, RoomPlacement, OpeningPlacement, FurniturePlacement } from "../ir.js";
import type {
  CompassWord,
  FenceStyle,
  OutdoorKind,
  Point,
  RailSide,
  RouteKind,
  SectionKind,
  VerticalDir,
} from "../ast.js";
import type { GrossAreaReason } from "../analyze/gross-area.js";
import type { DoorKind, DoorLift, WallStatus, WindowKind } from "../grammar/tokens.js";
import type { Diagnostic } from "../diagnostics.js";
import type { AccessGraph, BBox } from "../analyze.js";
import type { PaperOrientation, PaperSize } from "../sheet.js";
import type { CirculationModel } from "../analyze/circulation.js";
import type { EgressFacts } from "../analyze/egress.js";
import type { ElementSources } from "../analyze/element-sources.js";
import type { SymmetryFacts } from "../analyze/symmetry.js";
import type { SyntaxFacts } from "../analyze/syntax.js";
import type { DependsFacts } from "../analyze/depends.js";
import type { ProvenanceFacts } from "../analyze/placement-written.js";
import type { OutdoorScheduleRow, ScheduleRow } from "../sheet-tables.js";
import type { FixtureScheduleRow } from "../fixture-schedule.js";
import type { SiteFacts, SiteLotFacts } from "../site.js";
import type { StairTurn, VerticalKind } from "../vertical.js";
import type { VerticalConnection } from "../vertical-links.js";
import type { RectEdge } from "../fixture-orientation.js";
import type { KeepSummary } from "../keep.js";
import type { ClearanceFacts } from "../lint/clearance-facts.js";
import type { QuantityFacts } from "../analyze/quantities.js";
import type { StairStepFact } from "../lint/stair-step-facts.js";
import type { HeadroomFacts } from "../analyze/headroom.js";
import type { WoflvFacts } from "../analyze/woflv.js";
import type { WallPointJson } from "../plan-json/types.js";

export interface RoomSummary {
  id: string;
  label?: string;
  /** Declared or inferred function(s) of the room (e.g. `["living","kitchen"]`). */
  uses: string[];
  /** Canonical RPLAN-style room category derived from {@link uses}. */
  room_type: string;
  /**
   * Floor area in square metres, rounded to 2 decimals — measured on the room's own shape,
   * which is drawn on wall CENTRELINES, so it runs to the middle of every wall round it.
   */
  area_m2: number;
  /**
   * NET internal area in square metres, rounded to 2 decimals: the room's shape less every
   * part of it a wall's solid covers (each wall's band as drawn, before openings: its
   * faces, caps, mitres and arcs). A wall on the edge takes half of itself out of the room;
   * a wall standing on the floor takes what it stands on. Always `<= area_m2`; equal to it
   * when no wall touches the room. Computed exactly in closed form, or OMITTED (absent)
   * when it cannot be — and then {@link totals}`.net_floor_area_m2` is absent too. The rule:
   * `docs/adr/0027-net-internal-area.md`. Appended beside {@link area_m2}, which is unchanged.
   */
  net_area_m2?: number;
  bbox: BBox;
  /**
   * The room's FLOOR as a closed ring: a rectangle's four corners clockwise from
   * top-left, or — for a `room polygon` — its authored vertices in source order.
   * This, not `bbox`, is the room's actual shape; `bbox` is the vertex extent.
   */
  floor_polygon: { x: number; y: number }[];
  /**
   * A CIRCULAR room's exact centre + radius, present only for `room … circle`.
   * Such a room reports this INSTEAD of a 48-vertex ring: the tessellation is an
   * implementation detail of the grid layer, so `floor_polygon` is `[]` here and
   * `area_m2` is the exact πR². Append-only, like the rest of the summary.
   */
  floor_circle?: { cx: number; cy: number; r: number };
  /**
   * A `room polygon` ring's CURVED edges (`arc` in the ring), present only when it has one:
   * each from one vertex of `floor_polygon` to the next (the last back to the first), about
   * `center` at radius `r`, `sweep` its signed angle in radians (`+` clockwise on the sheet).
   * `floor_polygon` stays the authored vertices, so no fact here is a chord, and `area_m2`
   * is exact (each arc's circular segment, in closed form). Append-only.
   */
  floor_arcs?: FloorArcSummary[];
  /** Ids of rooms sharing a positive length of boundary with this one within the adjacency tolerance. */
  adjacent: string[];
  /**
   * Present only when {@link adjacent} was not measured. `budget` means the storey's step budget
   * ran short, `plan-budget` the total for adjacency across storeys, lowest first. In either case
   * `adjacent` is `[]` and says nothing. Each storey keeps its finished lists in element order.
   */
  adjacent_omitted?: "budget" | "plan-budget";
  /** The `place`d instance this room was drawn inside; absent at plan level. */
  instance?: string;
  /** The component {@link RoomSummary.instance} was made from. */
  component?: string;
}

/** One curved edge of a room's floor ring ({@link RoomSummary.floor_arcs}). */
export interface FloorArcSummary {
  from: { x: number; y: number };
  to: { x: number; y: number };
  center: { x: number; y: number };
  r: number;
  /** Signed swept angle in radians: `+` clockwise on the sheet, `−` counter-clockwise. */
  sweep: number;
}

export interface DoorSummary {
  id: string;
  /** The `place`d instance this door was drawn inside; absent at plan level. */
  instance?: string;
  /**
   * The one or two spaces this door connects, probed one wall thickness either side of
   * the host centreline. Find the edge in this storey's `access.edges` by `doorId` or
   * either id in `leaves`. At index 0, `"exterior"` denotes outside if the edge
   * has `exterior: true`, `onto` (water) or `closedGround`. The last two have a blank
   * outside end on the edge itself. Every other `"exterior"` is a room id.
   */
  between: string[];
  /** Every room the door's clear span covers on one face of its host wall, when that is
   *  more than one — a partition runs into the doorway. Absent otherwise
   *  (`AccessEdge.straddles`). */
  straddles?: string[];
  width: number;
  /** One leaf's own width in mm, present only on a door that writes `leaf`; `width` is then the hole alone. */
  leaf?: number;
  /** What the door leaves to walk through in mm, as written (`clear opening`), with both leaves open on a `double` door
   *  (`access` has one leaf's).
   *  Absent otherwise: `access` then has the estimate alone. */
  clear_opening?: number;
  /**
   * How a relational opening was placed, as written (ADR 0028 §5): `between a and b at 800
   * from end`, `on r.top`. Never the internal name of a derived host. Present only on a
   * relational opening, so every other payload is byte-identical.
   */
  relation?: string;
  /**
   * The door's kind — emitted **only when it is not the default `hinged`**,
   * so every payload written before kinds existed is byte-identical.
   *
   * It is here because a kind is a SEMANTIC fact, not a drawing one: it decides
   * whether a swing arc exists at all (so which clearance rules can fire), and an
   * agent that has just authored a pocket door has no other way to verify it did.
   * `slide` and `open` are deliberately NOT here — the first is a drafting handedness
   * and the second is purely how far the panel is drawn.
   */
  kind?: DoorKind;
  /**
   * `"both"` on a `barn` or `pocket` door written `slide both` (card RM9.144): two leaves of
   * `width/2`, one parking past each jamb; and on a `glazed_sliding` one: four panels,
   * the middle two sliding over the outer two. Absent otherwise — a one-leaf `slide left|right` is a
   * drafting handedness and stays out, as above; `width` is still the one doorway.
   */
  slide?: "both";
  /**
   * Where a `garage` door's panel goes when it opens, present only on a door that writes `lift`.
   * `rises_mm` is how far it goes up the wall above the head (absent on a `vertical` one with no `head` written:
   * the default is no figure of the door's) and `overhead_depth_mm` how far it
   * reaches into the room at that height: the panel alone, with no allowance for track or springs.
   * `clear_depth_mm` runs from the inner wall face to the nearest wall face opposite, the least over
   * the door's width; absent when no wall stands there, and `clear_depth_omitted` instead when the
   * plan has too many `lift` doors and walls to measure (`MAX_CLEAR_DEPTH_READS`).
   *
   * `headroom_mm` runs from the head to the lowest point of what is above, over the whole area the panel takes
   * (`lift vertical`: the line of the wall face); negative where that is below the head. `headroom_to` says what it
   * was measured to: a declared lining (`ceiling`), a pitched roof's outer face (`roof`), the storey's clear height
   * (`clear`) or the wall's written height (`wall`). `unlined`: some of the area has no lining declared under its roof, so the figure
   * is an upper limit. `headroom_omitted` stands instead of the figure: `no-height` (the plan writes none for what is above,
   * the slab above leaves no clear height, or the door writes no `head`), `partly-covered` (only part of the area is under a declared roof whose height can be read) or
   * `budget` (too many `lift` doors and roofs to measure).
   */
  lift?: {
    kind: DoorLift;
    rises_mm?: number;
    overhead_depth_mm: number;
    clear_depth_mm?: number;
    clear_depth_omitted?: "budget";
    headroom_mm?: number;
    headroom_to?: "ceiling" | "roof" | "clear" | "wall";
    unlined?: true;
    headroom_omitted?: "no-height" | "partly-covered" | "budget";
  };
  /**
   * The landing of a turning stair the door stands on (`on <stair>.landing [<n>]`, card RM9.478):
   * the stair's id and the landing's number, counted from 1 as a person climbs. Absent on a door
   * that stands on the floor.
   */
  on?: { stair: string; landing: number };
  /** The threshold above this storey's floor, in mm at 0.001 mm. Present with {@link on}, under the
   *  same gate as {@link head}; every other door's sill is the floor. */
  sill?: number;
  /**
   * Top of the doorway above this storey's floor, in mm (the vertical datum).
   *
   * Present **only when the plan authored a height clause somewhere** — see
   * {@link SceneSummary.heights}.
   */
  head?: number;
  /** The level of the threshold, in mm at 0.001 mm: the `level_mm` of the landing it stands on, as
   *  `describe --facts stairs` gives it. Present with {@link sill}. */
  level?: number;
  /**
   * Where a `between` door landed: the centre of its span on its host wall's centreline, in plan
   * mm, the point `door at (x,y)` would name. Read off the resolved position, so it answers what
   * `from start` counted from (the shared run, not the room). Present only on a door placed
   * `between`, whose position cannot be read off one room's edge, so every other row is byte-identical.
   */
  centreline_at?: Point;
}

export interface WindowSummary {
  id: string;
  /** The `place`d instance this window was drawn inside; absent at plan level. */
  instance?: string;
  /** The room this window serves, or `null` if it sits on no room edge. */
  room: string | null;
  /** Present when reading which rooms the storey's windows serve stopped: `budget` for the storey,
   *  `plan-budget` across storeys. Every window there then has `room: null`, and its `facing` is read
   *  from its wall alone. */
  room_omitted?: "budget" | "plan-budget";
  width: number;
  /**
   * How a relational opening was placed, as written (ADR 0028 §5): `between a and b at 800
   * from end`, `on r.top`. Never the internal name of a derived host. Present only on a
   * relational opening, so every other payload is byte-identical.
   */
  relation?: string;
  /** The window on the other wall of a corner, on a window placed `at corner`. Each row keeps its
   *  own wall, `width` and `facing`: a window faces one way. */
  corner_with?: string;
  /**
   * The window's kind, emitted **only when one was written**, so a kind-free window's row is
   * byte-identical. A semantic fact, like a door's: it says whether the window opens and how. The
   * hinge side is not here, as a door's is not: it is a drafting handedness.
   */
  kind?: WindowKind;
  /**
   * **True compass** direction the window's wall faces (the outward normal of its host
   * wall segment), read against the plan's declared `north`.
   *
   * It is computed in two steps. First the PAGE-relative direction: ArchLang geometry is
   * rectilinear and +y is DOWN, so a window on a room's TOP edge points at the top of the
   * page, its bottom edge at the bottom, and so on — when the window has a rectangular
   * host {@link WindowSummary.room} that is whichever of the room's four edges it sits
   * closest to, and otherwise it is the outward face of the host wall segment, found by
   * probing one wall thickness from the wall's centreline on each side (on a thick wall also
   * 1 mm past each face) and taking the side with no room
   * on it (see `windowFacingPage`, `src/site.ts`). Second, that direction is turned
   * by the plan's `north` setting (see {@link northQuarterTurns}): under the default
   * `north up` the page's top IS compass north and the two coincide, but under
   * `north right` compass north points at the page's RIGHT edge, so a right-edge window
   * faces `"N"` and a top-edge one faces `"W"`.
   *
   * Always one of the four; pure and deterministic. This is the direction an intent
   * `windows.facing` assertion is checked against. When the two differ, the page-relative
   * answer is still available as {@link WindowSummary.facingPage}.
   */
  facing: "N" | "S" | "E" | "W";
  /**
   * The PAGE-relative direction the window's wall faces — `"N"` = toward the top of the
   * drawing — before the plan's `north` is applied.
   *
   * Present **only** when the declared `north` actually turns the compass answer (i.e.
   * {@link northQuarterTurns} is non-zero), so a plan on the default `north up` — where
   * this would always equal {@link WindowSummary.facing} — has a byte-identical summary
   * to before. Append-only.
   */
  facingPage?: "N" | "S" | "E" | "W";
  /** Bottom of the glazing above this storey's floor, in mm. Present only when
   *  the plan authored a height clause somewhere — see {@link SceneSummary.heights}. */
  sill?: number;
  /** `true` when the window's statement wrote no `sill`, so {@link WindowSummary.sill} is the
   *  language's default and not the plan's word. Absent on a written sill, one equal to the default
   *  or given by a `let` or a component's parameter included, and wherever `sill` is absent. */
  sill_default?: true;
  /** Top of the glazing above this storey's floor, in mm. Same gating as `sill`. */
  head?: number;
  /**
   * Where the window's frame stands in the thickness of its wall, mm. Present only when the statement writes `reveal`
   * or `frame`. `mm` is the distance from the face `from` names (`outside`, `inside` or a room's id) to the near side of the
   * frame, `frame_mm` the frame's depth and `far_mm` what is left behind it: the three add up to the wall's thickness.
   * No `from`: only `frame` is written, and the frame stands in the middle. `frame_default`: no `frame` is written,
   * and the depth is the 60 mm a frame is then taken as.
   */
  reveal?: { from?: string; mm: number; frame_mm: number; far_mm: number; frame_default?: true };
}

export interface OpeningSummary {
  id: string;
  /** The `place`d instance this opening was drawn inside; absent at plan level. */
  instance?: string;
  /** The one or two spaces this cased opening connects. As for {@link DoorSummary.between},
   *  match its id to `access.edges[].doorId` on this storey. Only index 0 can mean outside,
   *  written `"exterior"` when the edge has `exterior: true`, `onto` or `closedGround`.
   *  Otherwise `"exterior"` names a room. */
  between: string[];
  /** As {@link DoorSummary.straddles}: rooms one face of the opening spans, when more than one. */
  straddles?: string[];
  width: number;
  /**
   * How a relational opening was placed, as written (ADR 0028 §5): `between a and b at 800
   * from end`, `on r.top`. Never the internal name of a derived host. Present only on a
   * relational opening, so every other payload is byte-identical.
   */
  relation?: string;
  /** Top of the cased opening above this storey's floor, in mm — by default the
   *  host wall's own height. Present only when the plan authored a height somewhere. */
  head?: number;
  /** As {@link DoorSummary.centreline_at}: only on a cased opening placed `between`. */
  centreline_at?: Point;
}

/**
 * The **vertical datum** of one storey — `describe().heights`.
 *
 * ## Why it is here at all, and why it is gated
 *
 * ArchLang draws a horizontal cut, so heights change nothing in the drawing: a plan with a
 * `height` on every wall renders byte-for-byte identically to the same plan without them.
 * They are FACTS, for the consumers a drawing cannot serve — a 2.5D occupancy slice at a
 * sensor height, a section, an extruded preview — and for an agent that has just authored
 * a 2200 mm parapet and has no other way to confirm it landed.
 *
 * A plan, level or wall `height`, an opening's `sill` or `head`, a `slab`, `clear`,
 * `datum level` or a site's `ground`, `datum` or `terrain` opens this block.
 * Only the first three keywords (`height`, `sill`, `head`) enable opening heights.
 *
 * ## Why the walls are here rather than on a `walls[]` array
 *
 * `describe()` has never reported walls as objects; a room is a space and a wall is the
 * fabric between spaces, and the summary is about spaces. Rather than mint a whole new
 * top-level array to carry one number each, the heights that have nowhere else to live sit
 * here. The opening heights do have somewhere else to live — `doors[]`, `windows[]`,
 * `openings[]` — and are reported there, beside the width they belong with.
 */
export interface WallStatusFacts {
  /** How many walls of the storey have each status (every status listed, zeros included). */
  counts: Record<WallStatus, number>;
  /** Every wall of the storey as drawn, in source order: its id (a derived wall's internal
   *  name), category and status. */
  walls: Array<{ id: string; category: string; status: WallStatus }>;
}

/** One row of {@link SceneSummary.retaining}: a wall's id and the side its marker names. */
export interface RetainingWall {
  id: string;
  side: import("../grammar/tokens.js").RetainingSide;
}

/**
 * One row of {@link HeightFacts.walls}. The ground keys appear only on a plan whose site writes a
 * `terrain` the checks pass (BW15.3), sampled on the wall's centreline (the points as written, or as
 * derived), in mm relative to ±0, each computed exactly and rounded half-to-even to 0.001 mm.
 */
export type WallHeightRow = HeightFacts["walls"][number];

export interface HeightFacts {
  /** This storey's floor-to-floor height in mm: the `level`'s own `height`, else the
   *  plan's, else 3000. What a wall inherits when it declares none. */
  storey_height: number;
  /**
   * This storey's floor above the datum storey's floor, in mm. The datum is the storey the
   * plan's `datum level <n>` names (BW11), else the LOWEST storey — so without a `datum` this is
   * `0` for a single-storey plan and for the lowest storey of any plan, and the storey `datum`
   * names reports `0`, those below it a negative elevation.
   *
   * The sum of the heights of the storeys between, so a 3600 ground floor puts the first
   * floor at 3600 whatever the storeys above it declare. It is NOT `level ×
   * storey_height`, and a consumer that computes it that way will be wrong on exactly the
   * plans that bothered to declare per-storey heights.
   */
  elevation: number;
  /** ±0's absolute elevation in mm, the site's `datum <mm> "<system>"` (BW15.1), the same on every
   *  storey. Present only when written. A label: nothing in the summary is measured from it, and a
   *  storey's absolute floor level is `datum_absolute + elevation`, for the consumer to add. */
  datum_absolute?: number;
  /** The vertical datum {@link datum_absolute} is measured in, as written (`"DHHN2016"`, an EPSG
   *  code). Present exactly when {@link datum_absolute} is. */
  datum_system?: string;
  /** The site's one constant outdoor ground level, `site { … ground <mm> }` (BW11), in mm relative
   *  to the datum storey's floor (up is positive), the same on every storey. Present only when
   *  written; the storey's floor stands `elevation - ground` above the ground. */
  ground?: number;
  /** The storey's own `level … slab <mm>`: the floor construction under its floor, finish
   *  included. The slab and clear-height keys appear only when the plan writes a `slab` or a
   *  `clear` somewhere (MF-D1, RM-D17). */
  slab?: number;
  /** Floor to ceiling, in whole mm: the author's `clear`, else this storey's `height` less the `slab`
   *  of the storey above. Never guessed: absent with {@link clear_height_omitted} instead. */
  clear_height?: number;
  /** Where {@link clear_height} came from. */
  clear_height_source?: "authored" | "derived";
  /** Why a storey of a multi-storey plan has no {@link clear_height}: `top-storey` (no `clear`
   *  written), `no-slab-above`, `default-storey-height` (no `height` written), `slab-above-too-thick`. */
  clear_height_omitted?: import("../datum.js").ClearHeightOmitted;
  /** Every wall on this storey, in source order, with the height it resolved to, and, on a plan whose
   *  site writes a `terrain` (BW15.3), its ground facts: see {@link WallHeightRow}. The row is written
   *  inline because the release-compatibility check (`scripts/compat-check.mjs`) compares a named
   *  type only by its name: inline, it reads the row field by field against the published
   *  `{ id; height }` row, which this one extends with optional fields. */
  walls: {
    id: string;
    height: number;
    /** The ground under each of the wall's distinct run points, in order: a closed wall's first point,
     *  repeated at its start or end, is listed once, so index `i` is the `i`-th point listed, not the
     *  `i`-th written (an interior zero-length edge is still listed twice). Present when the whole
     *  route lies on the terrain. */
    ground_at?: number[];
    /** The highest ground along the whole route: at a point, or where the route crosses a triangle's
     *  edge. Present with `ground_at` on a wall with no curved edge. */
    ground_max?: number;
    /** `max(0, ground_max − elevation)`: the most earth above this storey's floor along the wall.
     *  Present exactly when `ground_max` is. The depth at a listed point is `ground_at[i] − elevation`. */
    embedment?: number;
    /** Why the row reports less: `outside-terrain` (part of the route lies off the terrain; no ground
     *  key at all), `arc` (a curved edge: `ground_at` only) or `interior` (a room on both faces along
     *  the whole wall, and no `retaining` mark: no ground key at all). */
    ground_omitted?: import("../terrain.js").GroundOmitted;
  }[];
  /**
   * Every room of this storey, in source order, when one of them wrote `floor_offset`.
   * `floor_offset` is the signed millimetres relative to the storey floor (0 when omitted);
   * `elevation` is the storey's elevation plus that offset; `clear_height` is the storey's own
   * {@link HeightFacts.clear_height} less the offset, present only where the storey reports one.
   */
  rooms?: {
    id: string;
    floor_offset: number;
    elevation: number;
    clear_height?: number;
  }[];
}

export interface FurnitureSummary {
  /** The resolved vertices of a polygonal footprint in plan coordinates. */
  polygon?: Point[];
  id: string;
  category: string;
  label?: string;
  /** Declared owning room id (`in <roomId>`), if any. */
  room?: string;
  /**
   * The quarter-turn the drawn symbol carries (0/90/180/270), when it is not 0 — either
   * authored (`rotate`), derived from the backing wall, or carried through a `place`d
   * instance's own turn. Absent for an upright symbol.
   */
  rotate?: number;
  /** The `place`d instance this piece was drawn inside; absent at plan level. */
  instance?: string;
  /** The component {@link FurnitureSummary.instance} was made from. */
  component?: string;
  /** `against <room>.<edge>[ offset <mm>]` as written (ADR 0029 §2); present only on that form. */
  relation?: string;
  /** The `facing <id>` target (ADR 0029 §3); the derived turn is {@link FurnitureSummary.rotate}.
   *  Present only when declared. */
  facing?: string;
  /** The declared `clear` depths and the depth measured free (ADR 0029 §4), the smaller side for
   *  `sides`; `left` and `right` are the piece's own. Present only when declared. */
  clear?: {
    front?: ClearFact;
    sides?: ClearFact;
    left?: ClearFact;
    right?: ClearFact;
    /** A zone whose obstacle scan did not finish has no measured depth. */
    front_omitted?: { declared: number; reason: "budget" | "plan-budget" };
    sides_omitted?: { declared: number; reason: "budget" | "plan-budget" };
    left_omitted?: { declared: number; reason: "budget" | "plan-budget" };
    right_omitted?: { declared: number; reason: "budget" | "plan-budget" };
    /** `clear corners`: the rectangle where `front` meets each side written. */
    corners?: { left?: CornerFact; right?: CornerFact };
    /** A corner not in `corners` was not measured. */
    corners_omitted?: { reason: "budget" | "plan-budget" };
  };
  /** The seated side of an island (`seating`): one row today. Present only when written. */
  seating?: SeatingFact[];
  /** With `seating`: the outline of the cabinets under the worktop, short of it by the overhang on the seated side.
   *  The piece's own outline is the worktop's. */
  cabinet?: Point[];
  /** Where the floor of a shower drains (`drain channel`): the middle of the grate, the axis its length runs along, and
   *  its size in mm. Present only when written. */
  drain?: { kind: "channel"; at: Point; along: "x" | "y"; length: number; width: number };
  /** The line the piece is drawn from (`back`), with no point in the middle of a straight run. Present only when written. */
  back?: { points: Point[]; depth: number; side: "left" | "right" };
  /** With `back`: each edge opposite the line, in the order of the line. */
  fronts?: FrontFact[];
  /** With `sections`: the height of the cabinet, in mm over the local finished floor. */
  height_mm?: number;
  /** What a tall cabinet holds (`sections`), from the floor up. Present only when written. */
  sections?: SectionFact[];
}

/** One front of a piece drawn from its back line, in plan coordinates. */
export interface FrontFact {
  from: Point;
  to: Point;
  /** The way it faces, as a unit vector. */
  facing: Point;
  /** With `clear front`: the depth free ahead of this front, at most the depth declared. */
  measured?: number;
}

/** One section of a tall cabinet. */
export interface SectionFact {
  kind: SectionKind;
  /** Its bottom over the local finished floor, in mm. */
  base_mm: number;
  height_mm: number;
}

/** One seated side of an island, in plan coordinates. */
export interface SeatingFact {
  /** The ends of the worktop's side. */
  from: Point;
  to: Point;
  /** How far the worktop passes the cabinets there. */
  overhang: number;
  /** The middle of each stool, in order from `from` to `to`; each takes 400 × 400 mm of floor. */
  stools: Point[];
  /** The way a sitter looks, as a unit vector: straight in, across the side. */
  facing: Point;
  /** `clear behind <mm>`: the floor asked for behind the stools, and how much of it is free. Omitted with none. */
  clear?: { declared: number; measured: number };
  /** The floor behind the stools was not measured: the storey's or the plan's count of steps ended first. */
  clear_omitted?: { declared: number; reason: "budget" | "plan-budget" };
}

/** One corner of `clear corners`: its two depths, as `clear` declares them, and how far the worst obstacle
 *  must move, straight out past `side` or straight ahead past `front`, to leave it (0: clear). */
export interface CornerFact {
  side: number;
  front: number;
  short: number;
  /** Pieces that `clear corners allow <kind>` lets stand in this corner, in source order; at most 50. */
  allowed?: string[];
  /** How many more there are. */
  allowed_omitted?: number;
}

/** One declared clear zone: the depth the author asked for and the depth measured free (capped
 *  at the declared depth). */
export interface ClearFact {
  declared: number;
  measured: number;
  /** Up to 50 ids of pieces the zone's `allow` let stand nearer than `measured`, in source order.
   *  The list may be shorter if it reaches its work limit. Absent when no ids are listed. */
  allowed?: string[];
  /** Count of qualifying ids omitted from `allowed`, present only when some were omitted. */
  allowed_omitted?: number;
  /** Present only when the columns were not read. `budget` means the storey's step budget ran short,
   *  `plan-budget` the total across storeys, lowest first. In either case `measured` is the depth to
   *  everything but the columns, and one may stand nearer. */
  columns_omitted?: "budget" | "plan-budget";
}

/**
 * One run of vertical circulation ON THIS STOREY. Present in the summary only
 * when the storey draws at least one `stair`/`elevator`/`escalator`, so every existing
 * summary is unchanged. The cross-storey view is {@link SceneSummary.vertical}.
 */
export interface VerticalSummary {
  id: string;
  kind: VerticalKind;
  /** `up`/`down` as declared on THIS storey; absent for an `elevator`. */
  dir?: VerticalDir;
  /** The room the run is boarded in, or `null`: for a stair the room beyond the edge it is stepped
   *  onto (on a block stair, that of the flight boarded on this storey), never the room over the
   *  flight's centre; for a lift or an escalator the room that holds the footprint's centre
   *  (`roomOfVertical`, `src/vertical-links.ts`). The rooms at an escalator's ends are its stops' in
   *  {@link SceneSummary.vertical}. */
  room: string | null;
  /** The footprint; on a block stair the bounding box of its pieces, which holds floor that is no
   *  stair (read {@link flights} and {@link landings}). */
  bbox: BBox;
  /** Flight width across the run (mm) — `stair` only. */
  flight_width?: number;
  /** The sides of the page that may carry a balustrade (`stair … rail left`), `[]` for `none`; absent
   *  when the statement does not say. `all` on a straight stair is its two long sides.
   *  `stair` only; read by the 3D preview, not drawn here. */
  rail?: RailSide[];
  /** A block stair's flights, in climbing order on every storey; absent on any other run. */
  flights?: StairFlightSummary[];
  /** A block stair's landings, in climbing order; absent on any other run. */
  landings?: StairLandingSummary[];
  /** How the last flight (or the way off the winders it ends on) climbs from the first, as the person
   *  climbing turns: the net of
   *  {@link StairLandingSummary.turn}, so two right turns read `half`, three read `right` and four, a full
   *  round, `none`. A block stair only. */
  turn?: StairTurn;
}

/** One flight of a block stair. */
export interface StairFlightSummary {
  bbox: BBox;
  /** Its length along its run (mm). */
  run_mm: number;
  /** The edge a person on THIS storey meets it by: its foot on a `dir up` stop, its head on a
   *  `dir down` one. */
  entry: RectEdge;
}

/** One landing of a block stair: between two flights, or the winder landing it ends on. */
export interface StairLandingSummary {
  bbox: BBox;
  /** How the person climbing turns on it. */
  turn: StairTurn;
  /** The tapered steps this landing is divided into (`landing … winders <n>`); absent on a
   *  level landing. */
  winders?: number;
  /** On the winder landing a stair ends on: the edge of its last winder a person steps across onto the
   *  floor above, the same on every storey. Absent where a flight follows. */
  exit?: RectEdge;
}

/**
 * One hole in this storey's floor plate (`void`). Present in the summary only when
 * the storey declares at least one, so every existing summary is unchanged.
 *
 * Room areas include the opening. When it spans several rooms, deduct only the part
 * on each room's floor. The owner identifies the largest share.
 */
export interface VoidSummary {
  id: string;
  /** Top-left of the opening, in mm; on a `polygon` void, of its ring's bounding box. */
  at: Point;
  /** The extent; on a `polygon` void the ring's bounding box, an index and never the hole's
   *  area (that is {@link VoidSummary.area_m2}). */
  size: { w: number; h: number };
  /** The `polygon` spelling only: the ring, as resolved. */
  polygon?: Point[];
  /** The `polygon` spelling only: the hole's area in m², 2 dp, by the exact shoelace. */
  area_m2?: number;
  /** Present only when written: the rectangle's railed sides, or the ring's railed edge
   *  numbers (edge n runs from point n to n+1). `[]` is `rail none`. */
  rail?: RailSide[] | number[];
  /** The room sharing the most floor area with the opening, or null if none does or measurement stopped. */
  room: string | null;
  /** Present only when the storey or plan allowance stopped measurement. */
  room_omitted?: "budget" | "plan-budget";
}

/**
 * One ground surface (`outdoor`). Present in the summary only when the storey
 * declares at least one, so every existing summary is unchanged.
 *
 * **Its area is NOT part of `totals.floor_area_m2`, and must never become so.** A terrace
 * is not floor area; a lawn certainly is not. The whole-plan floor figure is the number
 * every downstream consumer — the schedule, the intent channel, a brief's assertions —
 * trusts, and quietly adding the garden to it would be wrong in the one place a summary
 * cannot afford to be. The separate {@link SceneSummary.totals}`.outdoor_area_m2` is where
 * the ground is totalled, and a consumer that wants "plot coverage" adds the two itself,
 * having decided that is what it means.
 */
export interface OutdoorSummary {
  id: string;
  /** Which ground surface (`lawn`, `paving`, `balcony`, …). */
  kind: OutdoorKind;
  label?: string;
  /**
   * Area in m², 2 dp — the EXACT shoelace for the `polygon` spelling and w x h for the
   * rectangle, never the bounding box in either case.
   */
  area_m2: number;
  /** The extent, as top-left + size. On a polygon surface this is the ring's bounding
   *  box: a convenience for indexing, never the datum any measurement comes from. */
  bbox: { x: number; y: number; w: number; h: number };
  /** Which edges carry a railing — `balcony` only, and absent on every other kind. An
   *  empty array is a real answer (`rail none`), distinct from the key being absent. */
  rail?: RailSide[];
  /** The outside steps off one side (`outdoor … steps …`). Present only when the clause is written; `area_m2` and
   *  `bbox` stay the surface's own. */
  steps?: OutdoorStepsSummary;
}

/** The outside steps of one ground surface, lengths in mm. */
export interface OutdoorStepsSummary {
  dir: "down" | "up";
  /** The side of the page they leave the surface on. */
  side: RailSide;
  risers: number;
  /** Always `risers - 1`. */
  treads: number;
  /** The depth of one tread. */
  going: number;
  /** The steps' own footprint, outside the surface. */
  bbox: { x: number; y: number; w: number; h: number };
  /** The whole height: the clause's `drop`, else, for steps `down`, from the storey's floor to the site's `ground`
   *  where that lies below it. */
  drop?: number;
  /** Where {@link drop} came from. Present exactly when it is. */
  drop_from?: "authored" | "ground";
  /** Why there is no {@link drop}, and none is assumed: `no-height`, the plan states none for these steps;
   *  `start-unknown`, the site has a `ground`, but the steps start on a surface another flight ends on, whose level is
   *  not known (write `drop`). */
  drop_omitted?: "no-height" | "start-unknown";
  /** {@link drop} over {@link risers}. */
  riser?: number;
  /** The level of the steps' foot, measured as `heights.elevation` is, with the surface they start on taken at its
   *  storey's floor. Absent where another flight's foot touches that surface, which then lies lower or higher, and on a
   *  storey whose floor level the plan does not state (another than the datum's, where no height is written). A lower
   *  landing no other flight touches cannot be told: its `foot_level` still counts from the floor. */
  foot_level?: number;
  /** The foot's level less the ground's along the steps' outer edge, least and greatest: negative where the steps end
   *  below the ground. The ground is the site's `terrain` where it writes one, else its `ground`. */
  foot_above_ground?: { min: number; max: number };
  /** Why a plan with a `terrain` has no {@link foot_above_ground}: part of the outer edge lies off it. */
  ground_omitted?: "outside-terrain";
}

/** One fence run. Present only when the storey declares at least one. */
export interface FenceSummary {
  id: string;
  style: FenceStyle;
  /** Total run length in mm, summed along the segments (plus the closing one). */
  length_mm: number;
  closed: boolean;
}

/**
 * One `route` (RM9.79): its kind, its label, its points as written and its length. Every route is
 * listed whether or not the plan shows its kind. A route states its line and nothing else: no
 * easement, right of way or capacity is read from it.
 */
export interface RouteSummary {
  id: string;
  kind: RouteKind;
  /** The `label "…"`, when written. */
  label?: string;
  /** The polyline's vertices in plan mm, as written (never grid-snapped). */
  points: { x: number; y: number }[];
  /** The polyline's length in mm, summed along its segments. */
  length_mm: number;
}

/**
 * One `roof_window` (RM9.146): its host roof, its centre and size as resolved, and, behind the heights
 * gate a door's `head` uses, its sill and head: the plane's height at its lower and upper edge.
 */
export interface RoofWindowSummary {
  id: string;
  /** The host roof's id. */
  roof: string;
  /** The centre in plan, mm, snapped to the plan's `grid`. */
  at: { x: number; y: number };
  /** Along the plane's level line, mm, snapped to the plan's `grid`. */
  width: number;
  /** Up the slope, true length in the plane, mm: never snapped. */
  length: number;
  /** mm above the storey's finished floor; present when the plan authors heights. */
  sill?: number;
  head?: number;
  /** `status existing|demolish|new`, present only when written. */
  status?: WallStatus;
}

/**
 * One `section` mark (RM6.1): the cut line as written and the way it looks. Plan-wide, as the mark
 * is: present on the top-level summary only, whichever storey `describeLevel` narrows to.
 */
export interface SectionSummary {
  /** The mark's own name (`A`, `1`): unique among the plan's sections, not an element id. */
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The compass word after `look`. */
  look: CompassWord;
  /** The page direction it looks in, a unit axis vector (+x right, +y down): `look` turned by
   *  the plan's `north`, so a reader need not turn it. */
  toward: { x: number; y: number };
}

/**
 * The building's **vertical connections**: every `stair`/`elevator`/`escalator`
 * id drawn on two or more storeys. Identity is the whole rule — same id, same shaft —
 * so nothing is inferred from geometry (ADR 0005). Present only on a multi-storey plan
 * that actually has one; a run on a single storey is not a connection and is what
 * `W_STAIR_UNMATCHED` reports.
 *
 * `reachable_levels` is the reason this block matters to an agent: a storey with no
 * exterior door of its own is still reachable if a shaft joins it to one that has —
 * which is exactly the reachability `lint` now evaluates per storey.
 */
export interface VerticalReport {
  connections: VerticalConnection[];
  /** Level numbers reachable from the outside once shafts are counted, ascending. */
  reachable_levels: number[];
  /** Levels with direct arrivals only because the transfer search did not finish. */
  transfers_omitted?: number[];
}

/**
 * One `place`d component instance as a fact: its addressable name — which is also
 * the id namespace of everything inside it — the component it was made from, where its
 * local `(0,0)` landed, and the exact rigid transform applied.
 */
export interface InstanceSummary {
  name: string;
  component: string;
  at: { x: number; y: number };
  rotate: 0 | 90 | 180 | 270;
  mirror?: "x" | "y";
}

/** How a single placed element's position was authored vs derived. */
export interface FreedomElement {
  id: string;
  kind: "room" | "door" | "window" | "opening" | "furniture";
  /** `absolute` = a literal `at (x,y)`; anything else was computed by the
   *  resolver from a higher-level clause (relational/strip/attach/anchor/wall). */
  placement: RoomPlacement | OpeningPlacement | FurniturePlacement;
  /**
   * The `place`d instance this element lives in. When present, `placement`
   * describes how the element was authored **inside its component** — its position ON
   * THE PAGE additionally derives from the instance frame, which is the authored-absolute
   * thing (see {@link SceneSummary.instances}). So: an instance is a degree of freedom,
   * and everything inside it is derived from that one. Absent at plan level, so existing
   * reports are unchanged.
   */
  instance?: string;
}

/**
 * Degrees-of-freedom report: for each placed element, whether its
 * position was authored **absolutely** or **derived** by the resolver — the
 * "how constrained is this plan" fact an agent reads before editing. Facts only
 * (ADR 0005): no advice, no scoring, no thresholds. Counts per family plus one
 * `elements` row each, in `describe()`'s own emission order (rooms, doors,
 * windows, openings, furniture). Openings pools doors + windows + cased openings.
 */
export interface FreedomReport {
  rooms: { total: number; absolute: number; relational: number; strip: number };
  /** `relational` (`between A and B`, `on <room>.<edge>`, ADR 0028 §6) is present only when
   *  the storey has such an opening, so every other report is byte-identical. */
  openings: { total: number; attached: number; absolute: number; relational?: number };
  /** `relational` (`against <room>.<edge>`, ADR 0029 §2) is present only when the storey has
   *  such a piece, so every other report is byte-identical. */
  furniture: { total: number; anchored: number; againstWall: number; absolute: number; relational?: number };
  elements: FreedomElement[];
  /** The walls: how many were derived by `walls from rooms` (ADR 0028 §6), how many were
   *  typed as points, and (`relational`, present only when there is one) how many authored
   *  walls were written `between`/`around` rooms (§4). Present only on a storey that derived a
   *  wall or holds a pairwise one. */
  walls?: { total: number; derived: number; absolute: number; relational?: number };
}

/** One positioning axis as a fact: where the datum is and what it is called. */
export interface AxisSummary {
  /** mm along the axis's own direction (x for a vertical axis, y for a horizontal one). */
  pos: number;
  /** The GB/T label drawn in its bubble — derived from position, never authored. */
  label: string;
}

/**
 * The plan's declared **positioning axes** (定位轴线), in label order: `x` numbered
 * `1 2 3 …` left-to-right, `y` lettered `A B C …` bottom-to-top (so `y[0]` is `A`, the
 * BOTTOM-most axis — +y points down). Absent from the summary entirely when the plan
 * declares no axes, so existing summaries are unchanged.
 */
export interface AxesSummary {
  x: AxisSummary[];
  y: AxisSummary[];
}

/**
 * The sheet facts for a plan that declares `paper`: which sheet, which way
 * round, the operative scale denominator, and whether the building fits on it at that
 * scale. `fits: false` is the `W_SCALE_OVERFLOW` condition — the drawing is still
 * produced, on a page grown past the sheet.
 */
export interface SheetSummary {
  paper: PaperSize;
  orientation: PaperOrientation;
  /** The `<denom>` of `1:<denom>` — authored, or chosen by auto-fit. */
  scale_denominator: number;
  /** True when the denominator was chosen by auto-fit (the plan declared no `scale`). */
  scale_auto: boolean;
  /** Does the building fit at this scale? Sheet fit keeps square caps on straight
   *  segments, so its extent can differ from `bbox_outer` at a two-wall corner. */
  fits: boolean;
  /**
   * `false` when **everything the plan draws** does not fit the sheet's drawing area at
   * this scale — **present only then**. Absent means the whole drawing fits;
   * read it as `sheet.drawing_fits === false`, never as a tri-state.
   *
   * It is the residual {@link fits} cannot report. `fits` measures the BUILDING's
   * outer-face extent, and a plan draws more than its building — `outdoor` ground, a
   * `fence`, a `site … boundary`, a `roof` eaves line — so a 4 × 3 m cottage with a 40 m
   * yard reported `fits: true` with nothing anywhere saying its sheet could not hold the
   * drawing. Same ruler, wider extent: `fits === false` implies this is `false` too, and
   * the case worth acting on is `fits` true with this present, which raises
   * `W_DRAWING_OVERFLOW`.
   *
   * **It is not a claim that the page grew.** Like `fits` it is measured against the area
   * the sheet RESERVES for the drawing, and a marginal overflow eats the reserved margin
   * rather than growing the page — of the three shipped examples that report it, only one
   * is actually issued on a larger page. The page rectangle is `scene.sheet.page`, which
   * needs a laid-out Scene; `describe()` never builds one.
   *
   * **Emitted conditionally on purpose.** An always-present key would move every
   * `describe()` payload for every plan that declares `paper`, which the standing
   * byte-identity law forbids — a plan that does not use a feature must describe exactly as
   * before. This follows `circulation.unmeasured[]`, which omits itself when
   * empty for the same reason.
   */
  drawing_fits?: false;
}

/**
 * One declared **zone** — a wing, a department, a phase — and the rooms it groups.
 *
 * Membership is by DECLARATION, never geometry (ADR 0005): a room is listed here because
 * it was written inside that `zone` block, not because the compiler decided it looks like
 * it belongs there. Removing zone wrappers preserves geometry and ids but can change
 * the row order, room numbers and subtotals in the drawn schedules.
 *
 * **Nesting rolls up.** `rooms` lists the zone's own rooms *plus* every room in a zone
 * nested inside it, so `west` reports the whole west wing even when its rooms are written
 * in `west.galleries` and `west.stores`. That makes the list a rollup, not a partition:
 * **summing `floor_area_m2` over `zones` double-counts** whenever zones nest, and it is
 * not the plan total. `totals.floor_area_m2` remains the one whole-plan figure. (The
 * drawn ROOM SCHEDULE groups by the *innermost* zone instead, so its subtotals do
 * partition the rooms; floor shared by groups counts once in its TOTAL.)
 */
export interface ZoneSummary {
  /** The zone's own id — the last segment of {@link path}. */
  id: string;
  /** The printed name from `zone west "West wing"`, when the source gave one. */
  label?: string;
  /** Dotted path from the outermost enclosing zone (`"west.galleries"`). Its identity —
   *  the value `describe --zone` selects on, and what `id` alone cannot disambiguate. */
  path: string;
  /** The storey this zone was declared on, for a multi-storey plan. Absent otherwise. */
  level?: number;
  /** Member room ids in source order — the zone's own rooms and every nested zone's. */
  rooms: string[];
  room_count: number;
  /** Outline area covered by the members, in m². See the rollup caveat above. */
  floor_area_m2: number;
}

/**
 * One row of {@link SceneSummary.walls} (`describe --facts walls`): a wall as drawn. Its `id` is the
 * `id` of the same row of `heights.walls[]`. Join rows by `id` within one summary; a derived piece's
 * name moves when the source does (an authored wall laid on a derived run splits it), so it is no
 * key to keep across edits or versions.
 */
export interface WallFact {
  /** An authored wall's id; a derived piece's name (`exterior`, `A|B`, `A|B~2`, namespaced inside a `place`). */
  id: string;
  /** `authored`: a `wall` statement. `rooms`: derived by `walls from rooms`. `between`/`around`:
   *  an authored wall written `wall between A and B` or `wall around A, B` (ADR 0028 §4). */
  source: "authored" | "rooms" | "between" | "around";
  category: string;
  /** mm. */
  thickness: number;
  /** The centreline's vertices in mm. `arc` says the edge ARRIVING at the point is curved, as in Plan JSON. */
  points: WallPointJson[];
  closed: boolean;
  /** As `wall_status` reports it. Absent unless written; a `demolish` wall is listed with it. */
  status?: WallStatus;
  /** The wall's height, mm, as `heights.walls[].height`. Only on a plan that authors a height (a
   *  `height` on the plan, a storey or a wall): absent where none is written, and absent too where
   *  the `heights` block is open for another reason (a `slab`, a `clear`, a datum, a ground level or
   *  a terrain), though `heights.walls[]` then prints the default storey height. */
  height?: number;
  /** An authored wall's hatch material, when it is not the default. */
  material?: string;
  /** Derived pieces only: the `derived_walls[].name` this is a piece of. A `walls from rooms … status
   *  demolish` statement has no `derived_walls[]` row, so its pieces name a spec that list leaves out;
   *  and a spec an authored wall covers whole has a `derived_walls[]` row and no piece here. */
  spec?: string;
  /** Derived rings only: the outer ring, or a courtyard's. */
  ring?: "outer" | "inner";
  /** A derived partition's two rooms, in source order, or an authored `between` wall's as written. */
  between?: [string, string];
  /** An authored `around` wall's rooms, as written. */
  around?: string[];
  /** A derived partition an `open between` clause voids: `whole` when over its whole clear span, so
   *  nothing is built along the run and the row is only the boundary the opening stands on.
   *  The opening itself is listed with the storey's openings. */
  open?: { whole?: true };
  /** The `place`d instance the wall was born in, and its component. Absent on a wall of the plan's own. */
  instance?: string;
  component?: string;
}

/**
 * One **storey** of a multi-storey plan as facts: the level number and name plus the exact
 * same fact shape a single-storey plan reports at the top level (rooms, areas, adjacency,
 * access, circulation, totals, freedom, …). So an agent reads `levels[i]` with the code it
 * already has for a whole plan — a storey IS a plan.
 */
export interface LevelSummary extends Omit<SceneSummary, "ok" | "diagnostics" | "levels" | "vertical" | "egress"> {
  /** The authored storey number (integer; 0/negative legal). */
  level: number;
  /** The storey's name (`level 1 "Ground floor"`), when the source gave one. */
  name?: string;
}

/** The semantic summary of a plan. `ok` is false when fatal errors prevented
 *  resolution; inspect `diagnostics` in that case (the lists will be empty). */
export interface SceneSummary {
  ok: boolean;
  plan: string;
  /**
   * One deterministic natural-language sentence describing the plan, composed
   * purely from the fields below (plan name, room labels/areas, totals, entrance).
   * The accessible-SVG `<desc>` (`compile(src, { accessible: true })`) is this sentence
   * with each element id said in words (`the door to Hall`, `Room 1`); this field keeps
   * the ids, which an agent addresses. Empty string when the plan failed to resolve.
   */
  caption: string;
  /**
   * Explicit accessible metadata from the plan-level `accTitle "…"` / `accDescr "…"`
   * keywords, when present. In accessible-SVG output these override the plan name in
   * `<title>` and the derived {@link caption} in `<desc>` respectively; here they are
   * surfaced as facts alongside the always-derived {@link caption}. Absent when the
   * plan declares neither, so existing summaries are unchanged.
   */
  accTitle?: string;
  accDescr?: string;
  units: "mm";
  /**
   * The EFFECTIVE drawing scale, e.g. `"1:200"`. Annotation-only on its own; when
   * {@link sheet} is present it is operative (every annotation size derives from it),
   * and it is the scale auto-fit chose if the plan declared none.
   */
  scale?: string;
  /**
   * The sheet the drawing is issued on — present only when the plan declares `paper`.
   * Absent (the default) means reference-dimension sizing: no paper, and `scale` is a
   * title-block annotation. See [the sheet layer](../src/sheet.ts).
   */
  sheet?: SheetSummary;
  /**
   * Overall drawing extent in mm, measured on wall **centerlines** (the union of raw
   * wall points and room rectangles). This is the coordinate space the source is
   * written in — a room's `at`/`size`, a door's `at`, a wall point — so it is the
   * number to reason with when placing elements. Normative. Printed to 0.01 mm, as a
   * dimension is; a room's own `bbox` keeps the model's precision.
   */
  bbox: { w: number; h: number };
  /**
   * Overall extent in mm of room rectangles and **outer wall faces** (a 7000×6000
   * centerline plan inside a 200 shell is 7200×6200 outside). Where two straight
   * wall ends form a mitre or bevel, or three meet with two in line and the third
   * square to them, it follows the drawn corner. Straight ends
   * that nothing meets stop at their last point.
   * Oblique bends within a wall and curved ends (measured without caps) can differ
   * from the drawn outline. At T joints, other junctions of three or more ends, in-line
   * walls and walls too short for a mitre the square caps match the drawing but
   * can differ from `dims auto`.
   * Use `bbox` for authoring coordinates and `bbox_outer` for the building's size. Printed to 0.01 mm.
   */
  bbox_outer: { w: number; h: number };
  /**
   * The plan's positioning axes (定位轴线) — the datum grid every GB/T dimension is read
   * from, with the labels the drawing prints. Present only when the plan declares an
   * `axes` block; read it to know which coordinates are structural datums (and, with
   * `dims auto rooms|all`, what the middle dimension chain measures).
   */
  axes?: AxesSummary;
  /**
   * The direction NAMES the plan's `site` block licenses — `street`/`back` plus the three
   * `_side` names — every one of them a true compass letter, so they read against the same
   * `north` as `windows[].facing`. Present only when the plan declares `site`, so an
   * existing summary is unchanged.
   *
   * **`equator_side` / `sunrise_side` / `sunset_side` are a drafting heuristic, not a
   * measured daylight outcome.** They name an aspect, in closed form, from `street` and
   * `hemisphere` alone; no sun model, latitude or date is involved anywhere. See
   * [the site layer](../src/site.ts).
   *
   * Present only when the `site` block writes a `street`: a block without one (RM-D144) names
   * no direction here, even with a `hemisphere` (the orientation rules still read that inside
   * the compiler), and its lot, if it writes a `boundary`, is {@link lot}.
   */
  site?: SiteFacts;
  /**
   * The lot facts of a `site` that writes a `boundary` and no `street` (RM-D144), which has no
   * {@link site} to carry them. A site with a `street` reports them on `site`, as it always did.
   */
  lot?: SiteLotFacts;
  /**
   * The `place`d component instances this drawing is made of, in source order:
   * where each one's local origin landed and the rigid transform it carries. Present only
   * when the plan places at least one, so existing summaries are unchanged.
   *
   * This is the block that says WHICH degrees of freedom the plan really has: everything
   * with a matching `instance` field is positioned by its component's own coordinates
   * plus this frame, so moving a wing is one edit here, not N edits inside.
   */
  instances?: InstanceSummary[];
  rooms: RoomSummary[];
  doors: DoorSummary[];
  windows: WindowSummary[];
  /** Leaf-less cased openings and the spaces they connect. */
  openings: OpeningSummary[];
  furniture: FurnitureSummary[];
  /**
   * The vertical-circulation runs drawn on this storey — `stair`, `elevator`,
   * `escalator`. Absent when the storey draws none, so existing summaries are unchanged.
   */
  verticals?: VerticalSummary[];
  /**
   * The holes in this storey's floor plate — `void`. Absent when the storey
   * declares none, so existing summaries are unchanged. A void obstructs circulation and
   * does NOT reduce the containing room's reported area.
   */
  voids?: VoidSummary[];
  /**
   * The ground surfaces outside the building (`outdoor`). Absent when the storey
   * declares none, so existing summaries are unchanged.
   *
   * Ground is reported here and NOWHERE else: it is not in {@link rooms}, not in
   * {@link input_graph}, not in {@link access}, not in {@link circulation}, and its area
   * is not in `totals.floor_area_m2`.
   */
  outdoor?: OutdoorSummary[];
  /** The fence runs. Absent when the storey declares none. A fence is not a
   *  wall: it hosts nothing and joins no graph. */
  fences?: FenceSummary[];
  /** The storey's routes (RM9.79), shown or not. Absent when the storey writes none. */
  routes?: RouteSummary[];
  /** The storey's roof windows (RM9.146). Absent when the storey draws none. */
  roof_windows?: RoofWindowSummary[];
  /**
   * The walls `walls from rooms` derived (ADR 0028 §6): one row per derived wall, with its
   * internal name (`exterior`, `exterior#2`, `A|B`, `A|B#2`; never an id an author can type) and
   * every span an authored wall took over. Absent unless the storey derived a wall.
   */
  derived_walls?: DerivedWallRow[];
  /**
   * The plan's `section` marks (RM6.1), in source order. Absent unless the plan writes one. A
   * whole-plan key: on a multi-storey plan it stands on the top-level summary, never on a
   * `levels[]` entry, and `describeLevel` keeps it.
   */
  sections?: SectionSummary[];
  /**
   * The storey's vertical datum — storey height, elevation, and every wall's
   * height. See {@link HeightFacts} for when this block and the opening heights appear.
   */
  heights?: HeightFacts;
  /**
   * The walls' remodel status (preview-and-remodel B3a): how many walls of the storey are
   * `existing`, `demolish` and `new`, and each wall's status in source order (a wall that writes
   * none is `existing`). **Absent unless a wall on the storey writes `status`**, so every summary
   * of a plan without the clause is byte-identical. Every wall is listed, the demolished ones
   * included, though no other fact of the summary reads a demolished wall: it encloses nothing,
   * hosts nothing and counts in no area, and where it stood between two rooms they are joined
   * (`access.edges` carries the run, named by the wall's id).
   */
  wall_status?: WallStatusFacts;
  /**
   * `wall … retaining left|right` (BW15.4): each wall of the storey that writes the marker, in the
   * order `describe` lists the storey's walls (as `wall_status` does: a placed component's walls come
   * first, then the storey's own in source order), with the side as written: `left` or `right` of the wall's drawn direction (first point
   * toward the next), the side earth lies on. A mirrored `place` reports the mirrored side. **An
   * annotation, not a structural or retaining-capacity check**: nothing is inferred from it, and no
   * other fact of the summary reads it. Absent unless a wall on the storey writes it.
   */
  retaining?: RetainingWall[];
  /**
   * The modeled access graph: entrances, room reachability/depth from the exterior,
   * and connector edges (doors and cased openings) with estimated clear widths.
   */
  access: AccessGraph;
  /**
   * Circulation facts on a clearance-eroded navigation grid: how far, how wide and
   * how direct the walk is from the entrance to each room, plus key functional
   * routes. Null when the plan has no modeled exterior entrance and no stair, lift or
   * escalator arrives on it from a reachable storey (such a storey is walked from the head
   * of the arriving flight, `entranceId` = the run's id). Coarse & advisory —
   * facts, never a generated layout (ADR 0008).
   */
  circulation: CirculationModel | null;
  totals: {
    rooms: number;
    doors: number;
    windows: number;
    floor_area_m2: number;
    /**
     * GROSS INTERNAL AREA in m², 2 dp: the floor enclosed by the inner faces of the storey's
     * `exterior` walls (authored, or the ring `walls from rooms` derives), joined as the drawing
     * joins them, before any opening is cut. Exact from the shape: each loop's closed-form
     * area, never a bbox. It counts the partitions and any floor no room covers inside the
     * shell, and excludes the shell; a courtyard ring's court is excluded, a court bounded only
     * by partitions is not. Several separate buildings on one storey sum. This, not the
     * centreline `floor_area_m2`, is the "about N m²" a brief means.
     * `src/analyze/gross-area.ts` holds the rule.
     *
     * ABSENT when the storey has no closed exterior ring or the figure cannot be trusted, and
     * then {@link gross_internal_area_omitted} says why: every resolving summary carries exactly
     * one of the two. Like every total here it is THIS storey's: the top level reports the
     * lowest storey, and each `levels[i].totals` its own.
     */
    gross_internal_area_m2?: number;
    /**
     * Why {@link gross_internal_area_m2} is absent, present only then:
     * `no-closed-exterior-ring` (no exterior wall encloses a region: a shell that does not
     * close, a room-only sketch, an open site), `exterior-ring-subdivided` (an exterior wall
     * divides the enclosure, so which side is the building is not stated),
     * `nested-exterior-rings` (something enclosed inside a courtyard ring), `too-much-work` (a
     * counted cap) or `inconsistent`. Never a guess (ADR 0005).
     */
    gross_internal_area_omitted?: GrossAreaReason;
    /**
     * What {@link gross_internal_area_m2} leaves out, present only when it does: the ids of the
     * rooms with floor outside every exterior ring, in source order, on a storey where a ring closes
     * and an open shell stands beside it or off it (`W_EXTERIOR_RING_OPEN`'s reading,
     * `src/analyze/open-shell.ts`), so the figure is a closed porch's or one building's, not the
     * storey's. A room a ring covers in part is listed, and the figure holds the covered part: the
     * list names what is short, not how much. A room whose label says it is open to the sky is not
     * listed. Absent on every other
     * storey, a closed building's and one with no figure alike, and absent past that reading's
     * counted cap. A second key, so the figure and {@link gross_internal_area_omitted} stay exactly one of two.
     */
    gross_internal_area_leaves_out?: string[];
    /**
     * The BUILDING's gross internal area in m², 2 dp: the sum of every storey's
     * {@link gross_internal_area_m2} (each already rounded, the way `floor_area_m2` is summed),
     * equal to it on a single-storey plan. Top-level `totals` only: never inside `levels[i]`,
     * and a summary narrowed to one storey (`describe --level`) does not carry it. ABSENT when
     * any storey's figure is, and then {@link gross_internal_area_all_levels_omitted} names the
     * first such storey and its reason: every resolving whole-plan summary carries exactly one
     * of the two. This is the figure a brief's whole-house "about N m²" binds to.
     */
    gross_internal_area_all_levels_m2?: number;
    /**
     * Why {@link gross_internal_area_all_levels_m2} is absent: the first storey (lowest first)
     * whose figure is omitted, by its `level` number (absent on a plan with no `level`
     * blocks), and that storey's {@link gross_internal_area_omitted} reason.
     */
    gross_internal_area_all_levels_omitted?: { level?: number; reason: GrossAreaReason };
    /**
     * What {@link gross_internal_area_all_levels_m2} leaves out, present only when it does: each
     * storey with a {@link gross_internal_area_leaves_out}, lowest first, by its `level` number
     * (absent on a plan with no `level` blocks). Top-level `totals` only, as that figure is.
     */
    gross_internal_area_all_levels_leaves_out?: Array<{ level?: number; rooms: string[] }>;
    /**
     * The BUILDING's floor area in m², 2 dp: every storey's {@link floor_area_m2} summed, lowest
     * first, and rounded (RM9.2), the "m² total" the caption states. It follows the building's
     * gross internal area keys, so the storey's figures keep their places. Present only on a whole-plan
     * summary of two or more storeys, top-level `totals` only: absent from `levels[i]`, from a
     * summary narrowed with `describe --level`, and on a single-storey plan (whose building is
     * its `floor_area_m2`).
     */
    floor_area_all_levels_m2?: number;
    /**
     * Net floor covered once. Disjoint rooms retain the sum of rounded rows.
     * Absent when a net room or union measurement is omitted.
     */
    net_floor_area_m2?: number;
    /**
     * Total `outdoor` area in m², 2 dp — present ONLY when the storey declares a
     * ground surface, so every existing `totals` object is byte-identical.
     *
     * Deliberately a sibling of `floor_area_m2` rather than a component of it. See
     * {@link OutdoorSummary}: floor area is floor area, and a consumer that wants a plot
     * figure adds the two having decided that is what it means.
     */
    outdoor_area_m2?: number;
  };
  /**
   * Interior-door adjacency dict: every room id → the ids of rooms it shares
   * a door / cased opening with (exterior entrances excluded). Keys in room source
   * order; each neighbour list sorted by room source order. Empty when the plan
   * failed to resolve. The RPLAN-style `input_graph` an intent check compares against.
   */
  input_graph: Record<string, string[]>;
  /**
   * Degrees-of-freedom placement report: which elements were positioned
   * absolutely vs derived by the resolver. Facts only — see {@link FreedomReport}.
   */
  freedom: FreedomReport;
  /**
   * The ROOM SCHEDULE in sheet order, with the same numbers and names before clipping.
   * Each room has `{ no, id, name, area_m2, net_area_m2 }`. Present **only when the plan sets `schedule rooms`**;
   * absent otherwise, so existing summaries are unchanged. `area_m2` and `net_area_m2` match
   * {@link RoomSummary.area_m2} and {@link RoomSummary.net_area_m2}, and the drawn TOTALs
   * match {@link totals}`.floor_area_m2` and `.net_floor_area_m2`.
   * The `legend` setting has no counterpart here on purpose: it is pure rendering, and
   * every fact it shows (wall materials, furniture categories) is already in `furniture`
   * and the source.
   */
  schedule?: ScheduleRow[];
  /**
   * The OUTDOOR SCHEDULE in sheet order, with the same numbers and names before clipping.
   * Each `outdoor` with a written id or label has `{ id, name, kind, area_m2, zone? }`. Present
   * **only when the plan sets `schedule outdoor`**. `area_m2` matches {@link OutdoorSummary.area_m2};
   * the drawn SUBTOTALs and TOTAL are these rows' areas summed and rounded to 2dp. Nothing here enters
   * {@link schedule} or `totals.floor_area_m2`.
   */
  schedule_outdoor?: OutdoorScheduleRow[];
  /**
   * Printed totals for the listed rows of this storey's `schedule outdoor` only.
   * `totals.outdoor_area_m2` also counts surfaces without a written id or label.
   * Each overlapping surface contributes its full rounded area to both sums when listed.
   */
  schedule_outdoor_totals?: {
    /** One entry per SUBTOTAL in sheet order. Empty on a flat table. */
    groups: {
      /** Path of the innermost declared zone. Absent for the trailing unzoned group. */
      path?: string;
      /** Full zone label or its path when unlabeled. Unzoned rows use "(no zone)". */
      name: string;
      /** Number of consecutive `schedule_outdoor` rows in this group. */
      count: number;
      /** Sum of the rounded row areas in m². Overlapping surfaces each count in full. */
      subtotal_m2: number;
    }[];
    /** The TOTAL in m², zero when no surface is listed. */
    total_m2: number;
  };
  /** The fixture schedule's counts by declared room, family and non-empty author label, before clipping. */
  schedule_fixtures?: FixtureScheduleRow[];
  /**
   * The plan's declared **zones** — wings, departments, phases — in
   * first-declaration order, with the rooms each groups. Present **only** when the plan
   * declares a `zone` block, so every existing summary is unchanged. See
   * {@link ZoneSummary} for the nesting-rollup caveat.
   */
  zones?: ZoneSummary[];
  /**
   * The plan's **storeys**, ascending by level — present **only** when the plan declares
   * `level` blocks (so every existing summary is unchanged).
   *
   * Every field ABOVE describes the LOWEST storey (page 1), because a storey is what a
   * floor plan is: rooms, adjacency and circulation only mean something within one floor.
   * Read `levels` to see the whole building — `levels[0]` repeats the top-level facts.
   * Diagnostics stay whole-plan (aggregated across storeys, each tagged with its `level`).
   */
  levels?: LevelSummary[];
  /**
   * The BUILDING's vertical connections — which shafts join which storeys, and
   * which storeys that makes reachable from outside. A whole-building fact, so it exists
   * only at the top level (never inside `levels[i]`) and only when the plan is
   * multi-storey AND a run appears on two or more of its storeys. See
   * {@link VerticalReport}.
   */
  vertical?: VerticalReport;
  /**
   * The storey's symmetry group per layer (shell, rooms, full) and its repeated rooms.
   * Present **only when requested** (`facts: ["symmetry"]`). See {@link SymmetryFacts}.
   */
  symmetry?: SymmetryFacts;
  /**
   * Space-syntax metrics on the access graph (depth, mean depth, RA, integration,
   * control, cycle rank). Present **only when requested** (`facts: ["syntax"]`).
   */
  syntax?: SyntaxFacts;
  /**
   * The building's egress graph. Follow each room's `next_must_pass` in `nodes` and its
   * `shortest_route` and `routes` in `steps`. A whole-building fact, so it stands on the top-level
   * summary only, never on a `levels[]` entry. Present **only when requested**
   * (`facts: ["egress"]`). See {@link EgressFacts}.
   */
  egress?: EgressFacts;
  /**
   * Where each element of the storey is written: a UTF-16 span, and the imported file it is in.
   * Present **only when requested** (`sources: true`). See {@link ElementSources}.
   */
  sources?: ElementSources;
  /**
   * What each element is derived from: the ids it reads (`on`) and the bound names its
   * expressions read (`params`), sorted by element id; the derived walls in their own list.
   * Present **only when requested** (`facts: ["depends"]`). See {@link DependsFacts}.
   */
  depends?: DependsFacts;
  /**
   * How each element's position was written: a written number, an expression (with the names,
   * room datums and axes it reads), a relation to another element, or derived; the loops, the
   * component and the placed instance around its statement; and the rooms written at numbers
   * that stand exactly where a relation would put them (`hints`). Card AF17.
   * Present **only when requested** (`facts: ["provenance"]`). See {@link ProvenanceFacts}.
   */
  provenance?: ProvenanceFacts;
  /**
   * What each clearance rule measured on this storey, under the default ruleset: a WC's sides,
   * a tall unit's and a hob's cover of a window, a hob's nearest tall unit, a doorway's clear
   * width and approach, a stair's run and landings (plan-soundness PS2.72), and the front
   * clearance the catalogue lists for each piece of furniture. Read through the rules' own
   * measures, so a warning, or its absence, can be checked here, except for the furniture rows,
   * which carry the catalogue's number and no measured depth: they cannot show whether
   * `W_FURN_CLEARANCE` would fire (a missing number says it cannot). Present **only when
   * requested** (`facts: ["clearances"]`). See {@link ClearanceFacts}.
   */
  clearances?: ClearanceFacts;
  /**
   * This storey's geometric quantities: wall lengths per category (centreline and face), room
   * perimeters (centreline and net), the net floor area (and, with
   * {@link DescribeOptions.wastePct}, that area with waste), door and window counts by kind and
   * width, and wall face areas when the plan authors heights. Geometry only; the convention is in
   * each field name. Present **only when requested** (`facts: ["quantities"]`). See
   * {@link QuantityFacts}.
   */
  quantities?: QuantityFacts;
  /**
   * This storey's walls as drawn, one row a wall: its centreline, thickness and category, and on a
   * wall `walls from rooms` derived, the derivation it is a piece of. The rows and their order are
   * those of `heights.walls[]`. Present **only when requested** (`facts: ["walls"]`), and then
   * on every summary that is `ok`, empty on a storey that draws no wall; a plan with an error has
   * no `walls` key. See {@link WallFact}.
   */
  walls?: WallFact[];
  /**
   * This storey's stairs, each with the treads and risers its drawing climbs on: per flight, per
   * landing (a winder's going on the walking line), and the riser on the storey height where the
   * plan authors heights. The counts the drawing, the 3D preview and `W_STAIR_RISER_TOO_HIGH` read.
   * For a stair arriving under this storey's roof or a lower storey's roof, `under_roof` gives its least
   * clear height or why the roof could not be read. When the slab above prevents measurement, the stair
   * has `clear_height_omitted` instead. A roof outline with no planes or a missing `height` on a storey
   * between gives `under_roof_omitted`. Only `describe()` with the clear-height readers gives these keys.
   * Present **only when requested** (`facts: ["stairs"]`). See {@link StairStepFact}.
   */
  stairs?: StairStepFact[];
  /**
   * This storey's rooms under a declared roof lining (`roof … ceiling`), each with its floor between
   * finished faces by clear-height band (from 2 m, 1–2 m, under 1 m), the lines between the bands and
   * any floor no lining covers; a room that cannot be measured names why. Present **only when
   * requested** (`facts: ["headroom"]`). See {@link HeadroomFacts}.
   */
  headroom?: HeadroomFacts;
  /**
   * This storey's rooms with the floor under each clear-height band (as {@link headroom}) and the area
   * the German Wohnflächenverordnung counts of it (WoFlV §4: from 2 m in full, 1–2 m half), with the
   * column totals; where a room's use, a deduction or its coverage is not known, the counted area (and
   * any total that needs it) is withheld with the reason. Present **only when requested**
   * (`facts: ["woflv"]`). See {@link WoflvFacts}.
   */
  woflv?: WoflvFacts;
  /** All problems from parse/link/resolve, with UTF-16 spans and codes. */
  diagnostics: Diagnostic[];
  /**
   * The plan's `keep` invariants (ADR 0033), each measured against the resolved plan: one row
   * per keep in source order, every storey's by level and then the plan's (`stacked`), with its
   * signed residual in mm. Present **only when the plan declares a keep**, and last.
   */
  keeps?: KeepSummary[];
}
