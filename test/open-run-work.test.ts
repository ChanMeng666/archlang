/** What measuring a walk past demolished walls costs, in counts (card RM9.543; `src/analyze/open-run-widths.ts`). */

import { describe, expect, it, vi } from "vitest";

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

const { compile, describe: describePlan, lint, repair } = await import("../src/index.js");

const errors = (src: string) => describePlan(src).diagnostics.filter((d) => d.severity === "error");
const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
let nth = 0;
/** What `run` costs on a text no call has read yet: a storey's cells are kept with its resolved plan. */
const counted = (src: string, run: (src: string) => unknown) => {
  count.searches = 0;
  count.bands = 0;
  run(`${src}\n# ${nth++}`);
  return { ...count };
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
  });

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
    expect(b.bands).toBe(1);
  });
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
    const src = diagonal(4);
    expect(errors(src)).toEqual([]);
    const runs = describePlan(src).access.edges.filter((e) => !e.exterior).length;
    expect(runs).toBe(5);
    expect(counted(src, (t) => lint(t)).bands).toBe(runs);
    expect(narrow(src).map((d) => d.message)).toEqual([expect.stringContaining("500 mm between the walls that stay")]);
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
  }, 30_000);

  it("are not read again for each place `repair` tries", () => {
    const src = row(3, gap, MOUTH).replace(
      "  door id=front",
      "  furniture id=s1 sofa at (3000,2500) size 1800x800\n  furniture id=s2 sofa at (3400,2700) size 1800x800\n  door id=front",
    );
    expect(errors(src)).toEqual([]);
    const { bands, searches } = counted(src, (t) => repair(t));
    expect(searches).toBeGreaterThan(2);
    expect(bands % 3).toBe(0);
    expect(bands).toBeLessThan(3 * searches);
  });
});
