/**
 * `describe --facts stairs` (borrow plan BW13, issue #1106): each stair's drawn treads and risers,
 * per flight and per landing, a winder's going on the walking line, and the riser on the storey
 * height where the plan authors heights.
 *
 * - **One source.** Every count is the function the drawing and `W_STAIR_RISER_TOO_HIGH` count
 *   with (`drawnTreads`, `landingRisers`, `drawnRisers`, `src/lint/stair-facts.ts`). The evidence
 *   is the expected numbers below, derived by hand from each flight's run (one tread per 280 mm,
 *   rounded, at least two), and the rule's own message on a stair it flags; comparing the fact
 *   with those functions only guards the wiring, since the fact calls them. No test holds these
 *   counts to `W_STAIR_TOO_STEEP`, which judges a run by rule and never counts treads.
 * - **The byte-identity law.** Without the fact, nothing moves: over every example, the
 *   block-stair winder law's rows and the `haus_winders` fixture, the SHA-256 of every storey's
 *   SVG, `describe()` and `lint()` with the fact asked for and its keys stripped is the digest
 *   of the default (`allStoreysDigestWith`).
 * - **Real stairs**: a straight flight (`examples/two-storey.arch`), an L with a level landing
 *   (`examples/turning-stair.arch`), a U, winders, and the measured house from `archlang-section`
 *   (`test/stair-facts-fixtures/haus_winders.arch`, MIT, credited in its header).
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, type SceneSummary } from "../src/index.js";
import type { RStair } from "../src/ir.js";
import { drawnRisers, drawnTreads, landingRisers } from "../src/lint/stair-facts.js";
import { allStoreysDigestWith, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { winderLawRows } from "./helpers/block-stair-winders-law.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { planOf, U_STAIR } from "./tables/block-stair-plans.js";

const HAUS = "test/stair-facts-fixtures/haus_winders.arch";
const hausSrc = (): string => readFileSync(join(ROOT, HAUS), "utf8");

const stairsOf = (src: string, opts: Parameters<typeof describe>[1] = {}): SceneSummary =>
  describe(src, { ...opts, facts: ["stairs"] });

/** The resolved stair `id` of a single-storey plan. */
const resolvedStair = (src: string, id = "s"): RStair =>
  resolvePlan(src).ir!.elements.find((e): e is RStair => e.kind === "stair" && e.id === id)!;

/** `examples`' L (as `test/lint-stair-riser-too-high.test.ts` writes it): flights `f1` and `f2`
 *  long round a 1000 × 1000 landing, on a `height` storey; `landing` adds a clause to it. */
const lStair = (f1: number, f2: number, height: number | null, landing = ""): string => `plan "L" {
  units mm
${height === null ? "" : `  height ${height}\n`}  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
  door at (3000,6000) width 900 wall shell
  stair id=s dir up width 1000 {
    flight at (1500,1100) size 1000x${f1}
    landing at (1500,100) size 1000x1000${landing}
    flight at (${1500 - f2},100) size ${f2}x1000
  }
}`;

suite("continuous floor at a stair landing", () => {
  it.each([
    "circle at (4000,4000) radius 3000",
    "polygon (1000,1000) (7000,1000) (7000,4000) arc (1000,4000) radius 3000 cw",
  ])("reads the true curve of room %s, including a shortfall of one millimetre", (shape) => {
    // The farther side of the band is x=5326. The circle ends there at
    // y=4000 + sqrt(3000² - 1326²) = 6691.045... mm.
    for (const [y, clear] of [
      [3690, 1000],
      [3691, 1000],
      [3692, 999],
    ] as const) {
      const src = `plan "Round" {
  room ${shape}
  stair at (4576,${y}) size 1000x2000 dir up
}`;
      const d = describe(src, { facts: ["clearances"] });
      expect(d.ok).toBe(true);
      expect(d.clearances!.stairs![0]!.landings[0]!.clear_mm).toBe(clear);
      const ds = lint(src).filter((d) => d.code === "W_STAIR_NO_LANDING");
      expect(ds.map((d) => d.message)).toEqual(clear === 1000 ? [] : [expect.stringContaining("1 mm short")]);
    }
  });

  it("finds the first gap between the curve and a deck inside the band", () => {
    // The deck covers x >= 5500. Where it meets the circle the floor reaches
    // y = 4000 + sqrt(3000² - 1500²) = 6598.076... mm, 998 mm from the step.
    const src = `plan "Round" {
  room circle at (4000,4000) radius 3000
  stair at (5050,3600) size 1000x2000 dir up
  outdoor deck at (5500,5600) size 1500x1400
}`;
    const clear = (plan: string) =>
      describe(plan, { facts: ["clearances"] }).clearances!.stairs![0]!.landings[0]!.clear_mm;
    expect(clear(src)).toBe(998);
    expect(clear(src.replace("5500", "5490"))).toBe(1000);
  });

  it("stops at the split between two circular floors", () => {
    const src = `plan "Pair" {
  room circle at (2200,4000) radius 3000
  room circle at (5800,4000) radius 3000
  stair at (3500,3600) size 1000x2000 dir up
}`;
    // Both circles meet at x=4000, y=4000 + sqrt(3000² - 1800²) = 6400.
    expect(describe(src, { facts: ["clearances"] }).clearances!.stairs![0]!.landings[0]!.clear_mm).toBe(800);
  });

  it.each([400, 500, 600, 999, 1000])("measures %i mm from either end of the flight", (depth) => {
    for (const dir of ["up", "down"]) {
      const up = dir === "up";
      const src = `plan "Floor" {
  room at (0,${up ? 0 : 1000 - depth}) size 4000x${(up ? 4000 : 3000) + depth} label "厅"
  stair at (1000,1000) size 1000x3000 dir ${dir}
}`;
      const d = describe(src, { facts: ["clearances"] });
      expect(d.ok).toBe(true);
      expect(d.clearances!.stairs![0]!.landings).toEqual([
        { end: up ? "foot" : "head", need_mm: 1000, clear_mm: depth, by: depth < 1000 ? { kind: "no-floor" } : null },
      ]);
      const messages = lint(src)
        .filter((x) => x.code === "W_STAIR_NO_LANDING")
        .map((x) => x.message);
      expect(messages).toEqual(
        depth === 1000
          ? []
          : [
              expect.stringContaining(
                `the floor ends ${depth} mm past the ${up ? "bottom" : "top"} step, where a landing as long as the flight is wide needs 1000 mm (${1000 - depth} mm short)`,
              ),
            ],
      );
    }
  });
});

suite("describe --facts stairs: real stairs", () => {
  it("a straight flight: examples/two-storey, the riser on the storey it climbs from only", () => {
    const s = stairsOf(EXAMPLE_FILES["two-storey.arch"]!, { world: EXAMPLES_WORLD });
    // A 3250 mm flight: 3250 / 280 = 11.6, so 12 treads, 13 risers up the 2700 mm storey.
    const up = { id: "stair", dir: "up", treads: 12, risers: 13, riser_mm: 207.692 };
    expect(s.levels!.map((l) => l.stairs)).toEqual([
      [{ ...up, flights: [{ treads: 12, risers: 13 }], landings: [] }],
      // The stop coming down is the same flight from above: its counts, no riser of its own.
      [{ id: "stair", dir: "down", treads: 12, risers: 13, flights: [{ treads: 12, risers: 13 }], landings: [] }],
    ]);
    // The top-level facts are the lowest storey's, as every top-level fact is.
    expect(s.stairs).toEqual(s.levels![0]!.stairs);
    expect(s.heights?.storey_height).toBe(2700);
  });

  it("an L with a level landing: examples/turning-stair", () => {
    const s = stairsOf(EXAMPLE_FILES["turning-stair.arch"]!, { world: EXAMPLES_WORLD });
    // Flights of 1540 and 1530 mm along their runs: 5.5 rounds to 6 treads, 5.46 to 5. 7 + 6
    // risers, none across the level landing: 13 up the 2750 mm storey.
    expect(s.stairs).toEqual([
      {
        id: "s",
        dir: "up",
        treads: 11,
        risers: 13,
        riser_mm: 211.538,
        flights: [
          { treads: 6, risers: 7 },
          { treads: 5, risers: 6 },
        ],
        // On the landing after the 7 risers of the first flight: 7 × 2750 / 13.
        landings: [{ risers: 0, after_riser: 7, level_mm: 1480.769 }],
      },
    ]);
  });

  it("a U: two 2000 mm flights round a half-turn landing", () => {
    // 2000 / 280 = 7.1: 7 treads and 8 risers a flight, 16 up the 2750 mm storey.
    const src = planOf(U_STAIR, "up", "  height 2750\n");
    expect(stairsOf(src).stairs).toEqual([
      {
        id: "s",
        dir: "up",
        treads: 14,
        risers: 16,
        riser_mm: 171.875,
        flights: [
          { treads: 7, risers: 8 },
          { treads: 7, risers: 8 },
        ],
        // The half landing after riser 8 of 16: half the storey, 1375.
        landings: [{ risers: 0, after_riser: 8, level_mm: 1375 }],
      },
    ]);
  });

  it("winders: the lines across the landing are risers, each winder an equal share of the walking line", () => {
    // 1100 and 880 mm flights draw 4 + 3 treads; `winders 4` draws 3 lines: 5 + 4 + 3 = 12 risers up
    // 2750 mm. The walking line is the quarter arc of radius 500 round the inner corner, 785.398 mm,
    // so each of the 4 winders takes 196.35 mm of it.
    const src = lStair(1100, 880, 2750, " winders 4");
    expect(stairsOf(src).stairs).toEqual([
      {
        id: "s",
        dir: "up",
        treads: 7,
        risers: 12,
        riser_mm: 229.167,
        flights: [
          { treads: 4, risers: 5 },
          { treads: 3, risers: 4 },
        ],
        // Its first winder after the 5 risers of the first flight: 5 × 2750 / 12.
        landings: [{ winders: 4, risers: 3, walking_line_going_mm: 196.35, after_riser: 5, level_mm: 1145.833 }],
      },
    ]);
    // 5 + 4 + 4 = 13 risers: the first winder at 5 × 2750 / 13.
    expect(stairsOf(lStair(1100, 880, 2750, " winders 5")).stairs![0]!.landings).toEqual([
      { winders: 5, risers: 4, walking_line_going_mm: 157.08, after_riser: 5, level_mm: 1057.692 },
    ]);
  });

  it("gerontec's house: every storey's winder stair, each riser on that storey's own height but the top one's", () => {
    const s = stairsOf(hausSrc());
    expect(s.ok).toBe(true);
    // A 2700 mm and a 560 mm flight: 9.6 → 10 and 2.0 → 2 treads; `winders 4` on a 1000 mm stair.
    // 11 + 3 + 3 = 17 risers; the storeys are 2190 + 320 and 2340 + 320 mm floor to floor.
    // The first winder after the 11 risers of the long flight, from each storey's floor: storeys at
    // 0, 2510 and 5170.
    const counts = {
      id: "tr",
      dir: "up",
      treads: 12,
      risers: 17,
      flights: [
        { treads: 10, risers: 11 },
        { treads: 2, risers: 3 },
      ],
    };
    const landing = { winders: 4, risers: 3, walking_line_going_mm: 196.35, after_riser: 11 };
    const tr = (riser_mm: number, level_mm: number) => [{ ...counts, riser_mm, landings: [{ ...landing, level_mm }] }];
    expect(s.levels!.map((l) => [l.level, l.heights?.storey_height, l.stairs])).toEqual([
      [-1, 2510, tr(147.647, 1624.118)],
      [0, 2660, tr(156.471, 4231.176)],
      // One component draws the stair `dir up` on all three storeys, and nothing stands above the top one: no climb
      // starts there, so it has no riser and its landing no level (RM9.568). It was read as climbing 2660 mm to a
      // storey that is not drawn.
      [
        1,
        2660,
        [{ ...counts, riser_omitted: "no-stop-above", landings: [{ ...landing, level_omitted: "no-stop-above" }] }],
      ],
    ]);
  });

  it("any authored height enables the default storey rise", () => {
    const bare = lStair(1000, 1400, null);
    // Five and six risers. The landing is 5 × 3000 / 11, even without a storey height.
    for (const src of [
      bare.replace("thickness 200", "thickness 200 height 2300"),
      bare.replace("width 900", "width 900 head 2050"),
      bare.replace("  stair id=s", "  window at (1200,0) width 800 sill 900 wall shell\n  stair id=s"),
    ]) {
      const summary = stairsOf(src);
      expect(summary.heights?.storey_height).toBe(3000);
      expect(summary.stairs![0]!.landings).toEqual([{ risers: 0, after_riser: 5, level_mm: 1363.636 }]);
    }
  });

  it("a lowest-storey down stop counts unequal flights in climbing order even without a lower level", () => {
    const [down] = stairsOf(lStair(1000, 1400, null).replace("dir up", "dir down")).stairs!;
    expect(down!.flights).toEqual([
      { treads: 4, risers: 5 },
      { treads: 5, risers: 6 },
    ]);
    expect(down!.landings).toEqual([{ risers: 0, after_riser: 5, level_omitted: "dir-down" }]);
  });

  it("no authored height, no riser: the counts stand alone", () => {
    const [st] = stairsOf(lStair(1100, 880, null, " winders 4")).stairs!;
    expect(st).not.toHaveProperty("riser_mm");
    expect([st!.treads, st!.risers]).toEqual([7, 12]);
    // The riser a landing comes after is a count of the drawing; its level needs a height.
    expect(st!.landings).toEqual([
      { winders: 4, risers: 3, walking_line_going_mm: 196.35, after_riser: 5, level_omitted: "no-height" },
    ]);
  });

  /** Issue #2261's stair: two 1560 mm flights round a half landing, up a 2350 mm basement to the
   *  ground floor, which comes down it as a `dir down` stop. `head` is written before the levels. */
  const entrance = (head = ""): string => {
    const storey = (dir: string, extra: string) => `
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
    door at (4500,6000) width 900 wall shell
    stair id=st6 dir ${dir} width 1000 {
      flight at (1000,2000) size 1000x1560
      landing at (1000,300) size 2260x1700
      flight at (2260,2000) size 1000x1560
    }${extra}`;
    return `plan "Entrance" {
  units mm
${head}  level -1 "Basement" height 2350 {${storey("up", "")}
  }
  level 0 "Ground floor" height 2700 {${storey("down", "\n    void id=well at (1000,300) size 2260x3260")}
  }
}`;
  };

  it("issue #2261's stair: two 1560 mm flights put the landing after riser 7 of 14, at 1175", () => {
    // 1560 / 280 = 5.6: 6 treads and 7 risers a flight, 14 up the 2350 mm storey; the landing after
    // riser 7 is at 7 × 2350 / 14 = 1175 above the basement floor, the lowest floor and so ±0.
    const s = stairsOf(entrance());
    expect(s.ok).toBe(true);
    const [up] = s.levels![0]!.stairs!;
    expect([up!.dir, up!.risers, up!.riser_mm]).toEqual(["up", 14, 167.857]);
    expect(up!.landings).toEqual([{ risers: 0, after_riser: 7, level_mm: 1175 }]);
    // With the datum on the storey above, the basement floor is −2350, and the landing −1175.
    const d = stairsOf(entrance("  datum level 0\n"));
    expect(d.levels![0]!.stairs![0]!.landings).toEqual([{ risers: 0, after_riser: 7, level_mm: -1175 }]);
  });

  it("a `dir down` stop: the same count from the floor below, its level reported where the stair climbs", () => {
    const [down] = stairsOf(entrance()).levels![1]!.stairs!;
    expect(down!.dir).toBe("down");
    expect(down).not.toHaveProperty("riser_mm");
    expect(down!.landings).toEqual([{ risers: 0, after_riser: 7, level_omitted: "dir-down" }]);
  });

  it("two landings, the first with winders: the count carries on across its winders", () => {
    // 1800 / 280 = 6.4: each flight 6 treads and 7 risers; `winders 4` draws 3 risers across the
    // first landing, the second is level: 7 + 3 + 7 + 7 = 24 risers up 2750 mm. The first winder
    // after riser 7; the second landing after 7 + 3 + 7 = 17.
    const src = `plan "Three" {
  units mm
  height 2750
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
  door at (4500,6000) width 900 wall shell
  stair id=s dir up width 900 {
    flight at (100,2100) size 900x1800
    landing at (100,1200) size 900x900 winders 4
    flight at (1000,1200) size 1800x900
    landing at (2800,1200) size 900x900
    flight at (2800,2100) size 900x1800
  }
}`;
    const [st] = stairsOf(src).stairs!;
    expect([st!.risers, st!.flights.map((f) => f.risers)]).toEqual([24, [7, 7, 7]]);
    expect(st!.landings).toEqual([
      { winders: 4, risers: 3, walking_line_going_mm: 176.715, after_riser: 7, level_mm: 802.083 },
      { risers: 0, after_riser: 17, level_mm: 1947.917 },
    ]);
  });

  it("a stair that ends on winders: no flight after them, the last winder's riser onto the floor above", () => {
    // 2000 / 280 = 7.1: 7 treads and 8 risers, then 4 winders with 4 risers, the last off them:
    // 12 up 2750 mm. The first winder after riser 8, at 8 × 2750 / 12.
    const src = `plan "End" {
  units mm
  height 2750
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
  door at (4500,6000) width 900 wall shell
  stair id=s dir up width 1000 {
    flight at (1000,2000) size 1000x2000
    landing at (1000,1000) size 1000x1000 winders 4 turn right
  }
}`;
    const [st] = stairsOf(src).stairs!;
    expect([st!.risers, st!.flights.map((f) => f.risers)]).toEqual([12, [8]]);
    expect(st!.landings).toEqual([
      { winders: 4, risers: 4, walking_line_going_mm: 196.35, after_riser: 8, level_mm: 1833.333 },
    ]);
  });

  it("a storey with no stair reports an empty list", () => {
    expect(stairsOf(EXAMPLE_FILES["studio.arch"]!).stairs).toEqual([]);
  });
});

suite("describe --facts stairs: one source with the drawing's count and W_STAIR_RISER_TOO_HIGH", () => {
  const PLANS: [string, string][] = [
    ["L, level landing", lStair(1100, 880, 2750)],
    ["L, winders 4", lStair(1100, 880, 2750, " winders 4")],
    ["L, winders 5", lStair(1100, 880, 2750, " winders 5")],
    ["U", planOf(U_STAIR, "up", "  height 2750\n")],
  ];

  it.each(PLANS)("%s: the facts are wired to the functions the rule counts with", (_name, src) => {
    const v = resolvedStair(src);
    const [st] = stairsOf(src).stairs!;
    expect(st!.flights.map((f) => f.treads)).toEqual(drawnTreads(v));
    expect(st!.landings.map((l) => l.risers)).toEqual(landingRisers(v));
    expect(st!.risers).toBe(drawnRisers(v));
  });

  it("where the rule fires, its message quotes the same treads, risers and riser", () => {
    // From test/lint-stair-riser-too-high.test.ts (PR #736, M1): 12 risers of about 229 mm.
    const src = lStair(1100, 880, 2750, " winders 4");
    const d = lint(src).find((x) => x.code === "W_STAIR_RISER_TOO_HIGH")!;
    const [st] = stairsOf(src).stairs!;
    expect(d.message).toContain(`draws ${st!.flights.map((f) => f.treads).join(" + ")} treads`);
    expect(d.message).toContain(`on ${st!.risers} risers`);
    expect(d.message).toContain(`of about ${Math.round(st!.riser_mm!)} mm`);
  });
});

suite("describe --facts stairs: the byte-identity law", () => {
  /** `describe()` asked for the fact, with its keys stripped again, at the top and per storey. */
  const strippedDescribe: typeof describe = (src, opts = {}) => {
    const s = describe(src, { ...opts, facts: ["stairs"] });
    const { stairs: _top, ...rest } = s;
    return {
      ...rest,
      ...(rest.levels ? { levels: rest.levels.map(({ stairs: _l, ...l }) => l) } : {}),
    } as SceneSummary;
  };
  const DEFAULT: CompilerApi = { compile, describe, lint };
  const ASKED: CompilerApi = { compile, describe: strippedDescribe, lint };

  const rows: [string, string, boolean][] = [
    ...Object.keys(EXAMPLE_FILES).map((rel): [string, string, boolean] => [rel, EXAMPLE_FILES[rel]!, true]),
    ...winderLawRows(ROOT).map(([name, src]): [string, string, boolean] => [name, src, false]),
    [HAUS, hausSrc(), false],
  ];

  it.each(rows)(
    "%s: asking for the fact only adds its keys",
    (_name, src, inExamples) => {
      const opts = inExamples ? { world: EXAMPLES_WORLD } : {};
      expect(allStoreysDigestWith(ASKED, src, opts)).toBe(allStoreysDigestWith(DEFAULT, src, opts));
    },
    30_000,
  );
});
