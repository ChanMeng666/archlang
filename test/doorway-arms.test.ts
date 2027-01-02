/**
 * A doorway with an outline on both sides of its wall is measured to the nearer arm, not across the clear floor
 * between the arms (card RM9.1010). Every distance is worked out by hand or from the rectangles an outline is made of.
 */
import { describe as suite, expect, it } from "vitest";

import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { blockedApproach } from "../src/lint/clearance-measure.js";
import { buildLintContext, type LintContext } from "../src/lint/context.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

type Pt = readonly [number, number];
const WALL = "wall id=w exterior thickness 100 { (0,0) (2600,0) }";
const DOOR = "door id=d1 on w at 2000 width 900";
const plan = (...body: string[]): string => `plan "Arms" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
const ring = (pts: readonly Pt[]): string => pts.map(([x, y]) => `(${x},${y})`).join(" ");
const island = (pts: readonly Pt[], word = "island"): string => `furniture ${word} id=i polygon ${ring(pts)}`;

/** The warnings of a plan that compiles. */
function blocked(src: string) {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === "W_DOORWAY_BLOCKED");
}
/** What the one warning says is left and is short, or `null` where the doorway is clear. */
function left(src: string): [number, number] | null {
  const found = blocked(src);
  expect(found.length).toBeLessThan(2);
  if (found.length === 0) return null;
  const m = /leaves ([\d.]+) mm \(([\d.]+) mm short\)/.exec(found[0]!.message);
  expect(m).not.toBeNull();
  return [Number(m![1]), Number(m![2])];
}

/** An island open to the left: a spine right of the door and two arms, `low` and `high` from the wall's centreline. */
const open = (low: number, high: number, from = 1600): Pt[] => [
  [from, -900],
  [2900, -900],
  [2900, 900],
  [from, 900],
  [from, high],
  [2800, high],
  [2800, -low],
  [from, -low],
];
// The wall is 100 thick, so its faces are 50 off the centreline and the approach ends 350 off it.
const REPORTED = open(250, 250);

suite("a doorway between an outline's arms (RM9.1010)", () => {
  it("is measured to the arms, 200 mm off each face", () => {
    const src = plan(WALL, DOOR, island(REPORTED));
    expect(left(src)).toEqual([200, 100]);
    expect(left(plan(WALL, "opening on w at 2000 width 900", island(REPORTED)))).toEqual([200, 100]);
    const facts = describe(src, { facts: ["clearances"] }) as unknown;
    expect(JSON.stringify(facts)).toContain('"blocked_by":{"id":"i","clear_mm":200}');
  });

  it.each([
    ["the nearer arm counts, below", open(150, 250), [100, 200]],
    ["the nearer arm counts, above", open(250, 120.4), [70, 230]],
    ["an arm at the approach's edge is not in it", open(350, 250), [200, 100]],
    ["nor are both", open(350, 350), null],
    ["an arm at the wall's face leaves nothing", open(250, 50), [0, 300]],
    ["an arm that ends in the wall leaves nothing", open(250, 20), [0, 300]],
    ["arms that start at the jamb miss the doorway", open(250, 250, 2450), null],
    ["arms 1 mm past the jamb touch it, as a rectangle does", open(250, 250, 2449), null],
    ["arms that each reach 1 mm in leave all but that", open(349, 349), [299, 1]],
    ["arms 2 mm past the jamb are in the doorway", open(250, 250, 2448), [200, 100]],
  ] as const)("%s", (_, pts, want) => {
    expect(left(plan(WALL, DOOR, island(pts)))).toEqual(want);
  });

  it("reads a U open toward the doorway, on one side, by its nearer arm", () => {
    // Arms end 150 and 250 off the centreline: 100 and 200 off the face.
    const u: Pt[] = [
      [1400, 150],
      [1700, 150],
      [1700, 700],
      [2300, 700],
      [2300, 250],
      [2600, 250],
      [2600, 1000],
      [1400, 1000],
    ];
    expect(left(plan(WALL, DOOR, island(u)))).toEqual([100, 200]);
    const [w] = blocked(plan(WALL, DOOR, island(u)));
    expect(w!.hints![0]).toContain("200 mm clear of the opening");
  });

  it("leaves nothing where the outline runs through the wall in front of the door", () => {
    expect(left(plan(WALL, DOOR, island(open(250, 250).map(([x, y]) => [x === 2800 ? 2300 : x, y]))))).toEqual([
      0, 300,
    ]);
  });

  it("reads slanted arms where they come nearest inside the doorway's width", () => {
    // Each arm's edge runs from 350 off the centreline at x 1550 to 150 at x 2550: 170 at the jamb, x 2450.
    const pts: Pt[] = [
      [1550, -900],
      [2900, -900],
      [2900, 900],
      [1550, 900],
      [1550, 350],
      [2550, 150],
      [2550, -150],
      [1550, -350],
    ];
    expect(left(plan(WALL, DOOR, island(pts)))).toEqual([120, 180]);
  });

  it("reads the same turned, mirrored, moved, reversed and from any first corner", () => {
    const acts: ((p: Pt) => Pt)[] = [
      ([x, y]) => [x, y],
      ([x, y]) => [-y, x],
      ([x, y]) => [-x, -y],
      ([x, y]) => [y, -x],
      ([x, y]) => [-x, y],
      ([x, y]) => [x, -y],
      ([x, y]) => [y, x],
      ([x, y]) => [-y, -x],
    ];
    for (const act of acts)
      for (const off of [0, 1234.5])
        for (const back of [false, true]) {
          const to = (p: Pt): Pt => {
            const [x, y] = act(p);
            return [x + off + 5000, y + off + 5000];
          };
          const pts = open(250, 180).map(to);
          const turned = [...pts.slice(3), ...pts.slice(0, 3)];
          const wall = `wall id=w exterior thickness 100 { ${ring([to([0, 0]), to([2600, 0])])} }`;
          expect(left(plan(wall, DOOR, island(back ? turned.reverse() : turned)))).toEqual([130, 170]);
        }
  });

  it("reads the same inside a component placed turned and mirrored", () => {
    for (const how of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"])
      expect(
        left(
          plan(`component c() {\n${WALL}\n${DOOR}\n${island(REPORTED)}\n}`, `place c() as u at (20000,20000) ${how}`),
        ),
      ).toEqual([200, 100]);
  });

  it("agrees with the rectangles the outline is made of", () => {
    let seed = 7;
    const pick = (lo: number, hi: number): number => {
      seed = (seed * 48271) % 2147483647;
      return lo + (seed % (hi - lo + 1));
    };
    const tally = { clear: 0, one: 0, both: 0 };
    for (let n = 0; n < 150; n++) {
      const [low, high, a, b] = [pick(60, 420), pick(60, 420), pick(1400, 2500), pick(1400, 2500)];
      const pts: Pt[] = [
        [a, -900],
        [2900, -900],
        [2900, 900],
        [b, 900],
        [b, high],
        [2800, high],
        [2800, -low],
        [a, -low],
      ];
      // The spine is right of the jamb at x 2450; an arm counts from its left end up to there, past a 1 mm touch.
      const gaps = [
        [a, low],
        [b, high],
      ].flatMap(([from, off]) => (from! < 2449 && off! < 349 ? [off! - 50] : []));
      tally[gaps.length === 0 ? "clear" : gaps.length === 1 ? "one" : "both"]++;
      const gap = Math.min(...gaps);
      expect(left(plan(WALL, DOOR, island(pts))), ring(pts)).toEqual(gaps.length === 0 ? null : [gap, 300 - gap]);
    }
    expect(Math.min(...Object.values(tally))).toBeGreaterThan(10);
  });

  /** Every warning as it reads, but for what names a place. */
  const codes = (src: string): string[] =>
    lint(src)
      .map((d) => d.code ?? "")
      .sort();
  /** The eight turns and reflections of the page. */
  const ACTS: ((p: Pt) => Pt)[] = [1, -1].flatMap((sx) =>
    [1, -1].flatMap((sy): ((p: Pt) => Pt)[] => [([x, y]) => [sx * x, sy * y], ([x, y]) => [sx * y, sy * x]]),
  );
  const WAYS: Record<string, Pt> = { right: [1, 0], left: [-1, 0], "down the page": [0, 1], "up the page": [0, -1] };
  /** The distance and the way a hint gives. */
  function told(hint: string): { by: number; way: Pt | undefined; along: boolean } {
    const m = / ([\d.]+) mm(?: (right|left|down the page|up the page))?( along the wall)?,? clear of the opening/.exec(
      hint,
    );
    expect(m, hint).not.toBeNull();
    return { by: Number(m![1]), way: m![2] ? WAYS[m![2]] : undefined, along: m![3] !== undefined };
  }
  const shift = (pts: readonly Pt[], [x, y]: Pt, by: number): Pt[] => pts.map(([px, py]) => [px + x * by, py + y * by]);

  const LONG = {
    wall: [
      [0, 0],
      [6000, 0],
    ],
    at: 3000,
    thick: 100,
  } as const;
  /** A table that runs out of the doorway's wall, 60 below its line. */
  const table = (low: number): Pt[] => [
    [2600, low],
    [3400, low],
    [3400, 600],
    [2600, 600],
  ];
  it.each([
    ["a table through the wall", LONG, table(-60), "table", 410, false],
    ["a table set into the wall up to its line", LONG, table(0), "table", 350, false],
    ["a table set into the wall from one side", LONG, table(30), "table", 320, false],
    ["a table through a wall 300 thick", { ...LONG, thick: 300 }, table(-170), "table", 620, false],
    [
      "an L through the wall, its foot beside the door",
      LONG,
      [
        [2600, -60],
        [4200, -60],
        [4200, 600],
        [3300, 600],
        [3300, 200],
        [2600, 200],
      ],
      "table",
      410,
      false,
    ],
    [
      "a piece whose shorter way would put its far end in the wall",
      LONG,
      [
        [2700, -600],
        [3300, -600],
        [3300, 250],
        [4500, 250],
        [4500, 1000],
        [3600, 1000],
        [3600, 300],
        [2700, 300],
      ],
      "table",
      950,
      false,
    ],
    [
      "one arm in the approach, and the other beside the door",
      {
        wall: [
          [0, 0],
          [2600, 0],
        ],
        at: 2000,
        thick: 100,
      },
      [
        [2500, -900],
        [2900, -900],
        [2900, 900],
        [2300, 900],
        [2300, 250],
        [2800, 250],
        [2800, -60],
        [2500, -60],
      ],
      "island",
      150,
      true,
    ],
    [
      "a table with another wall one way",
      {
        ...LONG,
        more: [
          [0, 900],
          [6000, 900],
        ],
      },
      [
        [2600, -330],
        [3400, -330],
        [3400, 330],
        [2600, 330],
      ],
      "table",
      680,
      false,
    ],
    [
      "a table whose shorter way puts its foot in a wall that runs that way",
      {
        ...LONG,
        more: [
          [3800, 500],
          [3800, 2000],
        ],
      },
      [
        [2600, -100],
        [3400, -100],
        [3400, 100],
        [3900, 100],
        [3900, 200],
        [2600, 200],
      ],
      "table",
      550,
      false,
    ],
    [
      "the reported island",
      {
        wall: [
          [0, 0],
          [2600, 0],
        ],
        at: 2000,
        thick: 100,
      },
      REPORTED,
      "island",
      850,
      true,
    ],
    [
      "arms round a wall 300 thick",
      {
        wall: [
          [0, 0],
          [2600, 0],
        ],
        at: 2000,
        thick: 300,
      },
      open(300, 260),
      "island",
      850,
      true,
    ],
  ] as const)(
    "gives the move that clears it and adds no warning: %s",
    (_, { wall, at, thick, ...rest }, pts, word, by, along) => {
      for (const act of ACTS) {
        const body = (ps: readonly Pt[]): string =>
          plan(
            `wall id=w interior thickness ${thick} { ${ring(wall.map(act))} }`,
            "more" in rest ? `wall id=w2 interior thickness 100 { ${ring(rest.more.map(act))} }` : "",
            `door id=d1 on w at ${at} width 900`,
            island(ps, word),
          );
        const from = pts.map(act);
        const [w] = blocked(body(from));
        const hint = w!.hints![0]!;
        expect(hint).not.toContain("repair");
        const t = told(hint);
        expect([t.by, t.along]).toEqual([by, along]);
        // With no way given the piece is on one side, so it moves off the wall: here, down the page as drawn.
        const way = t.way ?? act([0, 1]);
        const before = codes(body(from));
        const after = codes(body(shift(from, way, t.by)));
        expect(after).not.toContain("W_DOORWAY_BLOCKED");
        for (const code of after) expect(before, hint).toContain(code);
        // And no less would do.
        expect(codes(body(shift(from, way, t.by - 2)))).toContain("W_DOORWAY_BLOCKED");
      }
    },
  );

  it("moves an island and its stools by what clears them all", () => {
    const seated = (pts: readonly Pt[], a: Pt, b: Pt): string =>
      `${island(pts)} seating edge from (${a}) to (${b}) stools 2 overhang 300`;
    for (const act of ACTS)
      for (const low of [-60, 200]) {
        // The stools stand on the far side of the island from the wall, or on the near one, through it.
        for (const far of [true, false]) {
          const y = far ? 600 : low;
          const build = (way: Pt, by: number): string => {
            const to = (p: Pt): Pt => shift([act(p)], way, by)[0]!;
            const wall = `wall id=w interior thickness 100 { ${ring([act([0, 0]), act([6000, 0])])} }`;
            return plan(
              wall,
              "door id=d1 on w at 3000 width 900",
              seated(table(low).map(to), to([2600, y]), to([3400, y])),
            );
          };
          const [w] = blocked(build([0, 0], 0));
          const hint = w!.hints![0]!;
          expect(hint).toMatch(/^Move island "i"(, whose stool it is,| and its stools) /);
          expect(hint).not.toContain("repair");
          const t = told(hint);
          expect(t.along).toBe(false);
          const way = t.way ?? act([0, 1]);
          const before = codes(build([0, 0], 0));
          const after = codes(build(way, t.by));
          expect(after, hint).not.toContain("W_DOORWAY_BLOCKED");
          for (const code of after) expect(before, hint).toContain(code);
          expect(codes(build(way, t.by - 2))).toContain("W_DOORWAY_BLOCKED");
        }
      }
  });

  it("says why the island goes along the wall, and where the distance off one face is enough says that", () => {
    const hint = (pts: readonly Pt[]): string => blocked(plan(WALL, DOOR, island(pts)))[0]!.hints![0]!;
    expect(hint(REPORTED)).toBe(
      'Move "island" 850 mm right along the wall, clear of the opening: it stands on both sides of the wall, so moving it off one face brings it nearer the other.',
    );
    // The far arm is out of the approach, until the near one is moved off.
    expect(hint(open(360, 250))).toContain("850 mm right along the wall");
    // Where the arms leave room for the whole approach between them, the distance clears it.
    expect(hint(open(450, 250))).toBe('Move "island" 100 mm down the page, clear of the opening.');
    expect(blocked(plan(WALL, DOOR, island(shift(open(450, 250), [0, 1], 100))))).toEqual([]);
    const bin = "furniture bin id=b at (1560,-340) size 20x20";
    const both = blocked(plan(WALL, DOOR, bin, island(REPORTED)))[0]!;
    expect(both.hints![0]).toContain("repair");
    expect(both.hints![1]).toBe(
      'Move "i" 850 mm right along the wall clear of the opening too: it stands in the same approach.',
    );
  });

  it("reads feet and a wall 300 thick", () => {
    // Arms 10 in off the centreline of a 4 in wall: 8 in, 203.2 mm, off its faces.
    const feet = plan(
      "wall id=w exterior thickness 4in { (0,0) (9ft,0) }",
      "door id=d1 on w at 6ft width 35in",
      "furniture island id=i polygon (62in,-3ft) (10ft,-3ft) (10ft,3ft) (62in,3ft) (62in,10in) (9ft,10in) (9ft,-10in) (62in,-10in)",
    );
    expect(left(feet)).toEqual([203, 97]);
    // Lengths are read to the millimetre: the door ends at 1829 + 889 / 2 and the island starts at 1575, 698.5 before.
    expect(blocked(feet)[0]!.hints![0]).toContain(" 699 mm right along the wall");
    // 849.3 is not enough at 849, the nearest whole number.
    expect(blocked(plan(WALL, DOOR, island(open(250, 250, 1600.7))))[0]!.hints![0]).toContain(" 850 mm right along");
    const thick = WALL.replace("thickness 100", "thickness 300");
    expect(left(plan(thick, DOOR, island(open(350, 300))))).toEqual([150, 150]);
    expect(left(plan(thick, DOOR, island(open(450, 450))))).toBeNull();
  });

  /** `read` on the plan's one storey with `steps` left of its allowance. */
  function spend<T>(src: string, steps: number, read: (ctx: LintContext) => T) {
    const { ir, levels } = resolvePlan(src);
    const planSteps = { left: steps };
    const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps });
    const skipped = new Set<string>();
    const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.add(reason));
    const found = read(ctx);
    return { found, skipped: [...skipped], spent: steps - planSteps.left };
  }

  it("pays for each side's read, and names nothing it did not read", () => {
    // 200 corners a side in the doorway: each clip of the outline is 8 steps a corner.
    const edge = (y: number): Pt[] => Array.from({ length: 200 }, (_, i) => [1600 + 4 * i, y + (i % 2)]);
    const pts: Pt[] = [
      ...edge(250),
      [2800, 250],
      [2800, -250],
      ...edge(-251).reverse(),
      [1600, -900],
      [2900, -900],
      [2900, 900],
      [1600, 900],
    ];
    const src = plan(WALL, DOOR, island(pts));
    const gap = (ctx: LintContext) => blockedApproach(ctx.doors[0]!, ctx)?.gap ?? null;
    const whole = spend(src, 1_000_000, gap);
    expect(whole).toMatchObject({ found: 200, skipped: [] });
    // One clip of the outline and three of its part there, past the 1000 steps a storey has before the plan's.
    expect(whole.spent + 1000).toBeGreaterThan(3 * 8 * 400);
    expect(whole.spent + 1000).toBeLessThan(5 * 8 * pts.length);
    // One step less, and the last clip is refused; so is every one after the first.
    for (const steps of [whole.spent - 1, 8 * pts.length, 0])
      expect(spend(src, steps, gap)).toMatchObject({ found: null, skipped: ["plan-budget"] });
  });

  it("pays once for the corners away from the doorway", () => {
    const far = Array.from({ length: 400 }, (_, i): Pt => [2900 + (i % 2), -900 + 4 * (i + 1)]);
    const [a, b, ...rest] = REPORTED;
    const pts: Pt[] = [a!, b!, ...far, ...rest];
    const src = plan(WALL, DOOR, island(pts));
    const { found, spent } = spend(src, 1_000_000, (ctx) => blockedApproach(ctx.doors[0]!, ctx)?.gap);
    expect(found).toBe(200);
    expect(spent + 1000).toBeLessThan(8 * pts.length + 1000);
  });
});
