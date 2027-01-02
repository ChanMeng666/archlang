/**
 * Where `dims auto` starts its witness lines at a wall that slopes, from a hair off square to 45 degrees (RM9.1120):
 * on the edge of a wall as drawn, never past the dimension line. Past about 10 degrees a witness could start on the
 * line of the wall, off the end of it.
 *
 * The oracle is the drawing: the edges of the wall bands in the Scene, cut by the line of each witness.
 */

import { expect, it } from "vitest";
import { compile } from "../src/index.js";
import type { Scene } from "../src/scene.js";

type P = readonly [number, number];
type Pt = { x: number; y: number };
type Line = { a: Pt; b: Pt };

const turn = (pts: readonly P[], deg: number): P[] => {
  const r = (deg * Math.PI) / 180;
  return pts.map(([x, y]) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]);
};
const at = (pts: readonly P[]): string => pts.map(([x, y]) => `(${x.toFixed(3)},${y.toFixed(3)})`).join(" ");
const SQUARE: readonly P[] = [[0, 0], [4000, 0], [4000, 4000], [0, 4000]]; // biome-ignore format: a table
const WINGS: readonly P[] = [[0, 0], [9000, 0], [9000, 4000], [5000, 4000], [5000, 8000], [0, 8000]]; // biome-ignore format: a table

/** Every chain span as drawn, the edges of the walls, and the page. */
function drawn(mode: string, body: string) {
  const out = compile(`plan "S" {\n dims auto ${mode}\n${body}\n}`, { noCache: true });
  expect(out.errors, body).toEqual([]);
  const spans: { witness: [Line, Line]; line: Line }[] = [];
  const edges: [Pt, Pt][] = [];
  let lines: Line[] = [];
  for (const { layer, prim: p } of (out.scene as Scene).nodes) {
    if (layer === "wallFace" && p.t === "region")
      for (const loop of p.loops as Pt[][])
        for (const [i, q] of loop.entries()) edges.push([q, loop[(i + 1) % loop.length]!]);
    if (layer !== "dims") continue;
    if (p.t === "line") lines.push(p);
    if (p.t !== "text") continue;
    if (lines.length === 5) spans.push({ witness: [lines[0]!, lines[1]!], line: lines[2]! });
    lines = [];
  }
  const [, , w, h] = out.svg
    .match(/viewBox="([^"]+)"/)![1]!
    .split(" ")
    .map(Number);
  return { spans, edges, w: w!, h: h! };
}

/** Each witness with its axis turned so that outward is up: where it starts, its dimension line, and the walls there. */
function witnesses({ spans, edges }: ReturnType<typeof drawn>) {
  const pts = edges.flat();
  return spans.flatMap(({ witness, line }) => {
    const [along, cross] = line.a.y === line.b.y ? (["x", "y"] as const) : (["y", "x"] as const);
    const all = pts.map((p) => p[cross]);
    const out = Math.sign(line.a[cross] - (Math.min(...all) + Math.max(...all)) / 2);
    const end = out * line.a[cross];
    // The chain stands off the outermost wall, and an edge within 1/20 of that counts.
    const hair = Math.max(0.5, (end - Math.max(...all.map((c) => out * c))) / 20) + 0.5;
    const top = (v: number): number => {
      let best = Number.NEGATIVE_INFINITY;
      for (const [p, q] of edges) {
        const [lo, hi] = p[along] < q[along] ? [p, q] : [q, p];
        if (v < lo[along] - 0.02 || v > hi[along] + 0.02) continue;
        const f = hi[along] === lo[along] ? 0 : (v - lo[along]) / (hi[along] - lo[along]);
        for (const c of hi[along] === lo[along] ? [lo[cross], hi[cross]] : [lo[cross] + f * (hi[cross] - lo[cross])])
          if (out * c <= end) best = Math.max(best, out * c);
      }
      return best;
    };
    return witness.map(({ a }) => {
      const v = a[along];
      let near = top(v);
      for (const [p] of edges)
        if (Math.abs(p[along] - v) <= hair && out * p[cross] <= end) near = Math.max(near, out * p[cross]);
      for (const side of [-hair, hair]) near = Math.max(near, top(v + side));
      return { start: out * a[cross], end, top: top(v), near };
    });
  });
}

it.each([
  ["a square house", SQUARE, 200],
  ["a square house with thick walls", SQUARE, 720],
  ["a house with two wings", WINGS, 300],
] as const)(
  "starts every witness on a drawn wall edge, short of its line, at every degree to 45: %s",
  (_, shape, thickness) => {
    let seen = 0;
    for (let deg = 0; deg <= 45; deg++) {
      const pts = turn(shape, deg);
      const body = `wall exterior thickness ${thickness} { ${at(pts)} close }\n room polygon ${at(pts)} label ""`;
      for (const w of witnesses(drawn("rooms", body)).concat(witnesses(drawn("overall", body)))) {
        seen++;
        const said = `${deg}: ${JSON.stringify(w)}`;
        expect(w.start, said).toBeLessThan(w.end);
        // On the square house itself the older reading stands, half a wall inside a step.
        if (deg === 0) continue;
        expect(w.start, said).toBeGreaterThan(w.top - 1);
        expect(w.start, said).toBeLessThan(w.near + 1);
      }
    }
    expect(seen).toBeGreaterThan(46 * 10);
  },
);

it("keeps the page to the house and the stand-off of its chains, with no step at 10 degrees", () => {
  for (const thickness of [200, 720]) {
    const page = (deg: number) =>
      drawn("overall", `wall exterior thickness ${thickness} { ${at(turn(SQUARE, deg))} close }`);
    const square = page(0);
    const outer = 4000 + thickness;
    for (let deg = 0; deg <= 45; deg++) {
      const r = (deg * Math.PI) / 180;
      const grown = outer * (Math.cos(r) + Math.sin(r)) - outer;
      const { w, h } = page(deg);
      // The page's margin grows a little with the size of the drawing.
      expect(w, `${thickness} at ${deg}`).toBeLessThan(square.w + grown * 1.5 + 1);
      expect(h, `${thickness} at ${deg}`).toBeLessThan(square.h + grown * 1.5 + 1);
    }
    const [below, above] = [page(9.9), page(10.1)];
    expect(Math.abs(above.w - below.w)).toBeLessThan(40);
    expect(Math.abs(above.h - below.h)).toBeLessThan(40);
  }
});

it("starts level with the facade where the room runs on past a leaning wall", () => {
  const body = (deg: number) =>
    `room at (-3000,0) size 6000x4000 label ""
     wall exterior thickness 200 { (0,0) (${(4000 * Math.tan((deg * Math.PI) / 180)).toFixed(3)},4000) }`;
  const square = drawn("overall", body(0));
  for (let deg = 1; deg <= 30; deg++) {
    const plan = drawn("overall", body(deg));
    expect(plan.h, `${deg}`).toBeLessThan(square.h + 200);
    // The width's chain runs below the house. Neither of its ticks stands beside the wall.
    const wide = plan.spans.find(({ line }) => line.a.y === line.b.y)!;
    for (const { a, b } of wide.witness) expect(Math.abs(a.y - b.y), `${deg}`).toBeLessThan(1100);
  }
});

it("reads the same in all eight positions", () => {
  for (const deg of [3, 9, 11, 12, 20, 33, 45]) {
    // No wall here is the mirror image of another.
    const pts = turn([[0, 0], [7000, 0], [7000, 3000], [4000, 3600], [4000, 6000], [0, 6000]], deg); // biome-ignore format: a table
    const body = `wall exterior thickness 300 { ${at(pts)} close }\n room polygon ${at(pts)} label ""`;
    // Chains stand on the left and below only, so compare each start with the walls it was read from.
    for (const angle of [0, 90, 180, 270])
      for (const mirror of ["", "mirror x"]) {
        const got = witnesses(
          drawn("rooms", `component c() {\n${body}\n}\nplace c() as k at (20000.25,300.5) rotate ${angle} ${mirror}`),
        );
        expect(got.length).toBeGreaterThanOrEqual(12);
        for (const w of got) {
          expect(w.start).toBeLessThan(w.end);
          expect(w.start).toBeGreaterThan(w.top - 1);
          expect(w.start).toBeLessThan(w.near + 1);
        }
      }
  }
});

it("starts at the end of a thick wall that stops in the open, not on the face behind it", () => {
  // The wall leans 45 degrees and its free end is 720 wide: the room's corner is at the middle of that end.
  const plan = drawn(
    "rooms",
    `wall exterior thickness 720 { (0,0) (3000,3000) }\n room polygon (0,0) (3000,3000) (0,3000) label ""`,
  );
  const mid = witnesses(plan).filter((w) => Math.abs(w.start - 3000) < 1);
  expect(mid.length).toBeGreaterThan(0);
});
