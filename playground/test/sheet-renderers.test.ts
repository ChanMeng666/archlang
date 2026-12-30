/** The embed's optional drawing code. The full package always has the same renderers. */
import { compile as full } from "archlang";
import { expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import {
  DRAWING_PENDING,
  keepMeasuresFor,
  keepMeasuresNow,
  needsSheetRenderers,
  sheetRenderersNow,
} from "../src/keep-measures-page.js";

const plan = (body: string) => `plan "K" {
  room id=a at (0,0) size 4000x3000 label "室内"
  ${body}
}`;

it("recognises the plan settings that can draw a table, even against a number", () => {
  for (const setting of [
    "schedule rooms",
    "schedule outdoor",
    "schedule fixtures",
    "schedule openings",
    "legend all",
    'notes "中文"',
  ]) {
    expect(needsSheetRenderers(setting)).toBe(true);
    expect(needsSheetRenderers("50" + setting)).toBe(true);
  }
  expect(needsSheetRenderers(plan(""))).toBe(false);
});

it("shares a single load and never caches a sheet missing a table or ground layer", async () => {
  const draw = (source: string) => compile(source, {}, undefined, undefined, keepMeasuresNow(), sheetRenderersNow());
  const indoor = plan("");
  expect(keepMeasuresFor(indoor)).toBeUndefined();
  expect(draw(indoor).svg).toContain("室内");
  for (const word of ["outdoor", "retaining", "fence", "import"]) expect(needsSheetRenderers(word)).toBe(true);

  const notes = plan('notes "Notes"');
  const lawn = plan("outdoor lawn at (4000,0) size 4000x3000");
  for (const source of [notes, lawn]) {
    let thrown: unknown;
    try {
      draw(source);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(DRAWING_PENDING);
  }
  const load = keepMeasuresFor(lawn);
  expect(load).toBeInstanceOf(Promise);
  expect(keepMeasuresFor(notes)).toBe(load);
  await load;
  expect(keepMeasuresFor(lawn)).toBeUndefined();
  const crossed = plan(
    "outdoor deck at (9000,0) size 1000x1000\noutdoor lawn at (4000,0) size 4000x3000\nfence { (4500,1000) (6500,1000) }",
  );
  for (const source of [notes, lawn, plan("schedule rooms"), plan("legend all"), crossed]) {
    const preview = draw(source);
    expect(preview.errors).toEqual([]);
    expect(preview.svg).toContain("<svg");
    expect(preview.svg).toBe(full(source, { noCache: true }).svg);
  }
  const layers = [...draw(crossed).svg.matchAll(/<g id="(L-[^"]+)"/g)].map((match) => match[1]);
  expect(layers).toEqual(["L-SITE", "L-PLNT", "L-SITE-2"]);
  expect(draw(notes).svg).toContain("Notes");
  expect(draw(lawn).svg).toContain('id="L-PLNT"');
});
