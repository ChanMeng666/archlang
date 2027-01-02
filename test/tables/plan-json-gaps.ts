/**
 * The shipped examples Plan JSON cannot carry, each with the language surface it loses and a
 * `proof` pattern that must still match the file. Shared by the library round-trip suite
 * (`plan-json.test.ts`) and the CLI one (`cli-plan-json-roundtrip.test.ts`), so the gap list is
 * written once.
 */
export const CANNOT_ROUND_TRIP: Record<string, { because: string; proof: RegExp }> = {
  // --- the sheet layer: `axes`/`schedule`/`legend`/`notes` have no JSON field -----
  "furnished-flat.arch": { because: "sheet layer — `schedule`", proof: /^\s*schedule\b/m },
  // Its order alone: its `column`s stand before its `furniture`, and the document lists them after.
  "museum.arch": { because: "`column` before `furniture`: `dropped` says `column order`", proof: /^\s*column\b/m },
  "sheet-notes.arch": {
    because: "sheet layer — `schedule` + `notes` (the title block's `number`/`revision` DO round-trip)",
    proof: /^\s*notes\b/m,
  },
  "practice-office.arch": {
    because: "sheet layer — `schedule` + `notes`; and `zone`",
    proof: /^\s*notes\b/m,
  },
  "corner-cafe.arch": { because: "sheet layer — `schedule` + `legend`; and `zone`", proof: /^\s*legend\b/m },
  // Its walls' `status` DOES round-trip; what is lost is the sheet layer, `north` and a room's
  // `label … at`.
  "remodel.arch": {
    because: "sheet layer — `schedule` + `legend`; and `north`, a room's `label … at`",
    proof: /^\s*legend\b/m,
  },
  "classroom-block.arch": {
    because: "sheet layer — `schedule` + `notes`; and `zone`",
    proof: /^\s*notes\b/m,
  },
  // --- the style layer: `theme`/`style` select paint, which the JSON does not carry -
  "themed.arch": { because: "style layer — `theme`", proof: /^\s*theme\b/m },
  "gallery-l.arch": { because: "style layer — `theme`; and a room's `label … at`", proof: /^\s*theme\b/m },
  "materials.arch": {
    because: "style layer — `style <kind> { … }`; and `schedule`/`legend`",
    proof: /^\s*style\b/m,
  },
  // --- curved plans: a wall `arc` travels, and under their `grid` the `room circle` does (RM9.989) ---
  "aquarium.arch": {
    because: "a room's `label … at`; and the sheet layer — `axes` + `schedule`",
    proof: /^\s*axes\b/m,
  },
  "hexagon-pavilion.arch": { because: "a room's `label … at`; and `theme`", proof: /label "[^"\n]*" at \(/ },
  "library.arch": {
    because: "`stair`/`elevator`, `zone`, a room's `label … at`; and the sheet layer",
    proof: /^\s*stair\b/m,
  },
  // --- drawing-only and ground elements: no JSON element kind ----------------------
  "tiny-house.arch": { because: "`roof` is deliberately absent from the projection", proof: /^\s*roof\b/m },
  "bungalow.arch": { because: "`roof`; and the sheet layer — `schedule`", proof: /^\s*roof\b/m },
  "courtyard-house.arch": { because: "`roof`; and the sheet layer + `zone`", proof: /^\s*roof\b/m },
  // `walls from rooms`, its polygon hall and (since RM3.1) the `outdoor patio` that covers the
  // courtyard hole all travel, so the way back resolves; what is lost is the sheet layer.
  "courtyard-family.arch": {
    because: "sheet layer — `schedule` + `legend`; and a room's `label … at`",
    proof: /^\s*schedule\b/m,
  },
  // --- storeys and composition -----------------------------------------------------
  "two-storey.arch": {
    because: "`level` — each storey projects alone and draws differently from its sheet; also `roof`/`void`/`stair`",
    proof: /^\s*level\b/m,
  },
  "townhouse.arch": {
    because: "`level` — each storey projects alone and draws differently from its sheet; also `roof`/`stair`",
    proof: /^\s*level\b/m,
  },
  // Plan JSON cannot write a stair back, of either form: `dropped` reports this one (#366).
  "turning-stair.arch": {
    because: "`level` — each storey projects alone and draws differently from its sheet; also `roof`/`stair`",
    proof: /^\s*level\b/m,
  },
  // Its `outdoor`s and `fence`s travel since RM3.1; the rest does not.
  "garden-house.arch": {
    because: "`level`, `roof`, `site … boundary` and the sheet layer",
    proof: /^\s*level\b/m,
  },
  // Its `place`d ensuites travel since RM3.1 (`components`/`instances`); the rest does not.
  "hillside-villa.arch": {
    because: "`level`, `roof`/`void` and the sheet layer",
    proof: /^\s*level\b/m,
  },
  // RM3.1 carries the `place`s of these two, each unit as the body it resolved to, and the way back
  // compiles to the same walls and rooms. What is left is the component's parameters (its four
  // units are four bodies) and the paint.
  "terrace-row.arch": {
    because: "style layer — `theme`; a room's `label … at`; the component's parameters",
    proof: /^\s*theme\b/m,
  },
  "clinic.arch": { because: "sheet layer — `schedule` + `legend`; and `zone`", proof: /^\s*legend\b/m },
  "transit-hall.arch": { because: "sheet layer + `zone` + `elevator`/`escalator`", proof: /^\s*escalator\b/m },
  // `import` is refused outright, by design — `planFromJson` says so in its own doc.
  "imports.arch": {
    because: "`import` — refused by design (`E_IMPORT_NOT_FOUND` on projection)",
    proof: /^\s*import\b/m,
  },
  "museum-wings.arch": { because: "`import` + `place` — refused by design", proof: /^\s*import\b/m },
  // This entry used to name the ONE genuine defect in this list — `planToJson`
  // projected a RESOLVER-DERIVED furniture position as an authored `at (x,y)`, which
  // `grid` then re-snapped, moving eight of this plan's twelve fixtures.
  // That is fixed: the projection now carries the placement CLAUSE, and this file
  // round-trips byte-identical once its `roof overhang` line is removed — which is the
  // ordinary by-design loss the rest of this list describes, and all that is left here.
  // The derived-position half is pinned in `plan-json.test.ts`, under "derived furniture positions".
  "two-bed.arch": { because: "`roof` is deliberately absent from the projection", proof: /^\s*roof\b/m },
  // --- accessibility metadata: `accTitle`/`accDescr` have no JSON field -------------
  // The plain SVG round-trips, so an SVG-only check counted this file as covered while its
  // whole point was lost. The CLI suite compares describe() as well, which sees both go.
  "accessible.arch": {
    because: "accessibility metadata — `accTitle`/`accDescr` are not carried",
    proof: /^\s*acc(Title|Descr)\b/m,
  },
};

/**
 * The shipped examples whose JSON way back does not even resolve: the source `planFromJson` writes
 * fails to compile. Pinned exactly (`plan-json.test.ts` derives the set and compares; the CLI suite
 * gives these their own outcome, "the way back does not compile"). Every name here is also a
 * {@link CANNOT_ROUND_TRIP} gap. Its one entry was `courtyard-family.arch`, whose `outdoor` cover of
 * a courtyard hole `walls from rooms` needs; RM3.1 carries `outdoor`, which emptied it.
 */
export const UNRESOLVED_WAY_BACK: readonly string[] = [];

/**
 * Gaps of the library suite that the CLI path closes. The library projects with no World, so
 * `import` cannot resolve; the CLI resolves it through its file World before projecting, so the
 * JSON it writes is the flat, imported geometry and compiles back to the same drawing. Shared by
 * the CLI suite and the round-trip law (`plan-json-roundtrip-law.test.ts`).
 */
export const CLI_CLOSES: Record<string, string> = {
  "imports.arch": "the CLI resolves `import` through its file World, so the projection is flat",
};

/**
 * What each dropped clause can change on the way back (RM3.1c item 1): the drawing (`svg`), a
 * top-level key of the storey's `describe()`, or its `lint()`. The round-trip law compares every gap
 * storey by storey and wants, for each part that differs, SOME reported clause that can change that
 * part. That is all it holds: it sees a difference in a part no report touches, not which clause made
 * one, so a plan that reports any clause listing `svg` has every SVG difference excused. The rows
 * themselves are held by {@link GAP_REPORTS}. `place` is absent: the way back of a flattened instance
 * (a nested `place`, an imported component) is refused, and the law holds that refusal to it.
 */
export const LOSS_SHOWS: Readonly<Record<string, readonly string[]>> = {
  "column order": ["svg"],
  "opening order": ["svg", "lint"],
  "fence order": ["svg"],
  "dim radius": ["svg", "lint"],
  "opening host": ["svg", "lint"],
  // The 48-gon, and what is measured on it: its area, its edges, the walks across it.
  circle: ["svg", "caption", "rooms", "totals", "circulation", "lint"],
  // Where the name is printed, and so what it is printed over (`W_ANNOTATION_OVERLAP` reads the drawing).
  "label at": ["svg", "lint"],
  // The same elements in another order within a drawing pass, and so in each list that keeps it.
  "place order": ["svg", "rooms", "furniture", "lint"],
  // One statement becomes one per body: a rule that pairs elements by their statement reads more.
  "component arguments": ["lint"],
  zone: ["svg", "zones"],
  // A storey alone: its name and caption, the floors under it, and the stairs that led to it.
  level: ["svg", "name", "caption", "heights", "totals", "access", "circulation", "lint"],
  stair: ["svg", "verticals", "access", "circulation", "lint"],
  elevator: ["svg", "verticals", "access", "circulation"],
  escalator: ["svg", "verticals", "circulation"],
  void: ["svg", "voids", "totals"],
  roof: ["svg"],
  // The bubbles take room on the sheet that the dimension figures then have (`W_ANNOTATION_OVERLAP`).
  axes: ["svg", "axes", "lint"],
  "site boundary": ["svg", "site"],
  "schedule rooms": ["svg", "schedule"],
  "schedule openings": ["svg"],
  legend: ["svg"],
  notes: ["svg"],
  theme: ["svg"],
  style: ["svg"],
  accTitle: ["accTitle"],
  accDescr: ["accDescr"],
};

/**
 * Every row each gap example reports, but `auto id`, in report order (`<level> <clause>` for a row of
 * one storey). Pinned exactly, because {@link LOSS_SHOWS} cannot tell that a row vanished while another
 * still excuses the part it changed. A row that goes must go because the document carries the clause.
 */
export const GAP_REPORTS: Readonly<Record<string, readonly string[]>> = {
  "furnished-flat.arch": ["schedule rooms"],
  "museum.arch": ["column order"],
  "sheet-notes.arch": ["schedule rooms", "schedule openings", "notes"],
  "practice-office.arch": ["zone", "schedule rooms", "schedule openings", "notes"],
  "corner-cafe.arch": ["zone", "schedule rooms", "legend"],
  "remodel.arch": ["label at", "schedule rooms", "legend"],
  "classroom-block.arch": ["zone", "schedule rooms", "schedule openings", "notes"],
  "themed.arch": ["theme"],
  "gallery-l.arch": ["label at", "theme"],
  "materials.arch": ["schedule rooms", "legend", "style"],
  // RM9.989: no `circle` on these three, whose circular rooms are written as circles under their `grid`.
  "aquarium.arch": ["label at", "axes", "schedule rooms"],
  "hexagon-pavilion.arch": ["label at", "theme"],
  // RM9.995: no `opening host`, the three drum openings are written `on w_drum` and stay on it.
  "library.arch": ["dim radius", "label at", "stair", "elevator", "zone", "axes", "schedule rooms", "legend"],
  "tiny-house.arch": ["label at", "roof"],
  "bungalow.arch": ["roof", "schedule rooms"],
  "courtyard-house.arch": ["label at", "roof", "zone", "schedule rooms", "legend"],
  "courtyard-family.arch": ["label at", "schedule rooms", "legend"],
  "two-storey.arch": ["1 level", "1 stair", "2 level", "2 stair", "2 roof", "2 void"],
  "townhouse.arch": ["1 level", "1 stair", "2 level", "2 stair", "2 void", "3 level", "3 stair", "3 roof", "3 void"],
  "turning-stair.arch": ["1 level", "1 label at", "1 stair", "2 level", "2 label at", "2 stair", "2 roof", "2 void"],
  "garden-house.arch": [
    "1 level",
    "1 fence order",
    "1 stair",
    "2 level",
    "2 stair",
    "2 roof",
    "2 void",
    "site boundary",
    "schedule rooms",
    "legend",
  ],
  "hillside-villa.arch": [
    "1 level",
    // RM9.936 (RM-D487): the garage says `expect`.
    "1 extension",
    "1 stair",
    "1 zone",
    "2 level",
    "2 stair",
    "2 roof",
    "2 void",
    "2 zone",
    "axes",
    "schedule rooms",
    "legend",
  ],
  "terrace-row.arch": ["label at", "component arguments", "theme"],
  "clinic.arch": ["component arguments", "zone", "schedule rooms", "legend"],
  "transit-hall.arch": ["column order", "elevator", "escalator", "zone", "axes", "schedule rooms"],
  "museum-wings.arch": ["place", "zone", "axes", "schedule rooms"],
  "two-bed.arch": ["roof"],
  "accessible.arch": ["accTitle", "accDescr"],
};
