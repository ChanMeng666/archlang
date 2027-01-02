/**
 * The single source of truth for ArchLang's lexical grammar.
 *
 * Keyword categories, operators, and the comment/string/number rules live here
 * once. `scripts/gen-grammars.ts` generates the editor grammars
 * (`editors/archlang.tmLanguage.json` + the playground StreamLanguage) from this
 * file, and `src/parser.ts` derives its statement-start set from
 * {@link STATEMENT_STARTS}. CI regenerates and asserts no drift
 * (`test/grammar-drift.test.ts`), so editing a keyword here updates both editor
 * grammars. Borrows the one-grammar idea from Mermaid's `langium generate`.
 *
 * NB: the hand-written lexer (`src/lexer.ts`) emits every word as an `ident`;
 * keywords are recognised at parse time. The lexer also reads the literal
 * punctuation and operator spellings from {@link TOKEN_TEXT}.
 */

import type { TokenType } from "../lexer.js";

/**
 * The `title { … }` block's field words, in the order the title block draws them — the one
 * list the parser, the formatter, Plan JSON, the GBNF and the spec all read.
 */
export const TITLE_FIELDS = ["project", "drawn_by", "date", "number", "revision"] as const;
export type TitleField = (typeof TITLE_FIELDS)[number];

/**
 * The words read after a furniture `clear <zone> <mm>`, by `isClause`: `allow <kind>`, then `within <mm>`.
 * They belong to that zone, so they are no clauses of the statement and stand nowhere else.
 */
export const ALLOW_WORDS = ["allow", "within"] as const;

/**
 * A roof's own clauses, in their one written order: read only on a `roof` statement's line, so the parser
 * offers one as a did-you-mean only on such a line. `verge` follows the `overhang`, the others the outline.
 */
export const ROOF_CLAUSE_WORDS = [
  "verge",
  "ridge",
  "rise",
  "edges",
  "pitch",
  "eaves",
  "ceiling",
  "slope",
  "flat",
  "dormer",
] as const;

/** The words of an `outdoor` surface's `steps` clause (card RM9.432), read, and offered as a did-you-mean, only on
 *  such a line. */
export const OUTDOOR_STEPS_WORDS = ["steps", "risers", "going", "drop"] as const;

/**
 * What one outline edge of `roof … edges …` is (card RM9.140), the words read after `edges`:
 * `eave` a face's low edge, `verge` a gable or open side, `wall` the line where the roof meets a wall.
 * Read only there, by value, so none is reserved: `room id=eave` and `let verge = 1` keep parsing. `verge` is
 * a clause word too ({@link ROOF_CLAUSE_WORDS}), and is coloured as one.
 */
export const ROOF_EDGE_WORDS = ["eave", "verge", "wall"] as const;
/** One of {@link ROOF_EDGE_WORDS}. */
export type RoofEdgeWord = (typeof ROOF_EDGE_WORDS)[number];

/**
 * `window … reveal outside 100 frame 70`: where the frame stands in the wall, of a `window` or a `door`
 * ({@link takesFrame}). Read only on that statement's own line and never before `=` or `(`, so a binding, a component or
 * an id of either name parses as it did before them; offered for a misspelt word on those lines alone.
 */
export const REVEAL_CLAUSE_WORDS = ["reveal", "frame"] as const;
export type RevealClauseWord = (typeof REVEAL_CLAUSE_WORDS)[number];

/**
 * Setting / attribute keywords → `keyword.other`, CM `propertyName`: the words that lead a clause
 * ({@link KEYWORDS}`.attribute`). Their own constant because the parser's did-you-mean reads them
 * on their own, as the clause words a misspelt word on a statement's line is one slip from (AF2).
 */
export const ATTRIBUTE_KEYWORDS = [
  "units",
  "grid",
  "paper",
  "scale",
  "north",
  "dims",
  "accTitle",
  "accDescr",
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
  // `door garage … lift standard`: read as a clause only on the door's own line.
  "lift",
  ...REVEAL_CLAUSE_WORDS,
  // `door … leaf <mm>`: one leaf's own width, read on the door's own line.
  "leaf",
  "offset",
  "text",
  "close",
  "id",
  // The pieces of a block `stair`, read only inside its `{ … }`: never `STATEMENT_STARTS`, or
  // `room id=landing` would stop parsing.
  "flight",
  "landing",
  "winders",
  "turn",
  // The `title { … }` field words, from their one list.
  ...TITLE_FIELDS,
  "from", // Also starts the room shape `from walls at`. All three words already have highlighting.
  "as",
  "right-of",
  "left-of",
  "below",
  "above",
  "align",
  "gap",
  "uses",
  // `room … floor tile`: leads a clause of the `room` line. Its values are in `enum` below or
  // are the hatch words. `floor(x)`, the built-in, reads the same word in an expression.
  "floor",
  // `room … floor_offset 300`: signed mm relative to the storey floor. Contextual, so
  // `room id=floor_offset` and `let floor_offset = 1` keep parsing.
  "floor_offset",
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
  "height",
  "faces",
  "clear",
  "dir",
  // `site { street <compass> [hemisphere <h>] }` — the two clause introducers inside
  // the site block. They belong here, beside `north`, for the same reason: a word
  // that LEADS a clause is a setting keyword, not one of its values (the values —
  // `south`/`east`/`west` — are in `enum` below). Absent from this table, every
  // renderer would draw them as bare identifiers.
  "street",
  "hemisphere",
  // `roof overhang <len>` — the clause that introduces the projection distance. A word
  // that LEADS a clause is a setting keyword, so it sits here beside `thickness` and
  // `width` rather than in `enum` (which holds the VALUES a clause takes).
  "overhang",
  // `rail <edges>` leads a clause of the `outdoor balcony` line and `boundary
  // (x,y) …` leads one of the `site` block, so both are settings, not values — the same
  // rule that put `street`/`hemisphere`/`overhang` here and their VALUES in `enum`.
  "rail",
  "boundary",
  // `outdoor … steps down left risers 2 going 300 drop 340`.
  ...OUTDOOR_STEPS_WORDS,
  // The vertical datum layer. `sill` and `head` LEAD a clause of a `window` /
  // `door` / `opening` line (`window … sill 900 head 2100`), which is the rule that put
  // `thickness` and `overhang` here rather than in `enum`: those hold the VALUES a
  // clause takes, and a height's value is a number, not a word.
  //
  // `height` itself is NOT added — it has been in this table since `strip … height <mm>`
  // shipped, and the datum layer reuses that same word at three new sites (a plan
  // setting, a `level` header and a `wall` clause) rather than inventing a fourth
  // spelling for the same idea.
  "sill",
  "head",
  // `walls from rooms … { except <room> … }` — leads the one body clause of the statement.
  "except",
  // `walls from rooms … { open between <A> and <B> … between <A> and <B> thickness <t> }`:
  // `between` leads a pair clause, `and` joins its two rooms (ADR 0028 §3).
  "between",
  "and",
  // `door … at axis <label>` (ADR 0028 §5): leads a position that stands on a positioning axis.
  "axis",
  // `wall … around [<A> <B> …]` (ADR 0028 §4): the wall is the outline of the listed rooms.
  "around",
  // `furniture … facing <id>` (ADR 0029 §3): the quarter-turn is derived from the target.
  "facing",
  // `furniture … clear <zone> <mm> allow <kind> [within <mm>]` (ADR 0029 §4): read only after a zone's
  // depth, on its line, so contextual: `let allow = 1` and `room id=within` keep parsing.
  ...ALLOW_WORDS,
  // `furniture island … seating <edge> stools <n> overhang <mm> [clear behind <mm>]`: contextual like them.
  "seating",
  "stools",
  "behind",
  // `furniture … back (x,y) (x,y)… depth <mm>`: contextual too, read only after the kind and before `(`.
  "back",
  // `furniture tall_cabinet … sections height <mm> { … }`: contextual like them. The kinds of section are
  // furniture words, read as kinds only inside the block.
  "sections",
  // `segment containing <room>.<edge>` (plan card PS3.5): a segment selector. The compass
  // selector words (`segment north`) are already here or in `enum`.
  "containing",
  // The `keep` form words that lead a clause (ADR 0033; `KEEP_WORDS`). Contextual: read as
  // form words only in position after `keep`, so a binding of the same name keeps its
  // meaning everywhere else. `align`, `offset`, `clear`, `on`, `axis`, `from`, `at`,
  // `width` and `segment` are already here; `min` stays the built-in function.
  "equal",
  "depth",
  "stacked",
  "levels",
  "fixed",
  // `keep site setback front|side|rear … | coverage max … | far max …` (ADR 0038): contextual as
  // the words above; `site`, `front`, `side` and `max` are already words of the language.
  "setback",
  "coverage",
  "far",
  "rear",
  // `wall … status existing|demolish|new` and `walls from rooms … status <s>` (preview-and-remodel
  // B3a), and the last clause of `roof` and `roof_window` (RM9.306): leads the clause; its values (`WALL_STATUSES`) are in `enum`.
  "status",
  // `sheet text { … }`: read only when `text {` follows it, so never a `STATEMENT_STARTS` word and
  // not a `control` one: `room id=sheet` keeps parsing. `text` is already here.
  "sheet",
  // `level <n> … slab <mm>` (MF-D1): read only in a `level` header, so contextual, never a
  // `STATEMENT_STARTS` word: `room id=slab` and `let slab = 200` keep parsing. Its partner
  // `clear` (RM-D17) is already here.
  "slab",
  // `section … look <compass>` (RM6.1): read only after a section mark's second point, so
  // contextual like `slab`: `let look = 1` keeps parsing.
  "look",
  // Contextual statement prefix, so expect() and expect = ... remain legal.
  "expect",
  "reason",
  // `datum level <n>` (BW11): a plan setting read only when `level` and a number follow it, so
  // contextual like `sheet`, never a `STATEMENT_STARTS` word: `room id=datum` and `let datum = 1`
  // keep parsing.
  "datum",
  // `site { … ground <mm> }` (BW11): leads a field of the `site` block, beside `boundary`; read only
  // there, so `let ground = 0` keeps parsing.
  "ground",
  // `show route <kind>` (RM9.79): a plan setting read only when `route` follows it, so contextual
  // like `sheet`, never a `STATEMENT_STARTS` word: `room id=show` and `let show = 1` keep parsing.
  "show",
  // `wall … retaining left|right` (BW15.4): leads a wall-head clause, before or after
  // `status`, so contextual: `room id=retaining` and `let retaining = 1` keep parsing. Its values
  // (`RETAINING_SIDES`) are the `enum` words `left` and `right`.
  "retaining",
  "face",
  // `wall … load_bearing` (RM9.63): a bare annotation word among a wall's head clauses, read only
  // there, so contextual: `room id=load_bearing` and `let load_bearing = 1` keep parsing.
  "load_bearing",
  // `site { … terrain { tri (x,y,z) … } }` (BW15.2): `terrain` leads a field of the `site` block and
  // `tri` a line inside it, read only there, so `room id=terrain` and `let tri = 1` keep parsing.
  "terrain",
  "tri",
  // `zone <id> ["Label"] fill "#rrggbb" { … }` (RM9.80b): read only in a `zone` header, on its line, so
  // contextual: `zone fill { … }` and `let fill = 1` keep parsing.
  "fill",
  // `roof … ridge x|y | rise <side> pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]`: the declared
  // planes (sloped-ceilings design), clauses read only after a roof's outline; `roof … edges <word>…
  // pitch <deg> [eaves <mm>]` (RM9.140) names each edge instead.
  ...ROOF_CLAUSE_WORDS,
] as const;

/** Each schedule subject's optional modifier, shared by the parser, grammar and completion. */
export const SCHEDULE_MODIFIERS = { rooms: "net", openings: "sizes" } as const;

/** Keyword categories, by highlighting role. Order within each is stable. */
export const KEYWORDS = {
  /** Statement / declaration keywords → TextMate `keyword.control`, CM `keyword`. */
  control: [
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
    "strip",
    "level",
    "zone",
    "place",
    "axes",
    "schedule",
    "legend",
    "site",
    // `notes "…"` — the sheet's general-notes table. A statement keyword like `legend`;
    // appended at the end so every earlier keyword keeps its position.
    "notes",
    // `keep <form> [grade]` (ADR 0033): the one reserved word the declared invariants add. Its
    // form and grade words are contextual (`KEEP_WORDS` below), read in position after it only.
    "keep",
  ],
  /** Built-in element kinds → `storage.type.element`, CM `typeName`. */
  element: [
    "wall",
    "room",
    "door",
    "window",
    "opening",
    "furniture",
    "dim",
    "column",
    "stair",
    "elevator",
    "escalator",
    "roof",
    "void",
    // Appended at the END: `KEYWORDS.element` must equal `BUILTIN_DEFS`'s keyword
    // list ELEMENT FOR ELEMENT AND IN ORDER (`test/element-keyword-drift.test.ts`), so a
    // new element goes on the end of both lists or neither.
    "outdoor",
    "fence",
    // `walls from rooms` (ADR 0028 §3). The word was an `enum` value (`dims auto walls`)
    // and moved here: no word sits in two categories.
    "walls",
    // `section <id|int> (x,y)->(x,y) look <compass>` (RM6.1). Here for highlighting: it is
    // contextual (`ElementDef.contextual`), read only when a name and `(` follow it, so it is never
    // a statement start and `room id=section` keeps parsing.
    "section",
    // `route [id=…] <kind> (x,y) (x,y) … [label "…"]` (RM9.79). Contextual like `section`: read only
    // before a kind word or `id=`, so `room id=route` keeps parsing.
    "route",
    // `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]` (RM9.146). Contextual like
    // `route`: read only before `at` or `id=`, so `let roof_window = 1` keeps parsing.
    "roof_window",
  ],
  /** Setting / attribute keywords → `keyword.other`, CM `propertyName` ({@link ATTRIBUTE_KEYWORDS}). */
  attribute: ATTRIBUTE_KEYWORDS,
  /** Enum value keywords → `constant.language`, CM `atom`. */
  enum: [
    "up",
    "down",
    "left",
    "right",
    "in",
    "out",
    // `slide both` (DOOR_ENUMS.slide): two leaves that part from the middle.
    "both",
    // `lift standard|high <mm>|vertical` (DOOR_LIFTS): where a `garage` panel goes.
    "standard",
    "high",
    "vertical",
    // `swing inward|outward` (DOOR_SWING_BUILDING): the building-relative swing values.
    "inward",
    "outward",
    "mm",
    "true",
    "false",
    "top",
    "middle",
    "bottom",
    "center",
    "corner",
    "centered",
    "start",
    "end",
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
    "auto",
    // `dims auto <mode>` selectors (AUTO_DIMS_MODES) and the `schedule <subject>` subject
    // (SCHEDULE_SUBJECTS, with `outdoor` already an element). Values following a
    // keyword, so they sit here beside `auto` itself rather than in `attribute`. They are
    // the reason `test/closed-vocabularies.test.ts` exists: both sets live in
    // `src/ast.ts` as the parser's accept-list AND the spec's grammar line, and without a
    // check that the highlighting bucket has heard of them `dims auto overall` draws its
    // own mode word as an identifier in every renderer.
    "overall",
    "rooms",
    "openings",
    "fixtures",
    // `dims auto all`, and `legend all`: the legend lists the fixture symbols too.
    "all",
    ...Object.values(SCHEDULE_MODIFIERS),
    "cw",
    "ccw",
    "major",
    // Door kinds — the bare word that leads a `door` statement. Values, not
    // clause introducers, so they live here beside `left`/`in`; the per-kind grouping
    // is `DOOR_KINDS` below (this bag is flat highlighting only).
    "hinged",
    "sliding",
    "barn",
    "bifold",
    "pocket",
    "double",
    // `door glazed_sliding` (`DOOR_KINDS`, issue #369), and the `window` kinds (`WINDOW_KINDS`) no
    // other list spells: `sliding` is above, and `fixed`, a `keep` word, is in `attribute`.
    "glazed_sliding",
    "casement",
    "tilt",
    "tilt_turn",
    "A4",
    "A3",
    "A2",
    "A1",
    "A0",
    "landscape",
    "portrait",
    // `north … hidden`, `scale … hidden`, `title hidden`: a value that trails three settings.
    "hidden",
    "living",
    "kitchen",
    "dining",
    "bedroom",
    "bath",
    "wc",
    "hall",
    "circulation",
    "storage",
    "utility",
    "office",
    "entry",
    // `site { street … }` / `hemisphere …` values. `north` is the fourth compass word
    // and is DELIBERATELY ABSENT: it already sits in `attribute` above (because `north
    // up` is a statement), and no word in this file appears in two categories — the
    // generators build flat alternations from these lists and would have to learn about
    // duplicates. The cost is cosmetic (in `street north` the word is coloured as a
    // setting keyword rather than an enum value, one word in one position); the trap is
    // that three-of-four invites a "fix". `test/site.test.ts` pins the absence.
    "south",
    "east",
    "west",
    // The `outdoor` ground surfaces (`OUTDOOR_KINDS`) and the `fence` styles
    // (`FENCE_STYLES`). Values that follow a keyword, so they sit here. The `rail` edge
    // words (`RAIL_EDGES`) are deliberately NOT repeated: all six — `top`, `bottom`,
    // `left`, `right`, `all`, `none` — are already in this bucket for other clauses, and
    // this file's standing rule is that a word appears in exactly one category once.
    // `none` earns its place twice over: it is also the `wall … material none` value.
    "none",
    // `furniture … clear front|sides|left|right <mm> | clear corners` (ADR 0029 §4): `left` and `right` are above.
    "front",
    "sides",
    "corners",
    "lawn",
    "planting",
    "paving",
    "deck",
    "gravel",
    "water",
    "driveway",
    "patio",
    "balcony",
    "sand",
    "soil",
    "picket",
    "panel",
    "post",
    // `uses garage` (a USE_KINDS value) and `door garage …` (a DOOR_KINDS one) are the SAME
    // word in the highlighting bucket, and one entry is what serves both — the bucket is flat
    // and per-word, while the two semantic groupings live in `USE_KINDS` and `DOOR_KINDS`.
    // That is the ordinary case, not a special one: `left` is already a hinge side, a slide
    // direction, a furniture side and a strip direction from this one entry. What must NOT
    // happen is a second `"garage"` here — the generators build flat alternations from these
    // lists and would emit the word twice.
    "garage",
    // The `keep` grades (`KEEP_GRADES`): values, so they sit here.
    "hard",
    "soft",
    "advisory",
    // The wall statuses (`WALL_STATUSES`): values, so they sit here.
    "existing",
    "demolish",
    "new",
    // The route kinds (`ROUTE_KINDS`, RM9.79): values read only after `route` or `show route`.
    "ped",
    "veh",
    "fire",
    "service",
  ],
} as const;

/**
 * `wall … status <s>` / `walls from rooms … status <s>` (preview-and-remodel B3a): what becomes of
 * the wall in a remodel. `existing` and `new` are walls like any other (a `new` one is drawn solid,
 * SR7.32); a `demolish` wall is drawn dashed (B3b) but encloses nothing, hosts nothing and counts in
 * no area. Absent, a wall is `existing`. The one list the parser, the printer, Plan JSON, the GBNF
 * and the spec read.
 */
export const WALL_STATUSES = ["existing", "demolish", "new"] as const;
/** One of {@link WALL_STATUSES}. */
export type WallStatus = (typeof WALL_STATUSES)[number];

/** The sides of `wall … retaining left|right` (BW15.4), relative to the wall's drawn direction. An
 *  annotation: earth lies on that side; nothing is checked or inferred from it. */
export const RETAINING_SIDES = ["left", "right"] as const;
/** One of {@link RETAINING_SIDES}. */
export type RetainingSide = (typeof RETAINING_SIDES)[number];

/**
 * `wall … load_bearing` (RM9.63, RM-D163): the one word a wall's author may write to annotate it as
 * load-bearing. An annotation only, never a structural check: the marked wall draws a core band, the
 * legend gains a row and a DXF may file it on its own layer on request. Nothing is inferred from it.
 */
export const LOAD_BEARING = "load_bearing";

/**
 * Door clause value sets — the ONE source for the `hinge` / `swing` / `slide`
 * allow-lists.
 *
 * Six places used to retype these two pairs: the parser's inline check and the
 * resolver's `set door(…)` allow-list (`src/elements/door.ts`), the Plan JSON
 * validator and the Plan JSON schema (`src/plan-json.ts`), and — the dangerous two —
 * `scripts/gen-gbnf.ts`'s door productions and `scripts/gen-llm-spec.ts`'s door
 * grammar line, where a retyped literal reproduces the same *wrong* text forever
 * while `check:drift` stays green (the hazard AGENTS.md names, and the one that
 * shipped a GBNF grammar which could not decode `polygon`/`arc`). Everything reads
 * this table now, both generators carry a guard that throws when a clause here has
 * no rendering, and `test/door-enums.test.ts` fails if a seventh copy appears.
 *
 * It **sits beside** {@link KEYWORDS}.enum rather than deriving from it or feeding
 * it. `KEYWORDS.enum` is the flat *highlighting* bucket — one bag of value words
 * shared across the language, where `left` is equally a `strip` direction and a
 * furniture `side` — while this is the *per-clause* semantic grouping, which the
 * bucket cannot express. The weld between them is a subset law (every value here
 * must appear in `KEYWORDS.enum`, so a new one can never ship unhighlighted),
 * enforced by `test/door-enums.test.ts`.
 *
 * The keys are the clause keywords themselves (`door … hinge <v>`, `door … swing
 * <v>`), which is what lets `gen-gbnf.ts` render one `<key>-val` production per key
 * and fail loudly when a key has none.
 */
export const DOOR_ENUMS = {
  hinge: ["left", "right"],
  swing: ["in", "out"],
  slide: ["left", "right", "both"],
} as const;

/**
 * The kinds that take `slide both` (card RM9.144, ruling RM-D246): two leaves that part from the
 * middle. A `barn` pair hangs on its `swing` face and a `pocket` pair runs into the wall, each leaf
 * `width/2` and parking past its own jamb. A `glazed_sliding` door has four panels in
 * the reveal: the outer two are fixed and the middle two slide over them. `sliding` and `bifold` do
 * not take it, so on those it is `E_DOOR_KIND_CLAUSE` at the word `both`.
 */
export const DOOR_SLIDE_BOTH_KINDS = ["barn", "pocket", "glazed_sliding"] as const;

/**
 * `hinge near start|end` — the same clause addressed by wall VERTEX instead of by
 * traversal direction. A second spelling of `hinge`, not a third clause, so it lives
 * beside {@link DOOR_ENUMS} rather than as a key of it (a key means "a clause of its
 * own", which is what both generators iterate).
 */
export const DOOR_HINGE_NEAR = ["start", "end"] as const;

/**
 * `swing inward|outward` — the same clause addressed by the BUILDING instead of by the
 * wall's drawn direction: `inward` opens toward the one face of the host wall that has floor,
 * `outward` away from it. A second spelling of `swing` (the {@link DOOR_HINGE_NEAR} shape), so
 * it lives beside {@link DOOR_ENUMS} rather than as a key of it, and the resolver turns it into
 * the same internal `in|out` the wall-relative word would have named. A host with floor on both
 * faces (a partition) or on neither (a garden wall) has no building side: `E_SWING_SIDE`.
 */
export const DOOR_SWING_BUILDING = ["inward", "outward"] as const;

/**
 * `lift standard|high <mm>|vertical`: where a `garage` door's panel goes when it opens (card RM9.340). `high` alone
 * is followed by a length, so the list sits beside {@link DOOR_ENUMS}, whose clauses are one word each.
 */
export const DOOR_LIFTS = ["standard", "high", "vertical"] as const;

/**
 * The door KINDS — the bare word that may lead a `door` statement
 * (`door pocket on w1 at 40% width 900 slide left`).
 *
 * It sits beside {@link DOOR_ENUMS} for the same reason {@link DOOR_HINGE_NEAR} does:
 * a key of that table means "a clause of its own", which is what both generators
 * iterate to emit `<key> rws <key>-val`. A kind is not a clause — it is the leading
 * shape word, the `room polygon` / `room circle` / `dim faces` precedent — so it gets
 * its own list, its own generator rendering and its own guard in each generator.
 *
 * `hinged` is the default and is EXACTLY equivalent to writing nothing: the resolver
 * drops it, so `door hinged …` and `door …` produce byte-identical output. Order is
 * the order both generators render; `double` (plan-soundness PS2.11e: two hinged leaves, each
 * half the width, hung on the two jambs and meeting in the middle) and `glazed_sliding` (a fixed
 * and a moving glass panel) come last, so every kind before them renders where it always did.
 */
export const DOOR_KINDS = [
  "hinged",
  "sliding",
  "barn",
  "bifold",
  "pocket",
  "garage",
  "double",
  "glazed_sliding",
] as const;

/** The optional door clauses whose legality depends on the kind. */
export type DoorClauseName = "hinge" | "swing" | "slide" | "open" | "lift" | "leaf" | "clear opening";

/**
 * Which clauses each kind accepts. Beside the value sets because it is the same kind
 * of fact — part of the door vocabulary, read by the resolver (which raises
 * `E_DOOR_KIND_CLAUSE` from it), by the Plan JSON projection (which must not emit a
 * clause it would then refuse on the way back in) and by the docs.
 *
 * The rule is REFUSE, never approximate: a clause a kind has no meaning for is an
 * error, not a silently-ignored word — the `room polygon` precedent, where rectangle-only
 * clauses refuse a polygon room rather than approximate it. "A pocket door with a
 * `hinge left` clause draws as if the clause were absent" is silent-error design.
 *
 * `swing` on `barn`/`bifold` is legal and deliberately OVERLOADED: for those two it
 * selects which FACE of the wall the panel hangs on or folds toward, not a leaf arc.
 * The overload buys the one handed rule already proved correct under a reflection
 * (`frame.ts` flips `swing` when `det < 0`); a new `face in|out` keyword would re-open
 * that proof for no semantic gain. The price is prose, and it is paid in the error
 * catalog, in `spec.llm.md`'s door line and in `docs/language-reference.md`.
 */
export const DOOR_KIND_CLAUSES: Readonly<Record<DoorKind, Readonly<Record<DoorClauseName, boolean>>>> = {
  hinged: { hinge: true, swing: true, slide: false, open: false, lift: false, leaf: true, "clear opening": true },
  sliding: { hinge: false, swing: false, slide: true, open: true, lift: false, leaf: false, "clear opening": false },
  barn: { hinge: false, swing: true, slide: true, open: true, lift: false, leaf: false, "clear opening": false },
  bifold: { hinge: false, swing: true, slide: true, open: true, lift: false, leaf: false, "clear opening": false },
  pocket: { hinge: false, swing: false, slide: true, open: true, lift: false, leaf: false, "clear opening": false },
  // A sectional or roller garage door takes `lift` (where the open panel goes) and nothing else,
  // and each refusal is its own argument rather than a blanket one.
  //
  // `hinge` and `slide`: the leaf travels UP, not around a jamb and not along the wall.
  //
  // `swing`: for `barn`/`bifold` this word selects which FACE the panel sits on, and that is
  // the one clause a garage door could plausibly borrow — but its panel goes overhead into
  // the room, and which side is the room is a fact about the plan, not a choice. The resolver
  // derives it by probing one wall thickness off each face and asking which side has floor
  // (the poly-aware `swingInto` rule, over every room instead of one named one), so an
  // author-supplied value could only ever contradict the building.
  //
  // `open`: a sectional door retracts VERTICALLY, out of the plan's cut plane entirely, so
  // there is no intermediate position a plan can draw — at any fraction between 0 and 1 the
  // leaf is neither in the reveal nor visible. The dashed overhead projection already says
  // where it goes, and it says the same thing at every position. Accepting a clause that
  // changed nothing would be silent-error design, which is what this table exists to refuse.
  garage: { hinge: false, swing: false, slide: false, open: false, lift: true, leaf: false, "clear opening": false },
  // Two hinged leaves, one on each jamb: `swing` says which side both sweep, as a hinged
  // door's does. No `hinge` (each jamb carries a leaf, so there is no side to choose) and no
  // `slide`/`open` (nothing slides; a leaf is drawn open, as a hinged one is).
  double: { hinge: false, swing: true, slide: false, open: false, lift: false, leaf: true, "clear opening": true },
  // The sliding family's clauses: a glass panel runs on a track in the plane of the wall, as a
  // `sliding` panel does. Lifting, if the hardware lifts, is not a plan fact.
  glazed_sliding: {
    hinge: false,
    swing: false,
    slide: true,
    open: true,
    lift: false,
    leaf: false,
    "clear opening": false,
  },
};

/** Whether a door of kind `k` takes `reveal` and `frame`: a `barn` door hangs on the face of its wall and a `garage`
 *  door's panel stands behind the wall, so neither has a frame in it. */
export const takesFrame = (k: DoorKind): boolean => k !== "barn" && k !== "garage";

/**
 * The WINDOW kinds, the bare word that may lead a `window` statement after any `id=`
 * (`window casement on a.top width 1500 hinge left`), as a kind leads a `door` (issue #369).
 *
 * There is no word for the default: a window with no kind states nothing about how it opens,
 * and every payload of it is byte-identical to a plan written before kinds existed.
 *
 * The words are English trade words that read outside any one country's window market:
 * `tilt_turn` is "tilt and turn". The order is the order both generators render.
 */
export const WINDOW_KINDS = ["fixed", "casement", "tilt", "tilt_turn", "sliding"] as const;

/** Which window kinds hang on a jamb, and so take `hinge left|right`, whose value set is
 *  {@link DOOR_ENUMS}'s. A kind that does not refuses the clause (`E_WINDOW_KIND_CLAUSE`), as a
 *  window with no kind does. Left out, the side is unstated: no default supplies it. */
export const WINDOW_KIND_HINGED: Readonly<Record<WindowKind, boolean>> = {
  fixed: false,
  casement: true,
  tilt: false,
  tilt_turn: true,
  sliding: false,
};

/** A door clause that takes a closed value set — a key of {@link DOOR_ENUMS}. */
export type DoorEnumClause = keyof typeof DOOR_ENUMS;
/** `hinge left|right`, relative to the host wall's traversal direction. */
export type DoorHinge = (typeof DOOR_ENUMS.hinge)[number];
/** `swing in|out`, relative to the host wall's normal. */
export type DoorSwingDir = (typeof DOOR_ENUMS.swing)[number];
/** `slide left|right|both`, relative to the host wall's traversal direction (like `hinge`); `both` parts two leaves. */
export type DoorSlideDir = (typeof DOOR_ENUMS.slide)[number];
/** `lift standard|high|vertical`: where a `garage` door's open panel goes. */
export type DoorLift = (typeof DOOR_LIFTS)[number];
/** `swing inward|outward`, relative to the face of the host wall that has floor. */
export type DoorSwingBuilding = (typeof DOOR_SWING_BUILDING)[number];
/** `hinge near start|end`. */
export type DoorHingeNear = (typeof DOOR_HINGE_NEAR)[number];
/** The leading kind word of a `door` statement; `hinged` is the default. */
export type DoorKind = (typeof DOOR_KINDS)[number];
/** The leading kind word of a `window` statement; a window with none has no kind. */
export type WindowKind = (typeof WINDOW_KINDS)[number];

/**
 * Render a closed value set the way every enum diagnostic in the tree phrases it —
 * `"left" or "right"`. Kept here so the message text is derived from the same table
 * as the check that produces it, and cannot drift from it word by word.
 */
export const enumList = (values: readonly string[]): string => values.map((v) => `"${v}"`).join(" or ");

/**
 * How a parse error's `expected` list (card AF4) writes each token the lexer emits: punctuation and
 * operators as they are typed, and a class of tokens in `<…>`, which no word of the language
 * contains. `satisfies` makes `tsc` fail on a token type with no row; `test/parse-expected.test.ts`
 * lexes every typed row back to its own type.
 */
export const TOKEN_TEXT = {
  ident: "<name>",
  number: "<number>",
  string: "<string>",
  dimension: "<W>x<H>",
  lparen: "(",
  rparen: ")",
  lcurly: "{",
  rcurly: "}",
  comma: ",",
  equals: "=",
  colon: ":",
  arrow: "->",
  plus: "+",
  minus: "-",
  star: "*",
  slash: "/",
  percent: "%",
  lbracket: "[",
  rbracket: "]",
  lt: "<",
  gt: ">",
  le: "<=",
  ge: ">=",
  eq: "==",
  ne: "!=",
  bang: "!",
  and: "&&",
  or: "||",
  dotdot: "..",
  eof: "<end of input>",
} as const satisfies Record<TokenType, string>;

/**
 * The keywords RM6.1 added, every one contextual: `section` (read only before a name and `(`),
 * `slab` (only in a `level` header) and `look` (only after a section mark's second point). An id
 * or a binding may spell any of them, so a tool that renames ids away from the keywords (the
 * OpenPlan3D importer) leaves these three be, and its output stays what it was before them.
 * `test/section.test.ts` holds each to `KEYWORDS`.
 *
 * The two `outdoor` kinds RM8.7 added, `sand` and `soil`, are enum values read only after
 * `outdoor` (and the closed set refuses any other word there), so they are no reserved words either:
 * an importer keeps an id spelled `sand` or `soil` as it did before them
 * (`test/import-openplan3d.test.ts`). The three floor words of RM8.7 are not keywords at all.
 *
 * `retaining` (BW15.4) is read only after a wall's head clauses, so it is no reserved word either;
 * nor are `terrain` and `tri` (BW15.2), read only inside a `site` block, or `fill` (RM9.80b), read only in a
 * `zone` header and never offered for a misspelt word outside one.
 *
 * Nor are four older clause words (RM9.111): `datum` (a plan setting read only before `level` and a
 * number, and a `site` field), `ground` (a `site` field), `sheet` (read only before `text {`) and
 * `status` (a wall or roof clause). So
 * `room id status at …` gets the missing-`=` fix, and the importer keeps an id spelled as one of
 * them, which it renamed before (`w_status`).
 *
 * Nor are a roof's plane clauses (`ridge`, `rise`, `edges`, `pitch`, `eaves`, `ceiling`, `slope`, `flat`, `dormer`) or its `verge`, read only on a
 * `roof` statement's line after its outline and never before `=` or `(`, so a plan that names a room or a
 * binding `flat`, or reassigns or calls one on the next line, parses as it did before them. Being
 * keywords, they can be a misspelt word's did-you-mean (`flt` → `flat`) where none was offered before, but
 * only on a `roof` line (`ROOF_CLAUSE_WORDS`): after any other statement none of them is offered. The four words of
 * an `outdoor` surface's `steps` clause (`OUTDOOR_STEPS_WORDS`) are kept the same way, on an `outdoor` line.
 *
 * Nor is `turn`, read only after a `landing` in a block `stair` and before `left` or `right`: it is never offered
 * for a misspelt word outside one.
 *
 * Nor are {@link REVEAL_CLAUSE_WORDS}.
 *
 * Nor is `corners`, read only after a furniture `clear` (ADR 0029 §4), nor the words of an island's `seating` clause,
 * nor `back`, read only after a furniture kind and before `(`, nor a tall cabinet's `sections`, which is never offered
 * for a misspelt word either.
 */
export const UNRESERVED_KEYWORDS: readonly string[] = [
  ...REVEAL_CLAUSE_WORDS,
  "leaf",
  "corners",
  "seating",
  "stools",
  "behind",
  "back",
  "sections",
  "section",
  "slab",
  "look",
  "fixtures", // A table name only after `schedule`. Keep existing imported ids.
  "sand",
  "soil",
  "route",
  "roof_window",
  "show",
  "ped",
  "veh",
  "fire",
  "service",
  "retaining",
  "face",
  "load_bearing",
  "terrain",
  "tri",
  "fill",
  "datum",
  "ground",
  "sheet",
  "status",
  "turn",
  ...ALLOW_WORDS,
  ...ROOF_CLAUSE_WORDS,
  ...OUTDOOR_STEPS_WORDS,
  "floor_offset",
];

/**
 * Keywords that begin a plan-body statement (settings + declarations + control
 * flow). Registry element keywords are added per-parse, so they are not listed
 * here. Consumed by `src/parser.ts` for statement dispatch and error recovery.
 */
export const STATEMENT_STARTS: readonly string[] = [
  "units",
  "grid",
  "paper",
  "scale",
  "north",
  "dims",
  "title",
  "accTitle",
  "accDescr",
  "theme",
  "style",
  "let",
  "component",
  "import",
  "for",
  "if",
  "while",
  "set",
  "strip",
  "level",
  "zone",
  "place",
  "axes",
  "schedule",
  "legend",
  "site",
  // The plan-level `height <expr>` setting (the vertical datum layer). It is here
  // for the same reason `paper` is: the parser's plan-statement switch leads with it, and
  // error recovery has to know the word can start a statement. `strip … height <mm>` is
  // unaffected — that clause is consumed inside `parseStrip`, which never re-enters this
  // dispatch.
  "height",
  // The sheet's `notes "…"` statement, for the same reason `legend` is here.
  "notes",
  // `keep <form> [grade]` (ADR 0033): a body statement, legal wherever a statement is.
  "keep",
  // A prefix in any statement body. In a value or target list the parser checks the following words.
  "expect",
];

/**
 * The `keep` vocabulary (ADR 0033, PS4.3 design §2) — the one source the parser, the printer, the
 * GBNF and the spec line read. Every word here is contextual: it means a form, a measure or a
 * grade only in its position after `keep`.
 *
 * - `forms`: each form's leading words, in the order the spec teaches them;
 * - `measures`: the extents `keep equal` compares;
 * - `levels`: the words `keep stacked <id>` takes before its level list.
 */
export const KEEP_WORDS = {
  forms: {
    align: ["align"],
    equal: ["equal"],
    offset: ["offset"],
    "min-clear": ["min", "clear"],
    "on-axis": ["on", "axis"],
    stacked: ["stacked"],
    fixed: ["fixed"],
    "site-setback": ["site", "setback"],
    "site-coverage": ["site", "coverage"],
    "site-far": ["site", "far"],
  },
  measures: ["width", "depth"],
  levels: ["on", "levels"],
  /** The sides of the lot a `keep site setback` may name, in the order `arch fmt` prints them. */
  sides: ["front", "side", "rear"],
  /** The word before the number `keep site coverage` and `keep site far` declare. */
  limit: "max",
} as const;

/** The `keep` grades, weakest last; the first is the default (ADR 0033 decision 3). */
export const KEEP_GRADES = ["hard", "soft", "advisory"] as const;

/** The paper sizes ArchLang can draw on. */
export const PAPER_SIZES = ["A4", "A3", "A2", "A1", "A0"] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

/** Sheet orientation. Floor plans are wide, so `landscape` is the default. */
export const PAPER_ORIENTATIONS = ["landscape", "portrait"] as const;
export type PaperOrientation = (typeof PAPER_ORIENTATIONS)[number];
