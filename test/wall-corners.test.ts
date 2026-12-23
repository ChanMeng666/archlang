/**
 * `src/geometry/corners.ts`: where exactly two straight wall ends meet, two separate walls draw, and
 * measure, the corner one bent wall would (ADR 0027 §1). The expected figures are the closed-form
 * ones of the shape, or the same ring written as one wall, never a number read back from the module.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { compile, describe as describePlan, joinWallSet, resolvePlan, toDxf } from "../src/index.js";
import { type EdgeLoop, loopArea, loopBBox, PointInterner, wallBand } from "../src/geometry/band.js";
import { wallCorners } from "../src/geometry/corners.js";
import { evaluationSteps, resolveAll } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { MITER_LIMIT } from "../src/scene.js";

type Pt = readonly [number, number];
interface W {
  t: number;
  pts: readonly Pt[];
  closed?: boolean;
}

const hand = (w: W) => ({
  thickness: w.t,
  closed: w.closed ?? false,
  points: w.pts.map(([x, y]) => ({ x, y })),
  material: "poche" as const,
  hatchScale: 1,
  hatchAngle: 0,
  openings: [],
});
const outlineOf = (walls: readonly W[]): EdgeLoop[] => joinWallSet(walls.map(hand), [])!.result.outline;
const areaOf = (loops: readonly EdgeLoop[]): number => loops.reduce((a, l) => a + loopArea(l), 0);
/** The outline's vertices within `r` of a point, rounded to 0.01 mm and sorted. */
const near = (loops: readonly EdgeLoop[], [x, y]: Pt, r = 400): string[] =>
  loops
    .flat()
    .map((e) => (e.t === "line" ? e.a : e.arc.a))
    .filter((p) => Math.hypot(p.x - x, p.y - y) < r)
    .map((p) => `${+p.x.toFixed(2)},${+p.y.toFixed(2)}`)
    .sort();
const ring = (pts: readonly Pt[], t: readonly number[]): W[] =>
  pts.map((p, i) => ({ t: t[i] ?? t[0]!, pts: [p, pts[(i + 1) % pts.length]!] }));

const BOX: Pt[] = [
  [0, 0],
  [4000, 0],
  [4000, 3000],
  [0, 3000],
];
const OBTUSE: Pt[] = [
  [0, 0],
  [4000, 0],
  [6000, 2000],
  [6000, 5000],
  [0, 5000],
];
const ACUTE: Pt[] = [
  [0, 0],
  [6000, 0],
  [2000, 4000],
  [0, 4000],
];
/** About 14° at (6000,0): past the mitre limit. */
const NEEDLE: Pt[] = [
  [0, 0],
  [6000, 0],
  [0, 1500],
];

const wallsSrc = (walls: readonly W[]): string =>
  walls
    .map(
      (w, i) =>
        `  wall id=w${i} exterior thickness ${w.t} { ${w.pts.map(([x, y]) => `(${x},${y})`).join(" ")}${w.closed ? " close" : ""} }`,
    )
    .join("\n");
const plan = (walls: readonly W[], rest = ""): string =>
  `plan "corner" {\n  units mm\n${wallsSrc(walls)}\n${rest}\n}\n`;
const wallsOf = (src: string) => {
  const res = resolvePlan(src);
  expect(res.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return res.ir!.walls;
};

describe("a corner of two thicknesses at a right angle", () => {
  const walls = ring(BOX, [300, 100, 100, 100]);

  it("runs outer face to outer face and inner to inner", () => {
    const out = outlineOf(walls);
    expect(near(out, [4000, 0])).toEqual(["3950,150", "4050,-150"]);
    // Outer 4100 x 3200, inner 3900 x 2800.
    expect(areaOf(out)).toBe(4100 * 3200 - 3900 * 2800);
  });

  it("gives the floor outside the corner back to its room, and leaves the room inside alone", () => {
    const rooms =
      "  room id=inside at (0,0) size 4000x3000 uses living\n  room id=beyond at (4000,0) size 2000x3000 uses circulation";
    const d = describePlan(plan(walls, rooms));
    const net = Object.fromEntries(d.rooms!.map((r) => [r.id, r.net_area_m2]));
    // 2000 x 3000 less the thin wall's half and the thin wall's caps: 1950 x 3000.
    expect(net).toEqual({ inside: 10.92, beyond: 5.85 });
  });

  it("two equal walls stay as they were: no end is touched", () => {
    const same = ring(BOX, [100]).map(hand);
    expect(wallCorners(same)).toBeNull();
    expect(areaOf(outlineOf(ring(BOX, [100])))).toBe(1_400_000);
  });
});

describe("a corner at any other angle is the bent wall's", () => {
  const cases: Array<[string, Pt[], Pt]> = [
    ["135 degrees", OBTUSE, [4000, 0]],
    ["45 degrees", ACUTE, [6000, 0]],
    ["past the mitre limit", NEEDLE, [6000, 0]],
  ];
  it.each(cases)("%s", (_name, pts, at) => {
    const bent = outlineOf([{ t: 200, pts, closed: true }]);
    const apart = outlineOf(ring(pts, [200]));
    expect(near(apart, at)).toEqual(near(bent, at));
    expect(areaOf(apart)).toBeCloseTo(areaOf(bent), 3);
    expect(apart.length).toBe(bent.length);
  });

  it("whatever order and direction the walls are written in", () => {
    for (const pts of [OBTUSE, ACUTE, NEEDLE]) {
      const base = ring(pts, [300, 100, 200, 100, 100]);
      const want = outlineOf(base);
      const turned = base.map((w, i) => (i % 2 ? { ...w, pts: [...w.pts].reverse() } : w));
      for (const other of [[...base].reverse(), turned]) {
        const got = outlineOf(other);
        expect(got.length).toBe(want.length);
        expect(areaOf(got)).toBeCloseTo(areaOf(want), 3);
        for (const p of pts) expect(near(got, p)).toEqual(near(want, p));
      }
    }
  });

  it("two thicknesses meet face to face", () => {
    // The 300 wall's outer face is y = -150; the diagonal's outer face is (4000,0) moved 50 out.
    const d = 50 * Math.SQRT2;
    const x = 4000 + d - 150;
    expect(near(outlineOf(ring(OBTUSE, [300, 100])), [4000, 0])).toEqual(
      [`${+x.toFixed(2)},-150`, `${+(8000 - x).toFixed(2)},150`].sort(),
    );
  });

  it("past the limit nothing stands further out than the bevel", () => {
    for (const t of [
      [200, 200],
      [300, 100],
      [100, 300],
    ]) {
      const [a, b] = t as [number, number];
      const out = outlineOf([
        { t: a, pts: [NEEDLE[0]!, NEEDLE[1]!] },
        { t: b, pts: [NEEDLE[1]!, NEEDLE[2]!] },
      ]);
      const reach = Math.max(...out.flat().map((e) => (e.t === "line" ? e.a.x : 0)));
      expect(reach).toBeLessThanOrEqual(6000 + Math.max(a, b) / 2);
      expect(reach).toBeGreaterThanOrEqual(6000);
    }
  });

  it("under every turn and mirror", () => {
    const maps: Array<(p: Pt) => Pt> = [
      ([x, y]) => [-y, x],
      ([x, y]) => [-x, -y],
      ([x, y]) => [y, -x],
      ([x, y]) => [-x, y],
      ([x, y]) => [x, -y],
      ([x, y]) => [y, x],
      ([x, y]) => [-y, -x],
    ];
    for (const pts of [BOX, OBTUSE, ACUTE, NEEDLE]) {
      const t = [300, 100, 200, 100, 100];
      const want = outlineOf(ring(pts, t));
      for (const m of maps) {
        const got = outlineOf(ring(pts.map(m), t));
        expect(areaOf(got)).toBeCloseTo(areaOf(want), 3);
        for (const p of pts) {
          const moved = near(want, p).map((s) => {
            const [x, y] = m(s.split(",").map(Number) as unknown as Pt);
            return `${x + 0},${y + 0}`;
          });
          expect(near(got, m(p))).toEqual(moved.sort());
        }
      }
    }
  });
});

describe("every other end keeps its square cap", () => {
  const H: W = {
    t: 300,
    pts: [
      [0, 0],
      [4000, 0],
    ],
  };
  const arc = {
    ...hand({
      t: 100,
      pts: [
        [4000, 0],
        [5000, 1000],
      ],
    }),
  };
  const cases: Array<[string, W[]]> = [
    ["a free end", [H]],
    [
      "ends that only come close",
      [
        H,
        {
          t: 100,
          pts: [
            [4000.1, 0],
            [4000.1, 3000],
          ],
        },
      ],
    ],
    [
      "a T into the middle of a wall",
      [
        H,
        {
          t: 100,
          pts: [
            [2000, 0],
            [2000, 3000],
          ],
        },
      ],
    ],
    [
      "a thickness change in line",
      [
        H,
        {
          t: 100,
          pts: [
            [4000, 0],
            [8000, 0],
          ],
        },
      ],
    ],
    [
      "a wall folded back on another",
      [
        H,
        {
          t: 100,
          pts: [
            [4000, 0],
            [1000, 0],
          ],
        },
      ],
    ],
    [
      "three ends",
      [
        H,
        {
          t: 100,
          pts: [
            [4000, 0],
            [4000, 3000],
          ],
        },
        {
          t: 100,
          pts: [
            [4000, 0],
            [7000, 500],
          ],
        },
      ],
    ],
    [
      "two ends on a wall running through",
      [
        H,
        {
          t: 100,
          pts: [
            [4000, 0],
            [4000, 3000],
          ],
        },
        {
          t: 100,
          pts: [
            [3000, -1000],
            [5000, 1000],
          ],
        },
      ],
    ],
    [
      "a wall too short for its mitre",
      [
        {
          t: 300,
          pts: [
            [0, 0],
            [4000, 0],
          ],
        },
        {
          t: 300,
          pts: [
            [4000, 0],
            [3900, 100],
          ],
        },
      ],
    ],
    ["one wall closing on itself", [{ t: 200, pts: [...ACUTE, ACUTE[0]!] }]],
  ];
  it.each(cases)("%s", (_name, walls) => {
    expect(wallCorners(walls.map(hand))).toBeNull();
  });

  it("a curved end, and a run an `open between` clause voids", () => {
    const curve = `plan "c" {\n  units mm\n  wall id=a exterior thickness 300 { (0,0) (4000,0) }\n  wall id=b exterior thickness 100 { (4000,0) arc (6000,2000) radius 2000 }\n}\n`;
    const walls = wallsOf(curve);
    expect(walls[1]!.arcs?.some(Boolean)).toBe(true);
    expect(wallCorners(walls)).toBeNull();
    const open = { ...arc, _derived: { open: {} } };
    expect(wallCorners([hand(H), arc])).not.toBeNull();
    expect(wallCorners([hand(H), open])).toBeNull();
  });
});

describe("every reader has the same corner", () => {
  const src = plan(
    ring(OBTUSE, [300, 100, 200, 100, 200]),
    "  room id=r polygon (0,0) (4000,0) (6000,2000) (6000,5000) (0,5000)",
  );

  it("a wall's own band, alone, stops where the drawn solid does", () => {
    const walls = wallsOf(src);
    const drawn = joinWallSet(walls, [])!.result.outline;
    for (const [i, at] of OBTUSE.entries()) {
      const corner = near(drawn, at);
      for (const w of [walls[i]!, walls[(i + OBTUSE.length - 1) % OBTUSE.length]!]) {
        const band = near(wallBand(w, new PointInterner()), at);
        for (const p of corner) if (i === 1 || i === 2) expect(band).toContain(p);
      }
    }
    // A subset, and a copy without its openings, keep the corner of the whole plan.
    const alone = joinWallSet([{ ...walls[0]!, openings: [] }], [])!.result.outline;
    expect(near(alone, [4000, 0])).toEqual(near(drawn, [4000, 0]));
  });

  it("walls that lost their identity work the same corners out again (DXF of a cloned scene)", () => {
    // No room: a clone also loses the drawing's net-area note, which is no part of a wall.
    const scene = compile(plan(ring(OBTUSE, [300, 100, 200, 100, 200]))).scene!;
    expect(toDxf(structuredClone(scene))).toBe(toDxf(scene));
    const walls = wallsOf(src);
    expect(joinWallSet(structuredClone(walls), [])!.result.outline).toEqual(joinWallSet(walls, [])!.result.outline);
  });

  it("the takeoff's face length is the drawn outline's", () => {
    const d = describePlan(src, { facts: ["quantities"] });
    const perimeter = joinWallSet(wallsOf(src), [])!
      .result.outline.flat()
      .reduce((n, e) => n + (e.t === "line" ? Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) : 0), 0);
    const total = d.quantities!.walls.reduce((n, w) => n + (w.length_face_mm ?? 0), 0);
    expect(Math.abs(total - perimeter)).toBeLessThan(2);
  });

  it("a demolished wall makes no corner with a standing one, and does with another demolished one", () => {
    const at = (a: string, b: string): string =>
      `plan "d" {\n  units mm\n  wall id=a exterior thickness 300${a} { (0,0) (4000,0) }\n  wall id=b exterior thickness 100${b} { (4000,0) (4000,3000) }\n  wall id=c exterior thickness 100 { (0,2000) (2000,3000) }\n}\n`;
    const standing = compile(at("", "")).scene!.walls!;
    const box = (ws: typeof standing) => loopBBox(wallBand(ws[0]!, new PointInterner())[0]!).maxX;
    expect(box(standing)).toBe(4050);
    expect(box(compile(at("", " status demolish")).scene!.walls!)).toBe(4150);
    // Drawn alone in the demolition outline, the pair still meets face to face.
    const gone = compile(at(" status demolish", " status demolish")).svg!;
    expect(gone).toContain("4050");
    expect(gone).not.toContain("4150");
  });
});

describe("the work is bounded", () => {
  const zigzag = (n: number): W[] =>
    Array.from({ length: n }, (_, i) => ({
      t: 100 + (i % 2) * 100,
      pts: [
        [i * 1000, (i % 2) * 700],
        [(i + 1) * 1000, ((i + 1) % 2) * 700],
      ],
    }));

  it("the scan of a few corners and the index of many agree", () => {
    const all = wallCorners(zigzag(60).map(hand))!;
    const few = wallCorners(zigzag(9).map(hand))!;
    for (let i = 0; i < 8; i++) expect(all[i]).toEqual(few[i]);
    expect(all.slice(1, -1).every((e) => e?.start && e.end)).toBe(true);
  });

  it("thousands of ends on one point make no corner and no quadratic scan", () => {
    const fan = Array.from(
      { length: 8000 },
      (_, i): W => ({
        t: 100,
        pts: [
          [0, 0],
          [5000, i],
        ],
      }),
    );
    expect(wallCorners(fan.map(hand))).toBeNull();
  });

  it("a few corners spend no step, and the index of many does", () => {
    const steps = (n: number, t: number): number => {
      const walls = zigzag(n).map((w, i) => ({ ...w, t: i % 2 ? t : 100 }));
      const apart = walls.map((w, i): W => ({ t: w.t, pts: w.pts.map(([x, y]): Pt => [x, y + i * 5000]) }));
      const spent = (ws: readonly W[]) => evaluationSteps(resolveAll(parse(plan(ws)).plan!));
      return spent(walls) - spent(apart);
    };
    expect(steps(10, 200)).toBe(0);
    expect(steps(60, 200)).toBeGreaterThan(0);
  });
});

describe("the mitre limit", () => {
  it("is the bent wall's, on the mean half thickness", () => {
    const corner = (deg: number, a: number, b: number) => {
      const r = (deg * Math.PI) / 180;
      const far: Point = { x: -5000 * Math.cos(r), y: 5000 * Math.sin(r) };
      return wallCorners([
        hand({
          t: a,
          pts: [
            [-5000, 0],
            [0, 0],
          ],
        }),
        {
          ...hand({
            t: b,
            pts: [
              [0, 0],
              [1, 1],
            ],
          }),
          points: [{ x: 0, y: 0 }, far],
        },
      ])!;
    };
    // A bend of interior angle t reaches h / sin(t / 2): the limit is at 2 asin(1 / MITER_LIMIT).
    const limit = (2 * Math.asin(1 / MITER_LIMIT) * 180) / Math.PI;
    expect(corner(limit + 0.1, 200, 200)[0]!.end!.via).toBeUndefined();
    expect(corner(limit - 0.1, 200, 200)[0]!.end!.via).toHaveLength(2);
    // The thicker wall takes the bevel's triangle.
    expect(corner(15, 100, 300)[0]!.end!.via).toBeUndefined();
    expect(corner(15, 100, 300)[1]!.start!.via).toHaveLength(2);
  });
});
