/**
 * The ordered rule list `lint()` folds over. ORDER IS CONTRACT: the emitted
 * diagnostic array is pinned by tests and diffed by agents, so append new rules
 * where they belong in the reading order rather than re-sorting.
 */

import type { LintRule } from "../context.js";
import { expectUnfulfilled } from "./expectations.js";
import { aliasMatch } from "./alias-match.js";
import { bedHeadAtWindow } from "./bed-head-at-window.js";
import { annotationOverlap, scaleWithoutPaper, thicknessUnplaced, titleOverflow } from "./annotations.js";
import { roomNoClearPath } from "./circulation.js";
import { dimInside, dimOverlap, dimTextMismatch, openingNotDimensioned, overallNotDimensioned } from "./dims.js";
import { circuitousPath, pathTooNarrow } from "./circulation-facts.js";
import {
  accessibleWcNoSeat,
  accessibleWcSideWall,
  furnitureOverWindow,
  hobFridgeGap,
  hobNoLanding,
  hobUnderWindow,
  wcSideClearance,
} from "./clearances.js";
import {
  doorClearance,
  doorNearCorner,
  exitApproachBlocked,
  leafAcrossDoorway,
  leafTooWide,
  pocketRun,
  swingObstructed,
} from "./doors.js";
import { doorOntoVoid } from "./door-onto-void.js";
import { doorwayBlocked } from "./doorway.js";
import { bedUndersized, footprintTransposed } from "./footprint.js";
import { exteriorDoorOntoRoof, noEntrance } from "./entrance.js";
import {
  fixtureBackToRoom,
  fixtureFloating,
  fixtureWrongRoom,
  furnClearance,
  furnitureOverlap,
  furnitureWallCollision,
} from "./furniture.js";
import {
  boundaryNoWall,
  exteriorRingOpen,
  floorUnassigned,
  roomOutsideShell,
  wallEndShort,
  wallOutsideShell,
} from "./enclosure.js";
import { furnitureOnVoid } from "./floor-gaps.js";
import {
  furnClearDeclared,
  seatDrawnTwice,
  seatFacingAway,
  seatFacingWall,
  seatSpacing,
} from "./furniture-relations.js";
import {
  connectorAmbiguous,
  openingAtJunction,
  openingLongerThanWall,
  openingOverlap,
  openingPastWallEnd,
} from "./openings.js";
import { openingHeadSlope } from "./opening-head.js";
import { perRoomRules } from "./per-room.js";
import { corridorDrawnInside, entranceIntoPrivate, roomViaPrivate, wetRoomDoor } from "./privacy.js";
import { reachability } from "./reachability.js";
import { roomPastRoof } from "./room-past-roof.js";
import { stairUnderRoof } from "./stair-under-roof.js";
import { roofConflict } from "./roof-conflict.js";
import { stairNoTransfer } from "./stair-transfer.js";
import { habitableNoWindow, labelPieceMissing, roomMissingDefining, tableNoSeat } from "./room-contents.js";
import { balconyNoDoor, outdoorOverlapsRoom } from "./outdoor.js";
import { roomNotEquatorFacing } from "./site.js";
import { shaftFootprintMismatch, stairDirMismatch, stairUnmatched } from "./vertical.js";
import {
  furnitureOnStair,
  stairHeadVoid,
  stairNoLanding,
  stairNoVoid,
  stairRiserTooHigh,
  stairSideEntry,
  stairTooSteep,
  swingOverStair,
} from "./stairs.js";

export const LINT_RULES: readonly LintRule[] = [
  perRoomRules,
  furnitureOverlap,
  furnClearance,
  fixtureFloating,
  fixtureWrongRoom,
  furnitureWallCollision,
  reachability,
  swingObstructed,
  doorwayBlocked,
  doorClearance,
  roomNoClearPath,
  noEntrance,
  // Circulation-quality advisories (ADR 0008) — appended last so existing lint output
  // ordering is unchanged.
  pathTooNarrow,
  circuitousPath,
  // Classification advisory: a room's use inferred from an indirect alias.
  // Appended after the circulation advisories so existing output ordering is unchanged.
  aliasMatch,
  // Orientation advisory: a fixture standing on a wall but facing the wrong way.
  // Appended last, again to leave every existing plan's diagnostic ORDER unchanged.
  fixtureBackToRoom,
  // Annotation advisory: a hand-written dimension line reading inside the building.
  // Appended last for the same reason.
  dimInside,
  // Multi-storey advisory: a vertical run whose id matches nothing on any other
  // storey. Appended last so no existing plan's diagnostic ORDER moves.
  stairUnmatched,
  // Annotation advisory: two hand-written dimensions drawn on top of each other. Appended
  // LAST — every existing plan's diagnostic ORDER has to stay exactly where it was, and a
  // rule that fires only on a `dim` pair can be read at the end of the list.
  dimOverlap,
  // Orientation advisory (the site layer): a habitable room whose windows all miss the
  // equator-facing aspect. Appended LAST, for the same reason as every rule above it —
  // no existing plan's diagnostic ORDER may move — and it cannot fire at all unless the
  // plan declares `site`, so no plan written before it existed can see it.
  roomNotEquatorFacing,
  // Door-vocabulary soundness: a `pocket` door with no wall to slide into.
  // Appended LAST, for the same reason as every rule above it — no existing plan's
  // diagnostic ORDER may move — and it cannot fire at all unless a door names the
  // `pocket` kind, so no plan written before it existed can see it.
  pocketRun,
  // Ground-surface advisories: a terrace laid over a room's floor, and a balcony
  // with no way onto it. Appended LAST, for the same reason as every rule above them —
  // no existing plan's diagnostic ORDER may move — and neither can fire at all unless the
  // plan declares an `outdoor` surface, so no plan written before they existed can see
  // one.
  outdoorOverlapsRoom,
  balconyNoDoor,
  // Drafting advisory: a door jamb leaving less wall between it and a
  // corner than the wall is thick. Appended LAST, for the same reason as every rule
  // above it — no existing plan's diagnostic ORDER may move.
  doorNearCorner,
  // Annotation advisory: an opening on the outside of the building that no
  // `dims auto all` chain measures. Appended LAST, for the same reason as every rule above
  // it, and it cannot fire unless the plan says `dims auto all`.
  openingNotDimensioned,
  // Circulation and privacy (plan-soundness PS2.5–PS2.7): a room reached only through a
  // bedroom or bath, a wet room's door in the wrong place, and a front door into a private
  // room. Appended LAST, in that order, so no existing rule's diagnostic ORDER moves.
  roomViaPrivate,
  wetRoomDoor,
  entranceIntoPrivate,
  // Plan-soundness advisories on openings and the walls around them (PS2.1–PS2.3): an
  // opening at a wall junction, two openings sharing a run, and a connector whose sides do
  // not each lie in one room. Appended LAST, in that order, so no existing plan's
  // diagnostic ORDER moves.
  openingAtJunction,
  openingOverlap,
  connectorAmbiguous,
  // Room-contents advisories (plan-soundness PS2.8, PS2.9): a living room, dining room or
  // kitchen with no window, and a furnished room missing the piece that defines it. Appended
  // LAST, in this order, so no existing diagnostic moves within the array.
  habitableNoWindow,
  roomMissingDefining,
  // Space-enclosure advisories (plan-soundness PS2.4): two rooms with no wall between them,
  // walled floor in no room, and a room outside the building's walls. Appended LAST, in this
  // order, so no existing diagnostic moves within the array.
  boundaryNoWall,
  floorUnassigned,
  roomOutsideShell,
  // Furniture relations (ADR 0029 §6): a declared `clear` zone measured short, and the
  // undeclared PS2.11 seat check (a chair at a table facing away from it). Appended LAST, in
  // this order, so no existing diagnostic moves within the array.
  furnClearDeclared,
  seatFacingAway,
  // Annotation validity (plan-soundness PS2.10): a hand-written dimension whose number is not
  // the span its line measures. Appended LAST so no existing diagnostic moves within the array.
  dimTextMismatch,
  // Annotation collisions on the drawn sheet (plan-soundness PS2.12): a `dims auto` number or a
  // room label printed over a symbol or a label, and a title-block value wider than its row.
  // Drafting only — they read the drawing, never `describe()`. Appended LAST, in this order, so
  // no existing diagnostic moves within the array.
  annotationOverlap,
  titleOverflow,
  // The clearance family (plan-soundness PS2.11a, PS2.11b): a WC whose centreline stands too near
  // a side wall or fixture, and a tall unit standing in front of a window. Appended LAST, in this
  // order, so no existing diagnostic moves within the array.
  wcSideClearance,
  furnitureOverWindow,
  // Clearances (plan-soundness PS2.11c, PS2.11d): a directional piece written with its depth on
  // its long side, and a door's open leaf parked across another doorway's approach. Appended
  // LAST, in this order, so no existing diagnostic moves within the array.
  footprintTransposed,
  leafAcrossDoorway,
  // Stair safety (plan-soundness PS2.11e, the stair bullets, and PS2.34): a door swinging over a
  // flight or its landing, a flight with no landing, a doorway onto its side, a void at its head
  // and a run too short for its storey; then PS2.15, a shaft whose stops do not stand over each
  // other. Appended LAST, in this order, so no existing diagnostic moves within the array.
  swingOverStair,
  stairNoLanding,
  stairSideEntry,
  stairHeadVoid,
  stairTooSteep,
  shaftFootprintMismatch,
  // The clearance remainder (plan-soundness PS2.11e, PS2.46): a hob under a window, a hob with a
  // fridge or tall unit beside it, and a swinging leaf wider than a door is made. Appended LAST,
  // in this order, so no existing diagnostic moves within the array. (`W_DOORWAY_BLOCKED` now also
  // reads leaf-less openings, after every door, inside its own rule.)
  hobUnderWindow,
  hobFridgeGap,
  leafTooWide,
  // An accessible WC's pan far from every side wall (plan-soundness PS2.74). Appended LAST, so no
  // existing diagnostic moves within the array.
  accessibleWcSideWall,
  // Furniture in the clear floor inside an exterior exit (plan-soundness PS2.69), deeper than
  // `W_DOORWAY_BLOCKED`'s landing. Appended LAST so no existing diagnostic moves within the array.
  exitApproachBlocked,
  // A bed drawn under the smallest standard bed (plan-soundness PS2.67). Appended LAST, so no
  // existing diagnostic moves within the array.
  bedUndersized,
  // A wall ending a sliver short of the wall it runs toward (issue #346, G5). Appended LAST, so no
  // existing diagnostic moves within the array.
  wallEndShort,
  // Furniture on a flight or its landing (issue #364, G9). Appended LAST, so no existing diagnostic
  // moves within the array.
  furnitureOnStair,
  // Exterior walls that stand on a room and close nothing (issues #346, #370). Appended LAST, so no
  // existing diagnostic moves within the array.
  exteriorRingOpen,
  // Furniture on a void, a lift shaft or an escalator (checker-reach CR2 group D). Appended LAST, so
  // no existing diagnostic moves within the array.
  furnitureOnVoid,
  // The riser a stair's drawn treads climb on, against its storey (product roadmap RM1.2a, backlog
  // ST.1). Appended LAST, so no existing diagnostic moves within the array.
  stairRiserTooHigh,
  // A room whose label names a catalogued piece it does not hold (product roadmap RM1.2c, ruling
  // RM-D35). Appended LAST, so no existing diagnostic moves within the array.
  labelPieceMissing,
  // A wall-thickness figure `dims auto` leaves undrawn: no station clears the room labels (card AL5,
  // label-crowding). Appended LAST, so no existing diagnostic moves within the array.
  thicknessUnplaced,
  // An exterior door onto the roof of a storey below, with nothing drawn there to stand on (product
  // roadmap RM9.10). Appended LAST, so no existing diagnostic moves within the array.
  exteriorDoorOntoRoof,
  // A dining table in a room with no seat (product roadmap RM9.6, coverage class CV13). Appended
  // LAST, so no existing diagnostic moves within the array.
  tableNoSeat,
  // A flight from the storey below with no void over it on this storey (product roadmap RM9.6,
  // coverage class CV14). Appended LAST, so no existing diagnostic moves within the array.
  stairNoVoid,
  // A sofa or armchair whose front is against a wall (product roadmap RM9.6, coverage class CV08).
  // Appended LAST, so no existing diagnostic moves within the array.
  seatFacingWall,
  // A building's corridor drawn inside the dwelling, so its only way in reads as the balcony
  // (product roadmap RM9.6, coverage class CV16). Appended LAST, so no existing diagnostic moves
  // within the array.
  corridorDrawnInside,
  // A chair or stool on a seat another piece's symbol already draws (showcase card SR7.8). Appended
  // LAST, so no existing diagnostic moves within the array.
  seatDrawnTwice,
  // A hob without the worktop NKBA guideline 17 asks either side of it (product roadmap RM9.6,
  // coverage class CV11). Appended LAST, so no existing diagnostic moves within the array.
  hobNoLanding,
  scaleWithoutPaper,
  wallOutsideShell,
  openingLongerThanWall,
  openingPastWallEnd,
  // A written head against the declared roof and ceiling slopes over it. Appended LAST, so no existing
  // diagnostic moves within the array. A storey whose roofs declare no plane is read under the roofs carried up from
  // the storeys below, and is silent with none.
  openingHeadSlope,
  // A room's floor past the line where the roof of a storey below meets it. Appended LAST, so no existing
  // diagnostic moves within the array; silent on a storey no roof is carried onto.
  roomPastRoof,
  // A stair that arrives under the roof of a storey below, past the line where it meets the floor or with
  // too little headroom at its head. Appended LAST, so no existing diagnostic moves within the array; silent
  // on a storey no roof is carried onto.
  stairUnderRoof,
  roofConflict,
  stairNoTransfer,
  // A stair drawn `dir down` on the storey it climbs from (RM9.533). Appended LAST, so no existing diagnostic moves
  // within the array.
  stairDirMismatch,
  // A door or cased opening with a void right in front of it (RM9.534). Appended LAST, so no existing diagnostic moves
  // within the array.
  doorOntoVoid,
  bedHeadAtWindow,
  // Stools along an island's side with too little of it each (RM9.957). Silent on a plan with no `seating`.
  seatSpacing,
  // An accessible room whose only WC is a squat pan (RM9.1031). Silent on a plan with no `squat_wc`.
  accessibleWcNoSeat,
  // An overall span left off the sheet (RM9.1052).
  overallNotDimensioned,
  expectUnfulfilled,
];

export type { LintContext, LintRule } from "../context.js";
