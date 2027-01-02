// Pictures on the content pages that showed none, or none in the first screen (card RM9.245): each page gets something true to
// look at in its first screen, and a long page one picture per idea where a picture says it faster
// than the paragraph beside it. The method is the /words and /features pages' (words.mjs,
// features.mjs): the one hand-written part is the table below (`PAGE_PICTURES`: where each figure
// goes, its alt texts and captions, and what it shows); everything a picture shows is the
// compiler's own output for a plan in the repository, or the page's own example, read at build
// time. A part is emphasised by copying the elements the compiled drawing labels
// (`compile(…, { annotate: true })`: `data-span`, `data-arch-id`, `data-arch-kind`) or the layer
// group it draws them in onto the top of the drawing, with words.mjs's helpers. Messages and check
// results are quoted from `lint()`, `compile()`, `impact()` and `validateIntent()`, never typed.
//
// `pagePictures()` fails the build when a figure cannot show what it claims: a plan stops
// compiling, a line it names is not on its page, a finding it marks is not raised or marks nothing,
// an emphasised layer or label is missing, an edit moves what it says stays, or a reused /features
// tile has no such picture.
//
// Where the pictures go:
// - a canonical doc (`PAGES` in sync-docs.mjs: `docs/*.md`, `spec.llm.md`): the figure's HTML goes into the SITE
//   copy only, before the line `at` names (`insertFigures`). The canonical file, its raw `/<route>.md`
//   copy and everything generated from it (llms*.txt) keep their bytes, and GitHub shows the file as
//   before;
// - a hand-written site page (`docs-site/*.md`): the page writes `<PagePictures id="<page>/<key>" />`
//   where the figure goes; the component renders the same HTML, and the page's raw copy
//   (site-markdown.mjs) carries each picture as a Markdown image.
// The pictures are served at `/page-pictures/<page>/<key>.svg` (`<key>.<n>.svg` after the first of a
// figure); a picture reused from /features keeps its own `/feature-pictures/` address.
//
// sync-docs.mjs runs it with the built core (`dist/`); test/docs-page-pictures.test.ts runs it on
// `src/`. Pure apart from reading the repo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { outlinePoints, reframe } from "./features.mjs";
import { EMPHASIS, emphasise, emphasisCss, emphasisPaints, layers, SHAPES, STYLE, token, viewBoxOf } from "./words.mjs";

/** Where the pictures are served (`docs-site/public/page-pictures/`). */
export const PICTURE_ROUTE = "/page-pictures";

/** An `<img>`'s intrinsic width for a compiled picture; the height keeps the drawing's proportions. */
const PICTURE_WIDTH = 800;

/**
 * The tallest a picture is shown, in CSS pixels (60% of an 800-pixel-high screen), unless its figure
 * says less (`fit`); a picture that would be taller at the widest the docs text column gets (688
 * pixels; 598 on /reference at 1280, beside its outline) gets a `max-width` that keeps it to this
 * height.
 */
const TALLEST = 480;
const TEXT_WIDTH = 688;
/** The narrowest that height limit may make a picture, in CSS pixels; a thinner one fails the build. */
const NARROWEST = 200;

/** The overview's marks: how opaque a coloured fill is, and how wide a coloured line (plan mm). */
const LEGEND_FILL = 0.18;
const LEGEND_STROKE = 36;

/**
 * What every failure says last: where a figure is placed, and so where to fix it when a page's line
 * or heading changed.
 */
export const WHERE_TO_FIX =
  "To fix: each figure named above as <page>/<key> is the row of PAGE_PICTURES in docs-site/page-pictures.mjs " +
  "with that key, placed by the text of a line of its page. When that line or heading was edited, change the " +
  "row's `at` (the line the figure goes before) or `section` (the heading it stands under) to the new text; " +
  "when the plan or code changed, fix the row's `show`.";

/** The class every figure carries, and the attribute naming it (`<page>/<key>`). */
export const FIGURE_CLASS = "page-pictures";

/**
 * The figures, in page order. Each names its page (the repo path `sync-docs.mjs` publishes), a key
 * (unique on its page; the picture files are named after it), where it goes (`at`: the figure goes
 * before the one line outside fenced code that starts with this text; `component` for a hand-written
 * page, which places `<PagePictures id="<page>/<key>" />` itself), whether it is the first thing to
 * look at (`first`: loaded at once, every other picture lazily), how tall its pictures may be shown
 * (`fit`, CSS pixels; `TALLEST` otherwise), the section it belongs to (`section`: its heading line,
 * which may leave out a trailing "(v1.13)"; `at` must then be a line under it, up to and including
 * the next `##` or `###` heading; `end` instead of `at` puts the figure last in the section, before
 * that heading as the page writes it), the alt text of each picture, the captions, and what it shows
 * (`show`):
 * - `{ plan, layer, kinds }`: the plan with everything its layer group `layer` draws in purple on
 *   top; `{kinds}` in the alt is replaced by the pieces `describe()` lists, each of which must be a
 *   catalogued family (`FIXTURE_FAMILY_MATERIALS`), so it draws its symbol;
 * - `{ lines, plan }`: per line (each written once in the plan and once on the page, verbatim), the
 *   plan faded with what that line draws on top;
 * - `{ feature, pictures }`: the /features tile `feature`'s pictures (by index, or `"all"`), its facts
 *   and its finding, as that page shows them;
 * - `{ code: { lang, has }, wrap, change, sheet, texts, walls, relations, mark, crop }`: the section's
 *   own code, the one fenced block whose info string is `lang` ("" for a bare fence) and which writes
 *   the line `has` (trimmed), compiled. A fragment goes inside `wrap` (a plan with `{code}` where the
 *   block goes), and `change` (`[[as written, as compiled]]`, each written once) completes it; both
 *   are written out in the table, so what the picture adds to the page's code is in plain sight.
 *   `sheet` draws the sheet around the drawing; `texts` are words the drawing must draw (which the
 *   alt or caption may then quote). What the alt or caption says is checked: `walls` (`{ existing,
 *   demolish, new }`: how many walls of each status `describe()` lists and the drawing draws hatched,
 *   dashed and filled solid), `relations` (`[[layer, "below" | "inside", layer]]`, from the layers'
 *   shapes), `mark.count` (how many statements the mark picks). `mark` puts on top in purple, over
 *   the faded rest, what its `lines` (each written once in the block) draw, every element of kind
 *   `kind`, or the layer group `layer`; `outline` as for `finding`. With no `mark` the drawing is
 *   shown as it is. `crop` frames the picture closer, from the shapes themselves: `around: "marked"`
 *   (`within`: only the marked shapes inside that room; `count`: how many elements that leaves) with
 *   `pad` around them; or `text`: a second picture, the one sheet box that draws that text;
 * - `{ example, mark }`: the same, for a plan in the repository, when the section has no code to draw;
 * - `{ example, legend }`: the plan with each kind of part in its own colour (`legend`: in drawing
 *   order, each `{ word, shape, kind | layer, color, ink?, swatch }`, the colours by their token in
 *   the site's style sheet; `swatch` is how the part is drawn, `fill`, `box` or `line`, and is
 *   checked against its shapes) over the faded rest, and a key under it: each colour's swatch and
 *   words, "Doors: the arcs".
 * - `{ edit, set, lock }`: the first `arch` fence of page `edit`, before and after `impact --set
 *   <name>=<value>`, in one frame: after the edit, the rooms `impact()` lists as changed are in
 *   purple; each id in `lock` must be unchanged (impact's lock check, and its drawing the same byte for
 *   byte but for `data-span`, which says where in the source it was written);
 * - `{ pair, wrong, code, mark }`: the plan `pair` written the wrong way (`wrong`: `[as written, as
 *   the mistake writes it]`, one replacement), with `code`'s finding marked in red, then as written,
 *   with what the changed line draws in purple (or the layer `mark`); an error (`E_*`) shows the
 *   card `compile(…, { onError: "svg" })` draws instead of a drawing;
 * - `{ fence, fix }`: the same, for the first `arch` fence after the page's line `fence` as the
 *   wrong plan, and `fix` (`[as written, as fixed]`) giving the right one;
 * - `{ finding }`: the first `arch` fence after the page's line `finding`, with every element a
 *   finding of `lint()` or `compile()` points at in red, and the findings' messages (`unmarked`
 *   names a finding that points at nothing drawn; the figure must then say so. `outline` names a
 *   kind of element the compiler draws with no ink of its own, an opening's footprint, to give an
 *   outline in the mark's colour; without it the build fails on a finding whose mark would be invisible);
 * - `{ overlay, plan, layer }`: the plan faded, with the overlay `overlay` (its layer group
 *   `layer`, which the plain drawing lacks) on top in purple;
 * - `{ intent, plan, after }`: the plan, and `validateIntent()`'s result for the first `json` fence
 *   after the line `after` of page `intent`: every expectation with its verdict. The plan must pass
 *   every gating one;
 * - `{ strip, sameScale }`: plans drawn as they are, side by side: each is a plan of the repository
 *   (`plan`) or the first `arch` fence between the page's line `after` and the next heading, with `change` (`[[as written, as
 *   compiled]]`, each written once) applied; `sameScale` puts them in one frame.
 */
export const PAGE_PICTURES = [
  {
    page: "docs/furniture.md",
    key: "room",
    at: "Where you put it matters to the",
    first: true,
    alt: ["A bedroom drawn from above, with its furniture in purple: {kinds}."],
    caption: "One room, its furniture drawn from the catalogue below.",
    show: { plan: "examples/showcase/first-room.arch", layer: "A-FURN", kinds: true },
  },
  {
    page: "docs/furniture.md",
    key: "placement",
    at: "- **`rotate`** turns the symbol",
    alt: [
      "A small flat, faded, with a bed in purple placed at a point in the bedroom, its head on the left wall.",
      "The same flat with a kitchen counter in purple, standing against the top wall.",
      "The same flat with a toilet in purple, set against the bottom wall of the bath.",
    ],
    captions: ["At a point", "Against a wall", "In a room"],
    show: {
      plan: "docs/lessons/pages/placement.arch",
      lines: [
        "furniture bed at (4250,300) size 2000x1500 rotate 270 in r_bed",
        "furniture counter against wall north offset 1800 side left size 1800x600 in r_kitchen",
        "furniture wc in r_bath anchor bottom flush size 400x700",
      ],
    },
  },
  {
    page: "docs-site/embed.md",
    key: "element",
    component: true,
    first: true,
    caption: "What the element draws on a page: the plan at the address it is given.",
    show: { feature: "web-page", pictures: [0] },
  },
  {
    page: "docs/edit-one-room.md",
    key: "split",
    at: "## The plan",
    first: true,
    alt: [
      "A small studio before the edit: a living room above, an entry and a bath below it.",
      "The same studio after the edit: {changed} in purple have changed; {kept} itself (its floor and its name) and the locked window are drawn exactly as before.",
    ],
    captions: ["Before", "After: one number changed"],
    show: {
      edit: "docs/from-an-image.md",
      after: "## A worked example",
      set: ["split", "3200"],
      lock: ["r_main", "w_main"],
    },
  },
  {
    page: "docs/common-mistakes.md",
    key: "door-off-wall",
    at: "## Writing the plan",
    first: true,
    alt: [
      "A living room and a bath with the front door drawn in the middle of the living room, away from every wall, marked in red.",
      "The same plan with the front door set in the bottom wall, in purple.",
    ],
    captions: ["Wrong", "Right"],
    show: {
      pair: "docs/lessons/pages/mistakes.arch",
      wrong: [
        "door id=d_front on r_main.bottom at center width 900 swing in",
        "door id=d_front at (2100,2800) width 900 swing in",
      ],
      code: "W_DOOR_OFF_WALL",
    },
  },
  {
    page: "docs/common-mistakes.md",
    key: "no-walls",
    at: "## Checking and editing",
    alt: [
      "The card ArchLang draws instead of a plan when the plan has errors, listing each one.",
      "The same plan with its walls drawn in purple around the rooms.",
    ],
    captions: ["Wrong: rooms but no walls", "Right"],
    show: {
      pair: "docs/lessons/pages/mistakes.arch",
      wrong: ["  walls from rooms exterior 200 partition 100\n", ""],
      code: "E_OPENING_NO_SHARED_WALL",
      mark: "A-WALL",
    },
  },
  {
    page: "docs/common-mistakes.md",
    key: "empty-bath",
    at: "## Checking and editing",
    alt: [
      "The same plan with nothing in the bath, the bath marked in red.",
      "The same plan with a shower, a toilet and a basin in the bath, in purple.",
    ],
    captions: ["Wrong: a bath with nothing in it", "Right"],
    show: {
      pair: "docs/lessons/pages/mistakes.arch",
      wrong: [
        "  furniture shower in r_bath anchor top-right flush\n  furniture wc in r_bath anchor bottom flush\n  furniture basin against r_bath.left offset 800\n",
        "",
      ],
      code: "W_ROOM_NO_FIXTURE",
    },
  },
  {
    page: "docs/says-no.md",
    key: "door",
    at: "Two kinds of answer come back.",
    first: true,
    alt: [
      "Two rooms side by side. The bedroom door swings into the bed, and the door is marked in red.",
      "The same plan with the door swinging the other way, into the living room, in purple.",
    ],
    captions: ["What ArchLang says no to", "Fixed: the door opens the other way"],
    show: {
      fence: "## A door that cannot open",
      fix: ["hinge left swing into r_bed", "hinge left swing into r_main"],
      code: "W_SWING_OBSTRUCTED",
    },
  },
  {
    page: "docs/says-no.md",
    key: "partition",
    at: "The 200 mm exterior wall puts its outer face",
    alt: [
      "The plan above. The opening, longer than its partition, cuts all of it, so no partition is drawn: the opening's outline stands in red to the left of the building where the partition would be, and runs past the top and bottom of the picture.",
    ],
    caption: "Only the opening is marked. The partition it cuts away is not drawn, so its finding has nothing to mark.",
    show: {
      finding: "## A misplaced partition and an overlong opening",
      // The opening is longer than the partition and cuts all of it, so the partition the first
      // finding names is not drawn and has nothing to mark. The alt and the caption say so; the build
      // fails if that finding is no longer raised, or if it ever points at something drawn.
      unmarked: ["W_WALL_OUTSIDE_SHELL"],
      // The opening's footprint is drawn with no stroke and no fill; nothing else is left to mark.
      outline: "opening",
    },
  },
  {
    page: "docs/says-no.md",
    key: "unreachable",
    at: "The pantry and the store are joined to each other by a door",
    alt: [
      "The plan above: three rooms in a row, the pantry and the store marked in red because no door leads to them from the living room.",
    ],
    show: { finding: "## A room nobody can reach" },
  },
  {
    page: "docs/says-no.md",
    key: "no-window",
    at: "The bedroom has a door but no `window` on any of its walls",
    alt: ["The plan above: a living room with a window and a bedroom with none, the bedroom marked in red."],
    show: { finding: "## A bedroom with no window" },
  },
  {
    page: "docs/says-no.md",
    key: "through-a-wall",
    at: "## An edit that moves what you locked",
    alt: ["The plan above, with the piece of furniture that pokes into the wall marked in red."],
    show: { finding: "## Furniture through a wall" },
  },
  {
    page: "docs/intent.md",
    key: "brief",
    at: "> **One judge, two places.**",
    first: true,
    alt: [
      "A two-bedroom flat: a kitchen and living room across the top, two bedrooms with windows on the south side, and a bathroom.",
    ],
    caption: "The example brief below, checked against this flat. Each line is the checker's own answer.",
    show: {
      intent: "docs/intent.md",
      after: "## The shape",
      plan: "docs/lessons/pages/intent-flat.arch",
      // Said under the verdict when an advice line is missed; the build checks the missed lines are
      // of this kind, and that the plan has one room that is both, so the sentence stays true.
      advice: {
        kind: "adjacent",
        why: "The advice line is not met because this flat's kitchen and living room are one room: a room is not next to itself.",
      },
    },
  },
  {
    page: "docs/analysis.md",
    key: "facts",
    at: "Both are exported from the package",
    first: true,
    caption: "What describe reads back from a plan, and what lint points out.",
    show: { feature: "facts", pictures: [0], also: { feature: "checks", pictures: [0] } },
  },
  {
    page: "docs/analysis.md",
    key: "circulation",
    // Shown at the text's full width: its point is the small clear-width numbers.
    fit: 660,
    at: "| Field | Meaning |\n|-------|---------|\n| `entranceId` |",
    alt: [
      "The studio plan faded. Drawn over it in purple: the walking route from the front door to each room as a dashed line, an everyday route between rooms in shorter dashes, and for each room a diamond with the clear width in millimetres at the tightest squeeze on the widest way in, which is not always on the dashed line.",
    ],
    caption: "The walks circulation measures, drawn by the compiler's circulation overlay.",
    show: { overlay: "circulation", plan: "examples/studio.arch", layer: "A-ANNO" },
  },
  // The language reference (card RM9.246): one overview in the first screen, then a picture in the
  // sections that describe something drawn and showed nothing, but for Route and Per-element styles.
  // A section's own code block is drawn as written; a fragment goes into the smallest plan around it
  // (`wrap`, `change`), written out here.
  {
    page: "docs/language-reference.md",
    key: "overview",
    at: "It is also a small, pure **scripting language**",
    first: true,
    fit: 300,
    alt: [
      "The floor plan of a small flat, each kind of part in its own colour: the rooms as tinted floors, the walls as thick bands, the doors as arcs, the windows as bars in the walls, the furniture inside the rooms, and the measurements written around the outside.",
    ],
    caption: "What the language draws: one of the examples, each kind of part in its own colour.",
    show: {
      example: "examples/studio.arch",
      legend: [
        { word: "Rooms", shape: "the tinted floors", kind: "room", color: "plum", ink: "plum-deep", swatch: "fill" },
        {
          word: "Furniture",
          shape: "the shapes inside the rooms",
          layer: "A-FURN",
          color: "syn-propertyname",
          swatch: "box",
        },
        { word: "Walls", shape: "the thick bands", layer: "A-WALL", color: "ink", swatch: "box" },
        { word: "Doors", shape: "the arcs", kind: "door", color: "redline", ink: "redline-ink", swatch: "line" },
        { word: "Windows", shape: "the bars in the walls", kind: "window", color: "syn-atom", swatch: "box" },
        {
          word: "Measurements",
          shape: "the lines and numbers outside",
          layer: "A-ANNO-DIMS",
          color: "syn-typename",
          swatch: "line",
        },
      ],
    },
  },
  {
    page: "docs/language-reference.md",
    key: "paper",
    section: "### Paper and scale (the sheet)",
    at: "The fit test is closed-form",
    alt: [
      "A whole A3 sheet with one walled room on it, a north arrow, a scale bar and a box with the scale the sheet chose.",
      "That box close up: SCALE 1:50.",
    ],
    captions: ["The whole sheet.", "Its scale box, close up."],
    caption: "The example above with one room in it: no scale is written, so the sheet chose 1:50.",
    show: {
      code: { lang: "arch static", has: "paper A3        # no `scale` — auto-fit chooses one" },
      change: [
        [
          "  paper A3        # no `scale` — auto-fit chooses one\n",
          '  paper A3        # no `scale` — auto-fit chooses one\n  room id=r_main at (0,0) size 6000x4000 label "Room"\n  walls from rooms exterior 200 partition 100\n',
        ],
      ],
      sheet: true,
      texts: ["1:50", "SCALE", "N", "1 m"],
      crop: { text: "1:50", pad: 40 },
    },
  },
  {
    page: "docs/language-reference.md",
    key: "lot",
    section: "### Site and orientation",
    at: "An implicitly-closed ring naming the piece of ground",
    alt: ["A walled house, faded, with the lot line around it in purple: a dash-dot line."],
    caption: "The lot line above, round a house added to show where the house sits on it.",
    show: {
      code: { lang: "arch static", has: "boundary (-4000,-4000) (14000,-4000) (14000,11000) (-4000,11000)" },
      wrap: 'plan "Site" {\n{code}  room id=r_house at (0,0) size 10000x7000 label "House"\n  walls from rooms exterior 200 partition 100\n}\n',
      mark: { layer: "C-PROP" },
      relations: [["A-WALL", "inside", "C-PROP"]],
    },
  },
  {
    page: "docs/language-reference.md",
    key: "remodel",
    section: "### Wall",
    at: "**Retaining** (an annotation)",
    alt: [
      "The three walls above drawn from above: the outer wall hatched, a dashed outline where the kitchen wall comes down, and a wall filled solid black where the new study wall goes up.",
    ],
    caption: "The remodel above: dashed comes down, solid goes up.",
    show: {
      code: {
        lang: "arch static",
        has: "wall id=x_kitchen partition thickness 100 status demolish { (3000,0) (3000,5000) }",
      },
      wrap: 'plan "Remodel" {\n{code}}\n',
      walls: { existing: 1, demolish: 1, new: 1 },
    },
  },
  {
    // The section ends with the code this draws: the figure goes last in it.
    page: "docs/language-reference.md",
    key: "retaining",
    section: "### Wall",
    end: true,
    alt: ["The terrace wall above, faded, with the band of earth below it in purple."],
    caption: "The terrace wall above, with the earth drawn on the side the line names.",
    show: {
      code: {
        lang: "arch static",
        has: "wall id=terrace garden thickness 300 retaining right { (0,0) (8000,0) }   # earth below, on the page",
      },
      wrap: 'plan "Terrace" {\n{code}}\n',
      mark: { layer: "L-PLNT" },
      relations: [["L-PLNT", "below", "A-WALL"]],
    },
  },
  {
    page: "docs/language-reference.md",
    key: "curve",
    section: "### Dimensioning a curve",
    at: "`dims auto` synthesizes one `R` leader",
    alt: [
      "A six-sided pavilion with a round room in its middle, faded, and the measurement across the round room in purple.",
    ],
    caption: "The hexagon pavilion example: the measurement across its round room, which one line asks for.",
    show: { example: "examples/hexagon-pavilion.arch", mark: { lines: ["dim diameter rotunda"] } },
  },
  {
    page: "docs/language-reference.md",
    key: "strip",
    section: "### Strip",
    at: "`strip` is pure sugar",
    alt: [
      "Three rooms outlined in purple, one under the other with no gap between them: a bedroom, a hall and a bath.",
    ],
    caption: "The strip below, on its own: three rooms laid end to end, top to bottom.",
    show: {
      code: { lang: "", has: 'room id=r_hall size 1400 label "Hall"    uses hall' },
      wrap: 'plan "Strip" {\n{code}}\n',
      mark: {
        lines: [
          'room id=r_bed  size 3000 label "Bedroom" uses bedroom',
          'room id=r_hall size 1400 label "Hall"    uses hall',
          'room id=r_bath size 1600 label "Bath"    uses bath',
        ],
        count: 3,
      },
    },
  },
  {
    // The section ends with the code this draws: the figure goes last in it.
    page: "docs/language-reference.md",
    key: "opening",
    section: "### Opening",
    end: true,
    alt: ["Three rooms with walls, faded, and two openings in purple: gaps in the inside walls with no door in them."],
    caption: "The two lines above, in three rooms added to hold them.",
    show: {
      code: {
        lang: "",
        has: "opening on w_part at 50% width 900                            # centred on the partition",
      },
      wrap:
        'plan "Opening" {\n' +
        "  wall exterior thickness 200 { (0,0) (7000,0) (7000,6000) (0,6000) close }\n" +
        "  wall partition thickness 100 { (4000,0) (4000,6000) }\n" +
        "  wall id=w_part partition thickness 100 { (4000,3000) (7000,3000) }\n" +
        '  room id=r_living at (0,0) size 4000x6000 label "Living"\n' +
        '  room id=r_bed at (4000,0) size 3000x3000 label "Bedroom"\n' +
        '  room id=r_hall at (4000,3000) size 3000x3000 label "Hall"\n' +
        "{code}}\n",
      mark: { kind: "opening", outline: "opening", count: 2 },
    },
  },
  {
    page: "docs/language-reference.md",
    key: "column",
    section: "### Column",
    at: "A solid structural column (filled square)",
    alt: [
      "The middle of one gallery of the museum example, close up, faded, with its four columns in purple: filled squares.",
    ],
    caption: "The middle of Gallery 1 of the museum example, examples/museum.arch, and its four columns.",
    show: {
      example: "examples/museum.arch",
      texts: ["Gallery 1"],
      mark: { kind: "column", outline: "column" },
      crop: { around: "marked", within: "g1", count: 4, pad: 2400 },
    },
  },
  {
    page: "docs/language-reference.md",
    key: "fence",
    section: "### Fence — a boundary line on the ground",
    at: "`examples/garden-house.arch` uses both of the styles",
    alt: ["The ground floor of a house with a garden, faded, and its two fences in purple."],
    caption: "The two fences of examples/garden-house.arch, which the paragraph below describes.",
    show: { example: "examples/garden-house.arch", mark: { kind: "fence", count: 2 } },
  },
  {
    page: "docs/language-reference.md",
    key: "section-mark",
    section: "### Section mark — where a section cuts the plan",
    at: "- **The name** is an identifier",
    alt: [
      "Two walled rooms, faded, with the two section marks above in purple: at each end of each cut, a heavy stroke, a stroke pointing the way it looks, and its name.",
    ],
    caption: "The two marks above, on two rooms added to cut.",
    show: {
      code: { lang: "arch static", has: "section A (3000,-1200)->(3000,7200) look east" },
      wrap:
        'plan "Section" {\n' +
        '  room id=r_living at (0,0) size 4000x6000 label "Living"\n' +
        '  room id=r_bed at (4000,0) size 3000x6000 label "Bedroom"\n' +
        "  walls from rooms exterior 200 partition 100\n" +
        "{code}}\n",
      mark: { kind: "section", count: 2 },
    },
  },
  {
    page: "docs/language-reference.md",
    key: "levels",
    section: "## Levels — a multi-storey building",
    at: "**A plan is either single-storey or entirely levels.**",
    caption: "examples/two-storey.arch, the worked version of the sketch above: one drawing per floor.",
    show: { feature: "floors", pictures: "all" },
  },
  {
    page: "docs/language-reference.md",
    key: "themes",
    section: "### Named themes",
    at: "To draw a plan in one of these themes without editing it",
    caption: "One plan in each named theme, with no line of it changed.",
    show: { feature: "themes", pictures: "all" },
  },
  // The pages whose first picture stood below the first screen (card RM9.245, second part): one
  // figure each near the top. It shows the page's own example, or plans the page goes on to show.
  {
    page: "docs-site/3d.md",
    key: "plan-and-3d",
    component: true,
    first: true,
    caption: "One plan, drawn flat and raised into the 3D preview.",
    show: { feature: "3d-preview", pictures: "all" },
  },
  {
    page: "docs-site/check-a-floor-plan.md",
    key: "no-door",
    component: true,
    first: true,
    fit: 360,
    alt: [
      "The floor plan of a small flat: a living room with a bedroom to its right and a bath below. The bedroom has no door and is marked in red.",
    ],
    caption: "The example below. Nobody can get into the red room, and ArchLang says so.",
    show: { finding: "## A plan with one warning" },
  },
  {
    page: "docs-site/examples.md",
    key: "three",
    component: true,
    first: true,
    alt: [
      "The floor plan of one furnished bedroom.",
      "The floor plan of a one-bedroom flat with a long balcony.",
      "The floor plan of a house wrapped round a courtyard.",
    ],
    captions: ["One room", "A flat", "A house"],
    caption: "Three of the plans on this page, from small to large.",
    show: {
      strip: [
        { plan: "examples/showcase/first-room.arch" },
        { plan: "examples/showcase/city-apartment.arch" },
        { plan: "examples/showcase/courtyard-home.arch" },
      ],
    },
  },
  {
    page: "docs-site/floor-plan-tools-for-ai-agents.md",
    key: "office",
    component: true,
    first: true,
    fit: 360,
    alt: ["The floor plan of a garden office: an office, a meeting room and a WC."],
    caption: "What ArchLang draws from text: the worked example further down this page.",
    show: { strip: [{ after: "## A worked ArchLang example" }] },
  },
  {
    page: "docs-site/floor-plan-with-a-coding-agent.md",
    key: "flat",
    component: true,
    first: true,
    fit: 360,
    alt: ["The floor plan of a flat: a living room with a kitchen, a bedroom, a hall and a shower room."],
    caption: "The drawing the example further down this page ends with.",
    show: { strip: [{ after: "## What the agent gets back" }] },
  },
  {
    page: "docs-site/gallery.md",
    key: "three",
    component: true,
    first: true,
    alt: [
      "The floor plan of a studio flat, furnished.",
      "The floor plan of a three-bedroom bungalow, furnished.",
      "The floor plan of a U-shaped house round a courtyard, furnished.",
    ],
    captions: ["Studio flat", "Three-bedroom bungalow", "U-shaped courtyard house"],
    caption: "Three of the eleven plans on this page. The notes below say how they were made.",
    show: {
      strip: [
        { plan: "docs/gallery/studio.arch" },
        { plan: "docs/gallery/bungalow.arch" },
        { plan: "docs/gallery/courtyard.arch" },
      ],
    },
  },
  {
    page: "docs-site/guide.md",
    key: "wall-ends",
    component: true,
    alt: [
      'A horizontal line labelled "Written ends" links blue ticks at the written top ends of two vertical walls. The left wall stops at its tick. The right wall extends half its thickness above its tick to meet a horizontal wall.',
    ],
    caption:
      'The blue ticks on the horizontal line labelled "Written ends" mark the top point you wrote for each vertical wall. The left end is free. The right end is joined.',
    show: { example: "docs/lessons/pages/wall-ends.arch", texts: ["Written ends"] },
  },
  {
    page: "docs/import.md",
    key: "two-rooms",
    at: "Two ways into ArchLang from outside it",
    first: true,
    fit: 360,
    alt: ["The floor plan of a living room and a bedroom, side by side, with a sofa, a coffee table and a bed."],
    caption: "OpenPlan3D's own example plan, imported and drawn by ArchLang: the first worked example below.",
    show: { strip: [{ after: "OpenPlan3D's own two-room example" }] },
  },
  {
    page: "docs/recognition-to-plan-json.md",
    key: "flat",
    at: "ArchLang does not read images, and it will not:",
    first: true,
    fit: 360,
    alt: ["The floor plan of a living room with a bedroom to its right and a second bedroom below, which has no door."],
    caption: "What ArchLang draws from a recogniser's JSON: the worked example below. Bedroom 2 has no door yet.",
    show: { strip: [{ after: "The source `planJsonToArch` returns:" }] },
  },
  {
    page: "docs-site/javascript.md",
    key: "widths",
    component: true,
    first: true,
    alt: [
      "A studio 4 metres wide: one room with a door and a window.",
      "The same studio 5 metres wide.",
      "The same studio 6 metres wide.",
    ],
    captions: ["width: 4000", "width: 5000", "width: 6000"],
    caption: "One function, three widths: the plans the script below writes, drawn to the same scale.",
    show: {
      strip: [
        {
          after: "The 5000 mm plan it generates is the source below.",
          change: [["size 5000x4000 ", "size 4000x4000 "]],
        },
        { after: "The 5000 mm plan it generates is the source below." },
        {
          after: "The 5000 mm plan it generates is the source below.",
          change: [["size 5000x4000 ", "size 6000x4000 "]],
        },
      ],
      sameScale: true,
    },
  },
  {
    page: "docs-site/relational.md",
    key: "next-to",
    component: true,
    first: true,
    fit: 360,
    caption: "One line says the purple bath sits right of the bedroom. ArchLang works out where it goes.",
    show: { feature: "relations", pictures: "all" },
  },
  {
    page: "docs/repair-a-room.md",
    key: "door-back",
    at: "The starting point is [`examples/studio.arch`]",
    first: true,
    alt: [
      "The floor plan of a small flat whose bedroom has no door, the bedroom marked in red.",
      "The same flat with the bedroom's door back, in purple.",
    ],
    captions: ["Step 2: no way into the bedroom", "Step 3: the door is back"],
    caption: "The message is about step 2. In step 3 the door is back, and the message is gone.",
    show: {
      pair: "docs/lessons/repair-a-room/step-3.arch",
      wrong: ["  door    id=d_bed    at (6400,3000) width 800  wall partition hinge right swing out\n", ""],
      code: "W_ROOM_DISCONNECTED",
    },
  },
  {
    page: "spec.llm.md",
    key: "rooms",
    at: "## The 7 rules that matter",
    first: true,
    fit: 320,
    alt: ["The floor plan of a living room open to a hall, with a bedroom beside the hall and a bed in it."],
    caption:
      "The first plan on this page, drawn: a living room on the left, open to a hall, and a bedroom on the right.",
    show: { strip: [{ after: "## Start here: rooms first" }] },
  },
  {
    page: "docs-site/install.md",
    key: "first-plan",
    component: true,
    first: true,
    fit: 320,
    alt: [
      "The floor plan of a small flat: a living room on the left with the front door below, and a bedroom on the right through a door in the wall between them.",
    ],
    caption: "What you will have at the end of step 3: a text file and the drawing made from it.",
    show: { strip: [{ after: "## 3. Draw your first plan" }] },
  },
  {
    page: "docs-site/vs-mermaid.md",
    key: "kitchen-dining",
    component: true,
    first: true,
    fit: 360,
    alt: ["The floor plan of a kitchen open to a dining room, with a table, a cooker and a sink."],
    caption: "What ArchLang draws: the kitchen and dining room from the example below.",
    show: { strip: [{ after: "## The same plan, in each" }] },
  },
  {
    page: "docs/passed-check.md",
    key: "hall",
    at: "Ask a qualified person",
    first: true,
    fit: 360,
    alt: [
      "A hall with a bedroom and a study below it. The bedroom door opens into the hall and its leaf reaches most of the way across.",
    ],
    caption: "This plan passes. No check looks at how far the open bedroom door reaches across the hall.",
    show: { strip: [{ plan: "test/claims/l1.arch" }] },
  },
  {
    page: "docs/related-work.md",
    key: "mirror",
    at: "| Part and source |",
    first: true,
    fit: 260,
    alt: ["Four homes in a row. Each pair has its bathrooms side by side along the shared wall."],
    caption: "One component, four homes. Mirroring the second and fourth brings each pair of bathrooms together.",
    show: { strip: [{ plan: "examples/terrace-row.arch" }] },
  },
  {
    page: "docs/whats-new.md",
    key: "three",
    at: "| Feature | Since | Section |",
    first: true,
    alt: [
      "A hall with a staircase that turns a corner.",
      "A living room and a bath, their furniture filled in soft colours.",
      "An L-shaped living room wrapped round a bedroom, with a store and a bath to its right.",
    ],
    captions: ["Stairs that turn", "Furniture in soft colours", "L-shaped rooms"],
    caption: "Three of the features below.",
    show: {
      strip: [
        { after: "## Turning stairs" },
        { after: "## The rendered theme" },
        { after: "Such a polygon also has sides now." },
      ],
    },
  },
];

/** Text as written inside HTML: `&`, `<`, `>` and quotes escaped. */
export const html = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The page's route segment for picture files: `docs/says-no.md` → `says-no`. */
export const pageSlug = (page) => page.replace(/^.*\//, "").replace(/\.md$/, "");

/** The id a figure is known by: `<page slug>/<key>`. */
export const figureId = (f) => `${pageSlug(f.page)}/${f.key}`;

/** A count of a piece in words, as a reader says it: "a double bed", "two nightstands". */
const NUMBER_WORDS = ["no", "a", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const pieceWords = (family, n) => {
  const name = family.replace(/_/g, " ");
  if (n === 1) return `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
  return `${NUMBER_WORDS[n] ?? n} ${name}${name.endsWith("s") ? "es" : "s"}`;
};
/** "a, b and c". */
const listWords = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The source of the first fenced block of `lang` after the line that starts with `after` in `page`. */
export function fenceAfter(page, after, lang, within = false) {
  const at = page.split("\n").findIndex((l) => l.startsWith(after));
  if (at < 0) return null;
  let lines = page.split("\n").slice(at + 1);
  if (within) {
    const inFence = fencedLines(lines);
    const next = lines.findIndex((l, i) => !inFence[i] && /^#{1,6} /.test(l));
    if (next >= 0) lines = lines.slice(0, next);
  }
  const open = lines.findIndex((l) => l === `\`\`\`${lang}` || l.startsWith(`\`\`\`${lang} `));
  if (open < 0) return null;
  const close = lines.findIndex((l, i) => i > open && l.startsWith("```"));
  return close < 0 ? null : `${lines.slice(open + 1, close).join("\n")}\n`;
}

/** Which of `lines` sit inside fenced code (a ``` or ~~~ fence opened at a line's start, its fence lines included). */
export function fencedLines(lines) {
  const inFence = [];
  let fence = null;
  for (const l of lines) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) {
      inFence.push(true);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && l.trim() === m[1]) fence = null;
    } else if (m) {
      inFence.push(true);
      fence = m[1];
    } else inFence.push(false);
  }
  return inFence;
}

/** A heading line without the version it was added in: `### Strip (v1.13)` → `### Strip`. */
const unversioned = (l) => l.replace(/\s+\(v\d+(\.\d+)*\)$/, "");

/**
 * The section of `page` under its one heading line `heading` (outside fenced code; a trailing
 * "(v1.13)" on the page's heading need not be written), or null: the heading's line index, the index
 * of the line that ends it (the next `##` or `###` heading, or the page's last line), and its fenced
 * blocks in order, each `{ info, body }` (`info` is what follows the opening fence, trimmed: "" for a
 * bare fence, "arch static"; `body` ends with a newline).
 * @param {string} page
 * @param {string} heading
 */
export function sectionOf(page, heading) {
  const lines = page.split("\n");
  const inFence = fencedLines(lines);
  const hits = lines.flatMap((l, i) => (!inFence[i] && (l === heading || unversioned(l) === heading) ? [i] : []));
  if (hits.length !== 1) return null;
  const start = hits[0];
  let end = lines.findIndex((l, i) => i > start && !inFence[i] && /^#{2,3} /.test(l));
  if (end < 0) end = lines.length - 1;
  // The fences, by the same rule as fencedLines: a fence closes on a line of its own character, at
  // least as long, and nothing else.
  const fences = [];
  let open = null;
  // The page's last line belongs to the last section: a page with no newline at its end closes there.
  const last = end === lines.length - 1 ? end : end - 1;
  for (let i = start + 1; i <= last; i++) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (open) {
      if (m && m[1][0] === open.mark[0] && m[1].length >= open.mark.length && lines[i].trim() === m[1]) {
        fences.push({ info: open.info, body: `${lines.slice(open.at + 1, i).join("\n")}\n` });
        open = null;
      }
    } else if (m) open = { at: i, mark: m[1], info: m[2].trim() };
  }
  return { start, end, lines, inFence, fences };
}

/**
 * `markdown` with each figure's HTML before the one line outside fenced code that starts with its
 * `at` (a multi-line `at` matches that many lines), separated by blank lines. Throws when a figure's
 * line is missing or not unique, so a page edit cannot leave a figure out or put it somewhere else.
 * @param {string} markdown
 * @param {Array<{ id: string, at: string, end?: boolean, html: string }>} figures
 * @param {string} where the page, for the error
 */
export function insertFigures(markdown, figures, where) {
  const lines = markdown.split("\n");
  const inFence = fencedLines(lines);
  const before = new Map();
  for (const f of figures) {
    const want = f.at.split("\n");
    const hits = [];
    for (let i = 0; i + want.length <= lines.length; i++)
      if (
        !inFence[i] &&
        want.every((w, j) => {
          const l = lines[i + j].replace(/\r$/, "");
          return j === want.length - 1 ? l.startsWith(w) : l === w;
        })
      )
        hits.push(i);
    if (hits.length !== 1)
      throw new Error(
        `page-pictures: ${where} has ${hits.length} lines starting with ${JSON.stringify(f.at)}, not one (figure ${f.id}${f.end ? ", placed by `end`: that line is the heading after its `section`" : ""}). ${WHERE_TO_FIX}`,
      );
    before.set(hits[0], [...(before.get(hits[0]) ?? []), f.html]);
  }
  const out = [];
  for (const [i, l] of lines.entries()) {
    for (const h of before.get(i) ?? []) out.push(h, "");
    out.push(l);
  }
  return out.join("\n");
}

/**
 * The figure's HTML: one block with no blank line (Markdown passes it through as it is). Pictures
 * side by side, each with its caption and no taller than `fit` (or `TALLEST`) pixels; then the key to
 * its colours (each swatch drawn as the picture draws its part), a finding quoted, a list, a caption
 * for the whole.
 * @param {{ id: string, first?: boolean, fit?: number, strip?: boolean, pictures: Array<{ src: string, width: number, height: number, alt: string, caption?: string }>, legend?: Array<{ word: string, shape?: string, color: string, swatch?: "fill" | "box" | "line", opacity?: number }>, messages?: string[], facts?: { rooms: Array<{ label: string, area: string }>, total: string, totalLabel: string, counts: string }, checks?: Array<{ pass: boolean, gate: boolean, detail: string }>, verdict?: string, why?: string, caption?: string }} fig
 */
export function figureHtml(fig) {
  const load = fig.first ? 'decoding="async"' : 'loading="lazy" decoding="async"';
  const tallest = fig.fit ?? TALLEST;
  const pics = fig.pictures
    .map((p) => {
      // Narrower than the text where the text's width would make the picture too tall.
      const most = Math.floor((tallest * p.width) / p.height);
      const cap = most < TEXT_WIDTH ? ` style="max-width:${most}px"` : "";
      return (
        `<div class="${FIGURE_CLASS}__one"><img src="${html(p.src)}" width="${p.width}" height="${p.height}" alt="${html(p.alt)}"${cap} ${load}>` +
        `${p.caption ? `<span class="${FIGURE_CLASS}__cap">${html(p.caption)}</span>` : ""}</div>`
      );
    })
    .join("");
  const strip = fig.strip ? ` ${FIGURE_CLASS}__pics--strip` : "";
  const parts = [`<div class="${FIGURE_CLASS}__pics${strip}">${pics}</div>`];
  if (fig.legend) {
    const swatch = (k) => {
      const c = html(k.color);
      if (k.swatch === "line") return `<line x1="0" y1="6" x2="12" y2="6" stroke="${c}" stroke-width="2"/>`;
      const tint = `fill="${c}" fill-opacity="${k.opacity}"`;
      if (k.swatch === "box")
        return `<rect x="1" y="1" width="10" height="10" ${tint} stroke="${c}" stroke-width="2"/>`;
      return `<rect width="12" height="12" ${tint}/>`;
    };
    const keys = fig.legend.map(
      (k) =>
        `<li><svg class="${FIGURE_CLASS}__swatch" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">` +
        `${swatch(k)}</svg>${html(k.shape ? `${k.word}: ${k.shape}` : k.word)}</li>`,
    );
    parts.push(`<ul class="${FIGURE_CLASS}__legend" aria-label="Colours in the picture">${keys.join("")}</ul>`);
  }
  for (const m of fig.messages ?? []) parts.push(`<p class="${FIGURE_CLASS}__msg">${html(m)}</p>`);
  if (fig.facts) {
    const rows = fig.facts.rooms.map((r) => `<tr><th>${html(r.label)}</th><td>${html(r.area)}</td></tr>`);
    rows.push(
      `<tr class="${FIGURE_CLASS}__total"><th>${html(fig.facts.totalLabel)}</th><td>${html(fig.facts.total)}</td></tr>`,
    );
    parts.push(`<table class="${FIGURE_CLASS}__facts"><tbody>${rows.join("")}</tbody></table>`);
    parts.push(`<p class="${FIGURE_CLASS}__counts">${html(fig.facts.counts)}</p>`);
  }
  if (fig.checks) {
    const items = fig.checks.map(
      (c) =>
        `<li class="${FIGURE_CLASS}__check ${FIGURE_CLASS}__check--${c.pass ? "pass" : "miss"}">` +
        `<span class="${FIGURE_CLASS}__mark" aria-hidden="true">${c.pass ? "✓" : "–"}</span>` +
        `<span><span class="visually-hidden">${c.pass ? "Met: " : "Not met: "}</span>${html(c.detail)}${c.gate ? "" : " (advice)"}</span></li>`,
    );
    parts.push(`<ul class="${FIGURE_CLASS}__checks" aria-label="What the check reports">${items.join("")}</ul>`);
    if (fig.verdict) parts.push(`<p class="${FIGURE_CLASS}__verdict">${html(fig.verdict)}</p>`);
    if (fig.why) parts.push(`<p class="${FIGURE_CLASS}__verdict">${html(fig.why)}</p>`);
  }
  if (fig.caption) parts.push(`<figcaption class="${FIGURE_CLASS}__caption">${html(fig.caption)}</figcaption>`);
  return `<figure class="${FIGURE_CLASS}" data-page-picture="${html(fig.id)}">${parts.join("")}</figure>`;
}

/**
 * The figures for every page and the files their pictures are served from.
 *
 * @param {string} repo the repository root
 * @param {object} core the compiler, as the caller has it built: `compile`, `describe`, `lintAfterCompile`,
 *   `impact`, `applyLetOverride`, `validateIntent`, `intentFromJson`, `roomsMatchingConcept`,
 *   `FIXTURE_FAMILY_MATERIALS`
 * @param {{ cards: Array<{ key: string, pictures: Array<{ src: string, width: number, height: number, alt: string, caption?: string }>, facts?: object, message?: string }> }} features
 *   the /features tiles (`featuresPage()`), whose pictures a figure may reuse
 * @param {typeof PAGE_PICTURES} [table] the figures (the tests plant broken ones)
 * @returns {{ files: Record<string, string>, figures: Array<{ id: string, page: string, key: string, at?: string, component?: boolean, first?: boolean, pictures: Array<{ src: string, width: number, height: number, alt: string, caption?: string }>, messages?: string[], facts?: object, checks?: object[], verdict?: string, caption?: string, html: string }> }}
 */
export function pagePictures(repo, core, features, table = PAGE_PICTURES) {
  const {
    compile,
    describe,
    lintAfterCompile,
    impact,
    applyLetOverride,
    validateIntent,
    intentFromJson,
    roomsMatchingConcept,
    FIXTURE_FAMILY_MATERIALS,
  } = core;
  const failures = [];
  const fail = (why) => failures.push(why);
  const read = (p) => readFileSync(join(repo, p), "utf8").replace(/\r\n/g, "\n");
  const css = read(STYLE);
  const plum = token(css, "plum");
  const plumDeep = token(css, "plum-deep");
  const redline = token(css, "redline");
  const redlineInk = token(css, "redline-ink");

  /** The drawing alone with its elements labelled, or a failure naming `what`. */
  const drawing = (text, what, extra = {}) => {
    const { svg, diagnostics } = compile(text, { noCache: true, drawingOnly: true, annotate: true, ...extra });
    const err = diagnostics.find((d) => d.severity === "error");
    if (err || !svg) fail(`${what} does not compile: ${err ? `${err.code ?? ""} ${err.message}` : "no SVG"}`);
    return svg ?? "";
  };
  /** Every leaf of a drawing, by layer and in drawing order; a layer that draws more than leaves is refused. */
  const leavesOf = (svg, what) => {
    const groups = layers(svg);
    for (const g of groups) if (g.rest) fail(`${what}: layer ${g.id} draws markup that is not a leaf shape`);
    return { groups, all: groups.flatMap((g) => g.leaves) };
  };
  /** The rule that outlines the copies of one kind of element (`show.outline`) in the mark's colour. */
  const outlineCss = (kind, color) =>
    kind ? `#${EMPHASIS} [data-arch-kind="${kind}"]{stroke:${color};stroke-width:70}` : "";
  const fade = `svg>g:not(#${EMPHASIS}) :is(${SHAPES}){opacity:.16}`;
  const faded = (svg, picked, outline = "") =>
    emphasise(svg, picked, `${fade}${emphasisCss(plum, plumDeep)}${outlineCss(outline, plum)}`);
  const marked = (svg, picked, color, ink, outline) =>
    emphasise(svg, picked, emphasisCss(color, ink) + outlineCss(outline, color));
  /**
   * Whether the mark's style puts ink on a copied leaf: `emphasisCss` does (words.mjs), or
   * `outlineCss` outlines its kind.
   */
  const paints = (leaf, outline) =>
    emphasisPaints(leaf) || (Boolean(outline) && leaf.includes(` data-arch-kind="${outline}"`));
  /** The leaves a statement drew: those whose source span starts where the statement does. */
  const drawnBy = (all, start) => all.filter((l) => l.includes(` data-span="${start}:`));
  /**
   * The corners of the box that holds what the leaves draw, read from their own shapes (a polygon's or
   * a path's points, a rect's corners, a line's ends), as `[x0, y0, x1, y1]`; null when one of them is
   * a shape this does not read, or there is none.
   */
  const boxOf = (leaves) => {
    const pts = [];
    for (const l of leaves) {
      const num = (name) => Number(new RegExp(` ${name}="([^"]*)"`).exec(l)?.[1]);
      let p = outlinePoints(l);
      if (!p && l.startsWith("<rect")) {
        const [x, y, w, h] = ["x", "y", "width", "height"].map(num);
        p = [
          [x, y],
          [x + w, y + h],
        ];
      } else if (!p && l.startsWith("<line"))
        p = [
          [num("x1"), num("y1")],
          [num("x2"), num("y2")],
        ];
      if (!p?.every((q) => q.every(Number.isFinite)) || / transform="/.test(l)) return null;
      pts.push(...p);
    }
    if (pts.length === 0) return null;
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  /**
   * `svg` framed to the box `[x0, y0, x1, y1]` grown by `pad` on each side; a sheet's size on paper
   * (its root's `width` and `height`) is dropped, so the frame alone gives the picture its shape.
   */
  const cropTo = (svg, [x0, y0, x1, y1], pad) => {
    const out = reframe(svg, [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad].join(" "));
    const root = out.indexOf(">");
    return out.slice(0, root).replace(/ (width|height)="[^"]*"/g, "") + out.slice(root);
  };
  /** The leaves a finding points at: those with its span. */
  const pointedAt = (all, span) => all.filter((l) => l.includes(` data-span="${span.start}:${span.end}"`));
  /**
   * The leaves every finding with a span points at. Each such finding must point at something drawn,
   * so a figure never marks one finding and lets the alt claim another (fails naming the figure
   * and the finding's code), and the mark must put ink on at least one of those leaves.
   */
  const markEach = (id, list, all, unmarked = [], outline = "") => {
    const out = [];
    for (const d of list) {
      if (!d.span) continue;
      const hit = pointedAt(all, d.span);
      if (unmarked.includes(d.code)) {
        if (hit.length > 0) fail(`${id}: ${d.code} now points at something drawn: drop it from show.unmarked`);
        continue;
      }
      if (hit.length === 0) fail(`${id}: ${d.code} (${d.span.start}:${d.span.end}) points at nothing drawn`);
      else if (!hit.some((l) => paints(l, outline)))
        fail(`${id}: ${d.code} (${d.span.start}:${d.span.end}) points only at shapes the mark puts no ink on`);
      out.push(...hit);
    }
    return [...new Set(out)];
  };
  /** Where the one line of `source` that holds `text` starts (past its indent), or -1 unless exactly one does. */
  const lineStart = (source, text) => {
    const found = [];
    let at = 0;
    for (const l of source.split("\n")) {
      if (text.trim() && l.includes(text.trim())) found.push(at + (l.length - l.trimStart().length));
      at += l.length + 1;
    }
    return found.length === 1 ? found[0] : -1;
  };
  /** `[x, y, w, h]` that holds both frames, as a root `viewBox` value. */
  const frameOf = (svg) => {
    const at = svg.indexOf('viewBox="') + 9;
    return svg.slice(at, svg.indexOf('"', at));
  };
  const holds = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[0] + a[2] >= b[0] + b[2] && a[1] + a[3] >= b[1] + b[3];
  /** Every finding of `lint()` and `compile()` on `source`. */
  const findings = (source) => [
    ...compile(source, { noCache: true }).diagnostics.filter((d) => d.severity !== "info"),
    ...lintAfterCompile(source),
  ];

  const files = {};
  const figures = [];
  const seen = new Set();
  for (const f of table) {
    const id = figureId(f);
    if (seen.has(id)) fail(`${id}: two figures have this id`);
    seen.add(id);
    const { show } = f;
    const alts = f.alt ?? [];
    const captions = f.captions ?? [];
    const fig = {
      id,
      page: f.page,
      key: f.key,
      ...(f.at ? { at: f.at } : {}),
      ...(f.component ? { component: true } : {}),
    };
    if (f.first) fig.first = true;
    if (f.fit) fig.fit = f.fit;
    if (show.strip?.length > 2) fig.strip = true;
    if (f.caption) fig.caption = f.caption;
    const pictures = [];
    /** Write `svg` as this figure's next picture. */
    const add = (svg, what) => {
      const n = pictures.length;
      const file = `${pageSlug(f.page)}/${n === 0 ? f.key : `${f.key}.${n + 1}`}.svg`;
      files[file] = svg;
      const box = viewBoxOf(svg);
      if (!box || !(box[2] > 0) || !(box[3] > 0)) fail(`${id}: ${what}'s drawing has no viewBox on its root`);
      const height = box ? Math.round((PICTURE_WIDTH * box[3]) / box[2]) : PICTURE_WIDTH;
      pictures.push({
        src: `${PICTURE_ROUTE}/${file}`,
        width: PICTURE_WIDTH,
        height,
        alt: alts[n],
        ...(captions[n] ? { caption: captions[n] } : {}),
      });
    };
    const page = read(f.page);

    if (show.layer && show.plan && !show.overlay) {
      const source = read(show.plan);
      const svg = drawing(source, show.plan);
      const picked = leavesOf(svg, show.plan).groups.find((g) => g.id === show.layer)?.leaves ?? [];
      if (picked.length === 0) fail(`${id}: ${show.plan}'s drawing has no shape in a layer ${show.layer}`);
      add(marked(svg, picked, plum, plumDeep), show.plan);
      if (show.kinds) {
        const counts = new Map();
        for (const p of describe(source).furniture ?? []) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
        if (counts.size === 0) fail(`${id}: describe() lists no furniture in ${show.plan}`);
        for (const family of counts.keys())
          if (!Object.hasOwn(FIXTURE_FAMILY_MATERIALS, family))
            fail(`${id}: ${show.plan} places ${family}, which is not a catalogued family`);
        if (!alts[0]?.includes("{kinds}")) fail(`${id}: alt must say {kinds}`);
        else pictures[0].alt = alts[0].replace("{kinds}", listWords([...counts].map(([k, n]) => pieceWords(k, n))));
      }
    } else if (show.lines) {
      const source = read(show.plan);
      const svg = drawing(source, show.plan);
      const { all } = leavesOf(svg, show.plan);
      for (const line of show.lines) {
        if (page.split("\n").filter((l) => l.trim() === line).length !== 1)
          fail(`${id}: ${f.page} does not write \`${line}\` exactly once`);
        const start = lineStart(source, line);
        if (start < 0) fail(`${id}: ${show.plan} does not write \`${line}\` exactly once`);
        const picked = start < 0 ? [] : drawnBy(all, start);
        if (picked.length === 0) fail(`${id}: ${show.plan}'s drawing has nothing from \`${line}\``);
        add(faded(svg, picked), show.plan);
      }
    } else if (show.feature) {
      const reuse = [show, ...(show.also ? [show.also] : [])];
      for (const r of reuse) {
        const card = features?.cards?.find((c) => c.key === r.feature);
        if (!card) {
          fail(`${id}: /features has no tile ${r.feature}`);
          continue;
        }
        for (const i of r.pictures === "all" ? card.pictures.keys() : r.pictures) {
          const p = card.pictures[i];
          if (!/^\/(feature-pictures|3d)\//.test(p?.src ?? ""))
            fail(`${id}: /features tile ${r.feature} has no picture ${i}`);
          else
            pictures.push({
              src: p.src,
              width: p.width,
              height: p.height,
              alt: p.alt,
              ...(p.caption ? { caption: p.caption } : {}),
            });
        }
        if (card.facts) fig.facts = card.facts;
        if (card.message) fig.messages = [...(fig.messages ?? []), card.message];
      }
    } else if (show.edit) {
      const before = fenceAfter(read(show.edit), show.after, "arch");
      if (!before) fail(`${id}: ${show.edit} has no arch fence after ${show.after}`);
      const [name, value] = show.set;
      const over = before ? applyLetOverride(before, name, value) : null;
      const after = over?.source;
      if (!after) fail(`${id}: \`--set ${name}=${value}\` does not apply to ${show.edit}'s plan`);
      // The page's claim, in its own words, must stay true: `--set` with `--lock` leaves the locks alone.
      const cmd = `archlang impact old.arch --set ${name}=${value} --lock ${show.lock.join(",")}`;
      if (!page.includes(cmd)) fail(`${id}: ${f.page} does not run \`${cmd}\``);
      if (before && after) {
        const report = impact(before, after, { lock: show.lock });
        if (!report.ok) fail(`${id}: impact() does not resolve both sides`);
        if (report.lock?.ok !== true || (report.lock?.violations ?? []).length > 0)
          fail(`${id}: the edit changes a locked element`);
        const rooms = describe(before).rooms ?? [];
        const changed = report.changed.filter((c) => c.kind === "room" && c.id).map((c) => c.id);
        if (changed.length === 0) fail(`${id}: impact() lists no room the edit changes`);
        const kept = rooms.filter((r) => !changed.includes(r.id));
        if (kept.length === 0) fail(`${id}: the edit changes every room`);
        const a = drawing(before, `${show.edit}'s plan`);
        const b = drawing(after, `${show.edit}'s plan with ${name}=${value}`);
        const [ba, bb] = [viewBoxOf(a), viewBoxOf(b)];
        const frame = ba && bb && holds(ba, bb) ? frameOf(a) : ba && bb && holds(bb, ba) ? frameOf(b) : "";
        if (!frame) fail(`${id}: neither drawing's frame holds the other's`);
        const la = leavesOf(a, id).all;
        const lb = leavesOf(b, id).all;
        const of = (all, rid) =>
          all
            .filter((l) => l.includes(` data-arch-id="${rid}" data-arch-kind="room"`))
            .map((l) => l.replace(/ data-span="[^"]*"/, ""));
        // What the reader is told stayed: each kept room and each lock draws the same, byte for
        // byte once `data-span` (a place in the source, which an edit above it moves) is left out.
        for (const rid of [...kept.map((r) => r.id), ...show.lock]) {
          const was = la
            .filter((l) => l.includes(` data-arch-id="${rid}" `))
            .map((l) => l.replace(/ data-span="[^"]*"/, ""));
          const now = lb
            .filter((l) => l.includes(` data-arch-id="${rid}" `))
            .map((l) => l.replace(/ data-span="[^"]*"/, ""));
          if (was.length === 0) fail(`${id}: the drawing labels nothing ${rid}`);
          else if (was.join("\n") !== now.join("\n")) fail(`${id}: ${rid} is drawn differently after the edit`);
        }
        const picked = changed.flatMap((rid) =>
          lb.filter((l) => l.includes(` data-arch-id="${rid}" data-arch-kind="room"`)),
        );
        for (const rid of changed)
          if (of(la, rid).join("\n") === of(lb, rid).join("\n")) fail(`${id}: ${rid} is drawn the same after the edit`);
        add(reframe(a, frame || frameOf(a)), show.edit);
        add(marked(reframe(b, frame || frameOf(b)), picked, plum, plumDeep), show.edit);
        const label = (rid) => rooms.find((r) => r.id === rid)?.label ?? rid;
        const named = (ids) => listWords(ids.map((rid) => `the ${label(rid)}`));
        if (!alts[1]?.includes("{changed}") || !alts[1].includes("{kept}"))
          fail(`${id}: the second alt must say {changed} and {kept}`);
        else
          pictures[1].alt = alts[1]
            .replace("{changed}", named(changed))
            .replace("{kept}", named(kept.map((r) => r.id)));
      }
    } else if (show.pair || show.fence) {
      const right = show.pair
        ? read(show.pair)
        : (() => {
            const wrongPlan = fenceAfter(page, show.fence, "arch static");
            if (!wrongPlan) fail(`${id}: ${f.page} has no arch fence after ${show.fence}`);
            return wrongPlan && wrongPlan.split(show.fix[0]).length === 2
              ? wrongPlan.replace(show.fix[0], show.fix[1])
              : "";
          })();
      const [asWritten, asWrong] = show.pair ? show.wrong : [show.fix[1], show.fix[0]];
      if (right?.split(asWritten).length !== 2) fail(`${id}: \`${asWritten.trim()}\` is not written once`);
      const wrong = right.replace(asWritten, asWrong);
      const what = show.pair ?? `${f.page} (${show.fence})`;
      const raised = findings(wrong).filter((d) => d.code === show.code);
      if (raised.length === 0) fail(`${id}: the wrong plan raises no ${show.code}`);
      if (findings(right).some((d) => d.code === show.code)) fail(`${id}: the right plan still raises ${show.code}`);
      if (show.code.startsWith("E_")) {
        // Refused: what the compiler draws in its place is the card listing the errors.
        const card = compile(wrong, { noCache: true, onError: "svg" }).svg ?? "";
        if (!card.includes(show.code)) fail(`${id}: the error card does not name ${show.code}`);
        add(card, what);
      } else {
        const svg = drawing(wrong, `${what}, wrong`);
        const { all } = leavesOf(svg, id);
        const picked = markEach(id, raised, all);
        if (picked.length === 0) fail(`${id}: ${show.code} points at nothing drawn`);
        add(marked(svg, picked, redline, redlineInk), what);
      }
      fig.messages = [...new Set(raised.map((d) => d.message))].slice(0, 1);
      const svg = drawing(right, `${what}, right`);
      const { groups, all } = leavesOf(svg, id);
      let picked;
      if (show.mark) picked = groups.find((g) => g.id === show.mark)?.leaves ?? [];
      else {
        const starts = asWritten
          .split("\n")
          .filter((l) => l.trim())
          .map((l) => lineStart(right, l));
        picked = starts.flatMap((s) => (s < 0 ? [] : drawnBy(all, s)));
      }
      if (picked.length === 0) fail(`${id}: the right plan draws nothing for what changed`);
      add(marked(svg, picked, plum, plumDeep), what);
    } else if (show.finding) {
      const source = fenceAfter(page, show.finding, "arch static");
      if (!source) fail(`${id}: ${f.page} has no arch fence after ${show.finding}`);
      else {
        const svg = drawing(source, `${f.page} (${show.finding})`);
        const found = findings(source).filter((d) => d.severity !== "error");
        if (found.length === 0) fail(`${id}: the plan under ${show.finding} raises nothing`);
        const { all } = leavesOf(svg, id);
        const picked = markEach(id, found, all, show.unmarked, show.outline);
        for (const code of show.unmarked ?? []) {
          const raised = found.filter((d) => d.code === code).length;
          if (raised === 0) fail(`${id}: show.unmarked names ${code}, which the plan does not raise`);
          // It excuses one finding, the one the caption explains, not every finding of its code.
          if (raised > 1) fail(`${id}: show.unmarked names ${code}, which the plan raises ${raised} times`);
        }
        if (show.unmarked?.length > 0 && !f.caption)
          fail(`${id}: show.unmarked leaves a finding without a mark and no caption says why`);
        if (picked.length === 0) fail(`${id}: no finding under ${show.finding} points at anything drawn`);
        add(marked(svg, picked, redline, redlineInk, show.outline), f.page);
        fig.messages = found.map((d) => d.message);
      }
    } else if (show.overlay) {
      const source = read(show.plan);
      const plain = drawing(source, show.plan);
      if (layers(plain).some((g) => g.id === show.layer))
        fail(`${id}: ${show.plan} draws ${show.layer} without the overlay`);
      const svg = drawing(source, show.plan, { overlays: [show.overlay] });
      const picked = leavesOf(svg, show.plan).groups.find((g) => g.id === show.layer)?.leaves ?? [];
      if (picked.length === 0) fail(`${id}: the ${show.overlay} overlay draws nothing in ${show.layer}`);
      add(faded(svg, picked), show.plan);
    } else if (show.strip) {
      // Plans drawn as they are, side by side. In one frame (`sameScale`) a longer wall looks longer.
      const drawn = [];
      for (const s of show.strip) {
        const what = s.plan ?? `${f.page} (${s.after})`;
        let source = s.plan ? read(s.plan) : fenceAfter(page, s.after, "arch", true);
        if (!source) {
          fail(`${id}: ${f.page} has no arch fence between ${s.after} and the next heading`);
          continue;
        }
        for (const [was, now] of s.change ?? []) {
          if (source.split(was).length !== 2) fail(`${id}: \`${was.trim()}\` is not written once`);
          else source = source.split(was).join(now);
        }
        drawn.push({ what, svg: drawing(source, what) });
      }
      const boxes = drawn.map((d) => viewBoxOf(d.svg));
      let frame = "";
      if (show.sameScale && boxes.length > 0 && boxes.every(Boolean)) {
        const x = Math.min(...boxes.map((b) => b[0]));
        const y = Math.min(...boxes.map((b) => b[1]));
        const right = Math.max(...boxes.map((b) => b[0] + b[2]));
        const bottom = Math.max(...boxes.map((b) => b[1] + b[3]));
        frame = [x, y, right - x, bottom - y].join(" ");
      }
      for (const d of drawn) add(frame ? reframe(d.svg, frame) : d.svg, d.what);
    } else if (show.intent) {
      const json = fenceAfter(read(show.intent), show.after, "json");
      let intent = null;
      try {
        ({ intent } = intentFromJson(JSON.parse(json ?? "null")));
      } catch {
        intent = null;
      }
      if (!intent) fail(`${id}: ${show.intent} has no intent in a json fence after ${show.after}`);
      else {
        const source = read(show.plan);
        const result = validateIntent(source, intent);
        if (!result.ok)
          fail(`${id}: ${show.plan} does not meet the intent: ${result.violations.map((v) => v.code).join(", ")}`);
        fig.checks = result.assertions.map((a) => ({ pass: a.pass, gate: a.predicate.gate, detail: a.detail }));
        const missed = result.assertions.filter((a) => !a.pass && !a.predicate.gate);
        fig.verdict =
          `${result.satisfied} of ${result.total} met. Every required one is met, so the check passes` +
          (missed.length > 0 ? "; a missed line marked (advice) does not fail it." : ".");
        // Why an advice line is missed, in plain words, and only while that is the reason.
        if (missed.length > 0) {
          const why = show.advice;
          if (!why) fail(`${id}: an advice line is missed and the table says no reason (show.advice)`);
          else {
            const other = missed.filter((a) => a.predicate.kind !== why.kind);
            if (other.length > 0)
              fail(
                `${id}: an advice line of kind ${other[0].predicate.kind} is missed; the reason given is for ${why.kind}`,
              );
            // The reason given for a missed adjacency: one room is both of the two.
            if (why.kind === "adjacent")
              for (const a of missed) {
                // Every storey, as the judge reads them: `rooms` alone is the lowest one.
                const facts = describe(source);
                const both = (facts.levels?.length ? facts.levels : [facts]).flatMap(({ rooms = [] }) => {
                  const [as, bs] = [a.predicate.a, a.predicate.b].map((c) => roomsMatchingConcept(c, rooms));
                  return as.filter((r) => bs.includes(r));
                });
                if (both.length !== 1)
                  fail(`${id}: no one room of ${show.plan} is both ${a.predicate.a} and ${a.predicate.b}`);
              }
            fig.why = why.why;
          }
        } else if (show.advice) fail(`${id}: every advice line is met, so show.advice says a reason for nothing`);
        add(drawing(source, show.plan), show.plan);
      }
    } else if ((show.code || show.example) && !show.legend) {
      // The section's own code (or, where it has none, an example), with what it is about on top.
      const where = f.section ? sectionOf(page, f.section) : null;
      let body = "";
      let source = "";
      if (show.code) {
        // The one fence of the section, of its kind, that writes the line `has`.
        const { lang, has } = show.code;
        if (!has) fail(`${id}: show.code names no line (has) to find its fence by`);
        const hit = (where?.fences ?? []).filter(
          (b) => b.info === lang && b.body.split("\n").some((l) => l.trim() === has),
        );
        if (hit.length !== 1)
          fail(
            `${id}: ${f.page} has ${hit.length} ${lang ? `\`${lang}\`` : "bare"} fences under ${f.section} writing \`${has}\`, not one`,
          );
        body = hit.length === 1 ? hit[0].body : "";
        if (!show.wrap) source = body;
        else if (show.wrap.split("{code}").length !== 2) fail(`${id}: the wrapper must write {code} once`);
        else source = show.wrap.split("{code}").join(body);
      } else source = read(show.example);
      for (const [was, now] of show.change ?? []) {
        if (source.split(was).length !== 2) fail(`${id}: \`${was.trim()}\` is not written once`);
        else source = source.split(was).join(now);
      }
      const what = show.example ?? `${f.page} (${f.section})`;
      const svg = drawing(source, what, show.sheet ? { drawingOnly: false } : {});
      // A word the alt or caption quotes from the drawing must be drawn as one text.
      for (const t of show.texts ?? [])
        if (!svg.includes(`>${html(t)}</text>`)) fail(`${id}: the drawing has no text "${t}"`);
      const { groups, all } = leavesOf(svg, id);
      const layer = (name) => groups.find((g) => g.id === name)?.leaves ?? [];
      // A remodel: the walls `describe()` says come down and go up are drawn as many times in their
      // pens (a dashed outline; a fill in the wall pen with no hatch), and the standing ones hatched.
      if (show.walls) {
        const walls = layer("A-WALL");
        const drawn = {
          demolish: walls.filter((l) => l.includes(" stroke-dasharray=")).length,
          new: walls.filter((l) => / fill="#[0-9a-fA-F]{6}"/.test(l) && !l.includes(" stroke=")).length,
          existing: walls.filter((l) => l.includes(' fill="url(#')).length,
        };
        const said = describe(source).wall_status?.counts ?? {};
        for (const [status, n] of Object.entries(show.walls))
          if (drawn[status] !== n || said[status] !== n)
            fail(
              `${id}: ${n} ${status} wall${n === 1 ? "" : "s"} expected; describe() lists ${said[status] ?? 0} and the drawing draws ${drawn[status] ?? 0}`,
            );
      }
      // Where one layer's shapes stand against another's, as the alt or caption says.
      for (const [a, rel, b] of show.relations ?? []) {
        const [pa, pb] = [boxOf(layer(a)), boxOf(layer(b))];
        const ok =
          pa && pb
            ? rel === "below"
              ? pa[1] >= pb[3] - 1
              : rel === "inside"
                ? pa[0] > pb[0] && pa[1] > pb[1] && pa[2] < pb[2] && pa[3] < pb[3]
                : false
            : false;
        if (!ok) fail(`${id}: the drawing's ${a} is not ${rel} its ${b}`);
      }
      const mark = show.mark;
      let picked = [];
      if (mark) {
        for (const line of mark.lines ?? []) {
          // The one line of the source that is `line` (a comment quoting it does not count).
          let start = -1;
          let at = 0;
          let n = 0;
          for (const l of source.split("\n")) {
            if (l.trim() === line) [start, n] = [at + (l.length - l.trimStart().length), n + 1];
            at += l.length + 1;
          }
          if (n !== 1 || (show.code && !body.split("\n").some((l) => l.trim() === line)))
            fail(`${id}: the ${show.code ? "section's code" : "plan"} does not write \`${line}\` exactly once`);
          const hit = n === 1 ? drawnBy(all, start) : [];
          if (hit.length === 0) fail(`${id}: the drawing has nothing from \`${line}\``);
          picked.push(...hit);
        }
        if (mark.kind) {
          const hit = all.filter((l) => l.includes(` data-arch-kind="${mark.kind}"`));
          if (hit.length === 0) fail(`${id}: the drawing has no ${mark.kind}`);
          picked.push(...hit);
        }
        if (mark.layer) {
          if (layer(mark.layer).length === 0) fail(`${id}: the drawing has no shape in a layer ${mark.layer}`);
          picked.push(...layer(mark.layer));
        }
        picked = [...new Set(picked)];
        if (picked.length > 0 && !picked.some((l) => paints(l, mark.outline)))
          fail(`${id}: the mark puts no ink on anything it picks`);
        // As many elements as the alt or caption counts: one source statement each.
        if (mark.count !== undefined) {
          const spans = new Set(picked.map((l) => / data-span="([^"]*)"/.exec(l)?.[1]).filter(Boolean));
          if (spans.size !== mark.count) fail(`${id}: the mark picks ${spans.size} elements, not ${mark.count}`);
        }
      }
      let picture = mark ? faded(svg, picked, mark.outline) : svg;
      // Closer in: the box of what one element draws (`around`: its id), or of the marked shapes inside
      // one room (`within`), read from their own shapes.
      const crop = show.crop;
      if (crop?.around) {
        let inside =
          crop.around === "marked" ? picked : all.filter((l) => l.includes(` data-arch-id="${crop.around}"`));
        inside = inside.filter((l) => !l.startsWith("<text"));
        if (crop.within) {
          const room = boxOf(
            all.filter(
              (l) => l.includes(` data-arch-id="${crop.within}" data-arch-kind="room"`) && l.startsWith("<polygon"),
            ),
          );
          inside = room
            ? inside.filter((l) => {
                const b = boxOf([l]);
                return b && b[0] >= room[0] && b[1] >= room[1] && b[2] <= room[2] && b[3] <= room[3];
              })
            : [];
          if (!room) fail(`${id}: the drawing has no room ${crop.within}`);
        }
        const held = new Set(inside.map((l) => / data-arch-id="([^"]*)"/.exec(l)?.[1])).size;
        if (crop.count !== undefined && held !== crop.count)
          fail(`${id}: the picture holds ${held} marked elements, not ${crop.count}`);
        const box = boxOf(inside);
        if (!box) fail(`${id}: nothing to frame the picture around (${crop.around})`);
        else picture = cropTo(picture, box, crop.pad);
      }
      add(picture, what);
      // A second picture of the same drawing: the one sheet group that draws the text `crop.text`,
      // framed by its own box (its first rect), so the words can be read.
      if (crop?.text) {
        const groupsWith = [];
        for (let at = svg.indexOf("<g>"); at >= 0; at = svg.indexOf("<g>", at + 1)) {
          const g = svg.slice(at, svg.indexOf("</g>", at));
          if (g.includes(`>${html(crop.text)}</text>`)) groupsWith.push(g);
        }
        const frame = groupsWith.length === 1 ? boxOf([/<rect\b[^>]*\/>/.exec(groupsWith[0])?.[0] ?? ""]) : null;
        // The text's own anchor point stands inside the box, so the crop shows it.
        const text =
          groupsWith.length === 1 ? new RegExp(`<text\\b[^>]*>${html(crop.text)}</text>`).exec(groupsWith[0])?.[0] : "";
        const [tx, ty] = ["x", "y"].map((k) => Number(new RegExp(` ${k}="([^"]*)"`).exec(text ?? "")?.[1]));
        if (!frame) fail(`${id}: the sheet has no one box drawing "${crop.text}"`);
        else if (!(tx > frame[0] && tx < frame[2] && ty > frame[1] && ty < frame[3]))
          fail(`${id}: "${crop.text}" is not inside the box drawn around it`);
        else add(cropTo(svg, frame, crop.pad), what);
      }
    } else if (show.legend) {
      // One plan, each kind of part in its own colour on top of the faded rest, with a key under it
      // that says each colour's kind and what it looks like. Strokes keep their own width; fills are
      // light; rooms are their floor's tint only, so no outline runs across a doorway.
      const svg = drawing(read(show.example), show.example);
      const { groups, all } = leavesOf(svg, id);
      const copies = [];
      let rules = fade;
      fig.legend = [];
      for (const [i, k] of show.legend.entries()) {
        const hit = k.kind
          ? all.filter((l) => l.includes(` data-arch-kind="${k.kind}"`))
          : (groups.find((g) => g.id === k.layer)?.leaves ?? []);
        if (hit.length === 0)
          fail(`${id}: ${show.example}'s drawing has no ${k.kind ?? `shape in a layer ${k.layer}`}`);
        else if (!hit.some((l) => paints(l))) fail(`${id}: the mark for ${k.word} puts no ink on anything it picks`);
        // The key's swatch draws what the picture draws for it: a tint only, a tinted box with an
        // outline, or a line.
        const shapes = hit.filter((l) => !l.startsWith("<text"));
        const stroked = shapes.some((l) => / stroke="(?!none")/.test(l));
        const filled = shapes.some((l) => / fill="(?!none")/.test(l));
        const drawnAs = filled && stroked ? "box" : filled ? "fill" : stroked ? "line" : "nothing";
        if (k.swatch !== drawnAs && !(k.swatch === "line" && stroked))
          fail(`${id}: ${k.word} is drawn as ${drawnAs}; its swatch says ${k.swatch}`);
        const color = token(css, k.color);
        const ink = token(css, k.ink ?? k.color);
        const sel = `#${EMPHASIS} .key-${i}`;
        copies.push(`<g class="key-${i}">${hit.join("")}</g>`);
        rules +=
          `${sel} [stroke]:not([stroke="none"]){stroke:${color};stroke-width:${LEGEND_STROKE}}` +
          `${sel} [fill]:not([fill="none"]):not(text){fill:${color};fill-opacity:${LEGEND_FILL}}` +
          `${sel} text{fill:${ink}}`;
        fig.legend.push({ word: k.word, shape: k.shape, color, swatch: k.swatch, opacity: LEGEND_FILL });
      }
      add(emphasise(svg, copies, rules), show.example);
    } else fail(`${id}: unknown picture ${JSON.stringify(show)}`);

    // A figure that names its section stands in it: its line is under that heading, before the next
    // one (the page's last line ends the last section); `end` puts it last in the section, before
    // whatever heading follows, as the page writes it, so the table never types the next heading.
    if (f.section) {
      const where = sectionOf(page, f.section);
      const first = (f.at ?? "").split("\n")[0];
      const stop = where && where.end === where.lines.length - 1 ? where.end + 1 : where?.end;
      const inside = where
        ? where.lines.filter((l, i) => i > where.start && i < stop && !where.inFence[i] && l.startsWith(first))
        : [];
      if (!where) fail(`${id}: ${f.page} has no one heading \`${f.section}\``);
      else if (f.end) {
        if (where.end === where.lines.length - 1)
          fail(`${id}: ${f.section} is the last section; it has no end to stand at`);
        else {
          fig.at = where.lines[where.end];
          fig.end = true;
        }
      } else if (!first || inside.length !== 1) fail(`${id}: \`${first}\` is not one line of ${f.section}`);
    }

    fig.pictures = pictures;
    for (const p of pictures) {
      const most = Math.floor(((f.fit ?? TALLEST) * p.width) / p.height);
      if (!(most >= NARROWEST)) fail(`${id}: ${p.src} would be shown ${most} pixels wide; crop it or raise \`fit\``);
    }
    if (pictures.length === 0) fail(`${id}: no picture`);
    for (const [i, p] of pictures.entries()) if (!p.alt) fail(`${id}: picture ${i + 1} has no alt text`);
    if (!f.component && !fig.at) fail(`${id}: no place on its page (at)`);
    fig.html = figureHtml(fig);
    figures.push(fig);
  }
  if (failures.length > 0) throw new Error(`page-pictures: ${failures.join("; ")}. ${WHERE_TO_FIX}`);
  return { files, figures };
}
