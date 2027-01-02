/**
 * The last places where the daylight of a glazed door and of the window in its place, and the rooms the door and
 * window schedule names, came out wrong (cards RM9.905, RM9.906 and RM9.946): a wall close in front of the
 * glass, a thick sloping wall, a room shallower than its wall is thick, and a room named for what it has.
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_TOL } from "../src/analyze.js";
import { otherLight } from "../src/analyze/daylight.js";
import { roomBox } from "../src/analyze/rooms.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { compile, describe as describePlan, ERROR_CATALOG, lint } from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { resolvePlan } from "../src/resolve-full.js";

type P = readonly [number, number];
const FRAMES: readonly (readonly [string, (p: P) => P])[] = [
  ["as written", (p) => p],
  ["turned 90", ([x, y]) => [-y, x]],
  ["turned 180", ([x, y]) => [-x, -y]],
  ["turned 270", ([x, y]) => [y, -x]],
  ["mirrored", ([x, y]) => [-x, y]],
  ["mirrored, turned 90", ([x, y]) => [-y, -x]],
  ["mirrored, turned 180", ([x, y]) => [x, -y]],
  ["transposed", ([x, y]) => [y, x]],
];
/** Turned, and every coordinate rounded to a whole millimetre. */
const turned =
  (deg: number) =>
  ([x, y]: P): P => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    return [Math.round(20000 + x * c - y * s), Math.round(20000 + x * s + y * c)];
  };
const box = (x0: number, y0: number, x1: number, y1: number): P[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const plan = (...lines: string[]): string => {
  const src = `plan "P" {\nunits mm\ngrid 0\n${lines.join("\n")}\n}`;
  expect(compile(src).errors, src).toEqual([]);
  return src;
};
const dark = (src: string) => lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW").length;

describe("a wall close in front of a glazed door", () => {
  const DOOR = "door glazed_sliding";
  /** A bedroom left of x = 4000, a pane in its right wall, and what stands beyond it. */
  const draw = (
    at: (p: P) => P,
    pane: string,
    rooms: readonly (readonly [P[], string])[],
    walls: readonly (readonly [P, P, number, string?])[],
    host = 100,
  ): string => {
    const pts = (ps: readonly P[]) => ps.map((p) => `(${at(p).join()})`).join(" ");
    return plan(
      `room id=bed polygon ${pts(box(0, 0, 4000, 3000))} uses bedroom`,
      ...rooms.map(([ring, tail], i) => `room id=r${i} polygon ${pts(ring)} ${tail}`),
      `wall id=x partition thickness ${host} { ${pts([
        [4000, 0],
        [4000, 3000],
      ])} }`,
      ...walls.map(([a, b, t, tail = ""]) => `wall partition thickness ${t} ${tail} { ${pts([a, b])} }`),
      `${pane} id=g on x at center width 1200`,
    );
  };
  const hall = (x: number, tail = "uses hall") => [box(x, 0, 7000, 3000), tail] as const;
  const wall = (x: number, t = 100, y0 = 0, y1 = 3000, tail = "") => [[x, y0], [x, y1], t, tail] as const;

  it.each<[string, Parameters<typeof draw>[2], Parameters<typeof draw>[3], number?]>([
    ["on the far room's edge", [hall(4300)], [wall(4300)]],
    ["in the middle of the gap", [hall(4300)], [wall(4150)]],
    ["thin, close to the glass", [hall(4300)], [wall(4080, 50)]],
    ["two of them", [hall(4300)], [wall(4150), wall(4300)]],
    ["in two pieces", [hall(4300)], [wall(4300, 100, 0, 1500), wall(4300, 100, 1500, 3000)]],
    ["at an angle", [hall(4300)], [[[4200, 0], [4300, 3000], 100]]],
    ["300 mm of air away", [hall(4400)], [wall(4400)]],
    ["thin, and the room 285 mm past its face", [hall(4460)], [wall(4150, 50)]],
    ["as high as the door", [hall(4300)], [wall(4300, 100, 0, 3000, "height 2100")]],
    ["beyond a thick host", [hall(4500)], [wall(4500, 200)], 400],
    [
      "with the room beside the door for half of it",
      [
        [
          [
            [4000, 0],
            [7000, 0],
            [7000, 3000],
            [4300, 3000],
            [4300, 1500],
            [4000, 1500],
          ],
          "uses hall",
        ],
      ],
      [wall(4300, 100, 1500, 3000)],
    ],
  ])("and an indoor room behind it admits no daylight: %s", (_name, rooms, walls, host) => {
    for (const [frame, at] of FRAMES) {
      expect(dark(draw(at, DOOR, rooms, walls, host)), frame).toBe(1);
      // A window lights the room whatever it looks at.
      expect(dark(draw(at, "window", rooms, walls, host)), frame).toBe(0);
    }
  });

  it.each<[string, Parameters<typeof draw>[2], Parameters<typeof draw>[3]]>([
    ["no wall in the gap", [hall(4300)], []],
    ["a court drawn as a gap", [hall(5000)], [wall(5050)]],
    ["301 mm of air", [hall(4401)], [wall(4401)]],
    ["a room 301 mm past a thin wall's face", [hall(4476)], [wall(4150, 50)]],
    ["a low wall", [hall(4300)], [wall(4300, 100, 0, 3000, "height 2099")]],
    [
      "a planter, and the far room's wall 400 mm away",
      [hall(4500)],
      [wall(4200, 100, 0, 3000, "height 600"), wall(4500)],
    ],
    ["a terrace behind the wall", [hall(4300, 'label "Terrace"')], [wall(4300)]],
    ["nothing behind the wall", [], [wall(4300)]],
    ["a wall that comes out", [hall(4300)], [wall(4300, 100, 0, 3000, "status demolish")]],
    ["a wall past half the glass", [hall(4300)], [wall(4300, 100, 0, 1500)]],
    ["a wall square to the glass", [hall(4300)], [[[4000, 1500], [7000, 1500], 100]]],
    // The stub stands in the hall, beside the open half.
    ["a wall inside a room beside half the glass", [[box(4000, 0, 7000, 1500), "uses hall"]], [wall(4250)]],
  ])("keeps the daylight of %s", (_name, rooms, walls) => {
    for (const [frame, at] of FRAMES) expect(dark(draw(at, DOOR, rooms, walls)), frame).toBe(0);
  });
});

describe("a glazed door facing a sloping wall", () => {
  /** A bedroom below the door's wall, a wall sloping away from it and a hall behind that one. */
  const sloping = (
    at: (p: P) => P,
    x: number,
    far: P,
    hall: readonly P[],
    centre: number,
    width: number,
    flip = false,
  ) => {
    const pts = (ps: readonly P[]) => ps.map((p) => `(${at(p).join()})`).join(" ");
    const line = (ps: readonly P[]) => pts(flip ? [...ps].reverse() : ps);
    return plan(
      `room id=bed polygon ${pts(box(0, -3000, x, 0))} uses bedroom`,
      `room id=hall polygon ${pts(hall)} uses hall`,
      `wall id=x partition thickness 100 { ${line([
        [0, 0],
        [x, 0],
      ])} }`,
      `wall partition thickness 100 { ${line([[1000, 0], far])} }`,
      `door glazed_sliding id=g on x at ${flip ? x - centre : centre} width ${width}`,
    );
  };
  // By hand, the jambs' 50 mm left out. The pane is clear from 1270 to 2070. The hall is within 200 mm of the
  // door's wall up to x = 1402, and the wall within 300 mm of air up to 1812, so 258 mm is open.
  const open = (at: (p: P) => P, flip?: boolean) =>
    sloping(
      at,
      5000,
      [5000, 2000],
      [
        [0, 0],
        [1000, 0],
        [5000, 2000],
        [0, 2000],
      ],
      1670,
      900,
      flip,
    );
  // Clear from 2100 to 3400. The hall is beside the door up to 3010 and the wall hides the other 390 mm.
  const shut = (at: (p: P) => P, flip?: boolean) =>
    sloping(
      at,
      6000,
      [6000, 500],
      [
        [0, 0],
        [1000, 0],
        [6000, 500],
        [6000, 3000],
        [0, 3000],
      ],
      2750,
      1400,
      flip,
    );
  it.each([false, true])("counts each stretch of the glass once (walls written backwards: %s)", (flip) => {
    for (const [frame, at] of [...FRAMES, ["turned 30", turned(30)] as const, ["turned 45", turned(45)] as const]) {
      expect(dark(open(at, flip)), `open, ${frame}`).toBe(0);
      expect(dark(shut(at, flip)), `shut, ${frame}`).toBe(1);
    }
  });
});

describe("the 300 mm of a cavity on a sloping plan", () => {
  it("is the same at every angle, and 303 mm is a court at every angle", () => {
    for (let deg = 0; deg < 360; deg += 15)
      for (const [air, expected] of [
        [300, 1],
        [303, 0],
      ] as const)
        for (const thin of [false, true]) {
          // The air is between the two walls, or between a thin wall and the room beyond it.
          const [wall, room] = thin ? [4150, 4175 + air] : [4100 + air, 4100 + air];
          const pts = (ps: readonly P[]) => ps.map((p) => `(${turned(deg)(p).join()})`).join(" ");
          const src = plan(
            `room id=bed polygon ${pts(box(0, 0, 4000, 3000))} uses bedroom`,
            `room id=hall polygon ${pts(box(room, 0, 7000, 3000))} uses hall`,
            `wall id=x partition thickness 100 { ${pts([
              [4000, 0],
              [4000, 3000],
            ])} }`,
            `wall partition thickness ${thin ? 50 : 100} { ${pts([
              [wall, 0],
              [wall, 3000],
            ])} }`,
            "door glazed_sliding on x at 1500 width 1200",
          );
          expect([deg, air, thin, dark(src)]).toEqual([deg, air, thin, expected]);
        }
  });
});

describe("a sloping wall 400 mm thick or more", () => {
  /** A bedroom drawn `off` from the line of a wall at `deg`, every point to `digits` decimals. */
  const sloped = (pane: string, t: number, off: number, deg: number, digits: number): string => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const pts = (ps: readonly P[]) =>
      ps
        .map(([u, v]) => [20000 + u * c - v * s, 20000 + u * s + v * c].map((n) => Number(n.toFixed(digits))).join())
        .map((p) => `(${p})`)
        .join(" ");
    return plan(
      `room id=bed polygon ${pts(box(0, off, 6000, off + 3000))} uses bedroom`,
      `wall id=x partition thickness ${t} { ${pts([
        [0, 0],
        [6000, 0],
      ])} }`,
      `${pane} on x at 3000 width 1200`,
    );
  };
  it.each([
    [400, 200],
    [533, 267],
    [600, 300],
  ])("%i mm: a room on its face has the window at every angle, one 3 mm off at none", (t, face) => {
    let read = 0;
    for (let deg = 0; deg < 360; deg += 24)
      for (const digits of [0, 2])
        for (const pane of ["window", "door glazed_sliding"]) {
          expect([deg, digits, dark(sloped(pane, t, face, deg, digits))]).toEqual([deg, digits, 0]);
          expect([deg, digits, dark(sloped(pane, t, face + 3, deg, digits))]).toEqual([deg, digits, 1]);
          read++;
        }
    expect(read).toBe(60);
  });
});

describe("a door in a thick sloping wall", () => {
  it("joins the room drawn to its face and the one drawn to its centreline", () => {
    const src = plan(
      "room id=bed polygon (236,126) (1836,-2874) (4483,-1462) (2883,1538) uses bedroom",
      "room id=hall polygon (0,0) (1600,-3000) (-1047,-4412) (-2647,-1412) uses hall",
      "wall id=x exterior thickness 533 { (0,0) (1600,-3000) }",
      "door id=d on x at center width 900",
    );
    expect(describePlan(src).doors[0]!.between).toEqual(["bed", "hall"]);
  });
  it("joins the same two rooms at every angle", () => {
    for (const t of [400, 533, 600])
      for (let deg = 0; deg < 360; deg += 5) {
        const pts = (ps: readonly P[]) => ps.map((p) => `(${turned(deg)(p).join()})`).join(" ");
        const src = plan(
          `room id=bed polygon ${pts(box(0, Math.ceil(t / 2), 3400, 3000))} uses bedroom`,
          `room id=hall polygon ${pts(box(0, -3000, 3400, 0))} uses hall`,
          `wall id=x exterior thickness ${t} { ${pts([
            [0, 0],
            [3400, 0],
          ])} }`,
          "door id=d on x at center width 900",
        );
        expect([t, deg, describePlan(src).doors[0]!.between]).toEqual([t, deg, ["bed", "hall"]]);
      }
  });
});

describe("a room shallower than its wall is thick", () => {
  /** The ROOM(S) cells of the plan's door and its window. */
  const cells = (src: string): string[] => {
    const texts = [...compile(src).svg!.matchAll(/>([^<>]*)<\/text>/g)].map((m) => m[1]!);
    const head = texts.indexOf("ROOM(S)");
    expect(head).toBeGreaterThan(-1);
    return ["D01", "W01"].map((tag) => texts[texts.indexOf(tag, head) + 1]!);
  };
  const closet = (at: (p: P) => P, category: string, t: number, depth: number, off: number, other = true) => {
    const pts = (ps: readonly P[]) => ps.map((p) => `(${at(p).join()})`).join(" ");
    return plan(
      "schedule openings",
      `room id=bed polygon ${pts(box(0, off, 6000, 3000))} uses bedroom`,
      other ? `room id=closet polygon ${pts(box(0, -off - depth, 6000, -off))} uses storage` : "",
      `wall id=x ${category} thickness ${t} { ${pts([
        [0, 0],
        [6000, 0],
      ])} }`,
      "door id=d on x at 1500 width 900",
      "window on x at 4000 width 900",
    );
  };
  it.each(["exterior", "partition"])("is named across a wall of category %s, and describe agrees", (category) => {
    for (const [, at] of FRAMES)
      for (const t of [200, 300, 533])
        for (const off of [0, Math.ceil(t / 2)])
          for (const depth of [60, 250]) {
            const src = closet(at, category, t, depth, off);
            const note = `${t} ${off} ${depth}`;
            expect(cells(src), note).toEqual(["bed / closet", "bed / closet"]);
            expect(describePlan(src).doors[0]!.between, note).toEqual(["bed", "closet"]);
          }
  });
  it("and without one the door still leads outside", () => {
    for (const [, at] of FRAMES)
      for (const off of [-150, 0, 150]) {
        const [door] = describePlan(closet(at, "exterior", 300, 150, off, false)).doors;
        expect(door!.between).toEqual(["exterior", "bed"]);
      }
  });
  it("is named with a deeper room beside it under the same door", () => {
    for (const [frame, at] of FRAMES)
      for (const t of [300, 450]) {
        const pts = (ps: readonly P[]) => ps.map((p) => `(${at(p).join()})`).join(" ");
        const src = plan(
          `room id=bed polygon ${pts(box(0, 0, 6000, 3000))} uses bedroom`,
          `room id=closet polygon ${pts(box(0, -200, 1800, 0))} uses storage`,
          `room id=store polygon ${pts(box(1800, -2000, 4800, 0))} uses storage`,
          `wall id=x exterior thickness ${t} { ${pts([
            [0, 0],
            [6000, 0],
          ])} }`,
          "door id=d on x at 1500 width 900",
        );
        const note = `${frame} ${t}`;
        expect(describePlan(src).doors[0]!.between, note).toEqual(["bed", "closet"]);
        expect(describePlan(src).access.entrances, note).toEqual([]);
      }
  });
  it("is the one W_CONNECTOR_AMBIGUOUS names, not the deeper room beside it", () => {
    const src = plan(
      "room id=bed at (0,0) size 1400x3000 uses bedroom",
      "room id=bath at (1400,0) size 4600x3000 uses bath",
      'room id=closet at (0,-250) size 1800x250 label "Coats"',
      'room id=store at (1800,-2000) size 3000x2000 label "Archive"',
      "wall id=x exterior thickness 300 { (0,0) (6000,0) }",
      "door id=d on x at 1500 width 900",
    );
    const found = lint(src).filter((d) => d.code === "W_CONNECTOR_AMBIGUOUS");
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('opens into "Coats"');
    expect(found[0]!.message).not.toContain("Archive");
  });
  it("two shallow rooms that meet at the door's centre are a tie, not the outside", () => {
    const src = plan(
      "room id=bed at (0,0) size 6000x3000 uses bedroom",
      'room id=a at (0,-150) size 3000x150 label "Coats" uses storage',
      'room id=b at (3000,-150) size 3000x150 label "Shoes" uses storage',
      "wall id=x exterior thickness 300 { (0,0) (6000,0) }",
      "door id=d on x at 3000 width 900",
    );
    expect(describePlan(src).access.edges.find((e) => e.doorId === "d")).toMatchObject({ ambiguous: true });
    const found = lint(src).filter((d) => d.code === "W_CONNECTOR_AMBIGUOUS");
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('"Coats"');
    expect(found[0]!.message).toContain('"Shoes"');
    expect(found[0]!.message).not.toContain("outside");
  });
});

describe("a name that says what the room has", () => {
  const beside = (name: string, id = "o") =>
    dark(
      plan(
        "room id=bed at (0,0) size 4000x3000 uses bedroom",
        `room id=${id} at (4000,0) size 2000x3000 ${name}`,
        "wall id=p partition thickness 100 { (4000,0) (4000,3000) }",
        "door glazed_sliding on p at center width 1200",
      ),
    ) === 0;
  const leftOut = (name: string) =>
    describePlan(
      plan(
        "wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
        "room id=a at (0,0) size 6000x4000 uses living",
        "wall exterior thickness 100 { (6000,0) (9000,0) (9000,4000) (7000,4000) }",
        `room id=r at (6000,0) size 3000x4000 label "${name}"`,
      ),
    ).totals.gross_internal_area_leaves_out;

  it.each([
    "Bedroom with balcony",
    "Bedroom 2 with balcony",
    "Living with roof terrace",
    "Bedroom without balcony",
    "主卧带阳台",
    "中庭",
    "Terrace with glass roof",
    "Courtyard with a roof and pool",
    "Courtyard with skylight",
    "Terrace with glass enclosure",
    "Pool with sauna",
    "Carport with storage",
    "Garden with shed",
    "Bedroom w/ balcony",
    "Bedroom w/o balcony",
    "Bedroom without roof",
    "Bedroom, with balcony",
    "Terrace without walls, with roof",
    "Balcony without railing, with canopy",
    "Patio without heating with cover",
    "Terrace without walls but roof",
    "Terrace without walls, with roof and garden",
  ])("%s is indoors everywhere", (name) => {
    expect(beside(`label "${name}"`)).toBe(false);
    expect(leftOut(name)).toEqual(["r"]);
  });
  it.each(["Glazed court", "Enclosed verandah", "Closed verandah", "Glazed verandah"])(
    "%s admits no daylight",
    (name) => expect(beside(`label "${name}"`)).toBe(false),
  );
  it.each([
    "未封闭阳台",
    "Verandah",
    "Terrace with garden",
    "Terrace, with pool",
    "Terrace with no roof",
    "Terrace without a glass roof",
    "Courtyard without roof",
    "Terrace with roof garden",
  ])("%s is outdoors everywhere", (name) => {
    expect(beside(`label "${name}"`)).toBe(true);
    expect(leftOut(name)).toBeUndefined();
  });
  it("reads an id the same way", () => expect(beside("", "bedroom_with_balcony")).toBe(false));
});

describe("the step count", () => {
  it("grows with the walls and no faster, and the reading stops wherever it runs out", () => {
    const many = (n: number) =>
      plan(
        "room id=bed at (0,0) size 4000x3000 uses bedroom",
        "room id=h at (4300,0) size 3000x3000 uses hall",
        "wall id=x partition thickness 100 { (4000,0) (4000,3000) }",
        ...Array.from({ length: n }, (_, i) => `wall partition thickness 50 { (${4100 + (i % 100)},0) (4150,3000) }`),
        "door glazed_sliding on x at center width 1200",
      );
    const read = (n: number, used = 0) => {
      const { ir } = resolvePlan(many(n));
      const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
      const boxes = new Map(rooms.map((r) => [r.id, roomBox(r)]));
      return withStepMeter(used, () => otherLight(ir!, rooms, boxes, DEFAULT_TOL));
    };
    const [one, two] = [read(20).used, read(40).used];
    expect(two).toBeGreaterThan(one);
    expect(two).toBeLessThan(2.5 * one);
    expect(read(20, MAX_EVAL_STEPS - one)).toHaveProperty("value");
    for (const left of [0, 1, Math.floor(one / 2), one - 1])
      expect(read(20, MAX_EVAL_STEPS - left), `${left} steps left`).toHaveProperty("signal");
  });
});

describe("the W_HABITABLE_NO_WINDOW hint", () => {
  it("says what a narrow cavity does, and the catalogue agrees", () => {
    const src = plan(
      "room id=liv at (0,0) size 4000x4000 uses living",
      "room id=h at (4300,0) size 3000x4000 uses hall",
      "wall id=p partition thickness 100 { (4000,0) (4000,4000) }",
      "wall partition thickness 100 { (4300,0) (4300,4000) }",
      "door glazed_sliding on p at center width 1800",
    );
    const [d] = lint(src).filter((x) => x.code === "W_HABITABLE_NO_WINDOW");
    const said = "within 300 mm of it with an indoor room behind";
    expect(d!.hints![1]).toContain(said);
    const { cause, fix } = ERROR_CATALOG.W_HABITABLE_NO_WINDOW!;
    expect(cause).toContain(said);
    expect(fix).toContain(said);
  });

  it("names a light well and a courtyard, and a glazed door onto either clears the warning", () => {
    for (const name of ["Light well", "Courtyard", "天井"]) {
      const src = (kind: string) =>
        plan(
          "room id=liv at (0,0) size 4000x4000 uses living",
          `room id=o at (4000,0) size 2000x4000 label "${name}"`,
          "wall id=p partition thickness 100 { (4000,0) (4000,4000) }",
          `door ${kind} on p at center width 1800`,
        );
      const found = (kind: string) => lint(src(kind)).filter((d) => d.code === "W_HABITABLE_NO_WINDOW");
      const [d, ...rest] = found("sliding");
      expect(rest).toEqual([]);
      expect(d!.hints![1]).toContain("to a light well or courtyard");
      expect(found("glazed_sliding")).toEqual([]);
    }
  });
});

describe("the same in feet and inches", () => {
  /** A length in inches as written, and its exact millimetres, which never round. */
  const INCH = (v: number) => `${v}in`;
  const EXACT = (v: number) => String(Number((v * 25.4).toFixed(6)));
  type Write = typeof INCH;
  const TURNS: readonly ((p: P) => P)[] = FRAMES.map(
    ([, at]) =>
      ([x, y]) =>
        at([x - 400, y - 400]).map((v) => v + 400) as unknown as P,
  );
  const pts = (w: Write, at: (p: P) => P, ps: readonly P[]) =>
    ps
      .map(
        (p) =>
          `(${at(p)
            .map((v) => w(Number(v.toFixed(2))))
            .join()})`,
      )
      .join(" ");
  const swings = (src: string) => resolvePlan(src).ir!.elements.flatMap((e) => (e.kind === "door" ? [e.swing] : []));
  const cells = (src: string) =>
    [...compile(src).svg!.matchAll(/>([^<>]*)<\/text>/g)]
      .map((m) => m[1]!)
      .filter((t) => /^(bed|closet|hall|exterior)( \/ (bed|closet|hall|exterior))*$/.test(t));

  it("a door swings to the room shallower than its wall", () => {
    // The closet lies on the wall's minus side, and the wall is written both ways.
    const closet = (w: Write, at: (p: P) => P, t: number, off: number, swing: string, flip: boolean) => {
      const ends: P[] = [
        [0, 0],
        [240, 0],
      ];
      const [p, q] = [at([0, -off - 7]), at([240, -off])];
      const [x, y] = [Math.min(p[0], q[0]), Math.min(p[1], q[1])];
      return plan(
        `room id=closet at (${w(x)},${w(y)}) size ${w(Math.abs(p[0] - q[0]))}x${w(Math.abs(p[1] - q[1]))} uses storage`,
        `wall id=x exterior thickness ${w(t)} { ${pts(w, at, flip ? [...ends].reverse() : ends)} }`,
        `door id=d on x at center width 900 ${swing}`,
      );
    };
    for (const [i, at] of TURNS.entries())
      for (const t of [9, 12, 16, 21])
        for (const flip of [false, true]) {
          const note = `${i} ${t} ${flip}`;
          const on = (w: Write, off: number, swing: string) => swings(closet(w, at, t, off, swing, flip))[0];
          // A mirrored frame swaps the wall's two sides, and so does a wall written backwards.
          const turn = at([401, 400]);
          const up = at([400, 401]);
          const mirrored = (turn[0] - 400) * (up[1] - 400) - (turn[1] - 400) * (up[0] - 400) < 0;
          const side = mirrored !== flip ? "in" : "out";
          for (const off of [0, t / 2])
            for (const w of [INCH, EXACT]) expect(on(w, off, "swing into closet"), `${note} ${off}`).toBe(side);
          for (const w of [INCH, EXACT]) {
            expect(on(w, t / 2, "swing inward"), note).toBe(side);
            expect(on(w, t / 2, "swing outward"), note).toBe(side === "in" ? "out" : "in");
          }
        }
  });

  it("a room on the face of a thick sloping wall has its doors and windows at every angle", { timeout: 60_000 }, () => {
    for (const t of [16, 21])
      for (let deg = 0; deg < 360; deg += 24) {
        const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
        const at = ([x, y]: P): P => [800 + x * c - y * s, 800 + x * s + y * c];
        const src = (w: Write, off: number, pane: string) =>
          plan(
            `room id=bed polygon ${pts(w, at, box(0, t / 2 + off, 140, 120))} uses bedroom`,
            `room id=hall polygon ${pts(w, at, box(0, -120, 140, 0))} label "Terrace"`,
            `wall id=x exterior thickness ${w(t)} { ${pts(w, at, [
              [0, 0],
              [140, 0],
            ])} }`,
            `${pane} id=d on x at center width 900`,
          );
        for (const w of [INCH, EXACT]) {
          const note = `${t} ${deg} ${w(1)}`;
          for (const pane of ["door glazed_sliding", "window"]) {
            expect(dark(src(w, 0, pane)), note).toBe(0);
            // Half an inch off the face is off it.
            expect(dark(src(w, 0.5, pane)), note).toBe(1);
          }
          expect(describePlan(src(w, 0, "door")).doors[0]!.between, note).toEqual(["bed", "hall"]);
          expect(describePlan(src(w, 0.5, "door")).doors[0]!.between, note).toEqual(["exterior", "hall"]);
        }
      }
  });

  it("the schedule names the room shallower than its wall", () => {
    for (const [i, at] of TURNS.entries())
      for (const t of [9, 12, 16, 21])
        for (const off of [0, t / 2])
          for (const depth of [5, 7])
            for (const w of [INCH, EXACT]) {
              const src = plan(
                "schedule openings",
                `room id=bed polygon ${pts(w, at, box(0, off, 240, 120))} uses bedroom`,
                `room id=closet polygon ${pts(w, at, box(0, -off - depth, 240, -off))} uses storage`,
                `wall id=x exterior thickness ${w(t)} { ${pts(w, at, [
                  [0, 0],
                  [240, 0],
                ])} }`,
                "door id=d on x at 25% width 900",
                "window on x at 70% width 900",
              );
              const note = `${i} ${t} ${off} ${depth} ${w(1)}`;
              expect(cells(src), note).toEqual(["bed / closet", "bed / closet"]);
              expect(describePlan(src).doors[0]!.between, note).toEqual(["bed", "closet"]);
            }
  });
});
