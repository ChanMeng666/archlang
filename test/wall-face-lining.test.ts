/**
 * RM9.1106 (#2858): a wall written by its `face` that stands against another wall (a lining, a boxed-out front)
 * stops on its written point where only its own side touches that wall. The expected figures are worked out from
 * the written points and thicknesses; `solid` reads the joined outline, never the module under test.
 */

import { describe, expect, it } from "vitest";
import { loopsContain } from "../src/geometry/band.js";
import {
  compile,
  describe as describePlan,
  joinWallSet,
  lint,
  planJsonToArch,
  planToJson,
  resolvePlan,
  toDxf,
} from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { lawDigest } from "./helpers/law-digest.js";

type XY = readonly [number, number];
type Frame = { name: string; map: (p: XY) => XY; flips: boolean };
const FRAMES: readonly Frame[] = [
  { name: "as written", map: ([x, y]) => [x, y], flips: false },
  { name: "turned 90", map: ([x, y]) => [-y, x], flips: false },
  { name: "turned 180", map: ([x, y]) => [-x, -y], flips: false },
  { name: "turned 270", map: ([x, y]) => [y, -x], flips: false },
  { name: "mirrored in x", map: ([x, y]) => [-x, y], flips: true },
  { name: "mirrored in y", map: ([x, y]) => [x, -y], flips: true },
  { name: "mirrored on a diagonal", map: ([x, y]) => [y, x], flips: true },
  { name: "mirrored on the other", map: ([x, y]) => [-y, -x], flips: true },
];
const SAME = FRAMES[0]!;

const plan = (body: string): string => `plan "Lining" {\n  units mm\n  ${body}\n}\n`;
const at = (f: Frame, p: XY): string => `(${f.map(p).join(",")})`;
/** A wall by its centreline. */
const line = (f: Frame, id: string, t: number, pts: readonly XY[]): string =>
  `wall id=${id} exterior thickness ${t} { ${pts.map((p) => at(f, p)).join(" ")} }`;
/** A wall by its face, its body on the right of the way from `a` to `b`, written from either end. */
const face = (f: Frame, id: string, t: number, a: XY, b: XY, back = false, head = ""): string =>
  `wall id=${id} partition thickness ${t} ${head}face ${back !== f.flips ? "right" : "left"} { ${(back ? [b, a] : [a, b]).map((p) => at(f, p)).join(" ")} }`;

/** Is there wall at a point of the drawing? Asked of every wall that stands, joined. */
function solid(src: string): (p: XY) => boolean {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  const { outline } = joinWallSet(out.scene!.walls!, [])!.result;
  return ([x, y]) => loopsContain(outline, { x, y });
}

/** An outer wall 400 thick along y = 0, its inner face on y = 200. */
const OUTER: readonly XY[] = [[-3000, 0], [6000, 0]]; // biome-ignore format: a plan reads best on one line
/** Past either end of the lining from (0,200) to (2000,200), in the middle of the cap it used to have. */
const PAST: readonly [XY, XY] = [[-25, 250], [2025, 250]]; // biome-ignore format: as above
const lining = (f: Frame, back = false): string => face(f, "l", 100, [0, 200], [2000, 200], back);

/** Which ends of the lining run on past the written point: "s" at x = 0, "e" at x = 2000. */
function runsOn(f: Frame, body: string): string {
  const has = solid(plan(body));
  // The lining itself is there, out to its points.
  for (const p of [[5, 250], [1000, 250], [1995, 250]] as const) expect(has(f.map(p))).toBe(true); // biome-ignore format: as above
  return PAST.map((p, i) => (has(f.map(p)) ? "se"[i] : "-")).join("");
}

/** What stands with the lining, and which of its ends run on. */
const CASES: ReadonlyArray<readonly [name: string, others: (f: Frame) => string[], on: string]> = [
  ["against one wall", (f) => [line(f, "x", 400, OUTER)], "--"],
  ["a wall ahead of one end", (f) => [line(f, "x", 400, OUTER), line(f, "y", 200, [[2100, 0], [2100, 3000]])], "-e"],
  ["a wall ahead of both", (f) => [line(f, "x", 400, OUTER), line(f, "y", 200, [[2100, 0], [2100, 900]]), line(f, "z", 200, [[-100, 0], [-100, 900]])], "se"],
  ["into the corner of one bent wall", (f) => [line(f, "x", 400, [[-3000, 0], [2200, 0], [2200, 3000]])], "-e"],
  ["a wall ahead a hair off", (f) => [line(f, "x", 400, OUTER), line(f, "y", 200, [[2150.01, 0], [2150.01, 3000]])], "-e"],
  ["0.01 mm off the wall", (f) => [line(f, "x", 399.98, OUTER)], "--"],
  ["0.01 mm into the wall", (f) => [line(f, "x", 400.02, OUTER)], "--"],
  ["over a vertex of the wall on the end", (f) => [line(f, "x", 400, [[-3000, 0], [2000, 0], [6000, 0]])], "--"],
  ["over a vertex of the wall within the cap", (f) => [line(f, "x", 400, [[-3000, 0], [0, 0], [2030, 0], [6000, 0]])], "--"],
  ["over two walls end to end", (f) => [line(f, "x", 400, [[-3000, 0], [2030, 0]]), line(f, "y", 400, [[2030, 0], [6000, 0]])], "--"],
  ["between two walls", (f) => [line(f, "x", 400, OUTER), line(f, "y", 400, [[-3000, 500], [6000, 500]])], "--"],
  ["a measured wall as long as it", (f) => [face(f, "x", 400, [0, -200], [2000, -200])], "--"],
  ["a wall beside it that it does not lie against", (f) => [line(f, "x", 400, [[-3000, 0], [1700, 0]]), line(f, "y", 20, [[2040, -900], [2040, 190]])], "-e"],
]; // biome-ignore format: as above

describe("a measured wall against another stops on its points", () => {
  for (const f of FRAMES)
    it(f.name, () => {
      for (const [name, others, on] of CASES)
        for (const back of [false, true]) {
          const walls = others(f);
          expect([name, back, runsOn(f, [...walls, lining(f, back)].join("\n  "))]).toEqual([name, back, on]);
          expect([name, back, runsOn(f, [lining(f, back), ...walls].join("\n  "))]).toEqual([name, back, on]);
        }
    });

  it("on the outside of a corner it stops on the other wall's face, however the corner is written", () => {
    for (const f of FRAMES)
      for (const corner of [
        [
          line(f, "x", 400, [
            [-3000, 0],
            [2000, 0],
            [2000, 3000],
          ]),
        ],
        [
          line(f, "x", 400, [
            [-3000, 0],
            [2000, 0],
          ]),
          line(f, "y", 400, [
            [2000, 0],
            [2000, 3000],
          ]),
        ],
        [
          line(f, "x", 300, [
            [-3000, 50],
            [2000, 50],
          ]),
          line(f, "y", 400, [
            [2000, 50],
            [2000, 3000],
          ]),
        ],
      ]) {
        // Along the top of the wall, from x = 0 to the corner's outer face at x = 2200 and y = -200 (or -100).
        const top = corner[0]!.includes("300 {") ? -100 : -200;
        const has = solid(plan([...corner, face(f, "l", 100, [2200, top], [0, top])].join("\n  ")));
        expect([[2195, top - 50], [2205, top - 50], [-5, top - 50]].map((p) => has(f.map(p as unknown as XY)))).toEqual([true, false, false]); // biome-ignore format: as above
      }
  });

  it("two linings end to end leave no gap, and stop on their outer points", () => {
    for (const f of FRAMES) {
      const has = solid(plan([line(f, "x", 400, OUTER), lining(f), face(f, "m", 100, [2000, 200], [4000, 200])].join("\n  "))); // biome-ignore format: as above
      for (let x = 1900; x <= 2100; x += 5) expect(has(f.map([x + 0.5, 250]))).toBe(true);
      expect([has(f.map([-5, 250])), has(f.map([4005, 250]))]).toEqual([false, false]);
    }
  });

  it("past the end of the wall it stands against, by any length", () => {
    // That wall's own cap, if it keeps one, reaches 200 past its end and is all that lies beside this one's.
    for (const f of FRAMES)
      for (const over of [0.2, 1, 100, 199, 200, 201])
        for (const measured of [true, false])
          for (const back of [false, true]) {
            const end = 2000 - over;
            const x = measured
              ? face(f, "x", 400, [-3000, -200], [end, -200], back)
              : line(f, "x", 400, back ? [[end, 0], [-3000, 0]] : [[-3000, 0], [end, 0]]); // biome-ignore format: as above
            const src = plan(`${x}\n  ${lining(f, back)}`);
            expect([over, measured, runsOn(f, `${x}\n  ${lining(f, back)}`)]).toEqual([over, measured, "--"]);
            // The wall it stands against stops on its own point where that is measured too.
            expect([over, measured, solid(src)(f.map([end + 5, 0]))]).toEqual([over, measured, !measured]);
          }
  });

  it("two walls that only touch at a corner still hold on to each other", () => {
    for (const f of FRAMES) {
      const has = solid(plan([lining(f), face(f, "m", 100, [2000, 100], [4000, 100])].join("\n  ")));
      expect([has(f.map([2025, 250])), has(f.map([1975, 150]))]).toEqual([true, true]);
    }
  });

  it("beside a curve, where the curve's side touches it", () => {
    // The outer face of the curve, 5200 from its centre, touches y = 200 at x = 2000, where the lining ends.
    const top = 5400 - 4000;
    const bow = `wall id=x exterior thickness 400 { (-1000,${top}) arc (5000,${top}) radius 5000 cw }`;
    const bowed = (r: string): string => `${r}\n  ${face(SAME, "l", 100, [2000, 200], [0, 200])}`;
    const has = solid(plan(bowed(bow)));
    expect([has([1995, 150]), has([2005, 150]), has([2000, 210])]).toEqual([true, false, true]);
  });

  it("in a component, turned and mirrored", () => {
    const body = `${line(SAME, "x", 400, OUTER)}\n  ${lining(SAME)}`;
    for (const way of ["", " rotate 90", " rotate 180", " mirror x", " rotate 90 mirror y"]) {
      const src = plan(`component bay() {\n  ${body}\n  }\n  place bay() as b at (10000,10000)${way}`);
      const l = compile(src, { noCache: true });
      expect(l.errors).toEqual([]);
      const walls = l.scene!.walls!;
      const { outline } = joinWallSet(walls, [])!.result;
      const [a, b] = walls.find((w) => w.thickness === 100)!.points as [{ x: number; y: number }, { x: number; y: number }]; // biome-ignore format: as above
      const u = { x: (b.x - a.x) / 2000, y: (b.y - a.y) / 2000 };
      const on = (d: number): boolean => loopsContain(outline, { x: a.x + u.x * d, y: a.y + u.y * d });
      expect([on(-5), on(5), on(1995), on(2005)]).toEqual([false, true, true, false]);
    }
  });

  it("with a door and a window in it, near the end", () => {
    const src = plan(`${line(SAME, "x", 400, OUTER)}
  ${lining(SAME)}
  opening on l at 1500 width 800
  window on l at 400 width 600`);
    const out = compile(src, { noCache: true });
    expect(out.errors).toEqual([]);
    expect(resolvePlan(src).ir!.walls.find((w) => w.id === "l")!.openings).toHaveLength(2);
    expect(runsOn(SAME, src.split("\n").slice(2, -2).join("\n"))).toBe("--");
  });

  it("taken down, against a wall that stays or one that goes with it", () => {
    for (const status of ["", "status demolish "]) {
      const src = plan(
        `${line(SAME, "x", 400, OUTER).replace("400 ", `400 ${status}`)}\n  ${face(SAME, "l", 100, [0, 200], [2000, 200], false, "status demolish ")}`,
      );
      const walls = compile(src, { noCache: true }).scene!.walls!;
      const gone = walls.filter((w) => w.status === "demolish" && w.thickness === 100);
      expect(gone).toHaveLength(1);
      expect(compile(src).svg).not.toMatch(/2050|-50[, ]/);
    }
  });
});

const ISSUE = (head: string, column = true): string => `plan "Haus" {
  units mm
  dims auto walls
  wall id=n exterior thickness 72cm material brick face left { (0, 0) (577.6cm, 0) }
  wall id=n2 exterior thickness 45cm face left { (577.6cm, 0) (7.52m, 0) }
  wall id=e exterior thickness 66cm material brick face left { (7.52m, 0) (7.52m, 8.12m) }
  wall id=s exterior thickness 72cm material brick face right { (0, 8.12m) (7.52m, 8.12m) }
  wall id=w exterior thickness 72cm material brick face right { (0, 0) (0, 8.12m) }
  room id=k from walls at (1m, 6.52m) label "K"
  wall id=v partition thickness 16cm material tile ${head}
  ${column ? "column id=c at (6060, 4733) size 800x760" : ""}
}
`;
const BY_FACE = "face left { (6860, 5493) (6860, 7400) }";

describe("the plan of #2858", () => {
  const src = ISSUE(BY_FACE);

  it("draws the wall from y 5493 to the face of the wall across it, column or none", () => {
    for (const s of [src, ISSUE(BY_FACE, false)]) {
      expect(compile(s).svg).toContain("M 6700,5493 L 6860,5493 L 6860,7400 L 6700,7400 Z");
      expect(compile(s).diagnostics).toEqual([]);
    }
  });

  it("gives the room the floor back, in the facts, the room from walls and the DXF", () => {
    // 6140 x 6680 and the step by the thinner wall, 1084 x 270, less 160 x 1907 of the lining.
    const net = (6140 * 6680 + 1084 * 270 - 160 * 1907) / 1e6;
    expect(describePlan(src).rooms[0]!.net_area_m2).toBe(Math.round(net * 100) / 100);
    const before = describePlan(ISSUE("{ (6780, 5493) (6780, 7400) }")).rooms[0]!.net_area_m2!;
    expect(before).toBeLessThan(net);
    expect(toDxf(compile(src).scene!)).toMatch(/\n-5493\n/);
    // A saved scene joins again as it was drawn: both walls measured, one end of each on the same line.
    const both = [face(SAME, "x", 400, [0, -200], [2000, -200]), lining(SAME), line(SAME, "y", 200, [[-100, 0], [-100, 900]])]; // biome-ignore format: as above
    const scene = compile(plan(both.join("\n  "))).scene!;
    expect(toDxf(JSON.parse(JSON.stringify(scene)))).toBe(toDxf(scene));
  });

  it("comes back from Plan JSON as it was drawn, from a component too, whichever instance leans", () => {
    const outer = line(SAME, "x", 400, OUTER);
    const part = (walls: string, ...at: string[]): string =>
      plan(`component bay() {\n    ${walls}\n  }\n  ${at.map((p, i) => `place bay() as b${i} at ${p}`).join("\n  ")}`);
    for (const body of [
      src,
      plan(`${outer}\n  ${lining(SAME)}`),
      part(`${outer}\n    ${lining(SAME)}`, "(0,0)", "(0,9000) rotate 90"),
      `${part(lining(SAME), "(0,9000)", "(0,0)").slice(0, -2)}  ${outer}\n}\n`,
    ]) {
      const { json } = planToJson(body);
      const back = planJsonToArch(json!);
      expect(back.diagnostics).toEqual([]);
      expect(back.source).toContain("face ");
      expect(compile(back.source!, { noCache: true }).svg).toBe(compile(body, { noCache: true }).svg);
    }
    // Nothing leans here, so the document is the centrelines it always was.
    expect(JSON.stringify(planToJson(plan(lining(SAME))).json)).not.toContain('"face"');
  });
});

describe("what a lining leaves alone", () => {
  const ring = line(SAME, "x", 400, [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]); // biome-ignore format: as above
  const room = 'room id=r at (0,0) size 6000x4000 label "R"\n  door at (1000,4000) width 900 wall x';

  it("an exterior lining does not open the shell", () => {
    const one = plan(
      `${ring}\n  ${room}\n  ${lining(SAME).replace("(0,200) (2000", "(1000,200) (3000").replace("partition", "exterior")}`,
    );
    const codes = lint(one).map((d) => d.code);
    expect(codes).toEqual(lint(plan(`${ring}\n  ${room}\n  wall id=l exterior thickness 100 { (1000,250) (3000,250) }`)).map((d) => d.code)); // biome-ignore format: as above
    expect(codes.filter((c) => /RING|OPEN|END/.test(c ?? ""))).toEqual([]);
  });

  it("the facts that measure the outside", () => {
    const one = describePlan(
      plan(`${ring}\n  ${room}\n  ${lining(SAME).replace("(0,200) (2000", "(1000,200) (3000")}`),
    );
    expect([one.bbox_outer?.w, one.bbox_outer?.h]).toEqual([6400, 4400]);
  });

  it("a plan with no `face`, byte for byte (measured before the change)", () => {
    const api = {
      compile,
      describe: describePlan,
      lint,
      stepsOf(s: string) {
        clearResolveCache();
        return evaluationSteps(resolveAll(parse(s).plan!));
      },
    };
    const all = CASES.slice(0, 11).map(([, others]) => plan([...others(SAME), "wall id=l partition thickness 100 { (0,250) (2000,250) }"].join("\n  "))); // biome-ignore format: as above
    expect(all.join("")).not.toContain("face");
    expect(lawDigest(api, all[0]!, undefined)).toBe("d4c3d8ba5b6e60441f7c02bb02316a29d9fbf066fc28dde176d56f46cc854570");
    expect(lawDigest(api, all[1]!, undefined)).toBe("8ec0b3e24832801eb2f18c9b1e0ffba703ee56d724ce628b1bd1f98ed1c0b21b");
    expect(lawDigest(api, all[9]!, undefined)).toBe("35c453a6d7e186edcbc048ba2f0409b8085b9bbd4075ac706f2cb6c7ddecd2e3");
    // Its ends still run on, whatever it only lies against.
    expect(runsOn(SAME, all[0]!.split("\n").slice(2, -2).join("\n"))).toBe("se");
  });
});
