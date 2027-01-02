/**
 * `furniture island … seating <edge> stools <n> overhang <mm> [clear behind <mm>]`: what the clause reads, where the
 * stools and the cabinets come out, and how it is written back. The design, whose examples these are, is
 * `docs/plans/product-roadmap/design/island-edge-seating.md`. What lint and the walks make of it is in
 * `test/island-seating-checks.test.ts`.
 *
 * The expected places are worked out here from the island's own numbers by hand or with {@link along}, not read back from
 * the module under test.
 */
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  impact,
  lint,
  planFromJson,
  planToJson,
  type FurnitureSummary,
  type Point,
} from "../src/index.js";
import type { SceneNode } from "../src/scene.js";
import { SEATING_SIDES } from "../src/ast.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { ISLAND, plan, SEATED } from "./tables/island-seating-plans.js";

const refused = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const errorsOf = (src: string): string[] => refused(src).map((d) => `${d.code}: ${d.message}`);
const row = (src: string, i = 0) => {
  const out = describePlan(src);
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return out.furniture.filter((f) => f.category === "island")[i]!;
};
const near = (got: readonly Point[], want: readonly (readonly [number, number])[], digits = 2): void => {
  expect(got).toHaveLength(want.length);
  for (const [i, [x, y]] of want.entries()) {
    expect(got[i]!.x).toBeCloseTo(x, digits);
    expect(got[i]!.y).toBeCloseTo(y, digits);
  }
};
/** The point `t` of the way from `a` to `b`, then `d` mm to the left of that direction as the page shows it. */
const along = (a: readonly [number, number], b: readonly [number, number], t: number, d: number): [number, number] => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.sqrt(dx * dx + dy * dy);
  return [a[0] + dx * t + (dy / len) * d, a[1] + dy * t - (dx / len) * d];
};
const by = (p: readonly Point[]): Point[] => [...p].sort((a, b) => a.x - b.x || a.y - b.y);

suite("the five-sided island", () => {
  it("puts two stools on its diagonal and stops the cabinets 300 mm short of it", () => {
    const f = row(SEATED.diagonal);
    const s = f.seating![0]!;
    expect(f.seating).toHaveLength(1);
    near(s.stools, [
      [563.65, 1328.75],
      [93.65, 859.25],
    ]);
    near(s.stools, [along([0, 483], [940, 1422], 0.75, -200), along([0, 483], [940, 1422], 0.25, -200)]);
    expect([s.from, s.to, s.overhang]).toEqual([{ x: 940, y: 1422 }, { x: 0, y: 483 }, 300]);
    // The sitter looks up and to the right, into the island.
    expect(s.facing.x).toBeGreaterThan(0.7);
    expect(s.facing.y).toBeLessThan(-0.7);
    // The cut line is parallel to the diagonal and 300 mm in; each end moves about 424 mm along its own side.
    const reach = (300 * Math.sqrt(940 ** 2 + 939 ** 2)) / 940;
    const run = (300 * Math.sqrt(940 ** 2 + 939 ** 2)) / 939;
    near(f.cabinet!, [
      [0, 483 - reach],
      [0, 0],
      [2007, 0],
      [2007, 1422],
      [940 + run, 1422],
    ]);
    // The worktop stays where it was drawn.
    expect(f.polygon).toEqual(row(SEATED.diagonal.replace(/\n\s*seating.*/, "")).polygon);
  });

  it("keeps its seats when another corner is cut, the ring is reversed, the ends are swapped or the ring starts elsewhere", () => {
    const want = by(row(SEATED.diagonal).seating![0]!.stools);
    const cabinet = by(row(SEATED.diagonal).cabinet!);
    for (const src of [
      plan(`furniture island polygon (940,1422) (2007,1422) (2007,0) (0,0) (0,483) ${ISLAND.seat}`),
      plan(`furniture island polygon (2007,0) (2007,1422) (940,1422) (0,483) (0,0) ${ISLAND.seat}`),
      plan(
        `furniture island polygon ${ISLAND.ring} ${ISLAND.seat.replace("(940,1422) to (0,483)", "(0,483) to (940,1422)")}`,
      ),
      // A point on the diagonal is no corner.
      plan(`furniture island polygon ${ISLAND.ring} (470,952.5) ${ISLAND.seat}`),
    ]) {
      const f = row(src);
      near(
        by(f.seating![0]!.stools),
        want.map((p) => [p.x, p.y] as const),
      );
      near(
        by(f.cabinet!),
        cabinet.map((p) => [p.x, p.y] as const),
      );
    }
    near(
      by(row(SEATED.cut).seating![0]!.stools),
      want.map((p) => [p.x, p.y] as const),
    );
  });

  it("asks for the edge again when it bends, and never takes the nearest", () => {
    const say = "E_FURN_SEATING: Those corners no longer share a straight edge. Choose the two ends of one edge.";
    for (const src of [
      plan(`furniture island polygon ${ISLAND.ring} (470,1000) ${ISLAND.seat}`),
      plan(`furniture island polygon ${ISLAND.ring} ${ISLAND.seat.replace("(0,483)", "(0,482)")}`),
      // Two corners, but not of one edge.
      plan(`furniture island polygon ${ISLAND.ring} ${ISLAND.seat.replace("(0,483)", "(0,0)")}`),
    ])
      expect(errorsOf(src)).toEqual([say]);
    const src = plan(`furniture island polygon ${ISLAND.ring} (470,1000) ${ISLAND.seat}`);
    const { span } = refused(src)[0]!;
    expect(src.slice(span!.start, span!.end)).toBe(ISLAND.seat);
  });

  it("reads its points through `let` and the grid as the outline does", () => {
    const src = (y: number) =>
      plan(`let low = ${y}\n  grid 50\n  furniture island polygon (0,500) (0,0) (2000,0) (2000,low) (950,low)
    seating edge from (950,low) to (0,500) stools 2 overhang 300`);
    expect(row(src(1410)).seating![0]!.from).toEqual({ x: 950, y: 1400 });
    expect(row(src(1410)).seating![0]!.stools).toEqual(row(src(1400)).seating![0]!.stools);
  });
});

suite("a rectangle", () => {
  const at = (rest: string, size = "2000x1400") => plan(`furniture island at (1500,1700) size ${size} ${rest}`);

  it("seats any one side, the worktop staying its size", () => {
    const places = {
      bottom: [
        [1833.333, 3300],
        [2500, 3300],
        [3166.667, 3300],
      ],
      top: [
        [1833.333, 1500],
        [2500, 1500],
        [3166.667, 1500],
      ],
      left: [
        [1300, 1933.333],
        [1300, 2400],
        [1300, 2866.667],
      ],
      right: [
        [3700, 1933.333],
        [3700, 2400],
        [3700, 2866.667],
      ],
    } as const;
    const cabinets = {
      bottom: [1500, 1700, 3500, 2800],
      top: [1500, 2000, 3500, 3100],
      left: [1800, 1700, 3500, 3100],
      right: [1500, 1700, 3200, 3100],
    } as const;
    for (const side of ["bottom", "top", "left", "right"] as const) {
      const f = row(at(`seating ${side} stools 3 overhang 300`));
      near(by(f.seating![0]!.stools), places[side]);
      const [x0, y0, x1, y1] = cabinets[side];
      near(
        by(f.cabinet!),
        by([x0, x1].flatMap((x) => [y0, y1].map((y) => ({ x, y })))).map((p) => [p.x, p.y] as const),
      );
    }
  });

  it("reads the side before `rotate` and `mirror`, as the symbol does", () => {
    // Turned a quarter clockwise, the bottom is on the left of the page; its width and depth are already the page's.
    const turned = row(at("rotate 90 seating bottom stools 2 overhang 300", "1400x2000"));
    near(by(turned.seating![0]!.stools), [
      [1300, 2200],
      [1300, 3200],
    ]);
    near(by(row(at("rotate 90 seating right stools 2 overhang 300", "1400x2000")).seating![0]!.stools), [
      [1850, 3900],
      [2550, 3900],
    ]);
    near(by(row(at("mirror seating right stools 2 overhang 300")).seating![0]!.stools), [
      [1300, 2050],
      [1300, 2750],
    ]);
    near(by(row(at("mirror rotate 90 seating right stools 2 overhang 300", "1400x2000")).seating![0]!.stools), [
      [1850, 1500],
      [2550, 1500],
    ]);
    expect(row(at("mirror seating bottom stools 2 overhang 300")).seating![0]!.stools).toEqual(
      row(at("seating bottom stools 2 overhang 300")).seating![0]!.stools,
    );
  });
});

/** A room the island stands in by its centre, turned by `quarter` and mirrored by `flip` about it: a second way to say
 *  where `place … rotate … mirror …` puts a point. */
const carried = (
  p: Point,
  x: number,
  y: number,
  [a, b, c, d]: readonly [number, number, number, number],
): readonly [number, number] => [x + a * p.x + b * p.y, y + c * p.x + d * p.y];

/** The eight turns and reflections. */
const SYMMETRIES = [
  [1, 0, 0, 1],
  [0, -1, 1, 0],
  [-1, 0, 0, -1],
  [0, 1, -1, 0],
  [-1, 0, 0, 1],
  [1, 0, 0, -1],
  [0, 1, 1, 0],
  [0, -1, -1, 0],
] as const;

suite("a rectangle in a `place`", () => {
  const TURNS = ["", "rotate 90", "rotate 180", "rotate 270"].flatMap((r) => [r, `${r} mirror x`, `${r} mirror y`]);
  const cases = SEATING_SIDES.flatMap((side) => TURNS.map((turn) => [side, turn] as const));
  it.each(cases)("`seating %s`, placed `%s`, moves as the outline beside it", (side, turn) => {
    // The scalene triangle tells which of the eight the place is; the stools and the cabinets have to follow it.
    const body = `furniture table polygon (3000,0) (3700,0) (3000,300)\n    furniture island at (0,0) size 2400x1000 rotate 90 mirror seating ${side} stools 2 overhang 200`;
    const pieces = (src: string) => describePlan(src).furniture;
    const [flag, was] = pieces(plan(body)) as [FurnitureSummary, FurnitureSummary];
    const src = plan(`component kit() {\n    ${body}\n  }\n  place kit() as a at (9000,9000) ${turn}`);
    expect(compile(src).errors).toEqual([]);
    const [moved, got] = pieces(src) as [FurnitureSummary, FurnitureSummary];
    const key = (ps: readonly (readonly [number, number])[]) => ps.map((p) => p.map((v) => v.toFixed(2)).join()).sort();
    const here = (ps: readonly Point[]) => key(ps.map((p) => [p.x, p.y]));
    const maps = SYMMETRIES.flatMap((m) => {
      const o = carried(flag.polygon![0]!, 0, 0, m);
      return moved.polygon!.map((p) => (q: Point) => carried(q, p.x - o[0], p.y - o[1], m));
    }).filter((map) => key(flag.polygon!.map(map)).join(";") === here(moved.polygon!).join(";"));
    expect(maps).toHaveLength(1);
    expect(here(got.seating![0]!.stools)).toEqual(key(was.seating![0]!.stools.map(maps[0]!)));
    expect(here(got.cabinet!)).toEqual(key(was.cabinet!.map(maps[0]!)));
  });
});

suite("the same kitchen placed twice, turned and mirrored, on two storeys", () => {
  const out = describePlan(SEATED.storeys);
  it("carries the stools, the cabinets and the way the sitters look", () => {
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const alone = row(SEATED.diagonal);
    const islands = out.levels!.flatMap((l) => l.furniture.filter((f) => f.category === "island"));
    expect(islands).toHaveLength(2);
    const used = islands.map((f) => {
      const first = f.polygon![0]!;
      const fits = SYMMETRIES.filter((m) => {
        const o = carried(alone.polygon![0]!, 0, 0, m);
        const [x, y] = [first.x - o[0], first.y - o[1]];
        const same = (got: readonly Point[], was: readonly Point[]) =>
          got.length === was.length &&
          was.every((p, i) => {
            const q = carried(p, x, y, m);
            return Math.abs(q[0] - got[i]!.x) < 0.01 && Math.abs(q[1] - got[i]!.y) < 0.01;
          });
        const look = carried(alone.seating![0]!.facing, 0, 0, m);
        const faces = f.seating![0]!.facing;
        return (
          same(f.polygon!, alone.polygon!) &&
          same(f.seating![0]!.stools, alone.seating![0]!.stools) &&
          same(f.cabinet!, alone.cabinet!) &&
          Math.hypot(look[0] - faces.x, look[1] - faces.y) < 1e-9
        );
      });
      expect(fits).toHaveLength(1);
      return fits[0]!;
    });
    // One is turned, the other mirrored.
    expect(used.map(([a, b, c, d]) => a * d - b * c).sort()).toEqual([-1, 1]);
  });
});

suite("what it refuses, at the clause", () => {
  const rect = (rest: string) => plan(`furniture island at (0,0) size 2000x1400 ${rest}`);
  it.each([
    [
      "a second seated side",
      rect("seating bottom stools 3 overhang 300\n    seating right stools 2 overhang 300"),
      "An island takes one seated side for now",
    ],
    ["no stool", rect("seating bottom stools 0 overhang 300"), "`stools` takes a whole number from 1 to 100"],
    ["part of a stool", rect("seating bottom stools 2.5 overhang 300"), "`stools` takes a whole number"],
    ["less than no overhang", rect("seating bottom stools 2 overhang 0-1"), "`overhang` cannot be negative"],
    [
      "no depth behind",
      rect("seating bottom stools 2 overhang 300 clear behind 0"),
      "`clear behind` needs a positive depth",
    ],
    [
      "a depth past the model's range",
      rect(`seating bottom stools 2 overhang 300 clear behind ${MODEL_RANGE_MM + 1}`),
      `\`clear behind\` needs a positive depth in mm, at most ${MODEL_RANGE_MM}`,
    ],
    ["an overhang as deep as the island", rect("seating bottom stools 2 overhang 1400"), "must be less than 1400 mm"],
    [
      "an overhang that cuts a side off",
      plan(`furniture island polygon ${ISLAND.ring} ${ISLAND.seat.replace("300", "350")}`),
      "must be less than 341.714 mm",
    ],
    [
      "stools that overlap",
      plan(`furniture island polygon ${ISLAND.ring} ${ISLAND.seat.replace("stools 2", "stools 4")}`),
      "4 stools need 1600 mm and this edge is 1329 mm long",
    ],
    [
      "another kind",
      plan("furniture dining_table at (0,0) size 2000x1400 seating bottom stools 2 overhang 300"),
      "Only an `island` takes `seating`",
    ],
    [
      "a side of an outline",
      plan(`furniture island polygon ${ISLAND.ring} seating bottom stools 2 overhang 300`),
      "An outline has no sides to name",
    ],
    [
      "an edge of a rectangle",
      rect("seating edge from (0,0) to (2000,0) stools 2 overhang 300"),
      "A rectangle's seated side is",
    ],
    [
      "an outline that turns inward",
      plan(
        "furniture island polygon (0,0) (2000,0) (2000,2000) (1000,2000) (1000,1000) (0,1000) seating edge from (0,0) to (2000,0) stools 2 overhang 300",
      ),
      "no corner turning inward",
    ],
    [
      "an island placed in a room",
      plan(
        "room id=k at (0,0) size 6000x6000\n  furniture island in k centered size 2000x1400 seating bottom stools 2 overhang 300",
      ),
      "needs an island placed `at (x,y) size WxH`",
    ],
  ])("%s", (_, src, says) => {
    const errors = refused(src);
    expect(errors.map((d) => d.code)).toEqual(["E_FURN_SEATING"]);
    expect(errors[0]!.message).toContain(says);
    expect(src.slice(errors[0]!.span!.start, errors[0]!.span!.end)).toMatch(/^(seating|stools) /);
  });

  it("takes a depth at the model's range and reports it finite", () => {
    const src = rect(`seating bottom stools 2 overhang 300 clear behind ${MODEL_RANGE_MM}`);
    expect(errorsOf(src)).toEqual([]);
    expect(row(src).seating![0]!.clear).toEqual({ declared: MODEL_RANGE_MM, measured: MODEL_RANGE_MM });
    expect(refused(rect(`seating bottom stools 2 overhang 300 clear behind 1${"0".repeat(300)}`))).toHaveLength(1);
  });

  it("says one stool in the singular, and an edge a hair short as short", () => {
    const one = (w: string) =>
      errorsOf(plan(`grid 0.1\n  furniture island at (0,0) size ${w}x900 seating bottom stools 1 overhang 100`));
    expect(one("399.7")).toEqual(["E_FURN_SEATING: 1 stool needs 400 mm and this edge is 399 mm long"]);
    expect(one("400")).toEqual([]);
  });

  it.each(["(0,0) (1000,0) (2000,0)", "(0,0) (2000,2000) (2000,0) (0,1500)"])(
    "an outline that is none, %s, is reported once",
    (ring) => {
      const src = plan(`furniture island polygon ${ring} seating edge from (0,0) to (2000,0) stools 2 overhang 300`);
      expect(
        compile(src)
          .diagnostics.filter((d) => d.severity === "error")
          .map((d) => d.code),
      ).toEqual(["E_FURN_POLYGON"]);
    },
  );

  it("takes the largest overhang and the closest stools that fit, and nothing past them", () => {
    expect(errorsOf(rect("seating bottom stools 5 overhang 1399"))).toEqual([]);
    expect(errorsOf(rect("seating bottom stools 2 overhang 0"))).toEqual([]);
    expect(
      errorsOf(plan("furniture island at (0,0) size 1999x1400 seating bottom stools 5 overhang 300")),
    ).toHaveLength(1);
  });

  it("offers a count that compiles", () => {
    for (const [size, n] of [
      ["2000x1400", 6],
      ["900x900", 3],
      ["500x900", 2],
    ] as const) {
      const src = plan(`furniture island at (0,0) size ${size} seating bottom stools ${n} overhang 300`);
      const fix = /Try `(stools \d+)`/.exec(refused(src)[0]!.hints![0]!)![1]!;
      expect(errorsOf(src.replace(`stools ${n}`, fix))).toEqual([]);
    }
    // Nothing fits on an edge shorter than one stool.
    const short = refused(plan("furniture island at (0,0) size 300x900 seating bottom stools 1 overhang 100"))[0]!;
    expect(short.hints).toEqual(["Choose a longer edge."]);
  });

  it("says what is missing where it is missing", () => {
    expect(errorsOf(rect("seating bottom stools 2"))).toEqual([expect.stringContaining('Expected "overhang"')]);
    expect(errorsOf(rect("seating botom stools 2 overhang 300"))).toEqual([expect.stringContaining("Expected `top`")]);
  });
});

suite("written back", () => {
  it.each(Object.entries(SEATED))("%s: formats once and for all, and draws the same", (_, src) => {
    const once = format(src);
    expect(format(once)).toBe(once);
    expect(once.match(/seating /g)).toHaveLength(src.match(/seating /g)!.length);
    expect(compile(once).svg).toBe(compile(src).svg);
  });

  it("keeps both clauses of a refused pair, so that one can be taken out", () => {
    const src = plan(
      "furniture island at (0,0) size 2000x1400 seating bottom stools 3 overhang 300 seating right stools 2 overhang 300",
    );
    expect(format(src).match(/seating /g)).toHaveLength(2);
  });

  it.each(Object.entries(SEATED).filter(([k]) => k !== "storeys"))("%s: goes through Plan JSON and back", (_, src) => {
    const { json } = planToJson(src);
    const text = JSON.stringify(json);
    const back = planFromJson(JSON.parse(text));
    expect(back.diagnostics).toEqual([]);
    expect(compile(back.source!).svg).toBe(compile(src).svg);
    expect(describePlan(back.source!).furniture).toEqual(describePlan(src).furniture);
    expect(lint(back.source!).map((d) => d.code)).toEqual(lint(src).map((d) => d.code));
  });

  it.each(["", "rotate 90", "mirror x", "rotate 270 mirror x"])("goes through Plan JSON in a `place … %s`", (turn) => {
    const src = plan(
      `component kit() {\n    furniture island id=isl at (0,0) size 2400x1000 seating bottom stools 3 overhang 300 clear behind 900\n    furniture island id=five polygon (4000,483) (4000,0) (6007,0) (6007,1422) (4940,1422) seating edge from (4940,1422) to (4000,483) stools 2 overhang 300\n  }\n  place kit() as a at (9000,9000) ${turn}`,
    );
    expect(compile(src).errors).toEqual([]);
    const { json } = planToJson(src);
    const back = planFromJson(JSON.parse(JSON.stringify(json)));
    expect(back.diagnostics).toEqual([]);
    expect(back.source!.match(/seating /g)).toHaveLength(2);
    expect(compile(back.source!).svg).toBe(compile(src).svg);
    expect(describePlan(back.source!).furniture).toEqual(describePlan(src).furniture);
  });

  it("checks a Plan JSON row before it prints one", () => {
    const base = (seating: unknown, polygon?: unknown) => ({
      version: 1,
      plan: "J",
      rooms: [],
      walls: [],
      openings: [],
      furniture: [
        { category: "island", ...(polygon ? { polygon } : { x: 0, y: 0, width: 2000, height: 1000 }), seating },
      ],
    });
    const good = { side: "bottom", stools: 3, overhang: 300, clear_behind: 900 };
    const ring = [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 2000, y: 1000 },
    ];
    const edge = { from: ring[0], to: ring[1], stools: 2, overhang: 300 };
    const paths = (json: unknown) =>
      planFromJson(json as never).diagnostics.map((d) => /\/furniture\/0(\S*?):? /.exec(d.message)?.[1]);
    expect(paths(base([good]))).toEqual([]);
    expect(paths(base([edge], ring))).toEqual([]);
    expect(paths(base([{ ...good, clear_behind: MODEL_RANGE_MM }]))).toEqual([]);
    for (const [seating, path, polygon] of [
      [good, "/seating"],
      [[good, good], "/seating"],
      [["bottom"], "/seating/0"],
      [[{ ...good, side: "bottom stools 9" }], "/seating/0/side"],
      [[{ ...good, stools: 2.5 }], "/seating/0/stools"],
      [[{ ...good, stools: "3" }], "/seating/0/stools"],
      [[{ ...good, overhang: -1 }], "/seating/0/overhang"],
      [[{ ...good, overhang: undefined }], "/seating/0/overhang"],
      [[{ ...good, clear_behind: 0 }], "/seating/0/clear_behind"],
      [[{ ...good, clear_behind: MODEL_RANGE_MM + 1 }], "/seating/0/clear_behind"],
      [[{ ...good, from: ring[0] }], "/seating/0/from"],
      [[{ ...edge, side: "top" }], "/seating/0/side", ring],
      [[{ ...edge, to: undefined }], "/seating/0/to", ring],
    ] as const)
      expect(paths(base(seating, polygon)), JSON.stringify(seating)).toContain(path);
  });

  it("is named by `impact` when a number in it changes, and not when the outline starts at another corner", () => {
    const src = SEATED.diagonal;
    const changed = (to: string) => impact(src, to).changed.map((c) => c.detail);
    expect(changed(src.replace("overhang 300", "overhang 250"))).toEqual([
      "seating stools 2 overhang 300 mm → stools 2 overhang 250 mm",
    ]);
    expect(changed(src.replace("from (940,1422) to (0,483)", "from (0,0) to (2007,0)"))).toEqual([
      "seated at another edge",
    ]);
    // An outline that starts at another corner is a change of the outline alone, whatever its edge's number is now.
    const turned = "(2007,0) (2007,1422) (940,1422) (0,483) (0,0)";
    const bare = plan(`furniture island id=kitchen_island polygon ${ISLAND.ring}`);
    expect(changed(src.replace(ISLAND.ring, turned))).toEqual(
      impact(bare, bare.replace(ISLAND.ring, turned)).changed.map((c) => c.detail),
    );
  });
});

suite("the drawing", () => {
  const nodes = (src: string): SceneNode[] => compile(src).scene!.nodes.filter((n) => n.layer === "furniture");
  const dashed = (src: string) => nodes(src).filter((n) => n.prim.t === "line" && n.lineType === "dashed");

  it("marks the cabinets' face with one dashed line, in place of the symbol's own, and draws round stools", () => {
    const src = plan("furniture island at (1500,1700) size 2000x1400 seating bottom stools 3 overhang 250");
    expect(dashed(src).map((n) => n.prim)).toEqual([{ t: "line", a: { x: 3500, y: 2850 }, b: { x: 1500, y: 2850 } }]);
    const top = dashed(src.replace("seating bottom", "seating top"));
    expect(top.map((n) => n.prim)).toEqual([{ t: "line", a: { x: 1500, y: 1950 }, b: { x: 3500, y: 1950 } }]);
    // The symbol keeps the rest of itself: all but its own overhang line, the one straight line across the whole top.
    const all = nodes(src.replace(/seating.*/, ""));
    const rest = all.filter((n) => !(n.prim.t === "line" && Math.abs(n.prim.b.x - n.prim.a.x) > 1500));
    expect(all.length - rest.length).toBe(1);
    expect(nodes(src).slice(0, rest.length)).toEqual(rest);
    const discs = nodes(src).slice(rest.length + 1);
    expect(discs.map((n) => n.prim.t)).toEqual(Array(6).fill("circle"));
  });

  it("draws no cabinet line with no overhang, and grows the page by the stools", () => {
    const src = SEATED.diagonal;
    expect(dashed(src)).toHaveLength(1);
    expect(dashed(src.replace("overhang 300", "overhang 0"))).toHaveLength(0);
    const box = compile(src).scene!;
    expect(JSON.stringify(box)).not.toBe(JSON.stringify(compile(src.replace(/\n\s*seating.*/, "")).scene));
  });

  it("counts every mark it draws, and every coordinate, against the limits", () => {
    for (const src of Object.values(SEATED)) expect(compile(src).errors).toEqual([]);
    // The stools past the modelling range are refused as the island itself would be.
    const far = (y: number) => plan(`furniture island at (0,${y}) size 2000x1000 seating bottom stools 2 overhang 300`);
    expect(errorsOf(far(33_554_432 - 1400))).toEqual([]);
    expect(errorsOf(far(33_554_432 - 1399)).join()).toContain("E_OUT_OF_RANGE");
  });
});
