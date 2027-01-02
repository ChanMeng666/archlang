/**
 * RM9.1023: `swing into <room>` and `swing inward|outward` beside a polygon room too shallow for the
 * point one wall thickness off the centreline. The side comes from the wall's drawn faces and the
 * room's own edges, so a thin wall answers as a thick one does.
 *
 * The expected word never comes from the compiler: `in` is the right of the wall's drawn direction
 * on the page, and the room's side is authored, so the frame's handedness alone decides it.
 */
import { expect, it } from "vitest";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAll, resolvePlan } from "../src/resolve-full.js";
import { NULL_WORLD } from "../src/world.js";

type XY = readonly [number, number];
type Frame = { i: number; flip: boolean; at: (u: number, v: number) => string };

/** The eight quarter-turns and mirrors, on the axes or sloped by an exact 3-4-5 triangle. */
const frames = (sloped: boolean): Frame[] =>
  Array.from({ length: 8 }, (_, i) => ({
    i,
    flip: [1, 2, 4, 7].includes(i),
    at: (u: number, v: number) => {
      let [x, y] = sloped ? [0.8 * u - 0.6 * v, 0.6 * u + 0.8 * v] : [u, v];
      if (i & 1) x = -x;
      if (i & 2) y = -y;
      if (i & 4) [x, y] = [y, x];
      return `(${+x.toFixed(6)},${+y.toFixed(6)})`;
    },
  }));

const THICK = [60, 100, 300, 399, 400, 600];

function read(body: string): { swing?: string; codes: (string | undefined)[] } {
  const { ir, diagnostics } = resolvePlan(`plan "P" {\n  units mm\n${body}\n}`);
  const door = ir?.elements.find((e) => e.kind === "door");
  return { swing: door?.swing, codes: diagnostics.map((d) => d.code) };
}

/** Every word on one wall and room, against the side the room was authored on. */
function check(wall: string, room: string, door: string, inSide: boolean, name: string): void {
  const side = inSide ? "in" : "out";
  const other = inSide ? "out" : "in";
  for (const [word, want] of [
    ["into r", side],
    ["inward", side],
    ["outward", other],
  ] as const)
    expect(read(`  ${wall}\n  ${room}\n  door id=d ${door} width 800 swing ${word}`), `${name}: ${word}`).toEqual({
      swing: want,
      codes: [],
    });
}

const ring = (f: Frame, pts: readonly XY[]): string => `polygon ${pts.map(([u, v]) => f.at(u, v)).join(" ")}`;

for (const sloped of [false, true])
  it(`a shallow polygon room on a ${sloped ? "sloped" : "straight"} wall, in eight frames`, () => {
    // From the wall's centreline, from its face, and just off the face.
    for (const f of frames(sloped))
      for (const t of THICK)
        for (const side of [1, -1])
          for (const [from, to] of [
            [0, t / 2 + 20],
            [t / 2, t / 2 + 20],
            [t / 2, t / 2 + 0.5],
            [t / 2 + 5, t / 2 + 20],
            [t / 2, t * 0.95],
            [t / 2, 3000],
          ] as const) {
            const wall = `wall id=w partition thickness ${t} { ${f.at(0, 0)} ${f.at(4000, 0)} }`;
            const pts: XY[] = [
              [0, side * from],
              // One vertex more than the shape needs, on the edge by the door.
              [2000, side * from],
              [4000, side * from],
              [4000, side * to],
              [0, side * to],
            ];
            const inSide = (side === 1) !== f.flip;
            check(wall, `room id=r ${ring(f, pts)}`, "on w at 50%", inSide, `${f.i} ${t} ${side} ${from}-${to}`);
          }
  });

it("a shallow room inside or outside a curved wall, in eight frames", () => {
  for (const f of frames(false))
    for (const t of [100, 300, 400])
      for (const outside of [true, false])
        for (const depth of [20, t * 0.45]) {
          // The wall runs left to right over the top of a 5000 mm circle: clockwise on the page.
          const turn = (flip: boolean) => (flip !== f.flip ? "ccw" : "cw");
          const near = outside ? 5000 + t / 2 : 5000 - t / 2;
          const far = outside ? near + depth : near - depth;
          const end = (r: number, s: number) => f.at(s * 0.6 * r, -0.8 * r);
          const wall = `wall id=w partition thickness ${t} { ${end(5000, -1)} arc ${end(5000, 1)} radius 5000 ${turn(false)} }`;
          const room =
            `room id=r polygon ${end(near, -1)} arc ${end(near, 1)} radius ${near} ${turn(false)} ` +
            `${end(far, 1)} arc ${end(far, -1)} radius ${far} ${turn(true)}`;
          // Right of a clockwise run is the inside of the circle.
          check(wall, room, "on w at 50%", !outside !== f.flip, `${f.i} ${t} ${outside} ${depth}`);
        }
});

it("floor on both faces, or only inside the wall's own body, is no side", () => {
  const poly = (id: string, a: number, b: number) =>
    `  room id=${id} polygon (0,${a}) (4000,${a}) (4000,${b}) (0,${b})\n`;
  for (const t of THICK) {
    const wall = `  wall id=w partition thickness ${t} { (0,0) (4000,0) }\n`;
    const inward = (rooms: string) => read(`${wall}${rooms}  door id=d on w at 50% width 800 swing inward`);
    const h = t / 2;
    expect(inward(poly("a", h, h + 20) + poly("b", -h - 20, -h)).codes, `${t} both`).toContain("E_SWING_SIDE");
    expect(inward(poly("a", 0, h)).codes, `${t} body`).toContain("E_SWING_SIDE");
    // Floor at the face wins over floor off the other face; of two at the face, the one that goes on.
    expect(inward(poly("a", h, h + 20) + poly("b", -3000, -h - 5)).swing, `${t} gap`).toBe("in");
    expect(inward(poly("a", h, h + 20) + poly("b", -3000, -h)).swing, `${t} deep`).toBe("out");
    // A rectangle on the other side is floor too.
    const box = `  room id=b at (0,${-h - 3000}) size 4000x3000\n`;
    expect(inward(poly("a", h, h + 20) + box).swing, `${t} box`).toBe("out");
  }
});

it("a garage door's panel parks over the shallow room", () => {
  for (const t of THICK)
    for (const [side, swing] of [
      [1, "in"],
      [-1, "out"],
    ] as const) {
      const room = `room id=r polygon (0,${(side * t) / 2}) (4000,${(side * t) / 2}) (4000,${side * (t / 2 + 20)}) (0,${side * (t / 2 + 20)})`;
      const wall = `wall id=w partition thickness ${t} { (0,0) (4000,0) }`;
      expect(read(`  ${wall}\n  ${room}\n  door garage id=d on w at 50% width 2400`).swing, `${t} ${side}`).toBe(swing);
    }
});

it("a shallow room in a component placed under every frame, and two rooms of one wall", () => {
  const places = [0, 90, 180, 270].flatMap((r) => [`rotate ${r}`, `rotate ${r} mirror x`]);
  for (const place of places) {
    const body = (word: string) =>
      `  component c() {\n    wall id=w partition thickness 300 { (0,0) (4000,0) }\n` +
      `    room id=r polygon (0,0) (4000,0) (4000,290) (0,290)\n` +
      `    door id=d on w at 50% width 800 swing ${word}\n  }\n  place c() as p at (9000,9000) ${place}`;
    const hand = read(body("in"));
    expect(read(body("inward")), place).toEqual(hand);
    expect(read(body("into r")), place).toEqual(hand);
  }
});

it("a round room behind a thin curved wall, with the door half way along a chord of its ring", () => {
  // A 7.5 degree chord of a 4994 mm circle falls 10.7 mm short of it at its middle: nearly the whole wall.
  for (const f of frames(false))
    for (const t of [12, 60, 300, 400])
      for (const mid of [-93.75, -86.25, -48.75]) {
        const p = (deg: number): XY => [5000 * Math.cos((deg * Math.PI) / 180), 5000 * Math.sin((deg * Math.PI) / 180)];
        const wall = `wall id=w partition thickness ${t} { ${f.at(...p(mid - 20))} arc ${f.at(...p(mid + 20))} radius 5000 ${f.flip ? "ccw" : "cw"} }`;
        check(wall, `room id=r circle at (0,0) radius ${5000 - t / 2}`, "on w at 50%", !f.flip, `${f.i} ${t} ${mid}`);
      }
});

it("a thin wall is read as drawn in feet and inches too", () => {
  // Room `a` is drawn 5 mm off the face. A literal in inches elsewhere must not bring it nearer.
  const src = (height: string) =>
    `  wall id=w partition thickness 102 { (0,2489) (4000,2489) }\n` +
    `  room id=a polygon (0,2545) (4000,2545) (4000,5000) (0,5000)\n` +
    `  room id=b polygon (0,0) (4000,0) (4000,2438) (0,2438)\n  room id=c at (9000,0) size 3000x${height}\n` +
    `  door id=d on w at 50% width 800 swing inward`;
  expect(read(src("2540"))).toEqual({ swing: "out", codes: [] });
  expect(read(src("100in"))).toEqual({ swing: "out", codes: [] });
});

it("every door's look at the rooms is charged, past a fixed amount for the group", () => {
  const steps = (doors: number, ring: boolean) => {
    const rooms = Array.from({ length: 100 }, (_, i) => {
      const x = i * 50;
      return ring && i > 0
        ? `  room polygon (${x},9000) (${x + 50},9000) (${x + 50},9050) (${x},9050)`
        : `  room at (${x},9000) size 50x50`;
    });
    const on = Array.from({ length: doors }, (_, i) => `  door on w at ${500 + i * 900} width 800 swing inward`);
    const { plan } = parse(
      `plan "P" {\n  units mm\n  wall id=w partition thickness 100 { (0,0) (60000,0) }\n  room at (0,0) size 60000x3000\n${[...rooms, ...on].join("\n")}\n}`,
      BUILTIN_REGISTRY,
    );
    clearResolveCache();
    return evaluationSteps(resolveAll(plan!, BUILTIN_REGISTRY, NULL_WORLD));
  };
  const perDoors = (ring: boolean) => steps(60, ring) - steps(20, ring);
  // 101 rooms looked at by each of 40 more doors, at 14 reads a step.
  expect(perDoors(true) - perDoors(false)).toBeGreaterThanOrEqual(Math.floor((40 * 101) / 14));
});

it("RM9.1066: a rectangle shallower than its wall is thick, in the eight frames", () => {
  const box = (f: Frame, [u0, v0]: XY, [u1, v1]: XY): string => {
    const at = ([u, v]: XY) => f.at(u, v).slice(1, -1).split(",").map(Number) as [number, number];
    const [p, q] = [at([u0, v0]), at([u1, v1])];
    const [x, y] = [Math.min(p[0], q[0]), Math.min(p[1], q[1])];
    return `at (${x},${y}) size ${Math.abs(p[0] - q[0])}x${Math.abs(p[1] - q[1])}`;
  };
  let read0 = 0;
  for (const f of frames(false))
    for (const t of THICK)
      for (const side of [1, -1])
        for (const [from, to] of [
          // Inside the wall's half, to its face, past it, and from the face on.
          [0, t / 4],
          [0, t / 2],
          [0, (3 * t) / 4],
          [0, t - 1],
          [0, t + 1],
          [t / 2, t / 2 + 20],
        ] as const) {
          const wall = `wall id=w exterior thickness ${t} { ${f.at(0, 0)} ${f.at(4000, 0)} }`;
          const room = `room id=r ${box(f, [0, side * from], [4000, side * to])}`;
          const name = `${f.i} ${t} ${side} ${from}..${to}`;
          check(wall, room, "on w at 50%", (side === 1) !== f.flip, name);
          read0++;
        }
  expect(read0).toBe(8 * THICK.length * 2 * 6);
});

it("RM9.1066: floor on both faces still has no inside, and a room beside the doorway gives none", () => {
  const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
  const inward = (rooms: string) =>
    read(`  ${wall}\n  ${rooms}\n  door on w at 2000 from start width 800 swing inward`);
  expect(inward("room at (0,0) size 4000x150\n  room at (0,-150) size 4000x150").codes).toEqual(["E_SWING_SIDE"]);
  expect(inward("room at (0,0) size 1950x150").codes).toEqual(["E_SWING_SIDE"]);
  expect(inward("room at (0,-75) size 4000x150").codes).toEqual(["E_SWING_SIDE"]);
  // A curved wall: the normal at the door, not the chord's. The room lies in the wall's half, above its crown.
  const arc = "wall id=w exterior thickness 400 { (0,3000) arc (6000,3000) radius 3000 cw }";
  const on = (y: number) =>
    read(`  ${arc}\n  room at (2000,${y}) size 2000x150\n  door on w at 50% width 800 swing inward`);
  const [above, below] = [on(-150), on(0)];
  expect([above.codes, below.codes]).toEqual([[], []]);
  expect(above.swing).not.toBe(below.swing);
});

/** The door's side in a plan, and in the same plan drawn through a component placed in each frame `turn` names. */
const sides = (body: string): (string | undefined)[] => [
  read(body).swing,
  ...["", " rotate 90", " rotate 180", " rotate 270"].map(
    (turn) => read(`  component c() {\n${body}\n  }\n  place c() as u at (20000,20000)${turn}`).swing,
  ),
];

it("RM9.1066: a garage door follows a rectangle that ends short of the probe, and no other", () => {
  const wall = "wall id=w exterior thickness 200 { (0,0) (6000,0) }";
  const garage = (room: string) => `  ${wall}\n  room ${room}\n  door garage on w at 50% width 2400`;
  // A wall drawn to the right has its `out` side above it, so a shallow room there takes the panel.
  expect(sides(garage("at (0,-150) size 6000x150"))).toEqual(Array(5).fill("out"));
  expect(sides(garage("at (0,0) size 6000x150"))).toEqual(Array(5).fill("in"));
  // A deep room stands 250 off the wall's line, past the point 200 off it that is read: as before, no side.
  const off = "at (0,-3250) size 6000x3000";
  expect(sides(garage(off))).toEqual(Array(5).fill("in"));
  expect(read(`  ${wall}\n  room ${off}\n  door on w at 50% width 900 swing inward`).codes).toEqual(["E_SWING_SIDE"]);
});

it("RM9.1066: a four-panel glazed_sliding door reads the same side", () => {
  const wall = "wall id=w exterior thickness 200 { (0,0) (6000,0) }";
  const patio = (room: string) => `  ${wall}\n  room ${room}\n  door glazed_sliding on w at 50% width 2700 slide both`;
  expect(sides(patio("at (0,-150) size 6000x150"))).toEqual(Array(5).fill("out"));
  expect(sides(patio("at (0,-3250) size 6000x3000"))).toEqual(Array(5).fill("in"));
});
