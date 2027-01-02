/** What `paintOrder` keeps of a page's ink is counted before it is built (card RM9.1069): a count, never a time. */
import { beforeEach, expect, it, vi } from "vitest";

const built = vi.hoisted(() => ({ pieces: 0 }));
vi.mock("../src/geometry.js", async (original) => {
  const real = await original<typeof import("../src/geometry.js")>();
  const segmentRectangle: typeof real.segmentRectangle = (...args) => {
    built.pieces++;
    return real.segmentRectangle(...args);
  };
  return { ...real, segmentRectangle };
});

import { PAINT_ORDER_PIECES } from "../src/backends/paint-order.js";
import { renderSvg } from "../src/backends/svg.js";
import { compile } from "../src/index.js";
import type { Scene, SceneNode } from "../src/scene.js";

const blank = compile(`plan "P" {\n  units mm\n  column at (0,0) size 4000x4000\n}\n`, { noCache: true }).scene!;
const SIDES = 50;
/** An outline of fifty sides. */
const ring = (i: number, layerName: string): SceneNode => ({
  layer: "furniture",
  layerName,
  prim: {
    t: "polygon",
    pts: Array.from({ length: SIDES }, (_, k) => {
      const turn = (2 * Math.PI * k) / SIDES;
      return { x: 3000 + (i % 50) * 10 + 20 * Math.cos(turn), y: 200 + Math.floor(i / 50) * 10 + 20 * Math.sin(turn) };
    }) as never,
  },
  paint: { stroke: "#aa0000", width: 2 },
});
/** Four thin sides round everything: its box meets every ring's, and its ink none. */
const frame = (layerName: string, by: number, stroke: string): SceneNode => ({
  layer: "furniture",
  layerName,
  prim: {
    t: "polygon",
    pts: [
      { x: by, y: by },
      { x: 4000 - by, y: by },
      { x: 4000 - by, y: 4000 - by },
      { x: by, y: 4000 - by },
    ] as never,
  },
  paint: { stroke, width: 2 },
});
const draw = (rings: number) => {
  const nodes = [
    frame("A", 0, "#111111"),
    ...Array.from({ length: rings }, (_, i) => ring(i, "B")),
    frame("A", 10, "#222222"),
  ];
  const scene: Scene = { ...blank, nodes };
  const svg = renderSvg(scene);
  return [...svg.matchAll(/<g id="([^"]+)" inkscape/g)].map((m) => m[1]);
};

beforeEach(() => {
  built.pieces = 0;
});

it("keeps the ink of what it has to compare while that is little", () => {
  expect(draw(500)).toEqual(["A", "B"]);
  expect(built.pieces).toBe(500 * SIDES + 4);
});

it("stops before it builds more pieces than the cap, and then draws the node last", () => {
  const rings = 3000;
  expect(rings * SIDES).toBeGreaterThan(2 * PAINT_ORDER_PIECES);
  // Not measured, so the frame has to go over them all.
  expect(draw(rings)).toEqual(["A", "B", "A-2"]);
  expect(built.pieces).toBeGreaterThan(PAINT_ORDER_PIECES / 2);
  expect(built.pieces).toBeLessThanOrEqual(PAINT_ORDER_PIECES);
});

it("counts a shape of many sides before it builds the first of them", () => {
  const pts = Array.from({ length: PAINT_ORDER_PIECES + 1 }, (_, i) => ({ x: 3000 + (i % 2), y: i / 100 }));
  const big: SceneNode = { ...ring(0, "B"), prim: { t: "polygon", pts: pts as never } };
  const nodes = [frame("A", 0, "#111111"), big, frame("A", 10, "#222222")];
  const svg = renderSvg({ ...blank, nodes });
  expect(svg).toContain('<g id="A-2"');
  expect(built.pieces).toBeLessThanOrEqual(4);
});
