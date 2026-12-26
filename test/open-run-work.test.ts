/** What measuring a walk past demolished walls costs, in counts (card RM9.543; `src/analyze/open-run-widths.ts`). */

import { describe, expect, it, vi } from "vitest";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/** Calls from outside `nav-grid.ts`: whole-grid searches, and the runs whose cells are read. */
const count = { searches: 0, bands: 0 };
vi.mock("../src/analyze/nav-grid.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/nav-grid.js")>();
  return {
    ...real,
    widestBottleneck: (...args: Parameters<typeof real.widestBottleneck>) => {
      count.searches++;
      return real.widestBottleneck(...args);
    },
    rasteriseWallSegments: (...args: Parameters<typeof real.rasteriseWallSegments>) => {
      count.bands += args[1].length;
      return real.rasteriseWallSegments(...args);
    },
  };
});

/** The grids that asked to be held, and the lists of runs they were given: one list a storey of a resolved plan. */
const held = { grids: 0, lists: new Set<unknown>() };
vi.mock("../src/analyze/open-run-widths.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/open-run-widths.js")>();
  return {
    ...real,
    runHold: (...args: Parameters<typeof real.runHold>) => {
      held.grids++;
      held.lists.add(args[3]);
      return real.runHold(...args);
    },
  };
});

const { compile, lintWithCoverage, describe: describePlan, lint, repair } = await import("../src/index.js");

const errors = (src: string) => describePlan(src).diagnostics.filter((d) => d.severity === "error");
const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
let nth = 0;
/** What `run` costs on a text no call has read yet: a storey's cells are kept with its resolved plan. */
const counted = (src: string, run: (src: string) => unknown) => {
  count.searches = 0;
  count.bands = 0;
  held.grids = 0;
  held.lists.clear();
  run(`${src}\n# ${nth++}`);
  return { ...count, grids: held.grids, lists: held.lists.size };
};

/** `n` rooms off one hall, each through `way`, given its number and its left edge; `past` is written across the hall's start. */
const row = (n: number, way: (i: number, x: number) => string, past = "") => `plan "R" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (${2000 * n + 2000},0) (${2000 * n + 2000},4000) (0,4000) close }
  room id=lobby at (0,0) size 2000x4000 uses hall
  room id=hall at (2000,2000) size ${2000 * n}x2000 uses hall
  ${past}
${Array.from({ length: n }, (_, i) => {
  const x = 2000 + 2000 * i;
  return `  room id=r${i} at (${x},0) size 2000x2000 uses storage
  wall partition thickness 100 { (${x},0) (${x},2000) }
  ${way(i, x)}`;
}).join("\n")}
  door id=front at (0,3000) width 1000
}`;
const OPEN = "opening id=mouth at (2000,3000) width 1200";
const MOUTH = `wall id=m partition thickness 100 { (2000,2000) (2000,4000) }\n  ${OPEN}`;
/** A stretch that came out, 650 mm between the two that stay. */
const gap = (i: number, x: number) => `wall partition thickness 100 { (${x},2000) (${x + 675},2000) }
  wall id=o${i} partition thickness 100 status demolish { (${x + 675},2000) (${x + 1325},2000) }
  wall partition thickness 100 { (${x + 1325},2000) (${x + 2000},2000) }`;
const door = (i: number, x: number) => `wall id=w${i} partition thickness 100 { (${x},2000) (${x + 2000},2000) }
  door id=d${i} at (${x + 1000},2000) width 600`;

describe("rooms that are each behind a narrow gap a demolished wall left", () => {
  it("take the same searches however many they are, and each is still named", () => {
    const [few, many] = [row(4, gap, MOUTH), row(24, gap, MOUTH)];
    expect([...errors(few), ...errors(many)]).toEqual([]);
    expect(narrow(many)).toHaveLength(24);
    for (const d of narrow(many)) expect(d.message).toContain("650 mm between the walls that stay");
    const [a, b] = [counted(few, (t) => lint(t)), counted(many, (t) => lint(t))];
    expect(b.searches).toBe(a.searches);
    // One search for the model and one for the way around: no door is a candidate, so nothing is measured again.
    expect(b.searches).toBe(2);
    expect(counted(many, (t) => describePlan(t)).searches).toBe(2);
  }, 60_000);

  it("nor do rooms each behind a narrow door of its own, past one such gap", () => {
    // Every room avoids a different set of doors here.
    const cut = `wall partition thickness 100 { (2000,2000) (2000,2700) }
  wall id=old partition thickness 100 status demolish { (2000,2700) (2000,3350) }
  wall partition thickness 100 { (2000,3350) (2000,4000) }`;
    const [few, many] = [row(4, door, cut), row(24, door, cut)];
    expect([...errors(few), ...errors(many)]).toEqual([]);
    const [a, b] = [counted(few, (t) => lint(t)), counted(many, (t) => lint(t))];
    expect(b.searches).toBe(a.searches);
    expect(b.searches).toBeLessThanOrEqual(6);
    // No door clears a room behind that gap, and the first readings show it: no second model is built.
    expect(b.grids).toBe(1);
    expect(b.bands).toBe(1);
  });

  it("past a gap wide enough, every narrow door is still proved and named", () => {
    const cut = `wall partition thickness 100 { (2000,2000) (2000,2500) }
  wall id=old partition thickness 100 status demolish { (2000,2500) (2000,3400) }
  wall partition thickness 100 { (2000,3400) (2000,4000) }`;
    const src = row(6, door, cut);
    expect(errors(src)).toEqual([]);
    const hints = narrow(src).map((d) => d.hints!.join(" "));
    expect(hints).toHaveLength(6);
    for (let i = 0; i < 6; i++) expect(hints.join("\n")).toContain(`Widen door "d${i}" to \`width 760\``);
    const wide = src.replaceAll("width 600", "width 760");
    expect(narrow(wide)).toEqual([]);
  });

  /** `n` bedrooms along two sides of a hall of 50 m by 50 m, each behind a gap; the first is a bath. */
  const flats = (n: number, back = false) => {
    const rooms = Array.from({ length: n }, (_, i) => {
      const [x, y, edge] = i % 2 === 0 ? [700 * i, 0, 2000] : [700 * (i - 1), 48000, 48000];
      return `  room id=r${i} at (${x},${y}) size 1400x2000 uses ${i === 0 ? "bath" : "bedroom"}
  wall partition thickness 20 { (${x + 1400},${y}) (${x + 1400},${y + 2000}) }
  wall partition thickness 100 { (${x},${edge}) (${x + 375},${edge}) }
  wall partition thickness 100 status demolish { (${x + 375},${edge}) (${x + 1025},${edge}) }
  wall partition thickness 100 { (${x + 1025},${edge}) (${x + 1400},${edge}) }`;
    });
    return `plan "F" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (50000,0) (50000,50000) (0,50000) close }
  room id=hall at (0,2000) size 50000x46000 uses hall
${(back ? rooms.reverse() : rooms).join("\n")}
  door id=front at (0,30000) width 1000
}`;
  };

  it("key routes past the gaps are all searched or, past the limit, none, and the result says so", async () => {
    // 58 s under coverage on the nightly runner (2026-12-25), so it returns to the event loop between plans.
    await settleWorkerRpc();
    const some = flats(6);
    expect(errors(some)).toEqual([]);
    // From the entrance, one search and one more; five routes, one and one more each.
    expect(counted(some, (t) => describePlan(t)).searches).toBe(2 + 2 * 5);
    expect(describePlan(some).circulation).not.toHaveProperty("ways_around_omitted");
    for (const many of [flats(70), flats(70, true)]) {
      await yieldToEventLoop();
      let read: ReturnType<typeof describePlan> | undefined;
      expect(
        counted(many, (t) => {
          read = describePlan(t);
        }).searches,
      ).toBe(2 + 69);
      const { circulation, diagnostics } = read!;
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(circulation?.ways_around_omitted).toBe("budget");
      expect(new Set(circulation?.routes.map((r) => r.bottleneckClearWidthMm))).toEqual(new Set([650]));
    }
  }, 120_000);
});

describe("the cells the gaps stand on", () => {
  /** Two triangles parted by `lines` walls that came out, side by side along the diagonal, and a third room behind 500 mm. */
  const diagonal = (lines: number) => `plan "D" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (52000,0) (52000,50000) (0,50000) close }
  room id=a polygon (0,0) (50000,0) (50000,50000) uses hall
  room id=b polygon (0,0) (50000,50000) (0,50000) uses office
  room id=c at (50000,0) size 2000x50000 uses office
${Array.from({ length: lines }, (_, i) => {
  const d = (i - lines / 2) * 1.5;
  return `  wall partition thickness 100 status demolish { (${1000 + d},${1000 - d}) (${49000 + d},${49000 - d}) }`;
}).join("\n")}
  wall partition thickness 100 { (50000,0) (50000,20000) }
  wall id=last partition thickness 100 status demolish { (50000,20000) (50000,20500) }
  wall partition thickness 100 { (50000,20500) (50000,50000) }
  door id=front at (30000,0) width 1000
}`;

  it("are read once for a storey, by every model of it", () => {
    // A narrow door in the last room makes `lint` build a second model, with the door widened.
    const src = diagonal(4)
      .replace(
        "  door id=front",
        `  room id=d at (52000,0) size 2000x50000 uses office
  wall id=e partition thickness 100 { (52000,0) (52000,50000) }
  door id=narrow at (30000,0) width 600
  door id=front`,
      )
      .replace("(52000,0) (52000,50000) (0,50000) close", "(54000,0) (54000,50000) (0,50000) close")
      .replace("door id=front at (30000,0)", "door id=front at (20000,0)")
      .replace("(50000,20000) (50000,20500) }", "(50000,20000) (50000,20800) }")
      .replace("(50000,20500) (50000,50000)", "(50000,20800) (50000,50000)")
      .replace("door id=narrow at (30000,0)", "door id=narrow on e at 50%");
    expect(errors(src)).toEqual([]);
    const work = counted(src, (t) => lint(t));
    expect(work.grids).toBe(2);
    expect(work.bands).toBe(5);
    expect(narrow(src).map((d) => d.hints![0])).toEqual([expect.stringContaining('Widen door "narrow"')]);
  }, 30_000);

  it("are counted first, and not read past the most a storey may take: the gap's own width stands", () => {
    // 48 m by 48 m of box for each: forty of them are 9.2 million cells.
    const src = diagonal(40);
    expect(errors(src)).toEqual([]);
    expect(counted(src, (t) => lint(t)).bands).toBe(0);
    expect(counted(src, (t) => compile(t, { overlays: ["circulation"] })).bands).toBe(0);
    const c = describePlan(src).circulation?.rooms.find((r) => r.roomId === "c");
    expect(c?.bottleneckClearWidthMm).toBe(500);
    expect(narrow(src)).toHaveLength(1);
    // The result says that a wider way around was not looked for; below the most, it says nothing.
    expect(describePlan(src).circulation?.ways_around_omitted).toBe("budget");
    const said = (s: string) => JSON.stringify(lintWithCoverage(s).coverage).split("way-around-budget").length - 1;
    expect(said(src)).toBe(1);
    expect(describePlan(diagonal(4)).circulation).not.toHaveProperty("ways_around_omitted");
    expect(said(diagonal(4))).toBe(0);
  }, 30_000);

  it("are not read again for each place `repair` tries", () => {
    const src = row(3, gap, MOUTH).replace(
      "  door id=front",
      "  furniture id=s1 sofa at (3000,2500) size 1800x800\n  furniture id=s2 sofa at (3400,2700) size 1800x800\n  door id=front",
    );
    expect(errors(src)).toEqual([]);
    const { bands, grids, lists } = counted(src, (t) => repair(t));
    // Each round of `repair` resolves the plan afresh: three gaps a round, however many places it tries.
    expect(grids).toBeGreaterThan(lists);
    expect(bands).toBe(3 * lists);
  });
});
