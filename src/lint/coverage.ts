/**
 * The lint coverage report (plan-soundness PS2.13): which rule families ran on a plan, which
 * were skipped and why, and which rooms no use-reading rule could judge.
 *
 * A rule that declines to judge something says so through ONE typed seam,
 * {@link import("./context.js").LintContext.skip}: a {@link LintSkipReason} and, when the
 * skip is about one room, that room. The family is never passed by the rule: it is the
 * {@link import("./context.js").LintRule.family} the rule declares, attached by the fold in
 * `src/lint.ts`, so a rule cannot file a skip under another family's name. Nothing here reads
 * a diagnostic's text, and nothing here changes what `lint()` returns: the report comes from
 * {@link import("../lint.js").lintWithCoverage}, beside the diagnostics, never inside them.
 *
 * **Adding a family or a reason** (the hook for later cards): add the id to {@link LintFamily}
 * and its words to {@link FAMILY_NOUN}, or the reason to {@link LintSkipReason} and its words to
 * {@link SKIP_WHY}; both tables are `Record`s over the union, so the compiler refuses a member
 * with no words. Then call `ctx.skip(reason, room?)` at the exact line where the rule declines.
 * Two reasons are reserved for families not built yet and have no caller: `no-brief`
 * (intent-given sizes, PS4.4) and `no-operable-window-data` (escape-window checks, PS2.16).
 * `no-dwelling` (declared dwellings, PS2.14) has one caller so far: the one-main-double-bedroom
 * arm of `W_ROOM_TOO_NARROW` on a multi-storey plan (PS5.2).
 *
 * `describe()` never reads any of this.
 */

import type { RRoom } from "../ir.js";
import { nameOrId } from "../element-name.js";

/** The rule families, in the order their first rule appears in `LINT_RULES`. */
export type LintFamily =
  | "rooms"
  | "furniture"
  | "reachability"
  | "doors"
  | "circulation"
  | "classification"
  | "annotation"
  | "vertical"
  | "orientation"
  | "outdoor"
  | "privacy"
  | "openings"
  | "daylight"
  | "contents"
  | "enclosure"
  | "stairs";

/**
 * Why a rule declined to judge. A room-level reason is filed with the room; a plan-level one
 * without.
 */
export type LintSkipReason =
  /** The room has no `uses` and its label classifies to no use (`roomUses` is empty). */
  | "no-uses"
  /** The calling program left the codes out (`skip`, `LintOptions`): a choice of the caller's, not of the plan's. */
  | "caller-skipped"
  /** A `squat_wc`, whose sides `W_WC_SIDE_CLEARANCE` does not measure: its figure was read for a
   *  seated WC (RM9.1031). */
  | "squat-pan"
  /** The plan declares no `site`, so no window has a compass facing. */
  | "no-site"
  /** The plan's `site` writes neither a `street` nor a `hemisphere` (only a `boundary` or a
   *  `ground`, RM-D144), so it names no equator side. */
  | "no-orientation"
  /** A vertical run on a plan with one storey: there is no other storey to match it on. */
  | "single-storey"
  /** A window on a curved wall edge of the room is attributed to no room (PS0.12). */
  | "arc-window-unattributed"
  /** The room's only glass looks onto a room with a side left open, such as a roofed porch. Light comes in
   *  there, and how far it reaches is not worked out (RM9.1016). */
  | "window-onto-open-porch"
  /** The rule measures a rectangle and declines a polygon room rather than its bounding box. */
  | "non-rectangular-room"
  /** The storey has no way in (no exterior door, no shaft arrival), so no walk is measured. */
  | "no-entrance"
  /** A person arrives on the storey by stairs, lifts or escalators alone, and none of them has floor in
   *  front of the side it is stepped off on (a lift: on any side, `src/lift-sides.ts`), so no walk starts (RM9.532). */
  | "arrival-no-floor"
  /** Reserved: an intent brief is needed (PS4.4). No caller yet. */
  | "no-brief"
  /** Rooms must be grouped into declared dwellings (PS2.14) for the rule to judge: filed by the
   *  one-main-double-bedroom arm of `W_ROOM_TOO_NARROW` on a multi-storey plan (PS5.2). */
  | "no-dwelling"
  /** Reserved: windows carry no operable-sash data (PS2.16). No caller yet. */
  | "no-operable-window-data"
  /** Every door to the outside opens onto a balcony or terrace, which the privacy rules do not
   *  count as a way in (the access graph and the walk do). */
  | "balcony-only-entrance"
  /** A stair drawn as flights and landings, which the rule reads in part: the head of the flight
   *  from below is not read where the stops of its shaft do not match (either stop, a straight flight
   *  beside a block included), or a caller's ruleset leaves `W_STAIR_TOO_STEEP` more riser counts to
   *  try than it tries (`MAX_RISER_TRIES`, `src/lint/stair-facts.ts`). */
  | "block-stair"
  /** The check needs a usable wall axis at the door or a known inside face. */
  | "unsupported-host-geometry"
  | "curved-approach"
  /** A room that is a kitchen and also the living room holds no kitchen fixture, so
   *  the rule cannot tell which end of it is the kitchen. */
  | "no-kitchen-fixtures"
  /** The storey's walls enclose more regions, or more nested or crowded ones, than the face
   *  rules' counted budget measures (`src/analyze/wall-faces.ts`, charged before the work), or
   *  its rooms meet in more pairs than `W_BOUNDARY_NO_WALL`'s step budget compares (cap
   *  `room-pairs`), or its walls, openings and furniture cost most of that budget to index and query
   *  (cap `wall-index`). With the cap `point-tests` it is also filed where what stands near was too much to
   *  read: the wall ends `W_WALL_END_SHORT` had not reached and the regions `W_FLOOR_UNASSIGNED` had not are
   *  not judged, and `W_EXTERIOR_RING_OPEN` judges nothing on the storey when an end of its shell is one of them. */
  | "enclosure-budget"
  /** An exterior wall has a free end on the storey, so a partition could belong to its open shell. */
  | "open-exterior-run"
  /** The floor supporting a partition beyond the exterior shell could not be measured. */
  | "unmeasured-floor"
  /** The storey has more than one way in and names no main entrance (PS0.10: a tie, no
   *  candidate, or an upper storey), so a route is judged from every exterior door. */
  | "no-main-entrance"
  /** The lint run spent its count of quoted fixture sets to re-lint (`MAX_HINT_VERIFICATIONS`,
   *  `src/lint/defining.ts`), so a later room's hint quotes none (PS2.17). For a door or opening,
   *  the search for a checked position along its wall ran out of steps. For a hand-written dimension,
   *  the search for a verified offset reached its storey allowance. */
  | "hint-budget"
  /** The plan reads as a building people do not live in (`dwellingReading`,
   *  `src/analyze/dwelling.ts`: a café or clinic label; or, with no bedroom or living room, an
   *  office use or a shop, lobby or reception label), so a rule that describes a defect of a
   *  home declines (PS2.18). Not `no-dwelling`, which waits
   *  for declared dwellings (PS2.14). `residential-basic` judges every plan as a dwelling. */
  | "non-dwelling"
  /** The storey's drawing is past the drawing budget (`MAX_DRAW_UNITS`, `src/draw-budget.ts`) or a
   *  cap of the drawing's meter (`src/draw-meter.ts`, the room-label relocation's among them), or its
   *  annotation texts and symbols would take more than the counted collision budget
   *  (`MAX_ANNOTATION_WORK`, `src/lint/rules/annotations.ts`), so no collision is measured. */
  | "annotation-budget"
  /** A bedroom holds no `bed` or `double_bed`, so whether it is a single or a double bedroom is
   *  not known and a profile's double-bedroom threshold is not applied (PS5.2; never read from
   *  the label, ADR 0005). Filed only under a profile that sets one. */
  | "no-bed"
  /** A window stands on a curved wall, whose span `W_FURNITURE_OVER_WINDOW` does not measure
   *  (PS2.11b): no tall unit is judged against it. */
  | "curved-window-host"
  /** A curved wall stands near a WC's side, which `W_WC_SIDE_CLEARANCE` does not measure
   *  (PS2.11a): that WC is not judged. */
  | "curved-wc-wall"
  /** The plan writes no storey or wall height, sill or head, so a flight's run is
   *  not judged against a storey height the author never stated (`W_STAIR_TOO_STEEP`, PS2.11e). */
  | "no-storey-height"
  /** A curved wall stands near a stair's landing, which `W_STAIR_NO_LANDING` and
   *  `W_SWING_OVER_STAIR` do not measure (PS2.11e), nor `W_FURNITURE_ON_STAIR` (issue #364): that
   *  landing is not judged. */
  | "curved-landing-wall"
  /** The storey's stair measurements or the separate step meter for the walk between flights
   *  would pass their cap. The affected check declines the storey. */
  | "stair-budget"
  /** A garage has no `door garage` on its perimeter, so `W_GARAGE_TOO_NARROW` has no vehicle
   *  door to measure its depth from (PS2.70); its width is still judged. */
  | "no-vehicle-door"
  /** A WC in an accessible room is more than twice `wcAccessibleSideWallMaxMm` wide, so no side
   *  wall can stand within the figure of its centreline and `W_ACCESSIBLE_WC_SIDE_WALL` does not
   *  judge it (PS2.74): a footprint that size is not a pan the rule reads. */
  | "wide-wc-pan"
  /** `W_OUTDOOR_OVERLAPS_ROOM` compares ground surfaces with rooms after the resolution, with no
   *  meter, so it adds each surface's cost up first (`polygonsOverlapCost`,
   *  `src/geometry/polygon.ts`): past the step budget, the surfaces that no longer fit, in source
   *  order, are not judged. */
  | "outdoor-budget"
  /** A net-area ruleset judged the room on its drawn area: its own net-area measurement was refused
   *  (`MAX_NET_CURVES`, `MAX_NET_PROBE_WORK` or the consistency guard, `src/analyze/net-area.ts`). */
  | "net-area-cap"
  /** A net-area ruleset judged the room on its drawn area: the storey's net-area total was spent on
   *  the rooms before it (`MAX_NET_PLAN_WORK`, `src/analyze/net-area-memo.ts`, U.22). */
  | "net-area-budget"
  /** The empty floor of a walled face did not chain into closed regions
   *  (`src/analyze/unassigned-pieces.ts`), so `W_FLOOR_UNASSIGNED` judged that face by the share
   *  the rooms cover alone, not by whether a person could stand in a piece of it (ARC3). */
  | "enclosure-pieces"
  /** Reading the `dims auto` chains' dimension lines and ticks against the symbols, section marks
   *  and `outdoor` labels would pass their own count (`readChainLines`, `src/lint/rules/annotations.ts`,
   *  card SR7.74g): no chain line on the storey is reported, and every other `W_ANNOTATION_OVERLAP`
   *  report stands. */
  | "chain-line-budget"
  /** Some of an opening's width stands under no declared roof or ceiling plane, on a storey that
   *  declares some or onto which a lower storey's roof is carried, so its written head is compared over the rest only (`opening-head-slope`). */
  | "no-roof-plane"
  /** Two roofs stand over one opening and do not agree, or it leads into a wing, or stands in a wing's
   *  own wall, whose junction with the roof is not declared, so the plane over it is not known (`opening-head-slope`). */
  | "roof-junction"
  /** An opening on a curved wall, whose span the roof planes are not read along (`opening-head-slope`). */
  | "curved-opening-host"
  /** Comparing the storey's opening heads with the roof planes over them, its own or a lower storey's,
   *  passed the step budget: the openings not yet compared are not judged (`opening-head-slope`). */
  | "slope-budget"
  /** A round room, or one with a curved edge, under a roof carried up from a storey below that meets the
   *  floor there: how far the room runs past that line is not measured (`room-past-roof`). */
  | "curved-room-under-roof"
  /** Two roofs of one storey below are carried over the same floor of a room, so which of them is its
   *  ceiling is not known (`room-past-roof`). */
  | "overlapping-roofs"
  /** Reading the roofs carried onto the storey, or the rooms against their lines, passed the step budget:
   *  what was not yet read is not judged (`room-past-roof`, `floor-unassigned`), and the ends of the exterior
   *  walls are reported as if no roof met them (`exterior-ring-open`). */
  | "roof-line-budget"
  /** A stair arrives where two roofs of the storeys below stand over it, or where some of it has no single
   *  roof over it (outside the roof's ring, by another roof's eaves or under another roof), so the clear
   *  height over it is not measured (`stair-under-roof`). */
  | "stair-roof-unclear"
  /** More work on the storey's doors, voids and stairs than `door-onto-void` allows. */
  | "door-void-budget"
  /** A stair arrives under a roof with no planes (an eaves outline), of its storey or one between, that keeps the
   *  roof of a storey below from it, so the clear height over it is not measured (`stair-under-roof`); the
   *  reason `describe --facts headroom` gives a room there. */
  | "roof-outline"
  /** The storey's roof pairs still to compare when the step meter ran out. */
  | "roof-conflict-budget"
  /** A curved wall crosses the space in front of a sink, basin or WC, so which side of it a fixed piece
   *  or an appliance near that front stands on is not measured (`W_FURN_CLEARANCE`, RM9.438): it is not judged. Under a ruleset's own
   *  deeper figure, so it is for any fixture and a free-standing piece (RM9.955). */
  | "curved-front-wall"
  /** A plugin draws a `column` with no `size`, so there is no rectangle to measure a fixture's front, a
   *  declared `clear` zone (RM9.377), a WC's side, a door's swing or a walk to (RM9.469). */
  | "unsized-column"
  /** Reading the columns and walls in front of the storey's fixtures passed the step budget: a declared
   *  `clear` zone or a front not yet read is measured to no column, and an appliance is reported as if
   *  no wall hid it (`furn-clear-declared`, `furn-clearance`). */
  | "front-budget"
  /** Comparing the storey's pieces with one another or with its walls and polygon rooms passed the step
   *  budget (`pairAllowance`, `src/lint/storey-allowance.ts`): the pieces the rule had not reached are not judged. */
  | "furniture-budget"
  /** Reading which rooms the storey's demolished walls leave joined passed the step budget
   *  (`src/analyze/demolished-runs.ts`; RM9.543): no rule reports how a room is reached there. */
  | "open-run-budget"
  /** The passages demolished walls leave open, or the key routes past them, take too many cells to search for a
   *  way around (`src/analyze/open-run-widths.ts`; RM9.543): a walk there is judged at the passage's width. */
  | "way-around-budget"
  /** The street/path check fell back to treating walkable ground as open (RM1.3e). */
  | "closed-ground-budget"
  /** The step-metered rules spent what one `lint()` run may over the storeys of a plan
   *  (`MAX_LINT_PLAN_STEPS`, `src/lint/plan-steps.ts`): what the rule had not yet read on the storey is not
   *  judged. Each rule it stopped has an entry of its own, which names the rule's `codes`. */
  | "plan-budget"
  /** A door stands on a landing of one stair and another stair is on the storey: how high that one
   *  stands against the landing is not worked out, so the door is judged against its own stair only
   *  (`swing-over-stair`, `stair-side-entry`; RM9.480). Or its leaf meets, in plan, that of a door which
   *  stands at another level, or one parks across the other's doorway: the two may share part of their
   *  height, which is not worked out either (`swing-obstructed`, `leaf-across-doorway`). */
  | "landing-door"
  /** Reading where the storey's columns stand, clear of its walls, or what walls and sliding doors a leaf opens
   *  towards, passed the step budget: a door's leaf not yet read is compared with none (`swing-obstructed`; RM9.469). */
  | "column-budget"
  /** An opening that writes a `head` stands under, or in a room under, a roof with planes of a storey below that is not read up to
   *  it: hips on a wall ring, a `roof polygon`, a storey with no written `height` between, or a roof outline with no
   *  planes that keeps it from the room. Its head is not compared with that roof (`opening-head-slope`; RM9.290). */
  | "roof-not-carried"
  /** A stair arrives over the roof of a storey below with a storey between that writes no `height`, so how far
   *  that roof stands above the floor is not known (`stair-under-roof`); `roof-not-carried` in the `stairs` fact. */
  | "stair-roof-height"
  /** The bed-head rule measures windows on axis-aligned walls only. */
  | "oblique-window-host"
  /** An outward probe could be in an enclosed courtyard that was not checked. */
  | "walled-courts-budget"
  /** The storey's direct arrivals are known but the search for transfers could not finish. */
  | "arrival-budget"
  /** An opening check stopped before it could finish this storey. */
  | "opening-budget";

/** What each family checks, as the human coverage line names it. */
export const FAMILY_NOUN: Readonly<Record<LintFamily, string>> = {
  rooms: "room checks",
  furniture: "furniture checks",
  reachability: "reachability",
  doors: "door checks",
  circulation: "circulation walk",
  classification: "use classification",
  annotation: "annotation checks",
  vertical: "storey matching",
  orientation: "orientation",
  outdoor: "outdoor checks",
  privacy: "privacy checks",
  openings: "opening checks",
  daylight: "daylight",
  contents: "room contents",
  enclosure: "enclosure checks",
  stairs: "stair checks",
};

/** Why a reason stops a rule, as one clause. */
export const SKIP_WHY: Readonly<Record<LintSkipReason, string>> = {
  "no-uses": "no classified use",
  "no-site": "the plan declares no site",
  "no-orientation": "the site names no street or hemisphere",
  "single-storey": "the plan has one storey",
  "arc-window-unattributed": "a window on a curved wall is attributed to no room",
  "window-onto-open-porch":
    "a window or glazed door looks onto a room with an open side, and how far daylight reaches there is not worked out",
  "non-rectangular-room": "the rule measures rectangles only",
  "no-entrance": "the storey has no way in",
  "arrival-no-floor": "no stair, lift or escalator that reaches the storey has clear floor where a person steps off it",
  "block-stair": "a stair drawn as flights and landings is read in part",
  "no-brief": "no brief is given",
  "no-dwelling": "no dwelling is declared",
  "no-operable-window-data": "windows carry no operable-sash data",
  "balcony-only-entrance": "the only way in is a balcony or terrace door",
  "unsupported-host-geometry": "the wall at the door has no usable axis or the inside face is unclear",
  "curved-approach":
    "something stands near a wide doorway in a tightly curved wall, where the clear floor in front of it is not measured",
  "no-kitchen-fixtures": "the room holds no kitchen fixtures to locate the kitchen",
  "enclosure-budget": "too much wall geometry to measure",
  "open-exterior-run": "an exterior wall with a free end leaves the building shell ambiguous",
  "unmeasured-floor": "the supporting floor beyond the exterior shell could not be measured",
  "no-main-entrance": "no main entrance could be named",
  "hint-budget": "the run checked as many quoted fixture placements as it may, so later hints quote none",
  "non-dwelling": "the plan reads as non-residential",
  "annotation-budget": "the drawing is too large to measure for collisions",
  "no-bed": "the bedroom holds no bed to tell a single from a double",
  "curved-window-host": "a window stands on a curved wall, which the rule does not measure",
  "curved-wc-wall": "a curved wall stands beside a WC, which the rule does not measure",
  "no-storey-height": "the plan states no storey height",
  "curved-landing-wall": "a curved wall stands near a stair's landing, which the rule does not measure",
  "stair-budget": "too many stairs, doors and walls on the storey to measure",
  "no-vehicle-door": "the garage has no vehicle door to measure its depth from",
  "wide-wc-pan": "a WC in an accessible room is too wide for a side wall to stand within the figure",
  "outdoor-budget":
    "some ground surfaces and rooms have too many vertices to compare, so those surfaces are not judged",
  "net-area-cap": "the room's net area could not be measured, so its drawn area was read",
  "net-area-budget": "the storey's net-area work was spent on the rooms before it, so its drawn area was read",
  "enclosure-pieces":
    "the empty floor of a walled region could not be split into pieces, so only the share the rooms cover was judged",
  "chain-line-budget":
    "the dimension chains' lines are too much work to read against the symbols, section marks and ground labels, so no chain line is reported; the other collision checks still run",
  "no-roof-plane": "part of an opening's width stands under no declared roof plane to compare its head with",
  "roof-junction":
    "two roofs, or a roof and an undeclared wing, meet over an opening, so which plane is over it is not known",
  "curved-opening-host": "an opening stands on a curved wall, whose head is not compared with the roof planes",
  "slope-budget": "too many openings and roof planes on the storey to compare",
  "curved-room-under-roof":
    "a room with a curved edge under the roof of a storey below is not measured against the line where that roof meets the floor",
  "overlapping-roofs": "two roofs of a storey below stand over the same floor of a room, so its ceiling is not known",
  "roof-line-budget": "too much roof, room and wall geometry to read the roof of the storeys below against this floor",
  "stair-roof-unclear":
    "a stair arrives where two roofs, of its storey or of one below, or the edge of one, stand over it, so the headroom over it is not measured",
  "door-void-budget": "too many doors, voids and stairs to compare on this storey",
  "roof-outline":
    "a stair arrives under a roof outline with no planes, which keeps the roof of the storeys below from it, so the headroom over it is not measured",
  "roof-conflict-budget": "too many roof faces or pairs to compare on this storey",
  "curved-front-wall": "a curved wall crosses the space in front of a sink, basin or WC",
  "unsized-column": "a column drawn by a plugin has no size to measure to",
  "front-budget": "too many fixtures, columns and walls on the storey to read what stands in front of each",
  "furniture-budget":
    "too much furniture, or too many walls and doors round it, to compare it all on this storey, so the pieces not yet reached are not judged, or a reach-in closet is judged as a room to walk into",
  "plan-budget":
    "the plan's storeys together take more steps to check than one run may, so what was not yet read there is not judged",
  "landing-door":
    "a door on a stair landing is not compared with the storey's other stairs or with a door at another level",
  "column-budget": "too many columns, walls and doors on the storey to read what stands in the way",
  "roof-not-carried":
    "an opening's head is not compared with the roof of a storey below that has hips, is a `roof polygon`, stands under a storey with no written height or is kept from the room by a roof outline",
  "stair-roof-height":
    "a stair arrives over the roof of a storey below, and a storey between writes no height, so the headroom over the stair is not measured",
  "open-run-budget":
    "too many demolished walls on the storey to read which rooms they leave joined, so how a room is reached is not judged",
  "way-around-budget":
    "the passages demolished walls leave open are too many or too long to look for a wider way around, so a walk is judged at the width of the doors and passages on it",
  "closed-ground-budget":
    "too much ground geometry to check which barriers cut off the street or path, so walkable ground is treated as open",
  "oblique-window-host": "a window stands on an angled wall, which the bed-head check does not measure",
  "walled-courts-budget":
    "courtyard access could not be checked, so a door into a closed courtyard may count as an entrance",
  "arrival-budget":
    "the step limit stopped the transfer search, so routes from stairs, lifts and escalators were not fully checked",
  "opening-budget": "the step limit stopped the opening-overlap check on this storey",
  "caller-skipped": "the calling program left them out",
  "squat-pan": "a squat WC's sides are not measured, since the figure was read for a seated WC",
};

/**
 * Which of the enclosure rules' counted caps refused a storey, for an `enclosure-budget` skip
 * (`src/analyze/wall-faces.ts`; `room-pairs`: `W_BOUNDARY_NO_WALL`'s step budget, the pairs of
 * rooms it had not compared when it ran out; `wall-index`: the same budget, when it ran out building the
 * index of the walls, openings and furniture the pairs are read against, or that index and its
 * queries had spent more than half of it). One reason id, with the cap as a typed detail, so
 * the words name the cap that tripped and no new id appears in any text.
 */
export type EnclosureBudgetCap =
  "regions" | "nested-regions" | "room-region-pairs" | "point-tests" | "room-pairs" | "wall-index";

/** The words for each {@link EnclosureBudgetCap}; they replace {@link SKIP_WHY}'s for that skip. */
export const ENCLOSURE_CAP_WHY: Readonly<Record<EnclosureBudgetCap, string>> = {
  regions: "too many walls or walled regions to measure",
  "nested-regions": "too many walled regions nested in one place to measure",
  "room-region-pairs": "too many room–region pairs to measure",
  "point-tests": "too many point tests to measure",
  "room-pairs": "too many rooms meeting one another to compare every shared boundary",
  "wall-index": "walls, openings or furniture too many or too long to index for comparing the rooms' shared boundaries",
};

/** One recorded skip, as the fold collects it. */
export interface SkipNote {
  /** The `LintRule.name` that filed it. */
  rule: string;
  family: LintFamily;
  reason: LintSkipReason;
  /** Preserve the existing explanation when only slanted straight walls were skipped. */
  straightHost?: boolean;
  /** The search for walls that stand in a run stopped (`spansOn`, `./in-line-run.ts`), whichever rule asked for it. */
  inRun?: boolean;
  /** The room the skip is about; absent for a plan-level skip. */
  room?: RRoom;
  /** The storey, on a multi-storey plan. */
  level?: number;
  /** For an `enclosure-budget` skip, the cap that tripped. */
  cap?: EnclosureBudgetCap;
  /** The codes a rule was held from, when it judged its others: the rule itself is then not skipped. */
  codes?: readonly string[];
}

/** One reason a family skipped, with the rooms it skipped for it. */
export interface LintCoverageSkip {
  reason: LintSkipReason;
  /** {@link SKIP_WHY} for the reason, or {@link ENCLOSURE_CAP_WHY} for the cap that tripped. */
  why: string;
  /** For a plan, transfer or wall-end budget skip, the codes the stopped rule raises on these storeys; for a
   *  `caller-skipped` one, the codes the caller left out. */
  codes?: string[];
  /** For an `enclosure-budget` skip, the cap that tripped (the machine field). */
  cap?: EnclosureBudgetCap;
  /** The rooms, named as a person would (label, else id); absent for a plan-level skip. */
  rooms?: string[];
  /** The same rooms' ids, in the same order: the machine field. */
  roomIds?: string[];
  /** The storey of a room-level skip, on a multi-storey plan. */
  level?: number;
  /** The storeys a plan-level skip was filed on, present only when some storey did not. */
  levels?: number[];
}

/** One family's coverage on this plan. */
export interface LintCoverageFamily {
  family: LintFamily;
  /**
   * `ran`: nothing skipped. `skipped`: every rule of the family filed a plan-level skip on
   * every storey, so the family judged nothing. `partial`: anything between (some rooms
   * skipped, or some of its rules).
   */
  status: "ran" | "partial" | "skipped";
  /** Absent when `status` is `ran`. */
  skipped?: LintCoverageSkip[];
}

/** A room whose use no vocabulary entry and no `uses` gives. */
export interface LintUnclassifiedRoom {
  /** As a person would name it: its label, else its id. */
  name: string;
  id: string;
  level?: number;
}

/** What `lintCoverage()` returns: purely additive to the lint diagnostics. */
export interface LintCoverage {
  families: LintCoverageFamily[];
  unclassifiedRooms: LintUnclassifiedRoom[];
}

/**
 * Fold the recorded notes into the report. `families` lists every family of `rules` once, in
 * the order its first rule appears. Rooms keep the order their notes arrived in (source order,
 * rule by rule), and a room appears once per (family, reason, storey). A plan-level reason is
 * one entry whatever the number of storeys that filed it, with `levels` only when some storey
 * did not. `storeys` is how many storeys were linted: a family is `skipped` only when every
 * one of its rules filed a plan-level skip on every storey.
 */
export function foldCoverage(
  rules: readonly { name: string; family: LintFamily; codes?: readonly string[] }[],
  notes: readonly SkipNote[],
  unclassified: readonly LintUnclassifiedRoom[],
  storeys: number,
): LintCoverage {
  const families: LintCoverageFamily[] = [];
  const codesOf = (n: SkipNote) => n.codes ?? rules.find((r) => r.name === n.rule)?.codes ?? [];
  for (const family of [...new Set(rules.map((r) => r.family))]) {
    const mine = notes.filter((n) => n.family === family);
    if (mine.length === 0) {
      families.push({ family, status: "ran" });
      continue;
    }
    const groups = new Map<string, LintCoverageSkip>();
    const planLevels = new Map<string, Set<number>>();
    const planRuns = new Set<string>();
    /** The rooms each group already lists: a storey can note thousands. */
    const listed = new Set<string>();
    for (const n of mine) {
      // The plan's total can stop several rules of a family, on different storeys: one entry each.
      const wallEnd = n.reason === "opening-budget" && (!!n.inRun || n.rule !== "opening-overlap");
      const whole = n.reason === "plan-budget" || n.reason === "arrival-budget" || wallEnd;
      const asked = n.reason === "caller-skipped";
      const key = n.room
        ? `${n.reason}|room|${n.level ?? ""}|${whole ? codesOf(n).join(" ") : ""}`
        : `${n.reason}|plan|${whole ? [n.rule, ...(n.inRun ? ["in-run"] : []), ...(n.codes ?? [])].join(" ") : (n.cap ?? "")}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          reason: n.reason,
          why:
            whole && n.rule === "expect-unfulfilled"
              ? "the work budget ran out before all built-in checks finished, so the remaining expectations were not judged"
              : n.reason === "hint-budget" && (family === "openings" || family === "doors")
                ? "too many moves along a wall or door changes to check, so later ones are not offered"
                : n.reason === "hint-budget" && (family === "stairs" || family === "circulation")
                  ? "too many ways to lengthen a stair or clear a walk to check, so later hints name less"
                  : n.reason === "hint-budget" && family === "annotation"
                    ? "the step limit stopped the offset search, so some overlapping dimensions have no suggested move"
                    : n.cap
                      ? ENCLOSURE_CAP_WHY[n.cap]
                      : SKIP_WHY[n.reason],
          ...(n.cap ? { cap: n.cap } : {}),
          ...(whole ? { codes: [...codesOf(n)] } : asked ? { codes: [] } : {}),
          ...(n.room ? { rooms: [], roomIds: [] } : {}),
          ...(n.room && n.level !== undefined ? { level: n.level } : {}),
        };
        if (wallEnd)
          g.why =
            n.rule === "opening-past-wall-end" && !n.inRun
              ? "the step limit stopped the wall-end check for openings on this storey"
              : "the step limit stopped the search for walls that stand in openings on this storey";
        if (n.straightHost) g.why = "the door's wall is angled or curved";
        groups.set(key, g);
      } else if (n.reason === "unsupported-host-geometry" && !n.straightHost) {
        // A mixed group reports the local test even when a straight wall was seen first.
        g.why = SKIP_WHY[n.reason];
      }
      // One entry for all the caller left out of the family, each code once whatever the storeys.
      if (asked) for (const c of codesOf(n)) if (!g.codes!.includes(c)) g.codes!.push(c);
      if (!n.room) {
        if (!n.codes) planRuns.add(`${n.rule}|${n.level ?? ""}`);
        if (n.level !== undefined) {
          const ls = planLevels.get(key) ?? new Set<number>();
          planLevels.set(key, ls.add(n.level));
        }
      } else if (!listed.has(`${key}\u0000${n.room.id}`)) {
        listed.add(`${key}\u0000${n.room.id}`);
        g.rooms!.push(nameOrId(n.room));
        g.roomIds!.push(n.room.id);
      }
    }
    for (const [key, ls] of planLevels) if (ls.size < storeys) groups.get(key)!.levels = [...ls];
    const ruleCount = new Set(rules.filter((r) => r.family === family).map((r) => r.name)).size;
    families.push({
      family,
      status: planRuns.size >= ruleCount * storeys ? "skipped" : "partial",
      skipped: [...groups.values()],
    });
  }
  return { families, unclassifiedRooms: [...unclassified] };
}

/** A family that did not fully run, and why: what `validate --strict --json` says of it. */
export interface SkippedCheck {
  family: LintFamily;
  /** `skipped`: the family judged nothing. `partial`: some rooms, storeys or rules were not judged. */
  status: "partial" | "skipped";
  /** Each reason once. The rooms, storeys and codes are in `lint --json`'s `coverage`. */
  skipped: Pick<LintCoverageSkip, "reason" | "why">[];
}

/** The families of a report that did not fully run, without their rooms, so its size has a bound. */
export function skippedChecks(c: Pick<LintCoverage, "families">): SkippedCheck[] {
  const out: SkippedCheck[] = [];
  for (const { family, status, skipped = [] } of c.families) {
    if (status === "ran") continue;
    const reasons = new Map(skipped.map(({ reason, why }) => [`${reason}|${why}`, { reason, why }]));
    out.push({ family, status, skipped: [...reasons.values()] });
  }
  return out;
}

/** `A`, `A and B`, `A, B and C`. */
function andList(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** `"A"`, `"A" and "B"`, `"A", "B" and "C"`. */
const quotedList = (names: readonly string[]): string => andList(names.map((n) => `"${n}"`));

/**
 * The one human line for a report with any skip, or `null` when nothing was skipped and no
 * room is unclassified. Rooms are named by label, so an id appears only where a room has no
 * label, as in every lint message. Unclassified rooms are named once, with the families that
 * skipped them, rather than once per family; on a multi-storey plan each is named with its
 * storey, so the count always equals the names listed.
 */
export function coverageLine(c: LintCoverage): string | null {
  const parts: string[] = [];
  const noUses: LintFamily[] = [];
  for (const f of c.families) {
    for (const s of f.skipped ?? []) {
      if (s.reason === "no-uses") {
        if (!noUses.includes(f.family)) noUses.push(f.family);
        continue;
      }
      const lv = s.levels ?? (s.level !== undefined ? [s.level] : []);
      const on = lv.length > 0 ? ` on level${lv.length === 1 ? "" : "s"} ${andList(lv.map(String))}` : "";
      const rooms = s.rooms ? ` for ${quotedList(s.rooms)}` : "";
      const codes = s.codes?.length ? ` ${andList(s.codes)}` : "";
      parts.push(`${FAMILY_NOUN[f.family]}${codes}${rooms}${on} (${s.why})`);
    }
  }
  if (noUses.length > 0 && c.unclassifiedRooms.length > 0) {
    const named = c.unclassifiedRooms.map((r) => `"${r.name}"${r.level !== undefined ? ` on level ${r.level}` : ""}`);
    const n = named.length;
    parts.push(
      `${andList(noUses.map((f) => FAMILY_NOUN[f]))} for ${n} room${n === 1 ? "" : "s"} with no classified use (${andList(named)})`,
    );
  }
  if (parts.length === 0) return null;
  return `lint coverage: skipped ${parts.join("; ")}.`;
}
