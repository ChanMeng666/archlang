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
 * is the vocabulary table plus the dispatch. The drawing, names and order of every
 * category are checked against the pinned catalogue in test/glyph-dispatch-table.test.ts.
 *
 * Symbols are drawn with their "back" (the side placed against a wall) along the top edge of
 * the footprint, which matches the standard library sizes in `examples/lib/fixtures.arch`.
 * Pure and deterministic (no clock, no randomness).
 *
 * Dispatch and its projection `FIXTURE_FAMILIES`; `glyph-lib.ts` holds the shared drawing
 * helpers, `glyphs-*.ts` the art by domain and `fixtures-catalog.ts` the semantics.
 */

import type { DrawingFacts } from "../fixture-dimensions.js";
import { FIXTURE_DRAWING } from "../grammar/fixture-drawing.js";
import type { SceneNode } from "../scene.js";
import type { RenderSizes } from "../scene.js";
import type { Theme } from "../theme.js";
import { DEFAULT_THEME } from "../theme.js";
import type { GlyphCtx, Rect } from "./glyph-lib.js";
import { glyphCtx } from "./glyph-lib.js";
import {
  drawBasin,
  drawBathtub,
  drawBidet,
  drawMirror,
  drawShower,
  drawSquatWc,
  drawTowelRail,
  drawUrinal,
  drawWc,
} from "./glyphs-bath.js";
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
  drawOfficeChair,
  drawPlant,
  drawPoolTable,
  drawPottedTree,
  drawPrinter,
  drawReceptionDesk,
  drawServerRack,
  drawSunLounger,
  drawTreadmill,
  drawWhiteboard,
  drawWorkstation,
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
// Kitchen also imports the footprint catalogue. Keep it beside the family vocabulary
// so the compiler bundle can share the spellings of categories and aliases.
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
} from "./glyphs-kitchen.js";
import type { FIXTURE_MATERIALS } from "./fixture-families.js";

export type { Rect } from "./glyph-lib.js";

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

const M = (primary: FixtureMaterial, secondary?: FixtureMaterial): FamilyMaterials =>
  Object.freeze(secondary === undefined ? { primary } : { primary, secondary });

/** `cabinet` is the part of `r` with cabinets under it, where that is not all of it (a seated `island`). */
type DrawFn = (r: Rect, g: GlyphCtx, cabinet?: Rect) => SceneNode[];

/** Each row gives the drawer, materials and aliases of one canonical family.
 * Append new rows at the end. Their order is the legend order. */
const DRAW_BY_FAMILY = {
  // ---- bath ----
  wc: [drawWc, M("ceramic"), "toilet"],
  basin: [drawBasin, M("ceramic"), "lavatory"],
  shower: [drawShower, M("ceramic", "glass")],
  bathtub: [drawBathtub, M("ceramic"), "tub", "bath"],
  // ---- kitchen ----
  kitchen_sink: [drawKitchenSink, M("stone", "metal"), "sink"],
  counter: [drawCounter, M("stone"), "worktop"],
  stove: [drawStove, M("appliance"), "hob", "cooktop"],
  fridge: [drawFridge, M("appliance"), "refrigerator"],
  // ---- bedroom ----
  bed: [drawBed, M("linen")],
  double_bed: [drawDoubleBed, M("linen")],
  nightstand: [drawNightstand, M("wood"), "bedside_table"],
  wardrobe: [drawWardrobe, M("wood"), "robe", "closet"],
  // ---- living ----
  sofa: [drawSofa, M("fabric", "cushion"), "couch"],
  armchair: [drawArmchair, M("fabric", "cushion")],
  coffee_table: [drawCoffeeTable, M("wood", "glass")],
  tv_unit: [drawTvUnit, M("wood_dark")],
  // ---- dining & seating ----
  table: [drawTable, M("wood")],
  dining_table: [drawDiningTable, M("wood")],
  chair: [drawChair, M("wood")],
  stool: [drawStool, M("wood", "cushion"), "barstool"],
  bench: [drawBench, M("wood")],
  // ---- office ----
  desk: [drawDesk, M("wood")],
  office_chair: [drawOfficeChair, M("fabric", "cushion")],
  bookshelf: [drawBookshelf, M("wood"), "bookcase", "shelf"],
  // ---- kitchen appliances & utility ----
  oven: [drawOven, M("appliance", "glass")],
  dishwasher: [drawDishwasher, M("appliance")],
  island: [drawIsland, M("stone")],
  upper_cabinet: [drawUpperCabinet, M("paint"), "wall_cabinet"],
  washer: [drawWasher, M("appliance", "glass"), "washing_machine"],
  dryer: [drawDryer, M("appliance")],
  // ---- misc ----
  plant: [drawPlant, M("foliage"), "planter"],
  car: [drawCar, M("paint", "glass")],
  // ---- the second furniture tranche ----
  rug: [drawRug, M("wool"), "carpet"],
  sofa_l: [drawSofaL, M("fabric", "cushion"), "corner_sofa"],
  piano: [drawPiano, M("wood_dark"), "grand_piano"],
  sun_lounger: [drawSunLounger, M("wood", "cushion"), "lounger"],
  // ---- the outdoor tranche ----
  tree: [drawTree, M("foliage"), "deciduous_tree"],
  conifer: [drawConifer, M("foliage"), "pine"],
  shrub: [drawShrub, M("foliage"), "bush"],
  hedge: [drawHedge, M("foliage")],
  bbq: [drawBbq, M("metal"), "grill", "barbecue"],
  outdoor_table: [drawOutdoorTable, M("wood"), "patio_table"],
  outdoor_chair: [drawOutdoorChair, M("wood", "cushion"), "patio_chair"],
  umbrella: [drawUmbrella, M("fabric"), "parasol"],
  bicycle: [drawBicycle, M("metal", "rubber"), "bike"],
  motorcycle: [drawMotorcycle, M("metal", "rubber")],
  hot_tub: [drawHotTub, M("wood", "water"), "spa"],
  swing: [drawSwing, M("wood"), "swing_set"],
  trampoline: [drawTrampoline, M("metal", "rubber")],
  bin: [drawBin, M("paint"), "wheelie_bin"],
  mailbox: [drawMailbox, M("metal"), "letterbox"],
  ev_charger: [drawEvCharger, M("appliance", "screen")],
  pergola: [drawPergola, M("wood")],
  sandpit: [drawSandpit, M("wood", "soil"), "sandbox"],
  fire_pit: [drawFirePit, M("stone")],
  shed: [drawShed, M("wood"), "garden_shed"],
  clothesline: [drawClothesline, M("metal"), "washing_line"],
  // ── kitchen & bath ──
  bidet: [drawBidet, M("ceramic")],
  urinal: [drawUrinal, M("ceramic")],
  laundry_sink: [drawLaundrySink, M("ceramic"), "laundry_tub"],
  water_heater: [drawWaterHeater, M("metal"), "boiler"],
  mirror: [drawMirror, M("glass")],
  range_hood: [drawRangeHood, M("metal")],
  microwave: [drawMicrowave, M("appliance", "glass")],
  bar_counter: [drawBarCounter, M("stone", "cushion")],
  // ── living, bedroom, office ──
  bunk_bed: [drawBunkBed, M("wood", "linen")],
  crib: [drawCrib, M("wood", "linen"), "cot"],
  dresser: [drawDresser, M("wood"), "chest_of_drawers"],
  vanity: [drawVanity, M("wood", "cushion"), "dressing_table"],
  fireplace: [drawFireplace, M("stone")],
  radiator: [drawRadiator, M("metal")],
  sideboard: [drawSideboard, M("wood"), "buffet"],
  loveseat: [drawLoveseat, M("fabric", "cushion"), "sofa_2"],
  chaise: [drawChaise, M("fabric", "cushion")],
  tv: [drawTv, M("screen")],
  coat_rack: [drawCoatRack, M("wood")],
  shoe_cabinet: [drawShoeCabinet, M("wood")],
  meeting_table: [drawMeetingTable, M("wood")],
  reception_desk: [drawReceptionDesk, M("wood")],
  filing_cabinet: [drawFilingCabinet, M("metal")],
  locker: [drawLocker, M("metal")],
  pool_table: [drawPoolTable, M("wood_dark", "fabric")],
  treadmill: [drawTreadmill, M("appliance", "rubber")],
  // ── the visual-assets tranche (V8) ──
  floor_lamp: [drawFloorLamp, M("fabric", "metal")],
  side_table: [drawSideTable, M("wood"), "end_table"],
  console_table: [drawConsoleTable, M("wood")],
  ottoman: [drawOttoman, M("fabric", "cushion"), "pouf", "footstool"],
  bean_bag: [drawBeanBag, M("fabric", "cushion")],
  pantry: [drawPantry, M("paint"), "tall_cabinet", "larder"],
  towel_rail: [drawTowelRail, M("metal"), "towel_radiator"],
  palm: [drawPalm, M("foliage", "bark"), "palm_tree"],
  flower_bed: [drawFlowerBed, M("soil", "foliage"), "planting_bed"],
  boulder: [drawBoulder, M("stone"), "rock"],
  picnic_table: [drawPicnicTable, M("wood")],
  slide: [drawSlide, M("paint", "metal"), "playground_slide"],
  bollard: [drawBollard, M("metal")],
  bike_rack: [drawBikeRack, M("metal"), "cycle_stand"],
  raised_bed: [drawRaisedBed, M("wood", "foliage"), "vegetable_bed"],
  whiteboard: [drawWhiteboard, M("paint", "metal")],
  printer: [drawPrinter, M("appliance", "screen"), "copier"],
  // No bare aliases: `rack` is ambiguous, `freezer` may be upright, `gate` belongs to fences and `screen` names a material.
  server_rack: [drawServerRack, M("metal")],
  hospital_bed: [drawHospitalBed, M("metal", "linen")],
  workstation: [drawWorkstation, M("wood", "fabric"), "desk_pod"],
  // ── the new-families batch (RM8.9) ──
  wall_ac: [drawWallAc, M("appliance"), "split_ac", "air_conditioner", "ac_indoor"],
  condenser: [drawCondenser, M("appliance", "metal"), "ac_outdoor", "outdoor_unit", "heat_pump"],
  chest_freezer: [drawChestFreezer, M("appliance")],
  wine_fridge: [drawWineFridge, M("appliance", "glass"), "wine_cooler"],
  display_cabinet: [drawDisplayCabinet, M("wood", "glass"), "vitrine", "curio_cabinet"],
  folding_screen: [drawFoldingScreen, M("wood", "fabric"), "room_divider", "privacy_screen"],
  daybed: [drawDaybed, M("fabric", "cushion"), "day_bed"],
  pool: [drawPool, M("stone", "water"), "swimming_pool", "plunge_pool"],
  garden_gate: [drawGardenGate, M("wood"), "yard_gate"],
  gazebo: [drawGazebo, M("wood"), "pavilion", "garden_pavilion"],
  greenhouse: [drawGreenhouse, M("metal", "glass"), "glasshouse"],
  wall_art: [drawWallArt, M("wood", "paint"), "artwork", "painting", "picture"],
  climber: [drawClimber, M("foliage", "wood"), "climbing_plant"],
  bamboo: [drawBamboo, M("foliage")],
  potted_tree: [drawPottedTree, M("foliage", "ceramic"), "indoor_tree"],
  stepping_stones: [drawSteppingStones, M("stone")],
  // ── regional fixtures (RM9.1031) ──
  squat_wc: [drawSquatWc, M("ceramic"), "squat_toilet"],
} as const satisfies Record<string, readonly [DrawFn, FamilyMaterials, ...string[]]>;

export type CanonicalFamily = keyof typeof DRAW_BY_FAMILY;

// Build the lookups in legend order without temporary key/value pairs for every word.
const families: [CanonicalFamily, ...string[]][] = [];
const familyOf = new Map<string, CanonicalFamily>();
const drawingByFamily: Record<string, DrawingFacts> = {};
const familyMaterials: Record<string, FamilyMaterials> = Object.create(null);
for (const family of Object.keys(DRAW_BY_FAMILY) as CanonicalFamily[]) {
  const [, materials, ...aliases] = DRAW_BY_FAMILY[family];
  const words: [CanonicalFamily, ...string[]] = [family, ...aliases];
  // The generator and grammar drift test pin one row per family in this order.
  drawingByFamily[family] = FIXTURE_DRAWING[families.length]!;
  families.push(words);
  familyMaterials[family] = materials;
  for (const word of words) familyOf.set(word, family);
}

/**
 * One fixture family holds a canonical name followed by its aliases. The words share
 * a drawer and materials. Each word has its own row in the fixture catalogue.
 *
 * Declaration ORDER is meaningful: {@link FIXTURE_CATEGORIES} is this table flattened, and
 * the legend prints its fixture rows in that order (a stable reference list, not source
 * order). **Append new families at the END** — inserting one in the middle re-orders the
 * legend of every plan that draws one.
 */
export const FIXTURE_FAMILIES: readonly (readonly [CanonicalFamily, ...string[]])[] = families;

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
export const FIXTURE_CATEGORIES: readonly string[] = FIXTURE_FAMILIES.flat();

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
export const FAMILY_OF: ReadonlyMap<string, CanonicalFamily> = familyOf;

/** Match the catalogue's lookup for unknown names, including inherited object keys. */
export const drawingSpec = (category: string): DrawingFacts | null =>
  drawingByFamily[FAMILY_OF.get(category) ?? category] ?? null;
export const defaultFootprint = (category: string) => drawingSpec(category)?.footprint ?? null;
export const orientationMatters = (category: string): boolean => drawingSpec(category)?.oriented === true;
export const isUnderlay = (category: string): boolean => drawingSpec(category)?.underlay === true;

/**
 * Every canonical family's material (visual-assets V-D2): a property of the FAMILY, never read
 * from a `label`, never a language keyword. An alias resolves through its family
 * (`familyMaterials`). Exported so the 3D package reads this table instead of retyping it.
 * `test/rendered-theme.test.ts` checks the keys against the handedness baseline. Frozen, on a
 * null prototype, so a consumer can neither edit it nor read an inherited key off it.
 */
export const FIXTURE_FAMILY_MATERIALS: Readonly<Record<string, FamilyMaterials>> = Object.freeze(familyMaterials);

/**
 * Scene primitives drawing a plan symbol for fixture `category` inside footprint `r`, or
 * `null` if the category has no special symbol (the caller draws a labelled rectangle).
 * `cabinet` is a seated island's (`symbolCabinet`, `./seating.js`).
 */
export function fixtureGlyph(
  category: string,
  r: Rect,
  theme: Theme,
  sizes: RenderSizes,
  cabinet?: Rect,
): SceneNode[] | null {
  const family = FAMILY_OF.get(category);
  if (family === undefined) return null;
  const [draw, materials]: readonly [DrawFn, FamilyMaterials, ...string[]] = DRAW_BY_FAMILY[family];
  return draw(r, glyphCtx(theme, sizes, materials), cabinet);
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
