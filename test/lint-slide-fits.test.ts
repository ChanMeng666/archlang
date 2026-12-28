/**
 * Hints that place furniture say only what can be done (card RM9.529): the slide of a tall unit or a hob
 * out from a window's span, and the fixtures an empty room is given.
 */

import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/resolve-full.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { applyFixes, compile, type Diagnostic, lint as lintPlan } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { TURNS } from "./helpers/turned-plan.js";

/** `lint()`, on a plan that compiles: a plan with an error lints to nothing, which would read as silence. */
const lint = (src: string): Diagnostic[] => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lintPlan(src);
};

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}`;
const slideOf = (d: Diagnostic | undefined): [number, "start" | "end"] | null => {
  const m = /slide it (\d+) mm along the wall past the window's (start|end)/.exec(d?.hints?.[0] ?? "");
  return m ? [Number(m[1]), m[2] as "start" | "end"] : null;
};
const extra = (before: string, after: string): string[] => {
  const seen = new Set(lint(before).map((d) => `${d.code} ${d.message}`));
  return lint(after)
    .map((d) => `${d.code} ${d.message}`)
    .filter((m) => !seen.has(m));
};

describe("W_POCKET_RUN only suggests a reversal that fits", () => {
  // A 900 mm panel needs 950 mm. The left jamb has 350 mm, the right has length - 1250.
  const pocket = (length: number) =>
    plan(`wall id=w partition thickness 100 { (0,0) (${length},0) }
door pocket on w at 800 width 900 slide left`);
  const runs = (src: string) => lint(src).filter((d) => d.code === "W_POCKET_RUN");

  it.each([
    [2000, 200],
    [2199, 1],
  ])("names both deficits on a %i mm wall", (length, short) => {
    const src = pocket(length);
    const [d] = runs(src);
    expect(d!.hints?.[0]).toBe(`The left run is 600 mm short and the right run is ${short} mm short.`);
    expect(d!.hints?.join(" ")).not.toContain("slide right");
    expect(d!.fixes).toBeUndefined();
    const [other] = runs(src.replace("slide left", "slide right"));
    expect(other!.message).toContain(`(${short} mm short)`);
    expect(other!.hints?.[0]).toBe(`The right run is ${short} mm short and the left run is 600 mm short.`);
    expect(other!.fixes).toBeUndefined();
  });

  it("quotes the same whole-millimetre deficits in the message and hint on either side", () => {
    const src = pocket(1500).replace("at 800", "at 502.1");
    // 950 required, 52.1 and 547.9 available, rounded down as in the message.
    for (const [side, short, other] of [
      ["left", 898, 403],
      ["right", 403, 898],
    ] as const) {
      const [d] = runs(src.replace("slide left", `slide ${side}`));
      expect(d!.message).toContain(`(${short} mm short)`);
      expect(d!.hints?.[0]).toContain(`The ${side} run is ${short} mm short`);
      expect(d!.hints?.[0]).toContain(`run is ${other} mm short.`);
    }
  });

  it.each([
    [2199.9, "0.1"],
    [2199.9999, "less than 1"],
    [2199.0001, "less than 1"],
  ] as const)("keeps a submillimetre deficit on either slide at %s mm", (length, short) => {
    const src = pocket(length);
    const [almost] = runs(src);
    expect(almost!.hints?.[0]).toBe(`The left run is 600 mm short and the right run is ${short} mm short.`);
    expect(almost!.fixes).toBeUndefined();
    const [right] = runs(src.replace("slide left", "slide right"));
    expect(right!.message).toContain(`(${short} mm short)`);
    expect(right!.message).not.toContain("only 950 mm");
    expect(right!.hints?.[0]).toBe(`The right run is ${short} mm short and the left run is 600 mm short.`);
    expect(right!.fixes).toBeUndefined();
  });

  it("quotes the available run and clears after adding the stated fraction", () => {
    const src = pocket(2199.9).replace("slide left", "slide right");
    const [d] = runs(src);
    expect(d!.message).toContain("only 949.9 mm");
    const delta = Number(/\(([\d.]+) mm short\)/.exec(d!.message)![1]);
    expect(runs(src.replace("2199.9", String(2199.9 + delta)))).toEqual([]);
  });

  it.each([2200, 2201])("the quoted reversal and the edit both clear the warning at %i mm", (length) => {
    const src = pocket(length);
    const [d] = runs(src);
    const text = /`(slide right)`/.exec(d!.hints![0]!)![1]!;
    const pasted = src.replace("slide left", text);
    expect(d!.fixes?.map((f) => f.fixId)).toEqual(["pocket-run"]);
    expect(applyFixes(src, d!.fixes!).output).toBe(pasted);
    expect(runs(pasted)).toEqual([]);
  });
});

const BACK = { 0: [0, -1], 90: [1, 0], 180: [0, 1], 270: [-1, 0] } as const;

describe.each(TURNS)("W_FURNITURE_OVER_WINDOW and W_HOB_UNDER_WINDOW, %s", (_name, turn) => {
  const pt = (x: number, y: number): string => {
    const [a, b] = turn(x, y);
    return `(${a + 0},${b + 0})`;
  };
  /** A piece `w` along the top wall and `d` deep whose near corner stands at `x` on its inner face. */
  const piece = (category: string, x: number, w = 600, d = 600, y = 100, id = category): string => {
    const [a, b] = [turn(x, y), turn(x + w, y + d)];
    const back = turn(0, -1);
    const rotate = Object.entries(BACK).find(([, v]) => v[0] === back[0] + 0 && v[1] === back[1] + 0)![0];
    // `size` is the footprint as it stands on the sheet, whatever the `rotate`.
    const size = `${Math.abs(b[0] - a[0])}x${Math.abs(b[1] - a[1])}`;
    return `furniture ${category} id=${id} at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${size} rotate ${rotate}`;
  };
  /** A room `w` wide whose top wall holds a 1200 mm window centred at 2000 (its span 1400 to 2600). */
  const room = (w: number, uses: string, pieces: string, sill = ""): string =>
    plan(`wall id=s exterior thickness 200 { ${pt(0, 0)} ${pt(w, 0)} ${pt(w, 4000)} ${pt(0, 4000)} close }
room id=r polygon ${pt(0, 0)} ${pt(w, 0)} ${pt(w, 4000)} ${pt(0, 4000)} uses ${uses}
door at ${pt(w - 700, 4000)} width 800 wall s
window at ${pt(2000, 0)} width 1200${sill} wall s
${pieces}`);
  const tall = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_FURNITURE_OVER_WINDOW");
  const hob = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_HOB_UNDER_WINDOW");

  it("no slide through the corner: a wardrobe with room on neither side", () => {
    // 1300 mm clear before the window, 1300 after it, and the wardrobe is 1800 long.
    const d = tall(room(4000, "bedroom", piece("wardrobe", 1100, 1800)));
    expect(slideOf(d)).toBeNull();
    expect(d?.hints?.[0]).toContain("stand it on a stretch of wall with no window, or move the window");
  });

  it("the shorter way that fits, and it clears the warning for no other", () => {
    // The way past the start is shorter (1700) but leaves the room: 1800 before the window has 1300.
    const at = (x: number): string => room(6000, "bedroom", piece("wardrobe", x, 1800));
    expect(slideOf(tall(at(1300)))).toEqual([1300, "end"]);
    expect(tall(at(2600))).toBeUndefined();
    expect(extra(at(1300), at(2600))).toEqual([]);
  });

  it("a wardrobe that just fits beside the window, and one that would stand 50 mm in the side wall", () => {
    const at = (w: number): string => room(6000, "bedroom", `${piece("wardrobe", 1000, w)}\n${piece("desk", 3000)}`);
    expect(slideOf(tall(at(1300)))).toEqual([900, "start"]);
    expect(slideOf(tall(at(1350)))).toBeNull();
  });

  it("a hob slides past the window where it lands, and not into the piece beside it", () => {
    const kitchen = (x: number, more = ""): string => room(6000, "kitchen", `${piece("stove", x)}\n${more}`);
    expect(slideOf(hob(kitchen(2300)))).toEqual([300, "end"]);
    expect(hob(kitchen(2600))).toBeUndefined();
    expect(extra(kitchen(2300), kitchen(2600))).toEqual([]);
    // A fridge past the end leaves the way past the start alone, 1500 mm; a second one leaves none.
    const fridge = piece("fridge", 3000, 600, 650);
    expect(slideOf(hob(kitchen(2300, fridge)))).toEqual([1500, "start"]);
    expect(hob(kitchen(800, fridge))).toBeUndefined();
    // The hob was short of its landing before too, and said so beside `W_HOB_FRIDGE_GAP` (RM9.572).
    expect(lint(kitchen(2300, fridge)).map((d) => d.code)).toContain("W_HOB_FRIDGE_GAP");
    expect(lint(kitchen(800, fridge)).map((d) => d.code)).not.toContain("W_HOB_FRIDGE_GAP");
    expect(lint(kitchen(2300, fridge)).map((d) => `${d.code} ${d.message}`)).toContainEqual(
      expect.stringMatching(/^W_HOB_NO_LANDING A stove has 0 mm of worktop on one side and 0 mm on the other/),
    );
    expect(extra(kitchen(2300, fridge), kitchen(800, fridge))).toEqual([]);
    const both = `${fridge}\n${piece("fridge", 100, 600, 650, 100, "f2")}`;
    expect(slideOf(hob(kitchen(2300, both)))).toBeNull();
    expect(hob(kitchen(2300, both))?.hints?.[0]).toContain(
      "stand it on a stretch of wall with no window and stand the sink or a worktop under the window",
    );
  });

  it("a hob between its worktops is not sent away from them", () => {
    const run = `${piece("counter", 1700, 600, 600, 100, "c1")}\n${piece("counter", 2900, 600, 600, 100, "c2")}`;
    const src = room(6000, "kitchen", `${piece("stove", 2300)}\n${run}`);
    expect(lint(src).map((d) => d.code)).not.toContain("W_HOB_NO_LANDING");
    expect(hob(src)).toBeDefined();
    expect(slideOf(hob(src))).toBeNull();
  });

  it("a worktop a hob lands on is not sent away from it", () => {
    const at = (extraPieces: string): string =>
      room(6000, "kitchen", `${piece("counter", 2000, 700, 600, 100, "c1")}\n${extraPieces}`, " sill 0");
    expect(slideOf(tall(at("")))).toEqual([600, "end"]);
    const run = `${piece("stove", 2700)}\n${piece("counter", 3300, 600, 600, 100, "c2")}`;
    expect(lint(at(run)).map((d) => d.code)).not.toContain("W_HOB_NO_LANDING");
    expect(slideOf(tall(at(run)))).toBeNull();
  });
});

describe("the slide lands on the plan's grid", () => {
  /** The window's span is 1350 to 2650, off a 100 mm grid. */
  const room = (grid: number, pieces: string, wall = 200): string =>
    plan(`grid ${grid}
wall id=s exterior thickness ${wall} { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=r at (0,0) size 6000x4000 uses bedroom
door at (5200,4000) width 800 wall s
window at (2000,0) width 1300 wall s
${pieces}`);
  const tall = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_FURNITURE_OVER_WINDOW");

  it("a piece written at a point moves by whole steps of it", () => {
    const at = (x: number): string => `furniture wardrobe at (${x},100) size 1800x600`;
    expect(slideOf(tall(room(10, at(2400))))).toEqual([250, "end"]);
    expect(slideOf(tall(room(100, at(2400))))).toEqual([300, "end"]);
    expect(tall(room(100, at(2700)))).toBeUndefined();
  });
  it("a piece a wall places, which may stand off the grid, moves to a line of it", () => {
    // Centred on 3310 it starts at 2410: 240 mm would clear the glass, and 290 mm stands it on 2700.
    const src = (offset: number): string =>
      room(100, `furniture wardrobe against r.top offset ${offset} size 1800x600`);
    expect(slideOf(tall(src(3310)))).toEqual([290, "end"]);
    expect(tall(src(3600))).toBeUndefined();
  });
  it("a distance that is not a whole number is rounded up", () => {
    // It starts at 2410.6, 289.4 mm short of 2700.
    const src = room(100, "furniture wardrobe against r.top offset 3310.6 size 1800x600");
    expect(slideOf(tall(src))).toEqual([290, "end"]);
  });
  it("no slide where only a step off the grid would fit", () => {
    // Behind a 260 mm wall the wardrobe clears both the wall and the glass from x 130 to 150 only.
    const src = (grid: number, wall: number): string =>
      room(grid, "furniture wardrobe at (500,200) size 1200x600\nfurniture desk at (2700,200) size 1200x600", wall);
    expect(slideOf(tall(src(10, 260)))).toEqual([350, "start"]);
    expect(slideOf(tall(src(100, 200)))).toEqual([400, "start"]);
    expect(slideOf(tall(src(100, 260)))).toBeNull();
  });
});

/** The slides' work is paid before it is done, and grows with the pieces near each other. */
describe("the slides' work, in counts", () => {
  /** What rule `name` finds on every storey with `left` of the plan's total, and the steps it takes. */
  const run = (name: string, storeys: string[], left = MAX_LINT_PLAN_STEPS) => {
    const rule = LINT_RULES.find((r) => r.name === name)!;
    const { ir, levels } = resolvePlan(plan(storeys.map((b, k) => `level ${k} {\n${b}\n}`).join("\n")));
    const read = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
    const total = read[0]!.building!.planSteps!;
    total.left = left;
    const ctxs = read.map((s) => buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building, () => {}));
    const found = ctxs.flatMap((ctx) => rule.check(ctx));
    return {
      found,
      slid: found.filter((d) => d.hints?.[0]?.includes("slide it")).length,
      steps: left - total.left,
      landings: ctxs.reduce((n, c) => n + (c.work.hobLandingTests ?? 0), 0),
    };
  };
  const shell = (w: number, uses: string, body: string): string =>
    `wall id=s exterior thickness 200 { (0,0) (${w},0) (${w},4000) (0,4000) close }
room id=r at (0,0) size ${w}x4000 uses ${uses}
${body}`;
  const times = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("\n");
  const EMPTY = "room at (0,0) size 3000x3000";

  /** `n` kitchens' worth of wall: a hob under a window between two worktops, one of them against the glass. */
  const row = (n: number): string =>
    shell(
      n * 5000,
      "kitchen",
      times(
        n,
        (i) => `window at (${i * 5000 + 2000},0) width 1200 sill 0 wall s
furniture counter at (${i * 5000 + 1700},100) size 600x600
furniture stove at (${i * 5000 + 1100},100) size 600x600
furniture counter at (${i * 5000 + 500},100) size 600x600`,
      ),
    );

  it.each(["furniture-over-window", "hob-under-window"])("%s: twice the row, twice the landings read", (name) => {
    const [one, two] = [run(name, [row(40), EMPTY]), run(name, [row(80), EMPTY])];
    expect(one.found).toHaveLength(40);
    expect(two.found).toHaveLength(80);
    expect(one.landings).toBeGreaterThan(0);
    expect(two.landings).toBe(2 * one.landings);
    // One long wall, so each placement reads its 80 openings and not 40; the furniture near it is the same.
    expect(two.steps).toBeLessThan(4 * one.steps);
  });

  it("twice the wardrobes, no more than the square of the openings on their one wall", () => {
    const wardrobes = (n: number): string =>
      shell(
        n * 2000,
        "bedroom",
        times(
          n,
          (i) => `window at (${i * 2000 + 1000},0) width 1000 wall s
furniture wardrobe at (${i * 2000 + 700},100) size 900x600`,
        ),
      );
    const [one, two] = [200, 400].map((n) => run("furniture-over-window", [wardrobes(n), EMPTY]));
    expect(one!.slid).toBe(200);
    expect(two!.slid).toBe(400);
    expect(one!.steps).toBeGreaterThan(200);
    expect(two!.steps).toBeLessThan(4 * one!.steps);
  });

  /** `n` hobs in one place, `n` worktops against the glass in another and `m` on the hobs' other side. */
  const pile = (n: number, m: number): string =>
    shell(
      6000,
      "kitchen",
      `window at (2000,0) width 1200 sill 0 wall s
${times(n, () => "furniture counter at (1700,100) size 600x600")}
${times(m, () => "furniture counter at (500,100) size 600x600")}
${times(n, () => "furniture stove at (1100,100) size 600x600")}`,
    );

  it("hobs short as they stand are measured once each, whatever slides", () => {
    // Each hob against each worktop near it, on its two sides.
    expect(run("furniture-over-window", [pile(100, 0), EMPTY]).landings).toBe(2 * 100 * 100);
  });

  it("hobs and worktops in one place cost the budget at most, and every warning stands", () => {
    const { found, slid, steps, landings } = run("furniture-over-window", [pile(200, 200), EMPTY]);
    expect(found).toHaveLength(200);
    expect(steps).toBeLessThanOrEqual(MAX_EVAL_STEPS + 1);
    expect(landings).toBeLessThan(MAX_EVAL_STEPS);
    expect(slid).toBeLessThan(200);
    expect(found.at(-1)!.hints?.[0]).toContain("stand it away from the glass");
  }, 30_000);

  it("a plan whose steps are spent keeps the warnings, with the general advice", () => {
    for (const name of ["furniture-over-window", "hob-under-window"]) {
      const full = run(name, [row(3), row(3)]);
      const spent = run(name, [row(3), row(3)], 0);
      expect(spent.found.map((d) => d.message)).toEqual(full.found.map((d) => d.message));
      expect(spent.slid).toBe(0);
      expect(spent.steps).toBe(0);
    }
  });
});

describe("W_ROOM_NO_FIXTURE", () => {
  const WALLS = "walls from rooms exterior 300 partition 100";
  const kitchen = (ut: number, extraText = ""): string =>
    plan(`room id=k at (0,0) size 5000x4000 uses kitchen
room id=ut at (${ut},4000) size 1600x3000 uses utility
${WALLS}
door on k.right at 1500 from start width 900 swing into k
door between k and ut at 800 from start width 800 swing into ut
window on k.left width 1500
${extraText}`);
  const none = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_ROOM_NO_FIXTURE");

  it.each([1200, 1700, 2200])(
    "an empty kitchen with a free wall gets the whole run, and it is clean (utility at %i)",
    (ut) => {
      const hint = none(kitchen(ut))?.hints?.[0] ?? "";
      const pasted = [...hint.matchAll(/`(furniture [^`…]+)`/g)].map((m) => m[1]);
      expect(pasted.map((p) => p!.split(" ")[1])).toEqual(["kitchen_sink", "counter", "stove", "counter"]);
      expect(extra(kitchen(ut), kitchen(ut, pasted.join("\n")))).toEqual([]);
      expect(none(kitchen(ut, pasted.join("\n")))).toBeUndefined();
    },
  );

  it("where nothing tried fits, it says only that", () => {
    const wc = plan(`room id=h at (0,0) size 3000x1800 uses hall
room id=w right-of h size 1500x1800 uses wc
${WALLS}
door on h.left at center width 900 swing into h
door between h and w at 900 from start width 700 swing into w`);
    const hint = none(wc)?.hints?.[0] ?? "";
    expect(hint).toContain("no position tried on its walls was clear of its doors and furniture for one");
    expect(hint).toContain("place it by hand");
    expect(hint).not.toContain("no wall of it");
  });
});
