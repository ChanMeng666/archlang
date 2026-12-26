/**
 * `W_EXTERIOR_RING_OPEN` names the gaps that are there (card RM9.615, `src/lint/gap-places.ts`): one warning a gap,
 * between ends that stand at it. The oracle builds random shells from walled and unwalled units, so it knows each gap
 * without asking the compiler (`test/helpers/ring-gaps-oracle.ts`). Pairing the ends by nearness alone, as
 * before the card, fails the first law on 1,619 warnings of 4,000 draws.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, lint, lintWithCoverage } from "../src/index.js";
import { makeVirtualWorld } from "../src/world.js";
import { key, openShellPlan } from "./helpers/ring-gaps-oracle.js";
import { atticOf, cornerTerrace, gable } from "./tables/ring-by-roof-plans.js";

const CODE = "W_EXTERIOR_RING_OPEN";
type P = [number, number];

const said = (src: string, opts = {}) => lint(src, opts).filter((d) => d.code === CODE);
/** The one or two points a warning names. */
function named(message: string): P[] {
  const line = /apart on the line ([xy]) (-?\d+), [xy] (-?\d+)–(-?\d+),/.exec(message);
  if (line) {
    const [at, lo, hi] = line.slice(2).map(Number) as [number, number, number];
    return line[1] === "x"
      ? [
          [at, lo],
          [at, hi],
        ]
      : [
          [lo, at],
          [hi, at],
        ];
  }
  const pts = [...message.matchAll(/\((-?\d+), (-?\d+)\)/g)].map((m) => [Number(m[1]), Number(m[2])] as P);
  expect(pts.length, message).toBeGreaterThan(0);
  return pts.slice(0, 2);
}
const gapsOf = (src: string): string[] =>
  said(src).map((d) => /stop (\d+ mm apart .*?), centreline|stops at (\(.*?\))/.exec(d.message)!.slice(1).join(""));

suite("against gaps known from how the plan was built", () => {
  it("each warning names one gap, and each gap of the outline has its warning", () => {
    const seen = { plans: 0, pairs: 0, alone: 0, outer: 0, silent: 0 };
    for (let seed = 0; seed < 900; seed++) {
      const plan = openShellPlan(seed);
      if (!plan?.walls.length) continue;
      seen.plans++;
      const warnings = said(plan.src).map((d) => named(d.message));
      // Walls all on one line are no shell, and neither is a plan whose every free end stands on none.
      if (warnings.length === 0) {
        seen.silent++;
        continue;
      }
      const outer = plan.outer.map((g) => new Set(g.map(key)));
      const all = [...outer, ...plan.inner.map((g) => new Set(g.map(key)))];
      const taken = new Set<string>();
      for (const ends of warnings) {
        const why = `${seed}: ${ends.join(" to ")}`;
        for (const e of ends) {
          expect(plan.free.has(key(e)), `${why}: a wall stops there`).toBe(true);
          expect(taken.has(key(e)), `${why}: named once`).toBe(false);
          taken.add(key(e));
        }
        if (ends.length === 1) {
          seen.alone++;
          continue;
        }
        seen.pairs++;
        const one = all.some((g) => ends.every((e) => g.has(key(e))));
        // Two ends inside may face each other across a third opening, or make a missing corner.
        const inside = ends.every((e) => !outer.some((g) => g.has(key(e))));
        expect(one || inside, `${why}: at one gap`).toBe(true);
        const [p, q] = ends as [P, P];
        for (const k of [0, 1] as const) {
          if (p[k] !== q[k]) continue;
          const [lo, hi] = [Math.min(p[1 - k]!, q[1 - k]!), Math.max(p[1 - k]!, q[1 - k]!)];
          const over = plan.walls.some(
            ([a, b]) => a[k] === p[k] && b[k] === p[k] && Math.min(hi, b[1 - k]!) > Math.max(lo, a[1 - k]!),
          );
          expect(over, `${why}: no wall along it`).toBe(false);
        }
      }
      for (const g of outer) {
        if (![...g].some((p) => plan.free.has(p))) continue;
        seen.outer++;
        expect(
          [...g].some((p) => taken.has(p)),
          `${seed}: the gap ${[...g].join(" ")} is named`,
        ).toBe(true);
      }
    }
    expect(seen.plans).toBeGreaterThan(800);
    expect(seen.silent).toBeLessThan(200);
    expect(seen.pairs).toBeGreaterThan(1000);
    expect(seen.alone).toBeGreaterThan(400);
    expect(seen.outer).toBeGreaterThan(1000);
  }, 30_000);

  it("turned and mirrored, the same gaps", () => {
    let compared = 0;
    for (let seed = 0; seed < 60; seed++) {
      const plan = openShellPlan(seed);
      if (!plan?.walls.length) continue;
      const spans = (ds: ReturnType<typeof said>) =>
        ds.map((d) => /stop (\d+) mm apart/.exec(d.message)?.[1] ?? "alone").sort();
      const here = spans(said(plan.src));
      const world = makeVirtualWorld({ "s.arch": plan.src });
      for (const turn of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "rotate 90 mirror x"]) {
        const src = `plan "T" {\n  units mm\n  import "s.arch" as s\n  place s() as g at (1300,-700) ${turn}\n}\n`;
        expect(compile(src, { world }).errors).toEqual([]);
        expect(spans(said(src, { world })), `${seed} ${turn}`).toEqual(here);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(200);
  }, 30_000);
});

suite("the L-shaped attic", () => {
  const DECK = "outdoor deck at (4500,1552) size 4500x1448\n    outdoor deck at (4500,3800) size 1000x300";
  /** The cross wall's gap runs from y 3600 to `to`; the wall past it is `thickness` thick. */
  const attic = (to: number, thickness = 200) => cornerTerrace({ air: DECK, far: gable(4500, to, 5448, thickness) });

  it("names the 900 mm gap, not the 2048 mm of wall beside it", () => {
    expect(gapsOf(attic(4500))).toEqual(["900 mm apart on the line x 4500, y 3600–4500"]);
  });

  it("with any one number of it changed, still its own gap", () => {
    for (const [to, thickness] of [
      [4200, 200],
      [4700, 200],
      [5000, 200],
      [4500, 100],
      [4500, 300],
      [4500, 400],
    ] as const)
      expect(gapsOf(attic(to, thickness)), `${to} ${thickness}`).toEqual([
        `${to - 3600} mm apart on the line x 4500, y 3600–${to}`,
      ]);
  });

  it("the hint's wall closes it", () => {
    const [d] = said(attic(4500));
    const wall = /`(wall exterior [^`]+)`/.exec(d!.hints!.join(" "))![1]!;
    expect(said(attic(4500).replace("    room id=a ", `    ${wall}\n    room id=a `))).toEqual([]);
  });

  it("an inside gap that runs to the wall round a deck is quiet once the roof closes the house, unless ground lies in it", () => {
    const house = (more: string) =>
      atticOf(
        gable(0, 1552, 5448, 200),
        gable(9000, 1552, 5448, 200),
        gable(4500, 4000, 5448, 200),
        "wall exterior thickness 200 { (3500,1552) (3500,2652) (5500,2652) (5500,1552) }",
        `outdoor deck at (3500,1552) size 2000x1100${more}`,
        'room id=a polygon (0,1552) (3500,1552) (3500,2652) (4500,2652) (4500,5448) (0,5448) label "" uses storage',
        'room id=b polygon (9000,1552) (9000,5448) (4500,5448) (4500,2652) (5500,2652) (5500,1552) label "B" uses storage',
      );
    expect(gapsOf(house(""))).toEqual([]);
    expect(gapsOf(house("\n    outdoor deck at (4300,3200) size 400x300"))).toEqual(["(4500, 4000)"]);
  });

  it("a side wall missing: where the run stops, and no line across the floor", () => {
    const src = cornerTerrace({ corner: "wall exterior thickness 200 { (4500,3000) (9000,3000) }" });
    expect(gapsOf(src)).toEqual([
      "(0, 1552)",
      "9000 mm apart on the line y 5448, x 0–9000",
      "900 mm apart on the line x 4500, y 3600–4500",
    ]);
  });
});

suite("an unfinished storey", () => {
  const wall = (a: string, b: string): string => `  wall exterior thickness 200 { (${a}) (${b}) }`;
  const comb = (n: number): string =>
    [
      `plan "Comb" {\n  units mm`,
      ...Array.from({ length: n + 1 }, (_, i) => wall(`${i * 4000},0`, `${i * 4000},4000`)),
      ...Array.from({ length: n }, (_, i) => `  room id=r${i} at (${i * 4000},0) size 4000x4000 label "" uses storage`),
      "}\n",
    ].join("\n");

  it("however many cross walls end on an open side, it is one gap", () => {
    for (const n of [1, 2, 3, 12, 60])
      expect(gapsOf(comb(n)), String(n)).toEqual([
        `${n * 4000} mm apart on the line y 0, x 0–${n * 4000}`,
        `${n * 4000} mm apart on the line y 4000, x 0–${n * 4000}`,
      ]);
  });

  it("a vertex more on the room's edge changes nothing", () => {
    const of = (room: string) =>
      gapsOf(
        `plan "V" {\n  units mm\n${wall("0,0", "0,4000")}\n${wall("9000,0", "9000,4000")}\n  room id=a ${room}\n}\n`,
      );
    const plain = of("at (0,0) size 9000x4000");
    expect(plain).toHaveLength(2);
    expect(of("polygon (0,0) (3000,0) (5000,0) (9000,0) (9000,4000) (0,4000)")).toEqual(plain);
  });

  it("past the step budget the ends are paired by nearness, and the coverage report says so", () => {
    // 1000 teeth on one edge, each piece read against every other.
    const teeth = Array.from({ length: 1000 }, (_, i) => `(${20 + i * 8},${i % 2 ? -300 : 0})`).join(" ");
    const src = `plan "Teeth" {
  units mm
${wall("0,0", "0,4000")}\n${wall("0,0", "1000,0")}\n${wall("8020,4000", "8020,3000")}
  room id=a polygon (0,0) ${teeth} (8020,4000) (0,4000) uses storage\n}\n`;
    const { diagnostics, coverage } = lintWithCoverage(src);
    expect(diagnostics.some((d) => d.code === CODE)).toBe(true);
    const skipped = coverage!.families.find((f) => f.family === "enclosure")!.skipped ?? [];
    expect(skipped.map((s) => s.cap)).toContain("point-tests");
  }, 30_000);
});
