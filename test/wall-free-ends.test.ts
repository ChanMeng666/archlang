/**
 * `src/geometry/free-ends.ts`: a wall end that nothing meets stops flush on its end point, straight or
 * curved, and an end whose square cap touches any other wall keeps that cap. The expected figures are the
 * closed-form ones of the written line and thickness, never a number read back from the module.
 */

import { describe, expect, it } from "vitest";
import { type Arc, arcFromChord, arcPointAt } from "../src/geometry/arc.js";
import { type EdgeLoop, loopArea, loopBBox, loopsContain, PointInterner, wallBand } from "../src/geometry/band.js";
import { costedBoxTree } from "../src/geometry/box-tree.js";
import { withStepMeter } from "../src/expr.js";
import { wallCorners } from "../src/geometry/corners.js";
import { wallEndFaces } from "../src/geometry/free-ends.js";
import { boxesMeet } from "../src/geometry/grid-index.js";
import { convexMeet } from "../src/geometry/polygon.js";
import { compile, describe as describePlan, joinWallSet, lint, resolvePlan, toDxf } from "../src/index.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { drawnView } from "../src/ir/sheet.js";
import { wallEndsOf } from "../src/ir/side-tables.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";

type Pt = readonly [number, number];
type Bow = { r: number; dir: "cw" | "ccw"; major?: boolean };
interface W {
  t: number;
  pts: readonly Pt[];
  /** The curve of each segment, by index. */
  bows?: readonly (Bow | undefined)[];
}

const P = ([x, y]: Pt) => ({ x, y });
const arcsOf = (w: W): (Arc | undefined)[] | undefined =>
  w.bows?.map((b, i) => (b ? arcFromChord(P(w.pts[i]!), P(w.pts[i + 1]!), b.r, b.dir, b.major ?? false)! : undefined));
const hand = (w: W) => ({
  thickness: w.t,
  closed: false,
  points: w.pts.map(P),
  ...(w.bows ? { arcs: arcsOf(w)! } : {}),
  material: "poche" as const,
  hatchScale: 1,
  hatchAngle: 0,
  openings: [],
});
const outlineOf = (walls: readonly W[]): EdgeLoop[] => joinWallSet(walls.map(hand), [])!.result.outline;
/** The outline with every end capped square, as it was drawn before free ends stopped flush. */
const cappedOf = (walls: readonly W[]): EdgeLoop[] => {
  const corners = wallCorners(walls.map(hand));
  const intern = new PointInterner();
  return walls.flatMap((w, i) => wallBand(hand(w), intern, undefined, corners?.[i] ?? null));
};
const areaOf = (loops: readonly EdgeLoop[]): number => loops.reduce((a, l) => a + loopArea(l), 0);
/** Every vertex, rounded to 0.01 mm and sorted. */
const vertices = (loops: readonly EdgeLoop[]): string[] =>
  loops
    .flat()
    .map((e) => (e.t === "line" ? e.a : e.arc.a))
    .map((p) => `${+p.x.toFixed(2) + 0},${+p.y.toFixed(2) + 0}`)
    .sort();
/** Which ends of each wall stop flush. */
const freeOf = (walls: readonly W[]): string[] => {
  const faces = wallEndFaces(walls.map(hand));
  return walls.map((_, i) => `${faces?.[i]?.start?.free ? "s" : "-"}${faces?.[i]?.end?.free ? "e" : "-"}`);
};

const LONE: W = { t: 200, pts: [[0, 0], [4000, 0]] }; // biome-ignore format: a plan reads best on one line
/** A quarter circle of 1000 mm leaving (4000,0) along the x axis. */
const CURVE: W = { t: 200, pts: [[4000, 0], [5000, 1000]], bows: [{ r: 1000, dir: "cw" }] }; // biome-ignore format: as above
const plan = (body: string): string => `plan "p" {\n  units mm\n  ${body}\n}\n`;
const wallsOf = (src: string) => resolvePlan(src).ir!.walls;

describe("a free end stops flush on its end point", () => {
  it("a lone straight wall is its length by its thickness", () => {
    expect(vertices(outlineOf([LONE]))).toEqual(["0,-100", "0,100", "4000,-100", "4000,100"]);
  });

  it("an oblique one is cut square across itself", () => {
    const loops = outlineOf([{ t: 100, pts: [[0, 0], [3000, 4000]] }]); // biome-ignore format: as above
    expect(vertices(loops)).toEqual(["-40,30", "2960,4030", "3040,3970", "40,-30"].sort());
    expect(areaOf(loops)).toBeCloseTo(5000 * 100, 6);
  });

  it("a lone curve stops on the radius through each end", () => {
    const loops = outlineOf([CURVE]);
    expect(vertices(loops)).toEqual(["4000,-100", "4000,100", "4900,1000", "5100,1000"].sort());
    expect(areaOf(loops)).toBeCloseTo((Math.PI / 4) * (1100 ** 2 - 900 ** 2), 3);
  });

  it("a curve past a half circle, and one tighter than half its wall", () => {
    const c: W = { t: 100, pts: [[0, 0], [600, 0]], bows: [{ r: 500, dir: "cw", major: true }] }; // biome-ignore format: as above
    const sweep = Math.abs(arcsOf(c)![0]!.sweep);
    expect(sweep).toBeGreaterThan(Math.PI);
    expect(areaOf(outlineOf([c]))).toBeCloseTo(sweep * 500 * 100, 3);
    // The inner face has shrunk to the centre: a half disc of 40 + 60 mm.
    const tight: W = { t: 120, pts: [[0, 0], [40, 40]], bows: [{ r: 40, dir: "cw" }] }; // biome-ignore format: as above
    expect(freeOf([tight])).toEqual(["se"]);
    expect(areaOf(outlineOf([tight]))).toBeCloseTo((Math.PI / 4) * 100 ** 2, 3);
  });

  it("a bent wall keeps its bends and loses only its two caps", () => {
    const bent: W = { t: 200, pts: [[0, 0], [4000, 0], [4000, 3000]] }; // biome-ignore format: as above
    expect(vertices(outlineOf([bent]))).toEqual(
      ["0,-100", "0,100", "3900,100", "3900,3000", "4100,-100", "4100,3000"].sort(),
    );
    const bowed: W = { t: 200, pts: [[0, 0], [4000, 0], [5000, 1000]], bows: [undefined, CURVE.bows![0]] }; // biome-ignore format: as above
    expect(areaOf(outlineOf([bowed]))).toBeCloseTo(4000 * 200 + (Math.PI / 4) * (1100 ** 2 - 900 ** 2), 3);
  });

  it("whichever end the wall is written from", () => {
    for (const w of [
      LONE,
      CURVE,
      {
        t: 150,
        pts: [
          [0, 0],
          [2000, 500],
          [2500, 2500],
        ],
      } satisfies W,
    ]) {
      const flip = (b?: Bow): Bow | undefined => b && { ...b, dir: b.dir === "cw" ? "ccw" : "cw" };
      const back: W = {
        ...w,
        pts: [...w.pts].reverse(),
        ...("bows" in w && w.bows ? { bows: [...w.bows].reverse().map(flip) } : {}),
      };
      expect(vertices(outlineOf([back]))).toEqual(vertices(outlineOf([w])));
    }
  });
});

describe("an end whose cap touches a wall keeps it, so no gap opens", () => {
  const run = (t: number, a: Pt, b: Pt): W => ({ t, pts: [a, b] });
  const cases: Array<[string, W[], string[]]> = [
    ["a T on the centreline", [run(200, [0, 0], [4000, 0]), run(100, [2000, 0], [2000, 3000])], ["se", "-e"]],
    ["an oblique T", [run(200, [0, 0], [6000, 0]), run(200, [2000, 0], [4000, 2000])], ["se", "-e"]],
    ["a wall stopped on another's face", [run(200, [0, 0], [4000, 0]), run(100, [2000, 100], [2000, 3000])], ["se", "-e"]],
    ["a wall 50 mm short of another's face", [LONE, run(200, [4150, -2000], [4150, 2000])], ["s-", "se"]],
    ["a cap that just touches", [LONE, run(200, [4200, -2000], [4200, 2000])], ["s-", "se"]],
    ["a cap 1 mm clear", [LONE, run(200, [4201, -2000], [4201, 2000])], ["se", "se"]],
    ["two ends whose caps close the gap between them", [LONE, run(200, [4200, 0], [6000, 0])], ["s-", "-e"]],
    ["two ends just further apart", [LONE, run(200, [4201, 0], [6000, 0])], ["se", "se"]],
    ["a corner of two walls", [LONE, run(100, [4000, 0], [4000, 3000])], ["s-", "-e"]],
    ["three ends on a point", [LONE, run(100, [4000, 0], [4000, 3000]), run(100, [4000, 0], [7000, 500])], ["s-", "-e", "-e"]],
    ["a thickness change in line", [LONE, run(100, [4000, 0], [8000, 0])], ["s-", "-e"]],
    ["a thin wall crossing a thick one's cap between its corners", [run(900, [0, 0], [4000, 0]), run(20, [4200, 130], [9000, 130])], ["s-", "-e"]],
    ["a curve running on from a wall's end", [LONE, CURVE], ["s-", "-e"]],
    ["a curve landing on a wall", [CURVE, run(200, [5000, -2000], [5000, 4000])], ["s-", "se"]],
    ["a curve landing square on a wall", [CURVE, run(200, [3000, 1000], [7000, 1000])], ["s-", "se"]],
    ["a wall landing on a curve", [CURVE, run(200, [4707, 293], [6500, -1500])], ["se", "-e"]],
    ["a wall stopping short of a curve's outer face", [CURVE, run(100, [4799, 201], [6500, -1500])], ["se", "-e"]],
    ["a wall inside a curve, clear of it", [CURVE, run(100, [4000, 1000], [4500, 500])], ["se", "se"]],
    ["a curve's end beside another curve's", [CURVE, { t: 200, pts: [[5000, 1150], [4000, 2150]], bows: [{ r: 1000, dir: "cw" }] }], ["s-", "-e"]],
    ["the two ends of one curve, nearly a ring", [{ t: 100, pts: [[0, 0], [80, 0]], bows: [{ r: 500, dir: "cw", major: true }] }], ["--"]],
    ["the two ends of one curve, further apart", [{ t: 100, pts: [[0, 0], [160, 0]], bows: [{ r: 500, dir: "cw", major: true }] }], ["se"]],
    ["a wall that comes back beside itself", [{ t: 100, pts: [[0, 0], [3000, 0], [3000, 2000], [1000, 2000], [1000, 90]] }], ["s-"]],
    ["a last run shorter than half the wall", [{ t: 300, pts: [[0, 0], [3000, 0], [3000, 140]] }], ["s-"]],
    ["the tip of a sharp bend", [run(100, [0, 0], [3000, 0]), { t: 200, pts: [[6000, -1000], [3290, 0], [6000, 1000]] }], ["s-", "se"]],
  ]; // biome-ignore format: a table reads best one case a line
  it.each(cases)("%s", (_name, walls, want) => {
    expect(freeOf(walls)).toEqual(want);
    // Whatever order they are written in.
    expect(freeOf([...walls].reverse())).toEqual([...want].reverse());
  });

  it("leaves the outline round a kept cap alone, curves and straights both ways", () => {
    for (const [name, walls] of cases) {
      const now = outlineOf(walls);
      const free = freeOf(walls);
      const ends = walls.flatMap((w, i) => [
        ...(free[i]![0] === "s" ? [{ p: w.pts[0]!, r: w.t }] : []),
        ...(free[i]![1] === "e" ? [{ p: w.pts[w.pts.length - 1]!, r: w.t }] : []),
      ]);
      const away = (v: string): boolean => {
        const [x, y] = v.split(",").map(Number) as unknown as Pt;
        return ends.every(({ p, r }) => Math.hypot(p[0] - x, p[1] - y) > r * 0.8);
      };
      const before = joinWallSet(
        walls.map(hand).map((w) => w),
        [],
      )!;
      expect(vertices(before.result.outline).filter(away), name).toEqual(vertices(now).filter(away));
      // Nothing that was wall anywhere but in a free end's cap has gone.
      const capped = cappedOf(walls);
      for (const [i, w] of walls.entries()) {
        for (const [k, p] of w.pts.entries()) {
          if (free[i]![0] === "s" && k === 0) continue;
          if (free[i]![1] === "e" && k === w.pts.length - 1) continue;
          for (let a = 0; a < 16; a++) {
            const q = { x: p[0] + w.t * 0.45 * Math.cos(a), y: p[1] + w.t * 0.45 * Math.sin(a) };
            if (loopsContain(capped, q)) expect(loopsContain(now, q), `${name} ${i} ${k} ${a}`).toBe(true);
          }
        }
      }
    }
  });

  it("a run an `open between` clause voids has no free end", () => {
    const open = { ...hand(LONE), _derived: { open: {} } };
    expect(wallEndFaces([open])).toBeNull();
  });
});

describe("the tip a mitre leaves out is nothing to close on (RM9.600)", () => {
  // A 200 mm wall that turns 45 degrees at (2000,0): its outer faces meet at (2041.4,-100). The square cap of
  // either run would have a corner past that, at (2100,-100) and at (2000,-141.4).
  const BENT: W = { t: 200, pts: [[0, 0], [2000, 0], [3000, 1000]] }; // biome-ignore format: as above
  const HALVES: W[] = [
    { t: 200, pts: [[0, 0], [2000, 0]] }, // biome-ignore format: as above
    { t: 200, pts: [[2000, 0], [3000, 1000]] }, // biome-ignore format: as above
  ];
  /** A wall of the same thickness coming down on the bend, its last point at y `end`: its cap reaches 100 mm further. */
  const onto = (end: number, x = 2000): W => ({ t: 200, pts: [[x, -3000], [x, end]] }); // biome-ignore format: as above

  it("a cap that stops 20 mm short of the drawn bend is free, and one that touches it is not", () => {
    for (const bend of [[BENT], HALVES]) {
      expect(freeOf([...bend, onto(-220)]).at(-1)).toBe("se");
      expect(freeOf([...bend, onto(-201)]).at(-1)).toBe("se");
      expect(freeOf([...bend, onto(-200)]).at(-1)).toBe("s-");
      expect(freeOf([...bend, onto(-150)]).at(-1)).toBe("s-");
    }
  });

  it("mirrored, turned and written from the other end", () => {
    const each = (w: W, f: (p: Pt) => Pt): W => ({ ...w, pts: w.pts.map(f) });
    for (const f of [([x, y]: Pt): Pt => [x, -y], ([x, y]: Pt): Pt => [-x, y], ([x, y]: Pt): Pt => [y, x]])
      for (const bend of [BENT, { ...BENT, pts: [...BENT.pts].reverse() }]) {
        expect(freeOf([each(bend, f), each(onto(-220), f)])[1]).toBe("se");
        expect(freeOf([each(bend, f), each(onto(-190), f)])[1]).toBe("s-");
      }
  });

  it("where a straight run turns into a curve", () => {
    // The curve leaves (2000,0) at 45 degrees like the run above, so its cap there has the same corner.
    const bowed: W = { t: 200, pts: [[0, 0], [2000, 0], [2000, 2000]], bows: [undefined, { r: 1414.3, dir: "cw" }] }; // biome-ignore format: as above
    expect(freeOf([bowed, onto(-220)])[1]).toBe("se");
    expect(freeOf([bowed, onto(-190)])[1]).toBe("s-");
  });

  it("a bend drawn with a bevel is met on the bevel", () => {
    // 150 degrees back on itself: past the mitre limit, so the corner is cut between the two outer faces.
    const sharp: W = { t: 200, pts: [[0, 0], [2000, 0], [268, 1000]] }; // biome-ignore format: as above
    const at = (x: number): W => ({ t: 100, pts: [[4000, 0], [x, 0]] }); // biome-ignore format: as above
    const reach = Math.max(...wallBand(hand(sharp), new PointInterner(), undefined, null).flat().map((e) => (e.t === "line" ? e.a.x : e.arc.a.x))); // biome-ignore format: as above
    expect(reach).toBeGreaterThan(2000);
    expect(freeOf([sharp, at(2020)])[1]).toBe("s-");
    expect(freeOf([sharp, at(Math.ceil(reach) + 51)])[1]).toBe("se");
  });

  it("a cap wholly inside the tip a bend with a curve does draw keeps its wall closed", () => {
    // The outer faces, y -200 and 800 mm round (4000,0), meet at (3225.4,-200), past the radius the curve starts on.
    const host: W = { t: 400, pts: [[0, 0], [3000, 0], [4000, 1000]], bows: [undefined, { r: 1000, dir: "ccw" }] }; // biome-ignore format: as above
    const to = (x: number, y: number, from: Pt): W => ({ t: 20, pts: [from, [x, y]] });
    const turned = { ...host, pts: [...host.pts].reverse(), bows: [{ r: 1000, dir: "cw" as const }, undefined] };
    for (const h of [host, turned]) {
      expect(freeOf([h, to(3150, -60, [3900, -60])])[1]).toBe("s-");
      expect(freeOf([h, to(3180, -20, [5000, -1500])])[1]).toBe("s-");
      // The curve's face is at x 3202.3 on y -60, and the cap 10 mm long.
      expect(freeOf([h, to(3212, -60, [3900, -60])])[1]).toBe("s-");
      expect(freeOf([h, to(3215, -60, [3900, -60])])[1]).toBe("se");
    }
  });

  it("no cap of a wall beside a random bend is taken off while it stands on drawn wall", () => {
    let seed = 777;
    const rnd = (): number => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T>(of: readonly T[]): T => of[Math.floor(rnd() * of.length)]!;
    const off = ([x, y]: Pt, l: number, a: number): Pt => [Math.round(x + l * Math.cos(a)), Math.round(y + l * Math.sin(a))]; // biome-ignore format: as above
    let [free, inside] = [0, 0];
    for (let k = 0; k < 1500; k++) {
      const t = pick([100, 200, 300]);
      let way = rnd() * 6.283;
      const pts: Pt[] = [[0, 0]];
      const bows: (Bow | undefined)[] = [];
      for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) {
        way += (rnd() - 0.5) * 4.4;
        const l = pick([60, 200, 400, 900]);
        pts.push(off(pts.at(-1)!, l, way));
        bows.push(rnd() < 0.5 ? { r: Math.round(l * (0.55 + rnd())) + 2, dir: "cw" } : undefined);
      }
      const end = off(pick(pts.slice(1, -1)), t * (0.2 + rnd() * 1.5), rnd() * 6.283);
      const lone: W = { t: pick([20, 100]), pts: [end, off(end, 1500, rnd() * 6.283)] };
      const bent: W = { t, pts, bows };
      if (wallCorners([bent, lone].map(hand)) || !wallEndFaces([bent, lone].map(hand))?.[1]?.start?.free) continue;
      free++;
      const drawn = wallBand(hand(bent), new PointInterner(), undefined, null);
      const [[ex, ey], [fx, fy]] = lone.pts as [Pt, Pt];
      const d = { x: (ex - fx) / Math.hypot(ex - fx, ey - fy), y: (ey - fy) / Math.hypot(ex - fx, ey - fy) };
      for (let i = 0; i <= 8; i++)
        for (let j = -4; j <= 4; j++) {
          const [on, across] = [(lone.t * i) / 16, (lone.t * j) / 8];
          if (loopsContain(drawn, { x: ex + d.x * on - d.y * across, y: ey + d.y * on + d.x * across })) inside++;
        }
    }
    expect(free).toBeGreaterThan(300);
    expect(inside).toBe(0);
  });
});

describe("a last point just past another (RM9.600)", () => {
  it("a thick wall with a short last piece in line stops on its last point too", () => {
    // Its square cap touched the wall's own run before the last piece, which is no other wall: it was drawn to y 3300.
    const boxOf = (points: string) => {
      const src = plan(`wall id=a exterior thickness 600 { ${points} }`);
      expect(describePlan(src).bbox_outer).toEqual({ w: 600, h: 3000 });
      return loopBBox(wallBand(wallsOf(src)[0]!, new PointInterner())[0]!);
    };
    const want = { minX: 3700, minY: 0, maxX: 4300, maxY: 3000 };
    expect(boxOf("(4000,0) (4000,3000)")).toEqual(want);
    expect(boxOf("(4000,0) (4000,2900) (4000,3000)")).toEqual(want);
    expect(boxOf("(4000,3000) (4000,2900) (4000,0)")).toEqual(want);
  });
});

describe("every reader has the same end", () => {
  const stub = (t: number, how = ""): string =>
    plan(
      `wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  wall id=p partition thickness ${t}${how} { (3000,0) (3000,2500) }\n  room id=r at (0,0) size 6000x5000 label "Room"`,
    );

  it("the room gains the floor the cap stood on", () => {
    // 30 m² less half of 200 mm all round, less the partition from the shell's face to its written end.
    const net = (6000 - 200) * (5000 - 200) - 300 * (2500 - 100);
    expect(describePlan(stub(300)).rooms![0]!.net_area_m2).toBe(+(net / 1e6).toFixed(2));
  });

  it("bbox_outer, the page and the drawing stop on the end point", () => {
    const src = plan("wall id=a exterior thickness 300 { (0,0) (4000,0) }");
    expect(describePlan(src).bbox_outer).toEqual({ w: 4000, h: 300 });
    const box = loopBBox(wallBand(wallsOf(src)[0]!, new PointInterner())[0]!);
    expect([box.minX, box.maxX]).toEqual([0, 4000]);
    const curve = plan("wall id=a exterior thickness 200 { (4000,0) arc (5000,1000) radius 1000 cw }");
    expect(describePlan(curve).bbox_outer).toEqual({ w: 1100, h: 1100 });
  });

  it("the takeoff's faces are the drawn outline's", () => {
    const d = describePlan(plan("wall id=a exterior thickness 300 { (0,0) (4000,0) }"), { facts: ["quantities"] });
    expect(d.quantities!.walls[0]!.length_face_mm).toBe(2 * 4000 + 2 * 300);
  });

  it("a cloned scene writes the same DXF", () => {
    const scene = compile(plan("wall id=a exterior thickness 300 { (0,0) (4000,0) (4000,2000) }")).scene!;
    expect(toDxf(structuredClone(scene))).toBe(toDxf(scene));
  });

  it("standing and demolished walls are read as two sets", () => {
    const src = plan(
      "wall id=a exterior thickness 200 { (0,0) (4000,0) }\n  wall id=b partition thickness 200 status demolish { (4000,-2000) (4000,2000) }",
    );
    const box = loopBBox(wallBand(wallsOf(src)[0]!, new PointInterner())[0]!);
    expect(box.maxX).toBe(4000);
  });

  it.each(["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"])(
    "a placed component's ends are its own,%s",
    (how) => {
      const body = "wall id=a exterior thickness 200 { (0,0) (4000,0) arc (5000,1000) radius 1000 cw }";
      const walls = wallsOf(plan(`component c() {\n  ${body}\n  }\n  place c() as u at (9000,9000)${how}`));
      expect(areaOf(joinWallSet(walls, [])!.result.outline)).toBeCloseTo(
        4000 * 200 + (Math.PI / 4) * (1100 ** 2 - 900 ** 2),
        2,
      );
    },
  );
});

describe("a demolished wall's end looks at the standing walls beside it", () => {
  const boxOf = (src: string, id: string) =>
    loopBBox(
      wallBand(drawnView(resolveAll(parse(src).plan!).ir).walls.find((w) => w.id === id)!, new PointInterner())[0]!,
    );
  const between = (how: string, from = 140, to = 4860): string =>
    plan(
      `wall id=n exterior thickness 200 { (0,0) (6000,0) }\n  wall id=s exterior thickness 200 { (0,5000) (6000,5000) }\n  wall id=x partition thickness 200${how} { (3000,${from}) (3000,${to}) }`,
    );

  it("one that stops just short of them runs into them, as one that stands does", () => {
    for (const how of ["", " status new", " status demolish"]) {
      const { minY, maxY } = boxOf(between(how), "x");
      expect([minY, maxY], how).toEqual([40, 4960]);
    }
    // Its cap reaches the face and no further, then stops a millimetre clear of it.
    expect(boxOf(between(" status demolish", 200, 4799), "x")).toMatchObject({ minY: 100, maxY: 4799 });
  });

  describe("one that carries on in line from a standing wall's own end stops on that end (RM-D447)", () => {
    // The standing wall runs along y 0 to (3000,0), and the demolished one from there to (6000,0).
    const STAY = "thickness 200 { (0,0) (3000,0) }";
    const GONE = "thickness 200 status demolish { (3000,0) (6000,0) }";
    const pair = (stay: string, gone: string, more = ""): string =>
      plan(`wall id=stay partition ${stay}\n  wall id=gone partition ${gone}\n  ${more}`);
    const gone = (stay: string, take: string, more = "") => boxOf(pair(stay, take, more), "gone");

    it("the dashes begin where the standing wall stops, at x 3000 and not 2900", () => {
      expect(gone(STAY, GONE)).toEqual({ minX: 3000, maxX: 6000, minY: -100, maxY: 100 });
      expect(boxOf(pair(STAY, GONE), "stay")).toEqual({ minX: 0, maxX: 3000, minY: -100, maxY: 100 });
      // Whichever end each is written from.
      expect(gone("thickness 200 { (3000,0) (0,0) }", GONE).minX).toBe(3000);
      expect(gone(STAY, "thickness 200 status demolish { (6000,0) (3000,0) }").minX).toBe(3000);
      // With a vertex just before the standing end.
      expect(gone("thickness 200 { (0,0) (2950,0) (3000,0) }", GONE).minX).toBe(3000);
    });

    it("between two walls that stay it is as long as written", () => {
      expect(gone(STAY, GONE, "wall id=on partition thickness 200 { (6000,0) (9000,0) }")).toMatchObject({ minX: 3000, maxX: 6000 }); // biome-ignore format: a plan and its box
    });

    it("turned and mirrored", () => {
      const each = (f: (x: number, y: number) => string): string =>
        pair(STAY, GONE).replaceAll(/\((\d+),(\d+)\)/g, (_, x: string, y: string) => f(Number(x), Number(y)));
      expect(
        boxOf(
          each((x, y) => `(${7000 - x},${y})`),
          "gone",
        ).maxX,
      ).toBe(4000);
      expect(
        boxOf(
          each((x, y) => `(${y},${x})`),
          "gone",
        ).minY,
      ).toBe(3000);
      expect(
        boxOf(
          each((x, y) => `(${y},${7000 - x})`),
          "gone",
        ).maxY,
      ).toBe(4000);
      // 3-4-5: from (1800,2400) on, its end corners lie 80 by 60 mm either side of that point.
      const oblique = boxOf(
        each((x) => `(${x * 0.6},${x * 0.8})`),
        "gone",
      );
      expect(oblique.minX).toBeCloseTo(1720, 6);
      expect(oblique.minY).toBeCloseTo(2340, 6);
    });

    it("of another thickness than the wall that stays", () => {
      expect(gone("thickness 400 { (0,0) (3000,0) }", GONE).minX).toBe(3000);
      expect(gone(STAY, "thickness 400 status demolish { (3000,0) (6000,0) }").minX).toBe(3000);
    });

    it("from the end of a curve, and as a curve", () => {
      // A quarter circle round (3000,1000) that comes to (3000,0) running along y 0.
      expect(gone("thickness 200 { (2000,1000) arc (3000,0) radius 1000 cw }", GONE).minX).toBe(3000);
      const bowed = "thickness 200 status demolish { (3000,0) arc (4000,1000) radius 1000 cw }";
      expect(gone(STAY, bowed).minX).toBe(3000);
    });

    it("not quite in line, or not from the end itself, it keeps its cap", () => {
      // 30 mm out of line over 3000: the cap's end face stands half a thickness back along the wall.
      expect(gone(STAY, "thickness 200 status demolish { (3000,0) (6000,30) }").minX).toBeLessThan(2902);
      // 20 mm to the side, and 20 mm past the end.
      expect(gone(STAY, "thickness 200 status demolish { (3000,20) (6000,20) }").minX).toBe(2900);
      expect(gone(STAY, "thickness 200 status demolish { (3020,0) (6000,0) }").minX).toBe(2920);
      // Square to it, round the corner of its end.
      expect(gone(STAY, "thickness 200 status demolish { (3000,0) (3000,3000) }").minY).toBe(-100);
    });

    it("into a wall's side it keeps its cap, a wall's end beside it or not", () => {
      const across = "wall id=t partition thickness 200 { (3000,-2000) (3000,2000) }";
      expect(gone("thickness 200 { (0,5000) (3000,5000) }", GONE, across).minX).toBe(2900);
      // Three walls on one point: it carries on from one of them, and runs into the side of the other.
      expect(gone(STAY, GONE, across).minX).toBe(2900);
    });

    it("where the standing end keeps its cap for a wall below, the demolished end keeps its own (RM9.609)", () => {
      // The wall below starts at x 3050: under the standing end's cap (3000 to 3100) and not under the demolished
      // one's (2900 to 3000), which it so has no reason of its own to keep. The standing end is not free, so the
      // demolished one has no free end to stop on: each runs half its 200 mm past x 3000. Over a partition, which
      // closes nothing, the standing end is free and both stop at 3000.
      const over = (below: string): number[] => {
        const src = plan(
          `level 0 {\n    wall id=low ${below} thickness 200 { (3050,0) (9000,0) }\n    room id=a at (0,0) size 9000x3000 label "Low"\n  }\n  level 1 {\n    wall id=stay exterior ${STAY}\n    wall id=gone exterior ${GONE}\n    room id=b at (0,0) size 9000x3000 label "Up"\n  }`,
        );
        const { levels } = resolveAll(parse(src).plan!);
        const box = (id: string) =>
          loopBBox(wallBand(drawnView(levels[1]!.ir).walls.find((w) => w.id === id)!, new PointInterner())[0]!);
        return [box("stay").maxX, box("gone").minX];
      };
      expect(over("exterior")).toEqual([3100, 2900]);
      expect(over("partition")).toEqual([3000, 3000]);
    });

    it("moves the drawing alone, and a cloned scene draws the same", () => {
      const src = pair(STAY, GONE, "wall id=s exterior thickness 200 { (-500,-3000) (7000,-3000) (7000,3000) (-500,3000) close }\n  room id=r at (-500,-3000) size 7500x6000 label \"Room\""); // biome-ignore format: one plan
      const without = src.replace(/ {2}wall id=gone.*\n/, "");
      expect(without).not.toBe(src);
      expect(describePlan(src).rooms).toEqual(describePlan(without).rooms);
      expect(describePlan(src).totals).toEqual(describePlan(without).totals);
      const scene = compile(src).scene!;
      expect(toDxf(structuredClone(scene))).toBe(toDxf(scene));
    });
  });

  it("a standing wall's end does not look at a demolished one", () => {
    const src = between("").replace(/thickness 200 \{ \(0,/g, "thickness 200 status demolish { (0,");
    expect(boxOf(src, "x")).toMatchObject({ minY: 140, maxY: 4860 });
  });

  it("a wall that takes a demolished one's place leaves both as long as written", () => {
    const line = "{ (0,0) (4000,0) }";
    const src = plan(
      `wall id=x partition thickness 200 status demolish ${line}\n  wall id=n partition thickness 200 status new ${line}`,
    );
    for (const id of ["x", "n"]) expect(boxOf(src, id)).toMatchObject({ minX: 0, maxX: 4000 });
  });

  it("a cloned scene writes the same DXF", () => {
    const scene = compile(between(" status demolish")).scene!;
    expect(scene.walls!.map((w) => w._capped)).toEqual([undefined, undefined, { start: true, end: true }]);
    expect(toDxf(structuredClone(scene))).toBe(toDxf(scene));
  });
});

it("a column closes nothing: an end beside one, or under it, is free", () => {
  const src = plan("wall id=a exterior thickness 200 { (0,0) (4000,0) }\n  column at (4000,0) size 300x300");
  expect(wallEndsOf(wallsOf(src)[0]!)).toMatchObject({ start: { free: true }, end: { free: true } });
});

describe("openings near a free end", () => {
  const at = (x: number): string =>
    plan(`wall id=a exterior thickness 200 { (0,0) (4000,0) }\n  door id=d on a at ${x} width 800`);

  it("leave the pier that is written, and none beyond the end", () => {
    const loops = joinWallSet(wallsOf(at(3400)), [])!.result.outline;
    expect(areaOf(loops)).toBeCloseTo((4000 - 800) * 200, 6);
    expect(Math.max(...loops.map((l) => loopBBox(l).maxX))).toBe(4000);
  });

  it("a door hard against the end leaves no stub past it", () => {
    const loops = joinWallSet(wallsOf(at(3600)), [])!.result.outline;
    expect(areaOf(loops)).toBeCloseTo(3200 * 200, 6);
    expect(Math.max(...loops.map((l) => loopBBox(l).maxX))).toBe(3200);
  });

  it("one that runs past the end is still reported, by the same distance", () => {
    const past = lint(at(3700)).filter((d) => d.code === "W_OPENING_PAST_WALL_END");
    expect(past.map((d) => d.message)).toEqual([expect.stringContaining("100 mm")]);
  });
});

describe("the checks on gaps report what they did", () => {
  const facing = (x: number, t = 100): string =>
    plan(
      `wall id=a exterior thickness ${t} { (0,0) (4000,0) }\n  wall id=b exterior thickness ${t} { (${x},-2000) (${x},2000) }`,
    );
  const short = (src: string): string[] =>
    lint(src)
      .filter((d) => d.code === "W_WALL_END_SHORT")
      .map((d) => d.message);

  it("a slit past a free end is measured from where its cap stood, thick walls included (RM-D430)", () => {
    // The face of b stands at x - 50: 110 mm past the end, 60 mm past where the cap stood.
    expect(short(facing(4160))).toEqual([expect.stringContaining("ends 60 mm short")]);
    // Half of 400 mm either way: 230 mm past the end, 30 mm past the cap.
    expect(short(facing(4430, 400))).toEqual([expect.stringContaining("ends 30 mm short")]);
    // Over 100 mm past the cap it is a wall that ends in the open, as before.
    expect(short(facing(4210))).toEqual([]);
    expect(short(facing(4100))).toEqual([]);
  });

  it("two ends facing each other are one slit, measured from cap to cap", () => {
    const src = plan(
      "wall id=a exterior thickness 100 { (0,0) (4000,0) }\n  wall id=b exterior thickness 100 { (4130,0) (8000,0) }",
    );
    expect(short(src)).toEqual([expect.stringContaining("ends 30 mm short")]);
  });

  it("the message says what the figure counts, and no slit the drawing does not show", () => {
    const src = plan(
      "wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n  wall id=p partition thickness 100 { (4000,230) (4000,5000) }",
    );
    expect(short(src)).toEqual([
      expect.stringMatching(
        /ends 80 mm short of an exterior wall on the line y 0, counting each loose wall end as running on half its own thickness past its last point\. The two do not meet, so the walls do not close\.$/,
      ),
    ]);
  });

  it("a shell closed by its caps keeps its gross area, and an open one its warning", () => {
    const shell = (gap: number): string =>
      plan(
        `wall id=a exterior thickness 300 { (${gap},0) (6000,0) (6000,5000) (0,5000) (0,0) }\n  room id=r at (0,0) size 6000x5000 label "Room" uses living`,
      );
    expect(describePlan(shell(290)).totals.gross_internal_area_m2).toBe(+((5700 * 4700) / 1e6).toFixed(2));
    const open = lint(shell(900)).map((d) => d.code);
    expect(open).toContain("W_EXTERIOR_RING_OPEN");
  });
});

describe("an end on an exterior wall of the storey below keeps its cap", () => {
  /** Storey 1 as given over a shell 6000 x 8000 mm, its long walls the eaves, and what storey 1 has free. */
  const over = (attic: string, ground = "", status = ""): string => `plan "p" {
  units mm
  level 0 {
    wall id=shell exterior thickness 300${status} { (0,0) (6000,0) (6000,8000) (0,8000) close }
    ${ground}
    room id=r at (0,0) size 6000x8000 label "Room"
  }
  level 1 {
    ${attic}
    room id=a at (0,0) size 6000x8000 label "Attic"
  }
}
`;
  const freeIn = (src: string): string[] => {
    const r = resolveAll(parse(src).plan!);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return drawnView(r.levels[1]!.ir).walls.map((w) => {
      const e = wallEndsOf(w);
      return `${w.id}:${e?.start?.free ? "s" : "-"}${e?.end?.free ? "e" : "-"}`;
    });
  };
  const gable = "wall id=g exterior thickness 300 { (0,0) (6000,0) }";

  it("a gable on the ring below, over its own wall there, is as long as it was", () => {
    expect(freeIn(over(gable))).toEqual(["g:--"]);
    const attic = resolveAll(parse(over(gable)).plan!).levels[1]!.ir.walls;
    const box = loopBBox(wallBand(attic[0]!, new PointInterner())[0]!);
    expect([box.minX, box.maxX]).toEqual([-150, 6150]);
  });

  it("whichever end it is written from, inside the plan, oblique, or stopped on the inner face", () => {
    expect(freeIn(over("wall id=g exterior thickness 300 { (6000,8000) (0,8000) }"))).toEqual(["g:--"]);
    expect(freeIn(over("wall id=p partition thickness 100 { (0,4000) (6000,4000) }"))).toEqual(["p:--"]);
    expect(freeIn(over("wall id=p partition thickness 100 { (0,2000) (6000,5000) }"))).toEqual(["p:--"]);
    expect(freeIn(over("wall id=p partition thickness 100 { (150,4000) (5850,4000) }"))).toEqual(["p:--"]);
  });

  it("one end on the eaves and one in the open are read each for itself", () => {
    expect(freeIn(over("wall id=p partition thickness 100 { (0,4000) (3000,4000) }"))).toEqual(["p:-e"]);
  });

  it("a gable that stops at the knee line, on the gable wall that goes on below", () => {
    expect(freeIn(over("wall id=g exterior thickness 300 { (1000,0) (5000,0) }"))).toEqual(["g:--"]);
  });

  it("a partition below closes nothing", () => {
    const cross = "wall id=c partition thickness 100 { (3000,0) (3000,8000) }";
    expect(freeIn(over("wall id=p partition thickness 100 { (0,4000) (3000,4000) }", cross))).toEqual(["p:-e"]);
  });

  it("a gable on a curved eaves wall keeps it too", () => {
    const apse = "wall id=apse exterior thickness 300 { (6000,2000) arc (6000,6000) radius 2000 cw }";
    expect(freeIn(over("wall id=p partition thickness 100 { (6500,4000) (8000,4000) }", apse))).toEqual(["p:s-"]);
  });

  it("a standing gable does not rest on a wall taken down", () => {
    expect(freeIn(over(gable, "", " status demolish"))).toEqual(["g:se"]);
    expect(freeIn(over(gable.replace("300 {", "300 status demolish {"), "", " status demolish"))).toEqual(["g:--"]);
  });

  it("reads only the storey right below, on a sheet as without one", () => {
    const far = "wall id=g exterior thickness 300 { (0,8000) (6000,8000) }";
    const three = `${over(far).trimEnd().slice(0, -1)}  level 2 {\n    ${gable}\n    room id=b at (0,0) size 6000x8000 label "Loft"\n  }\n}\n`;
    const levels = resolveAll(parse(three).plan!).levels;
    expect(levels.map((l) => l.ir.walls.map((w) => wallEndsOf(w)?.start?.free ?? false))).toEqual([
      [false],
      [false],
      [true],
    ]);
    const sheet = over(gable).replace("units mm", "units mm\n  scale 1:100\n  paper A3");
    expect(freeIn(sheet)).toEqual(["g:--"]);
  });

  it("follows an edit of the storey below", () => {
    expect(freeIn(over(gable))).toEqual(["g:--"]);
    const narrower = over(gable).replace(
      "{ (0,0) (6000,0) (6000,8000) (0,8000) close }",
      "{ (1000,0) (6000,0) (6000,8000) (1000,8000) close }",
    );
    expect(freeIn(narrower)).toEqual(["g:s-"]);
    expect(freeIn(over(gable))).toEqual(["g:--"]);
  });

  /** A 6000 x 5000 mm shell on every storey, a wall of `fins` on each, and the x its drawn band runs to. */
  const finsTo = (...fins: string[]): number[] => {
    const storey = (fin: string, i: number): string => `level ${i} {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    ${fin}
    room id=r at (0,0) size 6000x5000 label "Room"
  }`;
    const r = resolveAll(parse(plan(fins.map(storey).join("\n  "))).plan!);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return r.levels.map((l) => {
      const fin = drawnView(l.ir).walls.find((w) => w.id === "fin")!;
      return +loopBBox(wallBand(fin, new PointInterner())[0]!).maxX.toFixed(3);
    });
  };
  const fin = (to: number, t = 200, y = 0): string =>
    `wall id=fin exterior thickness ${t} { (6000,${y}) (${to},${y}) }`;

  it("a wall exactly over a free-ended one is as long as it, on every storey", () => {
    expect(finsTo(fin(8000), fin(8000))).toEqual([8000, 8000]);
    expect(finsTo(fin(8000), fin(8000), fin(8000))).toEqual([8000, 8000, 8000]);
    const back = "wall id=fin exterior thickness 200 { (8000,0) (6000,0) }";
    expect(finsTo(fin(8000), back)).toEqual([8000, 8000]);
    const bent = "wall id=fin exterior thickness 200 { (6000,1000) (7000,1000) (8000,3000) }";
    expect(new Set(finsTo(bent, bent)).size).toBe(1);
    const curved = "wall id=fin exterior thickness 200 { (6000,0) arc (8000,2000) radius 2000 cw }";
    expect(finsTo(curved, curved)).toEqual([8100, 8100]);
  });

  it("the wall below has to pass under the cap: contact is not enough", () => {
    // Longer than the wall below, or thicker, or thinner: nothing stands under the cap.
    expect(finsTo(fin(8000), fin(8050))).toEqual([8000, 8050]);
    expect(finsTo(fin(8000), fin(8000, 300))).toEqual([8000, 8000]);
    expect(finsTo(fin(8000), fin(8000, 100))).toEqual([8000, 8000]);
    // Beside the wall below, face to face; a millimetre nearer it stands on it.
    expect(finsTo(fin(8000, 200, 1000), fin(7000, 200, 1200))).toEqual([8000, 7000]);
    expect(finsTo(fin(8000, 200, 1000), fin(7000, 200, 1199))).toEqual([8000, 7100]);
    // The wall below runs on past the end, as one at the knee line does.
    expect(finsTo(fin(8000), fin(7000))).toEqual([8000, 7100]);
  });

  it("a wall below that keeps its cap is read with it, and one bent past the mitre limit with its bevel", () => {
    const met = `${fin(8000)}\n    wall id=x partition thickness 200 { (8000,0) (8000,2000) }`;
    expect(finsTo(met, fin(8000))).toEqual([8100, 8100]);
    // The bevel runs from (7995,98) to (7995,-98) or so: it stands under a cap that comes back to x 7990.
    const sharp = "wall id=fin exterior thickness 200 { (6000,100) (8000,0) (6000,-100) }";
    const facing = (x: number): string => `wall id=fin exterior thickness 200 { (${x},0) (9000,0) }`;
    const starts = (x: number): boolean | undefined =>
      wallEndsOf(resolveAll(parse(over(facing(x), sharp)).plan!).levels[1]!.ir.walls[0]!)?.start?.free;
    expect([starts(8050), starts(8110)]).toEqual([undefined, true]);
  });

  it("a cloned scene of an upper storey writes the same DXF, and says which ends keep their cap", () => {
    const pages = compile(over(gable)).pages!;
    const scene = pages[1]!.scene;
    expect(JSON.parse(JSON.stringify(scene.walls))[0]._capped).toEqual({ start: true, end: true });
    expect(pages[0]!.scene.walls!.some((w) => w._capped)).toBe(false);
    for (const attic of [
      gable,
      "wall id=p partition thickness 100 { (0,4000) (3000,4000) }",
      "wall id=p partition thickness 100 { (3000,4000) (0,4000) }\n    wall id=q partition thickness 100 { (0,4000) (3000,4000) }",
      gable.replace("300 {", "300 status demolish {"),
      gable.replace("300 {", "300 status new {"),
      "wall id=p partition thickness 100 { (1000,4000) arc (0,3000) radius 1000 cw }",
    ]) {
      const { scene: s } = compile(over(attic)).pages![1]!;
      expect(toDxf(structuredClone(s)), attic).toBe(toDxf(s));
      expect(toDxf(structuredClone(s), { loadBearingLayer: true }), attic).toBe(toDxf(s, { loadBearingLayer: true }));
    }
  });

  it("a large storey below charges its index, a small one nothing", () => {
    const stubs = (n: number): string =>
      Array.from(
        { length: n },
        (_, i) => `wall id=x${i} exterior thickness 100 { (${20000 + i * 500},0) (${20000 + i * 500},3000) }`,
      ).join("\n    ");
    const steps = (n: number, attic: string): number => evaluationSteps(resolveAll(parse(over(attic, stubs(n))).plan!));
    const joined = "wall id=g exterior thickness 300 { (0,0) (6000,0) (6000,8000) (0,8000) close }";
    expect(steps(20, gable) - steps(20, joined)).toBeLessThanOrEqual(0);
    expect(steps(300, gable)).toBeGreaterThan(steps(300, joined));
  });
});

describe("the work is bounded", () => {
  const apart = (n: number): W[] =>
    Array.from({ length: n }, (_, i) => ({ t: 100, pts: [[0, i * 400], [3000, i * 400]] })); // biome-ignore format: as above

  it("the scan of a small storey and the index of a large one agree", () => {
    const mixed = (n: number): W[] =>
      apart(n).map((w, i) => (i % 3 ? w : { t: 100, pts: [[0, i * 400], [0, i * 400 + 400]] })); // biome-ignore format: as above
    expect(freeOf(mixed(300)).slice(0, 20)).toEqual(freeOf(mixed(21)).slice(0, 20));
  });

  it("a small storey spends no step, and a large one's index does", () => {
    const steps = (n: number): number =>
      evaluationSteps(
        resolveAll(
          parse(
            plan(
              apart(n)
                .map((w, i) => `wall id=w${i} partition thickness 100 { ${w.pts.map((p) => `(${p})`).join(" ")} }`)
                .join("\n  "),
            ),
          ).plan!,
        ),
      );
    expect(steps(20) - steps(10)).toBe(steps(10) - steps(0));
    expect((steps(400) - steps(200)) / 200).toBeGreaterThan((steps(20) - steps(10)) / 10);
  });

  it("a straight segment's exact test is charged 4 steps, which hold its most edge reads, 44 (RM9.609)", () => {
    // 72 walls a metre apart: 144 ends, each with its own wall alone near it. At 14 reads a step:
    //   the index: two sorts, 2 × 72 × (1 + 7) = 1152 reads, 83 steps; 72 boxes grouped, 6; the 9 groups, 1;
    //   an end: 3 groups looked into, 8 reads and so 1 step each; one segment tested, 44 reads, 4 steps.
    // Any charge from 43 to 56 reads is 4 steps too; the count itself is worked at `TOUCH_READS`.
    // 44 is a bent wall's first segment with a corner's wedge at its end: faces 8, bend 14, run ends 14, end face 8.
    const row = Array.from({ length: 72 }, (_, i): W => ({ t: 100, pts: [[i * 1000, 0], [i * 1000, 3000]] })); // biome-ignore format: as above
    expect(withStepMeter(0, () => wallEndFaces(row.map(hand))).used).toBe(83 + 6 + 1 + 144 * (3 + 4));
  });

  it("a wall written twice over draws as one, straight or curved, and a third wall still closes on it", () => {
    const outline = (body: string) => joinWallSet(wallsOf(plan(body)), [])!.result.outline;
    const curve = "wall partition thickness 200 { (0,0) arc (2000,2000) radius 2000 }";
    const straight = "wall partition thickness 200 { (0,0) (4000,0) }";
    const met =
      "wall partition thickness 100 { (4000,0) (4000,3000) }\n  wall partition thickness 100 { (4000,0) (7000,0) }";
    for (const one of [curve, straight, `${straight}\n  ${met}`])
      expect(outline(`${one}\n  ${one}`)).toEqual(outline(one));
  });

  it("a wall written again from its other end, or in parts, is one wall as long as it is written", () => {
    const box = (...walls: string[]) => {
      const loops = joinWallSet(wallsOf(plan(walls.join("\n  "))), [])!.result.outline;
      return { area: +(areaOf(loops) / 200).toFixed(3), loops: loops.length };
    };
    const w = (pts: string): string => `wall partition thickness 200 { ${pts} }`;
    const line = w("(0,0) (4000,0)");
    const back = w("(4000,0) (0,0)");
    for (const again of [[line], [back], [back, line], [w("(0,0) (1500,0)"), w("(4000,0) (1500,0)")]])
      expect(box(line, ...again), again.join()).toEqual({ area: 4000, loops: 1 });
    const oblique = w("(0,0) (3000,4000)");
    expect(box(oblique, w("(3000,4000) (0,0)"))).toEqual({ area: 5000, loops: 1 });
    // A curve, whole and in halves, and a bent wall.
    const curve = w("(0,0) arc (2000,2000) radius 2000 cw");
    const quarter = +((Math.PI / 2) * 2000).toFixed(3);
    expect(box(curve, w("(2000,2000) arc (0,0) radius 2000 ccw"))).toEqual({ area: quarter, loops: 1 });
    const bent = w("(0,0) (4000,0) arc (5000,1000) radius 1000 cw (5000,3000)");
    const turned = w("(5000,3000) (5000,1000) arc (4000,0) radius 1000 ccw (0,0)");
    expect(box(bent, turned)).toEqual(box(bent));
    // A third wall still closes on both.
    const met = w("(4000,0) (4000,3000)");
    expect(box(line, back, met)).toEqual(box(line, met));
  });

  it("a crowd of walls is refused by a count, never scanned pair by pair", { timeout: 30_000 }, () => {
    // Diagonals side by side: none touches another, and the box of each covers the ends of half the rest.
    const crowd = Array.from(
      { length: 3000 },
      (_, i) => `wall partition thickness 1 { (${i * 3},0) (${i * 3 + 20000},20000) }`,
    );
    const text = plan(crowd.join("\n  "));
    const stop = resolvePlan(text).diagnostics.find((d) => d.code === "E_STEP_LIMIT");
    expect(text.slice(stop?.span?.start, stop?.span?.end)).toMatch(/^wall partition /);
  });
});

describe("the tree of boxes (`src/geometry/box-tree.ts`)", () => {
  it("finds every box a scan finds, once each, and stops at the first hit asked for", () => {
    let seed = 510;
    const upTo = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    for (const n of [0, 1, 8, 9, 65, 700]) {
      const boxes = Array.from({ length: n }, (_, i) => {
        const [x, y] = [upTo(5000), upTo(5000)];
        const [w, h] = i % 3 === 0 ? [upTo(4000), 1] : i % 3 === 1 ? [1, upTo(4000)] : [upTo(60), upTo(60)];
        return { minX: x, minY: y, maxX: x + w, maxY: y + h };
      });
      const tree = costedBoxTree(boxes, () => {});
      for (let k = 0; k < 200; k++) {
        const [x, y] = [upTo(5000), upTo(5000)];
        const q = { minX: x, minY: y, maxX: x + 100, maxY: y + 100 };
        const found: number[] = [];
        expect(tree(q, (i) => found.push(i) < 0)).toBe(false);
        const all = boxes.flatMap((b, i) => (boxesMeet(b, q) ? [i] : []));
        expect(found.sort((a, b) => a - b)).toEqual(all);
        let asked = 0;
        expect(tree(q, () => ++asked > 0)).toBe(all.length > 0);
        expect(asked).toBe(Math.min(all.length, 1));
      }
    }
  });

  it("thousands of thin walls a millimetre apart cost a few steps each", () => {
    const steps = (n: number): number =>
      evaluationSteps(
        resolveAll(
          parse(plan(`for i in 0..${n} { wall partition thickness 1 { (i * 2, 0) (i * 2, 1000 + i) } }`)).plan!,
        ),
      );
    // With one grid cell for every box, 2,500 of them passed the whole plan's limit.
    expect((steps(4900) - steps(1200)) / 3700).toBeLessThan(150);
  });
});

describe("against the written line, whatever the walls", () => {
  /** A small seeded generator (mulberry32): the same walls on every run and platform. */
  const seeded = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it("a lone wall is every point within half its thickness of its line, square on, and no other", () => {
    const next = seeded(20261224);
    const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
    for (let k = 0; k < 400; k++) {
      const a: Pt = [int(-5000, 5000), int(-5000, 5000)];
      const b: Pt = [a[0] + int(400, 6000), a[1] + int(-6000, 6000)];
      const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const curved = k % 2 === 1;
      const t = int(50, Math.min(400, Math.floor(chord / 2)));
      const bow: Bow = {
        r: Math.ceil(chord * (0.51 + next() * 2)),
        dir: next() < 0.5 ? "cw" : "ccw",
        major: next() < 0.3,
      };
      const w: W = { t, pts: [a, b], ...(curved ? { bows: [bow] } : {}) };
      const loops = outlineOf([w]);
      const arc = arcsOf(w)?.[0];
      const length = arc ? Math.abs(arc.sweep) * arc.r : chord;
      expect(areaOf(loops), JSON.stringify(w)).toBeCloseTo(length * t, 1);
      // Just inside each end is wall, just past it is not.
      const step = 1 / length;
      const on = (s: number) =>
        arc ? arcPointAt(arc, s) : { x: a[0] + (b[0] - a[0]) * s, y: a[1] + (b[1] - a[1]) * s };
      expect([loopsContain(loops, on(step)), loopsContain(loops, on(1 - step))]).toEqual([true, true]);
      const past = (from: { x: number; y: number }, by: { x: number; y: number }) => ({
        x: 2 * from.x - by.x,
        y: 2 * from.y - by.y,
      });
      expect(loopsContain(loops, past(on(0), on(step))), JSON.stringify(w)).toBe(false);
      expect(loopsContain(loops, past(on(1), on(1 - step))), JSON.stringify(w)).toBe(false);
    }
  });
});

describe("free ends, as reviewed at the merge", () => {
  const codes = (src: string, code: string): string[] =>
    lint(src)
      .filter((d) => d.code === code)
      .map((d) => d.message);
  /** Which ends of the drawn walls of one storey stop flush, by the wall's id. */
  const endsOn = (src: string, level = 0): Record<string, string> => {
    const r = resolveAll(parse(src).plan!);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const ir = r.levels[level]?.ir ?? r.ir;
    return Object.fromEntries(
      drawnView(ir).walls.map((w) => {
        const e = wallEndsOf(w);
        return [w.id, `${e?.start?.free ? "s" : "-"}${e?.end?.free ? "e" : "-"}`];
      }),
    );
  };
  const storeys = (...bodies: string[]): string =>
    plan(bodies.map((b, i) => `level ${i} "L${i}" {\n    ${b}\n  }`).join("\n  "));
  const steps = (src: string): number => evaluationSteps(resolveAll(parse(src).plan!));

  it("a free end is not an end that meets a wall: an open shell and a slit are both reported", () => {
    const ring = plan(
      `wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) (0,1000) }\n  room id=r at (100,100) size 7800x5800 label "Living" uses living`,
    );
    expect(codes(ring, "W_EXTERIOR_RING_OPEN")).toEqual([expect.stringContaining("their ends stop 1000 mm apart")]);
    const slit = plan(
      "wall partition thickness 100 { (0,0) (4000,0) }\n  wall partition thickness 100 { (4130,0) (8000,0) }",
    );
    expect(codes(slit, "W_WALL_END_SHORT")).toEqual([expect.stringContaining("ends 30 mm short")]);
  });

  it("a new wall and a demolished one on one line below are two walls, in either order", () => {
    // The partition ends on both; only the demolished one is of its set, and runs under the upper wall's end.
    const line = "{ (0,0) (4000,0) }";
    const now = `wall id=n exterior thickness 200 status new ${line}`;
    const was = `wall id=d exterior thickness 200 status demolish ${line}`;
    const met = "wall id=x partition thickness 200 status demolish { (4000,0) (4000,3000) }";
    const above = `wall id=u exterior thickness 200 status demolish ${line}`;
    for (const [a, b] of [
      [now, was],
      [was, now],
    ])
      expect(endsOn(storeys([a, b, met].join("\n    "), above), 1)).toEqual({ u: "s-" });
  });

  it("a wall written twice makes the corner the one wall makes", () => {
    const line: W = { t: 200, pts: [[0, 0], [4000, 0]] }; // biome-ignore format: a plan reads best on one line
    const back: W = { t: 200, pts: [[4000, 0], [0, 0]] }; // biome-ignore format: as above
    const on: W = { t: 200, pts: [[4000, 0], [7000, 3000]] }; // biome-ignore format: as above
    const one = outlineOf([line, on]);
    // Mitred: 200 mm at 45° puts the corner's two tips 100·tan(22.5°) either side of the point.
    const tip = +(100 * Math.tan(Math.PI / 8)).toFixed(2);
    expect(vertices(one)).toContain(`${4000 + tip},-100`);
    for (const twice of [
      [line, back, on],
      [line, line, on],
      [back, line, on],
      [line, on, back],
    ])
      expect(vertices(outlineOf(twice))).toEqual(vertices(one));
  });

  it("a cap over a storey below is found where that wall's faces share a point", () => {
    const low = "wall exterior thickness 200 { (0,0) (1000,0) (1000,200) (0,200) }";
    expect(endsOn(storeys(low, "wall id=u partition thickness 100 { (3000,100) (1120,100) }"), 1)).toEqual({ u: "s-" });
    const p = { x: 0, y: 0 };
    const q = { x: 10, y: 0 };
    const o = { x: 10, y: 10 };
    const over = [{ x: 5, y: 1 }, { x: 20, y: 1 }, { x: 20, y: 5 }]; // biome-ignore format: as above
    expect([convexMeet([p, q, o], over), convexMeet([p, p, q, o], over)]).toEqual([true, true]);
    const clear = over.map((c) => ({ x: c.x + 10, y: c.y }));
    expect([convexMeet([p, q, o], clear), convexMeet([p, p, q, o], clear)]).toEqual([false, false]);
  });

  it("the ends of a large set over, or beside, a small one are charged", () => {
    const stubs = (n: number, how: string, x = 0): string =>
      Array.from({ length: n }, (_, i) => `wall ${how} { (${x + i * 500},0) (${x + i * 500},3000) }`).join("\n    ");
    // The same walls below, read (exterior) and not (partition): the difference is what reading them costs.
    const below = (n: number): number => {
      const cost = (how: string) =>
        steps(storeys(stubs(20, `${how} thickness 100`, 200000), stubs(n, "partition thickness 100")));
      return cost("exterior") - cost("partition");
    };
    expect(below(40)).toBe(below(20));
    expect(below(200) - below(20)).toBeGreaterThanOrEqual(180);
    // Demolished walls that ask, and the standing walls beside them: few of each, many standing, many asking.
    const beside = (asks: number, stand: number): number => {
      const cost = (how: string) =>
        steps(
          plan(
            `${stubs(asks, `partition thickness 100${how}`)}\n    ${stubs(stand, "partition thickness 100", 200000)}`,
          ),
        );
      return cost(" status demolish") - cost("");
    };
    expect(beside(20, 40)).toBe(beside(20, 20));
    const alone = steps(plan(stubs(300, "partition thickness 100", 200000)));
    const with1 = steps(
      plan(
        `${stubs(1, "partition thickness 100 status demolish")}\n    ${stubs(300, "partition thickness 100", 200000)}`,
      ),
    );
    const none = steps(plan(stubs(1, "partition thickness 100 status demolish"))) - steps(plan(""));
    // One demolished wall pays for an index of the whole crowd it stands beside.
    expect(with1 - alone - none).toBeGreaterThan(10);
    // Three hundred that ask pay for their asking, beside however few.
    expect(beside(300, 3) - beside(20, 3)).toBeGreaterThanOrEqual(280);
  });

  it("walls with no end to ask about pay for no index", () => {
    const box = (i: number): string =>
      `wall partition thickness 100 { (${i * 2000},0) (${i * 2000 + 1000},0) (${i * 2000 + 1000},1000) (${i * 2000},1000) close }`;
    const boxes = (n: number): number => steps(plan(Array.from({ length: n }, (_, i) => box(i)).join("\n  ")));
    // Ten of them are few enough to be read without an index, so ten more, 80 segments in all, cost what the ten did.
    expect(boxes(20) - boxes(10)).toBe(boxes(10) - boxes(0));
  });

  it("a whole curve and its two halves are one wall as long as it is written", () => {
    const w = (pts: string): string => `wall partition thickness 200 { ${pts} }`;
    const halves = [w("(0,0) arc (2000,2000) radius 2000 cw"), w("(2000,2000) arc (0,4000) radius 2000 cw")];
    const whole = w("(0,0) arc (0,4000) radius 2000 cw");
    // Half a ring between two radii, square on at both ends. The halves keep the caps that close them on each
    // other, and those leave the curve by a sliver.
    const ring = (Math.PI / 2) * (2100 ** 2 - 1900 ** 2);
    for (const set of [[whole], halves, [whole, ...halves], [...halves, whole]]) {
      const loops = joinWallSet(wallsOf(plan(set.join("\n  "))), [])!.result.outline;
      expect(loops.length, set.join()).toBe(1);
      expect(Math.abs(areaOf(loops) - ring), set.join()).toBeLessThan(set.length > 1 ? 200 : 0.001);
      const { minX, minY, maxY } = loopBBox(loops[0]!);
      expect(
        [minX, minY, maxY].map((v) => Math.round(v) + 0),
        set.join(),
      ).toEqual([0, -100, 4100]);
    }
  });

  it("a scene saved as JSON writes the DXF of the scene itself", () => {
    const curve = "wall id=c partition thickness 200 { (3000,2000) arc (4000,3000) radius 1000 cw }";
    const src = storeys(
      `wall id=a exterior thickness 200 { (0,0) (4000,0) }\n    ${curve}`,
      "wall id=u exterior thickness 200 { (0,0) (4000,0) (4000,3000) }\n    wall id=v partition thickness 100 status demolish { (0,2000) (3000,2000) }",
    );
    for (const { scene } of compile(src).pages!)
      for (const opts of [{}, { loadBearingLayer: true }])
        expect(toDxf(JSON.parse(JSON.stringify(scene)), opts)).toBe(toDxf(scene, opts));
  });
});
