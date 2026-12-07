/**
 * The fixture vocabulary and the dispatch to each category's drawn plan symbol.
 *
 * Furniture renders as a labelled rectangle, which reads as an empty box for a WC or a
 * shower. {@link fixtureGlyph} returns a small set of Scene primitives drawing a
 * recognizable plan symbol for known fixture categories, in the same drawing vocabulary as
 * the door arcs and window panes. `furniture.render()` calls this first and falls back to the
 * plain rectangle when it returns `null` — so a category with no symbol yet costs nothing and
 * changes no output.
 *
 * The symbols themselves live in the `glyphs-*.ts` domain modules beside this one; this file
 * is the vocabulary table plus the dispatch. Keeping the dispatch HERE is load-bearing:
 * `test/cli-manifest.test.ts` scrapes the `case "…"` labels out of this very file and
 * set-equates them with {@link FIXTURE_CATEGORIES}, which is what stops a category from being
 * advertised by `arch manifest` and then not drawn (or drawn and not advertised).
 *
 * Symbols are drawn with their "back" (the side placed against a wall) along the top edge of
 * the footprint, which matches the standard library sizes in `examples/lib/fixtures.arch`.
 * Pure and deterministic (no clock, no randomness).
 *
 * Dispatch, plus the single-source `FIXTURE_FAMILIES`; `glyph-lib.ts` holds the shared drawing
 * helpers, `glyphs-*.ts` the art by domain and `fixtures-catalog.ts` the semantics.
 */

import type { SceneNode } from "../scene.js";
import type { RenderSizes } from "../scene.js";
import type { Theme } from "../theme.js";
import { DEFAULT_THEME } from "../theme.js";
import type { GlyphCtx, Rect, SeatMark } from "./glyph-lib.js";
import { chairSeat, glyphCtx } from "./glyph-lib.js";
import {
  drawBasin,
  drawBathtub,
  drawBidet,
  drawMirror,
  drawShower,
  drawTowelRail,
  drawUrinal,
  drawWc,
} from "./glyphs-bath.js";
import {
  drawBarCounter,
  drawChestFreezer,
  drawCondenser,
  drawCounter,
  drawDishwasher,
  drawDryer,
  drawFridge,
  drawIsland,
  drawKitchenSink,
  drawLaundrySink,
  drawMicrowave,
  drawOven,
  drawPantry,
  drawRangeHood,
  drawStove,
  drawUpperCabinet,
  drawWallAc,
  drawWasher,
  drawWaterHeater,
  drawWineFridge,
  islandFitting,
  islandHobPlate,
  barStools,
} from "./glyphs-kitchen.js";
import {
  drawBed,
  drawBunkBed,
  drawCrib,
  drawDoubleBed,
  drawDresser,
  drawHospitalBed,
  drawNightstand,
  drawVanity,
  drawWardrobe,
} from "./glyphs-bedroom.js";
import {
  drawArmchair,
  drawBeanBag,
  drawBench,
  drawChair,
  drawChaise,
  drawCoatRack,
  drawCoffeeTable,
  drawConsoleTable,
  drawDaybed,
  drawDiningTable,
  diningChairs,
  drawDisplayCabinet,
  drawFireplace,
  drawFloorLamp,
  drawFoldingScreen,
  drawLoveseat,
  drawOttoman,
  drawPiano,
  drawRadiator,
  drawRug,
  drawShoeCabinet,
  drawSideTable,
  drawSideboard,
  drawSofa,
  drawSofaL,
  drawStool,
  drawTable,
  drawTv,
  drawTvUnit,
  drawWallArt,
} from "./glyphs-living.js";
import {
  drawBookshelf,
  drawCar,
  drawDesk,
  drawFilingCabinet,
  drawLocker,
  drawMeetingTable,
  meetingChairs,
  drawOfficeChair,
  drawPlant,
  drawPoolTable,
  drawPottedTree,
  drawPrinter,
  drawReceptionDesk,
  receptionChair,
  drawServerRack,
  drawSunLounger,
  drawTreadmill,
  drawWhiteboard,
  drawWorkstation,
  workstationChairs,
} from "./glyphs-misc.js";
import {
  drawBamboo,
  drawBbq,
  drawBicycle,
  drawBikeRack,
  drawBin,
  drawBollard,
  drawBoulder,
  drawClimber,
  drawClothesline,
  drawConifer,
  drawEvCharger,
  drawFirePit,
  drawFlowerBed,
  drawGardenGate,
  drawGazebo,
  drawGreenhouse,
  drawHedge,
  drawHotTub,
  drawMailbox,
  drawMotorcycle,
  drawOutdoorChair,
  drawOutdoorTable,
  drawPalm,
  drawPergola,
  drawPicnicTable,
  drawPool,
  drawRaisedBed,
  drawSandpit,
  drawShed,
  drawShrub,
  drawSlide,
  drawSteppingStones,
  drawSwing,
  drawTrampoline,
  drawTree,
  drawUmbrella,
} from "./glyphs-outdoor.js";

export type { Rect } from "./glyph-lib.js";

/**
 * One fixture FAMILY: a canonical category name followed by its aliases. Aliases are
 * synonyms all the way down — they share a drawer in {@link DRAW_BY_FAMILY} and carry a duplicate catalog row,
 * the pattern `wc`/`toilet` has used since the first symbol shipped.
 *
 * Declaration ORDER is meaningful: {@link FIXTURE_CATEGORIES} is this table flattened, and
 * the legend prints its fixture rows in that order (a stable reference list, not source
 * order). **Append new families at the END** — inserting one in the middle re-orders the
 * legend of every plan that draws one.
 */
const FIXTURE_FAMILIES = [
  // ---- bath (glyphs-bath.ts) ----
  ["wc", "toilet"],
  ["basin", "lavatory"],
  ["shower"],
  ["bathtub", "tub", "bath"],
  // ---- kitchen (glyphs-kitchen.ts) ----
  ["kitchen_sink", "sink"],
  ["counter", "worktop"],
  ["stove", "hob", "cooktop"],
  ["fridge", "refrigerator"],
  // ---- bedroom (glyphs-bedroom.ts) ----
  ["bed"],
  ["double_bed"],
  ["nightstand", "bedside_table"],
  ["wardrobe", "robe", "closet"],
  // ---- living (glyphs-living.ts) ----
  ["sofa", "couch"],
  ["armchair"],
  ["coffee_table"],
  ["tv_unit"],
  // ---- dining & seating (glyphs-living.ts) ----
  ["table"],
  ["dining_table"],
  ["chair"],
  ["stool", "barstool"],
  ["bench"],
  // ---- office (glyphs-misc.ts) ----
  ["desk"],
  ["office_chair"],
  ["bookshelf", "bookcase", "shelf"],
  // ---- kitchen appliances & utility (glyphs-kitchen.ts) ----
  ["oven"],
  ["dishwasher"],
  ["island"],
  ["upper_cabinet", "wall_cabinet"],
  ["washer", "washing_machine"],
  ["dryer"],
  // ---- misc (glyphs-misc.ts) ----
  ["plant", "planter"],
  ["car"],
  // ---- the second furniture tranche (glyphs-living.ts, glyphs-misc.ts) ----
  // Appended, not slotted in beside their domain neighbours, because this table's order is
  // the LEGEND's order: inserting `rug` up beside `sofa` would re-order the legend of every
  // shipped plan that draws a sofa, for nothing.
  ["rug", "carpet"],
  ["sofa_l", "corner_sofa"],
  ["piano", "grand_piano"],
  ["sun_lounger", "lounger"],
  // ---- the outdoor tranche (glyphs-outdoor.ts) ----
  // Appended at the END for the reason stated above: this table's order IS the legend's
  // order. Twenty-one families that take the drawing off the building and onto the site —
  // planting, garden furniture, the things parked on a driveway, and the small standing
  // objects a survey records. None of them is `requiresWall`: that flag means services.
  ["tree", "deciduous_tree"],
  ["conifer", "pine"],
  ["shrub", "bush"],
  ["hedge"],
  ["bbq", "grill", "barbecue"],
  ["outdoor_table", "patio_table"],
  ["outdoor_chair", "patio_chair"],
  ["umbrella", "parasol"],
  ["bicycle", "bike"],
  ["motorcycle"],
  ["hot_tub", "spa"],
  ["swing", "swing_set"],
  ["trampoline"],
  ["bin", "wheelie_bin"],
  ["mailbox", "letterbox"],
  ["ev_charger"],
  ["pergola"],
  ["sandpit", "sandbox"],
  ["fire_pit"],
  ["shed", "garden_shed"],
  ["clothesline", "washing_line"],
  // ── kitchen & bath ──
  // Eight families that finish the two wet domains: the three sanitary fixtures a bathroom
  // or a WC block needs beside the four that shipped, the two services a utility room is
  // built around, and the three worktop pieces a kitchen has and the language had no word
  // for. Appended at the END, never slotted in beside their domain neighbours, because this
  // table's order IS the legend's order.
  ["bidet"],
  ["urinal"],
  ["laundry_sink", "laundry_tub"],
  ["water_heater", "boiler"],
  ["mirror"],
  ["range_hood"],
  ["microwave"],
  ["bar_counter"],
  // ── living, bedroom, office ──
  // Eighteen families appended, again at the END and again for the one reason this table has:
  // its order IS the legend's order, so slotting `dresser` in beside `wardrobe` would re-order
  // the legend of every shipped plan that draws a robe. Grouped bedroom, then living, then
  // office/commercial, which is the order the domain modules and the docs tables read in.
  ["bunk_bed"],
  ["crib", "cot"],
  ["dresser", "chest_of_drawers"],
  ["vanity", "dressing_table"],
  ["fireplace"],
  ["radiator"],
  ["sideboard", "buffet"],
  ["loveseat", "sofa_2"],
  ["chaise"],
  ["tv"],
  ["coat_rack"],
  ["shoe_cabinet"],
  ["meeting_table"],
  ["reception_desk"],
  ["filing_cabinet"],
  ["locker"],
  ["pool_table"],
  ["treadmill"],
  // ── the visual-assets tranche (V8) ──
  // Twenty families appended, at the END again, because this table's order IS the legend's
  // order. Living, kitchen, bath, outdoor (planting, then play and street furniture), office,
  // care — the order the domain modules hold them in. `rack` is deliberately not an alias of
  // `server_rack`: a coat rack, a bike rack and a wine rack are racks too, so the bare word names
  // no one piece.
  ["floor_lamp"],
  ["side_table", "end_table"],
  ["console_table"],
  ["ottoman", "pouf", "footstool"],
  ["bean_bag"],
  ["pantry", "tall_cabinet", "larder"],
  ["towel_rail", "towel_radiator"],
  ["palm", "palm_tree"],
  ["flower_bed", "planting_bed"],
  ["boulder", "rock"],
  ["picnic_table"],
  ["slide", "playground_slide"],
  ["bollard"],
  ["bike_rack", "cycle_stand"],
  ["raised_bed", "vegetable_bed"],
  ["whiteboard"],
  ["printer", "copier"],
  ["server_rack"],
  ["hospital_bed"],
  ["workstation", "desk_pod"],
  // ── the new-families batch (product-roadmap RM8.9) ──
  // Sixteen families appended, at the END again, because this table's order IS the legend's order:
  // the twelve of the card (cooling, cold storage and display, the living room, the garden), then
  // the four planting families of RM-D29. `freezer` is not an alias of `chest_freezer` (an upright
  // freezer looks like a fridge), nor `gate` of `garden_gate` (a gate in a fence line is a later
  // `fence` clause's word), nor `screen` of `folding_screen` (it is a material's name).
  ["wall_ac", "split_ac", "air_conditioner", "ac_indoor"],
  ["condenser", "ac_outdoor", "outdoor_unit", "heat_pump"],
  ["chest_freezer"],
  ["wine_fridge", "wine_cooler"],
  ["display_cabinet", "vitrine", "curio_cabinet"],
  ["folding_screen", "room_divider", "privacy_screen"],
  ["daybed", "day_bed"],
  ["pool", "swimming_pool", "plunge_pool"],
  ["garden_gate", "yard_gate"],
  ["gazebo", "pavilion", "garden_pavilion"],
  ["greenhouse", "glasshouse"],
  ["wall_art", "artwork", "painting", "picture"],
  ["climber", "climbing_plant"],
  ["bamboo"],
  ["potted_tree", "indoor_tree"],
  ["stepping_stones"],
] as const satisfies readonly (readonly [string, ...string[]])[];

/** The canonical name of a family: the first word of a {@link FIXTURE_FAMILIES} row. */
type CanonicalFamily = (typeof FIXTURE_FAMILIES)[number][0];

/**
 * The fixture categories the language knows (every alias of {@link FIXTURE_FAMILIES}). Exported
 * as the single source of truth so the CLI capability manifest (`arch manifest`) can
 * advertise them without re-listing; the `test/cli-manifest.test.ts` drift guard asserts they
 * match the family table and its drawers exactly.
 *
 * "Known" is not the same as "drawn": a family whose symbol is not written yet is still in
 * this list, because the catalog gives it a footprint, a wall requirement and lint
 * semantics — which is what `furniture bed …` needs to behave like a bed. Use
 * {@link hasFixtureGlyph} to ask the narrower question.
 */
export const FIXTURE_CATEGORIES: readonly string[] = FIXTURE_FAMILIES.flatMap((f) => [...f]);

/**
 * One name per family — the word to print when a document has to NAME the vocabulary rather
 * than accept it. Derived from {@link FIXTURE_FAMILIES}, never retyped: a hand-typed list
 * inside a generator is invisible to `check:drift`, which reproduces its own output, right
 * or wrong.
 */
export const CANONICAL_FIXTURES: readonly string[] = /* @__PURE__ */ FIXTURE_FAMILIES.map((f) => f[0]);

/**
 * Every catalogued word mapped to the canonical name of the family it belongs to (a canonical
 * name maps to itself). Derived from {@link FIXTURE_FAMILIES}, so an alias can never drift
 * away from the family whose symbol it draws.
 *
 * Exists because a consumer that has one WORD sometimes needs the family: the LSP category
 * completion tells an author that `tub` and `bath` are the same piece as `bathtub`, which is
 * a fact only this table holds — the catalog stores a duplicate row per alias and so cannot
 * say which of the three is the canonical one.
 */
const FAMILY_OF: ReadonlyMap<string, CanonicalFamily> = new Map<string, CanonicalFamily>(
  FIXTURE_FAMILIES.flatMap((f): [string, CanonicalFamily][] =>
    f.map((word): [string, CanonicalFamily] => [word, f[0]]),
  ),
);

/** The canonical name of `category`'s family, or `undefined` if it is not catalogued. */
export function canonicalFixture(category: string): string | undefined {
  return FAMILY_OF.get(category);
}

/**
 * The materials a fixture family can be made of: the closed vocabulary the `rendered` theme tints
 * by (`Theme.materialTints`) and `packages/archlang-3d` shades by. It is that package's material
 * slots (`MATERIAL_SLOTS` in `packages/archlang-3d/src/materials.ts`) without `body`, its untagged
 * default, so a family's material names the same thing in 2D and 3D (visual-assets V-D2);
 * `test/material-vocabulary.test.ts` holds the two lists equal.
 */
export const FIXTURE_MATERIALS = [
  "wood",
  "wood_dark",
  "fabric",
  "cushion",
  "linen",
  "wool",
  "ceramic",
  "stone",
  "metal",
  "glass",
  "appliance",
  "screen",
  "paint",
  "rubber",
  "foliage",
  "bark",
  "soil",
  "water",
] as const;

export type FixtureMaterial = (typeof FIXTURE_MATERIALS)[number];

/**
 * What a fixture family is made of: a PAIR of materials (one {@link FixtureMaterial} each).
 *
 * `primary` is the material of the symbol's body — the top a plan looks down on (a counter's
 * worktop, a bed's covers, a sofa's upholstery). `secondary`, where a family has one, is the
 * material of a second part (a sofa's cushions, a sink's bowl, a hot tub's water, a car's glass,
 * a bunk bed's mattress, a bicycle's tyres). The glyph decides which of its parts that is: most
 * fill their inner part with `GlyphCtx.basin`, which takes the secondary tint; a glyph whose
 * inner part is something else names it with `blank` or `fillFor`. A glyph reads both through its
 * `GlyphCtx`, never from here.
 */
export interface FamilyMaterials {
  readonly primary: FixtureMaterial;
  readonly secondary?: FixtureMaterial;
}

/** A frozen copy of `rows` on a null prototype: only its own keys read as entries. */
function frozenTable<T>(rows: Record<string, T>): Readonly<Record<string, T>> {
  return Object.freeze(Object.assign(Object.create(null) as Record<string, T>, rows));
}

const M = (primary: FixtureMaterial, secondary?: FixtureMaterial): FamilyMaterials =>
  Object.freeze(secondary === undefined ? { primary } : { primary, secondary });

/**
 * Every canonical family's material (visual-assets V-D2): a property of the FAMILY, never read
 * from a `label`, never a language keyword. An alias resolves through its family
 * ({@link familyMaterials}). Exported so the 3D package reads this table instead of retyping it;
 * `test/rendered-theme.test.ts` holds its keys equal to {@link CANONICAL_FIXTURES}. Frozen, on a
 * null prototype, so a consumer can neither edit it nor read an inherited key off it.
 */
export const FIXTURE_FAMILY_MATERIALS: Readonly<Record<string, FamilyMaterials>> = frozenTable({
  // ---- bath ----
  wc: M("ceramic"),
  basin: M("ceramic"),
  shower: M("ceramic", "glass"),
  bathtub: M("ceramic"),
  // ---- kitchen ----
  kitchen_sink: M("stone", "metal"),
  counter: M("stone"),
  stove: M("appliance"),
  fridge: M("appliance"),
  // ---- bedroom ----
  bed: M("linen"),
  double_bed: M("linen"),
  nightstand: M("wood"),
  wardrobe: M("wood"),
  // ---- living ----
  sofa: M("fabric", "cushion"),
  armchair: M("fabric", "cushion"),
  coffee_table: M("wood", "glass"),
  tv_unit: M("wood_dark"),
  // ---- dining & seating ----
  table: M("wood"),
  dining_table: M("wood"),
  chair: M("wood"),
  stool: M("wood", "cushion"),
  bench: M("wood"),
  // ---- office ----
  desk: M("wood"),
  office_chair: M("fabric", "cushion"),
  bookshelf: M("wood"),
  // ---- kitchen appliances & utility ----
  oven: M("appliance", "glass"),
  dishwasher: M("appliance"),
  island: M("stone"),
  upper_cabinet: M("paint"),
  washer: M("appliance", "glass"),
  dryer: M("appliance"),
  // ---- misc ----
  plant: M("foliage"),
  car: M("paint", "glass"),
  // ---- the second furniture tranche ----
  rug: M("wool"),
  sofa_l: M("fabric", "cushion"),
  piano: M("wood_dark"),
  sun_lounger: M("wood", "cushion"),
  // ---- the outdoor tranche ----
  tree: M("foliage"),
  conifer: M("foliage"),
  shrub: M("foliage"),
  hedge: M("foliage"),
  bbq: M("metal"),
  outdoor_table: M("wood"),
  outdoor_chair: M("wood", "cushion"),
  umbrella: M("fabric"),
  bicycle: M("metal", "rubber"),
  motorcycle: M("metal", "rubber"),
  hot_tub: M("wood", "water"),
  swing: M("wood"),
  trampoline: M("metal", "rubber"),
  bin: M("paint"),
  mailbox: M("metal"),
  ev_charger: M("appliance", "screen"),
  pergola: M("wood"),
  sandpit: M("wood", "soil"),
  fire_pit: M("stone"),
  shed: M("wood"),
  clothesline: M("metal"),
  // ── kitchen & bath ──
  bidet: M("ceramic"),
  urinal: M("ceramic"),
  laundry_sink: M("ceramic"),
  water_heater: M("metal"),
  mirror: M("glass"),
  range_hood: M("metal"),
  microwave: M("appliance", "glass"),
  bar_counter: M("stone", "cushion"),
  // ── living, bedroom, office ──
  bunk_bed: M("wood", "linen"),
  crib: M("wood", "linen"),
  dresser: M("wood"),
  vanity: M("wood", "cushion"),
  fireplace: M("stone"),
  radiator: M("metal"),
  sideboard: M("wood"),
  loveseat: M("fabric", "cushion"),
  chaise: M("fabric", "cushion"),
  tv: M("screen"),
  coat_rack: M("wood"),
  shoe_cabinet: M("wood"),
  meeting_table: M("wood"),
  reception_desk: M("wood"),
  filing_cabinet: M("metal"),
  locker: M("metal"),
  pool_table: M("wood_dark", "fabric"),
  treadmill: M("appliance", "rubber"),
  // ── the visual-assets tranche (V8) ──
  floor_lamp: M("fabric", "metal"),
  side_table: M("wood"),
  console_table: M("wood"),
  ottoman: M("fabric", "cushion"),
  bean_bag: M("fabric", "cushion"),
  pantry: M("paint"),
  towel_rail: M("metal"),
  palm: M("foliage", "bark"),
  flower_bed: M("soil", "foliage"),
  boulder: M("stone"),
  picnic_table: M("wood"),
  slide: M("paint", "metal"),
  bollard: M("metal"),
  bike_rack: M("metal"),
  raised_bed: M("wood", "foliage"),
  whiteboard: M("paint", "metal"),
  printer: M("appliance", "screen"),
  server_rack: M("metal"),
  hospital_bed: M("metal", "linen"),
  workstation: M("wood", "fabric"),
  // ── the new-families batch (RM8.9) ──
  wall_ac: M("appliance"),
  condenser: M("appliance", "metal"),
  chest_freezer: M("appliance"),
  wine_fridge: M("appliance", "glass"),
  display_cabinet: M("wood", "glass"),
  folding_screen: M("wood", "fabric"),
  daybed: M("fabric", "cushion"),
  pool: M("stone", "water"),
  garden_gate: M("wood"),
  gazebo: M("wood"),
  greenhouse: M("metal", "glass"),
  wall_art: M("wood", "paint"),
  climber: M("foliage", "wood"),
  bamboo: M("foliage"),
  potted_tree: M("foliage", "ceramic"),
  stepping_stones: M("stone"),
});

/** The materials of `category`'s family (an alias resolves through its family), or `undefined`
 *  for a word that is not catalogued. */
export function familyMaterials(category: string): FamilyMaterials | undefined {
  const family = FAMILY_OF.get(category);
  return family === undefined ? undefined : FIXTURE_FAMILY_MATERIALS[family];
}

/**
 * The drawer of each canonical family, in the order of {@link FIXTURE_FAMILIES}. Typed over
 * {@link CanonicalFamily}, so a family added to that table without a drawer here fails `tsc`;
 * an alias reaches its drawer through {@link FAMILY_OF}, never through a second list of names.
 */
/** The canonical families that have a drawer, for the guard that holds them equal to {@link CANONICAL_FIXTURES}. */
export function drawnFamilies(): readonly string[] {
  return Object.keys(DRAW_BY_FAMILY);
}

type DrawFn = (r: Rect, g: GlyphCtx) => SceneNode[];
const DRAW_BY_FAMILY: Readonly<Record<CanonicalFamily, DrawFn>> = {
  wc: drawWc,
  basin: drawBasin,
  shower: drawShower,
  bathtub: drawBathtub,
  kitchen_sink: drawKitchenSink,
  counter: drawCounter,
  stove: drawStove,
  fridge: drawFridge,
  bed: drawBed,
  double_bed: drawDoubleBed,
  nightstand: drawNightstand,
  wardrobe: drawWardrobe,
  sofa: drawSofa,
  armchair: drawArmchair,
  coffee_table: drawCoffeeTable,
  tv_unit: drawTvUnit,
  table: drawTable,
  dining_table: drawDiningTable,
  chair: drawChair,
  stool: drawStool,
  bench: drawBench,
  desk: drawDesk,
  office_chair: drawOfficeChair,
  bookshelf: drawBookshelf,
  oven: drawOven,
  dishwasher: drawDishwasher,
  island: drawIsland,
  upper_cabinet: drawUpperCabinet,
  washer: drawWasher,
  dryer: drawDryer,
  plant: drawPlant,
  car: drawCar,
  rug: drawRug,
  sofa_l: drawSofaL,
  piano: drawPiano,
  sun_lounger: drawSunLounger,
  tree: drawTree,
  conifer: drawConifer,
  shrub: drawShrub,
  hedge: drawHedge,
  bbq: drawBbq,
  outdoor_table: drawOutdoorTable,
  outdoor_chair: drawOutdoorChair,
  umbrella: drawUmbrella,
  bicycle: drawBicycle,
  motorcycle: drawMotorcycle,
  hot_tub: drawHotTub,
  swing: drawSwing,
  trampoline: drawTrampoline,
  bin: drawBin,
  mailbox: drawMailbox,
  ev_charger: drawEvCharger,
  pergola: drawPergola,
  sandpit: drawSandpit,
  fire_pit: drawFirePit,
  shed: drawShed,
  clothesline: drawClothesline,
  bidet: drawBidet,
  urinal: drawUrinal,
  laundry_sink: drawLaundrySink,
  water_heater: drawWaterHeater,
  mirror: drawMirror,
  range_hood: drawRangeHood,
  microwave: drawMicrowave,
  bar_counter: drawBarCounter,
  bunk_bed: drawBunkBed,
  crib: drawCrib,
  dresser: drawDresser,
  vanity: drawVanity,
  fireplace: drawFireplace,
  radiator: drawRadiator,
  sideboard: drawSideboard,
  loveseat: drawLoveseat,
  chaise: drawChaise,
  tv: drawTv,
  coat_rack: drawCoatRack,
  shoe_cabinet: drawShoeCabinet,
  meeting_table: drawMeetingTable,
  reception_desk: drawReceptionDesk,
  filing_cabinet: drawFilingCabinet,
  locker: drawLocker,
  pool_table: drawPoolTable,
  treadmill: drawTreadmill,
  floor_lamp: drawFloorLamp,
  side_table: drawSideTable,
  console_table: drawConsoleTable,
  ottoman: drawOttoman,
  bean_bag: drawBeanBag,
  pantry: drawPantry,
  towel_rail: drawTowelRail,
  palm: drawPalm,
  flower_bed: drawFlowerBed,
  boulder: drawBoulder,
  picnic_table: drawPicnicTable,
  slide: drawSlide,
  bollard: drawBollard,
  bike_rack: drawBikeRack,
  raised_bed: drawRaisedBed,
  whiteboard: drawWhiteboard,
  printer: drawPrinter,
  server_rack: drawServerRack,
  hospital_bed: drawHospitalBed,
  workstation: drawWorkstation,
  wall_ac: drawWallAc,
  condenser: drawCondenser,
  chest_freezer: drawChestFreezer,
  wine_fridge: drawWineFridge,
  display_cabinet: drawDisplayCabinet,
  folding_screen: drawFoldingScreen,
  daybed: drawDaybed,
  pool: drawPool,
  garden_gate: drawGardenGate,
  gazebo: drawGazebo,
  greenhouse: drawGreenhouse,
  wall_art: drawWallArt,
  climber: drawClimber,
  bamboo: drawBamboo,
  potted_tree: drawPottedTree,
  stepping_stones: drawSteppingStones,
};

/**
 * Scene primitives drawing a plan symbol for fixture `category` inside footprint `r`, or
 * `null` if the category has no special symbol (the caller draws a labelled rectangle).
 */
export function fixtureGlyph(category: string, r: Rect, theme: Theme, sizes: RenderSizes): SceneNode[] | null {
  const family = FAMILY_OF.get(category);
  if (family === undefined) return null;
  return DRAW_BY_FAMILY[family](r, glyphCtx(theme, sizes, FIXTURE_FAMILY_MATERIALS[family]));
}

/** A unit footprint and unit pen sizes — enough to ask a glyph whether it draws at all. */
const PROBE_RECT: Rect = { x: 0, y: 0, w: 1, h: 1 };
const PROBE_SIZES: RenderSizes = {
  refDim: 1,
  wallStroke: 1,
  thin: 1,
  roomFont: 1,
  areaFont: 1,
  dimFont: 1,
  furnFont: 1,
  margin: 1,
  hatchGap: 1,
};

/**
 * Does this category draw a dedicated plan symbol, as opposed to the labelled rectangle?
 *
 * Answered by **asking the glyph**, not by a flag beside it. The legend lists one row per
 * drawn symbol, so a flag would have to be flipped in a second place the day a symbol is
 * written — and forgetting would silently drop the row while the drawing changed. Calling the
 * dispatch on a unit rect makes the two impossible to disagree: fill in a stub and the legend
 * row appears with it. `fixtureGlyph` is pure, so this allocates a few points and nothing else.
 */
export function hasFixtureGlyph(category: string): boolean {
  return (fixtureGlyph(category, PROBE_RECT, DEFAULT_THEME, PROBE_SIZES)?.length ?? 0) > 0;
}

/**
 * The frame a piece's symbol is drawn in (`furniture.render`): `size`, its sides swapped under a
 * quarter-turn, before the turn is applied. A `place` turn or mirror carries it unchanged.
 */
export function symbolFrame(f: { size: { w: number; h: number }; rotate?: number }): { w: number; h: number } {
  const deg = f.rotate ?? 0;
  return deg === 90 || deg === 270 ? { w: f.size.h, h: f.size.w } : { w: f.size.w, h: f.size.h };
}

/**
 * The catalogue families whose fitting a family's symbol draws into itself, at a footprint of
 * `frame` ({@link symbolFrame}). An `island` draws a sink or a hob by its aspect, on the predicate
 * the drawing reads ({@link islandFitting}), so `W_ROOM_MISSING_DEFINING` credits that one.
 */
const DRAWN_FITTINGS: Partial<Record<CanonicalFamily, (frame: { w: number; h: number }) => readonly string[]>> = {
  island: (frame) => [islandFitting(frame)],
};

/** The fittings {@link DRAWN_FITTINGS} says `category`'s symbol draws at `frame`; none for any other. */
export function drawnFittings(category: string, frame: { w: number; h: number }): readonly string[] {
  const family = FAMILY_OF.get(category);
  return family === undefined ? [] : (DRAWN_FITTINGS[family]?.(frame) ?? []);
}

/**
 * The hob plate a family's symbol draws into itself inside footprint `r` (its drawn frame): an
 * `island`'s, by the function its drawer draws it by ({@link islandHobPlate}), `null` for a compact
 * island and for every other family. The kitchen rules read it as that piece's cooking surface (the
 * lint never runs a drawer: the `islandFitting` pattern).
 */
const HOB_PLATES: Partial<Record<CanonicalFamily, (r: Rect) => Rect | null>> = {
  island: islandHobPlate,
};

/** The hob plate {@link HOB_PLATES} says `category`'s symbol draws inside `r`; none for any other. */
export function familyHobPlate(category: string, r: Rect): Rect | null {
  const family = FAMILY_OF.get(category);
  return family === undefined ? null : (HOB_PLATES[family]?.(r) ?? null);
}

/**
 * The seat layout of each family whose symbol draws its own seats: the pure geometry function its
 * drawer places its chairs or stools by (`diningChairs`, `meetingChairs`, `workstationChairs`,
 * `receptionChair`, `barStools`), read here as {@link SeatMark}s. The drawer and the lint read the
 * one layout, and the lint never runs a drawer (the `islandFitting` pattern).
 */
const SEAT_LAYOUTS: Partial<Record<CanonicalFamily, (r: Rect) => readonly SeatMark[]>> = {
  dining_table: (r) => diningChairs(r).map(chairSeat),
  meeting_table: (r) => meetingChairs(r).map(chairSeat),
  workstation: (r) => workstationChairs(r).map(chairSeat),
  reception_desk: (r) => [chairSeat(receptionChair(r))],
  // A stool is sat at facing the top, its sitter's back to the front.
  bar_counter: (r) =>
    barStools(r).map((st) => ({
      rect: { x: st.c.x - st.r, y: st.c.y - st.r, w: 2 * st.r, h: 2 * st.r },
      back: "bottom",
    })),
};

/** The families whose symbol draws its own seats ({@link SEAT_LAYOUTS}), in the legend's order. */
export const seatDrawingFamilies = (): string[] => CANONICAL_FIXTURES.filter((f) => f in SEAT_LAYOUTS);

/**
 * The seats `category`'s symbol draws as part of itself inside footprint `r` (its drawn frame), from
 * its family's layout ({@link SEAT_LAYOUTS}); none for a symbol that draws none and for an
 * uncatalogued word.
 */
export function familySeats(category: string, r: Rect): readonly SeatMark[] {
  const family = FAMILY_OF.get(category);
  return family === undefined ? [] : (SEAT_LAYOUTS[family]?.(r) ?? []);
}
