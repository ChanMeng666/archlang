/**
 * `W_SETTING_REPEATED` (card BW20, ruling RM-D145): every statement a plan can write at its top level,
 * and every field of a `site { … }` and a `title { … }` block, classified once: a single-value slot a
 * second statement silently overrides (`slot`, which must be a word of `REPEATED_SETTING_SLOTS`,
 * `src/ast.ts`), or not a repeat, with the reason. `test/setting-repeated.test.ts` checks this table
 * against the parser's own words (the `parsePlan` switch, `SITE_FIELDS`, `TITLE_FIELDS`), so a new
 * setting cannot land unclassified, and runs every row.
 *
 * `twice` is the settings written twice (inside `plan "P" { units mm … }`, before {@link ROOM} or
 * {@link LEVELS}); for a slot, `earlier` and `later` are the text the warning's `relatedSpans` and
 * `span` must cover, and `once` is the plan said once, which must draw the same: the later value
 * still wins. Where the earlier statement carries a clause the later one leaves in force
 * (`survives`, the message's tail), `once` is the later statement with that clause moved onto it,
 * the warning's own advice, since deleting the earlier line would drop it; the test also proves the
 * clause survives, by the twice-written plan differing from `later` alone.
 */

import { TITLE_FIELDS } from "../../src/grammar/tokens.js";

/** One room, the body most rows need. */
export const ROOM = "  room id=a at (0,0) size 4000x3000\n";
/** A drawn wall and its room, for a row whose surviving clause colours the wall. */
export const WALLED =
  "  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=a at (0,0) size 4000x3000\n";
/** Two storeys, for `datum level`. */
export const LEVELS =
  "  level 0 { room id=a at (0,0) size 4000x3000 }\n  level 1 { room id=b at (0,0) size 4000x3000 }\n";

export interface RepeatRow {
  /** The statement's first word in the `parsePlan` switch, or the block field word. */
  word: string;
  /** Which kind of word: a plan-level statement, a `site` field or a `title` field. */
  where: "plan" | "site" | "title";
  /** The settings, written twice. */
  twice: string;
  body?: string;
  /** A single-value slot: the warning names it. */
  slot?: string;
  earlier?: string;
  later?: string;
  /** `twice` with the earlier statement deleted. */
  once?: string;
  /** The message's tail naming what the earlier statement still applies, when it does. */
  survives?: string;
  /** What the message says is overridden, when not "the earlier one's value" (a `title` names its fields). */
  overrides?: string;
  /** Not a repeat: why. */
  notRepeat?: string;
  /** The codes a not-a-repeat row's `twice` raises instead (none by default). */
  codes?: string[];
}

export const SETTING_REPEATS: readonly RepeatRow[] = [
  // ---- the single-value plan settings: last wins --------------------------------------------
  { word: "units", where: "plan", twice: "units mm", slot: "units", earlier: "units mm", later: "units mm", once: "" },
  {
    word: "grid",
    where: "plan",
    twice: "grid 100\n  grid 50",
    slot: "grid",
    earlier: "grid 100",
    later: "grid 50",
    once: "grid 50",
  },
  {
    word: "paper",
    where: "plan",
    twice: "paper A3\n  paper A1 portrait",
    slot: "paper",
    earlier: "paper A3",
    later: "paper A1 portrait",
    once: "paper A1 portrait",
  },
  {
    word: "scale",
    where: "plan",
    twice: "scale 1:50\n  scale 1:100",
    slot: "scale",
    earlier: "scale 1:50",
    later: "scale 1:100",
    once: "scale 1:100",
  },
  {
    word: "height",
    where: "plan",
    twice: "height 2700\n  height 3000",
    slot: "height",
    earlier: "height 2700",
    later: "height 3000",
    once: "height 3000",
  },
  {
    word: "datum",
    where: "plan",
    twice: "datum level 1\n  datum level 0",
    body: LEVELS,
    slot: "datum level",
    earlier: "datum level 1",
    later: "datum level 0",
    once: "datum level 0",
  },
  {
    word: "north",
    where: "plan",
    twice: "north right\n  north 30",
    slot: "north",
    earlier: "north right",
    later: "north 30",
    once: "north 30",
  },
  {
    word: "dims",
    where: "plan",
    twice: "dims auto rooms\n  dims auto walls",
    slot: "dims auto",
    earlier: "dims auto rooms",
    later: "dims auto walls",
    once: "dims auto walls",
  },
  {
    // The later block overrides the fields it writes (RM9.920): the earlier one's `number` still applies.
    word: "title",
    where: "plan",
    twice: 'title { project "A" number "1" }\n  title { project "B" }',
    slot: "title",
    earlier: 'title { project "A" number "1" }',
    later: 'title { project "B" }',
    once: 'title { project "B" number "1" }',
    overrides: ", overriding the earlier `project`",
    survives: ", and the earlier `number` still applies",
  },
  {
    word: "theme",
    where: "plan",
    twice: "theme blueprint\n  theme mono",
    slot: "theme",
    earlier: "theme blueprint",
    later: "theme mono",
    once: "theme mono",
  },
  {
    word: "theme",
    where: "plan",
    twice: 'theme from "#111111"\n  theme from "#222222"',
    slot: "theme from",
    earlier: 'theme from "#111111"',
    later: 'theme from "#222222"',
    once: 'theme from "#222222"',
  },
  // ---- a clause of the earlier statement survives the later one ---------------------------------
  {
    word: "height",
    where: "plan",
    twice: "height 2700 clear 2400\n  height 3000",
    slot: "height",
    earlier: "height 2700 clear 2400",
    later: "height 3000",
    once: "height 3000 clear 2400",
    survives: ", and the earlier `clear 2400` still applies",
  },
  {
    word: "scale",
    where: "plan",
    twice: "scale 1:50 hidden\n  scale 1:100",
    slot: "scale",
    earlier: "scale 1:50 hidden",
    later: "scale 1:100",
    once: "scale 1:100 hidden",
    survives: ", and the earlier `hidden` still applies",
  },
  {
    word: "north",
    where: "plan",
    twice: "north right hidden\n  north 30",
    slot: "north",
    earlier: "north right hidden",
    later: "north 30",
    once: "north 30 hidden",
    survives: ", and the earlier `hidden` still applies",
  },
  {
    word: "theme",
    where: "plan",
    twice: 'theme blueprint { wall: "#123456" }\n  theme mono',
    body: WALLED,
    slot: "theme",
    earlier: 'theme blueprint { wall: "#123456" }',
    later: "theme mono",
    once: 'theme mono { wall: "#123456" }',
    survives: ", and the earlier `wall` key still applies",
  },
  {
    // The later block writes the same key: the earlier key is overridden like the value, so nothing
    // is named, and deleting the earlier line changes nothing.
    word: "theme",
    where: "plan",
    twice: 'theme blueprint { wall: "#ff0000" }\n  theme mono { wall: "#00ff00" }',
    body: WALLED,
    slot: "theme",
    earlier: 'theme blueprint { wall: "#ff0000" }',
    later: 'theme mono { wall: "#00ff00" }',
    once: 'theme mono { wall: "#00ff00" }',
  },
  // ---- the fields of one `site` block ---------------------------------------------------------
  {
    word: "street",
    where: "site",
    twice: "site { street north street south }",
    slot: "site … street",
    earlier: "street north",
    later: "street south",
    once: "site { street south }",
  },
  {
    word: "hemisphere",
    where: "site",
    twice: "site { street north hemisphere south hemisphere north }",
    slot: "site … hemisphere",
    earlier: "hemisphere south",
    later: "hemisphere north",
    once: "site { street north hemisphere north }",
  },
  {
    word: "boundary",
    where: "site",
    twice: "site { street north boundary (0,0) (100,0) (100,100) boundary (0,0) (200,0) (200,200) }",
    slot: "site … boundary",
    earlier: "boundary (0,0) (100,0) (100,100)",
    later: "boundary (0,0) (200,0) (200,200)",
    once: "site { street north boundary (0,0) (200,0) (200,200) }",
  },
  {
    word: "ground",
    where: "site",
    twice: "site { street north ground -100 ground -450 }",
    slot: "site … ground",
    earlier: "ground -100",
    later: "ground -450",
    once: "site { street north ground -450 }",
  },
  {
    word: "datum",
    where: "site",
    twice: 'site { street north datum 100 "DHHN92" datum 680960 "DHHN2016" }',
    slot: "site … datum",
    earlier: 'datum 100 "DHHN92"',
    later: 'datum 680960 "DHHN2016"',
    once: 'site { street north datum 680960 "DHHN2016" }',
  },
  {
    // BW15.2: a second block replaces the first whole; its triangles do not append.
    word: "terrain",
    where: "site",
    twice:
      "site { street north terrain { tri (0,0,0) (1000,0,0) (0,1000,0) } terrain { tri (0,0,5) (2000,0,5) (0,2000,5) } }",
    slot: "site … terrain",
    earlier: "terrain { tri (0,0,0) (1000,0,0) (0,1000,0) }",
    later: "terrain { tri (0,0,5) (2000,0,5) (0,2000,5) }",
    once: "site { street north terrain { tri (0,0,5) (2000,0,5) (0,2000,5) } }",
  },
  // ---- the fields of one `title` block --------------------------------------------------------
  ...TITLE_FIELDS.map(
    (f): RepeatRow => ({
      word: f,
      where: "title",
      twice: `title { ${f} "A" ${f} "B" }`,
      slot: `title … ${f}`,
      earlier: `${f} "A"`,
      later: `${f} "B"`,
      once: `title { ${f} "B" }`,
    }),
  ),
  // ---- written twice, and not a repeat ----------------------------------------------------------
  {
    word: "scale",
    where: "plan",
    twice: "scale 1:50\n  scale hidden",
    notRepeat: "`scale hidden` hides the mark and keeps the scale: it overrides no value",
  },
  {
    word: "north",
    where: "plan",
    twice: "north right\n  north hidden",
    notRepeat: "`north hidden` hides the arrow and keeps the bearing: it overrides no value",
  },
  {
    word: "title",
    where: "plan",
    twice: 'title { project "A" }\n  title hidden',
    notRepeat: "`title hidden` hides the block and keeps its fields: it overrides no value",
  },
  {
    word: "site",
    where: "plan",
    twice: "site { street north }\n  site { street south }",
    notRepeat: "a second `site` block is refused, and the first one kept",
    codes: ["E_SITE_DUP"],
  },
  {
    word: "axes",
    where: "plan",
    twice: "axes { x at 0 }\n  axes { x at 4000 }",
    notRepeat: "repeated `axes` blocks append their rows",
  },
  {
    word: "notes",
    where: "plan",
    twice: 'notes "a"\n  notes "b"',
    notRepeat: "repeated `notes` append",
  },
  {
    word: "schedule",
    where: "plan",
    twice: "schedule rooms net\n  schedule rooms\n  schedule openings",
    notRepeat: "each subject is a flag that only turns on (`net` stays on): a repeat overrides nothing",
  },
  {
    word: "legend",
    where: "plan",
    twice: "legend all\n  legend",
    notRepeat: "a flag that only turns on (`all` stays on): a repeat overrides nothing",
  },
  {
    word: "accTitle",
    where: "plan",
    twice: 'accTitle "A"\n  accTitle "B"',
    notRepeat: "already `W_DUP_ACC_METADATA` (RM-D145: no double report)",
    codes: ["W_DUP_ACC_METADATA"],
  },
  {
    word: "accDescr",
    where: "plan",
    twice: 'accDescr "A"\n  accDescr "B"',
    notRepeat: "already `W_DUP_ACC_METADATA` (RM-D145: no double report)",
    codes: ["W_DUP_ACC_METADATA"],
  },
  {
    word: "theme",
    where: "plan",
    twice: 'theme { wall: "#111111" }\n  theme { wall: "#222222" }',
    notRepeat: "`theme { … }` keys are a keyed map that merges block by block, the way a theme is restyled",
  },
  {
    word: "style",
    where: "plan",
    twice: 'style wall { stroke: "#111111" }\n  style wall { stroke: "#222222" }',
    notRepeat: "`style` keys are a keyed map that merges block by block, the way a kind is restyled",
  },
  {
    word: "sheet",
    where: "plan",
    twice: 'sheet text { total "A" }\n  sheet text { total "B" }',
    notRepeat: "a second `sheet text` block, or a key twice in one, is refused",
    codes: ["E_PARSE"],
  },
  {
    word: "component",
    where: "plan",
    twice: "component c() { column at (0,0) size 300x300 }\n  component c() { column at (0,0) size 300x300 }",
    notRepeat: "not a setting: a second definition of one name is refused",
    codes: ["E_PARSE"],
  },
  { word: "import", where: "plan", twice: "", notRepeat: "not a setting: each `import` brings its own module" },
  { word: "strip", where: "plan", twice: "", notRepeat: "not a setting: each `strip` lays its own rooms" },
  { word: "level", where: "plan", twice: "", notRepeat: "not a setting: each `level` is its own storey" },
];
