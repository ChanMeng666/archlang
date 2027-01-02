/**
 * RM9.945: what `compile()` places and prints by a thick wall's face goes by the lengths as written.
 *
 * The oracle is the same plan with each inch literal as its exact decimal millimetres, which never
 * rounds and so never needs the reading under test, and the answer worked out by hand beside it.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { makeVirtualWorld } from "../src/world.js";

type Write = (inches: number) => string;
const inch: Write = (v) => `${v}in`;
const exact: Write = (v) => String((v * 254) / 10);

const wall = (m: Write, thick = 16, end = 8000) =>
  `wall id=w exterior thickness ${m(thick)} { (0,${m(96)}) (${end},${m(96)}) }`;
/** The wall drawn the other way, so each side is tried as left and as right. */
const back = (m: Write) => `wall id=w exterior thickness ${m(16)} { (8000,${m(96)}) (0,${m(96)}) }`;
const openings = (way = "") => `
door id=d on w at 30% width 900 ${way}
window id=n on w at 70% width 900`;

interface Facts {
  cells: string[];
  swing: (string | undefined)[];
  doors: unknown[];
  windows: unknown[];
  adjacent: unknown[];
  lint: string[];
  errors: string[];
}
function facts(src: string): Facts {
  const { svg, diagnostics } = compile(src);
  const d = describe(src);
  const found = resolvePlan(src).ir?.elements ?? [];
  return {
    cells: [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
      .map((t) => t[1]!)
      .filter((t) => /^(u\.\w+|exterior)( \/ (u\.\w+|exterior))*$/.test(t)),
    swing: found.flatMap((e) => (e.kind === "door" ? [e.swing] : [])),
    doors: d.doors.map((x) => x.between),
    windows: d.windows.map((x) => x.room),
    adjacent: d.rooms.map((r) => r.adjacent),
    lint: lint(src)
      .map((x) => x.code ?? "")
      .sort(),
    errors: diagnostics.filter((x) => x.severity === "error").map((x) => x.code ?? ""),
  };
}
const POSES = ["", "rotate 90", "mirror x", "rotate 270 mirror y"];
const placed = (body: string, pose = "") => `plan "p" {
schedule openings
component K() {
${body}
}
place K() as u at (20000,20000) ${pose}
}`;

/** Each shape, and what its door's and its window's ROOM(S) cells read. */
const SHAPES: [string, (m: Write) => string, string[]][] = [
  ["a room", (m) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000${openings()}`, ["exterior / u.r", "u.r"]],
  [
    "a room shallower than half the wall",
    (m) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x${m(7)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["exterior / u.r"],
  ],
  [
    "the same, its wall drawn the other way",
    (m) => `${back(m)}\nroom id=r at (0,${m(104)}) size 8000x${m(7)}\ndoor id=d on w at 50% width 900 swing outward`,
    ["exterior / u.r"],
  ],
  [
    "a shallow polygon room named by the door",
    (m) =>
      `${wall(m)}\nroom id=r polygon (0,${m(104)}) (8000,${m(104)}) (8000,${m(111)}) (0,${m(111)})\ndoor id=d on w at 50% width 900 swing into r`,
    ["exterior / u.r"],
  ],
  [
    "a room across the wall and short of its other face",
    (m) =>
      `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000\nroom id=q at (0,0) size 8000x${m(82)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["exterior / u.r"],
  ],
  [
    "a room on each face, only one of them drawn off it",
    (m) =>
      `${wall(m, 23, 6000)}\nroom id=r at (0,${m(107.5)}) size 6272x${m(6)}\nroom id=q at (1459,0) size 4000x${m(84.5)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["u.r / u.q"],
  ],
  [
    "an edge that runs on past the wall, shared with another room",
    (m) =>
      `${wall(m, 16, 4000)}\nroom id=r at (0,${m(104)}) size 6000x3000\nroom id=q at (4203,0) size 1797x${m(104)}${openings()}`,
    ["exterior / u.r", "u.r"],
  ],
  [
    "the inside of a quarter circle",
    (m) =>
      `wall id=w exterior thickness ${m(16)} { (${m(119)},0) arc (0,${m(119)}) radius ${m(119)} cw }\nroom id=r polygon (0,0) (${m(111)},0) arc (0,${m(111)}) radius ${m(111)} cw uses bedroom${openings("swing inward")}`,
    ["exterior / u.r", "u.r"],
  ],
  [
    "the straight side of a room with an arc",
    (m) =>
      `${wall(m, 16, 4000)}\nroom id=r polygon (0,${m(104)}) (4000,${m(104)}) (4000,6000) arc (0,6000) radius 2500 cw uses bedroom${openings("swing inward")}`,
    ["exterior / u.r", "u.r"],
  ],
];

suite("a room on a thick wall's face, in inches", () => {
  for (const [name, body, cells] of SHAPES)
    it(name, () => {
      for (const pose of POSES) {
        const got = facts(placed(body(inch), pose));
        expect(got.errors, pose).toEqual([]);
        expect(got.cells, pose).toEqual(cells);
        expect(got, pose).toEqual(facts(placed(body(exact), pose)));
      }
    });

  it("on an upper storey and in an imported file", () => {
    const body = (m: Write) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000${openings()}`;
    const storeys = (m: Write) =>
      `plan "p" {\nschedule openings\nlevel 1 { room id=g at (0,0) size 8000x9000 }\nlevel 2 {\n${body(m)}\n}\n}`;
    const upper = (m: Write) => compile(storeys(m)).pages!.find((p) => p.level === 2)!.svg;
    for (const m of [inch, exact]) expect(upper(m)).toContain(">exterior / r<");

    const world = makeVirtualWorld({ "k.arch": `plan "lib" {\ncomponent K() {\n${body(inch)}\n}\n}` });
    const { svg, diagnostics } = compile(
      `plan "p" {\nimport "k.arch": K\nschedule openings\nplace K() as u at (0,0)\nplace K() as v at (0,9000)\n}`,
      { world },
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(svg).toContain(">exterior / u.r<");
    expect(svg).toContain(">exterior / v.r<");
  });
});

suite("furniture on a 26in wall, in inches", () => {
  const piece = (src: string) => {
    const f = resolvePlan(src).ir!.elements.find((e) => e.kind === "furniture")!;
    return f.kind === "furniture" ? { at: f.at, rotate: f.rotate } : undefined;
  };
  const ring = (m: Write) => `polygon (0,${m(109)}) (8000,${m(109)}) (8000,9000) (4000,9000) (4000,6000) (0,6000)`;
  const rect = (m: Write) => `at (0,${m(109)}) size 8000x5000`;
  const plan = (m: Write, floor: (m: Write) => string, item: string) =>
    `plan "p" {\n${wall(m, 26)}\nroom id=r ${floor(m)}\n${item}\n}`;

  it("`flush` stands on the face, not on the room's edge", () => {
    for (const floor of [rect, ring]) {
      // The wall is drawn 660 mm thick on 2438: its face is at 2768, the room from 2769.
      const at = piece(plan(inch, floor, "furniture cabinet id=b in r anchor top flush size 900x600"))!.at;
      expect(at.y).toBe(2768);
    }
  });

  it("a fixture turns its back to the wall", () => {
    const left = (m: Write) =>
      `plan "p" {\nwall id=w exterior thickness ${m(26)} { (${m(96)},0) (${m(96)},8000) }\nroom id=r at (${m(109)},0) size 5000x8000\nfurniture wc id=b in r anchor left\n}`;
    expect(piece(left(inch))!.rotate).toBe(270);
    expect(piece(left(exact))!.rotate).toBe(270);
  });

  it("a room written off the face is measured from its own edge", () => {
    const off = plan(
      (v) => (v === 109 ? "109.0625in" : inch(v)),
      rect,
      "furniture cabinet id=b in r anchor top flush size 900x600",
    );
    expect(piece(off)!.at.y).toBe(2770);
  });
});

suite("bounded work", () => {
  it("a plan that spends a fifth of the step budget alone is read as drawn, by every reader", () => {
    const src = (turns: number) => `plan "p" {
schedule openings
${wall(inch)}
room id=r at (0,8ft8in) size 8000x3000
door id=d on w at 50% width 900
for i in 0..${turns} { for j in 0..1000 { let k = if i < j { i } else { j } } }
}`;
    const read = (s: string) => {
      const { ir, levels } = resolvePlan(s);
      return [
        evaluationSteps({ ir: ir!, levels }) * 5 > MAX_EVAL_STEPS,
        describe(s).doors[0]!.between,
        compile(s).svg.includes(">exterior / r<"),
      ];
    };
    expect(read(src(10))).toEqual([false, ["exterior", "r"], true]);
    expect(read(src(80))).toEqual([true, ["exterior"], false]);
  });
});

suite("a choice is not rounding", () => {
  const cells = (src: string) => [...compile(src).svg.matchAll(/>(exterior[^<]*)</g)].map((m) => m[1]);
  const plan = (m: Write | ((v: number) => string), lines: string) => `plan "p" {
schedule openings
${wall(m, 16, 4000)}
${lines}
room id=r at (0,y) size 4000x3000
door id=d on w at 50% width 900
}`;
  const rounded = (v: number) => String(Math.round(v * 25.4));

  it("three branches whose middle one lands half way", () => {
    const pick = (m: Write) =>
      `let d = ${m(104)}-${m(96)}\nlet y = if d > 203.8 { 2642 } else { if d > 203.4 { 2641.6 } else { 2641.2 } }`;
    expect(cells(plan(exact, pick(exact)))).toEqual(["exterior / r"]);
    // Drawn, the first branch is taken, and it is off the face in either writing.
    for (const m of [inch, rounded]) {
      const src = plan(m, pick(m));
      expect(cells(src)).toEqual(["exterior"]);
      expect(describe(src).doors[0]!.between).toEqual(["exterior"]);
    }
  });

  it("a rounding, a remainder and an index are choices too", () => {
    const picks: ((m: Write) => string)[] = [
      (m) => `let y = floor(${m(104)}/2)*2+1.6`,
      (m) => `let y = 2642.6 - (${m(104)} % 2641.8) / 2641.6`,
      (m) => `let y = [2641.6, 2643][round(${m(104)} - 2641.3)]`,
    ];
    for (const pick of picks) {
      expect(cells(plan(exact, pick(exact))), pick(inch)).toEqual(["exterior / r"]);
      for (const m of [inch, rounded]) expect(cells(plan(m, pick(m))), pick(m)).toEqual(["exterior"]);
    }
  });

  it("a condition both readings answer alike hides nothing", () => {
    const pick = (m: Write) => `let d = ${m(104)}\nlet y = if d > 1000 { d } else { 0 }`;
    expect(cells(plan(inch, pick(inch)))).toEqual(["exterior / r"]);
  });
});
