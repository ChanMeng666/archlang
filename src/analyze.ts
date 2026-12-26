/**
 * Shared semantic-analysis layer for the agent-facing tools.
 *
 * {@link describe} (semantic summary) and {@link lint} (architectural rules) both
 * need the same two things: a resolved plan, and a little rectilinear geometry over
 * room rectangles (areas, edge-touch adjacency, "is this opening on that room's
 * wall?"). That logic lives here once — pure, deterministic, zero-dep — so neither
 * tool re-implements geometry and both stay byte-stable.
 *
 * `egressWalk` charges each connector it reads and each open-air probe to the step meter.
 */

import type { CompileOptions } from "./types.js";
import { overlap1d, type BBox } from "./geometry/rect.js";
import {
  ANCHOR_BACK_EDGES,
  BACK_EDGE_ROTATE,
  backCandidateEdges,
  backEdgeForRotate,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
} from "./fixture-orientation.js";

// Room geometry and connector helpers live in `analyze/rooms.ts` and `analyze/connectors.ts` —
// leaves below the resolver, so the sheet modules can read them without a runtime import
// cycle. Re-exported here: this is the analysis surface every importer reads from.
import {
  DEFAULT_TOL,
  roomBox,
  roomRing,
  roomAreaMm2,
  pointInRoomBox,
  ROOM_CONTAINMENT_SLACK_MM,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
} from "./analyze/rooms.js";
import type { RoomBox } from "./analyze/rooms.js";
import {
  EXTERIOR_NODE,
  DEFAULT_CLEAR_ALLOWANCE_MM,
  JAMB_PROBE_INSET_MM,
  connectorFaces,
  connectorConnection,
} from "./analyze/connectors.js";
import type { AccessConnector, AmbiguityPolicy, FaceReading } from "./analyze/connectors.js";
export {
  DEFAULT_TOL,
  roomBox,
  roomRing,
  roomAreaMm2,
  pointInRoomBox,
  ROOM_CONTAINMENT_SLACK_MM,
  pointOnRoomEdge,
  roomsAtPoint,
  doorConnections,
};
export type { RoomBox };
export { EXTERIOR_NODE, DEFAULT_CLEAR_ALLOWANCE_MM, JAMB_PROBE_INSET_MM, connectorFaces, connectorConnection };
export type { AccessConnector, AmbiguityPolicy, FaceReading };

/** Options shared by the analysis tools: a subset of {@link CompileOptions}. */
export type AnalyzeOptions = Pick<CompileOptions, "plugins" | "world">;

// Shared rect math lives in geometry/rect.ts; re-exported here so the many
// existing `from "./analyze.js"` importers keep working unchanged.
export { overlap1d };
export type { BBox };

// Fixture orientation (back edge ⇄ quarter-turn) and per-edge wall backing live in
// `fixture-orientation.ts` — below this layer, so an element module can derive a
// rotation without a cycle through the registry. Re-exported here because this is
// the analysis surface the lint rules, `repair`, and `src/index.ts` read from.
export {
  ANCHOR_BACK_EDGES,
  backCandidateEdges,
  backEdgeForRotate,
  backingWallForRoomEdge,
  BACK_EDGE_ROTATE,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  RECT_EDGES,
  rotateForBackEdge,
};
export type { EdgeBacking, RectEdge } from "./fixture-orientation.js";

/**
 * A room's NET internal area in mm²: its own shape less every part of it a wall's band
 * covers (`describe().rooms[].net_area_m2`, the room schedule's NET AREA column), or
 * `undefined` when it is omitted. Beside {@link roomAreaMm2}, never instead of it: the rule
 * lives in `analyze/net-area.ts`, and takes the storey's bands from `netAreaBands`.
 */
export { netAreaBands, roomNetAreaMm2 } from "./analyze/net-area.js";

// The access graph's own file (card RM9.510): the playground's compiler chunk takes whole files, and no compile
// but an accessible one reads it. Its values are imported from there; only the types are named here.
export type {
  AccessEdge,
  AccessRoomNode,
  MainEntranceBasis,
  MainEntranceFact,
  AccessGraph,
  ShaftArrivalSeed,
} from "./analyze/access-graph.js";
export type { StoreyGround } from "./analyze/ground-walk.js";
