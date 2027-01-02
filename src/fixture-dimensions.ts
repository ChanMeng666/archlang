/**
 * The worktop (mm) a cook lands a pan on beside a cooking surface: 12 in (305 mm), the lesser of
 * the two landing figures of the NKBA Kitchen Planning Guidelines, guideline 17 (12 in one side, 15 in
 * the other). Single source of truth: the lint ruleset's `hobLandingMm` default *is* this constant
 * (`W_HOB_FRIDGE_GAP`), and the island symbol keeps its hob plate at least this far from the
 * island's end (`drawIsland`, `elements/glyphs-kitchen.ts`), so what the drawing leaves and what lint
 * asks for cannot drift apart.
 */
export const HOB_LANDING_MM = 305;

/** Only facts needed to size, turn or layer a fixture drawing. */
export interface DrawingFacts {
  footprint?: { along: number; depth: number };
  symmetric?: true;
  oriented?: true;
  underlay?: true;
  overhead?: true;
}
