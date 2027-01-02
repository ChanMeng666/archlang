/**
 * Three straight wall ends on one point, two in line and the third square to them (ADR 0027,
 * "Three ends on a point"). The expected figures are the closed-form ones of the shape: the written runs,
 * with each square cap the rule leaves, never a number read back from the module.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, joinWallSet, resolvePlan, toDxf } from "../src/index.js";
import { type EdgeLoop, loopArea } from "../src/geometry/band.js";
import { wallCorners } from "../src/geometry/corners.js";
import { facesOf } from "../src/view/extrude.js";

type Pt = readonly [number, number];
interface W {
  t: number;
  pts: readonly Pt[];
  status?: "new" | "demolish";
  openings?: { at: { x: number; y: number }; width: number }[];
}

const hand = (w: W) => ({
  thickness: w.t,
  closed: false,
  points: w.pts.map(([x, y]) => ({ x, y })),
  material: "poche" as const,
  hatchScale: 1,
  hatchAngle: 0,
  openings: w.openings ?? [],
  ...(w.status && { status: w.status }),
});
const outlineOf = (walls: readonly W[]): EdgeLoop[] => joinWallSet(walls.map(hand), [])!.result.outline;
const areaOf = (walls: readonly W[]): number => outlineOf(walls).reduce((a, l) => a + loopArea(l), 0);
const vertices = (walls: readonly W[]): string[] =>
  outlineOf(walls)
    .flat()
    .map((e) => (e.t === "line" ? e.a : e.arc.a))
    .map((p) => `${+p.x.toFixed(2)},${+p.y.toFixed(2)}`)
    .sort();

/** A wall right, one left and one down from (0,0). */
const tee = (right: number, left: number, down: number): W[] => [
  {
    t: right,
    pts: [
      [0, 0],
      [5000, 0],
    ],
  },
  {
    t: left,
    pts: [
      [0, 0],
      [-3000, 0],
    ],
  },
  {
    t: down,
    pts: [
      [0, 0],
      [0, 4000],
    ],
  },
];
const untouched = (walls: readonly W[]) => expect(wallCorners(walls.map(hand))).toBeNull();

describe("two walls in line and one square to them", () => {
  it.each([
    [300, 2_190_000],
    [600, 3_682_500],
  ])("a %i mm wall stops on the point where two of 100 mm meet it (#2822)", (t, area) => {
    const h = t / 2;
    expect(areaOf(tee(t, 100, 100))).toBe(area);
    expect(vertices(tee(t, 100, 100))).toEqual(
      [
        `0,${-h}`,
        `5000,${-h}`,
        `5000,${h}`,
        `50,${h}`,
        "50,4000",
        "-50,4000",
        "-50,50",
        "-3000,50",
        "-3000,-50",
        "0,-50",
      ].sort(),
    );
  });

  it("the wall square to the line stops on the thinner one's outer face", () => {
    // 100 mm each way and 300 mm down: nothing stands above the line.
    expect(vertices(tee(100, 100, 300)).filter((v) => Number(v.split(",")[1]) < -50)).toEqual([]);
    expect(areaOf(tee(100, 100, 300))).toBe(8000 * 100 + 300 * (4000 - 50));
    // With a thicker wall on the right, the cap is half the thinner one's.
    expect(vertices(tee(200, 100, 300)).filter((v) => v.startsWith("-") && Number(v.split(",")[1]) < -50)).toEqual([]);
  });

  it("equal walls, and one no thicker than the line, keep what they had", () => {
    untouched(tee(100, 100, 100));
    untouched(tee(200, 200, 100));
  });

  it("whichever order, direction, side and quarter-turn the walls are written in", () => {
    const base = tee(300, 100, 200);
    const area = areaOf(base);
    const turns: ((p: Pt) => Pt)[] = [
      ([x, y]) => [x, y],
      ([x, y]) => [-y, x],
      ([x, y]) => [-x, -y],
      ([x, y]) => [-x, y],
    ];
    for (const turn of turns)
      for (const order of [
        [0, 1, 2],
        [2, 1, 0],
        [1, 0, 2],
      ])
        for (let back = 0; back < 8; back++) {
          const walls = order.map((i) => {
            const pts = base[i]!.pts.map(turn);
            return { ...base[i]!, pts: back & (1 << i) ? pts.reverse() : pts };
          });
          expect(areaOf(walls)).toBeCloseTo(area, 6);
        }
  });

  it("at a slant as on the axes", () => {
    const a = Math.PI / 7;
    const turned = tee(300, 100, 100).map((w) => ({
      ...w,
      pts: w.pts.map(([x, y]): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]),
    }));
    expect(areaOf(turned)).toBeCloseTo(2_190_000, 3);
  });

  it("a wall written twice counts once", () => {
    const walls = tee(300, 100, 100);
    expect(areaOf([...walls, { ...walls[0]!, pts: [...walls[0]!.pts].reverse() }])).toBe(2_190_000);
  });
});

describe("every other junction keeps its square caps", () => {
  const T = tee(300, 100, 100);

  it("another angle, a fourth end, and a wall running through", () => {
    untouched([
      T[0]!,
      T[1]!,
      {
        t: 100,
        pts: [
          [0, 0],
          [500, 4000],
        ],
      },
    ]);
    untouched([
      T[0]!,
      {
        t: 100,
        pts: [
          [0, 0],
          [-3000, 1000],
        ],
      },
      T[2]!,
    ]);
    untouched([
      ...T,
      {
        t: 100,
        pts: [
          [0, 0],
          [0, -4000],
        ],
      },
    ]);
    untouched([
      ...T,
      {
        t: 100,
        pts: [
          [-1000, -1000],
          [1000, 1000],
        ],
      },
    ]);
  });

  it("two ends folded onto one line", () => {
    untouched([
      T[0]!,
      {
        t: 100,
        pts: [
          [0, 0],
          [3000, 0],
        ],
      },
      T[2]!,
    ]);
  });

  it("a wall ending halfway along an unbroken one", () => {
    untouched([
      {
        t: 100,
        pts: [
          [-3000, 0],
          [5000, 0],
        ],
      },
      {
        t: 300,
        pts: [
          [0, 0],
          [0, 4000],
        ],
      },
    ]);
  });

  it("walls to be demolished, which make no junction with standing ones either", () => {
    untouched(T.map((w) => ({ ...w, status: "demolish" as const })));
    const src = (status: string) =>
      `plan "d" {\n units mm\n wall id=a exterior thickness 300 { (0,0) (5000,0) }\n wall id=b exterior thickness 100 { (0,0) (-3000,0) }\n wall id=c exterior thickness 100 ${status} { (0,0) (0,4000) }\n}`;
    const d = compile(src("status demolish"));
    expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(d.svg).toContain("-150,-150");
    expect(compile(src("")).svg).not.toContain("-150,-150");
  });

  it("a wall that only the thick wall's cap reaches", () => {
    untouched([
      ...T,
      {
        t: 100,
        pts: [
          [-100, -190],
          [-100, -3000],
        ],
      },
    ]);
    // One written to the line still meets it there.
    expect(
      areaOf([
        ...T,
        {
          t: 100,
          pts: [
            [-100, 0],
            [-100, -3000],
          ],
        },
      ]),
    ).toBe(2_190_000 + 100 * (3000 - 50));
  });

  it("a box or a mitred corner whose tip the cap reaches, and not one just clear of it", () => {
    const box = (y: number): W => ({
      t: 100,
      pts: [
        [-400, y],
        [-200, y],
        [-200, y - 400],
        [-400, y - 400],
        [-400, y],
      ],
    });
    // The box's faces stand at x = -150 and y + 50; the cap's far corner at (-150,-150).
    untouched([...T, box(-190)]);
    expect(wallCorners([...T, box(-210)].map(hand))).not.toBeNull();
    // Two walls that meet at 45 degrees, pointing at the cap: their mitre's tip is 130 mm past their point.
    const tip = (x: number): W[] => [
      {
        t: 100,
        pts: [
          [x, -140],
          [x - 2000, -140],
        ],
      },
      {
        t: 100,
        pts: [
          [x, -140],
          [x - 2000, -2140],
        ],
      },
    ];
    const ends = (x: number) => wallCorners([...T, ...tip(x)].map(hand))![0];
    expect(ends(-250)).toBeUndefined();
    expect(ends(-300)).toBeDefined();
  });

  it("a wall whose next bend or other end is within the cap", () => {
    untouched([
      T[0]!,
      {
        t: 100,
        pts: [
          [0, 0],
          [-120, 0],
          [-120, -3000],
        ],
      },
      T[2]!,
    ]);
    untouched([
      T[0]!,
      {
        t: 100,
        pts: [
          [0, 0],
          [-120, 0],
        ],
      },
      T[2]!,
    ]);
  });

  it("an opening that reaches the point", () => {
    const door = (x: number): W[] => [{ ...T[0]!, openings: [{ at: { x, y: 0 }, width: 900 }] }, T[1]!, T[2]!];
    expect(wallCorners(door(450).map(hand))).toBeNull();
    expect(wallCorners(door(500).map(hand))).not.toBeNull();
  });
});

describe("every reader has the same junction", () => {
  const src = (rest = "") =>
    `plan "t" {\n units mm\n wall id=down exterior thickness 100 { (0,0) (0,4000) }\n wall id=right exterior thickness 300 { (0,0) (5000,0) }\n wall id=on exterior thickness 100 { (-3000,0) (0,0) }\n room id=r at (-3000,0) size 3000x4000 label "Floor"\n${rest}}`;

  it("the net area has the floor the cap took", () => {
    const d = describePlan(src());
    // 2950 x 3950 less nothing but the two thin walls' halves.
    expect(d.rooms![0]!.net_area_m2).toBe(11.65);
    expect(d.rooms![0]!.area_m2).toBe(12);
  });

  it("walls that lost their identity work it out again (DXF of a cloned scene)", () => {
    const { scene } = compile(src());
    expect(toDxf(structuredClone(scene!))).toBe(toDxf(scene!));
  });

  it("with a door that reaches the point, resolved or cloned", () => {
    const at = src(" door id=d at (450,0) width 900 wall right\n");
    const { scene, svg, diagnostics } = compile(at);
    expect(diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(svg).toContain("-150,-150");
    const again = joinWallSet(structuredClone(scene!.walls!), [])!.result.outline;
    expect(again).toEqual(joinWallSet(scene!.walls!, [])!.result.outline);
  });

  /** The DXF's entities on the wall layers, without the handles the rest of the file numbers. */
  const wallEntities = (dxf: string): string[] => {
    // A file is pairs of lines, a code and its value, and code 0 starts an entity: read as pairs, since a value can be 0.
    const lines = dxf.slice(dxf.indexOf("\nENTITIES\n") + "\nENTITIES\n".length).split("\n");
    const entities: string[][] = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = lines[i]!.trim();
      if (code === "0") entities.push([]);
      if (code !== "5" && code !== "330") entities.at(-1)?.push(code, lines[i + 1]!);
    }
    return entities.map((e) => e.join("\n")).filter((e) => /\n8\nA-WALL/.test(e));
  };
  /** Draws a plan, and checks that a copy of its scene gives the same walls on the same layers. */
  const copyAgrees = (source: string): string => {
    const { scene, svg, diagnostics } = compile(source);
    expect(diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    const own = wallEntities(toDxf(scene!));
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((e) => /\nA-WALL\n/.test(e))).toEqual([]);
    expect(wallEntities(toDxf(structuredClone(scene!)))).toEqual(own);
    return svg;
  };
  const walls = (...lines: string[]) => `plan "w" {\n units mm\n ${lines.join("\n ")}\n}`;

  const three = [
    "wall id=down exterior thickness 100 { (0,0) (0,4000) }",
    "wall id=right exterior thickness 300 { (0,0) (5000,0) }",
    "wall id=on exterior thickness 100 { (-3000,0) (0,0) }",
  ];

  it("a door written a little off the line is read where it stands", () => {
    for (const y of [0, 1, -1, 40]) {
      const svg = copyAgrees(walls(...three, `door id=d at (450,${y}) width 900 wall right`));
      expect(svg, `${y} mm off the line`).toContain("-150,-150");
    }
  });

  it("an existing and a new wall in line, whichever of the three is new or thicker", () => {
    for (const [a, b, c] of [
      ["existing", "new", ""],
      ["new", "existing", ""],
      ["existing", "new", "status new"],
      ["existing", "existing", "status new"],
    ])
      for (const [old, fresh, third] of [
        [100, 100, 300],
        [100, 300, 300],
        [300, 100, 100],
        [100, 300, 100],
      ]) {
        const svg = copyAgrees(
          walls(
            `wall id=old exterior thickness ${old} status ${a} { (-3000,0) (0,0) }`,
            `wall id=new exterior thickness ${fresh} status ${b} { (0,0) (5000,0) }`,
            `wall id=third exterior thickness ${third} ${c} { (0,0) (0,4000) }`,
          ),
        );
        if (third === 300 && fresh === 100) expect(svg).not.toContain(",-150");
      }
  });

  it("a door in a wall to be demolished, which the new wall in its place is cut by", () => {
    const svg = copyAgrees(
      walls(
        "wall id=gone exterior thickness 300 status demolish { (0,0) (5000,0) }",
        "wall id=right exterior thickness 300 status new { (0,0) (5000,0) }",
        "wall id=on exterior thickness 100 { (-3000,0) (0,0) }",
        "wall id=down exterior thickness 100 { (0,0) (0,4000) }",
        "door id=d at (450,0) width 900",
      ),
    );
    // Cut into the new wall where the old one stood, so it reaches the junction there too.
    expect(svg).toContain("-150,-150");
  });

  it("a door written on a wall to be demolished counts where it goes on to stand", () => {
    const remodel = (gone: string, door: string) =>
      walls(
        `wall id=gone exterior thickness 100 status demolish { ${gone} }`,
        "wall id=right exterior thickness 300 status new { (0,0) (5000,0) }",
        "wall id=on exterior thickness 100 { (-3000,0) (0,0) }",
        "wall id=down exterior thickness 100 { (0,0) (0,4000) }",
        door,
      );
    // Written 461 mm from the point, on a wall 100 mm off: in the new wall it starts at the junction.
    const beside = copyAgrees(remodel("(0,-100) (5000,-100)", "door id=d at (450,-100) width 900"));
    expect(beside).toContain("-150,-150");
    // Further along, it reaches the junction on neither wall.
    const clear = copyAgrees(remodel("(0,-100) (5000,-100)", "door id=d at (1450,-100) width 900"));
    expect(clear).not.toContain("-150,-150");
  });

  it("a point written along a wall's line hides no door that reaches the junction", () => {
    const bent = walls(...three, "door id=d at (450,0) width 900 wall right").replace(
      "(0,0) (5000,0)",
      "(0,0) (400,0) (5000,0)",
    );
    expect(copyAgrees(bent)).toContain("-150,-150");
    // One that stands clear of the junction, past the same point, keeps nothing.
    expect(copyAgrees(bent.replace("(450,0) width", "(900,0) width"))).not.toContain("-150,-150");
  });

  it("the 3D solid stands on the drawn outline", () => {
    const ir = resolvePlan(src()).ir!;
    const foot = facesOf([{ ir, index: 0 }])
      .filter((f) => f.elementId.startsWith("L0:walls"))
      .flatMap((f) => f.loops.flat())
      .map((p) => `${+p.x.toFixed(2)},${+p.y.toFixed(2)}`);
    const drawn = joinWallSet(ir.walls, [])!.result.outline.flat();
    expect([...new Set(foot)].sort()).toEqual(
      [
        ...new Set(
          drawn.map((e) => (e.t === "line" ? e.a : e.arc.a)).map((p) => `${+p.x.toFixed(2)},${+p.y.toFixed(2)}`),
        ),
      ].sort(),
    );
    expect(foot).not.toContain("-150,-150");
  });

  it("in feet and inches as in millimetres", () => {
    const svg = copyAgrees(
      `plan "ft" {\n units mm\n wall exterior thickness 1ft { (0,0) (16ft,0) }\n wall exterior thickness 4in { (-10ft,0) (0,0) }\n wall exterior thickness 4in { (0,0) (0,13ft) }\n}`,
    );
    expect(svg).not.toContain("-152.5,-152.5");
    expect(svg).toContain("0,-152.5");
  });

  it("the outer box loses a cap that stood proud of the line", () => {
    const thick = src().replace("id=down exterior thickness 100", "id=down exterior thickness 300");
    const d = describePlan(thick.replace("id=right exterior thickness 300", "id=right exterior thickness 100"));
    expect(d.bbox_outer).toEqual({ w: 8000, h: 4050 });
  });

  it("no wall's written length moves", () => {
    for (const w of resolvePlan(src()).ir!.walls) expect(w.points).toHaveLength(2);
  });
});
