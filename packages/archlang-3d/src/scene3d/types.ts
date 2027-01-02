/**
 * Scene3D v1: a renderer-independent, plan-aligned 2.5D scene read off a resolved plan
 * (archlang-3d plan §3.5, appendix A). Plan axes: x right, y DOWN; z up. Every length is an
 * integer number of micrometres ({@link Um}); handedness is resolved only by exporters.
 *
 * Version 1 (card RM9.77): `Roof.form` is no longer always `"flat"`, which a reader of version 0 would
 * take for granted, so the version says so. Everything else it adds is optional: a roof's `planes` and
 * `fields`, a wall's `heightAuthored`, a storey's `carried`.
 *
 * Mirrored by `scene3d.schema.json` and checked by `validateScene3D`; a test holds the three
 * together on the whole corpus.
 */

/** Integer micrometres (mm × 1000). */
export type Um = number;
/** `[x, y]` in micrometres, plan axes. */
export type Pt = [Um, Um];
/** A closed ring, no repeated last vertex. */
export type Ring3 = Pt[];
export interface Polygon {
  outer: Ring3;
  holes?: Ring3[];
}

export type Provenance = "authored" | "derived" | "default" | "user-param";

/** The plan element a Scene3D item was read from. `span` is its UTF-16 span in the source. */
export interface Source {
  kind: string;
  id: string;
  span?: [number, number];
}

/** One entry of the assumption ledger: every value the plan did not state (ADR 0005). */
export interface Assumption {
  kind: string;
  id?: string;
  field: string;
  value: unknown;
  provenance: Provenance;
  rule: string;
}

/** A terrain triangle's corner: plan x, plan y, and its height on the levels' z. */
export type TerrainCorner = [Um, Um, Um];

/** The ground as the author's triangles, in the order written, each with its corners as written. */
export interface Terrain {
  triangles: Array<[TerrainCorner, TerrainCorner, TerrainCorner]>;
  /** The storeys (`Level.level`, ascending) whose outdoor surfaces, fences, posts and furniture stand on it. */
  levels: number[];
  /** The lowest and the highest ground along the outer walls; absent when none of them is on the triangles. */
  walls?: [Um, Um];
}

export interface Meta {
  name: string;
  units: "mm";
  tool: { archlang3d: string; archlang: string };
  north?: "up" | "down" | "left" | "right" | number;
  siteBoundary?: Ring3;
  /**
   * The outdoor ground level, on the same z as every `Level.elevation` (above the lowest storey's
   * floor): the plan's `site { ground <mm> }`, which is measured from ±0 (the floor of its
   * `datum level` storey, else the lowest storey), plus that storey's elevation. A plan that writes no
   * `ground` reads as `ground 0`: the datum storey's elevation (ledgered `ground-z-default-0`, or
   * `ground-z-terrain-not-read` when its `site` writes a `terrain`: that is `terrain`'s, never this one height).
   * Written by every build; absent only on a Scene3D written before it. The mesh reads it only
   * beside `groundLevels`.
   */
  groundZ?: Um;
  /**
   * The storeys (`Level.level`, ascending) whose outdoor surfaces, fences, posts and furniture stand on
   * `groundZ` (card RM9.427). Present exactly when the plan writes `site { ground <mm> }`.
   */
  groundLevels?: number[];
  /** The plan's `site { terrain }` (card RM9.428); absent when it writes none, or one too large to build. */
  terrain?: Terrain;
  params?: Record<string, unknown>;
  assumptions: Assumption[];
}

export interface Floor {
  id: string;
  source: Source;
  polygon: Polygon;
  uses?: string[];
  /** The room's authored `room … floor <word>` (the core's `RRoom.floor`, card RM8.7), absent when
   *  the plan wrote none: the finish the floor is laid in, before any default by `uses`. */
  pattern?: string;
  /** How far (µm) the floor finish is lifted because it overlaps an earlier room's (V-GEO-05,
   *  `W3D_FLOOR_OVERLAP`): 0.5 mm per step, absent when it overlaps none. */
  lift?: Um;
}

/**
 * A wall's OWNED region after the core's joinery (H1), one polygon per connected piece, with the
 * openings NOT removed: each opening lists its cut, and the geometry stage removes it from every
 * piece it covers, keeping the sill and lintel.
 */
export interface Wall {
  id: string;
  source: Source;
  category?: string;
  material?: string;
  footprint: Polygon[];
  /** The same pieces with every opening's cut removed: the wall between each opening's sill and head. */
  body: Polygon[];
  height: Um;
  /**
   * `true` when the plan writes this wall's own `height` (card RM9.77, ruling RM-D291); absent on a
   * wall that takes its storey's. A written height stands through a declared roof; the storey's
   * follows its underside.
   */
  heightAuthored?: true;
  /**
   * The wall's centreline as written, an arc in chords, a closed wall's back at its first point (card RM9.417):
   * its own length, which its owned region does not tell, because a shared corner is one wall's. Only on a storey
   * with a flat roof over a wall list or polygon.
   */
  line?: Pt[];
  /** For a wall rejoined at the roof cut, the decision on the original body and openings. */
  followsRoof?: boolean;
  thickness: Um;
  /** Ids of the openings whose cut is hosted by this wall. */
  cuts: string[];
}

export type DoorKind = "hinged" | "sliding" | "barn" | "bifold" | "pocket" | "garage" | "double" | "glazed_sliding";

export interface Opening {
  jambForm?: "parallel" | "radial";
  /** A window's inside along the jamb normal, only when the plan's answer and the floor polygons' disagree. */
  floorSide?: 1 | -1 | "both" | "neither";
  /** A window crossing two circles has no single radius recoverable from its cut polygon. */
  hostCircle?: { c: Pt; r: Um };
  id: string;
  source: Source;
  kind: "door" | "window" | "opening";
  doorKind?: DoorKind;
  /** The landing the door stands on. For a door continued in the next wall, top is the combined
   * wall top above this floor. slab means the slab obstructs the landing or the far side of the door.
   * from: on a stair that climbs past storeys, how many storeys over its own the doorway starts in (its
   * sill is at or over that storey's floor), 1 or more; the wall there carries the cut (`<id>#above`). Absent:
   * its own. unbuilt: the landing is over the door's own storey and the doorway could not be opened there, so no
   * wall is cut, no slab opened, and no leaf or frame built (ledgered `landing-door-stops-at-storey-top`). */
  on?: { stair: string; landing: number; top?: Um; slab?: true; from?: number; unbuilt?: true };
  /** The host wall's id. */
  host: string;
  /** The plan footprint the opening removes, from the core's `openingCut`. */
  cut: Ring3;
  centre: Pt;
  /** The two jambs on the host's centreline (the opening's chord along the wall, its tangent on a curve). */
  jambs: [Pt, Pt];
  /** A door's swinging leaves, each `[hinge, far jamb, open tip]` from the core's `doorLeaves` (two
   *  for a `double` door): closed, the leaf runs hinge → far jamb; swung as the plan draws it (`--doors
   *  plan`), hinge → open tip, 90° on. Absent for a kind that sweeps no leaf (sliding, barn, bifold,
   *  pocket, garage). The writer always gives the tip; a pre-A7 Scene3D's 2-point leaf (no tip) still
   *  validates, and its door stays closed under `--doors plan`. */
  leaves?: Array<[Pt, Pt] | [Pt, Pt, Pt]>;
  width: Um;
  sill: Um;
  head: Um;
  hinge?: "left" | "right";
  swing?: "in" | "out";
  slide?: "left" | "right" | "both";
  /** How far the plan draws a door that slides open, 0 to 1 (the core's `open`): on a `sliding`,
   *  `glazed_sliding`, `barn` or `pocket` door only (card RM9.145). Absent (a Scene3D written before
   *  it, or a bypass door whose reflection the core could not say): closed under `--doors plan`. */
  open?: number;
  /** `true` on a `sliding` or `glazed_sliding` door a `place` reflects: its two panels swap tracks. */
  mirror?: true;
  /**
   * Where a `garage` door's open panel goes, only on one that writes `lift` (card RM9.340), from the core's own
   * `lift`: up the wall by `rises` over the head, and `depth` level into the room on the `swing` side. The two add
   * up to the panel's height, `head` − `sill`. The panel is built closed, in sections (`mesh/door-lift.ts`).
   */
  lift?: { rises: Um; depth: Um };
}

export interface Furniture {
  id: string;
  source: Source;
  category: string;
  room?: string;
  centre: Pt;
  /**
   * The footprint ON THE PLAN, already turned: `w` along plan x, `d` along plan y, whatever the
   * quarter-turn. An exporter places the box as is; `yawDeg` orients the asset INSIDE it (an
   * asset's own width runs along plan y at ±90°). Never apply `yawDeg` to this box a second time.
   */
  size: { w: Um; d: Um };
  /** Rotation about the vertical axis in the exporters' convention: minus the plan's `rotate`. */
  yawDeg: number;
  /** What the mesh builds it with: `t0:<family>` (a parametric generator) or `greybox`. */
  asset: string;
  /**
   * The piece is reflected across its own width (its `mirror`, or a reflecting `place`), as the
   * core's Plan JSON says (`planToJson`'s `mirror`, a public field). Recorded only on a piece whose
   * asset is handed (`T0_HANDED`): a mirror-symmetric asset is its own reflection, so the fact
   * would change nothing there and is not read. Absent when the piece is not reflected.
   */
  mirror?: true;
  /**
   * The piece's own outline, for one that is no rectangle (`polygon`, or `back` with a bend): the floor it stands on.
   * `size` and `centre` stay those of the box round it. Absent on a rectangle, and on an island with `seating`.
   */
  outline?: Pt[];
  /** The line the back of a worktop runs on where it turns a corner, as the core's `describe()` gives it. */
  back?: BackLine;
  /** An island's `seating`, as the core's `describe()` gives it. `size` stays the box of the worktop alone. */
  seating?: FurnitureSeating;
  /** A tall cabinet's `sections`, as the core resolves them: what it holds, from the floor up. The heights add up to
   *  `height`, which is the cabinet's own in place of its family's default. */
  sections?: FurnitureSections;
}

/** The line a worktop is drawn from: two segments or more, each straight across or straight down the plan. */
export interface BackLine {
  points: Pt[];
  depth: Um;
  /** The side of the line the piece stands on, walking along it with the page's y down. */
  side: "left" | "right";
}

/** What a tall cabinet can hold, one above another (card RM9.958). */
export type SectionKind = "drawer" | "oven" | "microwave" | "cabinet";

/** One section of a tall cabinet and its own height. */
export interface CabinetSection {
  kind: SectionKind;
  height: Um;
}

/** A tall cabinet's height over the local finished floor and its sections from the floor up. */
export interface FurnitureSections {
  height: Um;
  items: CabinetSection[];
}

/** Stools along one side of an island (card RM9.957), all in plan coordinates. */
export interface SeatedSide {
  /** The outline of the cabinets recessed under the worktop. */
  cabinet: Pt[];
  /** The ends of the seated side. */
  edge: [Pt, Pt];
  /** The middle of each stool. */
  stools: Pt[];
}

/** The same with the worktop's outline. */
export interface FurnitureSeating extends SeatedSide {
  top: Pt[];
}

export interface Box {
  id: string;
  source: Source;
  at: Pt;
  size: { w: Um; h: Um };
}

/** A plan rectangle's edge. */
export type Side = "top" | "bottom" | "left" | "right";

/**
 * One straight flight of a stair, as the core resolves it: its rectangle, the edge a person
 * CLIMBING it starts from (`foot`, the same on every storey whatever `dir` that storey draws), and
 * the tread divisions the plan draws on it (the core's `treadCount` of its run, or of the `risers` it writes).
 */
export interface StairFlight {
  at: Pt;
  size: { w: Um; h: Um };
  foot: Side;
  treads: number;
}

/** A landing of a turning stair, between two flights or the winders it ends on: its rectangle. */
export interface StairLanding {
  at: Pt;
  size: { w: Um; h: Um };
  /**
   * A `winders <n>` landing (core 1.58.0, card RM1.2g): its `n` tapered treads in climbing order,
   * each its plan ring, cut out of the landing by the `n - 1` lines the core's own drawing draws
   * across it (`winderTreads`), never re-derived. Each is one riser above the last, so the stair climbs
   * `n - 1` more risers than on a level landing, as the plan's `W_STAIR_RISER_TOO_HIGH` counts them.
   * Absent on a level landing.
   */
  winders?: Pt[][];
  /**
   * On the winder landing a stair ends on (`winders <n> turn left|right`, card ST.4), the side stepped
   * across onto the floor above: the core's own `exit`, the last winder's back edge, on every storey.
   * No flight follows, so one riser more climbs off that edge. Absent where a flight follows.
   */
  exit?: Side;
}

export interface Stair {
  id: string;
  source: Source;
  /** The footprint's bounding box (on a turning stair it holds floor that is no stair: read `flights`). */
  box: Box;
  dir: "up" | "down";
  /** The flight band's width, centred across each flight. */
  width: Um;
  /**
   * The flights in climbing order (one on a straight stair), from the core's `RStair.flights` or
   * the stair itself. Absent when the core does not export `treadCount`, or on a Scene3D written
   * before 0.4.0: such a stair is not built (ledgered `stair-no-flights`).
   */
  flights?: StairFlight[];
  /** `landings[i]` stands between `flights[i]` and `flights[i + 1]`, or, with an `exit`, after the last
   *  flight; present with `flights`. */
  landings?: StairLanding[];
  /**
   * The sides of the page the plan lets carry a balustrade (`stair … rail left`), in the core's order,
   * empty for `rail none`. Absent when the plan does not say: then every open side carries one.
   */
  rail?: Side[];
  /**
   * How far a `dir up` stair that passes a storey climbs, as the core reads it (`stairClimbs`, card RM9.576):
   * the number of the storey it arrives on and the height to that storey's floor. Absent on every other stair,
   * from a core without `stairClimbs`, and on a Scene3D written before it: such a stair climbs to the next storey.
   */
  climb?: { to: number; rise: Um };
}

/**
 * A floor void's railing as the core resolves it: the void's outline in the core's edge order and
 * the edges it rails. The rectangle's outline is its top-left, top-right, bottom-right and
 * bottom-left corners, so its `top`, `right`, `bottom` and `left` are edges 0 to 3; the ring is the
 * one written (snapped), edge `n` from point `n` to point `n + 1`.
 */
export interface VoidRail {
  id: string;
  source: Source;
  ring: Ring3;
  /** The railed edges, ascending, none repeated. */
  edges: number[];
}

export interface Outdoor {
  id: string;
  source: Source;
  surface: string;
  polygon: Polygon;
  rail?: string[];
  steps?: OutdoorSteps;
}

/**
 * The flight of steps off one side of a rectangular surface (card RM9.432), as the core reports it. `run` is the
 * depth of all its treads, `risers - 1` of them, outward from that side and as wide as it.
 */
export interface OutdoorSteps {
  dir: "down" | "up";
  /** The side of the page: `top` is the least y. */
  side: "top" | "bottom" | "left" | "right";
  /** At least 2. */
  risers: number;
  run: Um;
  /** The whole height, never negative; absent when the plan states none, and then `omitted` says why. */
  drop?: Um;
  /** Where `drop` came from: the clause itself, or the storey's floor over the site's `ground`. */
  from?: "authored" | "ground";
  /** The core does not know the level the steps start at: the surface is drawn at its storey's floor. */
  startUnknown?: true;
  /** The core's own word for why there is no height; `not-read` when it was not asked. */
  omitted?: "no-height" | "start-unknown" | "not-read";
}

export interface Fence {
  id: string;
  source: Source;
  style: string;
  points: Pt[];
  closed: boolean;
}

/**
 * What one edge of a roof plane is: an `eave` (its foot), a `verge` (a gabled or open side), a `wall`
 * it dies into (`edges … wall`), the `high` level side of a mono-pitch, or a `join` (a ridge or a hip
 * it shares with another plane). Where a wing's roof meets the main one (card RM9.314): a `valley` it shares with
 * a plane of the other roof, or, on the main roof alone, a `cheek`, where it stops under the wing's eaves line.
 */
export type RoofEdge = "eave" | "verge" | "wall" | "high" | "join" | "valley" | "cheek";

/**
 * One declared roof plane (card RM9.77), the core's own (`RRoofSurface`, kind `roof`), ended where the core's
 * `roofValleys` ends it when a wing's roof meets a main one: any simple ring (one with a notch can be non-convex), the top surface's height at each vertex above its storey's
 * finished floor, and what each edge (from `ring[i]` to the next vertex) is.
 */
export interface RoofPlane {
  ring: Ring3;
  z: Um[];
  edges: RoofEdge[];
  /**
   * The roof of a wall dormer (card RM9.430, the core's `RRoofDormer`), which stands in the notch of the main plane
   * beside it: they meet in a `valley`, and on the main plane its sides are `cheek`s from the wall's outer face in.
   * After every plane that is none, so those keep their indices.
   */
  dormer?: true;
  /**
   * The plane's stated height and the line it stands on, the core's `RRoofSurface.datum` and `source`
   * (card DS23): `z` above the storey's floor and `line` in micrometres, `source` as the core names it
   * (`wall-face` the outer face of a bearing wall, the author's `eaves`; `edge` the outline's own edge;
   * `storey` the eaves left unwritten). Read, never worked out from the plane. Absent where the core
   * gives none.
   */
  datum?: RoofDatum;
}

/** Where a roof plane's stated height was taken (the core's `RRoofSurface.source`). */
export type RoofDatumSource = "wall-face" | "edge" | "inner-face" | "flat" | "storey";

export interface RoofDatum {
  z: Um;
  /** The line the height stands on; absent when the core gives none. */
  line?: [Pt, Pt];
  source: RoofDatumSource;
}

/**
 * A resolved roof window in plan. The mesh opens its plane there, with a frame and glass in it (card RM9.282).
 * One marked `status demolish` is not here: the roof is whole where it was (card RM9.334).
 */
export interface RoofWindow {
  id: string;
  /** Id of a roof of this level. */
  roof: string;
  /** Zero-based index in that roof's retained planes. */
  plane: number;
  /** The core's projected corners, clockwise on the page from least y then least x, in µm. */
  footprint: Ring3;
}

export interface Roof {
  id: string;
  source: Source;
  /**
   * `flat`: the plan draws an outline and no pitch. `gable`, `mono`, `edges`: the plan declares its
   * planes (`ridge`, `rise`, `edges`), carried in `planes`. A pitch is never inferred.
   */
  form: "flat" | "gable" | "mono" | "edges";
  ring: Ring3;
  /**
   * The wall of this level a flat `roof overhang` follows (card RM9.417), as the core's `describe()` names it
   * (`depends`). Also that of a wing whose roof meets a main roof in valleys (card RM9.314). Absent on a `roof
   * polygon`, whatever its outline runs along, and on any other pitched roof.
   */
  wall?: string;
  /** Every wall of a listed overhang on this storey, in traversal order. */
  walls?: string[];
  provenance: Provenance;
  /**
   * The written height of a flat roof's top above its storey's floor (`roof … eaves <mm>` with no pitch, card
   * RM9.464). Absent on a flat roof without one, which lies on what carries it, and on every pitched roof.
   */
  top?: Um;
  /** The declared planes; present exactly when `form` is not `flat`. */
  planes?: RoofPlane[];
  /**
   * Ids of the pitched roofs of this storey that share a wall with this one, each pair written once, on either of the
   * two (card RM9.969). Where both lie over a piece of wall, it ends at the higher underside, whichever is written
   * first. On a storey above, `CarriedRoof.higherWith` says it.
   */
  sharesWith?: string[];
  /**
   * Where each stated fact of a pitched roof comes from; present with `planes`. `eaves` is `default` when any
   * plane's are unwritten; each plane's `datum.source` says which.
   */
  fields?: { form: Provenance; eaves: Provenance; planes: Provenance };
}

/**
 * A pitched roof of a storey below that is this storey's roof too (card RM9.77): the core's
 * record of a roof carried onto the storey above its own (`carriedRoofs`, the clear-height reading's), or a `roof
 * polygon` covering a whole room here alone or with others from its storey (`polygon`, cards RM9.420 and RM9.465).
 * The roof's planes are its own storey's (`Level.roofs`), lowered by `drop` to stand over this storey's floor.
 */
export interface CarriedRoof {
  /** The storey that writes the roof (its `Level.level`). */
  level: number;
  /** The roof's index in that storey's `roofs`. */
  roof: number;
  /** How far the roof's heights are lowered: this storey's elevation above the roof's own storey's. */
  drop: Um;
  /** The centreline box of the wall ring the roof covers, `[x0, y0, x1, y1]`; the outline's own for a `polygon`. */
  box: [Um, Um, Um, Um];
  /**
   * The roof is a `roof polygon` (card RM9.420): it acts inside its outline alone, and a room of the top storey that
   * no roof covers keeps the assumed flat roof.
   */
  polygon?: true;
  /**
   * Rooms on this storey where an outline keeps this roof out, by floor id. For a `polygon`, every room it lies over
   * but does not shape: a nearer roof covers it, or this one only laps it or is too low over it.
   */
  outlinedRooms?: string[];
  /** For a `polygon`, the areas of `Level.undrawn` it lies over but does not shape, by index. */
  outlinedAreas?: number[];
  /** Indices of roofs on the same source level that trade height with this one along a wall.
   * Where both act, each piece of wall closes to the higher underside. */
  higherWith?: number[];
  /**
   * The roof's planes as this storey reads them, heights as in its own storey: written when a wing joined to it
   * (`valley`) is not carried onto this storey too. Its own `planes` are open there, under the wing's roof, which
   * nothing on this storey would otherwise stop at (card RM9.314). They stay open at the wings that are carried here,
   * and under its wall dormers where those are built (card RM9.430); else they are as declared.
   */
  planes?: RoofPlane[];
}

/**
 * One positioning axis the plan declares (`axes { … }`), as the core resolves it (`RAxis`): an `x`
 * axis is the vertical line at plan x = `pos`, a `y` axis the horizontal line at plan y = `pos`;
 * `label` is the core's (`1…n` for `x`, `A…` for `y`). Never derived from the walls.
 */
export interface Axis {
  axis: "x" | "y";
  pos: Um;
  label: string;
}

export interface Level {
  level: number;
  name?: string;
  /** Top of this storey's floor above the lowest storey's floor. */
  elevation: Um;
  storeyHeight: Um;
  /**
   * The storey's own `level … slab` (card RM6.1b): the floor construction under its floor, the
   * thickness of its slab, [elevation − slab, elevation], and the band a wall of the storey below
   * stops under. Read from the core's `describe().heights.slab`. Absent when the plan does not write
   * one for this storey: the mesh then lays its default slab (`slab-default-200`), never a guess.
   */
  slab?: Um;
  /** The outer rings of the storey's joined wall solid: the building's wall footprint. */
  footprint: Ring3[];
  /**
   * The same outline without the walls that run round no room (`freeWalls`, card RM9.557): what the storey's slab is
   * laid by where its outdoor ground is not its floor. Only on a storey that has such a wall and is at a
   * ground off that floor or at the terrain.
   */
  house?: Ring3[];
  /** Interior samples of wall arcs, for cuts at a non-default chord tolerance under another storey, of a surface outdoors or beside a roof. */
  wallArcPoints?: Pt[];
  floors: Floor[];
  walls: Wall[];
  /**
   * The storey's `status demolish` walls (B3a), read from the plan AS DRAWN (`ir.drawn`): joined
   * among themselves only, never with the standing walls (whose ownership, H1, is the plan after
   * the demolition), and hosting nothing (`cuts` empty). Drawn as a ghost, never as structure.
   * Absent when the storey demolishes nothing.
   */
  demolished?: Wall[];
  openings: Opening[];
  furniture: Furniture[];
  stairs: Stair[];
  voids: Box[];
  /**
   * The railings the plan draws round its floor voids (`void … rail`, card RM9.134): one per void
   * with a railed edge, in the core's order. Absent when no void of the storey is railed.
   */
  voidRails?: VoidRail[];
  columns: Box[];
  outdoor: Outdoor[];
  fences: Fence[];
  roofs: Roof[];
  /** In statement order, absent when the level has none. */
  roofWindows?: RoofWindow[];
  /**
   * The roofs of storeys below that rise past this storey's floor and cover it (card RM9.77), nearest storey's
   * first, then as written. Absent when there is none, or the core is too old to say.
   */
  carried?: CarriedRoof[];
  /**
   * The floor the storey's walls hold that the plan draws no `room` for (card RM9.420). Absent unless a `roof polygon`
   * is carried onto the storey, and when there is none.
   */
  undrawn?: Polygon[];
  /**
   * The storey's declared positioning axes in the core's label order (`ResolvedPlan.axes`). Absent
   * when the plan declares none: an axis is never guessed.
   */
  axes?: Axis[];
}

export interface Scene3D {
  version: 1;
  kind: "scene3d";
  meta: Meta;
  levels: Level[];
}
