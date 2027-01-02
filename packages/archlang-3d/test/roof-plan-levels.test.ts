/**
 * Levels a roof plan left out while the elevation of the same plan printed them (card RM9.967, from HUNT-62).
 * Every figure here is worked out by hand from the plan's own numbers, in the comment beside it.
 */
import { describe, expect, it } from "vitest";
import { drawView } from "../src/index.js";
import { readSheet, type SvgText } from "./drawing-oracle.js";

type Ask = Parameters<typeof drawView>[1];
function texts(src: string, ask: Ask = { kind: "roof-plan" }): SvgText[] {
  const v = drawView(src, ask);
  if (!v.ok) throw new Error(v.refusal.message);
  return readSheet(v.svg).texts;
}
/** The level figures on a sheet, a wall's with its id, sorted. */
const levels = (src: string, ask?: Ask): string[] =>
  texts(src, ask)
    .map((t) => t.text)
    .filter((t) => /^(?:\w+ )?[+±-]\d+[.,]\d{3}$/.test(t))
    .sort();
const omitted = (src: string): string[] => texts(src).flatMap((t) => (t.text.includes("Labels omitted") ? t.text : []));
const svg = (src: string): string => {
  const v = drawView(src, { kind: "roof-plan" });
  if (!v.ok) throw new Error(v.refusal.message);
  return v.svg;
};

describe("the high side of a mono-pitch roof written with `edges`", () => {
  const plan = (roof: string) => `plan "Mono" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  roof polygon (-100,-100) (6100,-100) (6100,4100) (-100,4100) ${roof}
}`;
  // Eaves at the storey's 3000. Up 4200 mm of slope: 3000 + 4200 × tan 10° = 3740.6. Up 6200 mm: 4093.2.
  it.each([
    ["down", "edges eave verge verge verge pitch 10", "+3.741"],
    ["up", "edges verge verge eave verge pitch 10", "+3.741"],
    ["right", "edges verge verge verge eave pitch 10", "+4.093"],
    ["left", "edges verge eave verge verge pitch 10", "+4.093"],
  ])("rising %s: the level is written, on the sheet `rise` draws", (rise, edges, high) => {
    expect(levels(plan(edges))).toEqual(["+3.000", high]);
    expect(svg(plan(edges))).toBe(svg(plan(`rise ${rise} pitch 10`)));
  });
  it("a gable's sloping verges get none", () => {
    // Ridge half way, 2100 mm up the slope: 3000 + 2100 × tan 10° = 3370.3.
    expect(levels(plan("edges eave verge eave verge pitch 10"))).toEqual(["+3.000", "+3.000", "+3.370"]);
  });
});
