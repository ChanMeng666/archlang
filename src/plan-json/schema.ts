/**
 * The Plan JSON Schema (2020-12), {@link PLAN_JSON_SCHEMA} — ONE source of truth;
 * `scripts/gen-plan-schema.ts` only writes it to `schemas/plan.schema.json` (moved verbatim from
 * `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: a constant. Its token enums spread the source tables (`ROOM_TYPES`, `USE_KINDS`,
 * `OPENING_KIND_ENUM`, the grammar token lists) rather than restating them. It charges nothing to
 * the step meter.
 */

import { MODEL_RANGE_MM } from "../num-format.js";
import { MAX_SECTIONS } from "../cabinet-limits.js";
import { MAX_STOOLS } from "../stool-limits.js";
import {
  ARC_DIRS,
  AUTO_DIMS_MODES,
  COMPASS_DIRECTIONS,
  FENCE_STYLES,
  FURNITURE_ANCHORS,
  SEATING_SIDES,
  SECTION_KINDS,
  HEMISPHERES,
  OUTDOOR_KINDS,
  RAIL_EDGES,
  RAIL_SIDES,
  USE_KINDS,
  VERTICAL_DIRS,
} from "../ast.js";
import { ALLOW_KEPT_WORDS, ALLOW_NO_KIND_WORDS } from "../clause-order.js";
import { TURNS } from "../furniture-facing.js";
import { FLOOR_MATERIALS } from "../hatches.js";
import {
  DOOR_ENUMS,
  DOOR_KINDS,
  DOOR_LIFTS,
  DOOR_SWING_BUILDING,
  WALL_STATUSES,
  WINDOW_KINDS,
  RETAINING_SIDES,
} from "../grammar/tokens.js";
import { MAX_HEIGHT } from "../datum.js";
import { SEGMENT_SELECT_PATTERNS } from "./segment-select-text.js";
import { PAPER_ORIENTATIONS, PAPER_SIZES } from "../sheet.js";
import { VERTICAL_KINDS } from "../vertical.js";
import { ROOM_TYPES } from "./room-type-uses.js";
import { OPENING_KIND_ENUM } from "./from-json.js";
import { KEEP_JSON_FORMS, KEEP_JSON_GRADES, KEEP_JSON_MEASURES } from "./keep-json.js";
import { pure } from "../pure.js";

const POINT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["x", "y"],
  properties: {
    x: { type: "number", description: "X coordinate in millimetres (origin top-left, +x right)." },
    y: { type: "number", description: "Y coordinate in millimetres (+y DOWN, screen convention)." },
  },
} as const;

/** A wall vertex: {@link POINT_SCHEMA} plus the `arc` of the edge arriving at it. */
const WALL_POINT_SCHEMA = /* @__PURE__ */ pure(() => ({
  type: "object",
  additionalProperties: false,
  required: ["x", "y"],
  properties: {
    ...POINT_SCHEMA.properties,
    arc: {
      type: "object",
      additionalProperties: false,
      required: ["radius"],
      description:
        "`arc (x,y) radius R [cw|ccw] [major]`: the edge ARRIVING at this point is a circular arc, and x/y are its end, so ignoring this key leaves the chord. Not on a wall's first point.",
      properties: {
        radius: { type: "number", exclusiveMinimum: 0, description: "Radius in millimetres." },
        dir: {
          enum: [...ARC_DIRS],
          description: "Which way round, as the reader sees it on the sheet. Defaults to `ccw`.",
        },
        major: { type: "boolean", description: "Take the long way round. Omitted when false." },
      },
    },
  },
}));

/** Keep the exported schema description a literal type when joining the compiler's word lists. */
type WordList<T extends readonly string[]> = T extends readonly [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? Tail extends []
    ? Head
    : `${Head}, ${WordList<Tail>}`
  : "";

/** Plan JSON v1 accepts a string. Document the compiler's exclusions without closing the custom vocabulary. */
const ALLOW_KIND = /* @__PURE__ */ pure(() => {
  const words = [...ALLOW_NO_KIND_WORDS, ...ALLOW_KEPT_WORDS] as const;
  const reserved = words.join(", ") as WordList<typeof words>;
  return {
    type: "string",
    description: `A furniture kind such as bedside_table or chair, matched by family. You can use your own kind. The compiler rejects ${reserved}.`,
  } as const;
});

/** What may stand in front of a piece, or at a corner of its front. */
const END_ALLOW = {
  type: "array",
  items: { type: "object", additionalProperties: false, required: ["kind"], properties: { kind: ALLOW_KIND } },
} as const;

/** What may stand in a clear zone along a side. */
const SIDE_ALLOW = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["kind"],
    properties: {
      kind: ALLOW_KIND,
      within: {
        type: "number",
        exclusiveMinimum: 0,
        description: "How far (mm) from the piece's back edge it may reach.",
      },
    },
  },
} as const;

/** {@link InstanceMark}: the `instance` key every row schema accepts. */
const INSTANCE_MARKER = {
  type: "string",
  description:
    "Output-only, and present only when the payload carries `instances`: the placed instance this row was born inside. The row is that instance's element in plan coordinates under its dotted id (`west.kit`), kept for a reader that only wants geometry. On input a marked row is regenerated from its component and an edit to it is IGNORED: edit `components[].body` (or `instances[]`) instead. A marked row's `id` must start with `<instance>.` (a dimension has none), so a root row cannot be marked and lost by mistake (E_JSON_SCHEMA). Never present on a row inside `components[].body`.",
} as const;

/** A footprint: rings of points, each implicitly closed. */
const FOOTPRINT_RINGS = {
  type: "array",
  items: { type: "array", items: POINT_SCHEMA },
} as const;

/** A component body: the root row shapes, in the component's LOCAL frame and names. */
const BODY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rooms", "walls", "openings", "furniture"],
  description: "The component's statements in its LOCAL frame and names; the root row shapes.",
  properties: {
    rooms: { $ref: "#/properties/rooms" },
    walls: { $ref: "#/properties/walls" },
    walls_from_rooms: { $ref: "#/properties/walls_from_rooms" },
    openings: { $ref: "#/properties/openings" },
    furniture: { $ref: "#/properties/furniture" },
    dims: { $ref: "#/properties/dims" },
    columns: { $ref: "#/properties/columns" },
    outdoor: { $ref: "#/properties/outdoor" },
    fences: { $ref: "#/properties/fences" },
    keeps: { $ref: "#/properties/keeps" },
  },
} as const;

/**
 * The JSON Schema (2020-12) for {@link PlanJson}, description-rich for LLM consumption.
 * This object is the single source of truth: `scripts/gen-plan-schema.ts` writes it to
 * `schemas/plan.schema.json` and a drift test regenerates it in-memory to compare.
 */
export const PLAN_JSON_SCHEMA = /* @__PURE__ */ pure(() => ({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://archlang.uk/plan.schema.json",
  title: "ArchLang Plan",
  description:
    "A floor plan as structured JSON (RPLAN / DStruct2Design convention). Coordinates are millimetres; the origin is top-left with +x right and +y DOWN. Fields marked output-only are produced by planToJson and ignored on input. Scripting (let/for/if/component) and import are not representable — author those in .arch source; the one exception is a placed component, carried by `components`/`instances` as the body each instance resolved to. Vertical circulation (stair/escalator/elevator) and floor voids are listed output-only, with the floor they take (`verticals`, `voids`); they are not written back.",
  type: "object",
  required: ["plan", "rooms", "walls", "openings", "furniture"],
  additionalProperties: false,
  properties: {
    version: { const: 1, description: "Schema version. Always 1." },
    plan: { type: "string", description: "Plan name (shown in the title block)." },
    units: { const: "mm", description: "Distance unit. Only millimetres are supported." },
    grid: { type: "number", description: "Snap module in millimetres; 0 or omitted disables snapping." },
    scale: {
      type: "string",
      // Match validatePlanJson. This exported constant keeps a literal type.
      pattern: "^\\d+(?:\\.\\d+)?:\\d+(?:\\.\\d+)?$",
      description:
        'Drawing scale, e.g. "1:50". Annotation only without `paper`. On paper, use a positive ratio or omit it for automatic fitting.',
    },
    paper: {
      type: "object",
      additionalProperties: false,
      required: ["size"],
      description: "`paper <size> <orientation>`: the sheet the drawing is issued on. Omit it for no sheet.",
      properties: {
        size: { enum: [...PAPER_SIZES], description: "ISO paper size." },
        orientation: { enum: [...PAPER_ORIENTATIONS], description: "Defaults to `landscape`." },
        scale_auto: {
          type: "boolean",
          description:
            "The plan wrote no `scale`, so the sheet fitted one. `scale` then reports that fit and is ignored on input, which fits again.",
        },
      },
    },
    north: {
      description: "North orientation: a cardinal keyword or an explicit bearing in degrees.",
      oneOf: [
        { enum: ["up", "down", "left", "right"] },
        { type: "object", required: ["deg"], additionalProperties: false, properties: { deg: { type: "number" } } },
      ],
    },
    site: {
      type: "object",
      additionalProperties: false,
      required: ["street"],
      description:
        "Where the building sits relative to its street. `street` is the TRUE compass direction the frontage faces; `hemisphere` (default `north`) decides only which way the equator lies. It draws nothing and moves nothing — it names directions, so a brief can say `equator_side` instead of `S`. NOTE: the derived names ArchLang reports from it (`back`, `equator_side`, `sunrise_side`, `sunset_side`) are a drafting convention, NOT a daylight measurement: there is no sun model, latitude or date anywhere in ArchLang.",
      properties: {
        street: { enum: [...COMPASS_DIRECTIONS], description: "Compass direction the street frontage faces." },
        hemisphere: { enum: [...HEMISPHERES], description: "Hemisphere the building sits in. Defaults to north." },
      },
    },
    schedule_fixtures: { type: "boolean", description: "Draw the per-room fixture schedule from furniture." },
    dims_auto: {
      enum: [...AUTO_DIMS_MODES],
      description:
        "`dims auto <mode>` — draw automatic dimension chains: `overall` (the two exterior chains), `rooms`, `walls`, or `all`. Omit it and no chains are drawn. This is a SETTING, not the `dims` array beside it: `dims` lists explicit `dim` statements, and the two compose. It affects output — the chains grow the drawing extent — so a document that drops it renders a differently-sized sheet.",
    },
    storey_height: {
      type: "number",
      exclusiveMinimum: 0,
      maximum: MAX_HEIGHT,
      description:
        "`height <mm>` — the plan's default floor-to-floor storey height in millimetres (default 3000). A vertical fact: it draws nothing at all, because a floor plan is a horizontal cut, and exists so heights are readable facts. A wall's own `height` overrides it. Plan JSON is a single-storey projection, so per-level heights and elevations are not representable here — author those with `level <n> height <mm>` in .arch source.",
    },
    defaults: {
      type: "array",
      items: { enum: ["storey_height"] },
      description:
        "The fields of this document whose value the plan did not write: `storey_height` here is the default that applied, reported for a reader. On input it is written back only where nothing else in the document writes a height (a wall's own `height`, a window's `sill`, an opening's own `head`), so the plan still states heights; elsewhere it is not written and stays the default. To set it, remove its name from `defaults`.",
    },
    room_count: { type: "integer", description: "Output-only: number of rooms." },
    total_area: { type: "number", description: "Output-only: total floor area in square metres." },
    room_types: {
      type: "array",
      description: "Output-only: the distinct room_type values present, in first-appearance order.",
      items: { enum: [...ROOM_TYPES] },
    },
    rooms: {
      type: "array",
      description: "Rooms — a rectangle (x/y/width/height) or an explicit `polygon` ring.",
      items: {
        type: "object",
        additionalProperties: false,
        anyOf: [{ required: ["x", "y", "width", "height"] }, { required: ["polygon"] }],
        // A room has one floor: a pattern or boards, never both (`compile --from-json` refuses both).
        not: { required: ["floor", "floor_boards"] },
        properties: {
          instance: INSTANCE_MARKER,
          id: { type: "string", description: "Unique room id (referenced by furniture/openings)." },
          defaults: {
            type: "array",
            items: { enum: ["id"] },
            description:
              "The fields of this row whose value the plan did not write: `id` named here is the one the plan gave a statement that wrote none. On input it is not written back where the plan would give the statement the same id again; to keep the id as written, remove its name from `defaults`.",
          },
          label: { type: "string", description: "Human-readable room label drawn in the room." },
          room_type: {
            enum: [...ROOM_TYPES],
            description: "Canonical RPLAN-style room category (mapped bidirectionally from `uses`).",
          },
          uses: {
            type: "array",
            description: "Explicit ArchLang function tags; authoritative over room_type when present.",
            // Interpolated from USE_KINDS for the reason USE_SET above is: a retyped copy
            // of a closed value set inside a document that DESCRIBES the set is the drift
            // `check:drift` cannot see.
            items: { enum: [...USE_KINDS] },
          },
          floor: {
            enum: [...FLOOR_MATERIALS],
            description:
              "`floor <pattern>`: the hatch the room's floor is drawn with. A drawing fact: no area, use or rule reads it. Omitted when not written.",
          },
          floor_offset: {
            type: "number",
            description:
              "`floor_offset <mm>`: signed height of this room's floor relative to its storey, in millimetres. Positive is up. Omitted when not written (the storey floor).",
          },
          floor_boards: {
            type: "object",
            additionalProperties: false,
            required: ["width", "length", "joint", "along", "origin"],
            description:
              "`floor boards <width>x<length> joint <gap> along <degrees> origin (x,y)`: straight boards whose seams are drawn in plan millimetres, one per joint, a board centre line through `origin`. A drawing fact: no area, use or rule reads it. Omitted when not written; never beside `floor`.",
            properties: {
              width: { type: "number", exclusiveMinimum: 0, description: "Board face width in millimetres." },
              length: {
                type: "number",
                exclusiveMinimum: 0,
                description: "Stock board length in millimetres (the legend's; no end joints are drawn).",
              },
              joint: {
                type: "number",
                minimum: 0,
                description: "Clear gap between long edges in millimetres; the pitch is width + joint.",
              },
              along: {
                type: "number",
                description: "Board direction in degrees, clockwise from +x (y down): 0 along x, 90 along y.",
              },
              origin: POINT_SCHEMA,
            },
          },
          x: { type: "number", description: "Top-left corner X in millimetres." },
          y: { type: "number", description: "Top-left corner Y in millimetres." },
          width: { type: "number", description: "Room width in millimetres." },
          height: { type: "number", description: "Room height in millimetres." },
          circle: {
            type: "object",
            additionalProperties: false,
            required: ["x", "y", "radius"],
            description:
              "`circle at (x,y) radius R`: a circular room by its centre and radius. An export writes it, beside the 48-sided `polygon`, where the plan's `grid` would move a vertex of that polygon. On input it is the room: `polygon`, `x`, `y`, `width` and `height` are then not read, so to move or resize the room edit `circle`, or remove it to read the polygon.",
            properties: {
              x: { type: "number", description: "Centre X in millimetres." },
              y: { type: "number", description: "Centre Y in millimetres." },
              radius: { type: "number", exclusiveMinimum: 0, description: "Radius in millimetres." },
            },
          },
          polygon: {
            type: "array",
            minItems: 2,
            description:
              "An implicitly-closed simple polygon of >=3 vertices (>=2 with an `arcs` entry) — the room's floor when it is not a rectangle. Replaces x/y/width/height on input; on output those remain as its bounding box.",
            items: POINT_SCHEMA,
          },
          arcs: {
            type: "array",
            description:
              "The ring's curved edges, one entry per `polygon` vertex: entry k is the edge from vertex k to vertex k+1 (the last, the closing edge back to the first), `arc (x,y) radius R [cw|ccw] [major]` as a wall point's `arc`, or null where the edge is straight. Present only on a ring with an arc; ignoring it leaves the chords.",
            items: {
              anyOf: [
                {
                  ...WALL_POINT_SCHEMA.properties.arc,
                  description: "A curved edge: `arc (x,y) radius R [cw|ccw] [major]`, from its vertex to the next.",
                },
                { type: "null" },
              ],
            },
          },
          area: { type: "number", description: "Output-only: floor area in square metres (2 dp)." },
          floor_polygon: {
            type: "array",
            description:
              "Output-only: the room's floor ring — a rectangle's four corners (clockwise from top-left), or the polygon's own vertices.",
            items: POINT_SCHEMA,
          },
        },
      },
    },
    walls_from_rooms: {
      type: "object",
      additionalProperties: false,
      required: ["exterior", "partition"],
      description:
        "`walls from rooms` (ADR 0028 §3): derive every wall from the rooms — an exterior ring on their outline and a partition on each shared edge. The derived walls are not listed in `walls`.",
      properties: {
        exterior: { type: "number", exclusiveMinimum: 0, description: "Exterior ring thickness in millimetres." },
        partition: { type: "number", exclusiveMinimum: 0, description: "Partition thickness in millimetres." },
        except: { type: "array", items: { type: "string" }, description: "Room ids left out of the derivation." },
        status: {
          type: "string",
          enum: [...WALL_STATUSES],
          description:
            "`status existing|demolish|new`: the status of every wall the statement derives (as on a wall). Omitted when not written.",
        },
        after_openings: {
          type: "integer",
          minimum: 0,
          description:
            "How many rows of `openings` the statement is written after, so an opening an `open` clause derives keeps its place among them. Omitted when it comes before them all.",
        },
        open: {
          type: "array",
          description:
            "`open [id=] between A and B [width]`: the pair's partition is voided by a derived leaf-less opening across its clear span (not listed in `openings`).",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["between"],
            properties: {
              between: {
                type: "array",
                items: { type: "string" },
                minItems: 2,
                maxItems: 2,
                description: "The two room ids.",
              },
              id: { type: "string", description: "The derived opening's id, when the clause gives one." },
              width: {
                type: "number",
                exclusiveMinimum: 0,
                description: "Opening width in millimetres, centred on the clear span.",
              },
            },
          },
        },
        between: {
          type: "array",
          description: "`between A and B thickness t`: that one partition's thickness.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["between", "thickness"],
            properties: {
              between: {
                type: "array",
                items: { type: "string" },
                minItems: 2,
                maxItems: 2,
                description: "The two room ids.",
              },
              thickness: { type: "number", exclusiveMinimum: 0, description: "Partition thickness in millimetres." },
            },
          },
        },
      },
    },
    walls: {
      type: "array",
      description: "Wall polylines (poché-filled; host doors/windows/openings).",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["points"],
        properties: {
          instance: INSTANCE_MARKER,
          id: { type: "string", description: "Unique wall id." },
          category: {
            type: "string",
            description:
              'Free-form category such as "exterior" or "partition", also a host reference. The category "id" requires a nonempty id field.',
          },
          points: {
            type: "array",
            minItems: 2,
            description: "Polyline vertices in order. Not read on a wall with a `face`.",
            items: WALL_POINT_SCHEMA,
          },
          thickness: { type: "number", description: "Wall thickness in millimetres." },
          height: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: MAX_HEIGHT,
            description:
              "How tall the wall STANDS, in millimetres — a vertical height, NOT a plan extent like a room's `height`. Defaults to the plan's `storey_height` (3000). It draws nothing: a floor plan is a horizontal cut. An opening's `head` may not exceed it.",
          },
          defaults: {
            type: "array",
            items: { enum: ["height", "id"] },
            description:
              "The fields of this wall whose value the plan did not write: `height` here is the default that applied, reported for a reader. On input a field named here is not written back, so it stays the default; to set it, remove its name from `defaults`. `id` named here is the one the plan gave a statement that wrote none; on input it is not written back where the plan would give the same id again.",
          },
          status: {
            type: "string",
            enum: [...WALL_STATUSES],
            description:
              "What becomes of the wall in a remodel: `existing` (the default when omitted), `demolish` or `new`. A `demolish` wall is drawn but encloses nothing, hosts nothing (a door, window or opening in it is E_OPENING_ON_DEMOLISHED_WALL) and counts in no area; where it stood between two rooms, they are joined. Omitted when not written.",
          },
          face: {
            type: "object",
            additionalProperties: false,
            required: ["side", "points"],
            description:
              "`face left|right`: the two points measured along one face of a straight wall. Written beside the centreline in `points` where measured walls change thickness on one face or the end of one only lies against another wall, which centrelines cannot state. On input it sets the wall and `points` is not read: move the wall in `face.points`, then make `points` agree. To work with centrelines alone, remove `face` from every wall, not from some.",
            properties: {
              side: {
                enum: [...RETAINING_SIDES],
                description: "The side of the run the face is on, walking from the first point to the second.",
              },
              points: {
                type: "array",
                minItems: 2,
                maxItems: 2,
                description: "The two ends of the run.",
                items: POINT_SCHEMA,
              },
            },
          },
          closed: { type: "boolean", description: "Whether the polyline closes back to its first vertex." },
          material: {
            type: "string",
            description: "Hatch material (brick, concrete, …); omitted for the default poché.",
          },
          material_scale: { type: "number", description: "Hatch tile-size multiplier (after material)." },
          material_angle: { type: "number", description: "Extra hatch rotation in degrees (after material)." },
        },
      },
    },
    openings: {
      type: "array",
      description: "Doors, windows and leaf-less cased openings — all must lie on a wall.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "width"],
        properties: {
          instance: INSTANCE_MARKER,
          kind: { enum: OPENING_KIND_ENUM, description: "Opening kind." },
          id: { type: "string", description: "Unique opening id." },
          x: {
            type: "number",
            description:
              "Center X in millimetres (on the wall centerline). Not read when `on` or `relation` is present.",
          },
          y: {
            type: "number",
            description:
              "Center Y in millimetres (on the wall centerline). Not read when `on` or `relation` is present.",
          },
          on: {
            type: "object",
            additionalProperties: false,
            required: ["wall", "at"],
            description:
              "Wall-attached placement (alternative to x/y): walk `wall` to position `at`. An export writes it, beside `x`, `y` and the host's category in `wall`, for an opening its plan places `on <wall> at <pos>`, so the opening follows its wall, and one measured `to jamb` keeps the measured jamb when `width` changes. On input it sets the position: to move the opening, edit `at`, or remove `on` and edit `x` and `y`.",
            properties: {
              wall: {
                type: "string",
                description:
                  "Host wall id or category to walk. It names the wall by its `id`: to rename a wall, change the wall's `id` and every `on.wall` that names it together.",
              },
              at: {
                type: "string",
                description:
                  'Position along the wall: a percentage ("40%"), millimetres ("1200"), "center" or an offset such as "600 from face end to jamb" or "400 from sky.start to jamb".',
              },
            },
          },
          relation: {
            type: "object",
            additionalProperties: false,
            description:
              "Relational placement (ADR 0028 §5), alternative to x/y on input: `between` two rooms (the wall on their shared edge) or `edge` (`<room>.top|bottom|left|right`, the exterior wall on it), at `at` (`center`, `<mm> from start|end|<room>.<edge>`, `<mm> from [face] start|end|<room>.<edge> to jamb`, `<mm> from <opening-id>.start|end to jamb`, `axis <label>`; a window on an edge may leave it out).",
            properties: {
              between: {
                type: "array",
                items: { type: "string" },
                minItems: 2,
                maxItems: 2,
                description: "The two room ids whose shared edge run hosts the opening.",
              },
              edge: { type: "string", description: "A room edge, `<room>.top|bottom|left|right`." },
              at: {
                type: "string",
                description:
                  "The position along the run or the edge, as the source writes it after `at`. An export gives the offset as a number when the source reads a name the document does not carry (a `let`, a loop variable, a component's parameter), calls a function, or holds a literal finer than 0.001.",
              },
            },
          },
          width: { type: "number", description: "Opening width in millimetres." },
          wall: { type: "string", description: "Host wall by id or category (else nearest)." },
          hinge: {
            enum: [...DOOR_ENUMS.hinge],
            description:
              "Hinge side relative to the wall direction: a door's, or a `casement` or `tilt_turn` window's when one was written.",
          },
          swing: {
            enum: [...DOOR_ENUMS.swing],
            description:
              "Hinged: which side of the wall the leaf sweeps to. Barn/bifold: which face the panel hangs on or folds toward. Not accepted on a sliding or pocket door.",
          },
          swing_building: {
            enum: [...DOOR_SWING_BUILDING],
            description: `\`swing ${DOOR_SWING_BUILDING.join("|")}\` as written: relative to the building (towards or away from the one face of the host wall that has floor), beside the wall-relative \`swing\` it resolved to. On input it wins over \`swing\`.`,
          },
          door_kind: {
            enum: [...DOOR_KINDS],
            description:
              "Door only. Door kind (default `hinged`, in which case this is omitted). A non-hinged kind has no swing arc; `hinge` is not accepted on one.",
          },
          window_kind: {
            enum: [...WINDOW_KINDS],
            description: "Window only. The kind word as written; omitted on a window with none.",
          },
          slide: {
            enum: [...DOOR_ENUMS.slide],
            description:
              "Which way a sliding-family panel travels to open, along the wall's direction (as `hinge` is). Only on a door with a sliding-family `door_kind`.",
          },
          mirror: {
            type: "boolean",
            description:
              "Door only. True on a door inside a reflecting `place` frame: it records the frame's reflection (a sliding door takes the other track), not the leaf's handedness. Absent otherwise. Output-only: `planFromJson` refuses `true` with E_JSON_MIRROR.",
          },
          open: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description:
              "How far the panel is DRAWN open, 0–1 (default 0.5). A drawing fact only — no measured output reads it. Only on a door with a sliding-family `door_kind`.",
          },
          lift: {
            enum: [...DOOR_LIFTS],
            description:
              "Where a garage door's panel goes when it opens: `standard` turns level at the head, `high` goes up the wall by `lift_high` first, `vertical` goes straight up. Garage door only; `standard` and `high` need `head`, from which the overhead depth is drawn.",
          },
          lift_high: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: MAX_HEIGHT,
            description:
              "With `lift: high` only: how far the panel goes up the wall above `head`, in mm. Less than `head`.",
          },
          leaf: {
            type: "number",
            exclusiveMinimum: 0,
            description:
              "One leaf's own width, in mm, where it is not the whole `width` (the hole in the wall). Hinged and double doors only; no wider than `width`, or half of it on a `double` door.",
          },
          clear_opening: {
            type: "number",
            exclusiveMinimum: 0,
            description:
              "What the door leaves to walk through, in mm, as its maker or designer states it: with both leaves open on a `double` door. Hinged and double doors only; no wider than `leaf`, or the two leaves together. The checks read it in place of their estimate, and half of it on a `double` door, one leaf.",
          },
          sill: {
            type: "number",
            minimum: 0,
            maximum: MAX_HEIGHT,
            description:
              "Bottom of the glazing above this storey's floor (beside a room with `floor_offset`, above the higher floor next to it), in millimetres (default 900 — GB 50352-2019's minimum for a residential external window). WINDOW ONLY: a door and a cased opening start at the floor. 0 is legal and means a floor-length window. Draws nothing.",
          },
          head: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: MAX_HEIGHT,
            description:
              "Top of the opening above this storey's floor (beside a room with `floor_offset`, above the higher floor next to it), in millimetres — 2100 for a door or a window. Left out of a cased opening that writes none, which ends at the top of its wall. Must be above `sill` and no higher than the host wall. Draws nothing.",
          },
          defaults: {
            type: "array",
            items: { enum: ["head", "id"] },
            description:
              "The fields of this opening whose value the plan did not write: `head` here is the default that applied, reported for a reader. On input a field named here is not written back, so it stays the default; to set it, remove its name from `defaults`. `id` named here is the one the plan gave a statement that wrote none; on input it is not written back where the plan would give the same id again.",
          },
          reveal: {
            type: "object",
            additionalProperties: false,
            required: ["from", "mm"],
            description:
              "WINDOW ONLY: where the frame stands in the thickness of its wall, as written (`reveal outside 100`). Absent, it stands in the middle.",
            properties: {
              from: {
                type: "string",
                description:
                  "The face of the wall the distance is measured from: `outside`, `inside` or the id of a room beside it.",
              },
              mm: {
                type: "number",
                minimum: 0,
                description: "Distance in millimetres from that face to the near side of the frame.",
              },
            },
          },
          frame: {
            type: "number",
            exclusiveMinimum: 0,
            description:
              "WINDOW ONLY: the frame's depth across the wall, in millimetres, as written. With `reveal`, the two together are at most the wall's thickness.",
          },
        },
      },
    },
    furniture: {
      type: "array",
      description: "Furniture and plumbing/kitchen fixtures.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category"],
        properties: {
          instance: INSTANCE_MARKER,
          category: {
            type: "string",
            description:
              "Furniture category, e.g. bed, sofa, wc, basin, stove. The category `id` requires a nonempty id field.",
          },
          id: { type: "string", description: "Unique furniture id." },
          defaults: {
            type: "array",
            items: { enum: ["id"] },
            description:
              "The fields of this row whose value the plan did not write: `id` named here is the one the plan gave a statement that wrote none. On input it is not written back where the plan would give the statement the same id again; to keep the id as written, remove its name from `defaults`.",
          },
          polygon: {
            type: "array",
            items: POINT_SCHEMA,
            minItems: 3,
            description:
              "An implicitly closed simple footprint. Replaces placement on input; x/y/width/height give its extent on output.",
          },
          room: { type: "string", description: "Owning room id (`in <room>`)." },
          x: { type: "number", description: "Top-left corner X in millimetres (resolved footprint)." },
          y: { type: "number", description: "Top-left corner Y in millimetres (resolved footprint)." },
          width: {
            type: "number",
            description: "Plan-axis width in millimetres. Give width and height together or omit both.",
          },
          height: {
            type: "number",
            description: "Plan-axis height in millimetres. Give width and height together or omit both.",
          },
          rotate: { enum: [...TURNS], description: "Quarter-turn rotation of the drawn symbol." },
          mirror: {
            type: "boolean",
            description:
              "True on a fixture that writes `mirror` and on every fixture inside a reflecting `place` frame, the two composed: it records the reflection, not the glyph's handedness, so a symmetric symbol carries it too (a handed one is drawn as its mirror image). Absent otherwise. `planFromJson` prints it as the `mirror` clause, and refuses it with E_JSON_MIRROR on a dotted id, a flattened instance's piece.",
          },
          centered: { type: "boolean", description: "Room-relative placement: centre inside `room`." },
          anchor: {
            // DERIVED from the parser's own `FURNITURE_ANCHORS`, never retyped.
            enum: [...FURNITURE_ANCHORS],
            description: "Room-relative placement: anchor to a corner/edge of `room`.",
          },
          inset: { type: "number", description: "Inset (mm) from the anchored edge." },
          flush: {
            type: "boolean",
            description: "Measure the anchored edge from the backing wall's inner face (needs `anchor`).",
          },
          against_wall: { type: "string", description: "Wall-anchored placement: back onto this wall id/category." },
          segment: { type: "number", description: "Which segment of a multi-segment wall (for against_wall)." },
          segment_select: {
            type: "string",
            // The exported v1 object promises a string-valued pattern. The two complete
            // alternatives now enforce the constraint, retaining the published one verbatim.
            pattern: "" as string,
            anyOf: SEGMENT_SELECT_PATTERNS.map((re) => ({ pattern: re.source })),
            description:
              "A segment selector as written (for against_wall): `north|south|east|west` or `containing <room>.<edge>`; re-emitted in place of `segment`.",
          },
          offset: {
            type: "number",
            description:
              "Distance (mm) to the piece's centre, never negative. For against_wall, from the segment's first point towards its second. For against_edge, from the edge's left end (top, bottom; positive to the right) or top end (left, right; positive down). Absent: the middle.",
          },
          side: {
            enum: ["left", "right"],
            description:
              "Which wall face to back onto (for against_wall), or which side of its `back` line the piece stands on.",
          },
          back: {
            type: "array",
            items: POINT_SCHEMA,
            minItems: 2,
            description:
              "The line the back of the piece runs on, with `depth` and `side`; one to five segments at right angles. It places the piece: `polygon`, x/y/width/height and `rotate` beside it say where it came to, and are compared with it on input.",
          },
          depth: { type: "number", exclusiveMinimum: 0, description: "With `back`: how deep the piece is, in mm." },
          against_edge: {
            type: "string",
            description: "Edge-anchored placement: back onto this room edge (`<room>.top|bottom|left|right`).",
          },
          facing: {
            type: "string",
            description: "Id of the piece, rectangular room or opening this piece faces; its turn is derived.",
          },
          clear_front: { type: "number", exclusiveMinimum: 0, description: "Declared clear depth (mm) in front." },
          clear_sides: { type: "number", exclusiveMinimum: 0, description: "Declared clear depth (mm) at each side." },
          clear_left: {
            type: "number",
            exclusiveMinimum: 0,
            description: "Declared clear depth (mm) on the piece's own left; not beside clear_sides.",
          },
          clear_right: {
            type: "number",
            exclusiveMinimum: 0,
            description: "Declared clear depth (mm) on the piece's own right; not beside clear_sides.",
          },
          clear_corners: {
            type: "boolean",
            description:
              "Keep clear the rectangle where clear_front meets each declared side too; needs clear_front and a side.",
          },
          clear_allow: {
            type: "object",
            additionalProperties: false,
            description: "Kinds of piece that may stand in a declared clear zone; a zone listed here needs its depth.",
            properties: {
              front: END_ALLOW,
              sides: SIDE_ALLOW,
              left: SIDE_ALLOW,
              right: SIDE_ALLOW,
              corners: END_ALLOW,
            },
          },
          seating: {
            type: "array",
            maxItems: 1,
            description:
              "Stools along one side of an `island` (`seating`): a rectangle placed by `x` and `y`, or a convex `polygon`. The island's size is its worktop's.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["stools", "overhang"],
              properties: {
                side: {
                  enum: [...SEATING_SIDES],
                  description: "The seated side of a rectangle, its own: read before `mirror` and `rotate`.",
                },
                from: { ...POINT_SCHEMA, description: "One end of the seated edge of a `polygon`." },
                to: { ...POINT_SCHEMA, description: "The other end of that edge." },
                stools: { type: "integer", minimum: 1, maximum: MAX_STOOLS, description: "How many stools." },
                overhang: {
                  type: "number",
                  minimum: 0,
                  description: "How far in millimetres the worktop passes the cabinets on that side.",
                },
                clear_behind: {
                  type: "number",
                  exclusiveMinimum: 0,
                  maximum: MODEL_RANGE_MM,
                  description: "Free floor asked for behind the stools, in millimetres (`clear behind`).",
                },
              },
            },
          },
          drain: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "edge"],
            description:
              "Where the floor of a `shower` drains (`drain channel`): a channel 70 mm wide along one side, centred on it.",
            properties: {
              kind: { enum: ["channel"], description: "What it drains to." },
              edge: {
                enum: [...SEATING_SIDES],
                description: "The shower's own side the channel runs along: read before `mirror` and `rotate`.",
              },
              offset: {
                type: "number",
                minimum: 0,
                description: "From that side to the near side of the channel, in millimetres. Absent: 0.",
              },
              length: {
                type: "number",
                exclusiveMinimum: 0,
                description: "Length of the channel in millimetres. Absent: the side less 100 mm at each end.",
              },
            },
          },
          sections: {
            type: "object",
            additionalProperties: false,
            required: ["height", "items"],
            description:
              "What a `tall_cabinet`, `pantry` or `larder` holds (`sections`), from the floor up. The heights of the items add up to `height`.",
            properties: {
              height: {
                type: "number",
                exclusiveMinimum: 0,
                maximum: MAX_HEIGHT,
                description: "Height of the cabinet over the finished floor, in millimetres.",
              },
              items: {
                type: "array",
                minItems: 1,
                maxItems: MAX_SECTIONS,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["kind", "height"],
                  properties: {
                    kind: { enum: [...SECTION_KINDS], description: "What the section is." },
                    height: {
                      type: "number",
                      exclusiveMinimum: 0,
                      maximum: MAX_HEIGHT,
                      description: "The section's own height in millimetres.",
                    },
                  },
                },
              },
            },
          },
          label: { type: "string", description: "Label for the generic rectangle fallback." },
        },
      },
    },
    dims: {
      type: "array",
      description: "Dimension lines.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to"],
        properties: {
          instance: INSTANCE_MARKER,
          from: { ...POINT_SCHEMA, description: "Start point." },
          to: { ...POINT_SCHEMA, description: "End point." },
          offset: {
            type: "number",
            description:
              "Distance (mm) of the dimension line from the line through `from` and `to`, at right angles to it. With y down, positive is below a dimension that runs left to right and to the left of one that runs down; swapping `from` and `to`, or a negative value, gives the other side.",
          },
          text: { type: "string", description: "Override text; defaults to the measured length." },
          mirror: {
            type: "boolean",
            description:
              "True on a dimension inside a reflecting `place` frame: it records the frame's reflection (the side a zero-offset call-out's number reads on). Absent otherwise. Output-only: `planFromJson` refuses `true` with E_JSON_MIRROR.",
          },
          diameter: {
            type: "string",
            description:
              "`dim diameter <room>`: the id of the circular room this call-out measures, written where that room carries its `circle` and the statement has no `offset` and no `text` but the figure the circle gives. `from`, `to` and `text` are what it came to. On input the statement is written back where a room beside it has that id and a `circle`, and `from`, `to`, `offset` and `text` are then not read; remove `diameter` to draw them as they are. To rename the room, change its `id` and this together.",
          },
          statement: {
            type: "integer",
            minimum: 1,
            description:
              "Rows with one number were drawn by one `dim` statement in a loop. Written only where the dimension warnings depend on it. On input they are written back as one `dim` in a `for`, so they are not reported as drawn over each other.",
          },
          measure: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "from", "to"],
            description:
              "`dim faces|clear` with its two points as written, where one of them has no wall to measure to (W_DIM_NO_WALL). On input it sets the dimension and the row's own `from` and `to` are not read: move the dimension here, or remove `measure` and edit `from` and `to`.",
            properties: {
              kind: { enum: ["faces", "clear"], description: "Measure to the outer faces or to the clear faces." },
              from: { ...POINT_SCHEMA, description: "Start point as written." },
              to: { ...POINT_SCHEMA, description: "End point as written." },
            },
          },
        },
      },
    },
    columns: {
      type: "array",
      description: "Structural columns.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["x", "y", "width", "height"],
        properties: {
          instance: INSTANCE_MARKER,
          id: { type: "string", description: "Unique column id." },
          x: { type: "number", description: "Top-left corner X in millimetres." },
          y: { type: "number", description: "Top-left corner Y in millimetres." },
          width: { type: "number", description: "Width in millimetres." },
          height: { type: "number", description: "Height in millimetres." },
        },
      },
    },
    outdoor: {
      type: "array",
      description:
        "Ground surfaces outside the building (`outdoor`): lawn, paving, deck, water, a balcony. NOT rooms: they are in no `rooms` row, no area total and no `input_graph` fact, and they obstruct nothing. They end no `edges` row, but a door that opens onto `water` with nothing walkable drawn over it has none. A rectangle (x/y/width/height) or an explicit `polygon` ring. Omitted when the plan has none.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind"],
        anyOf: [{ required: ["x", "y", "width", "height"] }, { required: ["polygon"] }],
        properties: {
          instance: INSTANCE_MARKER,
          id: { type: "string", description: "Unique surface id." },
          defaults: {
            type: "array",
            items: { enum: ["id"] },
            description:
              "The fields of this row whose value the plan did not write: `id` named here is the one the plan gave a statement that wrote none. On input it is not written back where the plan would give the statement the same id again; to keep the id as written, remove its name from `defaults`.",
          },
          kind: {
            enum: [...OUTDOOR_KINDS],
            description: "Which ground surface: decides the hatch, the tint and the CAD layer.",
          },
          x: { type: "number", description: "Top-left corner X in millimetres (a polygon's bounding box on output)." },
          y: { type: "number", description: "Top-left corner Y in millimetres (a polygon's bounding box on output)." },
          width: { type: "number", description: "Width in millimetres." },
          height: { type: "number", description: "Height in millimetres (a plan extent, not a vertical height)." },
          polygon: {
            type: "array",
            minItems: 3,
            description:
              "An implicitly-closed simple ring of >=3 vertices instead of the rectangle; replaces x/y/width/height on input. Not on a `balcony`, which is rectangle-only.",
            items: POINT_SCHEMA,
          },
          label: { type: "string", description: "Printed name, drawn with the area beneath it." },
          rail: {
            type: "array",
            description:
              "`rail <edges>` as written, on a `balcony` only: on output the sides it rails (an empty array is `rail none`); on input `all` and `none` are accepted too. Omitted when the rail is derived (every edge with no wall behind it), which the way back derives again.",
            items: { enum: [...RAIL_EDGES] },
          },
          steps: {
            type: "object",
            description:
              "`steps down|up <side> risers <n> going <mm> [drop <mm>]`: outside steps off one side of the rectangle, over that side's full width and (risers - 1) x going deep, outside x/y/width/height. Not on a `balcony`, `water` or a `polygon`.",
            additionalProperties: false,
            required: ["dir", "side", "risers", "going"],
            properties: {
              dir: { enum: ["down", "up"], description: "Which way the steps go from the surface." },
              side: { enum: [...RAIL_SIDES], description: "The side of the page they leave the surface on." },
              risers: { type: "integer", minimum: 2, maximum: 64, description: "How many risers." },
              going: { type: "number", description: "The depth of one tread in millimetres." },
              drop: { type: "number", description: "The whole height in millimetres, always positive." },
            },
          },
        },
      },
    },
    fences: {
      type: "array",
      description:
        "Fence runs on the ground (`fence`): straight polylines. NOT walls: a fence hosts no opening and is in no `walls` row. Omitted when the plan has none.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["points"],
        properties: {
          instance: INSTANCE_MARKER,
          id: { type: "string", description: "Unique fence id." },
          style: { enum: [...FENCE_STYLES], description: "How it draws. Defaults to `picket`." },
          points: {
            type: "array",
            minItems: 2,
            description: "Polyline vertices in order, straight runs only.",
            items: POINT_SCHEMA,
          },
          closed: { type: "boolean", description: "Whether the run closes back to its first vertex." },
        },
      },
    },
    keeps: {
      type: "array",
      description:
        "Invariants the plan declares (`keep`): checked when it is compiled, never solved, and drawn as nothing. A broken `hard` one is reported (W_KEEP_VIOLATED). Omitted when the plan has none. A keep that reads an axis, another storey or the lot is not representable.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["form", "targets"],
        properties: {
          form: {
            enum: [...KEEP_JSON_FORMS],
            description:
              "`align`: the targets stand on one line. `equal`: they have one `measure`. `offset`: the first stands `mm` right of or below the second (negative: left or above). `min clear`: the room has `mm` free between wall faces. `fixed`: the target stands at `mm`.",
          },
          measure: { enum: [...KEEP_JSON_MEASURES], description: "What `equal` compares. Required there only." },
          targets: {
            type: "array",
            minItems: 1,
            items: { type: "string" },
            description:
              "What it names, in order: a rectangular room's edge or centre line (`liv.right`, `liv.cx`), a wall id (`p`, or `p segment 1` of a wall with several), or a room, opening or furniture id where the form reads one.",
          },
          mm: { type: "number", description: "The length of `offset`, `min clear` and `fixed`. Required there only." },
          grade: { enum: [...KEEP_JSON_GRADES], description: "How strictly it is meant. Defaults to `hard`." },
        },
      },
    },
    components: {
      type: "array",
      description:
        "The components used by the placements in `instances`. The exporter includes both arrays when it can carry at least one placement on this storey and marks each flattened instance row with `instance`. Each body is what one instance resolved to in the component's own frame and names (`liv`, not `west.liv`), with the same row shapes as the root: a `walls from rooms` statement as written, never the walls it derives. A component that took parameters is carried with its arguments already applied; instances that resolved to different bodies are its `variants`. planFromJson prints each as a `component`. Not representable: a nested `place` and an imported component. Such a storey is exported flattened with neither key and its `place`s reported as dropped, or refused (E_JSON_DERIVED_IN_INSTANCE) where an instance derives its walls.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "body"],
        properties: {
          name: { type: "string", description: "The component name, as `place` names it." },
          body: BODY_SCHEMA,
          variants: {
            type: "array",
            description:
              "The other bodies this component's instances resolved to (other arguments), in the order first placed; omitted when every instance resolved to `body`. planFromJson then prints the component with one parameter that selects the body.",
            items: BODY_SCHEMA,
          },
        },
      },
    },
    instances: {
      type: "array",
      description:
        "The placements this document carries, in source order. This array is present exactly when `components` is present. `describe().instances` also lists placements that draw nothing. The exporter omits them from this array and reports them under `place` in `dropped`. planFromJson prints each as `place <component>(…) as <name> at (x,y) [rotate r] [mirror m]`, between the root statements its marked rows stand between, so the rows come back in the order the document holds them.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "component", "at"],
        properties: {
          name: { type: "string", description: "The `as <name>` instance name; one level, so never dotted." },
          component: { type: "string", description: "A `components[].name`." },
          variant: {
            type: "integer",
            minimum: 1,
            description: "Which body it resolved to: `n` is `variants[n - 1]` of its component. Omitted for `body`.",
          },
          at: { ...POINT_SCHEMA, description: "Where the component's local (0,0) lands, in plan coordinates." },
          rotate: { enum: [...TURNS], description: "Quarter-turn of the instance (omitted when 0)." },
          mirror: { enum: ["x", "y"], description: "Axis reflection of the instance, applied before the rotation." },
        },
      },
    },
    title: {
      type: "object",
      additionalProperties: false,
      description: "Title-block metadata.",
      properties: {
        project: { type: "string", description: "Project name." },
        drawn_by: { type: "string", description: "Author / drafter." },
        date: { type: "string", description: "Date string." },
        number: { type: "string", description: "Drawing number, e.g. A-101." },
        revision: { type: "string", description: "Drawing revision, e.g. B." },
      },
    },
    verticals: {
      type: "array",
      description:
        "Output-only: the vertical circulation drawn on this storey (`stair`, `elevator`, `escalator`), in source order, each with the floor it stands on. The ids are those of `describe().verticals[]`, and the same id in another storey's document is the same shaft. Omitted when the storey draws none. Ignored on input: the document cannot write these statements back, so they are also reported as dropped. A row never has the `instance` marker, in a document that carries `components`/`instances` too: a component's body has no member for a run, so nothing regenerates it.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "id", "footprint"],
        properties: {
          kind: { enum: [...VERTICAL_KINDS], description: "What the run is; an `elevator` is a lift shaft." },
          id: { type: "string", description: "The run's id, shared by every storey it is drawn on." },
          dir: {
            enum: [...VERTICAL_DIRS],
            description: "`dir up|down` as declared on this storey. Not on an `elevator`.",
          },
          footprint: {
            ...FOOTPRINT_RINGS,
            description:
              "The floor the run stands on, in millimetres: rings of points, each implicitly closed. One rectangle, or for a stair written as flights and landings one rectangle per piece in climbing order (a flight first, then landing and flight in turn; a stair that ends on winders ends on a landing). The pieces themselves, never their bounding box, which on a turning stair holds floor that is no stair. A run inside a placed component is listed under its dotted id (`west.st`), already in plan coordinates.",
          },
        },
      },
    },
    voids: {
      type: "array",
      description:
        "Output-only: the holes in this storey's floor plate (`void`), in source order, under the ids of `describe().voids[]`. An id says nothing across storeys: each storey numbers its unnamed voids from `void_1`. Omitted when the storey declares none. Ignored on input, and reported as dropped. A row never has the `instance` marker (see `verticals`); one inside a placed component is listed under its dotted id.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "footprint"],
        properties: {
          id: { type: "string", description: "The void's id." },
          footprint: {
            ...FOOTPRINT_RINGS,
            description:
              "The hole, in millimetres: one ring, implicitly closed, the rectangle's four corners or the ring of the `polygon` spelling as written. Never the bounding box of a polygon. An array of rings, as a run's `footprint` is.",
          },
        },
      },
    },
    edges: {
      type: "array",
      description:
        "Output-only: connector edges from the modeled door/opening access graph. Two `door`s written as the leaves of one doorway are one edge.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to", "via", "type"],
        properties: {
          from: { type: "string", description: "One endpoint (room id or `exterior`)." },
          to: { type: "string", description: "Other endpoint (room id or `exterior`)." },
          via: { enum: ["door", "opening"], description: "Whether the connector is a door or a cased opening." },
          type: {
            enum: ["interior", "front"],
            description: "`front` connects the exterior (an entrance); else `interior`.",
          },
        },
      },
    },
    input_graph: {
      type: "object",
      description: "Output-only: interior-door adjacency dict, keyed by room id → neighbouring room ids.",
      additionalProperties: { type: "array", items: { type: "string" } },
    },
  },
}));
