/**
 * The same plan written or placed another way gets the same verdict (RM9.924):
 *
 *  1. `W_POCKET_RUN` reads the wall's straight run, so an in-line vertex or a second statement that
 *     carries the line on is no end, and a wall that really ends still is;
 *  2. a distance that equals its limit meets it wherever the plan stands, and a hundredth short does not;
 *  3. the number of `W_DIM_OVERLAP` findings does not follow the order of the `dim` statements;
 *  4. a computed length is printed without the digits float arithmetic leaves;
 *  5. two rooms that overlap are neighbours, or not, whichever way they are written.
 *
 * Each plan is written out in plan coordinates for every frame, so no `place` stands between the
 * numbers and the rule.
 */
import { describe as suite, expect, it } from "vitest";
import { applyFixes, compile, describe, lint, repair } from "../src/index.js";

type P = readonly [number, number];
/** A frame: the eight symmetries of the square, then a shift. */
interface Frame {
  name: string;
  p: (q: P) => P;
  /** Does it swap the axes? */
  turned: boolean;
}

const num = (n: number): string => String(Number(n.toFixed(4)));
const at = ([x, y]: P): string => `(${num(x)},${num(y)})`;

const D4: ReadonlyArray<readonly [string, number, number, number, number]> = [
  ["as drawn", 1, 0, 0, 1],
  ["turned 90", 0, -1, 1, 0],
  ["turned 180", -1, 0, 0, -1],
  ["turned 270", 0, 1, -1, 0],
  ["mirrored in x", -1, 0, 0, 1],
  ["mirrored in y", 1, 0, 0, -1],
  ["mirrored in the diagonal", 0, 1, 1, 0],
  ["mirrored in the other diagonal", 0, -1, -1, 0],
];
const SHIFTS: readonly P[] = [
  [0, 0],
  [7.7, 3.3],
  [3131.7, 327.6],
  [0.3, 0.7],
  [5482.4, 5152.5],
  [15655.1, 60474.4],
  [-1234.9, -88.1],
  [123456, 7.1],
];
const FRAMES: readonly Frame[] = D4.flatMap(([name, a, b, c, d]) =>
  SHIFTS.map(([dx, dy]) => ({
    name: `${name}, moved (${dx}, ${dy})`,
    p: ([x, y]: P): P => [a * x + b * y + dx, c * x + d * y + dy],
    turned: a === 0,
  })),
);

/** An axis-aligned box's `at … size …` in a frame. */
const box = (f: Frame, x: number, y: number, w: number, h: number): string => {
  const [p, q] = [f.p([x, y]), f.p([x + w, y + h])];
  return `at ${at([Math.min(p[0], q[0]), Math.min(p[1], q[1])])} size ${f.turned ? `${num(h)}x${num(w)}` : `${num(w)}x${num(h)}`}`;
};
const ring = (f: Frame, pts: readonly P[]): string => pts.map((p) => at(f.p(p))).join(" ");

const coded = (src: string, code: string) => {
  const found = lint(src);
  expect(
    found.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return found.filter((d) => d.code === code);
};

suite("1. the pocket's run", () => {
  /** A partition from (4000, 5000) to (4000, 0), written as `walls`, each a list of y's. */
  const house = (f: Frame, walls: readonly (readonly number[])[], door: string, extra = ""): string => `plan "P" {
  wall id=shell exterior thickness 200 { ${ring(f, [
    [0, 0],
    [8000, 0],
    [8000, 5000],
    [0, 5000],
  ])} close }
${walls
  .map(
    (ys, i) =>
      `  wall id=m${i} partition thickness 100 { ${ring(
        f,
        ys.map((y): P => [4000, y]),
      )} }`,
  )
  .join("\n")}
${door}
${extra}
}`;
  const pocket = (f: Frame, slide: "left" | "right", y = 2000, width = 800, wall = "m0") =>
    `  door id=p pocket at ${at(f.p([4000, y]))} width ${width} wall ${wall} slide ${slide}`;

  it("runs on over an in-line vertex and a second statement, in every frame and from either end", {
    timeout: 60_000,
  }, () => {
    // `left` is towards the wall's first point, so it is the same side whichever way the plan is turned.
    const forms: ReadonlyArray<readonly [readonly (readonly number[])[], "left" | "right"]> = [
      [[[5000, 0]], "left"],
      [[[5000, 2600, 0]], "left"],
      [[[5000, 4100, 3300, 2600, 0]], "left"],
      [[[0, 2600, 5000]], "right"],
      [
        [
          [2600, 0],
          [5000, 2600],
        ],
        "left",
      ],
      [
        [
          [2600, 0],
          [2600, 5000],
        ],
        "left",
      ],
      [
        [
          [0, 2600],
          [5000, 2600],
        ],
        "right",
      ],
      [
        [
          [0, 2600],
          [2600, 3000],
          [5000, 3000],
        ],
        "right",
      ],
    ];
    for (const f of FRAMES)
      for (const [walls, slide] of forms) {
        const src = house(f, walls, pocket(f, slide));
        expect(coded(src, "W_POCKET_RUN"), `${f.name}\n${src}`).toEqual([]);
      }
  });

  it("still ends where the wall ends, turns, or changes thickness", () => {
    const f = FRAMES[0]!;
    // The partition stops at y 2700: 300 mm past the jamb at y 2400, with or without a vertex on the way.
    for (const walls of [
      [[2700, 0]],
      [[2700, 2600, 0]],
      [
        [2600, 0],
        [2700, 2600],
      ],
    ]) {
      const [d, ...more] = coded(house(f, walls, pocket(f, "left")), "W_POCKET_RUN");
      expect(more).toEqual([]);
      expect(d!.message).toContain("only 300 mm is available");
      expect(d!.message).toContain("(550 mm short)");
    }
    const turned = `plan "P" {
  wall id=m partition thickness 100 { (4000,0) (4000,2600) (6500,2600) }
  door pocket at (4000,2000) width 800 wall m slide right
}`;
    expect(coded(turned, "W_POCKET_RUN")[0]!.message).toContain("only 200 mm is available");
    const thicker = `plan "P" {
  wall id=m partition thickness 100 { (4000,0) (4000,2600) }
  wall id=n partition thickness 200 { (4000,2600) (4000,5000) }
  door pocket at (4000,2000) width 800 wall m slide right
}`;
    expect(coded(thicker, "W_POCKET_RUN")[0]!.message).toContain("only 200 mm is available");
  });

  it("stops at an opening past the joint, in the same wall or the next", () => {
    for (const f of FRAMES)
      for (const [walls, host] of [
        [[[5000, 2600, 0]], "m0"],
        [
          [
            [2600, 0],
            [5000, 2600],
          ],
          "m1",
        ],
      ] as const) {
        const w = `  opening at ${at(f.p([4000, 3300]))} width 800 wall ${host}`;
        const found = coded(house(f, walls, pocket(f, "left"), w), "W_POCKET_RUN");
        expect(found, f.name).toHaveLength(1);
        // Jamb at 2400, the opening's near edge at 2900.
        expect(found[0]!.message).toContain("only 500 mm is available");
      }
  });

  it("each remedy it names works when pasted, past a joint too", () => {
    // 200 mm towards the start, and enough towards the end only by way of the joint.
    const src = (door: string, top = 600) => `plan "P" {
  wall id=m partition thickness 100 { (0,0) (${1000 + top},0) (5000,0) }
  ${door}
}`;
    for (const width of [800, 900]) {
      const door = `door id=d pocket on m at ${200 + width / 2} width ${width} slide left`;
      const [d] = coded(src(door), "W_POCKET_RUN");
      expect(d!.hints![0]).toContain("`slide right`");
      const fixed = applyFixes(src(door), [...d!.fixes!]);
      expect(fixed.applied).toHaveLength(1);
      expect(fixed.output).toContain("slide right");
      expect(coded(fixed.output, "W_POCKET_RUN")).toEqual([]);
      // "move the door along its wall" and "lengthen the wall past the jamb by the shortfall".
      const moved = src(door.replace(`at ${200 + width / 2}`, `at ${200 + width / 2 + (width + 50 - 200)}`));
      expect(coded(moved, "W_POCKET_RUN")).toEqual([]);
      expect(d!.message).toContain(`(${width + 50 - 200} mm short)`);
      const longer = src(door)
        .replace("{ (0,0)", `{ (${-(width + 50 - 200)},0) (0,0)`)
        .replace(`on m at ${200 + width / 2}`, `at (${200 + width / 2},0)`)
        .replace(`width ${width}`, `width ${width} wall m`);
      expect(coded(longer, "W_POCKET_RUN"), longer).toEqual([]);
    }
  });

  it("the width a refused pocket door is told to take counts the wall past the joint", () => {
    const plan = (door: string, extra = "") => `plan "P" {
  room id=a at (0,0) size 4000x1100
  room id=b at (4000,0) size 4000x1100
  room id=c at (0,1100) size 4000x3000
  room id=d at (4000,1100) size 4000x3000
  walls from rooms exterior 200 partition 100
  door id=k pocket between a and b at center ${door}
  ${extra}
}`;
    const refused = (src: string) => {
      const ds = compile(src).diagnostics;
      expect(ds.map((d) => d.code)).toEqual(["E_OPENING_NIB"]);
      return ds[0]!;
    };
    // The run goes on towards c and d, and ends at the outer wall the other way.
    const src = plan("width 1000 slide right");
    const d = refused(src);
    expect(d.hints).toEqual(["The widest fit here is `width 700`."]);
    const fixed = applyFixes(src, [...d.fixes!], { maxApplicability: "maybe-incorrect" }).output;
    expect(compile(fixed).diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(coded(fixed, "W_POCKET_RUN")).toEqual([]);
    for (const no of [
      plan("width 1000 slide left"),
      plan("width 1000 slide right", "window at (4000,1800) width 600"),
      plan("width 1000 slide right", "opening between c and d at 600 from start width 800"),
    ])
      expect(refused(no).fixes, no).toBeUndefined();
  });
});

suite("2. a distance that equals its limit", () => {
  /** One plan per rule, `by` mm inside its limit (negative: that far short of it). */
  const cases: Record<string, (f: Frame, by: number) => string> = {
    W_DOOR_NEAR_CORNER: (f, by) => `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [3000, 0],
    [3000, 2500],
    [0, 2500],
  ])} close }
  door id=d at ${at(f.p([500 + by, 2500]))} width 600 wall s hinge left swing out
}`,
    // A 600 mm deep piece against the wall's line on the far side of `fixtureWallTolMm`.
    W_FIXTURE_FLOATING: (f, by) => `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [6000, 0],
    [6000, 4000],
    [0, 4000],
  ])} close }
  furniture basin ${box(f, 1500, 300 - by, 450, 450)}
}`,
    W_FURNITURE_WALL_COLLISION: (f, by) => `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [6000, 0],
    [6000, 4000],
    [0, 4000],
  ])} close }
  furniture sofa ${box(f, 1500, 70 + by, 2000, 900)}
}`,
    W_POCKET_RUN: (f, by) => `plan "P" {
  wall id=m partition thickness 100 { ${ring(f, [
    [0, 0],
    [1000, 0],
    [2850 + by, 0],
  ])} }
  door pocket at ${at(f.p([1600, 0]))} width 800 wall m slide right
}`,
    // The bed's near edge a leaf's width from the hinge at (2550, 0) in the wall.
    W_SWING_OBSTRUCTED: (f, by) => {
      const mirrored = /mirrored/.test(f.name);
      return `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [6000, 0],
    [6000, 5000],
    [0, 5000],
  ])} close }
  door id=d at ${at(f.p([3000, 0]))} width 900 wall s hinge left swing ${mirrored ? "out" : "in"}
  furniture bed ${box(f, 2250, 900 + by, 1500, 2000)}
}`;
    },
  };

  it.each(Object.keys(cases))("%s: met exactly is met, a hundredth short is not, wherever the plan stands", (code) => {
    const plan = cases[code]!;
    for (const f of FRAMES) {
      expect(coded(plan(f, 0), code), `${f.name}\n${plan(f, 0)}`).toEqual([]);
      expect(coded(plan(f, 0.01), code), `0.01 inside, ${f.name}`).toEqual([]);
      const short = coded(plan(f, -0.01), code);
      expect(short, `0.01 short, ${f.name}\n${plan(f, -0.01)}`).toHaveLength(1);
      expect(short[0]!.message).not.toMatch(/\(0 mm short\)/);
    }
  });

  it("W_FIXTURE_BACK_TO_ROOM reads the same wall behind the back", () => {
    // Its left side stands on the wall's face, its back exactly at the limit from the other wall.
    const plan = (f: Frame, by: number) => `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [6000, 0],
    [6000, 4000],
    [0, 4000],
  ])} close }
  furniture basin ${box(f, 100, 300 - by, 450, 450)}
}`;
    for (const f of FRAMES.filter((g) => g.name.startsWith("as drawn"))) {
      expect(coded(plan(f, 0), "W_FIXTURE_BACK_TO_ROOM"), f.name).toEqual([]);
      expect(coded(plan(f, -0.01), "W_FIXTURE_BACK_TO_ROOM"), f.name).toHaveLength(1);
    }
  });

  // Decimal sizes, so the sums carry float digits in some places and not in others.
  it("a declared clear depth, a WC's side and a hob's side read the same in `lint` and `describe`", () => {
    const shell = (f: Frame) =>
      `wall id=s exterior thickness 200 { ${ring(f, [
        [0, 0],
        [5000, 0],
        [5000, 5000],
        [0, 5000],
      ])} close }`;
    const plans: Record<string, (f: Frame, by: number) => string> = {
      W_FURN_CLEAR_FRONT: (f, by) => `plan "P" {
  ${shell(f)}
  furniture id=w wardrobe ${box(f, 1500, 100.1, 1200, 600.1)} clear front 700
  furniture cabinet ${box(f, 1500, 1400.2 + by, 1200, 400)}
}`,
      W_WC_SIDE_CLEARANCE: (f, by) => `plan "P" {
  ${shell(f)}
  room id=r ${box(f, 0, 0, 5000, 5000)} label "WC" uses wc
  furniture wc ${box(f, 300.3, 100, 400.1, 700)}
  furniture cabinet ${box(f, 900.35 + by, 100, 400, 700)}
}`,
      W_HOB_FRIDGE_GAP: (f, by) => `plan "P" {
  ${shell(f)}
  room id=r ${box(f, 0, 0, 5000, 5000)} label "Kitchen" uses kitchen
  furniture hob ${box(f, 1000, 100, 600.1, 600)}
  furniture fridge ${box(f, 1905.1 + by, 100, 600, 600)}
}`,
    };
    const places = Array.from({ length: 60 }, (_, i): Frame => {
      const [dx, dy] = [((i * 7919) % 90000) / 10, ((i * 10473) % 90000) / 10];
      return { name: `moved (${dx}, ${dy})`, turned: false, p: ([x, y]) => [x + dx, y + dy] };
    });
    for (const [code, plan] of Object.entries(plans))
      for (const f of places) {
        expect(coded(plan(f, 0), code), `${f.name}\n${plan(f, 0)}`).toEqual([]);
        expect(coded(plan(f, -0.01), code), `0.01 short, ${f.name}`).toHaveLength(1);
        if (code !== "W_FURN_CLEAR_FRONT") continue;
        for (const by of [0, -0.01]) {
          const { declared, measured } = describe(plan(f, by)).furniture.find((x) => x.id === "w")!.clear!.front!;
          expect(measured < declared, `${f.name}, ${by}`).toBe(by < 0);
        }
      }
  });

  it("a piece lying along the open leaf obstructs it in every place, and `repair` agrees with `lint`", () => {
    for (const f of FRAMES.filter((g) => g.name.startsWith("as drawn"))) {
      // Hinge at (2550, 0), leaf open along x = 2550; the chest's side is on that line.
      const src = `plan "P" {
  wall id=s exterior thickness 200 { ${ring(f, [
    [0, 0],
    [6000, 0],
    [6000, 5000],
    [0, 5000],
  ])} close }
  door id=d at ${at(f.p([3000, 0]))} width 900 wall s hinge left swing in
  furniture id=c chest ${box(f, 2050, 400, 500, 300)}
}`;
      expect(coded(src, "W_SWING_OBSTRUCTED"), f.name).toHaveLength(1);
      const clear = cases.W_SWING_OBSTRUCTED!(f, 0);
      expect(repair(clear).changes, f.name).toEqual([]);
    }
  });
});

suite("3. overlapping dimensions", () => {
  const plan = (dims: readonly string[]) => `plan "P" {
  room id=r at (0,0) size 20000x4000 label "Hall"
${dims.map((d) => `  ${d}`).join("\n")}
}`;
  const dim = ([a, b]: P, tier = 0) => `dim (${a},0)->(${b},0) offset ${-2000 - 3000 * tier}`;
  const permutations = <T>(xs: readonly T[]): T[][] =>
    xs.length < 2 ? [[...xs]] : xs.flatMap((x, i) => permutations(xs.filter((_, j) => j !== i)).map((r) => [x, ...r]));

  it("names the same two collisions whichever `dim` is written last", () => {
    const spans: P[] = [
      [0, 3000],
      [2000, 6000],
      [5000, 8000],
    ];
    for (const order of permutations(spans)) {
      const found = coded(plan(order.map((s) => dim(s))), "W_DIM_OVERLAP");
      const pairs = found.map((d) =>
        [...d.message.matchAll(/from \((\d+), 0\)/g)]
          .map((m) => m[1])
          .sort()
          .join("-"),
      );
      expect(pairs.sort(), order.join(" | ")).toEqual(["0-2000", "2000-5000"]);
      expect(new Set(found.map((d) => d.span!.start)).size).toBe(2);
    }
  });

  it("a group of n gets n - 1 findings, one per statement, and applying the fixes clears them", () => {
    // mulberry32, so the sets are the same on every run.
    let s = 924;
    const rand = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let turned = 0;
    for (let k = 0; k < 60; k++) {
      const n = 3 + Math.floor(rand() * 7);
      const spans = Array.from({ length: n }, (): P & { tier?: number } => {
        const a = Math.floor(rand() * 30) * 500;
        return [a, a + 1500 + Math.floor(rand() * 6) * 500];
      });
      // The reference: groups of spans that share length, counted without the rule's own order.
      const group = spans.map((_, i) => i);
      for (let pass = 0; pass < n; pass++)
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++)
            if (Math.min(spans[i]![1], spans[j]![1]) > Math.max(spans[i]![0], spans[j]![0]))
              group[i] = group[j] = Math.min(group[i]!, group[j]!);
      const want = n - new Set(group).size;
      // A statement is named over an earlier one it meets: what the rule said before.
      const before = spans.filter((p, i) => spans.slice(0, i).some((q) => Math.min(p[1], q[1]) > Math.max(p[0], q[0])));
      if (before.length < want) turned++;
      const src = plan(spans.map((p) => dim(p)));
      const found = coded(src, "W_DIM_OVERLAP");
      expect(found.length, src).toBe(want);
      expect(new Set(found.map((d) => d.span!.start)).size, src).toBe(want);
      const fixes = found.flatMap((d) => d.fixes ?? []);
      expect(fixes).toHaveLength(want);
      expect(coded(applyFixes(src, fixes).output, "W_DIM_OVERLAP"), src).toEqual([]);
    }
    expect(turned).toBeGreaterThan(10);
  });

  it("many parts joined one by one still get one finding per statement", () => {
    // The even ones stand clear of each other, each odd one joins two, and they are written last first.
    const n = 600;
    const at = (i: number) => dim([i * 3000, i * 3000 + 4500]);
    const odd = Array.from({ length: n / 2 }, (_, i) => at(n - 1 - 2 * i));
    const even = Array.from({ length: n / 2 }, (_, i) => at(2 * i));
    const found = coded(
      `plan "P" {
  paper A0
  scale 1:50
  room id=r at (0,0) size 20000x4000 label "Hall"
${[...even, ...odd].join("\n")}
}`,
      "W_DIM_OVERLAP",
    );
    expect(found).toHaveLength(n - 1);
    expect(new Set(found.map((d) => d.span!.start)).size).toBe(n - 1);
  });

  it("a pile of 300 gets 299, not one per pair", () => {
    const pile = Array.from({ length: 300 }, (_, i) => dim([i, 3000 + i]));
    expect(coded(plan(pile), "W_DIM_OVERLAP")).toHaveLength(299);
  });
});

suite("4. a computed length carries no float digits", () => {
  const LONG = /\d\.\d{4,}/;
  it("in the bed-head message and the clear depth of `describe`", () => {
    for (const [x, y] of SHIFTS) {
      const q = (a: number, b: number) => at([a + x, b + y]);
      const bed = `plan "P" {
  wall id=s exterior thickness 200 { ${q(5200, 7200)} ${q(10000, 7200)} ${q(10000, 9600)} ${q(5200, 9600)} close }
  room id=r at ${q(5200, 7200)} size 4800x2400 label "Bedroom" uses bedroom
  window id=w at ${q(7600, 9600)} width 1800 wall s sill 900
  furniture bed at ${q(8150, 7500)} size 1800x2000 rotate 180
}`;
      const [d] = coded(bed, "W_BED_HEAD_AT_WINDOW");
      expect(d!.message).toContain("overlaps 350 mm of a 1800 mm window");
      const clear = `plan "P" {
  room id=r at ${q(0, 0)} size 4000x4000 label "Bedroom" uses bedroom
  furniture id=w wardrobe at ${q(100, 2600)} size 1200x600 rotate 180 clear front 700
  furniture cabinet at ${q(100, 1600)} size 1200x400
}`;
      const facts = describe(clear);
      expect(facts.furniture.find((f) => f.id === "w")!.clear).toEqual({ front: { declared: 700, measured: 600 } });
      for (const m of lint(clear)) expect(m.message).not.toMatch(LONG);
    }
  });

  it("but a depth a hair under what was declared never reads as met", () => {
    const src = `plan "P" {
  furniture id=w wardrobe at (100,2600) size 1200x600 rotate 180 clear front 700
  furniture cabinet at (100,1500.0004) size 1200x400
}`;
    expect(describe(src).furniture.find((f) => f.id === "w")!.clear!.front!.measured).toBeLessThan(700);
  });
});

suite("5. rooms that overlap", () => {
  const rects = (a: readonly number[], b: readonly number[], poly: number): string => {
    const one = (id: string, [x, y, w, h]: readonly number[], asPoly: boolean) =>
      asPoly
        ? `  room id=${id} polygon (${x},${y}) (${x! + w!},${y}) (${x! + w!},${y! + h!}) (${x},${y! + h!})`
        : `  room id=${id} at (${x},${y}) size ${w}x${h}`;
    return `plan "P" {\n${one("a", a, (poly & 1) > 0)}\n${one("b", b, (poly & 2) > 0)}\n}`;
  };
  const adjacent = (src: string) => describe(src).rooms.map((r) => r.adjacent.length);

  it("are neighbours by a shared line, as rectangles and as polygons", () => {
    const sets: ReadonlyArray<readonly [readonly number[], readonly number[], boolean]> = [
      [[0, 0, 7000, 5000], [6000, 0, 6000, 5000], true], // one top line
      [[0, 0, 5000, 7000], [0, 6000, 5000, 6000], true], // one left line
      [[0, 0, 4000, 3000], [0, 0, 4000, 3000], true], // the same room twice
      [[0, 0, 8000, 6000], [2000, 0, 2000, 2000], true], // one inside the other, on its top
      [[0, 0, 8000, 6000], [2000, 2000, 2000, 2000], false], // one inside the other, on no line
      [[0, 0, 7000, 5000], [6000, 2000, 6000, 5000], false], // floors overlap, no line shared
      [[0, 0, 4000, 3000], [4000, 0, 4000, 3000], true], // side by side
      [[0, 0, 4000, 3000], [4000, 3000, 4000, 3000], false], // a corner
      [[0, 0, 4000, 3000], [5000, 0, 4000, 3000], false], // one line, no length of it in common
    ];
    for (const [a, b, want] of sets)
      for (const poly of [0, 1, 2, 3]) {
        const src = rects(a, b, poly);
        expect(adjacent(src), src).toEqual(want ? [1, 1] : [0, 0]);
      }
  });

  it("property: the two spellings agree on any pair", () => {
    let yes = 0;
    let no = 0;
    for (let k = 0; k < 400; k++) {
      // A lattice of a few lines, so sides coincide often; the multipliers only mix the digits of k.
      const v = (m: number, n: number) => (Math.floor(k / m) * 7 + k * m) % n;
      const a = [v(1, 3) * 1000, v(2, 3) * 1000, 2000 + v(3, 3) * 1000, 2000 + v(5, 2) * 1000];
      const b = [v(7, 5) * 1000, v(11, 4) * 1000, 1000 + v(13, 3) * 1000, 1000 + v(17, 4) * 1000];
      const [r, p] = [adjacent(rects(a, b, 0)), adjacent(rects(a, b, 3))];
      expect(r, rects(a, b, 0)).toEqual(p);
      if (r[0]) yes++;
      else no++;
    }
    expect(Math.min(yes, no)).toBeGreaterThan(50);
  });

  it("are not told to put a door in an outer line both end on, which leads outside", () => {
    const plan = (kitchen: string) => `plan "P" {
  wall id=s exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (6000,0) (6000,4000) }
  wall id=q partition thickness 100 { (6000,2000) (9000,2000) }
  room id=l at (0,0) size 6000x4000 label "Living" uses living
  room id=b at (6000,2000) size 3000x2000 label "Bedroom" uses bedroom
  room id=d ${kitchen} label "Kitchen" uses kitchen
  door at (1500,4000) width 900 wall s
  door at (6000,3000) width 800 wall p
  door at (7500,2000) width 800 wall q
}`;
    const hints = (kitchen: string) => {
      const found = coded(plan(kitchen), "W_ROOM_VIA_PRIVATE");
      expect(found).toHaveLength(1);
      return found[0]!.hints!.join("\n");
    };
    const shared = "shares a straight 2000 mm of edge";
    for (const overlapping of [
      "at (4000,0) size 5000x2000",
      "polygon (4000,0) (9000,0) (9000,2000) (4000,2000)",
      "polygon (4000,0) (4000,2000) (9000,2000) (9000,0)",
    ])
      expect(hints(overlapping), overlapping).not.toContain(shared);
    // The control: with the wall between them, the door it offers joins the two, either way round.
    for (const beside of [
      "at (6000,0) size 3000x2000",
      "polygon (6000,0) (9000,0) (9000,2000) (6000,2000)",
      "polygon (6000,0) (6000,2000) (9000,2000) (9000,0)",
    ])
      expect(hints(beside), beside).toContain(shared);
  });
});
