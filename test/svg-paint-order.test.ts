/** The SVG's layer groups keep the order the PDF paints in, whatever the layers (card RM9.1069). */

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { renderSvg } from "../src/backends/svg.js";
import { compile, toPdf } from "../src/index.js";
import { extractArchBlocks } from "../src/markdown.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { sha256 } from "./helpers/digest.js";
import { readPdf } from "./helpers/pdf-content.js";

const plan = (body: string) => `plan "P" {\n  units mm\n${body}\n}\n`;
const draw = (source: string, annotate = false) => {
  const result = compile(source, { annotate, noCache: true });
  expect(result.svg, JSON.stringify(result.diagnostics)).not.toBe("");
  return { svg: result.svg, scene: result.scene!, pages: result.pages };
};
const groups = (svg: string) => [...svg.matchAll(/<g id="([^"]+)" inkscape:groupmode="layer"/g)].map((m) => m[1]);
const group = (svg: string, id: string) => svg.split(`<g id="${id}"`)[1]?.split("</g>")[0] ?? "";

const atrium = "void id=atrium at (1000,1000) size 2000x2000";
const well = "stair id=s at (7900,100) size 1000x3000 dir down\nvoid id=h at (7900,100) size 1000x3000";

function placements(body: string): string[] {
  const sources = [plan(body)];
  for (const angle of [0, 90, 180, 270]) {
    for (const mirror of ["", " mirror x", " mirror y"]) {
      sources.push(plan(`component A() {\n${body}\n}\nplace A() as a at (0,0) rotate ${angle}${mirror}`));
    }
  }
  return sources;
}

/** Whose strokes follow whose: the runs of the stair's tread pen and the void's pen. */
const STAIR = [0xa8, 0xa2, 0x9a];
const VOID = [0x33, 0x33, 0x33];
function runs(strokes: readonly (readonly number[])[]): string[] {
  const out: string[] = [];
  for (const c of strokes) {
    const near = (k: readonly number[]) => c.length === 3 && k.every((v, i) => Math.abs(v - c[i]!) < 1);
    const name = near(STAIR) ? "stair" : near(VOID) ? "void" : "";
    if (name && out.at(-1) !== name) out.push(name);
  }
  return out;
}

it.each(placements(`${atrium}\n${well}`))(
  "the SVG and the PDF both draw the opening over its stair, with another opening written first (placement %#)",
  async (source) => {
    const { svg, scene } = draw(source);
    const drawn = svg.slice(svg.indexOf("<g id="), svg.lastIndexOf("</g>\n<g><polygon"));
    const inSvg = runs(
      [...drawn.matchAll(/ stroke="#(\w\w)(\w\w)(\w\w)"/g)].map((m) => m.slice(1).map((h) => Number.parseInt(h, 16))),
    );
    const { paints } = readPdf(await toPdf(scene));
    const inPdf = runs(paints.filter((p) => /^[SsBb]/.test(p.op)).map((p) => p.stroke.split(" ").map((v) => +v * 255)));
    expect(inSvg).toEqual(["void", "stair", "void"]);
    // The chrome's strokes follow every layer's, in the void's own pen.
    expect(inPdf).toEqual(inSvg);
  },
);

it("opens one further group of the same layer, and only for what stands over the stair", () => {
  for (const annotate of [false, true]) {
    const { svg } = draw(plan(`${atrium}\n${well}\nvoid at (4000,1000) size 1000x1000`), annotate);
    expect(groups(svg)).toEqual(["A-FLOR-OVHD", "A-FLOR-STRS", "A-FLOR-OVHD-2"]);
    expect(svg).toContain('<g id="A-FLOR-OVHD-2" inkscape:groupmode="layer" inkscape:label="A-FLOR-OVHD">');
    expect(group(svg, "A-FLOR-OVHD").match(/<line /g)).toHaveLength(4);
    expect(group(svg, "A-FLOR-OVHD-2").match(/<line /g)).toHaveLength(2);
  }
});

it("orders each storey by itself", () => {
  const { pages } = draw(plan(`level 0 { ${well.replaceAll("dir down", "dir up")} }\nlevel 1 { ${atrium}\n${well} }`));
  expect(pages!.map((p) => groups(p.svg))).toEqual([
    ["A-FLOR-STRS", "A-FLOR-OVHD"],
    ["A-FLOR-OVHD", "A-FLOR-STRS", "A-FLOR-OVHD-2"],
  ]);
});

it("keeps the old bytes where nothing overlaps", () => {
  const source = plan(`${atrium}
stair id=s at (7900,100) size 1000x3000 dir down
void at (5000,100) size 1000x3000`);
  const { svg } = draw(source);
  expect(groups(svg)).toEqual(["A-FLOR-OVHD", "A-FLOR-STRS"]);
  // Measured on eca7b7aa, before the change.
  expect(sha256(svg)).toBe("b6feed1bf247c9231eaa221e3310056481eef642a192b4a3f1a84821a0fe369a");
});

it("keeps the ground's own groups after the last ground layer, and a fence over a column after both", () => {
  // The pond's second group is planned before the balcony's group opens, and stands after it.
  const ground = `outdoor deck at (5000,0) size 1000x1000
outdoor lawn at (0,0) size 3000x2000
outdoor water at (0,0) size 2000x2000
outdoor balcony at (8000,0) size 1000x1000 rail none`;
  const own = ["L-SITE", "L-PLNT", "A-FLOR-BALC", "L-SITE-2"];
  const { svg } = draw(plan(ground));
  expect(groups(svg)).toEqual(own);
  const over = "column at (500,500) size 400x400\nfence { (400,700) (1500,700) }";
  const ids = groups(draw(plan(`${ground}\n${over}`)).svg);
  expect(ids).toEqual([...own, "A-COLS", "L-SITE-3"]);
});

it("changes no ground surface and no label of one, whatever stands over or under them", () => {
  // Both digests were measured on dc4a7fdf, before the change.
  const { svg } = draw(
    plan(`  outdoor lawn at (0,0) size 9000x7000 label "Garden" steps down bottom risers 2 going 300
  outdoor balcony at (1000,5500) size 3000x1500 label "Terrace" rail top left bottom right
  room id=a at (2500,2000) size 5000x4500 label "Hall"`),
  );
  expect(groups(svg)).toEqual(["L-PLNT", "A-FLOR-BALC", "A-FLOR", "A-ANNO-TEXT"]);
  expect(group(svg, "L-PLNT")).toMatch(/>Garden<[\s\S]*>63\.0 m²</);
  expect(sha256(svg)).toBe("5948d93d53b98edafc5e6415eeb5ee987136f638a1ef025de4e28119324c3676");

  const house = extractArchBlocks(readFileSync("docs/language-reference.md", "utf8")).find((b) =>
    b.source.includes('plan "Cottage and garden"'),
  )!;
  expect(sha256(draw(house.source).svg)).toBe("b3deed1df6f62fde1e87631006e925d8d19020e6b0654f094e0e1c38a6e0c027");
});

// What follows draws Scenes made here, so that any two layers can meet.
const { scene: blank } = draw(plan("column at (0,0) size 4000x4000"));
const box = (layerName: string, x: number, y: number, w: number, fill: string, h = w): SceneNode => ({
  layer: "furniture",
  layerName,
  prim: {
    t: "polygon",
    pts: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ] as never,
  },
  paint: { fill },
});
const sceneOf = (nodes: SceneNode[]): Scene => ({ ...blank, nodes });
/** The same nodes with a layer each, so each has a group of its own, in paint order. */
const flat = (scene: Scene): Scene => ({
  ...scene,
  nodes: scene.nodes.map((n, i) => ({ ...n, layerName: `N-${i}` })),
});

it("does not take the hole in a wall round a court for the wall", () => {
  const ring = (x: number, w: number, turn: boolean) => {
    const { prim } = box("", x, x, w, "");
    const pts = (prim as unknown as { pts: never[] }).pts;
    return turn ? [...pts].reverse() : pts;
  };
  const wall: SceneNode = {
    layer: "furniture",
    layerName: "W",
    prim: { t: "region", loops: [ring(0, 4000, false), ring(500, 3000, true)] },
    paint: { fill: "#111111", fillRule: "nonzero" },
  };
  const first = box("A", 5000, 0, 100, "#aa0000");
  const ids = (x: number, w: number) => groups(renderSvg(sceneOf([first, wall, box("A", x, x, w, "#00aa00")])));
  expect(ids(1000, 1000)).toEqual(["A", "W"]); // in the court
  expect(ids(500, 3000)).toEqual(["A", "W"]); // filling it, edge on edge
  expect(ids(1000, 2600)).toEqual(["A", "W", "A-2"]); // 100 mm into the wall
  expect(ids(100, 200)).toEqual(["A", "W", "A-2"]); // within the wall
  expect(ids(-500, 5000)).toEqual(["A", "W", "A-2"]); // over all of it
});

it("does not read a field a plugin adds to a shape, be it null or a cycle", () => {
  const nodes = [box("A", 0, 0, 9, "#1"), box("B", 50, 0, 100, "#2"), box("A", 50, 0, 100, "#3")];
  const svg = renderSvg(sceneOf(nodes));
  const cycle: Record<string, unknown> = { r: 1e6, x: -1e6, y: -1e6, none: null };
  cycle.self = cycle;
  cycle.list = [cycle, cycle];
  for (const extra of [null, cycle]) {
    const odd = nodes.map((n) => ({ ...n, prim: { ...n.prim, extra } as never }));
    expect(renderSvg(sceneOf(odd))).toBe(svg);
  }
  // Nor does it take the far point of one for the shape's own.
  const apart = [nodes[0]!, nodes[1]!, box("A", 900, 0, 9, "#3")].map((n) => ({
    ...n,
    prim: { ...n.prim, extra: cycle } as never,
  }));
  expect(groups(renderSvg(sceneOf(apart)))).toEqual(["A", "B"]);
});

it("moves nothing for two inks of one colour", () => {
  const scene = (c: string) =>
    sceneOf([box("A", 0, 0, 9, "#aa0000"), box("B", 50, 0, 100, "#222222"), box("A", 50, 0, 100, c)]);
  expect(groups(renderSvg(scene("#222222")))).toEqual(["A", "B"]);
  expect(groups(renderSvg(scene("#222223")))).toEqual(["A", "B", "A-2"]);
});

it("finds an overlap that only the bulge of an arc makes", () => {
  const at = (x: number, y: number) => ({ x, y });
  const node = (prim: unknown): SceneNode => ({
    layer: "furniture",
    layerName: "A",
    prim: prim as never,
    paint: { stroke: "#00aa00", width: 10 },
  });
  // Half a turn from (1000,1000) to (1000,3000) about (1000,2000), out to x 2000 or to x 0.
  const arc = (sweep: 0 | 1) => node({ t: "arc", start: at(1000, 1000), end: at(1000, 3000), r: 1000, sweep });
  const path = (sweep: 0 | 1) =>
    node({ t: "path", loops: [{ start: at(1000, 1000), edges: [{ t: "arc", to: at(1000, 3000), r: 1000, sweep }] }] });
  for (const curve of [arc, path]) {
    const seen = ([0, 1] as const).map((sweep) =>
      groups(renderSvg(sceneOf([box("A", 3500, 0, 9, "#1"), box("B", 1900, 1950, 100, "#2"), curve(sweep)]))),
    );
    expect(seen.sort((a, b) => a.length - b.length)).toEqual([
      ["A", "B"],
      ["A", "B", "A-2"],
    ]);
  }
});

it("numbers a further group past a layer that already owns the name", () => {
  const nodes = [
    box("A", 0, 0, 9, "#1"),
    box("B", 50, 0, 100, "#2"),
    box("A", 50, 0, 100, "#3"),
    box("A-2", 900, 0, 9, "#4"),
  ];
  expect(groups(renderSvg(sceneOf(nodes)))).toEqual(["A", "B", "A-3", "A-2"]);
});

const raster = await import("@resvg/resvg-js").catch((error) => {
  if (process.env.CI) throw error;
  return undefined;
});
const pixels = (svg: string, width: number) =>
  new raster!.Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().pixels;
/** Pixels that differ by more than the rounding of an edge. */
function differing(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 24) n++;
  }
  return n;
}

const KINDS = [
  (x: number, y: number) => `void at (${x},${y}) size 1000x3000 rail left`,
  (x: number, y: number) => `stair at (${x},${y}) size 1000x3000 dir down`,
  (x: number, y: number) => `column at (${x},${y}) size 400x400`,
  (x: number, y: number) => `escalator at (${x},${y}) size 1000x3500 dir up`,
  (x: number, y: number) => `furniture bed at (${x},${y}) size 1600x2000`,
  (x: number, y: number) => `furniture table at (${x},${y}) size 1200x700 rotate 90`,
  (x: number, y: number) => `elevator at (${x},${y}) size 1600x1600`,
  (x: number, y: number) => `fence { (${x},${y}) (${x + 2500},${y + 900}) }`,
];

it.skipIf(!raster)("looks as if every node were painted in turn, for any mix of layers", () => {
  let seed = 1069;
  const next = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  let split = 0;
  for (let i = 0; i < 24; i++) {
    const body = Array.from({ length: 10 }, () => KINDS[next(KINDS.length)]!(next(40) * 100, next(40) * 100));
    const { svg, scene } = draw(plan(body.join("\n")));
    if (groups(svg).some((id) => /-\d+$/.test(id!))) split++;
    expect(differing(pixels(svg, 500), pixels(renderSvg(flat(scene)), 500)), body.join("\n")).toBe(0);
  }
  expect(split).toBeGreaterThan(18);
});

it.skipIf(!raster)("still looks right once the work allowance is spent, in no more groups than nodes", () => {
  // Every other one covers the whole of what came before, and each differs in colour.
  const nodes = Array.from({ length: 1500 }, (_, i) =>
    box(`L${i % 3}`, i % 7, i % 5, 3900 - i, `#${(4096 + i).toString(16).padStart(6, "0")}`),
  );
  const scene = sceneOf(nodes);
  const svg = renderSvg(scene);
  expect(groups(svg).length).toBeLessThanOrEqual(nodes.length);
  expect(svg.match(/<polygon /g)).toHaveLength(nodes.length + 1); // and the north arrow's
  expect(differing(pixels(svg, 400), pixels(renderSvg(flat(scene)), 400))).toBe(0);
});
