/**
 * `src/geometry/corners.ts`: where exactly two straight wall ends meet, two separate walls draw, and
 * measure, the corner one bent wall would (ADR 0027 §1). The expected figures are the closed-form
 * ones of the shape, or the same ring written as one wall, never a number read back from the module.
 */

import { resolveAll } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { compile, describe as describePlan, joinWallSet, lint, resolvePlan, toDxf } from "../src/index.js";
import { type EdgeLoop, loopArea, loopBBox, PointInterner, wallBand } from "../src/geometry/band.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { wallCorners } from "../src/geometry/corners.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { outerFaceBounds } from "../src/geometry.js";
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
/** The building's outer size before `describe()` rounds it to 0.01 mm (RM9.820). */
const outerSize = (...[walls, rooms]: Parameters<typeof outerFaceBounds>): { w: number; h: number } => {
  const b = outerFaceBounds(walls, rooms, "drawn");
  return { w: b.maxX - b.minX, h: b.maxY - b.minY };
};
const unrounded = (src: string) => outerSize(resolvePlan(src).ir!.walls, []);
/** A hand-worked length as `describe()` prints it. */
const printed = (mm: number): number => Number(mm.toFixed(2));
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

  it("a short wall with a corner at each end never has a face turned inside out", () => {
    // At 45 degrees each corner takes 200 / tan(22.5°) = 482.8 mm of the inner face.
    const trapezium = (len: number): W[] => [
      {
        t: 400,
        pts: [
          [3000, 3000],
          [0, 0],
        ],
      },
      {
        t: 400,
        pts: [
          [0, 0],
          [len, 0],
        ],
      },
      {
        t: 400,
        pts: [
          [len, 0],
          [len - 3000, 3000],
        ],
      },
    ];
    for (const [len, both] of [
      [970, true],
      [900, false],
      [500, false],
    ] as const) {
      const corners = wallCorners(trapezium(len).map(hand));
      expect(corners?.[1] !== undefined, `${len}`).toBe(both);
      if (!both) continue;
      const { start, end } = corners![1]!;
      // The faces still run the wall's way on both sides.
      expect(end!.plus.x).toBeGreaterThan(start!.plus.x);
      expect(end!.minus.x).toBeGreaterThan(start!.minus.x);
    }
  });

  it("nor one that bends just before its corner", () => {
    // The bend takes 482.8 mm of the inner face and the 135 degree corner 82.8 mm: 565.7 in all.
    const bent = (len: number): W[] => [
      {
        t: 400,
        pts: [
          [3000, 3000],
          [0, 0],
          [len, 0],
        ],
      },
      {
        t: 400,
        pts: [
          [len, 0],
          [len + 2000, 2000],
        ],
      },
    ];
    expect(wallCorners(bent(560).map(hand))).toBeNull();
    const face = wallCorners(bent(570).map(hand))![0]!.end!;
    expect(face.plus.x).toBeCloseTo(570 - 82.84, 1);
    // Turned the other way the bend is on the far face, and the corner stands.
    const away: W[] = [
      bent(560)[0]!,
      {
        t: 400,
        pts: [
          [560, 0],
          [2560, -2000],
        ],
      },
    ];
    expect(wallCorners(away.map(hand))?.[0]?.end).toBeDefined();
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

  it("past the limit both walls stop on one point, when their ends differ by a rounding step", () => {
    const [a, b] = wallCorners([
      hand({ t: 200, pts: [NEEDLE[0]!, NEEDLE[1]!] }),
      hand({ t: 100, pts: [[6000.01, 0], NEEDLE[2]!] }),
    ])!;
    const mid = (f: { plus: Point; minus: Point }): Pt => [(f.plus.x + f.minus.x) / 2, (f.plus.y + f.minus.y) / 2];
    const wedge = a!.end!;
    const flush = b!.start!;
    for (const m of [mid(wedge), mid(flush)]) {
      expect(m[0]).toBeCloseTo(6000, 6);
      expect(m[1]).toBeCloseTo(0, 6);
    }
    // The triangle's far corner is the thin wall's own, to the last digit.
    expect(wedge.via).toHaveLength(2);
    expect([flush.plus, flush.minus]).toContainEqual(wedge.via!.find((p) => p.x !== 6000 || p.y !== 0));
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

describe("bbox_outer at straight wall ends (RM9.460)", () => {
  const told = (src: string) => {
    const d = describePlan(src);
    expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
    return d.bbox_outer;
  };
  /** The unrounded size, once `describe()` is seen to print it: an exact figure stays exact. */
  const size = (src: string) => {
    const raw = unrounded(src);
    expect(told(src)).toEqual({ w: printed(raw.w), h: printed(raw.h) });
    return raw;
  };
  const corner = `wall id=w0 exterior thickness 300 { (0,0) (4000,0) }
  wall id=w1 exterior thickness 100 { (4000,0) (4000,3000) }`;
  const source = (body: string) => `plan "ends" {\n  units mm\n  grid 1\n  ${body}\n}\n`;

  it("keeps a square corner and stops each end of the 300 mm facades at its own gable", () => {
    expect(size(plan(ring(BOX, [200])))).toEqual({ w: 4200, h: 3200 });
    const shell: Pt[] = [
      [0, 0],
      [16000, 0],
      [16000, 8000],
      [0, 8000],
    ];
    const gabled = plan(ring(shell, [300, 230, 300, 200]));
    const points = resolvePlan(gabled).ir!.walls.flatMap((w) => w.points);
    const span = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect([span(points.map((p) => p.x)), span(points.map((p) => p.y))]).toEqual([16000, 8000]);
    expect(describePlan(gabled).bbox).toEqual({ w: 16000, h: 8000 });
    expect(size(gabled)).toEqual({ w: 16000 + 100 + 115, h: 8000 + 150 + 150 });
  });

  it("treats a two-point wall with close as a single run with two ends", () => {
    const closed = `wall exterior thickness 300 { (0,0) (4000,0) close }
  wall exterior thickness 100 { (4000,0) (4000,3000) }`;
    expect(size(source(closed))).toEqual({ w: 4050, h: 3150 });
  });

  it("uses the exact axis-aligned face at a shared tip in either wall order", () => {
    const walls = [
      "wall exterior thickness 200 { (0,0) (2000,0) }",
      "wall exterior thickness 200 { (2000,0) (3000,1000) }",
      "wall exterior thickness 200 { (3000,1000) (3000,4000) }",
    ];
    const body = walls.join("\n  ");
    expect(size(source(body))).toEqual({ w: 3100, h: 4100 });
    expect(size(source([...walls].reverse().join("\n  ")))).toEqual({ w: 3100, h: 4100 });
    // A wall written again, either way round, is no third owner of a tip.
    const back = "wall exterior thickness 200 { (3000,1000) (2000,0) }";
    for (const more of [...walls, back])
      for (const k of [0, 1, 2, 3])
        expect(size(source([...walls.slice(0, k), more, ...walls.slice(k)].join("\n  "))), `${more} at ${k}`).toEqual({
          w: 3100,
          h: 4100,
        });
    const turned = `component unit() {\n  ${body}\n  }\n  place unit() as u at (0,0) rotate 90`;
    expect(size(source(turned))).toEqual({ w: 4100, h: 3100 });
  });

  it.each([
    ["obtuse", OBTUSE],
    ["acute", ACUTE],
    ["bevelled", NEEDLE],
  ] as const)("matches the joined %s outline with unequal widths and alternating directions", (_name, pts) => {
    const base = ring(pts, [300, 100, 200, 150, 250]);
    const walls = base.map((w, i) => (i % 2 ? { ...w, pts: [...w.pts].reverse() } : w));
    const drawn = loopBBox(outlineOf(walls).flat());
    const box = size(plan(walls));
    expect(box.w).toBeCloseTo(drawn.maxX - drawn.minX, 8);
    expect(box.h).toBeCloseTo(drawn.maxY - drawn.minY, 8);
  });

  it("includes the tip of a 45° mitre and excludes the square end of the diagonal", () => {
    const mitred = plan(ring(ACUTE, [200]));
    // At y = -100 the diagonal's outer face x + y = 6000 + 100√2 sets the right edge.
    const box = size(mitred);
    expect(box.w).toBeCloseTo(6200 + 100 * Math.SQRT2, 8);
    expect(box.h).toBe(4200);
    expect(told(mitred)).toEqual({ w: 6341.42, h: 4200 });
    // A bend of a single wall keeps the two square-capped segment measurements.
    const bent = plan([{ t: 200, pts: ACUTE, closed: true }]);
    expect(size(bent).w).toBeCloseTo(6100 + 100 * Math.SQRT2, 8);
    expect(size(bent).h).toBeCloseTo(4000 + 200 * Math.SQRT2, 8);
    expect(told(bent)).toEqual({ w: 6241.42, h: 4282.84 });
  });

  it("measures the bevel past the mitre limit, in either wall order", () => {
    const walls = ring(NEEDLE, [200]);
    // The sloping face has unit normal (1,4)/√17. Its tip is flush with the end.
    const box = size(plan(walls));
    expect(box.w).toBeCloseTo(6100 + 100 / Math.sqrt(17), 8);
    expect(told(plan(walls)).w).toBe(6124.25);
    expect(size(plan([...walls].reverse()))).toEqual(box);
  });

  it("accepts a mitre taking exactly half a segment and retains square caps just below that length", () => {
    // A 3:4:5 diagonal takes 200 mm along the inside of the horizontal wall.
    const at = (x: number) =>
      size(
        source(`wall exterior thickness 200 { (0,0) (${x},0) }
  wall exterior thickness 200 { (${x},0) (${x - 2400},3200) }`),
      );
    expect(at(400)).toEqual({ w: 2680, h: 3360 });
    expect(at(399)).toEqual({ w: 2620, h: 3400 });
  });

  it("keeps square caps at a T, stops a free end on its last point, and leaves a curved end alone", () => {
    const horizontal = "wall exterior thickness 300 { (0,0) (4000,0) }";
    expect(size(source(horizontal))).toEqual({ w: 4000, h: 300 });
    const loose = "wall exterior thickness 100 { (4000,300) (4000,3000) }";
    expect(size(source(`${horizontal}\n  ${loose}`))).toEqual({ w: 4050, h: 3150 });
    const tee = "wall exterior thickness 100 { (4000,-1000) (4000,3000) }";
    expect(size(source(`${horizontal}\n  ${tee}`))).toEqual({ w: 4150, h: 4000 });
    const arc = "wall exterior thickness 100 { (4000,0) arc (4000,4000) radius 2000 cw }";
    expect(size(source(`${horizontal}\n  ${arc}`))).toEqual({ w: 6050, h: 4200 });
  });

  it("reads the same corner across openings and repeated end points", () => {
    const cut = `${corner}\n  window on w0 at 900 width 600\n  window on w0 at 3000 width 600`;
    expect(size(source(cut))).toEqual({ w: 4050, h: 3150 });
    expect(size(source(corner.replaceAll("(4000,0)", "(4000,0) (4000,0)")))).toEqual({ w: 4050, h: 3150 });
  });

  it.each([
    ["rotate 90", 3150, 4050],
    ["mirror x", 4050, 3150],
  ] as const)("measures a placed corner after %s", (how, w, h) => {
    const body = `component unit() {\n  ${corner}\n  }\n  place unit() as u at (7000,9000) ${how}`;
    expect(size(source(body))).toEqual({ w, h });
  });

  it("leaves sheet fit on its existing square caps at the scale boundary", () => {
    // A4 landscape at 1:50 has (297 - 2 × 15) × 50 = 13350 mm available.
    const walls = ring(
      [
        [0, 0],
        [13200, 0],
        [13200, 3000],
        [0, 3000],
      ],
      [300, 100, 300, 100],
    );
    const src = source(`paper A4 landscape\n  scale 1:50\n${wallsSrc(walls)}`);
    const d = describePlan(src);
    expect(size(src).w).toBe(13300);
    expect(d.sheet?.fits).toBe(false); // 13500 with square caps
    expect(d.diagnostics.map((diag) => diag.code)).toContain("W_SCALE_OVERFLOW");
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
    expect(box(compile(at("", " status demolish")).scene!.walls!)).toBe(4000);
    // `c` leans a little past x 0, square across its own first point.
    const lean = 50 / Math.sqrt(5);
    const gable = at("", " status demolish");
    expect(unrounded(at("", "")).w).toBeCloseTo(4050 + lean, 6);
    expect(unrounded(gable).w).toBeCloseTo(4000 + lean, 6);
    expect(describePlan(at("", "")).bbox_outer.w).toBe(4072.36);
    expect(describePlan(gable).bbox_outer.w).toBe(4022.36);
    // Drawn alone in the demolition outline, the pair still meets face to face.
    const gone = compile(at(" status demolish", " status demolish")).svg!;
    expect(gone).toContain("4050");
    expect(gone).not.toContain("4150");
  });
});

describe("a component's corners, and a building's", () => {
  // A 300 mm and a 100 mm wall square on, and two of 200 mm and 100 mm at 135 degrees.
  const pts: Pt[] = [
    [0, 0],
    [4000, 0],
    [4000, 3000],
    [2000, 5000],
    [0, 5000],
  ];
  const body = wallsSrc(ring(pts, [300, 100, 200, 100, 100]));
  const drawn = (rest: string): EdgeLoop[] => joinWallSet(wallsOf(rest), [])!.result.outline;
  const own = drawn(`plan "own" {\n  units mm\n${body}\n}\n`);

  it.each([
    ["placed", "", ([x, y]: Pt): Pt => [x + 7000, y + 9000]],
    ["turned", " rotate 90", ([x, y]: Pt): Pt => [7000 - y, 9000 + x]],
    ["mirrored", " mirror x", ([x, y]: Pt): Pt => [7000 - x, y + 9000]],
  ] as const)("%s, an instance draws the corners it was written with", (_name, how, to) => {
    const got = drawn(
      `plan "c" {\n  units mm\n  component unit() {\n${body}\n  }\n  place unit() as u at (7000,9000)${how}\n}\n`,
    );
    expect(areaOf(got)).toBeCloseTo(areaOf(own), 3);
    for (const p of pts) {
      const want = near(own, p).map((v) => {
        const [x, y] = to(v.split(",").map(Number) as unknown as Pt);
        return `${+x.toFixed(2)},${+y.toFixed(2)}`;
      });
      expect(near(got, to(p))).toEqual(want.sort());
    }
  });

  it("each storey makes its own corners", () => {
    const beyond = "  room id=beyond at (4000,0) size 2000x3000 uses circulation";
    const storey = (t: number): string => `${wallsSrc(ring(BOX, [t, 100, 100, 100]))}\n${beyond}`;
    const src = `plan "two" {\n  units mm\n  level 0 {\n${storey(300)}\n  }\n  level 1 {\n${storey(100)}\n  }\n}\n`;
    const levels = resolveAll(parse(src).plan!).levels;
    expect(levels.map((l) => near(joinWallSet(l.ir.walls, [])!.result.outline, [4000, 0]))).toEqual([
      ["3950,150", "4050,-150"],
      ["3950,50", "4050,-50"],
    ]);
    const summary = describePlan(src);
    // The room extends to x = 6000. Only the lower storey's west cap shrinks by 100.
    const sizes = [
      { w: 6050, h: 3200 },
      { w: 6050, h: 3100 },
    ];
    expect(
      levels.map((l, i) =>
        outerSize(
          l.ir.walls,
          summary.levels![i]!.rooms!.map((r) => r.bbox),
        ),
      ),
    ).toEqual(sizes);
    expect(summary.levels!.map((l) => l.bbox_outer)).toEqual(sizes);
    expect(summary.bbox_outer).toEqual(summary.levels![0]!.bbox_outer);
    const nets = summary.levels!.map((l) => l.rooms![0]!.net_area_m2);
    expect(nets).toEqual([5.85, 5.85]);
  });
});

describe("the sheet and the warnings read the same corner", () => {
  it("a stamp the sheet step measures first prints the area describe() gives", () => {
    const src = (sheet: string, at: string): string =>
      `plan "stamp" {\n  units mm\n${sheet}${wallsSrc(ring(BOX, [1000, 100, 100, 100]))}\n  room id=beyond at (4000,0) size 2000x3000 label "Beyond"${at} uses circulation\n}\n`;
    for (const sheet of ["", "  paper A4 landscape\n  scale 1:50\n"]) {
      for (const at of ["", " at (5000,2950)"]) {
        const plan = src(sheet, at);
        expect(describePlan(plan).rooms![0]!.net_area_m2).toBe(5.85);
        const stamps = [...compile(plan).svg!.matchAll(/>([\d.]+) m²</g)].map((m) => m[1]);
        expect(stamps, sheet + at).toEqual(["5.9"]);
      }
    }
  });

  it.each([
    ["without close", ""],
    ["with close", " close"],
  ] as const)("a slit beside unequal walls %s is named by its drawn width", (_name, close) => {
    const src = (x: number): string => `plan "slit" {
  units mm
  wall id=h exterior thickness 300 { (0,0) (4000,0)${close} }
  wall id=v exterior thickness 100 { (4000,0) (4000,3000)${close} }
  wall id=c exterior thickness 100 { (${x},0) (8000,0) (8000,3000) (4000,3000) }
}
`;
    const short = (x: number): string[] =>
      lint(src(x))
        .filter((d) => d.code === "W_WALL_END_SHORT")
        .map((d) => d.message);
    // The mitre ends at 4000 + 50. The third wall's cap starts at x - 50.
    // A square cap on the thick wall would reach 4150 and hide the 80 mm slit.
    expect(short(4180)).toEqual([expect.stringContaining("ends 80 mm short")]);
    expect(short(4100)).toEqual([]);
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

  it("a budget that runs out on the index names the first wall", () => {
    // Loops of nothing use the budget up to just under what the corner search needs.
    const src = (walls: readonly W[], rounds: number): string =>
      plan(walls, `  for i in 1..${rounds} { for j in 1..1000 { } }`);
    const spent = (n: number, rounds: number) => evaluationSteps(resolveAll(parse(src(zigzag(n), rounds)).plan!));
    const round = spent(5, 3) - spent(5, 2);
    // What 1500 walls cost to read alone: a few walls are searched for corners and free ends without a charge.
    const read = spent(5, 2) + 299 * (spent(10, 2) - spent(5, 2));
    const text = src(zigzag(1500), 2 + Math.floor((MAX_EVAL_STEPS - read) / round));
    const stop = resolveAll(parse(text).plan!).diagnostics.find((d) => d.code === "E_STEP_LIMIT")!;
    expect(text.slice(stop.span!.start, stop.span!.end)).toMatch(/^wall id=w0 /);
  }, 30_000);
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
