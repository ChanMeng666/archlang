/**
 * The Plan JSON wire shape (`version: 1`): every row interface and {@link PlanJson} itself. All
 * coordinates are millimetres; areas m² (moved verbatim from `src/plan-json.ts`, which re-exports
 * every name it exported).
 *
 * Invariant: type-only, so importing it adds no edge to the runtime import graph. It holds no
 * code, so it charges nothing to the step meter.
 */

import type {
  ArcDirWord,
  AutoDimsMode,
  ClearZone,
  CompassWord,
  FenceStyle,
  FurnitureAnchor,
  SeatingSide,
  SectionKind,
  Hemisphere,
  KeepGrade,
  OutdoorKind,
  RailEdge,
  RailSide,
  UseKind,
  VerticalDir,
} from "../ast.js";
import type { FloorMaterial } from "../hatches.js";
import type {
  DoorHinge,
  DoorKind,
  DoorLift,
  DoorSlideDir,
  DoorSwingBuilding,
  DoorSwingDir,
  TitleField,
  WallStatus,
  WindowKind,
} from "../grammar/tokens.js";
import type { PaperOrientation, PaperSize } from "../sheet.js";
import type { VerticalKind } from "../vertical.js";
import type { RoomType } from "./room-types.js";

export interface PointJson {
  x: number;
  y: number;
}

/** `arc (x,y) radius R [cw|ccw] [major]`, on the point the edge arrives at: {@link WallPointJson}. */
export interface WallArcJson {
  radius: number;
  /** As the reader sees it on the sheet. Absent means `ccw`, as in `.arch`; output always writes it. */
  dir?: ArcDirWord;
  /** The long way round. Written only when true. */
  major?: boolean;
}

/**
 * A wall vertex. `arc` says the edge ARRIVING here is curved, so a wall's first point cannot carry
 * one. `x`/`y` stay the edge's end, so a reader that ignores `arc` sees the chord. Absent on every
 * straight edge, so a straight wall's payload is unchanged.
 */
export interface WallPointJson extends PointJson {
  arc?: WallArcJson;
}

/** `paper <size> <orientation>`: the sheet, beside the effective `scale`. */
export interface PaperJson {
  size: PaperSize;
  /** Absent on input means `landscape`, as in `.arch`; output always writes it. */
  orientation?: PaperOrientation;
  /**
   * The plan wrote no `scale`, so the sheet fitted one. The document's `scale` is then that fit, and
   * on input it is not written back, so the way back fits again and stays auto-fitted.
   */
  scale_auto?: boolean;
}

/**
 * The marker on a FLATTENED row of a payload that carries `components`/`instances` (PS3.9):
 * the `place`d instance the row was born inside. Such a row is the instance's element in plan
 * coordinates under its dotted id, for a reader that only wants geometry; on input it is
 * skipped, because the `place` the instance prints re-creates it, so an edit to it is ignored
 * (its `id` must carry the instance's namespace, so a root row cannot be marked and lost by
 * mistake; a dimension has no id). Absent on every other row,
 * and on every row of a payload without `instances`.
 */
export interface InstanceMark {
  instance?: string;
}

/** A room's `floor boards <width>x<length> joint <j> along <deg> origin (x,y)` field. */
export interface FloorBoardsJson {
  /** Board face width, mm (> 0). */
  width: number;
  /** Stock length, mm (> 0). */
  length: number;
  /** Clear gap between long edges, mm (>= 0). */
  joint: number;
  /** Board direction, degrees clockwise from +x (y down). */
  along: number;
  /** A point on a board's centre line. */
  origin: PointJson;
}

export interface RoomJson extends InstanceMark {
  id?: string;
  /** The fields of this row whose value the plan did not write (RM9.1024): `id` named here is the one
   *  the plan gave a statement that wrote none. On input it is not written back where the plan would
   *  give the statement the same id again, so the statement comes back writing none. */
  defaults?: "id"[];
  label?: string;
  room_type: RoomType;
  uses?: UseKind[];
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * An explicit, implicitly-closed simple polygon of ≥3 vertices — the room's
   * floor when it is not a rectangle. Present on OUTPUT for a `room polygon`, and
   * honoured on INPUT, where it replaces `x`/`y`/`width`/`height` (which stay on output
   * as the polygon's bounding box, so a rect-only reader still sees a truthful extent).
   */
  polygon?: PointJson[];
  /**
   * A ring's curved edges (card ARC2), one entry per edge of {@link RoomJson.polygon}: entry `k` is
   * the edge from vertex `k` to vertex `k + 1` (the last, the closing edge back to the first),
   * `null` where it is straight. Present only on a ring with an arc; a ring with one needs only two
   * vertices. A reader that ignores it sees the chords. Honoured on input.
   */
  arcs?: Array<WallArcJson | null>;
  /**
   * `circle at (x,y) radius R` (RM9.989): the centre and radius of a circular room. Emitted, beside
   * the 48-sided `polygon` a reader that ignores it sees, only where the plan's `grid` would move a
   * vertex of that polygon on the way back, and so change the room's outline and area. On input it
   * is the room, and `polygon`, `x`, `y`, `width` and `height` are then not read.
   */
  circle?: { x: number; y: number; radius: number };
  /** `floor <pattern>` as written (RM3.1): the hatch the room's floor is drawn with. Emitted only
   *  when the source writes one, so every other payload is unchanged; honoured on input. */
  floor?: FloorMaterial;
  /** `floor boards …`: the board field, as resolved (plan frame, the direction in
   *  [0, 180)). Emitted only on a room that writes one; honoured on input. Never beside `floor`. */
  floor_boards?: FloorBoardsJson;
  /** `floor_offset <mm>`: signed height relative to this storey's floor. Omitted when not written. */
  floor_offset?: number;
  /** Output-only: floor area in m² (2 dp) — exact (shoelace) for a polygon. Ignored on input. */
  area?: number;
  /** Output-only: the room's floor ring — the rectangle's four corners, or the polygon. */
  floor_polygon?: PointJson[];
}

/** The `walls from rooms` statement, as written (ADR 0028 §3). */
export interface WallsFromRoomsJson {
  exterior: number;
  partition: number;
  except?: string[];
  /** `open [id=] between A and B [width]` clauses: the openings they derive are not
   *  listed in `openings`. */
  open?: Array<{ between: [string, string]; id?: string; width?: number }>;
  /** `between A and B thickness t` clauses. */
  between?: Array<{ between: [string, string]; thickness: number }>;
  /** `status <s>` (B3a): the status of every wall the statement derives. Only when written. */
  status?: WallStatus;
  /**
   * How many rows of this frame's `openings` the statement is written after (RM9.595): the opening an
   * `open` clause derives stands among the plan's openings where the statement does, and it has
   * no row. Emitted only when an `open` clause derives one after a written opening, on a plan that
   * places no instance at its root; absent, the statement is written before them all. A number past the
   * last row means after them all.
   */
  after_openings?: number;
}

export interface WallJson extends InstanceMark {
  id?: string;
  /** Free-form category (e.g. `exterior`, `partition`); also a door/window host ref. */
  category?: string;
  points: WallPointJson[];
  thickness?: number;
  /**
   * How tall the wall stands, in mm (v1.35, the vertical datum layer) — a VERTICAL
   * height, not a plan extent.
   *
   * It is spelled `height` because that is the `.arch` clause it round-trips to, and a
   * model writing this payload has to produce that word. Do not read it as the sibling of
   * {@link RoomJson.height} / {@link FurnitureJson.height}, which are y-axis extents in
   * plan: a wall is a polyline and has no such extent.
   *
   * Emitted only when the plan authored a height somewhere, so every payload written
   * before this layer is byte-identical; honoured on input.
   */
  height?: number;
  /**
   * The fields above whose value the plan did not write (RM9.995): `height` named here is the
   * storey's, which the wall inherits. On input a field named here is not written back, so a wall
   * that wrote no `height` comes back writing none. Absent when the wall wrote its own.
   */
  defaults?: ("height" | "id")[];
  /**
   * `status existing|demolish|new` (preview-and-remodel B3a): what becomes of the wall in a
   * remodel. Emitted only when the source writes it, and honoured on input; absent is `existing`.
   * A `demolish` wall is listed here (it is drawn) but encloses nothing, hosts nothing and counts
   * in no area, so it is in no `edges`/`input_graph` fact as a wall.
   */
  status?: WallStatus;
  /**
   * `face left|right` and the two points measured along that face (RM9.928). Emitted, beside the
   * centreline in `points`, on the measured walls of a plan or component body where two of them
   * change thickness on one face, or where the end of one only lies against another wall (RM9.1106): neither
   * can be read off centrelines. On input it is the run `planJsonToArch` writes back, and `points` is then not read.
   */
  face?: { side: "left" | "right"; points: [PointJson, PointJson] };
  /** Whether the polyline closes into a loop. */
  closed?: boolean;
  /** Hatch material (omitted when the default poché). */
  material?: string;
  material_scale?: number;
  material_angle?: number;
}

/** Where along a named wall an opening attaches (percentage / mm / `center`). */
export interface OpeningOnJson {
  wall: string;
  at: string;
}

/** {@link OpeningJson.relation}: exactly one of `between` and `edge`. */
export interface OpeningRelationJson {
  between?: [string, string];
  edge?: string;
  at?: string;
}

export interface OpeningJson extends InstanceMark {
  kind: "door" | "window" | "opening";
  id?: string;
  /** The point its statement gives, on the plan's grid; the opening itself stands on its wall's line.
   *  Not read when `on` or `relation` is present. */
  x?: number;
  y?: number;
  /**
   * Wall-attached placement (alternative to `x`/`y`). Emitted, beside the written `x`/`y` and the
   * host's category in `wall`, for an opening the plan itself (or a component's body) places `on
   * <wall> at <pos>` (RM9.995): `wall` is the name as written and `at` the position with its number
   * evaluated. One measured `to jamb` has it on a wall with a written id (RM9.867): `wall` is that
   * id, and `at` the measure with its gap in millimetres. On input it is the placement
   * `planJsonToArch` writes back, and `x`/`y` are then not read.
   */
  on?: OpeningOnJson;
  /**
   * A relational placement as written (ADR 0028 §5): `between` two rooms or `edge`, a room
   * edge (`r.top`), with the `at` position text when one is written (its offset as a number when
   * it reads a name the document does not carry, such as a `let`). Emitted, beside the
   * written `x`/`y`, only for a relational opening of the plan itself (one inside a `place`d
   * instance is exported by its coordinates, as every instance element is, and so is one
   * positioned `at axis <label>`, since Plan JSON carries no axes); on input it is
   * the placement `planJsonToArch` writes back, and `x`/`y` are then not needed.
   */
  relation?: OpeningRelationJson;
  width: number;
  /** Host wall by id or category. */
  wall?: string;
  hinge?: DoorHinge;
  swing?: DoorSwingDir;
  /**
   * `swing inward|outward` as written (building-relative), beside the wall-relative `swing` it
   * resolved to. Emitted only for a door of the plan itself that wrote the word (one inside a
   * `place`d instance is exported by its resolved `swing`, as `relation` is by coordinates); on
   * input it is the clause `planJsonToArch` writes back, and `swing` is then not read.
   */
  swing_building?: DoorSwingBuilding;
  /**
   * The door's kind — `door_kind`, not `kind`, because `kind` already discriminates
   * door/window/opening here. Emitted only when it is not the default `hinged`, so
   * every payload a pre-v1.25 plan produces is byte-identical.
   */
  door_kind?: DoorKind;
  /** A window's kind (`window_kind`, for the reason `door_kind` is not `kind`). Emitted only when
   *  one was written, as a window's `hinge` is. */
  window_kind?: WindowKind;
  /** Which way a sliding-family panel travels to open. */
  slide?: DoorSlideDir;
  /** How far the panel is drawn open, 0–1. A drawing fact; nothing measured reads it. */
  open?: number;
  /** Where a `garage` door's open panel goes, as written; `lift_high` is the length after `high`. */
  lift?: DoorLift;
  lift_high?: number;
  /** One leaf's own width and what the door leaves to walk through, in mm, each only as written. */
  leaf?: number;
  clear_opening?: number;
  /** `true` on a door inside a reflecting `place` frame — the FRAME's reflection (the IR's
   *  `_mirror`, which a sliding door's track choice reads), not the leaf's handedness.
   *  Absent otherwise; `planJsonToArch` refuses it (`E_JSON_MIRROR`), since source has no
   *  per-door `mirror`. */
  mirror?: boolean;
  /**
   * Bottom of the glazing above this storey's floor, in mm — `window` only. `0` is
   * legal and means a floor-length window. Emitted only when the plan authored a height
   * somewhere; honoured on input.
   */
  sill?: number;
  /** Top of the opening above this storey's floor, in mm; beside a room with `floor_offset`, above the higher floor
   *  next to it. Same gating, and never on an `opening` that writes none: it ends at the top of its wall. Must sit
   *  above {@link OpeningJson.sill} and no higher than the host wall. */
  head?: number;
  /** The fields above whose value the plan did not write (RM9.995): `head` named here is the
   *  default that applied, and on input it is not written back. Absent when the statement wrote it. */
  defaults?: ("head" | "id")[];
  /** `window` only: where its frame stands in the thickness of its wall, as written. `mm` is the distance from the face
   *  `from` names (`outside`, `inside` or a room's id) to the near side of the frame. */
  reveal?: { from: string; mm: number };
  /** `window` only: the frame's depth across the wall, in mm, as written. */
  frame?: number;
}

/**
 * One fixture.
 *
 * `x`/`y`/`width`/`height` are always the RESOLVED plan-space footprint, so a reader
 * that only wants to know where the piece ended up can stop there. The placement
 * clause beside them — `centered`/`anchor` (with `room`), or `against_wall` — is the
 * one the author WROTE, and it is what `planJsonToArch` re-emits, because a derived
 * coordinate re-authored as `at (x,y)` is re-snapped by `grid` and lands somewhere
 * else (see {@link import("./ir.js").FurnitureAuthored}). A payload carrying both is
 * not contradictory: the clause is the statement, the coordinates are its result.
 *
 * The one place the two frames differ is `against wall`, whose `.arch` `size` is
 * wall-relative (along × depth) while `width`/`height` here stay plan-axis. `rotate`
 * carries the derived quarter-turn, so the emitter un-turns them; a hand-written
 * payload that gives `against_wall` without `rotate` is read exactly as before.
 */
export interface FurnitureJson extends InstanceMark {
  /** An implicitly closed footprint in place of a rectangular placement. */
  polygon?: PointJson[];
  category: string;
  id?: string;
  room?: string;
  /** The fields of this row whose value the plan did not write (RM9.1024): `id` named here is the one
   *  the plan gave a statement that wrote none. On input it is not written back where the plan would
   *  give the statement the same id again, so the statement comes back writing none. */
  defaults?: "id"[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotate?: number;
  /** `true` on every fixture inside a reflecting `place` frame — the FRAME's reflection,
   *  which the quarter-turn `rotate` cannot carry, not the glyph's handedness, so a
   *  symmetric symbol carries it too. Absent otherwise; `planJsonToArch` refuses it
   *  as the `mirror` clause. */
  mirror?: boolean;
  /** Room-relative placement: centre the fixture inside `room`. */
  centered?: boolean;
  /** Room-relative placement: anchor the fixture to a corner/edge of `room`. */
  anchor?: FurnitureAnchor;
  inset?: number;
  /** Measure the anchored edge(s) from the backing wall's inner FACE rather than the
   *  room rectangle's centerline edge (`anchor <a> flush`). Emitted only when the
   *  author wrote it, so every payload a flush-free plan produces is unchanged. */
  flush?: boolean;
  /** Wall-anchored placement: back the fixture onto a wall by id/category. */
  against_wall?: string;
  segment?: number;
  /** A segment selector as written (`north`, `containing r.left`, PS3.5); `segment` is then
   *  the index it resolved to. Re-emitted in place of the number, so the source round-trips. */
  segment_select?: string;
  offset?: number;
  side?: "left" | "right";
  /** Edge-anchored placement (`against <room>.<edge>`, ADR 0029 §2): the dotted room edge.
   *  `offset` above is its offset; `width`/`height` stay plan-axis, as for `against_wall`. */
  against_edge?: string;
  /** `facing <id>` (ADR 0029 §3): re-emitted instead of the resolved `rotate`. Exported for a
   *  piece of the root plan only; a placed instance's piece exports its `rotate`. */
  facing?: string;
  /** `clear front|sides|left|right <mm>` (ADR 0029 §4), as declared. `left` and `right` are the
   *  piece's own, and neither stands beside `clear_sides`. */
  clear_front?: number;
  clear_sides?: number;
  clear_left?: number;
  clear_right?: number;
  /** `clear corners` beside `clear_front` and a side. */
  clear_corners?: boolean;
  /** The `allow <kind> [within <mm>]` clauses of those zones, as declared. */
  clear_allow?: { [Z in ClearZone | "corners"]?: ClearAllowJson[] };
  /** The `seating` clause of an island: one row today. */
  seating?: SeatingJson[];
  /** The `drain channel` clause of a shower. */
  drain?: DrainJson;
  /** The points of its back line (`back`), which place the piece with `depth` and `side`. `polygon` beside them is the
   *  outline they come to, for a reader, as `x`, `y`, `width`, `height` and `rotate` are. */
  back?: PointJson[];
  /** With `back`: how deep the piece is. */
  depth?: number;
  /** The `sections` block of a tall cabinet. Its `height` is over the floor: the piece's own is a plan size. */
  sections?: SectionsJson;
  label?: string;
}

/** `sections height <mm> { <kind> height <mm> … }`, from the floor up. The heights add up to `height`. */
export interface SectionsJson {
  height: number;
  items: { kind: SectionKind; height: number }[];
}

/** `seating <edge> stools <n> overhang <mm> [clear behind <mm>]`. The stools' places are worked out again on import. */
export interface SeatingJson {
  /** A rectangle's own side, read before `mirror` and `rotate`. */
  side?: SeatingSide;
  /** The two ends of one straight edge of a `polygon`, in either order. */
  from?: PointJson;
  to?: PointJson;
  stools: number;
  overhang: number;
  clear_behind?: number;
}

/** `drain channel <edge> [offset <mm>] [length <mm>]`. Where the channel lies is worked out again on import. */
export interface DrainJson {
  kind: "channel";
  /** The shower's own side, read before `mirror` and `rotate`. */
  edge: SeatingSide;
  /** From that edge to the near side of the grate; absent is 0. */
  offset?: number;
  /** The grate's length; absent is the edge less 100 mm at each end. */
  length?: number;
}

/** A kind of piece that may stand in a declared clear zone. */
export interface ClearAllowJson {
  kind: string;
  /** How far (mm) from the piece's back edge it may reach; never on `front`. */
  within?: number;
}

export interface DimJson extends InstanceMark {
  from: PointJson;
  to: PointJson;
  offset?: number;
  text?: string;
  /** `true` on a dimension inside a reflecting `place` frame — the FRAME's reflection (the
   *  IR's `_mirror`, which sets the side a zero-offset call-out's number reads on).
   *  Absent otherwise; `planJsonToArch` refuses it (`E_JSON_MIRROR`). */
  mirror?: boolean;
  /**
   * Rows with one number were drawn by one `dim` statement (a `for` loop's chain). Emitted only where the
   * dimension warnings would differ had each row a statement of its own; on input such rows are written back as
   * one `dim` in a loop, so they are not reported against each other (RM9.953).
   */
  statement?: number;
  /**
   * `dim faces|clear` with the two points as written, where one of them has no wall to measure to
   * (`W_DIM_NO_WALL`): `from` and `to` are the points it came to. On input it is the run that is written back,
   * and `from`/`to` are then not read (RM9.953).
   */
  measure?: DimMeasureJson;
  /**
   * `dim diameter <room>` (RM9.989): the id of the circular room this call-out measures, where that room
   * carries its `circle` and the statement writes no `offset` and no `text` but the figure the circle gives. `from`, `to` and `text` are what it came to. On input the statement is written
   * back where a room of this frame has that id and a `circle`, so `dims auto` letters the circle once;
   * `from`, `to`, `offset` and `text` are then not read.
   */
  diameter?: string;
}

/** {@link DimJson.measure}. */
export interface DimMeasureJson {
  kind: "faces" | "clear";
  from: PointJson;
  to: PointJson;
}

export interface ColumnJson extends InstanceMark {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * `outdoor [id=] <kind> (at (x,y) size WxH | polygon …) [label "…"] [rail …] [steps …]` (RM3.1, PS0.21): a
 * ground surface outside the building. Not a room: it is in no `rooms` row, no area total and no
 * `input_graph` fact, and ends no `edges` row (a door onto `water` has none). `x`/`y`/`width`/`height` are the resolved extent (a polygon's
 * bounding box), as on a room.
 */
export interface OutdoorJson extends InstanceMark {
  id?: string;
  /** The fields of this row whose value the plan did not write (RM9.1024): `id` named here is the one
   *  the plan gave a statement that wrote none. On input it is not written back where the plan would
   *  give the statement the same id again, so the statement comes back writing none. */
  defaults?: "id"[];
  /** The ground surface word (`lawn`, `paving`, `balcony`, …), as `describe().outdoor[].kind`. */
  kind: OutdoorKind;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** The ring of the `polygon` spelling; replaces `x`/`y`/`width`/`height` on input. */
  polygon?: PointJson[];
  label?: string;
  /**
   * A balcony's `rail` clause as written, resolved to the sides it rails (`[]` is `rail none`); on
   * input the clause's own words (`all`, `none`) are accepted too. Emitted only when the source
   * writes the clause: a derived rail is left out and derived again on the way back.
   */
  rail?: RailEdge[];
  /** The `steps` clause: outside steps off one side of the rectangle, outside `x`/`y`/`width`/`height`. */
  steps?: OutdoorStepsJson;
}

/** `steps down|up <side> risers <n> going <mm> [drop <mm>]` on an `outdoor` row; lengths in mm. */
export interface OutdoorStepsJson {
  dir: "down" | "up";
  side: RailSide;
  risers: number;
  going: number;
  drop?: number;
}

/** `fence [id=] [picket|panel|post] { (x,y) … [close] }` (RM3.1, PS0.21): a boundary line on the
 *  ground. Not a wall: it hosts no opening and is in no `walls` row. */
export interface FenceJson extends InstanceMark {
  id?: string;
  /** Absent on input means `picket`, as in `.arch`; output always writes it. */
  style?: FenceStyle;
  points: PointJson[];
  closed?: boolean;
}

/**
 * One `keep` (ADR 0033, PS4.10): an invariant the plan declares and `compile()` checks. `targets` are
 * written as the statement writes them (`a.right`, `p`, `p segment 1`, `west.liv.left`), in its
 * order; `mm` is the evaluated length of `offset` (from the second target), `min clear` and `fixed`.
 * A keep that reads an axis, another storey or the lot has no row (`dropped`: `keep`).
 */
export interface KeepJson {
  form: "align" | "equal" | "offset" | "min clear" | "fixed";
  /** `equal` alone: what it compares. */
  measure?: "width" | "depth";
  targets: string[];
  mm?: number;
  /** As written; absent means `hard`. */
  grade?: KeepGrade;
}

/** One optional string per `TITLE_FIELDS` word. */
export type TitleJson = { [K in TitleField]?: string };

/**
 * One run of vertical circulation drawn on this storey (output-only, RM9.12): a `stair`, an
 * `elevator` shaft or an `escalator`, under the id `describe().verticals[]` lists it by. The same
 * id on another storey's document is the same shaft. No row carries {@link InstanceMark}: a
 * component's body has no member for a run, so nothing would regenerate a marked one. Ignored on input: the statement itself is
 * still reported in `dropped`, because the document cannot write it back.
 */
export interface VerticalJson {
  kind: VerticalKind;
  id: string;
  /** `dir up|down` as declared on this storey; absent on an `elevator`. */
  dir?: VerticalDir;
  /**
   * The floor the run stands on, as rings of plan coordinates (mm), each implicitly closed: one
   * rectangle, or for a stair written as flights and landings one rectangle per piece in climbing
   * order (a flight first, then landing and flight in turn; a stair that ends on winders ends on a
   * landing). The pieces, never their bounding box, which on a turning stair holds floor that is
   * no stair. A run inside a `place`d instance is listed under its dotted id, its rings already
   * carried into plan coordinates.
   */
  footprint: PointJson[][];
}

/**
 * One hole in this storey's floor plate (`void`), output-only (RM9.12), under the id
 * `describe().voids[]` lists it by. Unlike a run's, the id joins nothing across storeys: each storey
 * numbers its unnamed voids from `void_1`. Ignored on input, and still reported in `dropped`.
 */
export interface VoidJson {
  id: string;
  /** The hole as rings of plan coordinates (mm), each implicitly closed. Always one ring: the
   *  rectangle's four corners, or the ring of the `polygon` spelling as written, never its
   *  bounding box. An array of rings so it reads as {@link VerticalJson.footprint} does. */
  footprint: PointJson[][];
}

/** One connector edge (output-only), from the modeled door/opening access graph. */
export interface EdgeJson {
  from: string;
  to: string;
  via: "door" | "opening";
  /** `front` when it connects the exterior (an entrance); else `interior`. */
  type: "interior" | "front";
}

/** A component's body as one instance resolved it: the root's row arrays, in LOCAL names
 *  and coordinates (PS3.9). */
export interface PlanBodyJson {
  rooms: RoomJson[];
  walls: WallJson[];
  walls_from_rooms?: WallsFromRoomsJson;
  openings: OpeningJson[];
  furniture: FurnitureJson[];
  dims?: DimJson[];
  columns?: ColumnJson[];
  outdoor?: OutdoorJson[];
  fences?: FenceJson[];
  keeps?: KeepJson[];
}

/**
 * `component <name>`, carried as the body its first instance resolved to: the arguments are
 * already applied, so the record has no parameters. Instances that resolved to other bodies (other
 * arguments) add them to `variants`, in the order first placed (RM3.1); on input the component
 * prints with one parameter that selects the body, so every instance keeps the component's name.
 */
export interface ComponentJson {
  name: string;
  body: PlanBodyJson;
  /** The other bodies its instances resolved to; absent when they all resolved to `body`. */
  variants?: PlanBodyJson[];
}

/** `place <component>() as <name> at (x,y) [rotate r] [mirror m]`; the fields of
 *  `describe().instances`, and which body it resolved to. */
export interface InstanceJson {
  name: string;
  component: string;
  /** The body this instance resolved to: `n` is `variants[n - 1]` of its component, and absent is
   *  the component's `body`. */
  variant?: number;
  at: PointJson;
  rotate?: 90 | 180 | 270;
  mirror?: "x" | "y";
}

export interface PlanJson {
  version: 1;
  plan: string;
  units: "mm";
  grid?: number;
  /** The effective scale: as written, or the one the sheet fitted ({@link PaperJson.scale_auto}). */
  scale?: string;
  /** The sheet. Emitted only when the plan declares `paper`, so every other payload is unchanged. */
  paper?: PaperJson;
  north?: "up" | "down" | "left" | "right" | { deg: number };
  /**
   * `site { street … [hemisphere …] }` — the building's relation to its street. Emitted
   * only when the plan declares one, so every existing payload is byte-identical, and
   * accepted on input because Plan JSON is a ROUND-TRIP surface: without it
   * `compile --from-json` would silently drop the site and every derived fact with it.
   */
  site?: { street: CompassWord; hemisphere?: Hemisphere };
  /**
   * `dims auto [overall|rooms|walls|all]` — which automatic dimension chains the render
   * draws. A plan-level SETTING, like `grid`/`scale`/`north`/`site`, and emitted only when
   * the plan declares one, so every pre-existing payload is byte-identical. It is here
   * because it is load-bearing on OUTPUT: the chains it synthesizes grow the drawing
   * extent, so dropping the word silently reflows the whole sheet (a plan that declares
   * `dims auto all` and one that declares nothing render different bytes with no
   * diagnostic). `dims[]` beside it is the unrelated list of EXPLICIT `dim` statements;
   * the two compose exactly as they do in `.arch`.
   */
  dims_auto?: AutoDimsMode;
  /** Draw the derived fixture schedule. No table cells are authored here. */
  schedule_fixtures?: boolean;
  /**
   * The plan's default floor-to-floor storey height, in mm — the `height <mm>`
   * plan setting. Emitted only when the plan authored a height somewhere, so every
   * existing payload is byte-identical, and accepted on input because Plan JSON is a
   * ROUND-TRIP surface: without it `compile --from-json` would silently drop the datum and
   * hand every wall the 3000 default back.
   *
   * Plan JSON is a SINGLE-STOREY projection (the lowest level of a multi-storey plan), so
   * there is no per-level height here and no elevation.
   */
  storey_height?: number;
  /** The fields above whose value the plan did not write (RM9.995): `storey_height` named here is
   *  the default, and on input it is written back only where nothing else in the document writes a
   *  height (the document then still reads as one whose plan states heights). */
  defaults?: "storey_height"[];
  /** Output-only enrichments (ignored on input). */
  room_count?: number;
  total_area?: number;
  room_types?: RoomType[];
  rooms: RoomJson[];
  walls: WallJson[];
  /**
   * The `walls from rooms` statement (ADR 0028 §3), as written: present only on a plan that
   * has one. The walls it derives are NOT in `walls` (they have no author-facing id); a
   * consumer that needs their drawn pieces reads `describe(source, { facts: ["walls"] }).walls`.
   */
  walls_from_rooms?: WallsFromRoomsJson;
  openings: OpeningJson[];
  furniture: FurnitureJson[];
  dims?: DimJson[];
  columns?: ColumnJson[];
  /** The ground surfaces (`outdoor`), in source order. Emitted only when the plan has one, so
   *  every other payload is unchanged (RM3.1). */
  outdoor?: OutdoorJson[];
  /** The fence runs, in source order. Emitted only when the plan has one (RM3.1). */
  fences?: FenceJson[];
  /** The keeps this storey declares and the document can hold, in source order. Emitted only when
   *  there is one, so every other payload is unchanged (PS4.10). */
  keeps?: KeepJson[];
  /**
   * The components the plan's `place`d instances were made from, each as its resolved body
   * (PS3.9). Emitted, with {@link PlanJson.instances} and the rows' `instance` markers, on a storey
   * that places an instance (RM3.1), unless it nests a `place` or places an imported component:
   * those stay flattened and are reported (`dropped`: `place`). On input each prints as a
   * `component` and each instance as a `place`, where its marked rows stand among the root rows.
   */
  components?: ComponentJson[];
  /** The `place`d instances, in source order; present exactly when `components` is. */
  instances?: InstanceJson[];
  title?: TitleJson;
  /** Output-only: the stairs, lift shafts and escalators drawn on this storey, in source order, each
   *  with the floor it stands on. Emitted only when the storey draws one, so every other payload is
   *  unchanged (RM9.12). */
  verticals?: VerticalJson[];
  /** Output-only: the holes in this storey's floor plate, in source order. Emitted only when the
   *  storey declares one (RM9.12). */
  voids?: VoidJson[];
  /** Output-only: connector edges from the access graph. A door that opens onto `water` with nothing
   *  walkable drawn over it joins nothing there, so it has no edge. This key and `input_graph` are
   *  absent on a storey whose demolished walls were too many to read (`describe().access`'s
   *  `open_runs_omitted`): a graph without them would say that rooms are parted. */
  edges?: EdgeJson[];
  /** Output-only: interior-door adjacency dict, keyed by room id. */
  input_graph?: Record<string, string[]>;
}
