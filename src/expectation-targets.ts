/**
 * Eligible primary targets for the parser (ADR 0041). Kept off the lint import graph:
 * the compiler must be able to parse an unused component without loading any rules.
 * test/lint-categories.test.ts checks this projection against LINT_CODE_CATEGORIES.
 * Never infer the target from a word in the code, a related span or a hint.
 */
import type { ElementKind } from "./ast.js";

const owners: readonly [readonly ElementKind[], readonly string[]][] = [
  [["room"], [
    "W_ROOM_TOO_SMALL", "W_ROOM_DISCONNECTED", "W_BEDROOM_NO_WINDOW", "W_ROOM_NOT_ENCLOSED",
    "W_ROOM_NO_FIXTURE", "W_GARAGE_TOO_NARROW", "W_ROOM_TOO_NARROW", "W_GARAGE_OPENING_UNDERSIZED",
    "W_BATH_VIA_BEDROOM", "W_ROOM_UNREACHABLE", "W_ROOM_NO_CLEAR_PATH", "W_PATH_TOO_NARROW",
    "W_CIRCUITOUS_PATH", "W_ALIAS_MATCH", "W_ROOM_NOT_EQUATOR_FACING", "W_ROOM_VIA_PRIVATE",
    "W_WET_ROOM_DOOR", "W_HABITABLE_NO_WINDOW", "W_ROOM_MISSING_DEFINING", "W_BOUNDARY_NO_WALL",
    "W_ROOM_OUTSIDE_SHELL", "W_LABEL_PIECE_MISSING", "W_ROOM_PAST_ROOF",
  ]],
  [["furniture"], [
    "W_FURNITURE_OVERLAP", "W_FURN_CLEARANCE", "W_FIXTURE_FLOATING", "W_FIXTURE_WRONG_ROOM",
    "W_FURNITURE_WALL_COLLISION", "W_FIXTURE_BACK_TO_ROOM", "W_SEAT_FACING_AWAY", "W_WC_SIDE_CLEARANCE",
    "W_FURNITURE_OVER_WINDOW", "W_FOOTPRINT_TRANSPOSED", "W_HOB_UNDER_WINDOW", "W_HOB_FRIDGE_GAP",
    "W_ACCESSIBLE_WC_SIDE_WALL", "W_BED_UNDERSIZED", "W_FURNITURE_ON_STAIR", "W_FURNITURE_ON_VOID",
    "W_TABLE_NO_SEAT", "W_SEAT_FACING_WALL", "W_SEAT_DRAWN_TWICE", "W_HOB_NO_LANDING",
  ]],
  [["wall"], ["W_WALL_END_SHORT", "W_EXTERIOR_RING_OPEN", "W_DIM_THICKNESS_UNPLACED", "W_WALL_OUTSIDE_SHELL"]],
  [["outdoor"], ["W_OUTDOOR_OVERLAPS_ROOM", "W_BALCONY_NO_DOOR"]],
  [["dim"], ["W_DIM_INSIDE", "W_DIM_OVERLAP"]],
  [["stair", "elevator", "escalator"], ["W_STAIR_UNMATCHED", "W_SHAFT_FOOTPRINT_MISMATCH"]],
  [["stair", "outdoor"], ["W_STAIR_RISER_TOO_HIGH"]],
  [["stair"], [
    "W_STAIR_NO_LANDING", "W_STAIR_HEAD_VOID", "W_STAIR_TOO_STEEP",
    "W_STAIR_NO_VOID", "W_STAIR_PAST_ROOF", "W_STAIR_HEADROOM_LOW", "W_STAIR_NO_TRANSFER", "W_STAIR_DIR_MISMATCH",
  ]],
  [["door"], [
    "W_SWING_OBSTRUCTED", "W_DOOR_CLEARANCE", "W_POCKET_RUN", "W_DOOR_NEAR_CORNER",
    "W_LEAF_ACROSS_DOORWAY", "W_SWING_OVER_STAIR", "W_LEAF_TOO_WIDE", "W_EXIT_APPROACH_BLOCKED",
  ]],
  [["door", "opening"], [
    "W_DOORWAY_BLOCKED", "W_ENTRANCE_INTO_PRIVATE", "W_CONNECTOR_AMBIGUOUS", "W_STAIR_SIDE_ENTRY",
    "W_EXTERIOR_DOOR_ONTO_ROOF", "W_CORRIDOR_DRAWN_INSIDE", "W_DOOR_ONTO_VOID",
  ]],
  [["door", "opening", "window"], [
    "W_OPENING_NOT_DIMENSIONED", "W_OPENING_AT_JUNCTION", "W_OPENING_OVERLAP",
    "W_OPENING_LONGER_THAN_WALL", "W_OPENING_PAST_WALL_END", "W_OPENING_ABOVE_LINING", "W_OPENING_ABOVE_ROOF",
  ]],
  [["room", "furniture", "stair", "elevator", "escalator", "section", "outdoor"], ["W_ANNOTATION_OVERLAP"]],
];

export function expectationTargets(code: string): readonly string[] | undefined {
  return owners.find(([, codes]) => codes.includes(code))?.[0];
}
