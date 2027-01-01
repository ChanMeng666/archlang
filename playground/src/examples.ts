// Playground example plans.
//
// Every preset is a `?raw` import of the SAME file the CLI, docs and spec ship, so
// the playground can never drift from the canonical, lint-clean source (these used
// to be hand-copied here and went stale: an open bath, dimensions drawn into the
// building, furniture on the door swings). `server.fs.allow` in vite.config.js
// already whitelists the repo root, and `?raw` inlines the file contents at build
// time. Edit examples/*.arch, not a duplicate.
//
// The presets are GROUPED — the plan gallery shows one heading per group — because
// there are now two dozen of them and a flat list of that length is a wall. Group
// order is a learning progression (a plan you can read in one screen first, the
// large public buildings last), and so is the order inside each group.
import hillsideVilla from "../../examples/hillside-villa.arch?raw";
import oneRoom from "../../examples/one-room.arch?raw";
import lanewayHouse from "../../examples/laneway-house.arch?raw";
import gardenLoft from "../../examples/garden-loft.arch?raw";
import tinyHouse from "../../examples/tiny-house.arch?raw";
import studio from "../../examples/studio.arch?raw";
import twoBed from "../../examples/two-bed.arch?raw";
import attached from "../../examples/attached.arch?raw";
import bungalow from "../../examples/bungalow.arch?raw";
import courtyardFamily from "../../examples/courtyard-family.arch?raw";
import townhouse from "../../examples/townhouse.arch?raw";
import twoStorey from "../../examples/two-storey.arch?raw";
import furnishedFlat from "../../examples/furnished-flat.arch?raw";
import sheetNotes from "../../examples/sheet-notes.arch?raw";
import remodel from "../../examples/remodel.arch?raw";
import turningStair from "../../examples/turning-stair.arch?raw";
import museum from "../../examples/museum.arch?raw";
import transitHall from "../../examples/transit-hall.arch?raw";
import clinic from "../../examples/clinic.arch?raw";
import practiceOffice from "../../examples/practice-office.arch?raw";
import cornerCafe from "../../examples/corner-cafe.arch?raw";
import classroomBlock from "../../examples/classroom-block.arch?raw";
import galleryL from "../../examples/gallery-l.arch?raw";
import hexagonPavilion from "../../examples/hexagon-pavilion.arch?raw";
import terraceRow from "../../examples/terrace-row.arch?raw";
import relational from "../../examples/relational.arch?raw";
import parametric from "../../examples/parametric.arch?raw";
import knobFlat from "../../examples/knob-flat.arch?raw";
import accessible from "../../examples/accessible.arch?raw";
import themed from "../../examples/themed.arch?raw";
import materials from "../../examples/materials.arch?raw";
import { LARGE_EXAMPLES, LARGE_HOMES } from "./large-examples.js";
import { libFilesFor } from "./libs.js";
import { openingsReady } from "./openings-page.js";
import { siteKeepsUrlFor } from "./site-keeps-page.js";
import { shouldShowSharedNotice } from "./share-attribution.js";
import { toolsFor, toolsLeft } from "./tools-page.js";
import { builtInNameFor, lfSource, sourceDigest } from "./source-digest.js";

// ───────────────────────────────────────────────────────────────────────────────
// THE SOURCE TABLE. One literal, uniformly-shaped row per preset:
//
//   [
//     "<examples/ basename>", "<menu label>", "<group>",
//     // Blurb: <one sentence for the static page>
//   ]
//
// Only those three strings are read by the browser. The static build reads
// the blurb from the row's comment so the first visit downloads no page prose.
//
// It is declared in this shape — literal, top-level, three strings and a blurb —
// because `playground/scripts/gen-static.mjs` PARSES it with a plain regex from
// Node, with no TypeScript loader, to build the static per-example pages and the
// sitemap; `test/playground-examples-rows.test.ts` parses it the same way and welds
// it to `examples/` in BOTH directions. That two-way gate is not theoretical: it is
// what found `garden-house` (the v1.31 OUTDOOR flagship) missing from this menu —
// shipped to npm, the docs site and the README while being invisible here, because
// this file was last touched before that example existed. Keep the shape, and add a
// row in the same commit as an example.
//
// The blurb is prose a reader and an answer engine both get served, so it is a
// SENTENCE about what the plan is (40–160 characters, checked by that test), derived
// from the example's own header comment — never a keyword list, never a claim.
//
// Group order and item order are the gallery's order, and the labels are what the
// gallery opens a plan by (a trailing parenthetical becomes a small tag under the name,
// `src/plan-label.js`): the Playwright specs pick a plan by label, so a label is a
// small public surface. Reorder deliberately, if at all. The plan a first visit opens is the
// row `DEFAULT_EXAMPLE_NAME` names (below the table), so it must be lint-clean (`arch lint
// --json` returns no diagnostics).
// ───────────────────────────────────────────────────────────────────────────────
const EXAMPLE_ROWS = [
  [
    "riverside-house",
    "Riverside House (2 levels)",
    "Showcase",
    // Blurb: A two-storey family house on a riverside lot with a double-height living room, a turning stair with winders and a pool terrace.
  ],
  [
    "first-room",
    "First Room",
    "Start here",
    // Blurb: Your first plan: one furnished bedroom whose walls are derived from the room, short enough to read top to bottom.
  ],
  [
    "laneway-house",
    "Laneway House",
    "Start here",
    // Blurb: A 49 m² one-bedroom cottage where nothing is positioned by hand: every opening and fixture resolves against a wall or a room.
  ],
  [
    "one-room",
    "One room",
    "Start here",
    // Blurb: The smallest complete plan: one room, one door, one window and a dimension chain.
  ],
  [
    "garden-loft",
    "Garden Loft",
    "Start here",
    // Blurb: A 35 m² loft: three rooms, a kitchen run with a wall behind it, a bath with real fixtures, and a door into every one of them.
  ],
  [
    "tiny-house",
    "Tiny House",
    "Start here",
    // Blurb: A 7.2 x 3.0 m micro-home that argues over millimetres: barn and bifold doors, and the clearances they need.
  ],
  [
    "studio",
    "Studio (1BR)",
    "Start here",
    // Blurb: The canonical example: a compact studio flat. Default lint reports only that its scale has no paper; the bath opens off the hall, not through the bedroom.
  ],
  [
    "hillside-villa",
    "Hillside Villa",
    "Showpiece",
    // Blurb: A two-storey villa with an attached garage on one A1 sheet — the whole language in a single plan.
  ],
  [
    "city-apartment",
    "City Apartment",
    "Homes",
    // Blurb: A one-bedroom city flat whose open living-kitchen and bedroom take the sunny side and open onto a long balcony.
  ],
  [
    "garden-cottage",
    "Garden Cottage",
    "Homes",
    // Blurb: A country cottage on a deep lot where the garden is the subject: a greenhouse, raised beds, a gazebo and an orchard.
  ],
  [
    "garden-courtyard",
    "Garden Courtyard House",
    "Homes",
    // Blurb: A family house wrapped round a garden courtyard that is open ground rather than a room, with a home office and a care room.
  ],
  [
    "courtyard-home",
    "Courtyard Home",
    "Homes",
    // Blurb: A single-storey family house wrapped round a paved courtyard with a rill pool, its rooms arranged by aspect from the street to the garden.
  ],
  [
    "renovation",
    "Flat Renovation (status)",
    "Homes",
    // Blurb: A 1960s two-bedroom flat drawn for its works: the walls that come out dashed, the new walls in brick, the rooms as they will be.
  ],
  [
    "two-bed",
    "Two-bed flat",
    "Homes",
    // Blurb: A two-bedroom apartment with every room off a central corridor, its walls derived from the rooms — the plainest complete dwelling in the set.
  ],
  [
    "attached",
    "Attached (strip)",
    "Homes",
    // Blurb: A one-bedroom flat with no hand-computed coordinates: a strip of rooms, openings pinned along walls, furniture placed in rooms.
  ],
  [
    "bungalow",
    "Bungalow (site + doors)",
    "Homes",
    // Blurb: A single-storey bungalow whose whole layout follows one stated fact: the street is south and the garden north.
  ],
  [
    "courtyard-house",
    "Courtyard House",
    "Homes",
    // Blurb: A 16.3 x 11.8 m house whose rooms ring an open courtyard — which is a hole in the building, not a room.
  ],
  [
    "courtyard-family",
    "Courtyard Family House",
    "Homes",
    // Blurb: A family house round an open courtyard, furnished with pieces no other example draws: bunk beds and a crib, a hot tub and a fire pit.
  ],
  [
    "townhouse",
    "Townhouse (3 levels)",
    "Homes",
    // Blurb: A 5.5 x 11 m three-storey terrace house: one level block per storey, and one drawing per storey.
  ],
  [
    "two-storey",
    "Two-storey (2 levels)",
    "Homes",
    // Blurb: A compact two-storey house whose stair carries the same id on both floors, which is what declares one shaft.
  ],
  [
    "turning-stair",
    "Turning Stair",
    "Homes",
    // Blurb: A small house with a quarter-turn stair: one stair of flights and a landing, the same block on both floors.
  ],
  [
    "furnished-flat",
    "Furnished Flat",
    "Homes",
    // Blurb: A two-bedroom flat furnished from the symbol catalogue: thirty-eight drawn fixture kinds across five domains.
  ],
  [
    "sheet-notes",
    "Issued Sheet (tags + notes)",
    "Homes",
    // Blurb: A small flat issued on A3 with a drawing number, general notes and a tag on every door and window, keyed to a schedule.
  ],
  [
    "remodel",
    "Apartment Remodel",
    "Homes",
    // Blurb: A flat drawn for its works: two demolished partitions dashed, one new wall, and rooms measured as they will be.
  ],
  [
    "garden-house",
    "Garden House (site plan)",
    "Homes",
    // Blurb: A family house on a 22 x 22 m lot drawn as a site plan: the lot line, nine ground materials, fences and a garden.
  ],
  [
    "studio-office",
    "Studio Office",
    "Public buildings",
    // Blurb: An architecture practice of about 300 m² on a column grid: reception, meeting room, model shop and an open studio on the south light.
  ],
  [
    "cafe-bakery",
    "Corner Café & Bakery",
    "Public buildings",
    // Blurb: A street-corner café with an artisan bakery on show behind the service bar, a pavement terrace and a delivery yard.
  ],
  [
    "health-centre",
    "Health Centre",
    "Public buildings",
    // Blurb: A community health centre on one wide corridor: reception and waiting at the public end and eight identical consulting rooms.
  ],
  [
    "library-pavilion",
    "Library Pavilion (2 levels)",
    "Public buildings",
    // Blurb: A two-storey corner library round a double-height circular reading room ringed by eight columns that carry the gallery above.
  ],
  [
    "ferry-terminal",
    "Ferry Terminal (2 levels)",
    "Public buildings",
    // Blurb: A two-storey ferry terminal: escalators rise through the concourse to a departures hall that opens onto a timber deck over a paved quayside loggia.
  ],
  [
    "museum",
    "Museum (A1 sheet)",
    "Public buildings",
    // Blurb: A 100 x 60 m museum issued on a real A1 sheet at 1:200, because at that size a web-scaled drawing stops working.
  ],
  [
    "aquarium",
    "Aquarium (curves)",
    "Public buildings",
    // Blurb: A public aquarium built around a cylindrical tank — the curved-geometry example: arc walls and a circular room.
  ],
  [
    "library",
    "Library (legend)",
    "Public buildings",
    // Blurb: A public library around a circular reading room, issued on a sheet with a room schedule and a legend.
  ],
  [
    "transit-hall",
    "Transit Hall",
    "Public buildings",
    // Blurb: A 90 x 40 m metro concourse split by its gate line: one 300 mm partition with nine openings punched by a loop.
  ],
  [
    "clinic",
    "Clinic (place ×6)",
    "Public buildings",
    // Blurb: An outpatient wing whose six consulting rooms are one component placed six times, rather than six copies.
  ],
  [
    "practice-office",
    "Practice Office (workplace)",
    "Public buildings",
    // Blurb: A 225 m² office on a spine corridor: open workspace, meeting rooms, break room and an accessible WC, issued with tagged openings.
  ],
  [
    "corner-cafe",
    "Corner Cafe (front and back)",
    "Public buildings",
    // Blurb: A 15 x 10 m cafe split into front and back of house: a dining room for eighteen, a servery, a kitchen and a store.
  ],
  [
    "classroom-block",
    "Classroom Block (school)",
    "Public buildings",
    // Blurb: A single-storey school block: three 60 m² classrooms on a 2 m corridor, with lobby, staff prep, pupil WCs and an accessible WC.
  ],
  [
    "gallery-l",
    "Gallery L (polygons)",
    "Geometry & experiments",
    // Blurb: A floor whose spaces are not rectangles: an L-shaped gallery whose area is its exact ring area, not its box.
  ],
  [
    "hexagon-pavilion",
    "Hexagon Pavilion",
    "Geometry & experiments",
    // Blurb: A hexagonal pavilion: six trapezoidal galleries ringing a circular rotunda, with nothing rectangular anywhere.
  ],
  [
    "terrace-row",
    "Terrace Row (mirror)",
    "Geometry & experiments",
    // Blurb: A row of four terrace dwellings generated from one component, placed four times and mirrored in pairs.
  ],
  [
    "kit-of-parts",
    "Kit of Parts (components)",
    "Scripting & composition",
    // Blurb: A three-bedroom flat assembled from a library of parts: bathrooms, a kitchen and furniture sets written once as components.
  ],
  [
    "row-houses",
    "Row Houses (adjustable)",
    "Scripting & composition",
    // Blurb: A terrace of two-storey houses written once and placed along the street: change one of three numbers and every house follows.
  ],
  [
    "relational",
    "Relational (right-of)",
    "Scripting & composition",
    // Blurb: Rooms positioned relative to one another with right-of, below and align; the walls and doors are derived from the rooms, so they reflow with them.
  ],
  [
    "parametric",
    "Parametric (for loop)",
    "Scripting & composition",
    // Blurb: A row of studio units generated by a for loop over a range: change one constant and the whole row regenerates.
  ],
  [
    "knob-flat",
    "Resizable Flat (adjustable)",
    "Scripting & composition",
    // Blurb: A one-bedroom flat sized by three numbers at its top: change one and the walls, doors, fixtures and dimensions follow.
  ],
  [
    "accessible",
    "Accessible (accTitle)",
    "Scripting & composition",
    // Blurb: A two-room plan carrying accTitle and accDescr, the keywords that supply the accessible SVG title and description.
  ],
  [
    "drafting-sheets",
    "Drafting Sheets (A3 sheet)",
    "Style",
    // Blurb: A three-bedroom bungalow issued as a full A3 sheet with its title block, notes and schedules: the plan the theme variants restyle.
  ],
  [
    "themed",
    "Themed (brick)",
    "Style",
    // Blurb: A two-room plan with a brick exterior and a blueprint render theme, showing how a theme restyles the drawing.
  ],
  [
    "materials",
    "Materials (hatches)",
    "Style",
    // Blurb: A maker-space whose four walls each carry a different material: the hatch inside a wall is the specification.
  ],
] as const;

/**
 * The showcase sources and large top-level plans, each a chunk of its own that the
 * first pick of its plan loads ({@link exampleSource}), never this module: the example sources
 * ride the first use's path (actions.ts imports this module), whose budget
 * (`e2e/startup-chunks.baseline.json`, firstUsePathBudget) has room for none of them, and a
 * visit that never opens one should not pay for it.
 *
 * Every `examples/showcase/*.arch`, read from the directory (Vite's `import.meta.glob`, one lazy
 * chunk per file), never a hand list. `lib/` is not matched: its modules are no plans, and the
 * library modules a plan imports load with it (libs.ts, card SR8.2). Nor is an import-free twin
 * (`<name>.inline.arch`, example-rows.mjs `TWIN_SUFFIX`): the playground compiles a plan's own file,
 * `import`s and all, against the bundled library (`kit-of-parts.arch`, card SR8.2); the twin is
 * for the hosts that have no World (the docs site, example-rows.mjs `standaloneFile`).
 */
const SHOWCASE_FILES = import.meta.glob<string>(
  ["../../examples/showcase/*.arch", "!../../examples/showcase/*.inline.arch"],
  { query: "?raw", import: "default" },
);

/** Basename -> its source loader: the plan's own file, as the static pages publish it (gen-static.mjs). */
const LAZY_SOURCES: Partial<Record<string, () => Promise<string>>> = {
  ...LARGE_EXAMPLES,
  ...Object.fromEntries(
    Object.entries(SHOWCASE_FILES).map(([path, load]) => [
      path.slice(path.lastIndexOf("/") + 1, -".arch".length),
      load,
    ]),
  ),
};

/**
 * The bundled library modules for compiling a source that may `import` (libs.ts, card SR8.2):
 * main.ts hands it to the compile client, which loads them before such a render.
 */
export { libFilesFor } from "./libs.js";
/** A shared plan is compared with these sources, so its notice's words load with them. */
export { SHARED_PLAN_NOTICE } from "./share-attribution.js";
/** Whether a link's source (null for none) is neither one of these nor one of `samples`, so that the page says so. */
export const isThirdParty = (source: string | null, samples: readonly { source: string }[]): boolean =>
  shouldShowSharedNotice(source, [...Object.values(EXAMPLES), ...samples.map((s) => s.source)]);
export { toolsFor, toolsLeft, warmTools } from "./tools-page.js";
/** What main.ts's compile client loads before a render that needs it (`createCompileClient`). */
export const CLIENT_LOADS = {
  filesFor: libFilesFor,
  openingsReady,
  toolsFor,
  toolsLeft,
  siteKeepsFor: siteKeepsUrlFor,
};

/** The deferred sources loaded so far, by basename: an unedited one is then an example word for word. */
const LOADED: Record<string, string> = {};

/**
 * Basename → the example's source text. Separate from the table because Vite needs
 * the `?raw` specifiers above to be literal imports, and a table of inline
 * template literals would be exactly the hand-copied duplication this file exists
 * to avoid.
 */
const SOURCES: Record<string, string> = {
  "hillside-villa": hillsideVilla,
  "one-room": oneRoom,
  "laneway-house": lanewayHouse,
  "garden-loft": gardenLoft,
  "tiny-house": tinyHouse,
  studio,
  "two-bed": twoBed,
  attached,
  bungalow,
  "courtyard-family": courtyardFamily,
  townhouse,
  "two-storey": twoStorey,
  "furnished-flat": furnishedFlat,
  "sheet-notes": sheetNotes,
  remodel,
  "turning-stair": turningStair,
  museum,
  "transit-hall": transitHall,
  clinic,
  "practice-office": practiceOffice,
  "corner-cafe": cornerCafe,
  "classroom-block": classroomBlock,
  "gallery-l": galleryL,
  "hexagon-pavilion": hexagonPavilion,
  "terrace-row": terraceRow,
  relational,
  parametric,
  "knob-flat": knobFlat,
  accessible,
  themed,
  materials,
};

/** One group of the plan gallery: a heading plus its ordered presets (`name`: the `examples/` basename). */
export interface ExampleGroup {
  group: string;
  items: readonly { label: string; name: string; source: string }[];
}

/**
 * The presets, in menu order — DERIVED from `EXAMPLE_ROWS`, bucketed by the third
 * column in first-appearance order, so the table alone decides both orders and the
 * menu cannot disagree with what the static pages publish.
 */
export const EXAMPLE_GROUPS: readonly ExampleGroup[] = (() => {
  const groups: ExampleGroup[] = [];
  const byName = new Map<string, { group: string; items: { label: string; name: string; source: string }[] }>();
  for (const [name, label, group] of EXAMPLE_ROWS) {
    let bucket = byName.get(group);
    if (!bucket) {
      bucket = { group, items: [] };
      byName.set(group, bucket);
      groups.push(bucket);
    }
    bucket.items.push({ label, name, source: SOURCES[name] ?? "" });
  }
  return groups;
})();

/**
 * Flat label → source map (insertion order = gallery order), for lookup by a card's label. Only
 * the presets whose source is in this module: other plans load on request
 * ({@link exampleSource}), and an empty string here would open an empty plan in its place.
 */
export const EXAMPLES: Record<string, string> = Object.fromEntries(
  EXAMPLE_GROUPS.flatMap((g) => g.items.filter((i) => SOURCES[i.name] !== undefined).map((i) => [i.label, i.source])),
);

/** Cache successful downloads only. A later pick can retry a failed load. */
async function loadExample(name: string): Promise<string | undefined> {
  const load = LAZY_SOURCES[name];
  if (!load) return undefined;
  LOADED[name] ??= await load();
  return LOADED[name];
}

/** The `examples/` basename whose source is exactly `src`, if `src` is an unedited preset. */
export function exampleNameFor(src: string): string | undefined {
  // The editor holds `\n` line ends whatever the checkout's were, so compare on those.
  const want = lfSource(src);
  for (const [name] of EXAMPLE_ROWS) {
    // A deferred plan not loaded yet has no text to match, so it matches nothing (not even "").
    const known = SOURCES[name] ?? LOADED[name];
    if (known !== undefined && lfSource(known) === want) return name;
  }
  return undefined;
}

/** The picker label of the preset named `name` (its `examples/` basename), if there is one. */
export function exampleLabelForName(name: string | undefined): string | undefined {
  return name === undefined ? undefined : EXAMPLE_ROWS.find(([n]) => n === name)?.[1];
}

type Fingerprints = Readonly<Record<string, string>> | undefined;

/** Links and drafts can name any deferred example. A paste, restored snapshot or
 * undo must still recognise the two homes that used to ship as text, even before
 * the first gallery pick. Other deferred plans keep their loaded-only edit match.
 * First-edit events recognise all fingerprints but used only bundled text without them. */
export async function exampleNameForText(
  src: string,
  builtIns: Fingerprints,
  origin: "visit" | "edit" | "event",
): Promise<string | undefined> {
  const known = exampleNameFor(src);
  if (known !== undefined) return known;
  if (builtIns) {
    try {
      const name = builtInNameFor(await sourceDigest(src), builtIns);
      return name && origin === "edit" && !Object.hasOwn(LARGE_HOMES, name) ? undefined : name;
    } catch {
      // Web Crypto may be unavailable on an insecure origin.
    }
  }
  // Compare the original texts independently. A failed download cannot hide another match.
  const candidates = origin === "visit" ? LARGE_EXAMPLES : LARGE_HOMES;
  await Promise.allSettled(Object.keys(candidates).map(loadExample));
  return exampleNameFor(src);
}

/** Warm a recognised visit in the background so an edit back to it names it again. */
export async function builtInLabelFor(src: string, builtIns: Fingerprints): Promise<string | undefined> {
  const name = await exampleNameForText(src, builtIns, "visit");
  const label = exampleLabelForName(name);
  if (name && label && !SOURCES[name]) void loadExample(name).catch(() => undefined);
  return label;
}

/**
 * The source of the preset labelled `label`: at once for an eager example ({@link EXAMPLES}),
 * on its first request for a deferred plan ({@link LAZY_SOURCES}); undefined for no example.
 */
export async function exampleSource(label: string): Promise<string | undefined> {
  const name = EXAMPLE_ROWS.find(([, l]) => l === label)?.[0];
  if (name === undefined) return undefined;
  return SOURCES[name] ?? loadExample(name);
}

/**
 * The row a first, unshared, unsaved visit opens, by name (cards RM9.232, RM9.875): a small plan of
 * four rooms whose three `let`s are knobs, so it can be changed at once without opening Source, not
 * the showcase's first row. A literal on one line, because
 * gen-static and the e2e read it from this file's text (scripts/example-rows.mjs
 * `parseDefaultExampleRow`): the built-in drawing is this plan's.
 */
const DEFAULT_EXAMPLE_NAME = "knob-flat";

/** The preset a first, unshared, unsaved visit loads: the label of the row {@link DEFAULT_EXAMPLE_NAME} names. */
export const DEFAULT_EXAMPLE: string = EXAMPLE_ROWS.find(([name]) => name === DEFAULT_EXAMPLE_NAME)![1];

// Dev-time integrity checks. A duplicate label would silently shadow a preset in
// EXAMPLES (and make a gallery card's label ambiguous), and a row whose basename has
// no `?raw` import above would boot that preset empty — both are typos a build
// cannot see. Stripped from the production bundle by Vite's `import.meta.env.DEV`.
if (import.meta.env.DEV) {
  const labels = EXAMPLE_ROWS.map(([, label]) => label);
  const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
  if (dupes.length > 0) throw new Error(`playground examples: duplicate label(s): ${dupes.join(", ")}`);
  const missing = EXAMPLE_ROWS.filter(([name]) => !SOURCES[name] && !LAZY_SOURCES[name]).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`playground examples: row(s) with no source import: ${missing.join(", ")}`);
  }
}
