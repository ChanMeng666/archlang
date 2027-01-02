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

  it("says to move the piece along the wall, and that clears the doorway", () => {
    const [w] = blocked(plan(WALL, DOOR, island(REPORTED)));
    expect(w!.hints![0]).toBe(
      'Move "island" along the wall until no part of it is in front of the opening: it stands on both sides of the wall, so moving it off one face brings it nearer the other.',
    );
    const by = (x: number, y: number): Pt[] => REPORTED.map(([px, py]) => [px + x, py + y]);
    expect(blocked(plan(WALL, DOOR, island(by(850, 0))))).toEqual([]);
    // What the hint said before: the distance short, across the wall.
    for (const y of [100, -100, 300, -300]) expect(blocked(plan(WALL, DOOR, island(by(0, y))))).toHaveLength(1);
    // The far arm is out of the approach, until the near one is moved off.
    const [one] = blocked(plan(WALL, DOOR, island(open(360, 250))));
    expect(one!.message).toContain("leaves 200 mm (100 mm short)");
    expect(one!.hints![0]).toContain("along the wall");
    expect(blocked(plan(WALL, DOOR, island(open(360 - 100, 250 + 100))))).toHaveLength(1);
    // Where the arms leave room for the whole approach between them, the distance clears it.
    const [room] = blocked(plan(WALL, DOOR, island(open(450, 250))));
    expect(room!.hints![0]).toContain('Move "island" 100 mm clear of the opening');
    expect(blocked(plan(WALL, DOOR, island(open(450 - 100, 250 + 100))))).toEqual([]);
    const bin = "furniture bin id=b at (1560,-340) size 20x20";
    const both = blocked(plan(WALL, DOOR, bin, island(REPORTED)))[0]!;
    expect(both.hints![1]).toBe('Move "i" along the wall clear of the opening too: it stands in the same approach.');
  });

  it("keeps the distance for an outline set into the wall from one side", () => {
    // It ends 20 past the centreline, inside the wall: there is no other side to come nearer to.
    const pts: Pt[] = [
      [1600, -20],
      [2400, -20],
      [2400, 600],
      [1600, 600],
    ];
    const [w] = blocked(plan(WALL, DOOR, island(pts)));
    expect(w!.message).toContain("leaves 0 mm (300 mm short)");
    expect(w!.hints![0]).toContain('Move "island" 300 mm clear of the opening');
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
    // One clip of the outline and four of its part there, past the 1000 steps a storey has before the plan's.
    expect(whole.spent + 1000).toBeGreaterThan(4 * 8 * 400);
    expect(whole.spent + 1000).toBeLessThan(6 * 8 * pts.length);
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
