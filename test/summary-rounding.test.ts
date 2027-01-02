/** Whole-plan extents, totals and takeoff lengths read the same wherever the plan stands and whichever way it faces (RM9.820). */
import { expect, it, vi } from "vitest";
import { takeoffSummary } from "../src/analyze/takeoff.js";
import { makeFrame, tp } from "../src/frame.js";
import { describe, type SceneSummary } from "../src/index.js";
import {
  D4_ELEMENTS,
  ELIGIBLE_EXAMPLES,
  elementNamed,
  EXAMPLE_FILES,
  EXAMPLES_WORLD,
  type GroupElement,
  SHIPPED_EXAMPLES,
  storeyWrapper,
  swapsAxes,
  wrapperSource,
} from "./helpers/d4-oracle.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";

// Routes do not contribute to dimensions or totals. Leave the walking grid
// to the circulation suite so every example fits in this check.
vi.mock("../src/analyze/circulation.js", async (load) => ({
  ...(await load<typeof import("../src/analyze/circulation.js")>()),
  computeCirculation: () => null,
}));

it("reports centreline, outside and lot dimensions to hundredths without moving the coordinates", () => {
  const plan = (w: string) => `plan "P" {
    grid 0
    site { street south boundary (0.1,0.1) (1024.1,0.1) (1024.1,2048.105) (0.1,2048.105) }
    room at (0.1,0.1) size ${w}x2048.005
  }`;
  const d = describe(plan("1024"));
  expect(d.ok).toBe(true);
  expect(d.bbox).toEqual({ w: 1024, h: 2048.01 });
  expect(d.bbox_outer).toEqual({ w: 1024, h: 2048.01 });
  expect(d.site?.lot_bbox).toEqual({ x: 0.1, y: 0.1, w: 1024, h: 2048.01 });
  expect(d.rooms[0]?.bbox).toEqual({ x: 0.1, y: 0.1, w: 1024, h: 2048.005 });
  // Either side of the near-half boundary every printed length shares.
  expect(describe(plan("1024.004998")).bbox.w).toBe(1024);
  expect(describe(plan("1024.0049995")).bbox.w).toBe(1024.01);
});

/** The building turned or mirrored by `g`, then stood at `(t, t)`. */
const frame = (g: GroupElement, t: number) =>
  makeFrame({
    origin: { x: t, y: t },
    rotate: g.rotate,
    ...(g.mirror ? { mirror: g.mirror } : {}),
    prefix: "",
    component: "",
  });

// A lot is a plan setting, which no `place` carries, so its ring is written moved. At 123.4 both
// sides cross a power of two, where the difference of two doubles no longer gives the side back.
it.each(["street south ", ""])("reads one splayed lot alike in all eight directions and places (site %s)", (street) => {
  const ring = [
    { x: 0, y: 0 },
    { x: 8100.3, y: 0 },
    { x: 7000.7, y: 4000.35 },
    { x: 0, y: 3000.1 },
  ];
  const lot = (g: GroupElement, t: number) => {
    const at = ring.map((p) => tp(frame(g, t), p)).map((p) => `(${p.x},${p.y})`);
    const d = describe(
      `plan "P" {\n grid 0\n site { ${street}boundary ${at.join(" ")} }\n room at (0,0) size 2000x2000\n}`,
    );
    return (street ? d.site : d.lot)!;
  };
  for (const g of D4_ELEMENTS)
    for (const t of [0, 0.1, 123.4]) {
      const { lot_bbox, lot_area_m2 } = lot(g, t);
      const turned = swapsAxes(frame(g, t));
      expect({ w: lot_bbox!.w, h: lot_bbox!.h }, `${g.name} at ${t}`).toEqual(
        turned ? { w: 4000.35, h: 8100.3 } : { w: 8100.3, h: 4000.35 },
      );
      expect(lot_area_m2).toBe(lot(D4_ELEMENTS[0]!, 0).lot_area_m2);
    }
});

it("keeps a takeoff length that ends in half a millimetre", () => {
  const wall = (t: number) =>
    takeoffSummary(`plan "P" {
      grid 0
      component c() { wall partition thickness 100 { (0,0) (4000.5,0) } }
      place c() as g at (${t}, ${t})
    }`).quantities!.walls[0]!.length_centreline_mm;
  // In doubles the second run is 4000.4999999999995 long.
  expect([0, 123.4].map(wall)).toEqual([4001, 4001]);
});

const readings = (d: SceneSummary, turned: boolean) =>
  [d, ...(d.levels ?? [])].map(({ bbox, bbox_outer, totals, quantities }) => ({
    bbox: turned ? { w: bbox.h, h: bbox.w } : bbox,
    bbox_outer: turned ? { w: bbox_outer.h, h: bbox_outer.w } : bbox_outer,
    totals,
    quantities,
  }));

const placed = (name: string, g: GroupElement, t: number): SceneSummary => {
  // Matching wrappers, so both sides see the same imports, ids and grid.
  const src = ELIGIBLE_EXAMPLES.includes(name) ? wrapperSource(name, g) : storeyWrapper(EXAMPLE_FILES[name]!, g).src;
  const moved = src.replace(/^(\s*)grid [\d.]+/m, "$1grid 0").replaceAll("as g at (0, 0)", `as g at (${t}, ${t})`);
  return takeoffSummary(moved, { world: EXAMPLES_WORLD });
};

// Ten describes of one example: up to 0.5 s on Linux, more on a loaded Windows runner.
it.each(SHIPPED_EXAMPLES)(
  "keeps the whole-plan readings of %s when it is moved, turned or mirrored",
  async (name) => {
    const still = elementNamed("e");
    const a = placed(name, still, 0);
    expect(a.ok).toBe(true);
    const moves: [GroupElement, number][] = [
      [still, 0.1],
      [still, 123.4],
      ...D4_ELEMENTS.filter((g) => g !== still).map((g): [GroupElement, number] => [g, 0.1]),
    ];
    expect(moves).toHaveLength(9);
    for (const [g, t] of moves) {
      await yieldToEventLoop();
      const b = placed(name, g, t);
      const where = `${g.name} at ${t}`;
      expect(b.ok, where).toBe(true);
      // The building did move: its first room's centre is carried by the frame.
      const centre = ({ x, y, w, h }: SceneSummary["rooms"][number]["bbox"]) => ({ x: x + w / 2, y: y + h / 2 });
      const to = tp(frame(g, t), centre(a.rooms[0]!.bbox));
      expect(centre(b.rooms[0]!.bbox).x, where).toBeCloseTo(to.x, 6);
      expect(centre(b.rooms[0]!.bbox).y, where).toBeCloseTo(to.y, 6);
      expect(readings(b, swapsAxes(frame(g, t))), where).toEqual(readings(a, false));
    }
  },
  30_000,
);
