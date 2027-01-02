/**
 * What each built-in element's hover, completion and signature help say, one row per kind, and the
 * registry the library exports, whose definitions carry those texts.
 *
 * The texts are kept off the element modules (card RM9.489) because every compile loads those and no
 * compile reads a text: nothing `src/compile-path.ts` reaches may import this file, or the
 * playground's compiler chunk and the embed page's first load carry all of it again
 * (`embedPathBudget`, `playground/e2e/startup-chunks.baseline.json`). The editor features
 * (`src/lsp.ts`) and `src/index.ts` import it, so `BUILTIN_REGISTRY` and `createRegistry()` give a
 * consumer the same `doc` and `params` on every definition, synchronously, as before.
 */

import { type ElementKind, FENCE_STYLES, OUTDOOR_KINDS, RAIL_EDGES, REL_ALIGNS, REL_DIRS, ROUTE_KINDS } from "./ast.js";
import { BUILTIN_DEFS } from "./elements/defs.js";
import { DOOR_ENUMS, ROOF_EDGE_WORDS } from "./grammar/tokens.js";
import { createRegistry as createCoreRegistry, type ElementDef, type Registry } from "./registry.js";

/** Every built-in kind's texts; `tsc` fails on a kind with no row. */
const ELEMENT_DOCS: Readonly<Record<ElementKind, Required<Pick<ElementDef, "doc" | "params">>>> = {
  wall: {
    doc: "A wall: a poché-filled polyline with crisp face lines; hosts doors/windows.",
    params: [
      { name: "category", type: "name", doc: "Category, e.g. exterior or partition (also a door/window host)." },
      { name: "thickness", type: "number", doc: "Wall thickness in mm." },
      {
        name: "material",
        type: "name",
        optional: true,
        doc: "Hatch material (brick, concrete, …); defaults to poché.",
      },
      {
        name: "scale",
        type: "number",
        optional: true,
        default: "1",
        doc: "Hatch tile-size multiplier (after material).",
      },
      {
        name: "angle",
        type: "number",
        optional: true,
        default: "0",
        doc: "Extra hatch rotation in degrees (after material).",
      },
    ],
  },
  room: {
    doc: "Draw a filled rectangle, polygon or circle, or select a room inside existing walls. ArchLang computes its area.",
    params: [
      { name: "at", type: "point", optional: true, doc: "Absolute top-left corner (x, y) in mm." },
      {
        name: REL_DIRS.join("|"),
        type: "ref",
        optional: true,
        doc: "Place relative to another room by id (instead of `at`).",
      },
      {
        name: "align",
        type: REL_ALIGNS.join("|"),
        optional: true,
        doc: "Edge to align with the reference room.",
      },
      {
        name: "gap",
        type: "number",
        optional: true,
        default: "0",
        doc: "Spacing (mm) from the reference room along the placement axis.",
      },
      {
        name: "polygon",
        type: "(x,y) (x,y) (x,y) …",
        optional: true,
        doc: "An implicitly-closed simple polygon of ≥3 vertices, instead of `at` + `size`.",
      },
      {
        name: "circle at … radius",
        type: "point + number",
        optional: true,
        doc: "A circular floor: centre (cx,cy) and radius R in mm, instead of `at` + `size`.",
      },
      {
        name: "from walls at",
        type: "point",
        optional: true,
        doc: "Select the floor containing this point inside horizontal and vertical walls. Omit `size`.",
      },
      { name: "size", type: "WxH", optional: true, doc: "Width × height in mm for a rectangle (e.g. 4000x3000)." },
      { name: "label", type: "string", optional: true, doc: "Room label (supports {interpolation})." },
      {
        name: "label … at",
        type: "point",
        optional: true,
        doc: "Explicit label/area anchor — overrides the automatic centroid/pole placement.",
      },
      {
        name: "floor_offset",
        type: "number",
        optional: true,
        doc: "Signed floor height in mm relative to this storey (positive up). Not grid-snapped.",
      },
    ],
  },
  door: {
    doc: "A door: an opening in its host wall with a leaf and swing arc.",
    params: [
      { name: "at", type: "point", doc: "Hinge/center position (x, y) in mm." },
      { name: "width", type: "number", doc: "Width of the hole in mm, which the leaf fills unless `leaf` is written." },
      { name: "wall", type: "name", optional: true, doc: "Host wall by id or category (else nearest)." },
      {
        name: "hinge",
        type: DOOR_ENUMS.hinge.join("|"),
        optional: true,
        doc: "Hinge side relative to wall direction.",
      },
      {
        name: "swing",
        type: DOOR_ENUMS.swing.join("|"),
        optional: true,
        doc: "Hinged: which side the leaf sweeps to. Barn/bifold: which face the panel hangs on or folds toward.",
      },
      {
        name: "slide",
        type: DOOR_ENUMS.slide.join("|"),
        optional: true,
        doc: "Which way the panel travels to open (sliding family only), along the wall's direction.",
      },
      {
        name: "open",
        type: "number",
        optional: true,
        doc: "How far the panel is drawn open, 0–1 (sliding family only; default 0.5).",
      },
      {
        name: "lift",
        type: "standard|high <mm>|vertical",
        optional: true,
        doc: "Where a garage door's open panel goes: level at the head, up the wall first, or straight up.",
      },
      {
        name: "leaf",
        type: "number",
        optional: true,
        doc: "One leaf's own width in mm (hinged and double only), centred in `width`.",
      },
      {
        name: "clear",
        type: "opening <mm>",
        optional: true,
        doc: "What the door leaves to walk through, all leaves open (hinged and double only). The checks then read it, half of it on a `double` door.",
      },
      {
        name: "on",
        type: "<stair>.landing [n]",
        optional: true,
        doc: "Stand on that landing of a turning stair, not on the floor.",
      },
    ],
  },
  window: {
    doc: "A window: a glazed opening in its host wall.",
    params: [
      { name: "at", type: "point", doc: "Center position (x, y) in mm." },
      { name: "width", type: "number", doc: "Window width in mm." },
      { name: "wall", type: "name", optional: true, doc: "Host wall by id or category (else nearest)." },
      {
        name: "hinge",
        type: DOOR_ENUMS.hinge.join("|"),
        optional: true,
        doc: "Hinged jamb of a casement or tilt_turn window, relative to wall direction.",
      },
      {
        name: "reveal",
        type: "outside|inside|name number",
        optional: true,
        doc: "Distance in mm from that face of the wall (or the face a room is on) to the near side of the frame.",
      },
      { name: "frame", type: "number", optional: true, doc: "The frame's depth across the wall, in mm." },
    ],
  },
  opening: {
    doc: "A cased opening: a leaf-less gap in a wall that connects two spaces.",
    params: [
      { name: "at", type: "point", doc: "Center position (x, y) in mm." },
      { name: "width", type: "number", doc: "Opening width in mm." },
      { name: "wall", type: "name", optional: true, doc: "Host wall by id or category (else nearest)." },
    ],
  },
  furniture: {
    doc: "A furniture item: an outlined rectangle with an optional label.",
    params: [
      { name: "category", type: "name", doc: "Furniture category, e.g. bed or sofa." },
      {
        name: "at",
        type: "point",
        optional: true,
        doc: "Top-left corner (x, y) in mm, unless `against`, or `in` with `centered` or `anchor`, places the piece.",
      },
      {
        name: "size",
        type: "WxH",
        optional: true,
        doc: "Width × height in mm; a catalogued category has a default footprint.",
      },
      {
        name: "back",
        type: "(x,y) (x,y) … depth <mm> [side left|right], instead of at and size",
        optional: true,
        doc: "In place of `at` and `size`: the line its back runs on, 2 to 6 points at right angles, then `depth <mm> [side left|right]`.",
      },
      { name: "label", type: "string", optional: true, doc: "Label (supports {interpolation})." },
      {
        name: "seating",
        type: "top|right|bottom|left|edge from (x,y) to (x,y)",
        optional: true,
        doc: "Stools along one side of an `island`, then `stools <n> overhang <mm> [clear behind <mm>]`.",
      },
      {
        name: "drain",
        type: "channel top|right|bottom|left",
        optional: true,
        doc: "On a `shower`: its floor drains to a channel along that side, `drain channel top [offset <mm>] [length <mm>]`, in place of the tray.",
      },
      {
        name: "sections",
        type: "height",
        optional: true,
        doc: "What a `tall_cabinet`, `pantry` or `larder` holds, from the floor up: `sections height <mm> { oven height <mm> … }`, of `drawer`, `oven`, `microwave` and `cabinet`. The plan does not change.",
      },
    ],
  },
  dim: {
    doc: "A dimension: a measured line with ticks; text defaults to the length.",
    params: [
      {
        name: "ref",
        type: "faces|clear",
        optional: true,
        doc: "Reference each endpoint to the wall it touches: `faces` = outer faces (outside-to-outside), `clear` = inner faces (clear width).",
      },
      { name: "from", type: "point", doc: "Start point (x, y); written before ->." },
      { name: "to", type: "point", doc: "End point (x, y); written after ->." },
      {
        name: "offset",
        type: "number",
        optional: true,
        default: "300",
        doc: "Perpendicular offset of the dimension line, mm.",
      },
      { name: "text", type: "string", optional: true, doc: "Override text; defaults to the measured length." },
      {
        name: "radius|diameter",
        type: "ref",
        optional: true,
        doc: "Curve call-out: `radius <wallId>` (R<r> leader on an arc edge) or `diameter <roomId>` (φ<d> across a circular room), instead of two points.",
      },
      {
        name: "segment",
        type: "number",
        optional: true,
        doc: "Which arc edge of a multi-segment wall `dim radius` measures (required when it has more than one).",
      },
    ],
  },
  column: {
    doc: "A structural column: a small filled rectangle.",
    params: [
      // TOP-LEFT, not centre: `resolve`/`bounds`/`render` all lay the column out with
      // `rectCorners(at.x, at.y, w, h)`, whose first corner IS `at`. This matches a room's
      // `at` and every other rectangle in the language; the opening elements (`door`,
      // `window`, `opening`) are the ones that centre on `at`, because they sit on a wall.
      { name: "at", type: "point", doc: "Top-left corner (x, y) in mm." },
      { name: "size", type: "WxH", doc: "Width × height in mm." },
    ],
  },
  stair: {
    doc: "A straight flight of stairs: treads, a break line and an UP/DN direction arrow. Or one turning stair, written `stair dir up width 1000 { flight … landing … flight … }`: each `flight` and `landing` takes its own `at` and `size`, in climbing order on every storey, and each touches the next. A `flight` may write `risers <n>`, its steps with the one onto the landing or floor at its head, so n - 1 treads; otherwise they are drawn from its run. A quarter-turn landing `width` × `width` may take `winders <n>` (2–8): tapered steps fanning from its inner corner instead of a level landing. A stair may end on one, written `winders <n> turn left|right`, as a person climbing turns: the last winder's back edge is then where it meets the floor above.",
    params: [
      {
        name: "at",
        type: "point",
        optional: true,
        doc: "Top-left corner (x, y) of a straight stair's footprint, in mm. A turning stair has none: its pieces do.",
      },
      {
        name: "size",
        type: "WxH",
        optional: true,
        doc: "A straight stair's footprint, width × height in mm; the flight runs along the LONG axis. A turning stair has none: its pieces do.",
      },
      { name: "dir", type: "up|down", doc: "Which way this stair goes from THIS storey — draws UP or DN." },
      {
        name: "width",
        type: "number",
        optional: true,
        default: "on a straight stair, the footprint's cross-axis extent",
        doc: "Flight width across the run, in mm; may not exceed the footprint. A turning stair must state it.",
      },
      {
        name: "rail",
        type: RAIL_EDGES.join("|"),
        optional: true,
        default: "not stated: the 3D preview puts a balustrade on every open side",
        doc: "The sides of the page that may carry a balustrade in the 3D preview; a straight stair's two long sides, any side of a turning stair. The plan's symbol does not change. Every side written must be one of those; then a `none` among the words wins, then an `all`.",
      },
    ],
  },
  elevator: {
    doc: "A lift shaft: the car rectangle with crossed diagonals.",
    params: [
      { name: "at", type: "point", doc: "Top-left corner (x, y) of the shaft, in mm." },
      { name: "size", type: "WxH", doc: "Car width × height in mm." },
    ],
  },
  escalator: {
    doc: "An escalator run: parallel chevrons and an UP/DN direction arrow.",
    params: [
      { name: "at", type: "point", doc: "Top-left corner (x, y) of the footprint, in mm." },
      { name: "size", type: "WxH", doc: "Footprint width × height in mm; the run follows the LONG axis." },
      { name: "dir", type: "up|down", doc: "Which way this run travels from THIS storey — draws UP or DN." },
    ],
  },
  roof: {
    doc: "A roof/eaves projection line: one dashed outline of what oversails the plan.",
    params: [
      {
        name: "overhang",
        type: "number",
        optional: true,
        doc: "Projection past the wall's OUTER face, in mm. Derives the outline from a closed wall ring.",
      },
      {
        name: "verge",
        type: "number",
        optional: true,
        default: "`overhang`",
        doc: "A `ridge` roof's projection past its two gable ends, mm.",
      },
      {
        name: "wall",
        type: "id",
        optional: true,
        default: "the plan's one closed `exterior` wall",
        doc: "One closed wall or a list of open exterior walls in circuit order, e.g. (wn,we,ws,ww).",
      },
      {
        name: "polygon",
        type: "point…",
        optional: true,
        doc: "An explicit, implicitly-closed outline instead of `overhang` — at least 3 effective vertices.",
      },
      {
        name: "ridge",
        type: "x|y",
        optional: true,
        doc: "A gable on a rectangle: the axis its ridge runs along. A side word after its values gives that side its own.",
      },
      {
        name: "rise",
        type: "up|down|left|right",
        optional: true,
        doc: "A mono-pitch: the page side it rises toward.",
      },
      {
        name: "edges",
        type: ROOF_EDGE_WORDS.join("|"),
        optional: true,
        doc: "One word per polygon edge or wall segment, from the first point.",
      },
      {
        name: "pitch",
        type: "number",
        optional: true,
        doc: "Degrees, after `ridge`, `rise` or `edges`.",
      },
      {
        name: "eaves",
        type: "number",
        optional: true,
        default: "the storey height",
        doc: "Height at the outer wall face (`polygon`: its edge), mm. With no pitch, a flat roof's top.",
      },
      {
        name: "ceiling",
        type: "number",
        optional: true,
        doc: "The lining's kneewall height at the inner wall face, mm.",
      },
      {
        name: "slope",
        type: "number",
        optional: true,
        default: "the roof's",
        doc: "The lining's own rise over run (`3/4`), after `ceiling`.",
      },
      { name: "flat", type: "number", optional: true, doc: "A flat collar ceiling's height, mm." },
      {
        name: "dormer",
        type: "up|down|left|right",
        optional: true,
        doc: "A wall dormer on that eave of a `ridge` roof: two coordinates along it, then its own `eaves`, `pitch` and `ceiling`.",
      },
    ],
  },
  void: {
    doc: "A hole in this storey's floor: a dashed outline crossed by its diagonals, optionally railed.",
    params: [
      { name: "at", type: "point", optional: true, doc: "Top-left corner (x, y) of the opening, in mm, with `size`." },
      { name: "size", type: "WxH", optional: true, doc: "Width × height of the opening in mm, with `at`." },
      {
        name: "polygon",
        type: "point…",
        optional: true,
        doc: "An implicitly-closed ring instead of at+size, every edge horizontal or vertical (an L).",
      },
      {
        name: "rail",
        type: `${RAIL_EDGES.join("|")}|<n>`,
        optional: true,
        default: "no railing",
        doc: "Which edges carry a railing: sides on the rectangle; `all`, `none` or edge numbers (0-based, point n to n+1) on the ring. A `none` among the words wins, then an `all`, as on a balcony.",
      },
    ],
  },
  outdoor: {
    doc: "A ground surface outside the building: lawn, paving, deck, water, a balcony.",
    params: [
      { name: "kind", type: OUTDOOR_KINDS.join("|"), doc: "Which ground surface this is." },
      { name: "at", type: "point", optional: true, doc: "Top-left corner (x, y), with `size`." },
      { name: "size", type: "WxH", optional: true, doc: "Width x height in mm, with `at`." },
      {
        name: "polygon",
        type: "point…",
        optional: true,
        doc: "An explicit, implicitly-closed ring instead of at+size — at least 3 effective vertices.",
      },
      { name: "label", type: "string", optional: true, doc: "Printed name, drawn with the area beneath it." },
      {
        name: "rail",
        type: RAIL_EDGES.join("|"),
        optional: true,
        default: "every edge with no wall behind it",
        doc: "Which edges of a `balcony` carry a railing. Repeatable; `balcony` only.",
      },
      {
        name: "steps",
        type: "down|up side risers n going mm [drop mm]",
        optional: true,
        doc: "Outside steps off one side of the rectangle, `steps down left risers 2 going 300 drop 340`: one tread fewer than risers, outward over the side's full width. `drop`, their whole height, is data. Not on a `balcony`, `water` or a `polygon`.",
      },
    ],
  },
  fence: {
    doc: "A boundary fence: a posted line on the ground. Not a wall — it hosts nothing.",
    params: [
      {
        name: "style",
        type: FENCE_STYLES.join("|"),
        optional: true,
        default: FENCE_STYLES[0],
        doc: "How it draws: dense ticks, a double line, or posts on a single rail.",
      },
    ],
  },
  walls: {
    doc: "Derive every wall of this group from its rooms: the exterior ring on their outline, a partition on each shared edge.",
    params: [
      { name: "exterior", type: "number", doc: "Thickness of the derived exterior ring, in mm." },
      { name: "partition", type: "number", doc: "Thickness of every derived partition, in mm." },
      {
        name: "except",
        type: "room…",
        optional: true,
        doc: "Rooms left out of the derivation (a terrace, a slanted polygon or circle room).",
      },
    ],
  },
  section: {
    doc: "A section mark: where a section cuts the plan and which way it looks. It draws the cut-line ends only.",
    params: [
      { name: "name", type: "ident|int", doc: "The mark's name (`A`, `1`), unique among the plan's sections." },
      { name: "from", type: "point", doc: "One end of the cut line (x, y) in mm." },
      { name: "to", type: "point", doc: "The other end; the line is horizontal or vertical." },
      {
        name: "look",
        type: "north|south|east|west",
        doc: "The compass direction the section looks in, across the line.",
      },
    ],
  },
  route: {
    doc: "A route across the plan (pedestrian, vehicle, fire access or service). Drawn only when the plan writes `show route <kind>`.",
    params: [
      {
        name: "kind",
        type: ROUTE_KINDS.join("|"),
        doc: "What the route is: it picks the line, the CAD layer and the legend row.",
      },
      { name: "points", type: "point…", doc: "The polyline's vertices (x, y) in mm, at least two, in travel order." },
      {
        name: "label",
        type: "string",
        optional: true,
        doc: "Printed along the longest segment when the route is shown.",
      },
    ],
  },
  roof_window: {
    doc: "A window in a declared roof plane: its footprint drawn dashed on the roof's storey.",
    params: [
      { name: "at", type: "point", doc: "The window's centre (x, y) in plan, mm." },
      { name: "width", type: "number", doc: "Along the plane's level line, mm." },
      { name: "length", type: "number", doc: "Up the slope, true length in the plane, mm." },
      {
        name: "roof",
        type: "id",
        optional: true,
        doc: "The host roof; omitted, the one roof whose declared face contains `at`.",
      },
    ],
  },
};

/** The built-in definitions with their texts, made once so every registry holds the same objects. */
const DOCUMENTED: ReadonlyMap<ElementDef, ElementDef> = new Map(
  BUILTIN_DEFS.map((d) => [d, { ...d, ...ELEMENT_DOCS[d.kind as ElementKind] }]),
);

/**
 * Build a fresh registry from the static built-ins plus optional `plugins`. A
 * plugin whose `kind` matches a built-in **replaces it in the built-in's slot**
 * (so wall-first ordering is preserved and a kind is never resolved twice); a
 * plugin with a new kind appends after the built-ins. Always returns new
 * containers; there is no global mutation.
 */
export function createRegistry(plugins: readonly ElementDef[] = []): Registry {
  const core = createCoreRegistry(plugins);
  const documented = (d: ElementDef): ElementDef => DOCUMENTED.get(d) ?? d;
  const mapped = <K>(defs: ReadonlyMap<K, ElementDef>): Map<K, ElementDef> =>
    new Map([...defs].map(([k, d]) => [k, documented(d)]));
  return { byKeyword: mapped(core.byKeyword), byKind: mapped(core.byKind), order: core.order.map(documented) };
}

/** The default registry (built-ins only), its definitions carrying their texts. */
export const BUILTIN_REGISTRY: Registry = createRegistry();
