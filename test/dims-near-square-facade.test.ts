/**
 * Where `dims auto` starts its witness lines on a house drawn a fraction of a degree off square
 * (SR.41): on the house, so the page stays the size of the house.
 *
 * A wall nearly square to a facade, read as an endless line, climbs metres in a few millimetres. A
 * witness used to start on that line, and a 4 m square turned 0.1 degrees was a page 120 m wide. The
 * figures were right and must stay so (`test/dims-overall-skew.test.ts`).
 *
 * The oracle is the house itself, turned here: the outer corners of a square with 200 mm walls are
 * the corners of a 4200 mm square about the same centre.
 */

import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { sha256 } from "./helpers/digest.js";

type P = readonly [number, number];
type Line = { a: { x: number; y: number }; b: { x: number; y: number } };

const turn = (pts: readonly P[], deg: number, mirror = false): P[] => {
  const r = (deg * Math.PI) / 180;
  return pts.map(([x0, y]) => {
    const x = mirror ? -x0 : x0;
    return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  });
};
const at = (pts: readonly P[]): string => pts.map(([x, y]) => `(${x.toFixed(3)},${y.toFixed(3)})`).join(" ");
const plan = (mode: string, body: string): string => `plan "S" {\n  dims auto ${mode}\n  ${body}\n}\n`;
const ring = (pts: readonly P[], thickness = 200): string =>
  `wall id=w exterior thickness ${thickness} { ${at(pts)} close }`;

const SQUARE: readonly P[] = [[0, 0], [4000, 0], [4000, 4000], [0, 4000]]; // biome-ignore format: a table
const OUTER: readonly P[] = [[-100, -100], [4100, -100], [4100, 4100], [-100, 4100]]; // biome-ignore format: a table
/** More than any chain here stands off its house, by the size of its figures. Across a house is 4 m more. */
const STAND_OFF = 1100;
const TWO_WINGS: readonly P[] = [[0, 0], [9000, 0], [9000, 4000], [5000, 4000], [5000, 8000], [0, 8000]]; // biome-ignore format: a table

/** Each chain span as drawn: its two witness lines, its dimension line and its figure. */
function spans(src: string): { witness: [Line, Line]; line: Line; text: string }[] {
  const { scene, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  const prims = (scene as Scene).nodes.flatMap((n) => (n.layer === "dims" ? [n.prim] : []));
  const out: ReturnType<typeof spans> = [];
  let lines: Line[] = [];
  for (const p of prims) {
    if (p.t === "line") lines.push(p);
    if (p.t !== "text") continue;
    // Two witnesses, the line and its two ticks. A radius or a thickness has no witnesses.
    if (lines.length === 5) out.push({ witness: [lines[0]!, lines[1]!], line: lines[2]!, text: p.value });
    lines = [];
  }
  return out;
}
const long = ({ a, b }: Line): number => Math.hypot(a.x - b.x, a.y - b.y);
const page = (src: string): [number, number] => {
  const [, , w, h] = compile(src, { noCache: true })
    .svg.match(/viewBox="([^"]+)"/)![1]!
    .split(" ")
    .map(Number);
  return [w!, h!];
};

it("starts every witness at a corner of the house, at each quarter turn and mirrored", () => {
  let seen = 0;
  for (const mirror of [false, true])
    for (const quarter of [0, 90, 180, 270])
      for (const off of [-7.5, -5, -1, -0.5, -0.1, -0.01, 0.01, 0.1, 0.5, 1, 5, 7.5]) {
        const corners = turn(OUTER, quarter + off, mirror);
        const drawn = spans(plan("overall", ring(turn(SQUARE, quarter + off, mirror))));
        expect(drawn).toHaveLength(2);
        for (const s of drawn)
          for (const w of s.witness) {
            seen++;
            const gap = Math.min(...corners.map(([x, y]) => Math.hypot(x - w.a.x, y - w.a.y)));
            // At a hair's distance it starts at the corner nearer the chain. That is at most 1/20 of the offset aside.
            expect(gap, `${mirror} ${quarter} ${off}`).toBeLessThan(27);
            // Never longer than the house and the stand-off of the chain.
            expect(long(w), `${mirror} ${quarter} ${off}`).toBeLessThan(4200 + 700);
          }
      }
  expect(seen).toBe(2 * 4 * 12 * 4);
});

it("draws a house 0.1 degrees off square on the page of the square one, in every mode", () => {
  for (const mode of ["overall", "walls", "rooms", "all"])
    for (const off of [0.01, 0.1, -0.1]) {
      const body = (deg: number) =>
        `${ring(turn(TWO_WINGS, deg))}\n  room polygon ${at(turn(TWO_WINGS, deg))} label "厅"\n  window on w at 2000 width 1200`;
      const [w0, h0] = page(plan(mode, body(0)));
      const [w, h] = page(plan(mode, body(off)));
      // No wall is square to a facade any more, so `walls` draws no chain and its page is smaller.
      expect(w - w0, `${mode} ${off}`).toBeLessThan(60);
      expect(h - h0, `${mode} ${off}`).toBeLessThan(60);
      expect(Math.min(w, h), `${mode} ${off}`).toBeGreaterThan(9000);
    }
});

it("keeps the page no larger than it was just past 10 degrees", () => {
  for (const [thickness, width, height] of [
    [200, 6655, 7123],
    [720, 9957, 10_483],
  ] as const) {
    const [w, h] = page(plan("overall", ring(turn(SQUARE, 10.1), thickness)));
    expect(w, `${thickness}`).toBeLessThanOrEqual(width);
    expect(h, `${thickness}`).toBeLessThanOrEqual(height);
  }
});

it("keeps the witness of a room edge out of the wall it ends in", () => {
  const pts = turn(SQUARE, 0.1);
  const drawn = spans(plan("rooms", `${ring(pts)}\n  room polygon ${at(pts)} label ""`));
  expect(drawn.length).toBeGreaterThanOrEqual(6);
  // All start on the outer face by the chain, not across the house: 4 m more.
  for (const s of drawn) for (const w of s.witness) expect(long(w)).toBeLessThan(STAND_OFF);
});

it("holds with a leaning wall, an arc, separate walls, a courtyard and a turned component", () => {
  const sides = turn(SQUARE, 0.1);
  const cases: [string, string, string[]][] = [
    ["walls", "wall exterior thickness 200 { (0,0) (6000,0) (6007,4000) (0,4000) close }", ["200", "6007.18", "200", "3800", "200"]], // biome-ignore format: a table
    ["overall", "wall exterior thickness 200 { (0,0) (6000,10) arc (5993,4010) radius 2500 ccw (-7,4000) close }", ["6445.51", "4210.73"]], // biome-ignore format: a table
    ["overall", sides.map((p, i) => `wall exterior thickness 200 { ${at([p, sides[(i + 1) % 4]!])} }`).join("\n"), ["4207.32", "4207.32"]], // biome-ignore format: a table
    ["overall", `${ring(turn([[0, 0], [9000, 0], [9000, 9000], [0, 9000]], 0.1))}\n${ring(turn([[3000, 3000], [6000, 3000], [6000, 6000], [3000, 6000]], 0.1)).replace("id=w ", "")}`, ["9216.04", "9216.04"]], // biome-ignore format: a table
    [
      "overall",
      `component c() { ${ring(sides)} }\nplace c() as k at (20000.25,300.5) rotate 90 mirror x`,
      ["4207.32", "4207.32"],
    ],
  ];
  for (const [mode, body, figures] of cases) {
    const src = plan(mode, body);
    const drawn = spans(src);
    expect(drawn.map((s) => s.text), body).toEqual(expect.arrayContaining(figures)); // biome-ignore format: a table
    for (const s of drawn) for (const w of s.witness) expect(long(w), body).toBeLessThan(STAND_OFF);
    for (const side of page(src)) expect(side, body).toBeLessThan(14_000);
  }
});

it("starts level with the facade where the tick stands beside no wall", () => {
  // The room runs 3 m past the only wall on both sides: its line is 1700 m off at either end.
  const drawn = spans(
    plan("overall", "room at (-3000,0) size 6000x4000\n  wall exterior thickness 200 { (0,0) (7,4000) }"),
  );
  expect(drawn.map((s) => s.text)).toEqual(["6000", "4000.35"]);
  for (const w of drawn[0]!.witness) expect(long(w)).toBeLessThan(STAND_OFF);
});

it("starts on the house where a nearly square garden wall runs on past the chain", () => {
  // Turned a little, the garden wall spans x = 3000..3014, and the rooms meet at 3007.
  const body = `wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room at (0,0) size 3007x4000\n  room at (3007,0) size 2993x4000
  wall exterior thickness 20 { (3000,4000) (3014,12000) }`;
  const starts = spans(plan("rooms", body)).flatMap((s) => s.witness.map((w) => w.a));
  const meet = starts.filter((p) => p.x === 3007);
  expect(meet.length).toBe(2);
  for (const p of meet) expect(p.y).toBeCloseTo(4100, 6);
});

it("moves nothing on a square house, and no figure or finding on a clearly sloped one", () => {
  const square: string[] = [];
  const sloped: string[] = [];
  for (const mode of ["overall", "walls", "rooms", "all"])
    for (const [shape, thickness] of [
      [SQUARE, 100],
      [TWO_WINGS, 500],
    ] as const)
      for (const deg of [0, 90, 10, 12, 20, 45, 100, 200]) {
        const pts = turn(shape, deg);
        const src = plan(mode, `${ring(pts, thickness)}\n  room polygon ${at(pts)} label "A"`);
        const out = compile(src, { noCache: true });
        expect(out.errors).toEqual([]);
        const facts = [JSON.stringify(out.diagnostics), JSON.stringify(describe(src)), JSON.stringify(lint(src))];
        if (deg % 90 === 0) square.push(out.svg, ...facts);
        else {
          const nodes = (out.scene as Scene).nodes;
          const figures = nodes.flatMap(({ layer, prim }) =>
            layer === "dims" && prim.t === "text" ? [prim.value] : [],
          );
          sloped.push(figures.join(" "), ...facts);
        }
      }
  expect([square.length, sloped.length]).toEqual([4 * 2 * 2 * 4, 4 * 2 * 6 * 4]);
  // Both taken with the compiler before RM9.1120. Where the witness lines of a sloped house start is
  // `test/dims-sloped-facade.test.ts`.
  expect(sha256(square.join("\n"))).toBe("03b9b4e14745a6d098355d98debd03babe918b4bc3334c3d21f2d2a81d484cc8");
  expect(sha256(sloped.join("\n"))).toBe("93066a3835613fad991a81fb76fff8405287ae9edeab40a62c864b05bf989568");
});
