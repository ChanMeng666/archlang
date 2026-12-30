/** Outdoor fills and fences keep their paint order across SVG layer groups (RM9.735). */

import { expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import { renderSvg } from "../src/backends/svg.js";
import { MAX_DRAW_UNITS } from "../src/draw-budget.js";
import { compileUncachedWithoutErrorCard } from "../src/pipeline.js";
import { sha256 } from "./helpers/digest.js";

const plan = (body: string) => `plan "P" {\n  units mm\n${body}\n}\n`;
const deck = "outdoor deck at (5000,0) size 1000x1000";
const lawn = "outdoor lawn at (0,0) size 3000x2000";
const fence = "fence { (500,1000) (2500,1000) }";
const door = `wall id=w exterior thickness 200 { (0,0) (4000,0) }
room at (0,-3000) size 4000x3000
door on w at 2000 width 900`;
const wet = `${door}
${deck}
outdoor lawn at (0,0) size 4000x2000
outdoor water at (0,0) size 4000x2000`;
const dry = `${door}
outdoor lawn at (5000,0) size 1000x1000
outdoor water at (0,0) size 4000x2000
outdoor soil at (0,0) size 4000x2000`;
const yard = `${deck}\n${lawn}`;
const hidden = `${yard}\n${fence}`;

function draw(source: string, annotate = false): string {
  const result = compile(source, { annotate, noCache: true });
  expect(result.svg, JSON.stringify(result.diagnostics)).not.toBe("");
  return result.svg;
}

const hatches = (svg: string) => [...svg.split("</defs>")[1]!.matchAll(/fill="url\(#hatch-(\w+)\)"/g)].map((m) => m[1]);
const groups = (svg: string) =>
  [...svg.matchAll(/<g id="([^"]+)" inkscape:groupmode="layer" inkscape:label="([^"]+)">/g)].map((m) => [m[1], m[2]]);

function placements(body: string): string[] {
  const sources = [plan(body)];
  for (const angle of [0, 90, 180, 270]) {
    for (const mirror of ["", " mirror x", " mirror y"]) {
      sources.push(plan(`component A() {\n${body}\n}\nplace A() as a at (0,0) rotate ${angle}${mirror}`));
    }
  }
  return sources;
}

it.each(placements(wet))(
  "wet: the pond covers the lawn at the door, even with a distant deck (placement %#)",
  (source) => {
    expect(describe(source).access.edges[0]!.onto).toBe("water");
    expect(hatches(draw(source))).toEqual(["deck", "grass", "water"]);
  },
);

it.each(placements(dry))(
  "dry: the soil covers the water at the door, even with a distant lawn (placement %#)",
  (source) => {
    expect(describe(source).access.edges[0]!.onto).toBeUndefined();
    expect(hatches(draw(source))).toEqual(["grass", "water", "soil"]);
  },
);

it.each(placements(hidden))(
  "hidden-fence: all five lines paint after the lawn, including on a turned site (placement %#)",
  (source) => {
    const svg = draw(source);
    expect(describe(source).fences![0]!.length_mm).toBe(2000);
    expect(groups(svg)).toEqual([
      ["L-SITE", "L-SITE"],
      ["L-PLNT", "L-PLNT"],
      ["L-SITE-2", "L-SITE"],
    ]);
    const start = svg.indexOf('<g id="L-SITE-2"');
    expect(svg.slice(start, svg.indexOf("</g>", start)).match(/<line /g)).toHaveLength(5);
  },
);

const raster = await import("@resvg/resvg-js").catch((error) => {
  if (process.env.CI) throw error;
  return undefined;
});
it.skipIf(!raster)("the five fence lines change the rendered pixels", () => {
  const pixels = (body: string) =>
    new raster!.Resvg(draw(plan(body)), {
      fitTo: { mode: "width", value: 960 },
      font: { loadSystemFonts: false },
    }).render().pixels;
  expect(pixels(hidden).equals(pixels(yard))).toBe(false);
});

it("keeps the old bytes between two lawns whose edges just touch the water", () => {
  const source = plan(`${deck}
outdoor lawn at (0,0) size 1000x1000
outdoor lawn at (3000,0) size 1000x1000
outdoor water at (1000,0) size 2000x1000`);
  const svg = draw(source);
  // Measured on f405442b7 before the change. The union box of the two lawns would split this layer.
  expect(sha256(svg)).toBe("caea3672dcfb65e5c18b9cbb6e48e8955acae0f5b26e8e9775ce96c2091af33b");
  expect(hatches(svg)).toEqual(["deck", "water", "grass", "grass"]);
  expect(groups(svg)).toEqual([
    ["L-SITE", "L-SITE"],
    ["L-PLNT", "L-PLNT"],
  ]);
});

it("checks all later groups and keeps every repeated id unique, with or without annotation", () => {
  const source = plan(`${yard}
outdoor balcony at (8000,0) size 1000x1000 rail none
outdoor water polygon (0,0) (1500,0) (3000,0) (3000,2000) (0,2000)
outdoor soil at (0,0) size 3000x2000
outdoor paving at (0,0) size 3000x2000`);
  for (const annotate of [false, true]) {
    const svg = draw(source, annotate);
    expect(hatches(svg)).toEqual(["deck", "grass", "water", "soil", "paving"]);
    expect(groups(svg)).toEqual([
      ["L-SITE", "L-SITE"],
      ["L-PLNT", "L-PLNT"],
      ["A-FLOR-BALC", "A-FLOR-BALC"],
      ["L-SITE-2", "L-SITE"],
      ["L-PLNT-2", "L-PLNT"],
      ["L-SITE-3", "L-SITE"],
    ]);
  }
});

it("keeps 1,200 disjoint patches in two layers and draws a final overlapping patch on top", () => {
  const svg = draw(
    plan(`${deck}
for i in 0..600 { outdoor lawn at (i * 400,3000) size 100x100 }
for i in 0..600 { outdoor paving at (i * 400 + 200,3000) size 100x100 }
outdoor water at (0,3000) size 100x100`),
  );
  expect(groups(svg).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT", "L-SITE-2"]);
  const order = hatches(svg);
  expect(order).toHaveLength(1202);
  expect(order.at(-1)).toBe("water");
});

it("leaves a later, distant fence on the original group", () => {
  const svg = draw(
    plan(`${hidden}
fence id=far { (5000,500) (6000,500) }`),
    true,
  );
  const first = svg.slice(svg.indexOf('<g id="L-SITE"'), svg.indexOf('<g id="L-PLNT"'));
  expect(first.match(/data-arch-id="far"/g)).toHaveLength(4);
  expect(first.match(/<line /g)).toHaveLength(4);
});

it("reserves the complete list and the extra group before splitting", () => {
  const scene = compile(
    plan(`${yard}
outdoor soil at (8000,0) size 1000x1000
outdoor water at (0,0) size 3000x2000`),
  ).scene!;
  // Water hits the first fill. Pay for the group and BOTH boxes, then one new group.
  const room = { units: 1 + 3 / 64 };
  expect(groups(renderSvg(scene, {}, room)).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT", "L-SITE-2"]);
  expect(room.units).toBe(0);
  expect(renderSvg(scene, {}, { units: 1 + 2 / 64 })).toBe("");
  expect(renderSvg(scene, {}, { units: 2 / 64 })).toBe("");
});

it("reserves an existing layer name even when that layer is drawn after the fence", () => {
  const scene = compile(plan(hidden)).scene!;
  const extra = { ...scene.nodes[0]!, layerName: "L-SITE-2", layer: "annotations" as const };
  const svg = renderSvg({ ...scene, nodes: [...scene.nodes, extra] });
  expect(groups(svg)).toEqual([
    ["L-SITE", "L-SITE"],
    ["L-PLNT", "L-PLNT"],
    ["L-SITE-3", "L-SITE"],
    ["L-SITE-2", "L-SITE-2"],
  ]);
});

it("uses the slab tint even without a hatch and starts fresh on each storey", () => {
  const body = `${deck}
outdoor balcony at (0,0) size 3000x2000 rail none
outdoor water at (0,0) size 3000x2000`;
  const result = compile(
    plan(`level 0 {
${body}
}
level 1 {
${body}
}`),
  );
  expect(result.pages).toHaveLength(2);
  for (const page of result.pages!) {
    expect(groups(page.svg).map(([id]) => id)).toEqual(["L-SITE", "A-FLOR-BALC", "L-SITE-2"]);
  }
});

it("shares the remaining drawing budget across pages and refuses the whole drawing on overflow", () => {
  const body = `${yard}\noutdoor water at (0,0) size 3000x2000`;
  const source = plan(`level 0 {\n${body}\n}\nlevel 1 {\n${body}\n}`);
  // Six rectangles at nine units each. Reserve the rest for a layer, leaving
  // just enough for one split per page, then one unit too little.
  const drawWith = (left: number) =>
    compileUncachedWithoutErrorCard(source, {}, undefined, () => ({
      units: MAX_DRAW_UNITS - 6 * 9 - left,
      diagnostics: [],
    }));
  expect(drawWith(3).pages).toHaveLength(2);
  const refused = drawWith(2);
  expect(refused.diagnostics).toContainEqual(expect.objectContaining({ code: "E_DRAWING_LIMIT", level: 1 }));
  expect(refused.svg).toBe("");
  expect(refused.pages).toBeUndefined();
  expect(refused.scene).toBeUndefined();
});
