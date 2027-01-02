/**
 * RM9.1084: a thin exterior wall on the chord of a bay does not end the overall dimension. The house is as deep as the
 * thicker facade beside the bay, whatever closes the bay off, as it is with no wall there or a partition (RM-D93).
 */
import { expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

function overall(body: string): string[] {
  const out = compile(`plan "Bay" {\n dims auto overall\n${body}\n}`, { noCache: true });
  expect(out.errors, body).toEqual([]);
  return out.scene!.nodes.flatMap(({ layer, prim }) =>
    layer === "dims" && prim.t === "text" && /^\d/.test(prim.value) ? [prim.value] : [],
  );
}
const wall = (points: string, thickness = 200, category = "exterior"): string =>
  `wall ${category} thickness ${thickness} { ${points} }`;
/** In each of the eight positions, the figures as [across, deep]. */
function everyWay(body: string, want: [string, string]): void {
  for (const angle of [0, 90, 180, 270])
    for (const mirror of ["", "mirror x"])
      expect(
        overall(`component c() {\n${body}\n}\nplace c() as k at (15000.25,8000.5) rotate ${angle} ${mirror}`),
        `${angle} ${mirror}\n${body}`,
      ).toEqual(angle % 180 ? [want[1], want[0]] : want);
}

// Centrelines 0 to 6000 and 0 to 4000, walls of 200: 6200 by 4200 outside. The bay is 2 m wide on the south side.
const ARC = "(4000,4000) arc (2000,4000) radius 1250 cw";
const HALVES = "(4000,4000) arc (3000,4500) radius 1250 cw arc (2000,4000) radius 1250 cw";
const CHORD = "(4000,4000) (2000,4000)";
const houses: Record<string, (arc: string) => string> = {
  "one wall": (arc) => wall(`(0,0) (6000,0) (6000,4000) ${arc} (0,4000) close`),
  "the bay a wall of its own": (arc) =>
    `${wall("(4000,4000) (6000,4000) (6000,0) (0,0) (0,4000) (2000,4000)")}\n${wall(arc)}`,
};
const room = 'room at (2000,0) size 2000x4000 uses living label "客厅"';

for (const [name, house] of Object.entries(houses))
  it(`${name}: 4200 deep behind a chord of any thickness up to the facade's`, () => {
    for (const arc of [ARC, HALVES])
      for (const thickness of [20, 100, 199, 200])
        for (const bay of ["", `\nroom polygon ${arc} label ""`])
          everyWay(`${house(arc)}\n${wall(CHORD, thickness)}\n${room}${bay}`, ["6200", "4200"]);
  });

it("reads a thicker chord, and two bays with facades of their own, at the outermost face", () => {
  expect(overall(`${houses["one wall"]!(ARC)}\n${wall(CHORD, 300)}\n${room}`)).toEqual(["6200", "4250"]);
  const north = "(2000,0) arc (4000,0) radius 1250 cw";
  const both = `${wall(`(0,0) ${north} (6000,0) (6000,4000) ${ARC} (0,4000) close`, 300)}
    ${wall(CHORD, 100)}\n${wall("(2000,0) (4000,0)", 60)}\n${room}`;
  everyWay(both, ["6300", "4300"]);
});

it("takes the facade beside this bay, not a thicker wall elsewhere on the line", () => {
  // The yard wall stands 5 m off on the same line. It is no part of the house.
  const yard = wall("(11000,4000) (14000,4000)", 600);
  expect(overall(`${houses["the bay a wall of its own"]!(ARC)}\n${wall(CHORD, 100)}\n${room}\n${yard}`)[1]).toBe(
    "4200",
  );
});

it("still ends at a thin exterior wall that closes no bay", () => {
  // An apse across the whole end: the wall on its chord is the end of the house.
  const apse = "(6000,4000) arc (0,4000) radius 3000 cw";
  const shell = `${wall(`(0,4000) (0,0) (6000,0) ${apse}`)}\n${wall("(6000,4000) (0,4000)", 100)}`;
  expect(overall(`${shell}\nroom at (0,0) size 6000x4000 label ""`)).toEqual(["6200", "4150"]);
  // No arc at all: a room behind the thin middle of a facade reads as it did.
  const flat = `${wall("(4000,4000) (6000,4000) (6000,0) (0,0) (0,4000) (2000,4000)")}\n${wall(CHORD, 100)}`;
  expect(overall(`${flat}\n${room}`)).toEqual(["6200", "4150"]);
});

it("draws the span, and lint finds no missing one", () => {
  const src = `plan "B" {\n dims auto overall\n${houses["one wall"]!(ARC)}\n${wall(CHORD, 100)}\n${room}\n}`;
  expect(lint(src).map((d) => d.code)).not.toContain("W_OVERALL_NOT_DIMENSIONED");
});
