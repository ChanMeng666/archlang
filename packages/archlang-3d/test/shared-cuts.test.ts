/**
 * Openings that overlap along their wall (card RM9.968): a light over a door, a window over a window, a window that
 * laps the doorway beside it. Every volume here is worked out by hand from the sizes the plan writes.
 */
import { describe, expect, it } from "vitest";
import { buildMesh, type Mesh3D, type MeshNode, type Shell } from "../src/index.js";
import { filledRanges, sharedCells } from "../src/mesh/shared-cuts.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { meshOf } from "./opening-layers.js";
import { inside, type V3 } from "./probe.js";

/** mm³ of closed shells (a tetrahedron under every triangle). */
const volume = (shells: readonly Shell[]): number =>
  Math.round(
    Math.abs(
      shells.reduce((sum, s) => {
        const at = (i: number): V3 => [0, 1, 2].map((k) => (s.positions[3 * i + k] as number) / 1000) as V3;
        let six = 0;
        for (let t = 0; t < s.indices.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => at(s.indices[t + k] as number)) as [V3, V3, V3];
          six +=
            a[0] * (b[1] * c[2] - b[2] * c[1]) +
            a[1] * (b[2] * c[0] - b[0] * c[2]) +
            a[2] * (b[0] * c[1] - b[1] * c[0]);
        }
        return sum + six / 6;
      }, 0),
    ),
  );
const walls = (m: Mesh3D): MeshNode[] => m.nodes.filter((n) => n.kind === "wall");
const shellsOf = (m: Mesh3D): Shell[] => walls(m).flatMap((n) => n.shells);
/** How many wall shells hold the point, mm over the lowest floor. */
const solidAt = (m: Mesh3D, x: number, y: number, z: number): number =>
  shellsOf(m).filter((s) => inside(s, [x * 1000, z * 1000, y * 1000])).length;

/** The eight ways a plan can lie, as the clause that turns it and where it takes a point. */
const WAYS: ReadonlyArray<readonly [string, (x: number, y: number) => [number, number]]> = [
  ["", (x, y) => [x, y]],
  ["rotate 90", (x, y) => [-y, x]],
  ["rotate 180", (x, y) => [-x, -y]],
  ["rotate 270", (x, y) => [y, -x]],
  ["mirror x", (x, y) => [-x, y]],
  ["mirror y", (x, y) => [x, -y]],
  ["rotate 90 mirror x", (x, y) => [-y, -x]],
  ["rotate 90 mirror y", (x, y) => [y, x]],
];
const WALL = "wall id=w exterior thickness 200 { (0,0) (8000,0) }";
const placed = (way: string, ...lines: string[]): Mesh3D =>
  meshOf(`plan "laps" {
  units mm
  component k() {
    ${lines.join("\n    ")}
  }
  place k() as h at (0,0) ${way}
}`).mesh;

/** `hole` in mm³; a point is x along the wall and z, in the middle of its thickness. */
const CASES: ReadonlyArray<{
  name: string;
  lines: string[];
  hole: number;
  open: Array<[number, number]>;
  solid: Array<[number, number]>;
}> = [
  {
    // 1000 × 200 × (2100 + 500)
    name: "a light over a door",
    lines: [
      "door id=d at (2000,0) width 1000 wall w head 2100",
      "window id=l at (2000,0) width 1000 wall w sill 2300 head 2800",
    ],
    hole: 520_000_000,
    open: [
      [2000, 100],
      [1510, 2090],
      [2490, 1000],
      [2000, 2310],
      [2000, 2790],
    ],
    solid: [
      [2000, 2110],
      [2000, 2290],
      [2000, 2810],
      [1490, 1000],
      [2510, 2500],
    ],
  },
  {
    // 1000 × 200 × (800 + 900)
    name: "a window over a window",
    lines: [
      "window id=a at (2000,0) width 1000 wall w sill 400 head 1200",
      "window id=b at (2000,0) width 1000 wall w sill 1500 head 2400",
    ],
    hole: 340_000_000,
    open: [
      [2000, 410],
      [2000, 1190],
      [2000, 1510],
      [2000, 2390],
    ],
    solid: [
      [2000, 390],
      [2000, 1210],
      [2000, 1490],
      [2000, 2410],
    ],
  },
  {
    // 200 × (1000 × 2100 + 600 × 1200): the 200 mm they share is counted once.
    name: "a window that laps the doorway beside it",
    lines: [
      "door id=d at (1500,0) width 1000 wall w head 2100",
      "window id=b at (2200,0) width 800 wall w sill 900 head 2100",
    ],
    hole: 564_000_000,
    open: [
      [1900, 100],
      [1900, 890],
      [1010, 2000],
      [2590, 1000],
    ],
    solid: [
      [2010, 890],
      [2500, 100],
      [1900, 2110],
      [2300, 2110],
    ],
  },
  {
    // 200 × 1000 × (2400 - 900): the two heights run into each other.
    name: "two windows whose heights overlap too",
    lines: [
      "window id=a at (2000,0) width 1000 wall w sill 900 head 2100",
      "window id=b at (2000,0) width 1000 wall w sill 1500 head 2400",
    ],
    hole: 300_000_000,
    open: [
      [2000, 910],
      [2000, 1600],
      [2000, 2390],
    ],
    solid: [
      [2000, 890],
      [2000, 2410],
    ],
  },
  {
    // 200 × (900 × 2100 + 2000 × 400 + 1000 × 700 - 350 × 700)
    name: "three openings, each past the others' sides",
    lines: [
      "door id=d at (2000,0) width 900 wall w head 2100",
      "window id=a at (2000,0) width 2000 wall w sill 2300 head 2700",
      "window id=b at (2600,0) width 1000 wall w sill 1200 head 1900",
    ],
    hole: 629_000_000,
    open: [
      [2000, 100],
      [2300, 1100],
      [2300, 2000],
      [3050, 1500],
      [1010, 2500],
      [2990, 2500],
    ],
    solid: [
      [2800, 1100],
      [2800, 2000],
      [2000, 2200],
      [1200, 2200],
      [3050, 2500],
      [2300, 2200],
      [2800, 2290],
    ],
  },
  {
    // 200 × (2000 × 600 + 1000 × 700 + 1000 × 900)
    name: "a wide window with another height over each half",
    lines: [
      "window id=a at (2000,0) width 2000 wall w sill 900 head 1500",
      "window id=l at (1500,0) width 1000 wall w sill 1700 head 2400",
      "window id=r at (2500,0) width 1000 wall w sill 1800 head 2700",
    ],
    hole: 560_000_000,
    open: [
      [1010, 1000],
      [2990, 1400],
      [1900, 1710],
      [1900, 2390],
      [2100, 1810],
      [2100, 2690],
    ],
    solid: [
      [2000, 1600],
      [1900, 1690],
      [1900, 2410],
      [2100, 1790],
      [2100, 2710],
      [1500, 890],
    ],
  },
];

describe("openings that overlap along their wall (card RM9.968)", () => {
  for (const c of CASES)
    it(`${c.name}: the holes are open and the rest is wall once, in all eight directions`, () => {
      for (const [way, to] of WAYS) {
        const whole = volume(shellsOf(placed(way, WALL)));
        // Neither the wall's own order nor the openings' decides what is built.
        for (const lines of [c.lines, [...c.lines].reverse()]) {
          const m = placed(way, WALL, ...lines);
          expect(whole - volume(shellsOf(m)), `${way}: the hole`).toBe(c.hole);
          for (const [x, z] of c.open) expect(solidAt(m, ...to(x, 30), z), `${way}: open at ${x}, ${z}`).toBe(0);
          for (const [x, z] of c.solid) expect(solidAt(m, ...to(x, 30), z), `${way}: wall at ${x}, ${z}`).toBe(1);
          expect(checkShells(m).ok).toBe(true);
        }
      }
    });

  it("a curved wall: two windows over each other, and one that laps the other's side", () => {
    // A quarter circle of radius 5000 on the wall's centreline. A window 1200 wide there takes an angle of
    // 2 asin(600 / 5000) = 0.240580, and 0.240580 × 5000 × 200 = 240,580 mm² of the plan.
    const arc = "wall id=w exterior thickness 200 { (0,0) arc (5000,5000) radius 5000 cw }";
    const mid = (a: number): string => `(${(5000 * Math.sin(a)).toFixed(3)},${(5000 - 5000 * Math.cos(a)).toFixed(3)})`;
    const [a, b] = [Math.PI / 4, Math.PI / 4 + 0.12];
    const at = (turn: number): [number, number] => [5000 * Math.sin(turn), 5000 - 5000 * Math.cos(turn)];
    for (const [way, to] of WAYS) {
      const whole = volume(shellsOf(placed(way, arc)));
      const over = placed(
        way,
        arc,
        `window id=a at ${mid(a)} width 1200 wall w sill 400 head 1200`,
        `window id=b at ${mid(a)} width 1200 wall w sill 1500 head 2400`,
      );
      // 240,580 × (800 + 900); the chords take off less than 0.1 %.
      expect(Math.abs(whole - volume(shellsOf(over)) - 408_986_000), way).toBeLessThan(900_000);
      for (const z of [600, 2000]) expect(solidAt(over, ...to(...at(a)), z), `${way} ${z}`).toBe(0);
      for (const z of [200, 1350, 2700]) expect(solidAt(over, ...to(...at(a)), z), `${way} ${z}`).toBe(1);
      const beside = placed(
        way,
        arc,
        `door id=d at ${mid(a)} width 1200 wall w head 2100`,
        `window id=b at ${mid(b)} width 1200 wall w sill 900 head 2400`,
      );
      // The door 240,580 × 2100; the window's other 0.12 of arc, 120,000 mm², × 1500; and 300 over the door where
      // the two share 120,580 mm².
      expect(Math.abs(whole - volume(shellsOf(beside)) - 721_392_000), way).toBeLessThan(1_500_000);
      for (const z of [100, 2000, 2300]) expect(solidAt(beside, ...to(...at(a + 0.06)), z), `${way} ${z}`).toBe(0);
      expect(solidAt(beside, ...to(...at(b + 0.06)), 800), way).toBe(1);
      expect(solidAt(beside, ...to(...at(a - 0.06)), 2300), way).toBe(1);
      expect(checkShells(over).ok && checkShells(beside).ok).toBe(true);
    }
  });

  it("under a pitched roof the top of the upper window's lintel is the slope's", () => {
    const roofed = (...lines: string[]): Mesh3D =>
      meshOf(`plan "gable" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  ${lines.join("\n  ")}
  roof overhang 300 wall w ridge x pitch 40 eaves 2700
}`).mesh;
    const m = roofed(
      "window id=a at (0,3000) width 1000 wall w sill 400 head 1200",
      "window id=b at (0,3000) width 1000 wall w sill 1500 head 2400",
    );
    // 1000 × 200 × (800 + 900), to the micrometre the slope's corners are rounded to.
    expect(Math.abs(volume(shellsOf(roofed())) - volume(shellsOf(m)) - 340_000_000)).toBeLessThan(1000);
    for (const z of [600, 2000]) expect(solidAt(m, 0, 3010, z)).toBe(0);
    for (const z of [200, 1350, 2700, 5000]) expect(solidAt(m, 0, 3010, z)).toBe(1);
  });

  it("a wall partly under the slab above: each part of the shared cut keeps its own top", () => {
    const house = (...lines: string[]): Mesh3D =>
      meshOf(`plan "set back" {
  units mm
  level 1 "Ground" height 3000 {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000
    ${lines.join("\n    ")}
  }
  level 2 "Upper" height 3000 {
    wall id=u exterior thickness 200 { (0,0) (4000,0) (4000,6000) (0,6000) close }
    room id=loft at (0,0) size 4000x6000
  }
}`).mesh;
    const m = house(
      "window id=a at (4100,0) width 2000 wall w sill 400 head 1200",
      "window id=b at (4100,0) width 2000 wall w sill 1500 head 2400",
    );
    // 2000 × 200 × (800 + 900)
    expect(volume(shellsOf(house())) - volume(shellsOf(m))).toBe(680_000_000);
    for (const x of [3500, 4900]) {
      for (const z of [600, 2000]) expect(solidAt(m, x, 30, z), `${x} ${z}`).toBe(0);
      for (const z of [200, 1350, 2700]) expect(solidAt(m, x, 30, z), `${x} ${z}`).toBe(1);
    }
  });

  it("two walls drawn over each other, the door in one and the light over it in the other", () => {
    const m = meshOf(`plan "party" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=g exterior thickness 200 { (8000,0) (12000,0) (12000,6000) (8000,6000) close }
  door id=d at (8000,3000) width 1000 wall w
  window id=l at (8000,3000) width 1000 wall g sill 2300 head 2800
}`).mesh;
    for (const z of [100, 2000, 2500]) expect(solidAt(m, 8030, 3010, z), `${z}`).toBe(0);
    for (const z of [2200, 2900]) expect(solidAt(m, 8030, 3010, z), `${z}`).toBe(1);
  });

  it("openings that only touch, or stand apart, are left to be built as they were", () => {
    const { scene } = meshOf(`plan "apart" {
  units mm
  ${WALL}
  window id=a at (2000,0) width 1000 wall w
  window id=b at (3000,0) width 1000 wall w
  door id=d at (5000,0) width 900 wall w
}`);
    const openings = scene.levels[0]?.openings ?? [];
    expect(openings).toHaveLength(3);
    const cells = sharedCells(
      openings,
      (o) => [{ poly: { outer: o.cut }, stop: false }],
      new SlabCuts(),
      undefined,
      () => expect.unreachable(),
    );
    expect(cells.size).toBe(0);
  });

  it("past the limit on the work the overlapping openings are named, and none is half cut", () => {
    const { scene } = meshOf(`plan "spent" {
  units mm
  ${CASES[0]?.lines.reduce((s, l) => `${s}\n  ${l}`, WALL)}
}`);
    const spent = new SlabCuts();
    while (spent.charge(50_000_000));

    const told: string[] = [];
    const cells = sharedCells(
      scene.levels[0]?.openings ?? [],
      (o) => [{ poly: { outer: o.cut }, stop: false }],
      spent,
      undefined,
      (o, why) => told.push(`${o.id} ${why}`),
    );
    expect([cells.size, told.sort()]).toEqual([0, ["d work", "l work"]]);
    expect(buildMesh(scene).assumptions.some((a) => a.rule === "opening-overlap-not-cut")).toBe(false);
  });

  it.each(["work", "cut"] as const)("the ledger says why an overlap is not parted: %s", (why) => {
    const { scene } = meshOf(`plan "why" {
  units mm
  ${CASES[0]?.lines.reduce((s, l) => `${s}\n  ${l}`, WALL)}
}`);
    const { charge, cut } = SlabCuts.prototype;
    if (why === "work") SlabCuts.prototype.charge = () => false;
    else SlabCuts.prototype.cut = () => null;
    try {
      const told = buildMesh(scene).assumptions.filter((a) => a.rule === "opening-overlap-not-cut");
      const end = why === "work" ? "past the limit on the work" : "the part they share could not be cut out";
      expect(told.map((a) => a.id).sort()).toEqual(["d", "l"]);
      for (const a of told) expect(String(a.value).endsWith(`: ${end}`)).toBe(true);
    } finally {
      Object.assign(SlabCuts.prototype, { charge, cut });
    }
  });

  it("two walls of different heights, one under a slope: the higher at each place is built over the openings", () => {
    // `w` follows the roof: 2750 - 150 at its outer face, x = -100, and up 1 in 1. `g`, drawn over it, is 3000 high.
    const party = (wide: number, ...lines: string[]): Mesh3D =>
      meshOf(`plan "party" {
  units mm
  wall id=w exterior thickness ${wide} { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=g partition thickness ${wide} height 3000 { (0,1000) (0,5000) }
  room id=r at (0,0) size 8000x6000
  ${lines.join("\n  ")}
  roof overhang 300 wall w ridge y pitch 45 eaves 2750
}`).mesh;
    const openings = [
      "door id=d at (0,3000) width 1000 wall w",
      "window id=l at (0,3000) width 1000 wall g sill 2300 head 2550",
    ];
    const thin = party(200, ...openings);
    for (const x of [-90, 0, 90]) {
      for (const z of [100, 2000, 2400]) expect(solidAt(thin, x, 3010, z), `${x} ${z}`).toBe(0);
      for (const z of [2200, 2570, 2650, 2990]) expect(solidAt(thin, x, 3010, z), `${x} ${z}`).toBe(1);
    }
    // 800 thick, `w` passes 3000 at x = 0: `g` has the outer half of the cut and `w` the inner.
    const thick = party(800, ...openings);
    expect(checkShells(thick).failures).toEqual([]);
    for (const [x, top] of [
      [-380, 3000],
      [-20, 3000],
      [20, 3020],
      [380, 3380],
    ] as const) {
      expect(solidAt(thick, x, 3010, top - 10), `${x}`).toBe(1);
      expect(solidAt(thick, x, 3010, top + 10), `${x}`).toBe(0);
    }
  });

  it.each(["work", "cut"] as const)("a part two walls share that is not divided along the slope is told: %s", (why) => {
    const { scene } = meshOf(`plan "party" {
  units mm
  wall id=w exterior thickness 800 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=g partition thickness 800 height 3000 { (0,1000) (0,5000) }
  room id=r at (0,0) size 8000x6000
  door id=d at (0,3000) width 1000 wall w
  window id=l at (0,3000) width 1000 wall g sill 2300 head 2550
  roof overhang 300 wall w ridge y pitch 45 eaves 2750
}`);
    const told = () => buildMesh(scene).assumptions.filter((a) => a.rule === "opening-overlap-not-cut");
    expect(told()).toEqual([]);
    const { cut, charge } = SlabCuts.prototype;
    // Of all the cuts, the one that divides the shared part between the walls.
    SlabCuts.prototype.cut = function (...args) {
      if (!new Error().stack?.includes("lapWalls")) return cut.apply(this, args);
      if (why === "work") charge.call(this, Number.POSITIVE_INFINITY);
      return null;
    };
    try {
      const end = why === "work" ? "past the limit on the work" : "the part they share could not be cut out";
      expect(told().map((a) => [a.id, a.value])).toEqual(
        ["d", "l"].map((id) => [id, `filled by wall w alone, though another wall is higher over a part of it: ${end}`]),
      );
      expect(checkShells(buildMesh(scene)).failures).toEqual([]);
    } finally {
      SlabCuts.prototype.cut = cut;
    }
  });

  it("two openings end to end that leave a flat roof's whole thickness open count as open there", () => {
    const plan = (lines: string): string => `plan "flat" {
  units mm
  height 3000
  wall id=w exterior thickness 200 { (8000,6000) (0,6000) (0,0) (8000,0) }
  wall id=t exterior thickness 200 height 4000 { (8000,0) (8000,6000) }
  room id=r at (0,0) size 8000x6000
  ${lines}
}`;
    const roofed = (lines: string): string[] =>
      meshOf(plan(lines))
        .mesh.nodes.filter((n) => n.kind === "roof")
        .flatMap((n) => n.shells.map((s) => JSON.stringify(s.positions)));
    const one = roofed("window id=a at (8000,3000) width 1000 wall t sill 2900 head 3300");
    const two = roofed(
      "window id=a at (8000,3000) width 1000 wall t sill 2900 head 3080\n  window id=b at (8000,3000) width 1000 wall t sill 3080 head 3300",
    );
    expect(two).toEqual(one);
    expect(one).not.toEqual(roofed(""));
  });

  it("what is left between ranges that overlap, touch, or reach past the top", () => {
    expect(filledRanges(0, 3000, [])).toEqual([[0, 3000]]);
    expect(
      filledRanges(0, 3000, [
        [1500, 2400],
        [400, 1200],
      ]),
    ).toEqual([
      [0, 400],
      [1200, 1500],
      [2400, 3000],
    ]);
    expect(
      filledRanges(0, 3000, [
        [0, 2100],
        [900, 2100],
        [2100, 2500],
      ]),
    ).toEqual([[2500, 3000]]);
    expect(
      filledRanges(-500, 2000, [
        [300, 2600],
        [700, 700],
      ]),
    ).toEqual([[-500, 300]]);
    expect(filledRanges(2000, 2000, [[0, 100]])).toEqual([]);
  });
});
