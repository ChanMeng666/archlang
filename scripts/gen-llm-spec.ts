/**
 * Generate `spec.llm.md` — the learn-the-whole-language-in-one-prompt spec.
 *
 * Agents can read this file directly or through `arch spec`. It fits the grammar,
 * common gotchas, the CLI loop and two worked examples into a system prompt.
 *
 * Like `scripts/gen-grammars.ts`, the dynamic parts are pulled from the single
 * sources of truth so the spec can never drift: keyword lists come from
 * `src/grammar/tokens.ts`, and the worked examples are the real files under
 * `examples/`. {@link renderLlmSpec} is pure (examples passed in) so the drift
 * test (`test/llm-spec-drift.test.ts`) can regenerate it in-memory. Run
 * `npm run gen:spec` after editing; CI asserts no drift.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  CLEAR_ZONES,
  SEATING_SIDES,
  SECTION_KINDS,
  ARC_DIRS,
  AUTO_DIMS_MODES,
  COMPASS_DIRECTIONS,
  DIM_REFS,
  FURNITURE_ANCHORS,
  HEMISPHERES,
  AXIS_ALIGNS,
  FENCE_STYLES,
  ROUTE_KINDS,
  NORTH_DIRS,
  OUTDOOR_KINDS,
  RAIL_EDGES,
  REL_DIRS,
  REL_DIR_AXIS,
  SCHEDULE_SUBJECTS,
  STRIP_DIRS,
  ROOM_FACE_CLASSES,
  USE_KINDS,
  VERTICAL_DIRS,
} from "../src/ast.js";
import { BUILTIN_NAMES } from "../src/builtins.js";
import { STAIR_TURN_WORDS } from "../src/elements/stair.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { seatDrawingFamilies } from "../src/elements/fixture-families.js";
import { defaultFootprint, orientationMatters } from "../src/fixtures-catalog.js";
import {
  DOOR_ENUMS,
  DOOR_HINGE_NEAR,
  DOOR_KIND_CLAUSES,
  DOOR_KINDS,
  DOOR_LIFTS,
  DOOR_SWING_BUILDING,
  type DoorClauseName,
  type DoorKind,
  KEEP_GRADES,
  KEEP_WORDS,
  KEYWORDS,
  OUTDOOR_STEPS_WORDS,
  SCHEDULE_MODIFIERS,
  TITLE_FIELDS,
  WALL_STATUSES,
  RETAINING_SIDES,
  LOAD_BEARING,
  WINDOW_KINDS,
} from "../src/grammar/tokens.js";
import { FLOOR_MATERIALS, KNOWN_MATERIALS } from "../src/hatches.js";
import { buildManifest } from "../src/manifest.js";
import { AUTHORING_STAGES } from "../src/stages.js";
import { STYLE_KINDS, THEMES } from "../src/theme.js";
import { AUTO_SCALE_DENOMINATORS, PAPER_ORIENTATIONS, PAPER_SIZES } from "../src/sheet.js";
// The vertical datum's defaults are INTERPOLATED, never typed out: a language fact
// retyped into a document that describes the language is exactly the drift `check:drift`
// cannot see (v1.26's finding, and the reason this file interpolates every closed set).
import { DOOR_HEAD, MAX_HEIGHT, STOREY_HEIGHT, WINDOW_HEAD, WINDOW_SILL } from "../src/datum.js";
import { ID_AFTER_KIND_STATEMENTS, ORDER_FREE_STATEMENTS } from "../src/clause-order-lists.js";
import { COMPASS_DATUM_ALIASES, DATUM_WORDS } from "../src/room-datums.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { BACK_KINDS } from "../src/elements/back-line.js";
import { type SpecTopicTable, joinSpecTopics, splitSpecTopics, topicNames } from "../src/spec-slice.js";
import { isDirectRun } from "./direct-run.js";
import { buildSignatures, renderSignaturesModule } from "./spec-signatures.js";

/** The auto-fit scale ladder as the spec prints it (`1:50 / 1:100 / …`). */
const SCALE_LADDER = AUTO_SCALE_DENOMINATORS.map((d) => `1:${d}`);

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** The example files embedded (all but their opening comment) under `## Worked examples`, in order. The page's lead
 *  example is {@link LEAD_EXAMPLE}, not a file: it replaced `attached.arch` (ADR 0028 §7). */
export const SPEC_EXAMPLES = ["parametric.arch"] as const;

/**
 * The CLI commands the `## CLI loop` table prints with their summary: the authoring loop
 * (compile, check, read the facts, correct, finish), the two lookups it points to, and two
 * whose bare name would mislead: `watch` (interactive) and `import` (a CLI converter, not the
 * language's `import` statement). The rest of the manifest is named on one line after the
 * table, and each summary is read on demand from `archlang context --section cli` or
 * `archlang://capabilities` (`docs/plans/product-roadmap/design/spec-context-audit.md` §2).
 * `test/llm-spec-drift.test.ts` holds every manifest command to one of the two.
 */
export const SPEC_CLI_ROWS = [
  "compile",
  "watch",
  "validate",
  "describe",
  "score",
  "lint",
  "repair",
  "fix",
  "finish",
  "impact",
  "context",
  "import",
  "explain",
] as const;

/**
 * The room-graph example the spec leads with (ADR 0028 §7, card PS3.6): rooms (absolute, then
 * relational), `walls from rooms` with an `open between`, then openings hosted by the rooms they
 * join, then one piece of furniture. It is the shortest plan that shows that whole chain, and it
 * is the first plan an agent reads, so it is written in the form that cannot express a missing
 * wall, a wall-free shared edge or an opening off its wall. `skills/archlang/SKILL.md` carries
 * the same text verbatim; `test/spec-forms.test.ts` compiles and lints both (0 diagnostics).
 */
export const LEAD_EXAMPLE = `plan "Room graph" {
  units mm
  grid 100
  room id=living at (0,0) size 4000x4000 uses living
  room id=hall right-of living size 1500x4000 uses hall
  room id=bedroom right-of hall size 3000x4000 uses bedroom
  walls from rooms exterior 200 partition 100 { open between living and hall }
  door on hall.bottom at center width 900 swing into hall
  door between hall and bedroom at 800 from start width 800 swing into bedroom
  window on living.left width 1500
  window on bedroom.right width 1200
  furniture bed in bedroom anchor bottom-right flush size 1500x2000
}`;

/** The relational directions that align on each cross axis, derived from
 *  {@link REL_DIR_AXIS} so the spec's axis rule and the compiler's cannot diverge.
 *  Rendering the pairing (rather than the flat six-word list) is what teaches an agent
 *  that `right-of … align left` is `E_ROOM_ALIGN_AXIS` and not a placement. */
const dirsOn = (axis: "v" | "h"): string => REL_DIRS.filter((d) => REL_DIR_AXIS[d] === axis).join("|");

/**
 * The fixture categories a `furniture` statement may omit `size` for, under any placement — one
 * name per family, and only the families that actually have a catalogued footprint.
 *
 * The furniture line used to spell eight of these out by hand, ending in an ellipsis. That
 * is a fact about the language retyped into a generator, which `check:drift` is structurally
 * blind to: it proves the generator reproduces its own output, never that the output is
 * true (the v1.26.0 defect class). Derived from the two owning tables, the sentence is true
 * by construction — the predicate is exactly the one `furniture.resolve()` applies, so a
 * footprint added or removed moves this list with it.
 */
const SIZE_OPTIONAL_FIXTURES: readonly string[] = CANONICAL_FIXTURES.filter((c) => defaultFootprint(c) !== null);

/**
 * {@link SIZE_OPTIONAL_FIXTURES} split by `orientationMatters`, the predicate the resolver turns
 * a catalogued footprint by under `in … anchor` (`placeInRoom`). Only a kind whose facing means
 * something is laid along the one walled edge an anchor names; the rest keep the rotate-0
 * footprint. The line prints the two groups in this order, so it never claims a turn the code
 * does not make (`test/fixture-classifier-drift.test.ts` executes it).
 */
const ANCHOR_TURNED_FIXTURES: readonly string[] = SIZE_OPTIONAL_FIXTURES.filter((c) => orientationMatters(c));
const ANCHOR_UNTURNED_FIXTURES: readonly string[] = SIZE_OPTIONAL_FIXTURES.filter((c) => !orientationMatters(c));

/**
 * Which kind-dependent clauses each door kind takes, rendered from `DOOR_KIND_CLAUSES` — the
 * table the resolver raises `E_DOOR_KIND_CLAUSE` from — with kinds that take the same clauses
 * grouped (`barn/bifold: swing slide open`), in `DOOR_KINDS` order of each group's first kind.
 *
 * It replaced four sentences of the door line that said the same thing in prose (PS7.9):
 * "`hinge` is hinged-only and `slide`/`open` sliding-family-only", "sliding/pocket take none"
 * (of `swing`), and "`garage` takes NO clause". Derived, the statement is true by construction —
 * the prose's "sliding-family" never said that `barn`/`bifold` take `slide` and `open` too.
 */
export function doorKindClauses(
  kinds: readonly DoorKind[] = DOOR_KINDS,
  table: Readonly<Record<DoorKind, Readonly<Record<DoorClauseName, boolean>>>> = DOOR_KIND_CLAUSES,
): string {
  const groups = new Map<string, DoorKind[]>();
  for (const k of kinds) {
    const clauses = (Object.keys(table[k]) as DoorClauseName[]).filter((c) => table[k][c]).join(" ") || "none";
    groups.set(clauses, [...(groups.get(clauses) ?? []), k]);
  }
  return [...groups].map(([clauses, ks]) => `${ks.join("/")}: ${clauses}`).join("; ");
}

/**
 * One-line grammar for each built-in element, keyed by element keyword. Keys MUST
 * match `KEYWORDS.element` exactly — {@link renderLlmSpec} throws otherwise, so a
 * new element can't ship without a spec line (the drift guard).
 */
export const ELEMENT_GRAMMAR: Record<string, string> = {
  wall: `wall [id=…] <category> thickness <mm> [material ${KNOWN_MATERIALS.join("|")} [scale <n>] [angle <deg>]] [height <mm>] [status ${WALL_STATUSES.join("|")}] [retaining ${RETAINING_SIDES.join("|")}] [${LOAD_BEARING}] [face ${RETAINING_SIDES.join("|")}] { (x,y) (x,y) … [arc (x,y) radius <mm> [${ARC_DIRS.join("|")}] [major]] … [close] } | between <A> and <B> | around [<A> …]   # On one H/V run, face left is above for →. category e.g. exterior/partition. Unlisted material: W_UNKNOWN_MATERIAL; \`scale\`/\`angle\`: either order, each once. \`close\` makes a loop. \`arc\`: circular, from the PREVIOUS vertex (default: minor arc turning \`ccw\` AS DRAWN, bowing right of travel; \`cw\`: the other circle; \`major\`: the long way round; R < chord/2 = E_ARC_RADIUS). A closed curve is two arcs. \`on <wall> at <pos>\` walks RUN length (an arc's R·θ, not its chord); \`furniture … against wall\` on an arc = E_FURN_AGAINST (use at+rotate). \`between\`/\`around\`: points from rooms (shared edge; outline, one ring cw from top-left vertex, no hole). \`status demolish\`: drawn; encloses, hosts (E_OPENING_ON_DEMOLISHED_WALL), measures nothing. \`retaining\` before or after \`status\`: earth's side as drawn (right = \`swing in\`), soil band; \`${LOAD_BEARING}\`: core band. Both annotate only: no structural or retaining-capacity check`,
  room: `room [id=…] at (x,y) size <W>x<H> [label "…" [at (x,y)]] [uses ${USE_KINDS.join("|")} …] [floor ${FLOOR_MATERIALS.join("|")}|boards <w>x<l> [joint <mm>] [along x|y|<deg>] [origin (x,y)]] [floor_offset <mm>]   # \`floor\`: a hatch; boards: \`origin\` centres one. \`floor_offset\`: from the storey floor. OR relational: room (${REL_DIRS.join("|")}) <roomId> [align <edge>] [gap <mm>] size <W>x<H> — align: ${AXIS_ALIGNS.v.join("|")} after ${dirsOn("v")}, ${AXIS_ALIGNS.h.join("|")} after ${dirsOn("h")} (middle=center, both OK). OR for \`size\`: clear <W>x<D> [faces <edge> ${ROOM_FACE_CLASSES.join("|")}]: taped size + half each edge's \`walls from rooms\` wall (partition if a placement names the edge, else exterior). OR room polygon (x,y)… — implicitly closed, SIMPLE, >=3 vertices: exact area. A vertex may use a wall \`arc\` (end \`arc (x0,y0) …\` to curve the closing edge): area exact, \`floor_arcs\`; R < chord/2 = E_ROOM_ARC_RADIUS. A slanted one REFUSES relational placement and \`anchor\` (E_PLACE_POLY): \`at (x,y)\` [+ rotate]. OR room circle at (cx,cy) radius <mm> — area EXACT πR², \`floor_circle\`. OR from walls at (x,y), H/V walls only. DATUMS: a rectangular room r has r.${DATUM_WORDS.join("|")}: numbers for walls, openings, furniture, dims; not in a \`let\` or a room's own at/size (E_DATUM_BEFORE_ROOMS). ${Object.keys(COMPASS_DATUM_ALIASES).join("|")} only at a \`north up\` root (E_DATUM_COMPASS); circle, slanted polygon: E_ROOM_NOT_RECTANGLE`,
  // The two value lists are INTERPOLATED from `DOOR_ENUMS` (+ `DOOR_HINGE_NEAR`), never
  // typed out: this line is prose inside a generator, so a retyped list would document a
  // language that no longer exists while `check:drift` stayed green. `assertDoorEnumsRendered`
  // below is the guard that keeps it interpolated.
  door: `door [id=…] [${DOOR_KINDS.join("|")}] (at (x,y) | on <wall|room.edge> at <pos> | between <A> and <B> at <pos>) width <mm> [wall <id|category>] [hinge ${DOOR_ENUMS.hinge.join("|")}|${DOOR_HINGE_NEAR.map((v) => `near ${v}`).join("|")}] [swing ${DOOR_ENUMS.swing.join("|")}|${DOOR_SWING_BUILDING.join("|")}|into <roomId>] [slide ${DOOR_ENUMS.slide.join("|")}] [open <0..1>] [lift ${DOOR_LIFTS.map((v) => (v === "high" ? "high <mm>" : v)).join("|")}] [leaf <mm>] [clear opening <mm>] [head <mm>] [on <stair>.landing [<n>]]   # <pos>: mm along wall (expression ends at \`%\`, parenthesise modulo), \`center\`, \`<mm> from start\`/\`end\`/\`<room>.<edge>\` (to the CENTRE; start = smaller x/y, on a wall its first point), \`axis <label>\`. H/V: \`at 600 from [face] end to jamb\` (gap to near jamb), or \`at 400 from sky.start to jamb\` (outwards from .start/.end of a placed opening on the same segment, group and level, in door/window/opening order then source order). By rooms use center, offset or axis, required for a door. \`between\`: the rooms' shared edge; \`on <room>.<edge>\`: its exterior wall. There a jamb < max(100, t/2) from a meeting wall's face REFUSES (E_OPENING_NIB). \`wall …\` pairs with \`at (x,y)\` only (else PARSE ERROR). No kind = \`hinged\`; \`double\`, or barn/pocket \`slide both\` = two leaves of width/2, one per jamb; glazed_sliding: inner 2 of 4. Clauses BY KIND, any other of these REFUSES (E_DOOR_KIND_CLAUSE): ${doorKindClauses()}; on an \`arc\` wall only hinged/double (E_DOOR_KIND_CURVED). \`swing\`: hinged/double = the side the leaf sweeps (\`in\` = RIGHT of the wall's drawn direction; \`out\` = LEFT, so on a south wall drawn west to east \`out\` opens INTO the building; prefer \`${DOOR_SWING_BUILDING.join("|")}\` = towards/away from the one face with floor, E_SWING_SIDE if both or neither, or \`into <room>\`); barn/bifold = the FACE the panel hangs on / folds toward. \`glazed_sliding\`: \`width\` = wall opening, half of it passes. \`leaf\` = one leaf, centred in \`width\`; \`clear opening\` = clear width, all leaves open (E_DOOR_LEAF). \`slide\` reads along the wall like \`hinge\`; \`open\` is DRAWING-only (E_DOOR_OPEN_RANGE). \`lift standard|high\` need \`head\`. A \`pocket\` leaf needs its width + clearance of wall past its jamb, else W_POCKET_RUN. \`on st1.landing\`: the door stands on that landing of a turning stair, not on the floor, on the storey where it is \`dir up\`; \`head\` counts from there (E_DOOR_LANDING). A jamb nearer a wall CORNER than t: W_DOOR_NEAR_CORNER`,
  window: `window [id=…] [${WINDOW_KINDS.join("|")}] <placement as door, no between> width <mm> [wall <id|category>] [hinge ${DOOR_ENUMS.hinge.join("|")}] [sill <mm>] [head <mm>] [reveal (outside|inside|<room>) <mm>] [frame <mm>]   # \`hinge\`: casement/tilt_turn only; omit if unknown. \`on <room>.<edge>\` may omit \`at\` (centre). No pier: \`on r.top at corner r.right\` + \`on r.right at corner r.top\`; \`width\` to the outer face. \`sill\`/\`head\` bound the glazing; \`sill 0\`: floor-length; sill >= head: E_SILL_ABOVE_HEAD. \`reveal\`: that wall face to the near side of the frame; \`frame\`: its depth`,
  opening: `opening [id=…] <placement as door> width <mm> [wall <id|category>] [head <mm>]   # cased opening, no leaf; joins its two spaces in the access graph. \`head\` defaults to the HOST WALL's height`,
  roof_window: `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>] [status <s>]   # in the declared roof plane over it: \`length\` up the slope; dashed`,
  furniture: `furniture [id=…] <category> (at (x,y) | against wall <id|category> [segment <n>] [offset <mm>] [side left|right] | against <room>.<edge> [offset <mm>] | in <roomId> (centered | anchor <a> [flush] [inset <mm>])) [size <W>x<H>] [label "…"] [rotate <deg> | facing <id>] [mirror] [clear ${CLEAR_ZONES.join("|")} <mm> [allow <kind> [within <mm>]]…] [clear corners [allow <kind>]…] [seating (${SEATING_SIDES.join("|")}|edge from (x,y) to (x,y)) stools <n> overhang <mm> [clear behind <mm>]] [drain channel ${SEATING_SIDES.join("|")} [offset <mm>] [length <mm>]] [in <roomId>] [sections height <mm> { ${SECTION_KINDS.join("|")} height <mm> … }]   # OR \`<category> polygon (x,y) (x,y) (x,y) … [label "…"] [seating edge …] [in <roomId>]\`: no symbol. OR \`${BACK_KINDS.join("|")} back (x,y) (x,y)… depth <mm> [side left|right]\`: along its back, square bends, default left. \`seating\`: \`island\` only, its size the worktop's. \`drain\`: \`shower\` only. \`sections\`: \`tall_cabinet\`/\`pantry\`/\`larder\` only, floor up, adding up to its height. \`at\` size: plan W×H, depth away from wall. \`against\`: along×depth, \`offset\` to CENTRE (default midpoint), derives position+turn (\`side\` from \`in <roomId>\`, left = BELOW a left→right wall like \`retaining right\`). \`rotate\`: multiple of 90°, \`at\`/\`in\` only (E_FURN_AGAINST; multi-segment wall ⇒ \`segment <n>\`, or \`segment north|…\` (closed ring, outward face; north-up root only) or \`segment containing r.left\`; one match (E_SEGMENT_SELECT)). Any form may omit \`size\` for these + aliases (catalogued along×depth; \`at\`/\`in\` turn it by \`rotate\`; with no \`rotate\`/\`facing\`, \`anchor\` lays it along the one walled edge it names): ${ANCHOR_TURNED_FIXTURES.join("/")}; never along an edge: ${ANCHOR_UNTURNED_FIXTURES.join("/")}. \`anchor <a>\` is ${FURNITURE_ANCHORS.join("|")}; \`inset\` (default 0) pulls it in from that edge, measured from the room rectangle (a wall CENTERLINE); \`flush\` measures from the backing wall's inner FACE (E_FURN_FLUSH: \`centered\`/\`anchor center\`). Prefer anchors to guessed \`at\` or wall-thickness insets. \`facing <id>\` (a piece, rect room or opening) turns the front (rotate 0 = back north) to it; else E_FACING_MISS. Chair facing off table: W_SEAT_FACING_AWAY; chair/stool on a seat ${seatDrawingFamilies().join("/")} draws itself: W_SEAT_DRAWN_TWICE. \`clear\`: depth kept free but for \`allow\` kinds (\`within\` mm of the piece's back). \`clear corners\`: where \`front\` meets each side. \`mirror\`: left↔right, back stays`,
  dim: `dim [${DIM_REFS.join("|")}] (x,y)->(x,y) [offset <mm>] [text "…"]   # \`offset\` defaults to 300 (0 on the curve forms). A positive offset lands RIGHT of from→to as drawn, a negative one LEFT; inside the building: \`W_DIM_INSIDE\`. \`faces\` moves each endpoint out to the outer face of the wall it runs into, \`clear\` in to the inner face. CURVES: \`dim radius <wallId> [segment <n>]\` (R leader), \`dim diameter <roomId>\` (φ call-out), each \`[offset <mm>] [text "…"]\`: geometry and text come from the named element. \`dims auto\` adds an R per distinct arc, a φ per circular room; its chains skip curved/angled facades, so an opening there needs its own \`dim\` (W_OPENING_NOT_DIMENSIONED)`,
  column: "column [id=…] at (x,y) size <W>x<H>   # `at`: top left",
  stair: `stair [id=…] at (x,y) size <W>x<H> dir ${VERTICAL_DIRS.join("|")} [width <mm>] [rail …]   # a flight. \`at\` = footprint TOP-LEFT; runs along the LONG axis; \`dir up\` is entered at that axis's larger-coordinate end (arrow points N/W), \`dir down\` at the opposite end (arrow S/E). To swap ends, draw it at (0,0) in a \`component\` and \`place\` it \`mirror y\` if portrait (\`dir up\` entered from the north; \`at\` = its bottom-left), \`mirror x\` if landscape (from the west; \`at\` = its top-right). \`dir\` is declared per storey. MULTI-STOREY (\`elevator\`, \`escalator\` too): the SAME id on two \`level\` blocks is ONE SHAFT (\`describe().vertical\`): from a room you can reach, it reaches the other storey, no front door needed there; the storey above draws a \`void\` over the flight (W_STAIR_NO_VOID). \`rail\`: 3D only, its long sides (E_STAIR_RAIL). OR TURNING: stair dir ${VERTICAL_DIRS.join("|")} width <mm> [rail …] { flight at (x,y) size <W>x<H> [risers <n>] landing at … size … flight … } — pieces in climbing order on every storey, each touching the next; a landing replaces one going (E_STAIR_PIECES). \`risers\`: that flight's count, the step onto the landing or floor included; else drawn from its run. A quarter-turn landing exactly \`width\` × \`width\` may end \`winders <2–8>\`: that many steps fanning from its inner corner, each one going; \`turn ${STAIR_TURN_WORDS.join("|")}\` (as climbed) after it ends the stair there`,
  elevator: "elevator [id=…] at (x,y) size <W>x<H>",
  escalator: `escalator [id=…] at (x,y) size <W>x<H> dir ${VERTICAL_DIRS.join("|")}   # both narrow ends are entries`,
  roof: `roof (overhang <mm> [verge <mm>] [wall <id>|wall (<id>[,<id>]…)] | polygon (x,y)…)   # the eaves line, ONE outline. DRAWING-ONLY (grows the page). \`overhang\` offsets a CLOSED wall ring outward by thickness/2 + <mm>, mitred: the named \`wall\` or listed exterior walls (in order, match ends exactly, reverse as needed, thickness per edge, constant on straight runs), else the plan's one closed \`exterior\` wall (none/several = E_ROOF_AMBIGUOUS, unknown/unclosed = E_ROOF_WALL, <= 0 = E_ROOF_OVERHANG). An \`arc\` edge is E_ROOF_CURVED, a self-crossing offset E_ROOF_SELF_INTERSECT — so write \`polygon\`: the ring verbatim, implicitly closed, >= 3 effective vertices (E_ROOF_POLY_DEGENERATE). Flat: \`eaves <mm>\`, its top. Pitch (rectangle; data; \`--overlay headroom\` draws 1 m/2 m headroom lines): \`ridge x|y\` gable (ridge axis; \`verge\`: past its ends), \`rise up|down|left|right\` mono (high side) or \`edges eave|verge|wall…\`, one per edge from the first point: equal faces fall to the eaves, hips dashed, \`pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]\`, then for a side of a \`ridge\` \`up|down|left|right [pitch …] [eaves …] [ceiling …]\` (\`ceiling\` = \`flat\`: level); \`dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]\`: a wall dormer on that eave between two coordinates (E_ROOF_DORMER); eaves at the outer wall face, \`ceiling\` (\`overhang\` only) the kneewall at the inner face, \`slope\` its own (else parallel). Last \`status <s>\` (data). Not inside a \`component\` (E_ROOF_PLACEMENT)`,
  void: `void [id=…] (at (x,y) size <W>x<H> | polygon (x,y)…) [rail …]   # a hole in THIS storey's floor (stair well, atrium), \`at\` = TOP-LEFT. Not walkable (its edge is). The containing room's area still INCLUDES it: subtract the extent in \`voids[]\` (\`area_m2\` on a polygon). polygon: only horizontal/vertical edges (E_VOID_POLY). rail: a balustrade on the named edges, sides (rectangle) or 0-based numbers, n = point n→n+1 (polygon), all|none; omit the stair's arrival edge (E_VOID_RAIL). E_VOID_SIZE`,
  outdoor: `outdoor [id=…] ${OUTDOOR_KINDS.join("|")} (at (x,y) size <W>x<H> | polygon (x,y) (x,y) (x,y) …) [label "…"] [rail ${RAIL_EDGES.join("|")} …] [steps down|up <side> risers <n> going <mm> [drop <mm>]]   # GROUND outside the building: in \`outdoor[]\` and \`totals.outdoor_area_m2\`, not in \`rooms[]\`, \`totals.floor_area_m2\` or the access graph; obstructs NOTHING. \`rail\` is \`balcony\`-only (E_OUTDOOR_RAIL) and rectangle-only (E_OUTDOOR_POLY_DEGENERATE); omitted: every edge with no wall along it. \`steps\` run outward (E_OUTDOOR_STEPS); \`drop\`: whole height (omitted: down to \`site\`'s \`ground\`). W_OUTDOOR_OVERLAPS_ROOM: over a room's floor. W_BALCONY_NO_DOOR: no opening within a wall thickness. It grows the page (E_OUTDOOR_SIZE, E_OUTDOOR_POLY_SELF_INTERSECT)`,
  fence: `fence [id=…] [${FENCE_STYLES.join("|")}] { (x,y) (x,y) … [close] }   # a boundary line (default: the first). Not a wall: hosts NO opening, absent from the access graph. Grows the page. \`fences[]\`: \`length_mm\`, \`closed\`. An \`arc\` edge is E_FENCE_CURVED: write short straight runs`,
  walls: `walls from rooms exterior <mm> partition <mm> [status <s>] [{ except <room>… | open [id=] between <A> and <B> [width <mm>] | between … thickness <mm> }]   # a ring + a partition per shared edge (\`open\`: an opening across it, centred; else \`opening between\`); rooms tile one floor. Openings: never \`on <wall>\``,
  route: `route [id=…] ${ROUTE_KINDS.join("|")} (x,y)… [label "…"]   # drawn by \`show route <kind>\``,
  section: `section <name|int> (x,y)->(x,y) look ${COMPASS_DIRECTIONS.join("|")}   # plan level only, drawn on the lowest storey: a horizontal or vertical cut, looking across it. Adds \`sections[]\` (\`toward\`: the page direction)`,
};

/**
 * Statement keywords from `KEYWORDS.control` that introduce drawable content and so
 * need their own grammar line next to the elements (as opposed to the scripting /
 * structural keywords, which the Structure + Scripting sections cover).
 */
export const STATEMENT_GRAMMAR: Record<string, string> = {
  axes: "axes { x at <mm>, <mm>, … y at <mm>, <mm>, … }   # GB/T 50001 positioning axes. `x` are vertical, numbered 1,2,3… left to right; `y` horizontal, lettered A,B,C… BOTTOM to top without I/O/Z. Positions are expressions. Plan-level; statements read `axis.3`, `axis.B` as coordinates (no arithmetic in an opening's `at`), not in a `let`/`place`/component",
  level:
    'level <int> ["Name"] [height <mm>] [slab <mm>] [clear <mm>] { … }   # Page/storey. `heights.elevation` sums heights from ±0 (lowest or `datum level <n>`). `slab` below, `clear` floor to ceiling. Undrawn. `heights` adds `slab`, `clear_height` (`clear` else height minus slab above) or `clear_height_omitted`. W_CLEAR_HEIGHT_MISMATCH. With levels, draw inside (else E_LEVEL_MIX). Shared settings/`component`/`import`/global `let`/`set` outside. Unique signed integers, lowest first. Ids unique per level (see `stair`). `arch compile`: plan.L<n>.svg (`--level <n>` for one). Plan only. Adds `levels[]`',
  strip: `strip <${STRIP_DIRS.join("|")}> at (x,y) gap <mm> [height|width <mm>] { room [id=…] size <main>[x<cross>] [label "…"] [uses …] … }   # rooms end to end, \`gap\` apart; their shared cross size is \`height\` (right/left) or \`width\` (down/up). Plan level only`,
  zone: 'zone <id> ["Label"] [fill "#rrggbb"] { … }   # Group a wing anywhere a statement fits, even in `level`. Same scope, ids and geometry. Nests: zone `galleries` inside `west` is `west.galleries`. Innermost written zone alone tints `outdoor` under the hatch. `zones[]` (path/rooms/floor_area_m2) rolls rooms UP, so sums double-count. `describe --zone <path>` selects one wing',
  schedule: `schedule ${SCHEDULE_SUBJECTS.join("|")}   # Derived, any mix. \`rooms [${SCHEDULE_MODIFIERS.rooms}]\`: NAME (label or id), AREA, NET AREA, TOTALs, \`zone\` SUBTOTALs = \`schedule[]\`. \`net\` names the default net stamp. \`outdoor\`: NAME/KIND/AREA by zone for \`id=\`/label surfaces = \`schedule_outdoor[]\`. \`openings [${SCHEDULE_MODIFIERS.openings}]\`: D01…/W01… tags (sizes adds cm width) + door/window table. \`fixtures\`: family/label counts by room, no \`floor_lamp\``,
  legend: "legend [all]   # Hatches, status, window kinds, one row per zone tinting ground (`all` adds fixtures)",
  notes:
    'notes "…" ["…" …]   # a numbered NOTES table; repeats append. Drawing-only, like `legend` and title `number`/`revision`',
  site: `site { [street ${COMPASS_DIRECTIONS.join("|")}] [hemisphere ${HEMISPHERES.join("|")}] [boundary (x,y) (x,y) (x,y) …] [ground <mm>] [datum <mm> "<system>"] [terrain { tri (x,y,z) (x,y,z) (x,y,z) … }] }   # ONLY \`boundary\`, the LOT LINE, draws and grows the page, adding \`site.lot_area_m2\` + \`site.lot_bbox\`; \`ground\`: outdoor level vs ±0, up + (\`heights.ground\`); \`datum\`: ±0 above sea level (\`heights.datum_*\`); \`terrain\`: surveyed faces, whole mm, z vs ±0 (walls' ground: \`heights.walls[]\`). \`street\` is a TRUE compass direction (read WITH \`north\`) naming on \`site\`: \`back\`, \`equator_side\` (S north of the equator, else N), \`sunrise_side\` (E), \`sunset_side\` (W). An intent's \`windows.facing\` may assert those NAMES (no \`street\` = E_INTENT_NO_SITE). HEURISTIC: no sun model. ≥1 field (E_SITE_NO_STREET); no \`street\`: no \`site\` key (lot in \`lot\`), \`hemisphere\` feeds lint+taste only, one block (E_SITE_DUP), plan-level only`,
  // ADR 0033: every form, measure, level and grade word interpolated from `KEEP_WORDS`/`KEEP_GRADES`
  // (guarded in `renderLlmSpec`). The spec says what each grade does; the measures are the reference's.
  keep: `keep (${KEEP_WORDS.forms.align[0]} <d>… | ${KEEP_WORDS.forms.equal[0]} ${KEEP_WORDS.measures.join("|")} <id>… | ${KEEP_WORDS.forms.offset[0]} <d|id> from <d> <mm> | ${KEEP_WORDS.forms["min-clear"].join(" ")} <room> <mm> | ${KEEP_WORDS.forms["on-axis"].join(" ")} <label> <wall|column> | ${KEEP_WORDS.forms.stacked[0]} <room|stair|elevator|void> ${KEEP_WORDS.levels.join(" ")} <n>… | ${KEEP_WORDS.forms.fixed[0]} <d> at <mm> | ${KEEP_WORDS.forms["site-setback"][0]} (${KEEP_WORDS.forms["site-setback"][1]} ${KEEP_WORDS.sides.join("|")} <mm>… | ${KEEP_WORDS.forms["site-coverage"][1]} ${KEEP_WORDS.limit} <n>% | ${KEEP_WORDS.forms["site-far"][1]} ${KEEP_WORDS.limit} <n>)) [${KEEP_GRADES.join("|")}]   # CHECKED: draws/moves nothing. <d>: r.left…, axis <label>, straight wall; authored ids; stacked, site (advisory; needs \`boundary\`): plan root; others in their level. Broken: hard (default) W_KEEP_VIOLATED ±mm, fails \`validate --strict\`; soft in next; advisory in describe/validate/impact`,
  place:
    'place <component>(<args>) as <name> at (x,y) [rotate 0|90|180|270] [mirror x|y]   # a component, authored in LOCAL coords from (0,0). Ids inside become `<name>.<id>` (auto-ids restart per instance), which the plan addresses: `door on west.perimeter at 50%`, `describe --room west.main`. `mirror x` flips left↔right, `y` top↔bottom: swings mirror. `import "wing.arch" as wing` makes a WHOLE FILE a zero-arg component. Bare `<component>(<args>)` draws INLINE, in the caller\'s coords and id space',
};

/**
 * Plan-level SETTINGS — the `KEYWORDS.attribute` entries that lead a STATEMENT rather
 * than sitting as a clause of an element line. One line each, printed in the Structure
 * block.
 *
 * ## Why a third table exists (the D12 hole)
 *
 * The two guards above check `ELEMENT_GRAMMAR` against `KEYWORDS.element` and
 * `STATEMENT_GRAMMAR` against `KEYWORDS.control`. `dims` is neither: it is a
 * `KEYWORDS.attribute` entry that the parser dispatches as a plan statement
 * (`case "dims": this.parseDimsSetting(…)`), so it fell BETWEEN the two set-equality
 * guards and neither could notice that the spec never gave it a line of its own — the
 * same structural hole that let `strip` ship unspecced for three releases. Auditing the
 * parser's statement switch found `accTitle`/`accDescr` in exactly the same position:
 * both appeared in the spec only as bare words in the `**Attributes:**` bullet, with
 * their syntax written down nowhere.
 *
 * The membership test is the parser's plan-statement `switch`, not a judgement call: an
 * attribute keyword belongs here iff a `case` for it leads a statement. Everything else
 * in `KEYWORDS.attribute` is a CLAUSE of an element line ({@link CLAUSE_ATTRIBUTES}),
 * already documented by that element's grammar line — and {@link renderLlmSpec} asserts
 * the two exactly PARTITION `KEYWORDS.attribute`, so a keyword that changes category, or
 * a new one that appears at all, cannot slip between the tables again.
 *
 * Each entry is `<concrete form>   # <note>`, the same `\s{3,}#` convention the other two
 * tables use (so `clauseAtoms` reads them identically). The form is CONCRETE and
 * compilable rather than a placeholder grammar (`test/spec-forms.test.ts` compiles the block);
 * alternations therefore live in the note, exactly as `north up   # up|down|…` already did.
 * The block is an ```arch static fence: a skeleton with no element draws an empty plan, so
 * the docs site's /spec page shows it highlighted rather than as a live widget.
 */
export const SETTING_GRAMMAR: Record<string, string> = {
  units: "units mm   # settings come first, all OPTIONAL",
  grid: "grid 50   # snap grid",
  paper: `paper A3 landscape   # sheet: ${PAPER_SIZES.join("|")}, ${PAPER_ORIENTATIONS.join("|")} (${PAPER_ORIENTATIONS[0]} default)`,
  scale: "scale 1:50   # drawing scale",
  // `height` is a SETTING here and NOT in `CLAUSE_ATTRIBUTES`, even though it is also a
  // clause of `wall`/`level`/`strip`. The membership test is the parser's plan-statement
  // switch — a `case` for it leads a statement — and the two tables must PARTITION
  // `KEYWORDS.attribute`, so it can sit in exactly one. Its clause roles are taught by the
  // grammar lines of the elements that take it, which is the same argument that keeps
  // `overhang` and `rail` on the other side of the line.
  height: `height ${STOREY_HEIGHT}   # Floor-to-floor, undrawn. Wall overrides level header (body: E_PARSE) over plan. E_HEIGHT_RANGE outside (0,${MAX_HEIGHT}]. Head above wall: E_OPENING_ABOVE_WALL. Defaults: ${STOREY_HEIGHT}, door head ${DOOR_HEAD}, window sill/head ${WINDOW_SILL}/${WINDOW_HEAD}. \`height <mm> clear <mm>\`: single storey (else E_CLEAR_SCOPE). \`height\`/sill/head add opening heights + \`heights\`. slab/clear/datum/ground/terrain alone: \`heights\` only`,
  north: `north up   # ${NORTH_DIRS.join("|")}|<deg ≥0, clockwise> (arrow exact; facings only snap to nearest side); \`north|scale … hidden\`, \`title hidden\`: no arrow, bar, box; facts stay, a freed band may fit a finer auto scale`,
  dims: `dims auto all   # ${AUTO_DIMS_MODES.join("|")} (inside W×D in mm)`,
  accTitle: `accTitle "…"   # a11y name → SVG <title> under \`compile --accessible\``,
  accDescr: `accDescr "…"   # …and description → <desc>, replacing the derived caption. Both plan-level only (E_ACC_PLACEMENT)`,
  sheet: `sheet text { decimal "," total "SUMME" }   # drawn words (keys: reference); not describe/lint`,
};

/**
 * The other half of the {@link SETTING_GRAMMAR} partition: `KEYWORDS.attribute` entries
 * that are CLAUSES of an element line, not statements. Each is already taught by the
 * grammar line of the element that takes it, so it needs no line of its own — but it
 * must be named here, because a partition asserted against a list is only as good as the
 * list being exhaustive. Derived as "everything the parser's statement switch does not
 * lead with"; {@link renderLlmSpec} throws if it and `SETTING_GRAMMAR` do not exactly
 * cover `KEYWORDS.attribute`.
 */
/*
 * It used to ALSO be printed, whole, as the `## Keyword reference` section's **Element
 * clauses** bullet — 48 bare words a few lines below the element lines that already
 * spell each one out. That bullet is gone (v1.29), and the reason it could go is
 * structural rather than editorial: `assertScriptingKeywordsTaught` is now run over this
 * list too, so every entry is PROVED to appear in a code span or fence elsewhere in the
 * document. Before that guard, the partition check only established that each attribute
 * was CLASSIFIED as a clause — never that the classification was true — so the bullet was
 * the only thing keeping an unrendered clause on the page at all.
 *
 * ~475 characters of a hard, per-request token budget came back with it (see
 * test/llm-spec-drift.test.ts's cap, whose standing instruction is TRIM DUPLICATION
 * BEFORE RAISING). If the new guard goes red, render the clause in its element's grammar
 * line — do not bring the bullet back.
 */
export const CLAUSE_ATTRIBUTES: readonly string[] = [
  "expect",
  "reason",
  "material",
  "angle",
  "at",
  "size",
  "polygon",
  "circle",
  "arc",
  "radius",
  "width",
  "thickness",
  "label",
  "hinge",
  "swing",
  "slide",
  "open",
  "lift",
  "leaf",
  "offset",
  "text",
  "close",
  "id",
  // The pieces of a block `stair`, taught by `ELEMENT_GRAMMAR.stair`.
  "flight",
  "landing",
  "winders",
  "turn",
  // The `title { … }` field words, from their one list — taught by the Structure fence's
  // `title` line, which is rendered from the same list.
  ...TITLE_FIELDS,
  "from",
  "as",
  "right-of",
  "left-of",
  "below",
  "above",
  "align",
  "gap",
  "uses",
  "rotate",
  "against",
  "segment",
  "side",
  "on",
  "into",
  "near",
  "anchor",
  "inset",
  "flush",
  "mirror",
  "floor",
  "floor_offset",
  "faces",
  "clear",
  "dir",
  // Clauses of the `site { … }` block rather than of an element line, but the same
  // argument applies: both are already taught, concretely, by `STATEMENT_GRAMMAR.site`,
  // so neither needs a line of its own — it only has to be named here so the partition
  // against `KEYWORDS.attribute` stays exhaustive.
  "street",
  "hemisphere",
  // The `roof overhang <mm>` clause introducer — taught by `ELEMENT_GRAMMAR.roof`, which
  // is where both of its spellings live, so it needs no line of its own.
  "overhang",
  // v1.31. `rail` is a clause of `ELEMENT_GRAMMAR.outdoor`; `boundary` is a clause of the
  // `site` BLOCK rather than of an element line, exactly as `street`/`hemisphere` above
  // are — same argument, same table: `STATEMENT_GRAMMAR.site` teaches it concretely, so
  // it needs no line of its own and only has to be named here for the partition against
  // `KEYWORDS.attribute` to stay exhaustive.
  "rail",
  "boundary",
  // Clauses of `ELEMENT_GRAMMAR.outdoor` too, which teaches the four as one form.
  ...OUTDOOR_STEPS_WORDS,
  // v1.35. Both are clauses of `ELEMENT_GRAMMAR.window` (and `head` of `door`/`opening`
  // too), which teaches them concretely with their defaults and their three refusals — so
  // neither needs a line of its own and both only have to be named here for the partition
  // against `KEYWORDS.attribute` to stay exhaustive. `height` is NOT here: it moved to
  // `SETTING_GRAMMAR` when it became a plan statement.
  "sill",
  "head",
  // Where a window's frame stands in its wall, taught by `ELEMENT_GRAMMAR.window`.
  "reveal",
  "frame",
  // The body clauses of `ELEMENT_GRAMMAR.walls`, taught by that line.
  "except",
  "between",
  "and",
  // The relational opening position `at axis <label>` (ADR 0028 §5), taught by `ELEMENT_GRAMMAR.door`.
  "axis",
  // The pairwise wall form `wall … around [<A> …]` (ADR 0028 §4), taught by `ELEMENT_GRAMMAR.wall`.
  "around",
  // `furniture … facing <id>` (ADR 0029 §3), taught by `ELEMENT_GRAMMAR.furniture`.
  "facing",
  "allow",
  "within",
  "seating",
  "drain",
  "channel",
  "sections",
  "stools",
  "behind",
  "back",
  // `segment containing <room>.<edge>` (PS3.5), taught by `ELEMENT_GRAMMAR.furniture`.
  "containing",
  // The `keep` form words (ADR 0033), taught by `STATEMENT_GRAMMAR.keep`, which is rendered
  // from the same table (`KEEP_WORDS`).
  "equal",
  "depth",
  "stacked",
  "levels",
  "setback",
  "coverage",
  "far",
  "rear",
  "fixed",
  // `wall … status existing|demolish|new` (B3a), taught by `ELEMENT_GRAMMAR.wall` and `.walls`.
  "status",
  // `level … slab <mm>` (MF-D1), taught by `STATEMENT_GRAMMAR.level`.
  "slab",
  // `site { … ground <mm> }` (BW11), taught by `STATEMENT_GRAMMAR.site`; its `datum <mm> "<system>"`
  // (BW15.1) is the `datum` word below.
  "ground",
  // `datum level <n>` (BW11), a plan setting taught by `STATEMENT_GRAMMAR.level`: it names a storey,
  // so the single-storey Structure template, where a setting line is shown, cannot carry it.
  "datum",
  // `section … look <compass>` (RM6.1), taught by `ELEMENT_GRAMMAR.section`.
  "look",
  // `show route <kind>` (RM9.79), a plan setting taught by `ELEMENT_GRAMMAR.route`.
  "show",
  // `wall … retaining left|right` (BW15.4), taught by `ELEMENT_GRAMMAR.wall`.
  "retaining",
  "face",
  // `wall … load_bearing` (RM9.63), taught by `ELEMENT_GRAMMAR.wall`.
  "load_bearing",
  // `site { … terrain { tri … } }` (BW15.2), taught by `STATEMENT_GRAMMAR.site`.
  "terrain",
  "tri",
  // `zone … fill "#rrggbb"` (RM9.80b), taught by `STATEMENT_GRAMMAR.zone`.
  "fill",
  // A roof's declared planes (sloped-ceilings design), taught by `ELEMENT_GRAMMAR.roof`'s prose.
  "ridge",
  "rise",
  // A roof's faces by edge (RM9.140), taught on the same line.
  "edges",
  "pitch",
  "eaves",
  "ceiling",
  "slope",
  "flat",
  "dormer",
  "verge",
];

/**
 * `KEYWORDS.control` entries the Structure / Scripting sections document in prose, so
 * they need no grammar line. Every control keyword must appear either here or in
 * {@link STATEMENT_GRAMMAR} — {@link renderLlmSpec} throws otherwise. This is the guard
 * that `strip` slipped past when it only checked `KEYWORDS.element`: a new statement
 * keyword now cannot ship unspecced.
 *
 * The membership claim used to stop there, and "the prose sections cover these" is not a
 * claim a reader can check — it is a comment. It was also FALSE: `theme` and `style`
 * appeared nowhere in the document except as bare words in the `**Keyword reference**`
 * bullet, which is generated from `KEYWORDS.control` itself and so can never disagree
 * with this list. {@link assertScriptingKeywordsTaught} turns the claim into a check.
 */
export const SCRIPTING_KEYWORDS = [
  "plan",
  "component",
  "let",
  "theme",
  "title",
  "style",
  "import",
  "for",
  "if",
  "while",
  "else",
  "set",
];

const bullet = (items: readonly string[]): string => items.map((k) => `\`${k}\``).join(", ");

/** Placeholder the draft carries for the derived `Enums / values` bullet (see `renderLlmSpec`). */
const ENUMS_MARK = "@@ENUMS@@";
/** Where the control keywords no code span or fence shows are listed (derived, like the enums). */
const CONTROL_MARK = "@@CONTROL@@";

/**
 * Drift guard for the door clause vocabularies — the softer half of the same hazard
 * `gen-gbnf.ts` guards. `ELEMENT_GRAMMAR.door` is a prose string, so guard #1 (every
 * element has *an entry*) cannot tell whether the entry is still CORRECT: that is how a
 * v1.12 CLI reference survived three releases. This asserts the door line spells each
 * clause followed by that clause's full alternation, so a value added to the table but
 * not rendered here throws instead of shipping a spec that documents a language the
 * compiler no longer speaks. Exported so `test/door-enums.test.ts` can prove it fires.
 */
export function assertDoorEnumsRendered(
  doorLine: string,
  enums: Record<string, readonly string[]>,
  hingeNear: readonly string[],
  kinds: readonly string[] = DOOR_KINDS,
  swingBuilding: readonly string[] = DOOR_SWING_BUILDING,
): void {
  const kindForm = kinds.join("|");
  if (!doorLine.includes(kindForm)) {
    throw new Error(
      `ELEMENT_GRAMMAR.door does not render the door KIND alternation as \`${kindForm}\` — ` +
        `interpolate it from DOOR_KINDS instead of typing it out.`,
    );
  }
  for (const [clause, values] of Object.entries(enums)) {
    const rendered = `${clause} ${values.join("|")}`;
    if (!doorLine.includes(rendered)) {
      throw new Error(
        `ELEMENT_GRAMMAR.door does not render the "${clause}" clause as \`${rendered}\` — ` +
          `interpolate the value set from the enum table instead of typing it out.`,
      );
    }
  }
  const nearForm = hingeNear.map((v) => `near ${v}`).join("|");
  if (!doorLine.includes(nearForm)) {
    throw new Error(`ELEMENT_GRAMMAR.door does not render the \`hinge near\` vertex form as \`${nearForm}\`.`);
  }
  const buildingForm = `|${swingBuilding.join("|")}|`;
  if (!doorLine.includes(buildingForm)) {
    throw new Error(
      `ELEMENT_GRAMMAR.door does not render the building-relative \`swing\` form as \`${buildingForm}\`.`,
    );
  }
}

/**
 * The generalised form of {@link assertDoorEnumsRendered}, for every OTHER closed value
 * set the spec spells out.
 *
 * Same hazard, same shape: a set retyped into a grammar string is prose inside a
 * generator, so `check:drift` reproduces it — right or wrong — forever. The fix is to
 * interpolate it from its source array; this is what keeps it interpolated. Given the
 * text that is supposed to teach a set, it asserts the text still contains that set
 * rendered from the array, joined the way the spec prints it (`|` for an alternation,
 * a space for the built-in list, ` / ` for the scale ladder).
 *
 * So: add a value to `USE_KINDS` / `PAPER_SIZES` / `KNOWN_MATERIALS` / … and either the
 * spec grows the value (because the line interpolates) or `npm run gen:spec` THROWS
 * (because someone typed the list out again). It is the exact inverse of
 * `test/spec-forms.test.ts`'s `clauseAtoms` coverage: this asserts a table entry has a
 * rendering, that asserts a rendering has an exercise.
 */
export function assertVocabRendered(line: string, label: string, values: readonly string[], sep = "|"): void {
  const form = values.join(sep);
  if (!line.includes(form)) {
    throw new Error(
      `The ${label} value set is not rendered as \`${form}\` in the text that documents it — ` +
        `interpolate it from its source array instead of typing it out. Text was:\n  ${line.slice(0, 200)}…`,
    );
  }
}

/**
 * Every CODE context of the document — inline spans and fenced blocks — joined, with the
 * generated `## Keyword reference` section CUT FIRST: its bullets are rendered FROM the
 * lists being checked, so they are not evidence of anything.
 */
function codeContext(doc: string): string {
  const body = doc.replace(/\n## Keyword reference\n[\s\S]*?(?=\n## )/, "\n");
  return [
    ...[...body.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? ""),
    ...[...body.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1] ?? ""),
  ].join("\n");
}

/**
 * Throw when a triple backtick appears anywhere but a fence's own opening or closing line.
 *
 * {@link codeContext} pairs fences with a lazy match, so a "```" inside a fenced body or a
 * line of prose (the `arch md` summary's "```arch block" did it) closes the fence early and
 * shifts every later pairing: prose is then read as code and a keyword passes as taught. A fence
 * opens on a line that starts with "```" and closes on a line that is exactly "```". Exported so
 * `test/llm-spec-drift.test.ts` can prove it fires.
 */
export function assertNoStrayFence(doc: string): void {
  const lines = doc.split("\n");
  let openedAt = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const opens = openedAt < 0 && line.startsWith("```");
    const closes = openedAt >= 0 && line === "```";
    if (opens) openedAt = i;
    else if (closes) openedAt = -1;
    else if (line.includes("```")) {
      throw new Error(
        `spec line ${i + 1} holds a "\`\`\`" ${openedAt >= 0 ? `inside the fence opened on line ${openedAt + 1}` : "outside any fence"}, ` +
          `which breaks the fence pairing the keyword checks read. Reword it (e.g. "an arch fence").\n  ${line.slice(0, 200)}`,
      );
    }
  }
  if (openedAt >= 0) throw new Error(`the fence opened on spec line ${openedAt + 1} never closes.`);
}

/** Hyphen-aware whole-word test of one keyword against {@link codeContext}'s text. */
const inCode = (code: string, k: string): boolean => new RegExp(`(?<![\\w-])${k}(?![\\w-])`).test(code);

/**
 * Turn {@link SCRIPTING_KEYWORDS}'s membership claim into a CHECK.
 *
 * The list's meaning is "this keyword needs no grammar line because the prose sections
 * teach it". Nothing verified that, and it was quietly false: `theme` and `style` had no
 * syntax anywhere in the document. An agent reading the page learned only that two words
 * called `theme` and `style` exist — which is worse than silence, because it invites a
 * guess.
 *
 * The check: every listed keyword must appear inside a CODE context — an inline
 * `` `…` `` span or a fenced block — somewhere in the rendered body. Two scoping
 * decisions carry the weight:
 *
 *  - **The `## Keyword reference` section is CUT FIRST.** It is generated by
 *    `bullet(KEYWORDS.control)` from the very list this is checking, so leaving it in
 *    would make every keyword pass by construction — the check would test itself.
 *  - **A fenced block counts, not only an inline span.** `plan "Title" {` and
 *    `title { project "…" … }` teach their syntax perfectly well inside the Structure
 *    fence, and demanding a second, inline restatement of each would buy nothing but
 *    characters in a document with a hard size budget.
 *
 * Word boundaries are hyphen-aware, so `set` never matches inside `offset` and `if`
 * never inside `if`-containing identifiers. Exported so `test/spec-forms.test.ts` can
 * prove it fires.
 *
 * `what`/`remedy` parameterise the failure message, because {@link CLAUSE_ATTRIBUTES} is
 * now held to this same check — which is what let the `## Keyword reference` section's
 * **Element clauses** bullet be deleted. That bullet re-listed 48 attribute words as bare
 * names a few lines below the element line that already spells each one out, and the
 * partition guard in {@link renderLlmSpec} only proved every attribute was CLASSIFIED,
 * never that it was RENDERED — so the bullet was categorically redundant and not provably
 * so. It is provably so now, and the ~475 characters went back into the size budget.
 */
export function assertScriptingKeywordsTaught(
  doc: string,
  keywords: readonly string[],
  what = "SCRIPTING_KEYWORDS",
  remedy = "Either write the syntax into the Scripting section, or give the keyword a STATEMENT_GRAMMAR line.",
): void {
  const code = codeContext(doc);
  const missing = keywords.filter((k) => !inCode(code, k));
  if (missing.length > 0) {
    throw new Error(
      `${what} claims the document teaches ${missing.join(", ")}, but ` +
        `${missing.length === 1 ? "it appears" : "they appear"} in no code span or fence outside the ` +
        `generated keyword-reference bullet — which is rendered from this very list and so proves ` +
        `nothing. ${remedy}`,
    );
  }
}

/**
 * The clause vocabulary one grammar line TEACHES — the literal words a reader is
 * expected to type after the leading keyword.
 *
 * Pure and exported so `test/spec-forms.test.ts` can hold every rendered clause to an
 * exercised one. Reads ONLY the syntax half (the generator separates syntax from prose
 * with three spaces and a `#`), then drops everything that is not a literal:
 * `<placeholders>`, quoted strings, `(x,y)`/`(x,y,z)` coordinate templates, `->`, brackets/braces
 * /parens, ellipses, bare digits, and a three-word allowlist — the leading `keyword`
 * itself, `id` (from `[id=<name>]`, universal and already ruled by rule 6) and the `x`
 * of `WxH`.
 *
 * An alternation survives as ONE atom carrying its arms (`left|right`, `up|down`), so
 * the caller may treat it as satisfied when ANY arm is exercised — the spec teaches the
 * clause, not a duty to demonstrate every value (`DOOR_ENUMS` and friends already have
 * their own per-value tests). Order is first appearance; duplicates collapse.
 */
export function clauseAtoms(line: string, keyword: string): string[] {
  const syntax = line.split(/\s{3,}#/)[0] ?? line;
  const stripped = syntax
    .replace(/"[^"]*"/g, " ") // quoted string literals (`label "…"`)
    .replace(/<[^>]*>/g, " ") // <placeholders>, incl. <id|category> and <0..1>
    .replace(/\(\s*c?x\s*,\s*c?y\s*(?:,\s*z\s*)?\)/g, " ") // (x,y) / (cx,cy) / (x,y,z) coordinate templates
    .replace(/->/g, " ")
    .replace(/[{}[\]()…]/g, " ");
  const allow = new Set([keyword, "id", "x"]);
  const atoms: string[] = [];
  for (const raw of stripped.split(/\s+/)) {
    const atom = raw.replace(/^[,.;=]+/, "").replace(/[,.;=]+$/, "");
    if (!atom || !/^[A-Za-z]/.test(atom) || allow.has(atom)) continue;
    if (!atoms.includes(atom)) atoms.push(atom);
  }
  return atoms;
}

/**
 * The Elements block's keywords, in the order its lines print: every element keyword
 * (`KEYWORDS.element`), then each `KEYWORDS.control` statement that draws something
 * ({@link STATEMENT_GRAMMAR}). Each line leads with its keyword, so each is one reference topic.
 */
export function elementBlockKeywords(): string[] {
  return [...KEYWORDS.element, ...KEYWORDS.control.filter((k) => k in STATEMENT_GRAMMAR)];
}

/**
 * The page's `## ` sections as reference topics (card AF43), in page order: the topic name and
 * the heading its text starts at. The first also carries the H1 and the lead paragraph above its
 * heading; `clauses` (the Elements heading and its clause-order sentence) ends where the Elements
 * block begins, whose lines are topics of their own ({@link elementBlockKeywords}). The headings
 * are the template's own: {@link assertTopicsCutSpec} fails generation when a `## ` heading on the
 * page has no row here, or a row's heading is not on the page.
 */
export const SECTION_TOPICS: readonly (readonly [string, string])[] = [
  ["rules", "## The 7 rules that matter"],
  ["start", "## Start here: rooms first"],
  ["structure", "## Structure"],
  ["clauses", "## Elements"],
  ["scripting", "## Scripting"],
  ["keywords", "## Keyword reference"],
  ["cli", "## CLI loop"],
  ["examples", "## Worked examples"],
];

/** The reference topic table: {@link SECTION_TOPICS} and the Elements block's keywords. */
export function specTopicTable(): SpecTopicTable {
  return { sections: SECTION_TOPICS, elements: elementBlockKeywords() };
}

/**
 * Catalogue code subjects that are not an element keyword themselves, with the topics that teach
 * them. Every other code's subject (the word after `E_`/`W_`, lower-cased) maps to the element topic
 * of that name, when there is one (`E_DOOR_WIDTH` → `door`, `W_STAIR_NO_VOID` → `stair`); a subject
 * neither here nor a topic gets no `see`.
 */
export const CODE_SUBJECT_TOPICS: Readonly<Record<string, readonly string[]>> = {
  // `FURN` abbreviates the element keyword.
  FURN: ["furniture"],
  // Every opening kind is placed by the door line's placement forms; the window and opening lines refer to it.
  OPENING: ["door", "window", "opening"],
  // A door leaf's swing is a door clause.
  SWING: ["door"],
};

/**
 * Each catalogued code with the element topics that teach it, sorted by code: `validate`'s
 * `next.see`. Derived from the code's subject word ({@link CODE_SUBJECT_TOPICS}); fails when an
 * alias names a topic the table has not.
 */
export function codeTopics(table: SpecTopicTable = specTopicTable()): Record<string, readonly string[]> {
  for (const [subject, topics] of Object.entries(CODE_SUBJECT_TOPICS))
    for (const t of topics)
      if (!table.elements.includes(t))
        throw new Error(`CODE_SUBJECT_TOPICS.${subject} names "${t}", not an element topic`);
  const out: Record<string, readonly string[]> = {};
  for (const code of Object.keys(ERROR_CATALOG).sort()) {
    const subject = code.split("_")[1] ?? "";
    const topics =
      CODE_SUBJECT_TOPICS[subject] ??
      (table.elements.includes(subject.toLowerCase()) ? [subject.toLowerCase()] : undefined);
    if (topics !== undefined) out[code] = topics;
  }
  return out;
}

/**
 * Drift guard #7 (AF43): every `## ` heading on the page is a {@link SECTION_TOPICS} row, in order;
 * the table cuts the page; and the topics, joined back, are the page byte for byte, with nothing
 * before the first topic but the GENERATED comment line and the blank line after it.
 */
export function assertTopicsCutSpec(doc: string): void {
  const table = specTopicTable();
  const headings = doc.split("\n").filter((l) => l.startsWith("## "));
  const rows = SECTION_TOPICS.map(([, h]) => h);
  if (JSON.stringify(headings) !== JSON.stringify(rows))
    throw new Error(
      `SECTION_TOPICS is out of sync with the page's \`## \` headings.\n  page:  ${headings.join(" | ")}\n  table: ${rows.join(" | ")}`,
    );
  const cut = splitSpecTopics(doc, table);
  if (cut === null) throw new Error("the reference topic table does not cut spec.llm.md (src/spec-slice.ts)");
  if (!/^<!-- GENERATED [^\n]*-->\n\n$/.test(cut.header))
    throw new Error(
      `text before the first reference topic is not just the GENERATED line: ${JSON.stringify(cut.header)}`,
    );
  if (joinSpecTopics(cut.header, cut.topics, table) !== doc)
    throw new Error("the reference topics, joined, are not spec.llm.md");
  const names = cut.topics.map((t) => t.topic);
  if (JSON.stringify(names) !== JSON.stringify(topicNames(table)) || new Set(names).size !== names.length)
    throw new Error(`reference topics out of order or repeated: ${names.join(", ")}`);
}

/** Where `gen:spec` writes the topic table. */
export const SPEC_TOPICS_PATH = "src/spec-topics.ts";

/** Where `gen:spec` writes the typed signatures (card AF18). */
export const SPEC_SIGNATURES_PATH = "src/spec-signatures.ts";

/** Render {@link SPEC_SIGNATURES_PATH} from the grammar lines above. Pure. */
export function renderSpecSignaturesModule(): string {
  return renderSignaturesModule(buildSignatures({ ...ELEMENT_GRAMMAR, ...STATEMENT_GRAMMAR }, codeTopics()));
}

/** Render {@link SPEC_TOPICS_PATH}: the topic table and the code → topics map. Pure. */
export function renderSpecTopicsModule(): string {
  const table = specTopicTable();
  const sections = table.sections.map(([t, h]) => `  [${JSON.stringify(t)}, ${JSON.stringify(h)}],`).join("\n");
  const elements = table.elements.map((k) => JSON.stringify(k)).join(", ");
  const codes = Object.entries(codeTopics(table))
    .map(([c, ts]) => `  ${c}: [${ts.map((t) => JSON.stringify(t)).join(", ")}],`)
    .join("\n");
  return `// GENERATED by scripts/gen-llm-spec.ts (\`gen:spec\`) — do not edit by hand.

/**
 * The reference topics of \`spec.llm.md\` (card AF43), from the data that renders the page: each
 * \`## \` section's topic and the heading its text starts at, in page order, and the Elements
 * block's lines by leading keyword. \`src/spec-reference.ts\` cuts the page with it.
 */
export const SPEC_SECTION_TOPICS: readonly (readonly [string, string])[] = [
${sections}
];

/** The Elements block's lines, by leading keyword, in page order: one topic each. */
export const SPEC_ELEMENT_TOPICS: readonly string[] = [${elements}];

/**
 * Each catalogued code with the element topics that teach it (\`validate\`'s \`next.see\`), from the
 * code's subject word; a code not listed has none.
 */
export const CODE_TOPICS: Readonly<Record<string, readonly string[]>> = {
${codes}
};
`;
}

/**
 * Render `spec.llm.md` from the token source + the given example file contents
 * (a map of filename → source). Pure: no fs, no clock — safe for the drift test.
 */
export function renderLlmSpec(examples: Record<string, string>): string {
  // Drift guard: every element keyword must have a grammar line, and vice-versa.
  const elementKeys = [...KEYWORDS.element].sort();
  const grammarKeys = Object.keys(ELEMENT_GRAMMAR).sort();
  if (JSON.stringify(elementKeys) !== JSON.stringify(grammarKeys)) {
    throw new Error(
      `ELEMENT_GRAMMAR is out of sync with KEYWORDS.element.\n` +
        `  elements: ${elementKeys.join(", ")}\n  grammar:  ${grammarKeys.join(", ")}`,
    );
  }

  // Drift guard #2: every CONTROL keyword must be accounted for — either it introduces
  // drawable content (STATEMENT_GRAMMAR) or the prose sections cover it
  // (SCRIPTING_KEYWORDS). Without this, `strip` shipped for a whole release with no
  // syntax line anywhere in the spec (it is control, not element, so guard #1 missed it).
  const controlKeys = [...KEYWORDS.control].sort();
  const coveredControl = [...Object.keys(STATEMENT_GRAMMAR), ...SCRIPTING_KEYWORDS].sort();
  if (JSON.stringify(controlKeys) !== JSON.stringify(coveredControl)) {
    throw new Error(
      `KEYWORDS.control is not fully covered by the spec.\n` +
        `  control: ${controlKeys.join(", ")}\n  covered: ${coveredControl.join(", ")}\n` +
        `  Add each new keyword to STATEMENT_GRAMMAR (it draws something) or SCRIPTING_KEYWORDS (prose covers it).`,
    );
  }

  // Drift guard #2b: the same shape for `KEYWORDS.attribute`, which the two guards above
  // cannot see between them. An attribute keyword is either a plan-level STATEMENT (it
  // gets a `SETTING_GRAMMAR` line) or a CLAUSE of an element line (it is taught by that
  // element's line, and is named in `CLAUSE_ATTRIBUTES`) — never neither. `dims` was
  // exactly "neither" and had no syntax on the page at all; so were `accTitle`/`accDescr`.
  const attributeKeys = [...KEYWORDS.attribute].sort();
  const coveredAttributes = [...Object.keys(SETTING_GRAMMAR), ...CLAUSE_ATTRIBUTES].sort();
  if (JSON.stringify(attributeKeys) !== JSON.stringify(coveredAttributes)) {
    throw new Error(
      `KEYWORDS.attribute is not exactly partitioned by the spec.\n` +
        `  attributes: ${attributeKeys.join(", ")}\n  covered:    ${coveredAttributes.join(", ")}\n` +
        `  Add each new keyword to SETTING_GRAMMAR (the parser's statement switch leads with it) ` +
        `or CLAUSE_ATTRIBUTES (it is a clause of an element line, taught by that line).`,
    );
  }

  // Drift guard #3: the door line must still RENDER every door enum from the one table.
  assertDoorEnumsRendered(ELEMENT_GRAMMAR.door ?? "", DOOR_ENUMS, DOOR_HINGE_NEAR, DOOR_KINDS, DOOR_SWING_BUILDING);
  // …and the kind → clause table, which replaced the door line's per-kind refusal prose (PS7.9).
  assertVocabRendered(ELEMENT_GRAMMAR.door ?? "", "door kind → clause table", [doorKindClauses()], "");

  // Drift guard #4: every OTHER closed value set the spec spells out must still come
  // from its source array, on the very line that teaches it. One call per set — a value
  // added to any of these tables with no rendering throws here rather than shipping a
  // spec that documents a language the compiler no longer speaks.
  const el = (k: string): string => ELEMENT_GRAMMAR[k] ?? "";
  const st = (k: string): string => STATEMENT_GRAMMAR[k] ?? "";
  const sg = (k: string): string => SETTING_GRAMMAR[k] ?? "";
  assertVocabRendered(el("wall"), "wall material", KNOWN_MATERIALS);
  assertVocabRendered(el("wall"), "arc direction", ARC_DIRS);
  assertVocabRendered(el("room"), "room `uses`", USE_KINDS);
  assertVocabRendered(el("room"), "relational direction", REL_DIRS);
  // Asserted PER AXIS, not as the flat `REL_ALIGNS`. The flat list is what the line used
  // to render, and rendering it was the reason the spec could not say the one thing an
  // agent most needs about `align`: which three of the six a given direction takes. Since
  // `REL_ALIGNS` is concatenated from `AXIS_ALIGNS`, these two calls still cover all six —
  // they are strictly stronger, because a new edge must now be rendered on a NAMED axis.
  assertVocabRendered(el("room"), "relational alignment (vertical cross axis)", AXIS_ALIGNS.v);
  assertVocabRendered(el("room"), "relational alignment (horizontal cross axis)", AXIS_ALIGNS.h);
  // …and the direction↔axis pairing itself, so the two halves cannot be rendered beside
  // directions that do not take them.
  assertVocabRendered(el("room"), "directions aligning on the vertical axis", [dirsOn("v")], "");
  assertVocabRendered(el("room"), "directions aligning on the horizontal axis", [dirsOn("h")], "");
  assertVocabRendered(el("furniture"), "furniture anchor", FURNITURE_ANCHORS);
  // The size-optional fixture list, joined with `/` the way the line prints it. Guarding it
  // is the whole point: this is the list that was retyped, went stale, and shipped that way.
  // Split in two by the anchor-turn predicate; together they are the whole list.
  assertVocabRendered(el("furniture"), "anchor-turned size-optional fixture", ANCHOR_TURNED_FIXTURES, "/");
  assertVocabRendered(el("furniture"), "unturned size-optional fixture", ANCHOR_UNTURNED_FIXTURES, "/");
  assertVocabRendered(el("dim"), "dim endpoint reference", DIM_REFS);
  // NB: the `dims auto` mode set is asserted against `SETTING_GRAMMAR.dims` below, not
  // here. `dims` is a plan SETTING, and until it had a line of its own the `dim` element
  // line was the only place the set could live — so it carried it, and then said it
  // twice. One owner: the setting line prints the modes, the `dim` line points at it.
  assertVocabRendered(el("stair"), "vertical direction", VERTICAL_DIRS);
  assertVocabRendered(el("escalator"), "vertical direction", VERTICAL_DIRS);
  assertVocabRendered(el("outdoor"), "outdoor kind", OUTDOOR_KINDS);
  assertVocabRendered(el("window"), "window kind", WINDOW_KINDS);
  assertVocabRendered(el("outdoor"), "balcony rail edge", RAIL_EDGES);
  assertVocabRendered(el("fence"), "fence style", FENCE_STYLES);
  assertVocabRendered(st("strip"), "strip direction", STRIP_DIRS);
  assertVocabRendered(st("schedule"), "schedule subject", SCHEDULE_SUBJECTS);
  for (const [s, modifier] of Object.entries(SCHEDULE_MODIFIERS))
    assertVocabRendered(st("schedule"), "schedule modifier", [`${s} [${modifier}]`]);
  // The setting lines' own closed sets. `paper`/`north` were previously asserted against
  // the whole document, which was true but imprecise — the assertion should name the line
  // that must carry the set, so a future edit that moves the words elsewhere still fails.
  assertVocabRendered(sg("paper"), "paper size", PAPER_SIZES);
  assertVocabRendered(sg("paper"), "paper orientation", PAPER_ORIENTATIONS);
  assertVocabRendered(sg("north"), "north direction", NORTH_DIRS);
  assertVocabRendered(sg("dims"), "`dims auto` mode (setting line)", AUTO_DIMS_MODES);

  // A fenced block (not a bullet list) so the `<placeholder>` angle brackets are
  // safe everywhere they render (GitHub, npm, and the Vue-compiled docs site).
  // The tables keep their `\s{3,}#` separator (it is what `clauseAtoms` splits on); the page
  // prints two spaces before the `#`, the CLI blocks' convention, since every extra space on
  // ~40 lines is paid for on every request (PS7.9).
  const printed = (line: string | undefined): string => (line ?? "").replace(/\s{3,}#/, "  #");
  // The Elements block: one line per element keyword, then each drawing statement, in
  // `elementBlockKeywords()` order, which is also the order of the reference topics (AF43).
  const elementLines =
    "```text\n" +
    elementBlockKeywords()
      .map((k) => (k in ELEMENT_GRAMMAR ? ELEMENT_GRAMMAR[k] : STATEMENT_GRAMMAR[k]))
      .map(printed)
      .join("\n") +
    "\n```";

  // The Structure block's settings, rendered FROM `SETTING_GRAMMAR` in `KEYWORDS.attribute`
  // order. Splitting on the table's own `\s{3,}#` convention is what lets `clauseAtoms` read
  // these lines exactly like the other two tables'. The note follows its form after two
  // spaces, as on the element lines — column alignment is whitespace the prompt budget pays for.
  const settingKeys = KEYWORDS.attribute.filter((k) => k in SETTING_GRAMMAR);
  const settingParts = settingKeys.map((k) => {
    const [form = "", note = ""] = (SETTING_GRAMMAR[k] ?? "").split(/\s{3,}#\s*/);
    return { form, note };
  });
  const settingLines = settingParts.map((p) => `  ${p.form}  # ${p.note}`).join("\n");

  // `style <kind>` takes every element kind but three (`opening`; `walls`, whose derived walls
  // take `style wall`; and `route`, drawn by its kind's convention, RM9.79). Printing the RULE rather than the
  // ten-item list is both shorter (this page has a hard budget) and more useful — and it
  // is still derived: the exception is computed, and asserted to be exactly the set {opening, walls,
  // route}, so giving `opening` a palette (or taking another element's away) throws here.
  const styleless = KEYWORDS.element.filter((k) => !STYLE_KINDS.includes(k));
  if (styleless.join(" ") !== "opening walls route") {
    throw new Error(
      `The Scripting section says \`style\` takes any element kind but three (\`opening\`, \`walls\`, \`route\`), and ${styleless.length} ` +
        `element(s) now have no STYLE_KEYS entry (${styleless.join(", ") || "none"}). Rewrite the ` +
        `bullet to state the real rule — do not let the page keep asserting a shape the table lost.`,
    );
  }

  // The CLI table follows the manifest, in its order, but prints a row only for the
  // authoring-loop commands (`SPEC_CLI_ROWS`). Every other command is NAMED on one line after
  // the table, derived from the manifest, and its summary is read on demand: the same entry
  // is in `archlang context --section cli`, the website CLI reference and the MCP capabilities
  // resource (`spec-context-audit.md` §2, CLI loop). `suggest` is neither: the topology recipe
  // below teaches it. Only `commands` + `exitCodes` are read, and the spec never emits a
  // version — pass a constant so this stays pure (no package.json read) for the drift test.
  const manifest = buildManifest("0.0.0");
  const unknownRows = SPEC_CLI_ROWS.filter((n) => !manifest.commands.some((c) => c.name === n));
  if (unknownRows.length > 0) {
    throw new Error(`SPEC_CLI_ROWS names ${unknownRows.join(", ")}, which the CLI manifest does not have.`);
  }
  // First sentence only: the spec has a hard size budget (it goes in a system prompt),
  // so a long manifest summary must not silently eat into it.
  const brief = (s: string): string => s.split(". ")[0]!.replace(/\.$/, "");
  const cliRows = manifest.commands
    .filter((c) => (SPEC_CLI_ROWS as readonly string[]).includes(c.name))
    .map((c) => `arch ${c.name}  # ${brief(c.summary)}`);
  const cliNamed = manifest.commands
    .filter((c) => c.name !== "suggest" && !(SPEC_CLI_ROWS as readonly string[]).includes(c.name))
    .map((c) => `\`${c.name}\``);
  const cliLines =
    "```text\n" +
    cliRows.join("\n") +
    "\n```\n\n" +
    `Also ${cliNamed.join(", ")}: each in \`archlang context --section cli\` (MCP: \`archlang://capabilities\`).`;
  const exitLines = Object.entries(manifest.exitCodes)
    .map(([code, meaning]) => `\`${code}\` ${meaning}`)
    .join(" · ");

  const exampleBlocks = SPEC_EXAMPLES.map((name) => {
    const src = examples[name];
    if (src === undefined) throw new Error(`missing example "${name}" for spec generation`);
    // Without the file's opening comment (RM9.447): it lists in prose the constructs the code below it
    // shows. The comments inside the plan stay; they say what the code cannot (scope, dimension side).
    const code = src
      .replace(/\r\n/g, "\n")
      .replace(/^(?:#[^\n]*\n)+/, "")
      .replace(/\n+$/, "");
    return `### \`examples/${name}\`\n\n\`\`\`arch\n${code}\n\`\`\``;
  }).join("\n\n");

  const draft = `<!-- GENERATED by scripts/gen-llm-spec.ts (\`gen:spec\`) — do not edit by hand. -->

# ArchLang in one prompt

ArchLang compiles declarative \`.arch\` files to floor plans deterministically. Every error has a machine code and a \`fix\`.

## The 7 rules that matter

1. **Units are millimetres.** A 4-metre wall is \`4000\`, not \`4\`. Suffixes fold to mm: \`3.5m\`=3500, \`40cm\`=400, \`20mm\`=20, \`12ft6in\`=3810, \`1in\`=25 (25.4 rounded half away from 0).
2. **Top-left origin, +x right, +y DOWN** (SVG).
3. **Coordinates are \`(x, y)\` tuples; sizes are \`WxH\`** or \`<expr> x <expr>\` with spaces.
4. Put doors and windows on a wall's centreline. \`W_DOOR_OFF_WALL\`/\`W_WINDOW_OFF_WALL\`: no match or nearest > t/2+max(t,1) mm (t=thickness). Not checked on a storey without walls.
5. **String interpolation is \`"{expr}"\`** inside double quotes.
6. **\`id=\` goes right after the element keyword, or after the kind word of ${ID_AFTER_KIND_STATEMENTS.map((k) => `\`${k}\``).join(", ")}**. Ids are unique; omit \`id=\` (auto-generated) unless you reference the thing.
7. **\`let\`/\`for\`/\`if\`/functions are pure** and evaluate during compile.

## Start here: rooms first

Draw rooms (corridors too), derive walls and place openings by room:

\`\`\`arch
${LEAD_EXAMPLE}
\`\`\`

Mix explicit and derived walls.
An L is one \`room polygon\` of horizontal and vertical edges; \`walls from rooms\` keeps it one room. Wrapped round a room it shares several edges, so a door must pick one by an edge meeting that run at an end: \`door between liv and bed at 1500 from bed.top\`. \`at center\` there is \`E_OPENING_HOST_AMBIGUOUS\`. Its sides are its outermost runs: \`right-of liv\`, \`liv.left\`, \`anchor left\` read that run, never the box; a corner anchor needs a ring vertex; two runs on a side, \`.cx\`, \`centered\` refuse.

## Structure

\`\`\`arch static
plan "Title" {
${settingLines}
  # … elements and scripting …
  title { ${TITLE_FIELDS.map((f) => `${f} "…"`).join(" ")} }
}
\`\`\`

Without \`paper\`, \`scale\` prints NOT TO SCALE and drawn sizes grow with the building; with it,
annotations keep a fixed size in mm ON THE SHEET (× the scale denominator). \`paper\` without \`scale\` auto-fits the
finest of ${SCALE_LADDER.join(" / ")} that fits; with both, a plan too big for the sheet
keeps your scale and warns \`W_SCALE_OVERFLOW\`. \`describe --json\`
reports \`sheet\`. Large plans: \`paper A1\` + \`dims auto all\`.

## Elements

In ${ORDER_FREE_STATEMENTS.map((k) => `\`${k}\``).join(", ")}, clauses after placement (door/window kinds too) come in any order, once each (E_DUP_CLAUSE). Out of order, drop parentheses: \`rotate (90)\` reads as a call. Keys like \`rooms[]\` and \`totals.floor_area_m2\` come from \`describe --json\`.

${elementLines}

## Scripting

- \`expect <CODE> reason "…"\` before an element marks one matching lint warning (except \`correctness\`); up to 4 per element, each a different code. Misses warn. \`next\` skips matches. Score and eval count them.
- \`let NAME = expr\` — bind a constant.
- \`let f(a, b) = expr\` — a value-function; only yours and the built-ins are callable: \`${BUILTIN_NAMES.join(" ")}\`.
- \`for i in lo..hi { … }\` — loop over integers, \`hi\` excluded.
- \`if cond { … } else { … }\`.
- **Deprecated:** \`NAME = expr\` reassigns an existing binding (\`W_REASSIGN_DEPRECATED\`; bind a new name); \`while cond { … }\` (\`W_WHILE_DEPRECATED\`; use \`for\`).
- \`set door(hinge: ${DOOR_ENUMS.hinge.join("|")}, swing: ${DOOR_ENUMS.swing.join("|")})\` — scoped default for following doors; no other key or element is read (\`W_SET_VALUE_WORD\`). An imported component keeps its own file's.
- Arrays: \`[a, b, c]\`, indexed \`arr[i]\`. Operators: \`+ - * / %\`, \`== != < > <= >=\`, \`&& ||\`. Comments: \`# …\`.
- \`import "lib/x.arch": name\` and \`component name(args) { … }\` for reuse.
- \`theme ${Object.keys(THEMES).join("|")}\` — a named palette. \`theme [<name>] { key: value }\` overrides keys, \`theme from "#rrggbb"\` derives the palette from one colour, \`style <kind> { key: value }\` overrides keys of one element kind (any but \`${styleless.join("`, `")}\`). An unknown key is dropped with a warning (\`W_UNKNOWN_THEME_KEY\`/\`W_UNKNOWN_STYLE_KEY\`).

## Keyword reference

${CONTROL_MARK}${ENUMS_MARK}

## CLI loop

Commands take \`--json\` (result on stdout, messages on stderr) and read a file or stdin (\`-\`; not \`edit\`/\`watch\`). Exit codes: ${exitLines}.
Here \`arch\` means \`archlang\`. Coreutils owns \`arch\` on Linux, macOS and Git Bash.

${cliLines}

Flags:

\`\`\`text
arch compile plan.arch -o out.svg --json  # JSON: { ok, diagnostics, summary }. -f txt = zero-dep ASCII plan, dxf = blocks
arch validate plan.arch --strict --json  # fails on unexpected warnings
arch fix plan.arch --dry-run --json  # preview
arch validate plan.arch --intent brief.json --feedback --json  # gate on a brief's intent contract (miss → exit 2)
arch score plan.arch --brief brief.json --json  # or --taste generic (0–1); measures, never gates
arch impact new.arch --against old.arch --lock a,b
\`\`\`

**Self-correction loop:** compile (whenever \`ok\` is false, edit by each \`diagnostics[].fix\` at its \`line\`/\`col\`/\`span\`, recompile) → \`validate --json\` (fix its \`next\` first) → repair → \`describe --json\` to confirm intent without an image (floor area: \`net_area_m2\`; \`area_m2\` runs to wall centrelines).
Author in stages: \`validate --stage ${AUTHORING_STAGES.slice(1, -1).join("|")}\` in turn, advancing when \`at_stage.clean\`.

**Fix topology from facts, not guesses.** \`arch repair\` never adds a door or
window. On \`W_ROOM_UNREACHABLE\`, \`W_NO_ENTRANCE\`,
\`W_BEDROOM_NO_WINDOW\` or \`W_BATH_VIA_BEDROOM\`, \`arch suggest\` (or the MCP tool)
proposes openings, ready to paste. If none fits, read
\`describe --json\` (\`access.rooms[].reachable\`, room \`bbox\`/\`adjacent\`, building extent =
min/max of room boxes) and write the opening yourself (an exterior entrance into a cut-off living
space beats a bath via a bedroom), then \`repair\` again. Full recipe: the
\`workflow\` section of \`archlang context\` (MCP: \`archlang://context\`).

## Worked examples

${exampleBlocks}
`;

  // `## Keyword reference` lists only the value words (`KEYWORDS.enum`) the rest of the page
  // does NOT already show inside a code span or fence — a bullet re-listing all of them was
  // ~650 characters of a hard budget for words the grammar lines spell out in context. The
  // remainder is DERIVED from the rendered draft, so a new enum word that no line teaches
  // lands here automatically and an enum word that is taught stops costing a character.
  assertNoStrayFence(draft);
  const code = codeContext(draft);
  const untaughtEnums = KEYWORDS.enum.filter((k) => !inCode(code, k));
  // The control keywords the same way: a bullet re-listing all twenty-one was ~200 characters
  // for words the grammar lines and the Scripting section already show in code.
  const untaughtControl = KEYWORDS.control.filter((k) => !inCode(code, k));
  const doc = draft
    .replace(
      CONTROL_MARK,
      untaughtControl.length > 0 ? `- **Settings / control not shown above:** ${bullet(untaughtControl)}\n` : "",
    )
    .replace(
      ENUMS_MARK,
      untaughtEnums.length > 0
        ? `- **Enums / values not shown above:** ${bullet(untaughtEnums)}`
        : "- **Enums / values:** all shown above, in the grammar lines.",
    );

  // The sets the PROSE sections teach rather than a grammar line — same guard, scoped to
  // the whole document because no single line owns them. (`paper`/`orientation`/`north`
  // moved up to their own SETTING_GRAMMAR lines, which is strictly tighter.)
  assertVocabRendered(doc, "auto-fit scale ladder", SCALE_LADDER, " / ");
  assertVocabRendered(doc, "expression built-in", BUILTIN_NAMES, " ");
  assertVocabRendered(doc, "named theme base", Object.keys(THEMES));

  // Drift guard #5: `SCRIPTING_KEYWORDS` is a CLAIM about this document ("the prose
  // covers these"), so it is checked against the document it claims about — last, once
  // the text exists. It was false for `theme` and `style` until the bullet above.
  assertScriptingKeywordsTaught(doc, SCRIPTING_KEYWORDS);

  // Drift guard #6: the same check for `CLAUSE_ATTRIBUTES`, whose claim is "this is a
  // clause of an element line, so that line already teaches it". The partition guard
  // above only proves each attribute is CLASSIFIED; this proves the classification is
  // TRUE. It is what makes the `## Keyword reference` **Element clauses** bullet
  // redundant rather than merely repetitive, and that bullet is now gone — so if this
  // ever goes red the answer is to render the clause in its element's grammar line, not
  // to bring the bullet back.
  assertScriptingKeywordsTaught(
    doc,
    CLAUSE_ATTRIBUTES,
    "CLAUSE_ATTRIBUTES",
    "Render the clause in the grammar line of the element that takes it — or, if it now leads a " +
      "statement, move it to SETTING_GRAMMAR.",
  );
  // Drift guard #7 (AF43): the reference topics cut this page back into itself, byte for byte.
  assertTopicsCutSpec(doc);
  return doc;
}

/** Read the embedded example files from disk (CLI/main path only). */
function readExamples(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of SPEC_EXAMPLES) {
    out[name] = readFileSync(resolve(ROOT, "examples", name), "utf8");
  }
  return out;
}

export function main(): void {
  writeFileSync(resolve(ROOT, "spec.llm.md"), renderLlmSpec(readExamples()));
  writeFileSync(resolve(ROOT, SPEC_TOPICS_PATH), renderSpecTopicsModule());
  writeFileSync(resolve(ROOT, SPEC_SIGNATURES_PATH), renderSpecSignaturesModule());
  process.stdout.write(
    `✓ generated spec.llm.md, ${SPEC_TOPICS_PATH} and ${SPEC_SIGNATURES_PATH} from src/grammar/tokens.ts + examples/\n`,
  );
}

if (isDirectRun(import.meta.url)) main();
