/** `W_DIM_INSIDE` reads the building, not the box round it (card RM9.530). */

import { describe, expect, it } from "vitest";
import { compile, type Diagnostic, lint as lintPlan } from "../src/index.js";
import { TURNS } from "./helpers/turned-plan.js";

/** `lint()`, on a plan that compiles: a plan with an error lints to nothing, which would read as silence. */
const lint = (src: string): Diagnostic[] => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lintPlan(src);
};

type P = readonly [number, number];
const L: readonly P[] = [
  [0, 0],
  [8000, 0],
  [8000, 4000],
  [4000, 4000],
  [4000, 8000],
  [0, 8000],
];
const inside = (body: string): Diagnostic[] =>
  lint(`plan "P" {\n  units mm\n${body}\n}`).filter((d) => d.code === "W_DIM_INSIDE");
const pt = ([x, y]: P): string => `(${x},${y})`;

describe.each(TURNS)("an L-shaped house, %s", (_name, turn) => {
  const t = ([x, y]: P): P => {
    const [a, b] = turn(x, y);
    return [a + 0, b + 0];
  };
  // A mirror flips a dimension's left normal, so its endpoints are written the other way round.
  const [[xx, xy], [yx, yy]] = [turn(1, 0), turn(0, 1)];
  const mirrored = xx * yy - xy * yx < 0;
  const dim = (a: P, b: P, offset: number): string => {
    const [p, q] = mirrored ? [b, a] : [a, b];
    return `dim ${pt(t(p))}->${pt(t(q))} offset ${offset}`;
  };
  const house = (d: string): string =>
    `room id=l polygon ${L.map((p) => pt(t(p))).join(" ")} uses living\nwalls from rooms exterior 300 partition 100\n${d}`;

  it("a line in the notch reads outside", () => {
    expect(inside(house(dim([4150, 4150], [8150, 4150], 500)))).toEqual([]);
  });
  it("the same dimension the wrong way round reads inside, and its swap takes it to the notch", () => {
    const ds = inside(house(dim([8150, 4150], [4150, 4150], 1000)));
    expect(ds).toHaveLength(1);
    expect(ds[0]!.fixes).toHaveLength(1);
  });
  it("a line across the floor still reports, with no swap to offer", () => {
    const ds = inside(house(dim([500, 2000], [3500, 2000], 300)));
    expect(ds).toHaveLength(1);
    expect(ds[0]!.fixes ?? []).toEqual([]);
  });
});

describe("the edge of the building", () => {
  const house = (offset: number): string =>
    `room id=l polygon ${L.map(pt).join(" ")} uses living\nwalls from rooms exterior 300 partition 100\ndim (4500,4000)->(7500,4000) offset ${offset}`;
  it("a line in the wall's thickness is on the building, one past its face is not", () => {
    // The wall along y 4000 is 300 thick: its outer face stands at y 4150.
    expect(inside(house(100))).toHaveLength(1);
    expect(inside(house(150))).toHaveLength(1);
    expect(inside(house(151))).toEqual([]);
  });
});

describe("open ground the box holds", () => {
  it("a courtyard walled round, and the gap between two buildings", () => {
    const ring = `wall exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }
wall exterior thickness 300 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
room id=n at (0,0) size 9000x3000 uses living
room id=s at (0,6000) size 9000x3000 uses hall
room id=w at (0,3000) size 3000x3000 uses hall
room id=e at (6000,3000) size 3000x3000 uses hall`;
    expect(inside(`${ring}\ndim (3500,4000)->(5500,4000) offset 300`)).toEqual([]);
    expect(inside(`${ring}\ndim (500,4000)->(2500,4000) offset 300`)).toHaveLength(1);
    const two = `room id=a at (0,0) size 3000x6000 uses living
room id=b at (9000,0) size 3000x6000 uses living`;
    expect(inside(`${two}\ndim (3500,2000)->(8500,2000) offset 300`)).toEqual([]);
  });
});

describe.each(TURNS)("a U-shaped house, %s", (_name, turn) => {
  const U: readonly P[] = [
    [0, 0],
    [12000, 0],
    [12000, 9000],
    [9000, 9000],
    [9000, 3000],
    [3000, 3000],
    [3000, 9000],
    [0, 9000],
  ];
  const at = ([x, y]: P): string => {
    const [a, b] = turn(x, y);
    return pt([a + 0, b + 0]);
  };
  const [[xx, xy], [yx, yy]] = [turn(1, 0), turn(0, 1)];
  const [from, to]: P[] =
    xx * yy - xy * yx < 0
      ? [
          [12000, 9000],
          [0, 9000],
        ]
      : [
          [0, 9000],
          [12000, 9000],
        ];
  const house = (d: string): string =>
    `room id=l polygon ${U.map(at).join(" ")} uses living\nwalls from rooms exterior 300 partition 100\n${d}`;

  it("a line from wing to wing crosses both floors, though its middle is in the court", () => {
    const ds = inside(house(`dim ${at(from!)}->${at(to!)} offset -3000`));
    expect(ds).toHaveLength(1);
    // The other side of it is outside, so the swap is offered.
    expect(ds[0]!.fixes).toHaveLength(1);
    expect(inside(house(`dim ${at(from!)}->${at(to!)} offset 3000`))).toEqual([]);
  });
  it("one that measures the court alone is outside", () => {
    const [a, b]: P[] =
      from![0] === 0
        ? [
            [3200, 9000],
            [8800, 9000],
          ]
        : [
            [8800, 9000],
            [3200, 9000],
          ];
    expect(inside(house(`dim ${at(a!)}->${at(b!)} offset -3000`))).toEqual([]);
  });
  it("no swap where the line would cross the wings on its other side too", () => {
    const ds = inside(house(`dim ${at([from![0], 6000])}->${at([to![0], 6000])} offset 1000`));
    expect(ds).toHaveLength(1);
    expect(ds[0]!.fixes ?? []).toEqual([]);
    expect(ds[0]!.hints?.[0]).toContain("runs THROUGH the building");
  });
  it("wings narrower than a quarter of the line are read too", () => {
    const W: readonly P[] = [
      [0, 0],
      [14000, 0],
      [14000, 9000],
      [11000, 9000],
      [11000, 3000],
      [3000, 3000],
      [3000, 9000],
      [0, 9000],
    ];
    const [a, b]: P[] = [from!, to!].map(([x, y]): P => [x === 0 ? 0 : 14000, y]);
    const wide = (offset: number): Diagnostic[] =>
      inside(
        `room id=l polygon ${W.map(at).join(" ")} uses living\nwalls from rooms exterior 300 partition 100\ndim ${at(a!)}->${at(b!)} offset ${offset}`,
      );
    expect(wide(-3000)).toHaveLength(1);
    expect(wide(-3000)[0]!.fixes).toHaveLength(1);
    expect(wide(3000)).toEqual([]);
  });
});
