/**
 * The worktop (mm) a cook lands a pan on beside a cooking surface: 12 in (305 mm), the lesser of
 * the two landing figures of the NKBA Kitchen Planning Guidelines, guideline 17 (12 in one side, 15 in
 * the other). Single source of truth: the lint ruleset's `hobLandingMm` default *is* this constant
 * (`W_HOB_FRIDGE_GAP`), and the island symbol sets its hob plate this far from the island's end
 * where the island is long enough (`hobEndGap`, `elements/glyphs-kitchen.ts`), so the two figures cannot
 * drift apart. Less can be left where `seating` moves the plate onto the cabinets (`ontoCabinet`).
 */
export const HOB_LANDING_MM = 305;

/** Only facts needed to size, turn or layer a fixture drawing. */
export interface DrawingFacts {
  footprint?: { along: number; depth: number };
  symmetric?: true;
  oriented?: true;
  underlay?: true;
  overhead?: true;
  open?: true;
}
