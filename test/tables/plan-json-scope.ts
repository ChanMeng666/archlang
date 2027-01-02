/**
 * The Plan JSON scope table (RM3.1, design `docs/plans/product-roadmap/design/plan-json-scope.md` §2):
 * every top-level statement and element clause of `.arch`, and what Plan JSON claims to carry of it.
 *
 * - `round-trips`: written into the document and written back as the clause by `emit.ts`.
 * - `by-result`: the document holds what the form produced, not the form (a loop's elements, a
 *   relational position's coordinates); by design, and not a loss of the drawing or the facts.
 * - `partial`: part of it travels; what does not is the `dropped` clause named in `dropped`.
 * - `dropped`: none of it travels; `planToJson().dropped` names it with `dropped`.
 * - `refused`: the projection refuses the plan rather than export it (`import` in the library).
 *
 * `test/plan-json-roundtrip-law.test.ts` holds this table to the code both ways: every clause
 * `planToJson` can drop (`DROPPED_WORDS`, `src/cli/serialize.ts`, plus `keep`) has a row, and every
 * row's `dropped` is such a clause. It is not retyped anywhere else.
 */
export type ScopeStatus = "round-trips" | "by-result" | "partial" | "dropped" | "refused";

export interface ScopeRow {
  /** The form as the language spells it. */
  form: string;
  status: ScopeStatus;
  /** The `PlanJsonDroppedClause` words that report what does not travel (`partial`, `dropped`). */
  dropped?: readonly string[];
  /** Where it is carried, or why not. */
  note: string;
}

export const PLAN_JSON_SCOPE: readonly ScopeRow[] = [
  // --- plan-level statements and settings -----------------------------------------------------
  { form: 'plan "<name>"', status: "round-trips", note: "`plan`" },
  { form: "units mm", status: "round-trips", note: '`units: "mm"`; the parser accepts only `mm`' },
  {
    form: "grid",
    status: "partial",
    dropped: ["snap warnings"],
    note: "`grid`; a size or position it moves is in the document as the plan draws it, so the way back gives no `W_GRID_SNAPPED` (RM9.595)",
  },
  {
    form: "wall … material, room … floor: a word the language does not know",
    status: "dropped",
    dropped: ["unknown materials"],
    note: "it draws as no material, and the document has none (RM9.595)",
  },
  { form: "paper", status: "round-trips", note: "`paper`; a fitted scale is `scale_auto` and fits again" },
  { form: "scale", status: "partial", dropped: ["hidden"], note: "`scale`; `scale … hidden` is a sheet mark" },
  { form: "north", status: "partial", dropped: ["hidden"], note: "`north`; `north hidden` is a sheet mark" },
  {
    form: "site { street … hemisphere … }",
    status: "partial",
    dropped: ["site boundary", "site ground", "site datum", "site terrain", "site hemisphere"],
    note: "`site`; a site with no `street` (RM-D144) is left out, its `hemisphere` reported",
  },
  { form: "dims auto", status: "round-trips", note: "`dims_auto`" },
  { form: "height <mm> (plan)", status: "round-trips", note: "`storey_height`, under the heights gate" },
  { form: "height … clear <mm>", status: "partial", dropped: ["clear height"], note: "the height travels" },
  { form: "datum level <n>", status: "dropped", dropped: ["datum"], note: "BW11; a storey's document names no datum" },
  { form: "title { … }", status: "partial", dropped: ["hidden"], note: "`title`; `title hidden` is a sheet mark" },
  { form: "accTitle", status: "dropped", dropped: ["accTitle"], note: "accessibility metadata" },
  { form: "accDescr", status: "dropped", dropped: ["accDescr"], note: "accessibility metadata" },
  { form: "theme", status: "dropped", dropped: ["theme"], note: "style layer" },
  { form: "style <kind> { … }", status: "dropped", dropped: ["style"], note: "style layer" },
  { form: "axes", status: "dropped", dropped: ["axes"], note: "an `at axis …` opening is exported by its coordinates" },
  { form: "schedule rooms", status: "dropped", dropped: ["schedule rooms"], note: "sheet layer" },
  { form: "schedule openings", status: "dropped", dropped: ["schedule openings"], note: "sheet layer" },
  { form: "schedule outdoor", status: "dropped", dropped: ["schedule outdoor"], note: "sheet layer" },
  { form: "schedule fixtures", status: "round-trips", note: "`schedule_fixtures`" },
  { form: "legend", status: "dropped", dropped: ["legend"], note: "sheet layer" },
  {
    form: "show route <kind>",
    status: "dropped",
    dropped: ["show route"],
    note: "drawing switch, routed or not (RM9.103)",
  },
  { form: "notes", status: "dropped", dropped: ["notes"], note: "sheet layer" },
  { form: "sheet text { … }", status: "dropped", dropped: ["sheet text"], note: "sheet layer" },
  { form: "sheet text { decimal … }", status: "dropped", dropped: ["decimal mark"], note: "sheet layer" },
  {
    form: "level <n> [name] [height …] [slab …] [clear …] { … }",
    status: "partial",
    dropped: ["level"],
    note: "each storey is its own document in `pages`; the `level` header is not carried",
  },
  { form: "zone", status: "dropped", dropped: ["zone"], note: "its rooms travel" },
  {
    form: 'expect <CODE> reason "…"',
    status: "dropped",
    dropped: ["extension"],
    note: 'The prefix stays in the source. Its loss carries `annotation: "expect"`.',
  },
  {
    form: "keep",
    status: "partial",
    dropped: ["keep"],
    note: "`keeps[]` (PS4.10): each keep of the storey with its length evaluated; one that reads an axis, another storey, the lot or an instance exported flattened is dropped",
  },
  { form: "let, for, if … else, while, set, assignment", status: "by-result", note: "the elements they make" },
  { form: "strip", status: "by-result", note: "the rooms it expands to" },
  {
    form: "component + place",
    status: "partial",
    dropped: ["place", "place order", "component arguments"],
    note: "`components`/`instances` (RM3.1): each component as the body its instances resolved to, each `place` printed where its rows stand; reported are a nested `place` or an imported component (exported flattened), an order no position restates, and the parameters of a component placed with different arguments",
  },
  {
    form: "import",
    status: "refused",
    note: "the library refuses it by design; the CLI resolves it first and exports the flat result",
  },
  // --- elements and their clauses ---------------------------------------------------------------
  { form: "room (at … size, polygon)", status: "round-trips", note: "`rooms[]`" },
  {
    form: "room … uses",
    status: "round-trips",
    note: "only authored uses are written; a label-derived use is derived again (PS0.18, `78e0b7f9`)",
  },
  { form: "room … floor <pattern>", status: "round-trips", note: "`rooms[].floor` (RM3.1)" },
  { form: "room circle", status: "partial", dropped: ["circle"], note: "the document keeps the 48-gon" },
  { form: "room … label … at", status: "partial", dropped: ["label at"], note: "the label travels" },
  { form: "wall", status: "round-trips", note: "points, arcs, thickness, height, status, closed, material" },
  {
    form: "wall … material poche scale/angle",
    status: "partial",
    dropped: ["poche hatch"],
    note: "a non-default material carries its scale and angle",
  },
  {
    form: "wall … retaining left|right",
    status: "partial",
    dropped: ["wall retaining"],
    note: "BW15.4: the wall travels; its annotation, which the document has no field for, does not",
  },
  {
    form: "wall … load_bearing",
    status: "partial",
    dropped: ["wall load_bearing"],
    note: "RM9.63: the wall travels; its annotation, which the document has no field for, does not",
  },
  { form: "walls from rooms", status: "round-trips", note: "`walls_from_rooms`, never the walls it derives" },
  {
    form: "walls from rooms { open … between A and B }",
    status: "partial",
    dropped: ["opening order"],
    note: "the clause, in `walls_from_rooms.open`, and where it stands among the openings (`after_openings`, RM9.595); beside a `place` the way back writes the statement before the openings, so one written before it comes back after the opening it derives",
  },
  {
    form: "wall … face left|right",
    status: "by-result",
    note: "RM9.700 exports the resolved centreline and imports an ordinary point wall; where runs change thickness on one face, the run as written travels too (`walls[].face`, RM9.928), except in an instance that is only flattened (an import, a nested `place`)",
  },
  {
    form: "wall … between|around (a relational wall)",
    status: "by-result",
    note: "ADR 0028 §4: written as a wall with its resolved points",
  },
  {
    form: "room <dir> <ref> [align …] [gap …] (a relational room)",
    status: "by-result",
    note: "its resolved rectangle (`at` + `size`)",
  },
  {
    form: "door at (x,y)",
    status: "round-trips",
    note: "the clauses its kind accepts (`hinge`, `swing`, `swing inward|outward`, `slide`, `open`), `door_kind`, the host `wall`",
  },
  {
    form: "door … on <stair>.landing [<n>]",
    status: "partial",
    dropped: ["door landing"],
    note: "RM9.478: the door travels at its own height, on the floor; the document has no stair to stand it on",
  },
  {
    form: "window at (x,y)",
    status: "round-trips",
    note: "`window_kind`, `hinge`; `sill` only when the statement wrote it (J16): a default sill comes back a default",
  },
  { form: "opening at (x,y)", status: "round-trips", note: "an `open between` opening travels as its clause" },
  {
    form: "door|window|opening on <wall> at <pos> | at (x,y) wall <id>",
    status: "partial",
    dropped: ["opening host", "opening on"],
    note: "`on <wall> at <pos>` is written back (`on`, RM9.995), the wall by the name the statement gave it and the position with its number evaluated. One the document cannot say again (a position read off an axis, a `to jamb` measure on a wall with no id, a name over 80 characters, a number below 0) goes as its point and is reported (`opening on`). For a point, the resolved centre (`x`/`y`) and wall category can select another wall on import, and the compiler rejects the opening if the category names a demolished wall by id: both are reported (`opening host`), even inside a carried instance.",
  },
  {
    form: "door|window|opening between A and B | on <room>.<edge>",
    status: "round-trips",
    note: "`relation` (ADR 0028 §5); one positioned `at axis …`, or inside a `place`, is written by its coordinates",
  },
  { form: "furniture at (x,y)", status: "round-trips", note: "`x`/`y`, `rotate`, `mirror`, `label`, `in <room>`" },
  {
    form: "furniture in <room> centered|anchor …",
    status: "round-trips",
    note: "`centered`, `anchor`, `flush`, `inset` beside the resolved footprint",
  },
  {
    form: "furniture against wall … | against <room>.<edge>",
    status: "round-trips",
    note: "`against_wall` (`segment`, `segment_select`, `offset`, `side`) or `against_edge`; `rotate` un-turns the size",
  },
  {
    form: "furniture … facing <id> | clear front|sides|left|right [allow <kind> [within <mm>]] | clear corners",
    status: "round-trips",
    note: "`facing` on a piece of the plan itself (inside a `place`, its resolved `rotate`), `clear_front`, `clear_sides`, `clear_left`, `clear_right`, `clear_corners`, `clear_allow`",
  },
  {
    form: "furniture island … seating <edge> stools <n> overhang <mm> [clear behind <mm>]",
    status: "round-trips",
    note: "`seating[]`: `side` or `from`/`to`, `stools`, `overhang`, `clear_behind`",
  },
  {
    form: "furniture shower … drain channel <edge> [offset <mm>] [length <mm>]",
    status: "round-trips",
    note: "`drain`: `kind`, `edge`, `offset` and the channel's own `length`, written or not",
  },
  {
    form: "furniture tall_cabinet … sections height <mm> { <section> height <mm> … }",
    status: "round-trips",
    note: "`sections`: `height`, and `items` of `kind` and `height` from the floor up",
  },
  {
    form: "dim (x,y)->(x,y)",
    status: "round-trips",
    note: "`dims[]`; rows of one looped statement share `statement` where a dimension warning depends on it (RM9.953)",
  },
  {
    form: "dim faces|clear",
    status: "by-result",
    note: "its resolved two ends; the law fixtures hold the bytes. Where an end has no wall the run as written travels too (`dims[].measure`, RM9.953)",
  },
  {
    form: "dim radius",
    status: "partial",
    dropped: ["dim radius"],
    note: "its resolved two ends and text; the law fixtures hold the bytes. Under `dims auto` (but `walls`) the arc's own leader is drawn beside it on the way back, which is what is reported",
  },
  {
    form: "dim diameter",
    status: "by-result",
    note: "its resolved two ends and text, drawn once with or without `dims auto`. Where the room it measures comes back a polygon that room is reported as `circle`; where the room carries its `circle` (under a `grid` that would move the polygon) the row names it (`diameter`) and the statement is written back, so `dims auto` does not letter the circle a second time",
  },
  {
    form: "column",
    status: "partial",
    dropped: ["column order"],
    note: "`columns[]`, after the furniture: a column written before a piece comes back after it",
  },
  {
    form: "outdoor",
    status: "partial",
    dropped: ["outdoor order"],
    note: "`outdoor[]` (RM3.1, PS0.21), after the rooms: a surface written before a room comes back after it. A balcony's rail draws in its own CAD layer group, so its order against furniture and fences moves nothing",
  },
  {
    form: "fence",
    status: "partial",
    dropped: ["fence order"],
    note: "`fences[]` (RM3.1, PS0.21), after the furniture and columns: a fence written before one comes back after",
  },
  { form: "stair", status: "dropped", dropped: ["stair"], note: "listed output-only (`verticals`, RM9.12)" },
  { form: "elevator", status: "dropped", dropped: ["elevator"], note: "listed output-only (`verticals`, RM9.12)" },
  { form: "escalator", status: "dropped", dropped: ["escalator"], note: "listed output-only (`verticals`, RM9.12)" },
  { form: "roof", status: "dropped", dropped: ["roof"], note: "drawing-only" },
  { form: "void", status: "dropped", dropped: ["void"], note: "listed output-only (`voids`, RM9.12)" },
  { form: "section", status: "dropped", dropped: ["section"], note: "a drawing mark (RM6.1)" },
  { form: "route", status: "dropped", dropped: ["route"], note: "not projected, nor `show route` (RM9.79)" },
  {
    form: "roof_window",
    status: "dropped",
    dropped: ["roof_window"],
    note: "not projected, as its roof is not (RM9.146)",
  },
  { form: "hidden (any sheet mark)", status: "dropped", dropped: ["hidden"], note: "sheet layer" },
  {
    form: "a plugin's own element kind (`opts.plugins`)",
    status: "dropped",
    dropped: ["extension"],
    note: "no row for it; reported per kind and storey, its keyword as `text` (AF28)",
  },
  {
    form: "a wall, room, door, window, cased opening, piece of furniture or outdoor surface with no `id=` (an auto id)",
    status: "partial",
    dropped: ["auto id"],
    note: "the plan's own statement is named in its row's `defaults` and comes back with no id (RM9.1024); an element a `place` made is reported, its row written as `id=<auto id>`",
  },
];
