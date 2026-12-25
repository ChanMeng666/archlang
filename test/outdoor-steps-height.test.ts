/**
 * The height facts of `outdoor … steps` (card RM9.432, part 2): `drop`, `riser`, `foot_level`, the foot against the
 * ground, and `W_STAIR_RISER_TOO_HIGH`. The clause and its drawing are `test/outdoor-steps.test.ts`.
 *
 * Expected values are worked by hand from the design's entrance: a landing at ±0, two risers, ground about −340. The
 * survey is the reporter's: −310 at one end of the foot and −350 at the other.
 */
import { describe as suite, expect, it } from "vitest";
import type { OutdoorStepsSummary } from "../src/index.js";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import type { PlanResolution, ROutdoor } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { primBBox } from "../src/label-placement.js";
import { withStepMeter } from "../src/expr.js";
import { lowerLandings } from "../src/steps-height.js";
import { groundAbove } from "../src/terrain-above.js";

const CODE = "W_STAIR_RISER_TOO_HIGH";
const plan = (body: string): string => `plan "Steps" {\n${body}\n}\n`;
const LANDING = "outdoor id=e paving at (-1340,990) size 1200x1500";
const site = (fields: string): string => `  site { ${fields} }\n`;
/** Ground that falls along y from `a` at 990 to `b` at 2490, over x from `x0` to 0. */
const survey = (a: number, b: number, x0 = -3000): string =>
  site(
    `terrain { tri (${x0},990,${a}) (0,990,${a}) (0,2490,${b})\n tri (${x0},990,${a}) (0,2490,${b}) (${x0},2490,${b}) }`,
  );
const factsOf = (src: string): OutdoorStepsSummary => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return describe(src).outdoor![0]!.steps!;
};
const steps = (fields: string, tail: string): OutdoorStepsSummary =>
  factsOf(plan(`${fields}  ${LANDING} steps ${tail}`));
const warnings = (src: string) => lint(src).filter((d) => d.code === CODE);

suite("the foot against the ground (the design's table)", () => {
  it("`ground -340`: the foot is on it, and gives the height where no `drop` is written", () => {
    const facts = { drop: 340, riser: 170, foot_level: -340, foot_above_ground: { min: 0, max: 0 } };
    expect(steps(site("ground -340"), "down left risers 2 going 300 drop 340")).toMatchObject({
      ...facts,
      drop_from: "authored",
    });
    expect(steps(site("ground -340"), "down left risers 2 going 300")).toMatchObject({ ...facts, drop_from: "ground" });
  });

  it("the survey: buried 30 at one end, 10 above at the other", () => {
    expect(steps(survey(-310, -350), "down left risers 2 going 300 drop 340").foot_above_ground).toEqual({
      min: -30,
      max: 10,
    });
  });

  it("`drop 500` on the survey ends below the ground", () => {
    expect(steps(survey(-310, -350), "down left risers 2 going 300 drop 500").foot_above_ground).toEqual({
      min: -190,
      max: -150,
    });
  });

  it("no ground: a level, and nothing it is held to", () => {
    const s = steps("", "down left risers 2 going 300 drop 340");
    expect(s).toMatchObject({ drop: 340, drop_from: "authored", riser: 170, foot_level: -340 });
    expect(s).not.toHaveProperty("foot_above_ground");
    expect(s).not.toHaveProperty("ground_omitted");
  });
});

suite("nothing is assumed", () => {
  it.each([
    ["no ground", "", "down left risers 2 going 300"],
    ["ground above the floor, steps down", site("ground 500"), "down left risers 2 going 300"],
    ["ground at the floor", site("ground 0"), "down left risers 2 going 300"],
    ["steps up, whatever the ground", site("ground 500"), "up left risers 3 going 300"],
    ["steps up, and ground below the floor", site("ground -340"), "up left risers 3 going 300"],
    ["a terrain is no `drop`", survey(-310, -350), "down left risers 2 going 300"],
  ])("%s: no height at all", (_, fields, tail) => {
    const s = steps(fields, tail);
    expect(s.drop_omitted).toBe("no-height");
    for (const k of ["drop", "drop_from", "riser", "foot_level", "foot_above_ground", "ground_omitted"])
      expect(s).not.toHaveProperty(k);
  });

  it("`up` stands above the floor", () => {
    expect(steps(site("ground 450"), "up left risers 3 going 300 drop 500")).toMatchObject({
      riser: 166.667,
      foot_level: 500,
      foot_above_ground: { min: 50, max: 50 },
    });
  });

  it("a storey whose floor level nobody wrote has a riser and no level", () => {
    const at = (height: string, extra = "") =>
      describe(
        plan(
          `${extra}  level 0${height} { room id=a at (0,0) size 4000x4000 }\n  level 1${height} { ${LANDING} steps down left risers 2 going 300 drop 340 }`,
        ),
      ).levels![1]!.outdoor![0]!.steps!;
    expect(at("")).toMatchObject({ drop: 340, riser: 170 });
    expect(at("")).not.toHaveProperty("foot_level");
    expect(at("", site("ground -200"))).not.toHaveProperty("foot_above_ground");
    expect(at(" height 3000", site("ground -200"))).toMatchObject({
      foot_level: 2660,
      foot_above_ground: { min: 2860, max: 2860 },
    });
    // Measured from the `datum` storey, as `heights.elevation` is.
    expect(at(" height 3000", `  datum level 1\n${site("ground -200")}`)).toMatchObject({
      foot_level: -340,
      foot_above_ground: { min: -140, max: -140 },
    });
  });
});

suite("the terrain under the outer edge", () => {
  it("an edge that leaves the terrain says so; one exactly on its rim is on it", () => {
    const tail = "down left risers 2 going 300 drop 340";
    const off = steps(survey(-310, -350, -1500), tail);
    expect(off.ground_omitted).toBe("outside-terrain");
    expect(off).not.toHaveProperty("foot_above_ground");
    expect(steps(survey(-310, -350, -1640), tail).foot_above_ground).toEqual({ min: -30, max: 10 });
  });

  it("a hole in the survey under the middle of the edge", () => {
    // Two strips, y 990–1500 and 2000–2490: both ends of the foot are on the survey, its middle is not.
    const strip = (y0: number, y1: number): string =>
      `tri (-3000,${y0},-340) (0,${y0},-340) (0,${y1},-340)\n tri (-3000,${y0},-340) (0,${y1},-340) (-3000,${y1},-340)`;
    const s = steps(
      site(`terrain { ${strip(990, 1500)}\n ${strip(2000, 2490)} }`),
      "down left risers 2 going 300 drop 340",
    );
    expect(s.ground_omitted).toBe("outside-terrain");
    expect(s).not.toHaveProperty("foot_above_ground");
  });

  it("the extremes are read along the edge, not at its ends", () => {
    // A ridge at y 1740, the middle of the foot: −300 at both ends, −200 between; then the same as a hollow.
    const fold = (z: number): string =>
      site(
        `terrain { tri (-3000,990,-300) (0,990,-300) (0,1740,${z})\n tri (-3000,990,-300) (0,1740,${z}) (-3000,1740,${z})\n tri (-3000,1740,${z}) (0,1740,${z}) (0,2490,-300)\n tri (-3000,1740,${z}) (0,2490,-300) (-3000,2490,-300) }`,
      );
    const tail = "down left risers 2 going 300 drop 340";
    expect(steps(fold(-200), tail).foot_above_ground).toEqual({ min: -140, max: -40 });
    expect(steps(fold(-400), tail).foot_above_ground).toEqual({ min: -40, max: 60 });
  });

  it.each([
    ["left", [-1640, 990, -1640, 2490]],
    ["right", [160, 990, 160, 2490]],
    ["top", [-1340, 690, -140, 690]],
    ["bottom", [-1340, 2790, -140, 2790]],
  ])("`%s` reads its own outer edge", (side, [x0, y0, x1, y1]) => {
    // Ground z = x + 2y over a square: its value at the two ends of the edge, by hand.
    const z = (x: number, y: number): string => `(${x},${y},${x + 2 * y})`;
    const [a, b, c, d] = [z(-5000, -5000), z(5000, -5000), z(5000, 5000), z(-5000, 5000)];
    const ends = [x0! + 2 * y0!, x1! + 2 * y1!];
    const at = steps(
      site(`terrain { tri ${a} ${b} ${c}\n tri ${a} ${c} ${d} }`),
      `down ${side} risers 2 going 300 drop 340`,
    );
    expect(at.foot_above_ground).toEqual({ min: -340 - Math.max(...ends), max: -340 - Math.min(...ends) });
  });

  it("a mirrored placement reads the mirrored edge", () => {
    const src = plan(
      `${survey(-310, -350)}  component c(n) { outdoor paving at (0,0) size 1200x1500 steps down right risers 2 going 300 drop 340 }\n  place c(1) as p at (-1340,990) mirror x`,
    );
    const s = factsOf(src);
    expect(s.side).toBe("left");
    expect(s.foot_above_ground).toEqual({ min: -30, max: 10 });
  });

  it("the difference is exact before its one rounding", () => {
    expect(groundAbove({ n: 1n, d: 3n }, 0)).toBe(0.333);
    expect(groundAbove({ n: -1n, d: 3n }, 0)).toBe(-0.333);
    expect(groundAbove({ n: -680n, d: 2n }, -340)).toBe(0);
    expect(groundAbove({ n: 1n, d: 1000n }, 0.0005)).toBe(0); // a tie, to even
  });

  it("is charged: a survey with many steps ends in E_STEP_LIMIT, not in a wait", () => {
    const N = 60;
    const tri: string[] = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const [x, y, X, Y] = [i * 100, j * 100, i * 100 + 100, j * 100 + 100];
        tri.push(`tri (${x},${y},0) (${X},${y},0) (${X},${Y},0)`, `tri (${x},${y},0) (${X},${Y},0) (${x},${Y},0)`);
      }
    const src = (n: number, clause: string): string =>
      plan(
        `${site(`terrain {\n${tri.join("\n")}\n}`)}  for i in 0..${n} { outdoor paving at (1000,1000) size 4000x100 ${clause} }`,
      );
    const used = (s: string): number => evaluationSteps(resolvePlan(s) as PlanResolution);
    const one = used(src(1, "steps down top risers 2 going 300 drop 300")) - used(src(1, ""));
    // At least a read of every face's box for each end and for the edge, and the 7,200 boxes once.
    expect(one).toBeGreaterThan(7200 + (3 * 7200) / 14);
    const errs = compile(src(4900, "steps down top risers 2 going 300 drop 300"), { noCache: true }).diagnostics;
    expect(errs.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
  }, 30_000);
});

suite("W_STAIR_RISER_TOO_HIGH reads the steps", () => {
  const at = (tail: string, fields = ""): string => plan(`${fields}  ${LANDING} steps ${tail}`);

  it("250 mm risers warn, 170 do not, and 220 is the limit itself", () => {
    const w = warnings(at("down left risers 2 going 300 drop 500"));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/^The steps of the paving .* go down 500 mm on 2 risers of 250 mm, above 220 mm/);
    expect(warnings(at("down left risers 2 going 300 drop 340"))).toEqual([]);
    expect(warnings(at("down left risers 2 going 300 drop 440"))).toEqual([]);
    expect(warnings(at("down left risers 2 going 300 drop 441"))).toHaveLength(1);
    expect(warnings(at("up left risers 2 going 300 drop 500"))).toHaveLength(1);
  });

  it("a height taken from `ground` is judged, and the hint names what to correct", () => {
    const [w] = warnings(at("down left risers 2 going 300", site("ground -500")));
    expect(w!.hints!.join()).toContain("correct the site's `ground`");
    expect(warnings(at("down left risers 2 going 300"))).toEqual([]);
  });

  it("the hint, followed, clears it", () => {
    const hint = warnings(at("down left risers 2 going 300 drop 1000"))[0]!.hints!.join();
    const n = /`risers (\d+)`/.exec(hint)![1]!;
    expect(n).toBe("5");
    expect(warnings(at(`down left risers ${n} going 300 drop 1000`))).toEqual([]);
    expect(warnings(at("down left risers 4 going 300 drop 1000"))).toHaveLength(1);
  });

  it("past what one clause can hold, the hint asks for a second landing and no refused number", () => {
    const hint = warnings(at("down left risers 64 going 300 drop 15000"))[0]!.hints!.join();
    expect(hint).toContain("at most 64 risers");
    expect(hint).not.toMatch(/`risers \d+`/);
  });

  it("follows the ruleset, off included, and needs no storey height", () => {
    const src = at("down left risers 2 going 300 drop 340");
    const with_ = (n: number | null) =>
      lint(src, { ruleset: { stairDrawnMaxRiseMm: n } }).filter((d) => d.code === CODE).length;
    expect([with_(150), with_(170), with_(null)]).toEqual([1, 0, 0]);
  });

  it("each storey's steps are judged on their own page, beside its stairs", () => {
    const src = plan(
      `  level 0 height 3000 { ${LANDING} steps down left risers 2 going 300 drop 500 }\n  level 1 height 3000 { ${LANDING} steps down left risers 3 going 300 drop 500 }`,
    );
    expect(warnings(src).map((d) => d.level)).toEqual([0]);
  });
});

suite("over a basement", () => {
  const LOWEST = "W_DATUM_LOWEST_STOREY";
  const house = (tail: string, { site: fields = "ground -340", datum = "", below = [-1] } = {}): string =>
    plan(
      `${datum}${site(fields)}${below
        .map((n) => `  level ${n} height 2500 { room id=k at (0,0) size 4000x4000 }`)
        .join("\n")}\n  level 0 height 2700 { ${LANDING}${tail && ` steps ${tail}`} }`,
    );
  const codes = (src: string): string[] =>
    compile(src, { noCache: true })
      .diagnostics.map((d) => d.code!)
      .filter((c) => c === LOWEST);
  const upper = (src: string) => describe(src).levels!.at(-1)!.outdoor![0]!.steps!;

  it.each([
    [[-1], 2840],
    [[-2, -1], 5340],
  ])("levels %j: warned, and the riser message says where its height is from", (below, drop) => {
    const src = house("down left risers 2 going 300", { below });
    expect(codes(src)).toEqual([LOWEST]);
    expect(upper(src).drop).toBe(drop);
    const [w] = warnings(src);
    expect(w!.message).toContain("from this storey's floor to the site's `ground`");
    expect(w!.hints![0]).toContain("`datum level 0`");
    expect(w!.hints![1]).toContain("`drop <mm>`");
    // Pasted, it clears both, and the height is the one meant.
    const fixed = house("down left risers 2 going 300", { below, datum: "  datum level 0\n" });
    expect(codes(fixed)).toEqual([]);
    expect(warnings(fixed)).toEqual([]);
    expect(upper(fixed)).toMatchObject({
      drop: 340,
      riser: 170,
      foot_level: -340,
      foot_above_ground: { min: 0, max: 0 },
    });
  });

  it("a written `drop` is warned about too, since the foot is measured from the wrong floor", () => {
    const src = house("down left risers 2 going 300 drop 340");
    expect(codes(src)).toEqual([LOWEST]);
    expect(warnings(src)).toEqual([]);
    const [d] = compile(src, { noCache: true }).diagnostics.filter((x) => x.code === LOWEST);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("ground");
  });

  it("says nothing without `steps`, without a `ground`, or with no storey at or above level 0", () => {
    expect(codes(house(""))).toEqual([]);
    expect(codes(house("down left risers 2 going 300", { site: "street south" }))).toEqual([]);
    expect(codes(plan(`${site("ground -340")}  level -1 { ${LANDING} steps down left risers 2 going 300 }`))).toEqual(
      [],
    );
  });

  it("a terrace upstairs is offered `drop`, and no `datum level` where there is no basement", () => {
    const at = (drop: string): string =>
      plan(
        `${site("ground -200")}  level 0 height 2700 { room id=k at (0,0) size 4000x4000 }\n  level 1 height 2700 { ${LANDING} steps down left risers 3 going 300${drop} }`,
      );
    const hints = warnings(at(""))[0]!.hints!;
    expect(hints[0]).toContain("`drop <mm>`");
    expect(hints.join()).not.toContain("datum level");
    expect(warnings(at(" drop 500"))).toEqual([]);
    expect(codes(at(""))).toEqual([]);
  });
});

suite("a second flight from a lower landing", () => {
  const G = site("ground -850");
  /** The landing `a`, its steps, and `b` at their foot, `gap` further out, with steps on the same side. */
  const chain = (side: string, tail: string, gap = 0): string => {
    const d = 300 + gap;
    const at = { left: [-1200 - d, 0], right: [1200 + d, 0], top: [0, -1200 - d], bottom: [0, 1200 + d] }[side]!;
    return `outdoor paving at (0,0) size 1200x1200 steps down ${side} risers 2 going 300 drop 340
    outdoor paving at (${at}) size 1200x1200 steps down ${side} risers 3 going 300${tail}`;
  };
  const both = (src: string): OutdoorStepsSummary[] => {
    expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return describe(src).outdoor!.map((o) => o.steps!);
  };
  const isUnknown = (s: OutdoorStepsSummary): void => {
    expect(s.drop_omitted).toBe("start-unknown");
    for (const k of ["drop", "riser", "foot_level", "foot_above_ground"]) expect(s).not.toHaveProperty(k);
  };

  it.each(["left", "right", "top", "bottom"])("`%s`: no height from the ground, and no warning", (side) => {
    const src = plan(`${G}  ${chain(side, "")}`);
    const [a, b] = both(src);
    expect(a).toMatchObject({ drop: 340, foot_level: -340, foot_above_ground: { min: 510, max: 510 } });
    isUnknown(b!);
    expect(warnings(src)).toEqual([]);
  });

  it("a written `drop` gives the riser, which is judged, and no level", () => {
    const [, b] = both(plan(`${G}  ${chain("left", " drop 510")}`));
    expect(b).toMatchObject({ drop: 510, drop_from: "authored", riser: 170 });
    expect(b).not.toHaveProperty("foot_level");
    expect(b).not.toHaveProperty("foot_above_ground");
    expect(warnings(plan(`${G}  ${chain("left", " drop 900")}`))).toHaveLength(1);
  });

  it.each(["", " rotate 90", " rotate 180", " mirror x", " rotate 90 mirror y"])("placed%s", (turn) => {
    const [a, b] = both(plan(`${G}  component c() { ${chain("left", "")} }\n  place c() as p at (5000,5000)${turn}`));
    expect(a!.foot_level).toBe(-340);
    isUnknown(b!);
  });

  it("one that does not touch is taken at the floor; half a grid still touches", () => {
    const [, far] = both(plan(`${G}  ${chain("left", "", 100)}`));
    expect(far).toMatchObject({ drop: 850, drop_from: "ground" });
    // `going 280` ends at −280; the landing written there snaps to the 50 mm grid, 20 mm short of it.
    const snapped = (x: number): string =>
      plan(`${G}  grid 50
  outdoor paving at (0,0) size 1200x1200 steps down left risers 2 going 280 drop 340
  outdoor paving at (${x},0) size 1200x1200 steps down left risers 3 going 300`);
    isUnknown(both(snapped(-1480))[1]!);
    expect(both(snapped(-1550))[1]!.drop).toBe(850);
  });

  it("the foot inside a wide lower deck counts, and a flight's own foot and other storeys do not", () => {
    const deck = both(
      plan(`${G}  outdoor paving at (0,0) size 1200x1200 steps down left risers 2 going 300 drop 340
  outdoor deck at (-5000,-2000) size 5000x6000 steps down left risers 3 going 300`),
    );
    isUnknown(deck[1]!);
    expect(deck[0]!.foot_level).toBe(-340);
    const [a, b] = chain("left", "").split("\n");
    const apart = describe(plan(`${G}  level 0 height 3000 {\n${a}\n}\n  level 1 height 3000 {\n${b}\n}`)).levels!;
    expect(apart[1]!.outdoor![0]!.steps!.drop).toBe(3850);
  });

  it("the search finds what a read of every pair finds, and is charged", () => {
    const o = (i: number): ROutdoor =>
      ({
        kind: "outdoor",
        at: { x: ((i * 7919) % 97) * 100, y: ((i * 104729) % 89) * 100 },
        size: { w: 300 + ((i * 31) % 7) * 200, h: 400 + ((i * 17) % 5) * 200 },
        steps: { dir: "down", side: (["left", "right", "top", "bottom"] as const)[i % 4]!, risers: 2, going: 300 },
      }) as unknown as ROutdoor;
    const all = Array.from({ length: 200 }, (_, i) => o(i));
    const slow = all.filter((b) =>
      all.some((a) => {
        if (a === b) return false;
        const [x, y, w, h] = [a.at.x, a.at.y, a.size.w, a.size.h];
        const f = {
          left: [x - 300, y, 0, h],
          right: [x + w + 300, y, 0, h],
          top: [x, y - 300, w, 0],
          bottom: [x, y + h + 300, w, 0],
        };
        const [p, q, r, t] = f[a.steps!.side] as [number, number, number, number];
        return p <= b.at.x + b.size.w + 1 && b.at.x <= p + r + 1 && q <= b.at.y + b.size.h + 1 && b.at.y <= q + t + 1;
      }),
    );
    expect(slow.length).toBeGreaterThan(20);
    expect(slow.length).toBeLessThan(200);
    const set = lowerLandings(all, 1);
    expect(all.filter((b) => set.has(b))).toEqual(slow);
    // All in one column, every foot reads every surface: 200 × 200 / 14 reads at least.
    const column = all.map((b, i) => ({ ...b, at: { x: 0, y: i * 9000 } }) as ROutdoor);
    const { used } = withStepMeter(0, () => lowerLandings(column, 1));
    expect(used).toBeGreaterThan((200 * 200) / 14);
  });

  it("the hint past 64 risers, followed, is quiet", () => {
    const hint = warnings(
      plan("  outdoor id=e paving at (0,0) size 1200x1200 steps down left risers 64 going 300 drop 15000"),
    )[0]!.hints!.join();
    expect(hint).toContain("write `drop` on both");
    const src = plan(`  outdoor paving at (0,0) size 1200x1200 steps down left risers 40 going 300 drop 7500
  outdoor paving at (-12900,0) size 1200x1200 steps down left risers 40 going 300 drop 7500`);
    expect(warnings(src)).toEqual([]);
    expect(both(src)[1]).not.toHaveProperty("foot_level");
  });
});

suite("an opening's tag", () => {
  it("keeps off the `DN` of a landing, where the room side is full", () => {
    const src = plan(`  schedule openings
  wall id=w exterior thickness 240 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  furniture wardrobe at (120,200) size 900x5600
  room id=h at (0,0) size 8000x6000 uses hall
  window at (0,1200) width 900 wall w
  outdoor paving at (-620,990) size 500x1500 steps down top risers 2 going 150`);
    const texts = compile(src, { noCache: true }).scene!.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim] : []));
    const box = (v: string) => primBBox(texts.find((t) => t.value === v)!)!;
    const [a, b] = [box("DN"), box("W01")];
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  });
});
