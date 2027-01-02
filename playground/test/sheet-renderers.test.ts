/** The embed's optional drawing code. The full package always has the same renderers. */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { compile as full, type World } from "archlang";
import { expect, it } from "vitest";
import { extractArchBlocks } from "../../src/markdown.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { worldFor } from "../../test/helpers/world.js";
import { compile } from "../src/compiler.js";
import {
  DRAWING_PENDING,
  drawWhenLoaded,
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

it("draws a long text cut off until the chunk comes, and again once it has, however late", async () => {
  const words = plan(`room id=b at (4000,0) size 900x900 label "${"Long words ".repeat(30)}"`);
  const draw = (cut: boolean) =>
    compile(words, { noCache: true }, undefined, undefined, keepMeasuresNow(), sheetRenderersNow(cut));
  expect(() => draw(false)).toThrow(DRAWING_PENDING);
  const first = draw(true);
  expect(first.errors).toEqual([]);
  expect(first.svg).toContain("Long words");
  // Only that text: a drawing short of anything else still stops.
  expect(() => compile(plan("legend"), {}, undefined, undefined, undefined, sheetRenderersNow(true))).toThrow(
    DRAWING_PENDING,
  );

  const run = (load: Promise<unknown>, ms: number) => {
    const calls: [boolean, boolean][] = [];
    drawWhenLoaded(load, (cut, again) => calls.push([cut, again]), ms);
    return calls;
  };
  const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  let arrive!: (v: unknown) => void;
  const late = run(new Promise((resolve) => (arrive = resolve)), 1);
  const prompt = run(Promise.resolve({}), 1000);
  const failed = run(Promise.reject(new Error("offline")), 1000);
  await after(30);
  expect(late).toEqual([[true, false]]);
  expect(prompt).toEqual([[false, false]]);
  expect(failed).toEqual([[true, false]]);
  arrive({});
  await after(5);
  expect(late).toEqual([
    [true, false],
    [false, true],
  ]);
});

it("asks for the chunk only where one layer may stand over a later one, and without it hides that part", () => {
  const draw = (source: string, cut = false) =>
    compile(source, { noCache: true }, undefined, undefined, keepMeasuresNow(), sheetRenderersNow(cut));
  const well = (x: number) =>
    plan(`void at (500,500) size 800x800
  stair at (${x},100) size 1000x2500 dir down
  void at (2500,100) size 1000x2500`);
  const ids = (source: string, cut?: boolean) =>
    [...draw(source, cut).svg.matchAll(/<g id="(A-FLOR-[^"]+)"/g)].map((m) => m[1]);
  expect(() => draw(well(2500))).toThrow(DRAWING_PENDING);
  expect(ids(well(2500), true)).toEqual(["A-FLOR-OVHD", "A-FLOR-STRS"]);
  expect(needsSheetRenderers(well(2500))).toBe(true);
  // Clear of each other, the plan needs nothing more, and is the package's own drawing.
  const clear = well(6000);
  expect(draw(clear).svg).toBe(full(clear, { noCache: true }).svg);
});

it("shares a single load and never caches a sheet missing a table or ground layer", async () => {
  const draw = (source: string) => compile(source, {}, undefined, undefined, keepMeasuresNow(), sheetRenderersNow());
  const indoor = plan("");
  expect(keepMeasuresFor(indoor)).toBeUndefined();
  expect(draw(indoor).svg).toContain("室内");
  for (const word of ["outdoor", "retaining", "fence", "import"]) expect(needsSheetRenderers(word)).toBe(true);

  const notes = plan('notes "Notes"');
  const lawn = plan("outdoor lawn at (4000,0) size 4000x3000");
  // The renderer and the roof-window reader can arrive independently.
  const roofNotes = plan(`notes "Check the sill"
    roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 35
    roof polygon (8000,0) (14000,0) (14000,4000) (8000,4000) ridge x pitch 35
    roof_window at (3000,1000) width 780 length 1180`);
  const tags = plan(
    "schedule openings sizes\n  walls from rooms exterior 200 partition 100\n  window on a.top at 1500 from start width 800",
  );
  // Two narrow windows side by side: the chain's numbers clash, so the drawing has to move some (RM9.713).
  const chain = `plan "K" {
  paper A4 scale 1:200
  dims auto all
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  window on w at 600 width 200
  window on w at 1000 width 200
}`;
  // No word of it asks for the chunk: the drawing finds the text past the page's edge (RM9.950), and the page loads it then.
  const words = plan(`room id=b at (4000,0) size 900x900 label "${"Long words ".repeat(30)}"`);
  expect(needsSheetRenderers(words)).toBe(false);
  for (const source of [notes, lawn, roofNotes, tags, chain, words]) {
    let thrown: unknown;
    try {
      draw(source);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(DRAWING_PENDING);
  }
  expect(keepMeasuresFor(words)).toBeUndefined();
  const load = keepMeasuresFor(words, true);
  expect(load).toBeInstanceOf(Promise);
  expect(keepMeasuresFor(lawn)).toBe(load);
  expect(keepMeasuresFor(notes)).toBe(load);
  expect(keepMeasuresFor(roofNotes)).toBe(load);
  await load;
  expect(keepMeasuresFor(lawn)).toBeUndefined();
  expect(keepMeasuresFor(words, true)).toBeUndefined();
  const provisional = draw(roofNotes);
  expect(provisional.errors).toEqual([]);
  expect(provisional.svg).toContain("Check the sill");
  expect(provisional.windowsUnchecked).toBe(true);
  const opening = plan(`void at (500,500) size 800x800
  stair at (2500,100) size 1000x2500 dir down
  void at (2500,100) size 1000x2500`);
  const crossed = plan(
    "outdoor deck at (9000,0) size 1000x1000\noutdoor lawn at (4000,0) size 4000x3000\nfence { (4500,1000) (6500,1000) }",
  );
  for (const source of [
    notes,
    lawn,
    plan("schedule rooms"),
    plan("legend all"),
    tags,
    chain,
    crossed,
    words,
    opening,
  ]) {
    const preview = draw(source);
    expect(preview.errors).toEqual([]);
    expect(preview.svg).toContain("<svg");
    expect(preview.svg).toBe(full(source, { noCache: true }).svg);
  }
  expect(draw(opening).svg).toContain('<g id="A-FLOR-OVHD-2"');
  const layers = [...draw(crossed).svg.matchAll(/<g id="(L-[^"]+)"/g)].map((match) => match[1]);
  expect(layers).toEqual(["L-SITE", "L-PLNT", "L-SITE-2"]);
  expect(draw(tags).svg).toContain("W01");
  expect(draw(notes).svg).toContain("Notes");
  expect(draw(lawn).svg).toContain('id="L-PLNT"');
});

// Capture the cold callbacks before any test loads the chunk. Even a memoised
// drawing would hide a missing trigger, so every source must draw from scratch.
const cold = sheetRenderersNow();
const sources: { name: string; source: string; world?: World }[] = corpusFiles().map((name) => ({
  name,
  source: readFileSync(name, "utf8"),
  world: worldFor(dirname(name)),
}));
for (const path of ["README.md", "spec.llm.md", ...walkFiles("docs", (f) => f.endsWith(".md"))]) {
  for (const { index, source } of extractArchBlocks(readFileSync(path, "utf8")))
    sources.push({ name: `${path}#${index}`, source });
}

// Keep each group short even on a slow runner.
const batchSize = 4;
for (let start = 0; start < sources.length; start += batchSize) {
  it(`requests the renderers for every pending corpus drawing from ${sources[start].name}`, () => {
    for (const { name, source, world } of sources.slice(start, start + batchSize)) {
      let result: ReturnType<typeof compile>;
      try {
        result = compile(source, { world, noCache: true }, undefined, undefined, undefined, cold);
      } catch (error) {
        expect(error, name).toBe(DRAWING_PENDING);
        expect(needsSheetRenderers(source), name).toBe(true);
        continue;
      }
      if (result.errors.length) expect(result.svg, name).toBe("");
      else expect(result.svg, name).toContain("<svg");
    }
  });
}
