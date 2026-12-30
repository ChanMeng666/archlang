/** Outdoor fills and fences keep their paint order across SVG layer groups (RM9.735). */

import { readFileSync } from "node:fs";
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

it("falls back to the original order if the page runs out of work partway through", () => {
  const scene = compile(plan(wet)).scene!;
  for (const units of [0, 1, 2]) {
    const svg = renderSvg(scene, {}, { units });
    expect(hatches(svg)).toEqual(["deck", "water", "grass"]);
    expect(groups(svg).some(([id]) => id === "L-SITE-2")).toBe(false);
  }
});

it("keeps the name and the area above a pond moved past their original layer", () => {
  const svg = draw(
    plan(`outdoor deck at (20000,0) size 1000x1000
outdoor lawn at (0,0) size 10000x8000 label "Lawn"
outdoor water at (3000,2500) size 4000x3000`),
  );
  const pond = svg.indexOf('fill="url(#hatch-water)"');
  expect(pond).toBeGreaterThan(0);
  for (const label of ["Lawn", "80.0 m²"]) expect(svg.indexOf(`>${label}</text>`)).toBeGreaterThan(pond);
});

it("keeps the balcony rail on top of a later lawn", () => {
  const svg = draw(
    plan(`outdoor balcony at (0,0) size 3000x2000 rail top
${lawn}`),
  );
  const rail = svg.split('<g id="A-FLOR-BALC-2"')[1]?.split("</g>")[0];
  expect(rail?.match(/<line /g)).toHaveLength(6);
  expect(svg.indexOf('<g id="A-FLOR-BALC-2"')).toBeGreaterThan(svg.indexOf('fill="url(#hatch-grass)"'));
});

it.each(["up", "down"])("keeps the %s arrow label above a lawn", (direction) => {
  const svg = draw(
    plan(`outdoor paving at (0,0) size 3000x2000 steps ${direction} right risers 2 going 300
outdoor lawn at (0,0) size 4000x2500`),
  );
  const grass = svg.indexOf('fill="url(#hatch-grass)"');
  expect(grass).toBeGreaterThan(0);
  expect(svg.indexOf(direction === "down" ? ">DN</text>" : ">UP</text>")).toBeGreaterThan(grass);
});

it("keeps the retaining wall's tint and soil hatch together above the water", () => {
  const svg = draw(
    plan(`outdoor lawn at (5000,0) size 1000x1000
outdoor water at (0,0) size 4000x4000
wall id=w garden thickness 200 retaining right { (500,2000) (3500,2000) }`),
  );
  expect(hatches(svg).slice(0, 3)).toEqual(["grass", "water", "soil"]);
  const band = svg.split('<g id="L-PLNT-2"')[1]?.split("</g>")[0];
  expect(band).toContain("<polygon ");
  expect(band).toContain('fill="url(#hatch-soil)"');
});

it.each([2100, 2096])("counts just the painted half-width of a soil band by a %i mm pond", (depth) => {
  // The band starts at y=2100. Its 6.93 mm outline reaches into the first pond only.
  const svg = draw(
    plan(`outdoor lawn at (5000,0) size 1000x1000
outdoor water at (0,0) size 4000x${depth}
wall id=w garden thickness 200 retaining right { (500,2000) (3500,2000) }`),
  );
  expect(hatches(svg).slice(0, 3)).toEqual(depth === 2100 ? ["grass", "water", "soil"] : ["grass", "soil", "water"]);
});

it("moves a curved soil band and its hatch as one", () => {
  const svg = draw(
    plan(`outdoor lawn at (5000,0) size 1000x1000
outdoor water at (0,0) size 4000x4000
wall id=w garden thickness 200 retaining right { (500,2000) arc (3500,2000) radius 3000 cw }`),
  );
  const band = svg.split('<g id="L-PLNT-2"')[1]?.split("</g>")[0];
  expect(band).toContain(" A ");
  expect(band).toContain('fill="url(#hatch-soil)"');
});

it("leaves a diagonal stroke clear of the lawn across the slanted edge of its box", () => {
  const svg = draw(
    plan(`${deck}
outdoor lawn polygon (0,0) (3000,0) (0,3000)
fence { (500,2800) (2800,500) }`),
  );
  expect(groups(svg).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT"]);
});

it("inserts the raised fence before the furniture layer, below the tree", () => {
  const svg = draw(
    plan(`furniture sofa at (7000,0) size 1200x800
${hidden}
furniture id=oak tree at (1200,700) size 600x600`),
    true,
  );
  expect(groups(svg).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT", "L-SITE-2", "A-FURN"]);
  expect(svg.indexOf('data-arch-id="oak"')).toBeGreaterThan(svg.indexOf('<g id="L-SITE-2"'));
});

it.each(
  placements(`${yard}
fence { (500,0) (2500,0) }`),
)("counts the half of a rail inside the lawn (placement %#)", (source) => {
  const raised = draw(source).split('<g id="L-SITE-2"')[1]?.split("</g>")[0];
  expect(raised?.match(/<line /g)).toHaveLength(5);
});

it("raises both rails on the boundaries between the row houses' gardens", () => {
  const svg = draw(readFileSync("examples/showcase/row-houses.arch", "utf8"));
  const grass = svg.lastIndexOf('fill="url(#hatch-grass)"');
  expect(grass).toBeGreaterThan(0);
  for (const x of [6000, 18000]) {
    expect(svg.indexOf(`<line x1="${x}" y1="-125" x2="${x}" y2="-3500"`)).toBeGreaterThan(grass);
  }
});

it("leaves a pond and a diagonal fence in the notch of a lawn in their original layer", () => {
  const svg = draw(
    plan(`${deck}
outdoor lawn polygon (0,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000)
outdoor water at (1000,1000) size 2000x2000
fence { (1300,2700) (2700,1300) }`),
  );
  expect(groups(svg).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT"]);
});

it("returns to the original group for a distant pond after an overlap", () => {
  const svg = draw(
    plan(`${yard}
outdoor paving at (0,0) size 3000x2000
outdoor water at (7000,0) size 2000x2000`),
  );
  expect(hatches(svg)).toEqual(["deck", "water", "grass", "paving"]);
});

it.each([
  "courtyard-home",
  "garden-cottage",
  ...[
    "",
    ".blueprint",
    ".dark",
    ".materials",
    ".mono",
    ".presentation",
    ".rendered",
    ".theme-from",
    ".theme-override",
  ].map((suffix) => `drafting-sheets${suffix}`),
])("preserves the original ground groups in %s", (name) => {
  const svg = draw(readFileSync(`examples/showcase/${name}.arch`, "utf8"));
  const layers = groups(svg);
  expect(layers.length).toBeGreaterThan(1);
  for (const [id, label] of layers) expect(id).toBe(label);
});

it("draws 4,800 patches and 55 distant 36 m fences without exhausting the drawing budget", () => {
  const svg = draw(
    plan(`${deck}
for i in 0..4800 { outdoor lawn at (i * 400,3000) size 100x100 }
for j in 0..55 { fence picket { (0,200000) (36000,200000) } }`),
  );
  expect(hatches(svg)).toHaveLength(4801);
  expect(
    svg
      .split('<g id="L-SITE"')[1]
      ?.split("</g>")[0]
      ?.match(/<line /g),
  ).toHaveLength(55 * 62);
  expect(groups(svg).map(([id]) => id)).toEqual(["L-SITE", "L-PLNT"]);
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

it("keeps both pages when the drawing budget leaves no room to reorder", () => {
  const body = `${yard}\noutdoor water at (0,0) size 3000x2000`;
  const source = plan(`level 0 {\n${body}\n}\nlevel 1 {\n${body}\n}`);
  const result = compileUncachedWithoutErrorCard(source, {}, undefined, () => ({
    units: MAX_DRAW_UNITS - 6 * 9, // Reserve everything except the six rectangles.
    diagnostics: [],
  }));
  expect(result.pages).toHaveLength(2);
  for (const page of result.pages!) expect(hatches(page.svg)).toEqual(["deck", "water", "grass"]);
});
