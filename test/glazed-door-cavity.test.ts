/**
 * The last places where the daylight of a glazed door and of the window in its place, and the rooms the door and
 * window schedule names, came out wrong (cards RM9.905, RM9.906 and RM9.946): a wall close in front of the
 * glass, a thick sloping wall, a room shallower than its wall is thick, and a room named for what it has.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";

type P = readonly [number, number];
const FRAMES: readonly (readonly [string, (p: P) => P])[] = [
  ["as written", (p) => p],
  ["turned 90", ([x, y]) => [-y, x]],
  ["turned 180", ([x, y]) => [-x, -y]],
  ["mirrored", ([x, y]) => [-x, y]],
  ["transposed", ([x, y]) => [y, x]],
];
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
  it("two shallow rooms that meet at the door's centre are a tie, not the outside", () => {
    const src = plan(
      "room id=bed at (0,0) size 6000x3000 uses bedroom",
      "room id=a at (0,-150) size 3000x150 uses storage",
      "room id=b at (3000,-150) size 3000x150 uses storage",
      "wall id=x exterior thickness 300 { (0,0) (6000,0) }",
      "door id=d on x at 3000 width 900",
    );
    expect(describePlan(src).access.edges.find((e) => e.doorId === "d")).toMatchObject({ ambiguous: true });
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
    "Terrace with pool",
    "Garden with shed",
    "Courtyard without roof",
    "Terrace with roof garden",
  ])("%s is outdoors everywhere", (name) => {
    expect(beside(`label "${name}"`)).toBe(true);
    expect(leftOut(name)).toBeUndefined();
  });
  it("reads an id the same way", () => expect(beside("", "bedroom_with_balcony")).toBe(false));
});

describe("the W_HABITABLE_NO_WINDOW hint", () => {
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
