/**
 * `W_ROOM_PAST_ROOF`: a room's floor past the line where the roof of a storey below meets it, its fix row by
 * row of the design's table (`docs/plans/product-roadmap/design/roof-across-storeys.md`, § "The warning and
 * its fix"), and `W_FLOOR_UNASSIGNED` beside it, which counts the floor past such a line as assigned.
 *
 * The plans stand on the gable of `test/tables/roof-storeys-plans.ts`: its roof meets the attic's floor at
 * y 1551.70 and 5448.30. With the wing it is 5941.70 (x 0 to 5690) and 10398.30. Every figure is worked out in
 * `test/roof-storeys.test.ts` or here.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { runsPast } from "../src/analyze/carried-roof.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import type { AstElement, Point } from "../src/ast.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import {
  applyFixes,
  compile,
  describe as describePlan,
  type Diagnostic,
  impact,
  lint,
  lintReport,
  lintWithCoverage,
  registerElement,
  type ResolvedElement,
  taste,
} from "../src/index.js";
import { lint as playgroundLint } from "../src/lint-path.js";
import { type BuildingContext, buildLintContext } from "../src/lint/context.js";
import type { LintSkipReason } from "../src/lint/coverage.js";
import { faceWork, floorUnassigned } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { roomPastRoofMetered } from "../src/lint/rules/room-past-roof.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { makeVirtualWorld } from "../src/world.js";
import {
  attic,
  cornered,
  dormerEdits,
  dormerPlan,
  edited,
  FIX_TABLE,
  ringed,
  strips,
} from "./tables/room-past-roof-plans.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, TWO_OWN_ROOFS, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const CODE = "W_ROOM_PAST_ROOF";
const EMPTY = "W_FLOOR_UNASSIGNED";
const SKIPS: readonly LintSkipReason[] = ["curved-room-under-roof", "overlapping-roofs", "roof-line-budget"];
const FULL = "at (0,0) size 9000x7000";

const optsOf = (modules?: Record<string, string>) => (modules ? { world: makeVirtualWorld(modules) } : {});

/** One code's findings on a plan that compiles. */
function of(src: string, code = CODE, modules?: Record<string, string>): Diagnostic[] {
  const opts = optsOf(modules);
  expect(compile(src, { ...opts, noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src, opts).filter((d) => d.code === code);
}

/** The rule's coverage skips, each with the rooms it names. */
const skipsOf = (src: string): string[] =>
  lintWithCoverage(src)
    .coverage!.families.find((f) => f.family === "enclosure")!
    .skipped?.filter((s) => SKIPS.includes(s.reason))
    .map((s) => `${s.reason} L${s.level}: ${(s.rooms ?? []).join(", ")}`) ?? [];

/** The lines a message gives: `y 1551.7 (x 0 to 9000)`. */
const linesIn = (d: Diagnostic): string[] => d.message.match(/[xy] [\d.-]+ \([xy] [\d. to-]+\)/g) ?? [];

/** Every finding, compile and lint, as `code@level`, each time it is raised. */
const all = (src: string): string[] =>
  [...compile(src, { noCache: true }).diagnostics, ...lint(src)].map((d) => `${d.code}@${d.level}`).sort();

/** Every element but the attic room as it resolves, storey by storey, without its place in the source. */
const others = (src: string, modules?: Record<string, string>): string[] =>
  resolvePlan(src, optsOf(modules)).levels.flatMap(({ level, ir }) =>
    ir.elements
      .filter((e) => !(e.kind === "room" && e.id === "attic"))
      .map((e) => `${level} ${JSON.stringify(e, (k, v) => (/span$/i.test(k) || k === "line" ? undefined : v))}`),
  );

/** The codes `after` raises more often than `before`. */
function gained(before: string, after: string): string[] {
  const had = all(before);
  return all(after).filter((c) => {
    const i = had.indexOf(c);
    if (i >= 0) had.splice(i, 1);
    return i < 0;
  });
}

describe("the warning", () => {
  it("one per room: every line it passes, the stretch, the storey of the roof and the coordinate to end at", () => {
    const [d, ...more] = of(ringed(FULL));
    expect(more).toEqual([]);
    expect(d!.level).toBe(3);
    expect(d!.message).toBe(
      `"Attic" runs on past the roof: the roof of level 2 meets this floor on the lines y 1551.7 (x 0 to 9000) and ` +
        `y 5448.3 (x 0 to 9000), and the room's floor past them has no headroom at all.`,
    );
    expect(d!.hints![0]).toBe("End the room at y 1552 and y 5448, the first whole millimetre under the roof.");
    expect(d!.hints!.join(" ")).toContain("give this `level` its own `roof`");
    expect(d!.hints!.at(-1)).toContain("no ceiling lining");
    const src = ringed(FULL);
    expect(src.slice(d!.span!.start, d!.span!.end)).toMatch(/^room id=attic /);
  });

  it("each room past a line is named once", () => {
    const src = attic(
      '    room id=a at (0,0) size 4000x7000 label "A" uses storage\n    room id=b at (4000,2000) size 5000x4000 label "B" uses storage\n' +
        '    room id=c at (4000,1552) size 5000x448 label "C" uses storage\n',
    );
    expect(of(src).map((d) => [d.message.slice(0, 3), linesIn(d).length])).toEqual([
      ['"A"', 2],
      ['"B"', 1],
    ]);
  });

  it("0.70 mm past the line is quiet and 1.70 mm is not", () => {
    expect(of(ringed("at (0,1551) size 9000x3897"))).toEqual([]);
    expect(of(ringed("at (0,1550) size 9000x3898")).map(linesIn)).toEqual([["y 1551.7 (x 0 to 9000)"]]);
  });

  it("the attics drawn to their lines are quiet, and so is a storey with a roof of its own", () => {
    for (const src of [GABLE_ATTIC, WING_ATTIC, SECTION_ATTIC, LOW_ATTIC, TWO_OWN_ROOFS]) {
      expect(of(src)).toEqual([]);
      expect(skipsOf(src)).toEqual([]);
    }
    const own = (roof: string) => edited(ringed(FULL), ["    room id=attic", `    roof ${roof}\n    room id=attic`]);
    expect(of(own("overhang 300 wall aw"))).toEqual([]);
    expect(of(own("polygon (-300,-300) (9300,-300) (9300,7300) (-300,7300)"))).toEqual([]);
  });

  it("an unwritten storey height carries no roof, so there is no line", () => {
    expect(of(edited(ringed(FULL), ["height 2570 slab 250", "slab 250"]))).toEqual([]);
  });

  it("a wing that runs in bounds the line: the message gives each line's stretch, and there is no fix", () => {
    const [d, ...more] = of(edited(WING_ATTIC, ["at (0,6200) size 11500x3940", "at (0,4400) size 11500x7540"]));
    expect(more).toEqual([]);
    // The wing's outer plane is at 2550 on its outer face, x 5690, and rises at 20° to this floor, 2570 up:
    // 5690 + 20 / tan 20° = 5744.95 (RM9.485, decision on #2299).
    expect(linesIn(d!)).toEqual([
      "y 5941.7 (x 0 to 5744.95)",
      "y 10398.3 (x 0 to 11500)",
      "x 5744.95 (y 4400 to 5941.7)",
    ]);
    expect(d!.hints![0]).toContain("along the stretch given");
    expect(d!.fixes).toBeUndefined();
    // Over the valley only, x 6000 to 11000 and clear of the far line, it is not past any.
    expect(of(edited(WING_ATTIC, ["at (0,6200) size 11500x3940", "at (6000,4400) size 5000x5000"]))).toEqual([]);
  });

  it("a lining above the floor gives the line, and the message says so", () => {
    /** An upper floor of `height` under a loft: the 45° lining stands at 800 on the inner face, x 0. */
    const under = (height: number) => `plan "Under" {
  units mm
  level 1 "Upper" height ${height} {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=upper at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4
  }
  level 2 "Loft" height 1500 slab 200 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=loft at (-150,-150) size 5300x4800
  }
}
`;
    for (const [height, line, fixes] of [
      [1900, "x 1466.67", 1],
      [2200, "x 1866.67", 1],
      [2600, "x 2400", 0],
    ] as const) {
      const [d, ...more] = of(under(height));
      expect(more).toEqual([]);
      expect(linesIn(d!)[0]).toBe(`${line} (y -150 to 4650)`);
      expect(d!.message).toContain("the roof's lining of level 1");
      expect(d!.hints).toHaveLength(2);
      // At 2600 the two lines leave 200 mm between them.
      expect(d!.fixes ?? []).toHaveLength(fixes);
    }
  });
});

describe("the fix", () => {
  it("keeps size separate when the width touches the keyword", () => {
    const src = ringed("at (0,0) size(9000) x 7000");
    const ds = of(src);
    expect(ds).toHaveLength(1);
    const fixed = applyFixes(src, ds[0]!.fixes!).output;
    expect(fixed).toBe(ringed("at (0,1552) size 9000x3896"));
    expect(of(fixed)).toEqual([]);
    expect(gained(src, fixed)).toEqual([]);
  });

  for (const { name, src, fixed } of FIX_TABLE)
    it(`${name}: ${fixed ?? "no fix"}`, () => {
      const mine = of(src).filter((d) => /"(Attic|Bath|Bay)"/.test(d.message));
      expect(mine).toHaveLength(1);
      // The line's coordinate is in the message with a fix and without one.
      expect(linesIn(mine[0]!).length).toBeGreaterThan(0);
      const fixes = mine[0]!.fixes ?? [];
      if (fixed === null) {
        expect(fixes).toEqual([]);
        return;
      }
      expect(fixes.map((f) => [f.applicability, f.fixId])).toEqual([["machine-applicable", "room-past-roof"]]);
      const out = applyFixes(src, fixes).output;
      const shape = /room id=attic (.*?) label/;
      expect(shape.exec(out)![1]).toBe(fixed);
      // Nothing else in the source moves, the room is quiet, and no other finding appears.
      expect(out.replace(shape, "")).toBe(src.replace(shape, ""));
      expect(of(out)).toEqual([]);
      expect(gained(src, out)).toEqual([]);
      // Nothing moves but the room.
      expect(others(out)).toEqual(others(src));
    });

  it("the check that nothing moves sees a piece that follows the room", () => {
    const src = ringed("at (0,0) size 9000x5000", "    furniture wardrobe in attic centered size 1200x600\n");
    const cut = edited(src, ["at (0,0) size 9000x5000", "at (0,1552) size 9000x3448"]);
    expect(others(cut)).not.toEqual(others(src));
  });

  it("a component of a module, called bare, is read too", () => {
    const src = ringed("at (0,0) size 9000x5000", "    kit()\n").replace(
      "  units mm\n",
      '  units mm\n  import "k.arch": kit\n',
    );
    const module = (drawn: string) => ({
      "k.arch": `plan "K" {\n  component kit() { furniture wardrobe ${drawn} size 1200x600 }\n}\n`,
    });
    expect(of(src, CODE, module("in attic centered")).map((d) => d.fixes)).toEqual([undefined]);
    const free = module("at (1000,3000)");
    const [d] = of(src, CODE, free);
    expect(others(applyFixes(src, d!.fixes!).output, free)).toEqual(others(src, free));
  });

  it("a whole file called bare can name the room through its own private component", () => {
    const src = edited(ringed("at (0,0) size 9000x5000", "    whole()\n"), [
      "  units mm\n",
      '  units mm\n  import "k.arch" as whole\n',
    ]);
    const module = (where: string) => ({
      "k.arch": `plan "K" {
  units mm
  component helper() { furniture wardrobe ${where} size 1200x600 }
  helper()
}
`,
    });
    const follows = module("in attic centered");
    expect(of(src, CODE, follows).map((d) => d.fixes)).toEqual([undefined]);
    const free = module("at (1000,3000)");
    const [d] = of(src, CODE, free);
    const cut = applyFixes(src, d!.fixes!).output;
    expect(others(cut, free)).toEqual(others(src, free));
    expect(others(cut, follows)).not.toEqual(others(src, follows));
  });

  it("a room under another roof's overlap: the message does not say that floor has no headroom", () => {
    const own = "    roof polygon (3000,-300) (6000,-300) (6000,3000) (3000,3000)\n";
    const [d, ...more] = of(ringed(FULL, own));
    expect(more).toEqual([]);
    expect(d!.message).not.toContain("no headroom at all");
    expect(d!.message).toContain("only what the other roof drawn over it covers can have headroom");
    expect(d!.hints!.slice(0, 2).join(" ")).toMatch(/except where the other roof covers the floor\..*room of its own/);
    // A touch is not an overlap.
    expect(of(ringed(FULL, own.replaceAll("3000)", "0)")))[0]!.message).toContain("no headroom at all");
  });

  it("a plugin can follow the first room without writing its name", () => {
    const marker = (fixed: boolean) =>
      registerElement({
        kind: "marker",
        keyword: "marker",
        parse(ctx) {
          return { kind: "marker", id: "", line: ctx.eatKeyword("marker").line } as unknown as AstElement;
        },
        idPrefix: () => "marker",
        resolve(node, ctx) {
          const at = fixed ? { x: 1000, y: 3000 } : ctx.rooms[0]!.at;
          return { kind: "marker", id: ctx.id, at, span: node.span } as unknown as ResolvedElement;
        },
        bounds: (e) => [(e as unknown as { at: Point }).at],
        render: () => [],
        ...(fixed ? { reads: () => ({ exprs: [] }) } : {}),
      });
    const free = ringed("at (0,0) size 9000x5000");
    const src = ringed("at (0,0) size 9000x5000", "    marker\n");
    const fixes = (s: string, fixed: boolean) => {
      const opts = { plugins: [marker(fixed)] };
      expect(compile(s, opts).errors).toEqual([]);
      return lint(s, opts)
        .filter((d) => d.code === CODE)
        .map((d) => d.fixes ?? []);
    };
    expect(fixes(src, false)).toEqual([[]]);
    const [safe] = fixes(src, true);
    expect(safe).toHaveLength(1);
    expect(fixes(free, false).map((fs) => fs.length)).toEqual([1]);
    const cut = applyFixes(src, safe!).output;
    const position = (s: string, fixed: boolean) => {
      const def = marker(fixed);
      const { levels } = resolvePlan(s, { plugins: [def] });
      return def.bounds(levels[1]!.ir.elements.find((e) => e.kind === def.kind)!);
    };
    expect(position(cut, false)).not.toEqual(position(src, false));
    expect(position(cut, true)).toEqual(position(src, true));
  });

  it("an imported room has a warning and no fix", () => {
    const src = attic("    place u() as u at (0,0)\n").replace("  units mm\n", '  units mm\n  import "u.arch" as u\n');
    const modules = { "u.arch": 'plan "U" {\n  units mm\n  room id=attic at (0,0) size 9000x7000 label "Attic"\n}\n' };
    const found = of(src, CODE, modules);
    expect(found.map((d) => [linesIn(d).length, d.fixes])).toEqual([[2, undefined]]);
  });

  it("another room's `uses` that is this room's id does not name this room; a datum in a zone does", () => {
    const beside = (body: string) =>
      attic(`    room id=storage at (0,0) size 5000x7000 label "Attic" uses storage\n${body}\n`);
    const fixes = (src: string) => of(src).map((d) => d.fixes?.length ?? 0);
    expect(fixes(beside('    room id=b at (5000,1552) size 4000x3896 label "B" uses storage'))).toEqual([1]);
    const datum = "    zone z {\n      column at (storage.right - 200,3000) size 200x200\n    }";
    expect(fixes(beside(datum))).toEqual([0]);
  });

  it("a ring 9000 wide on `grid 50`, its edges on 1550: the plan warns until the grid's own step is taken", () => {
    const src = edited(ringed("at (0,1552) size 9000x3896"), ["  units mm", "  units mm\n  grid 50"]);
    expect(of(src)[0]!.hints![0]).toBe(
      "End the room at y 1600 and y 5400, the first multiple of `grid 50` under the roof.",
    );
    expect(of(edited(src, ["at (0,1552) size 9000x3896", "at (0,1600) size 9000x3800"]))).toEqual([]);
  });
});

describe("what is not judged", () => {
  it("a room with a curved edge is a coverage skip", () => {
    for (const shape of [
      "circle at (3000,3500) radius 2500",
      "polygon (0,0) (9000,0) (9000,7000) arc (0,7000) radius 9000",
    ]) {
      expect(of(ringed(shape))).toEqual([]);
      expect(skipsOf(ringed(shape))).toEqual(["curved-room-under-roof L3: Attic"]);
    }
  });

  it("two roofs of one storey over the same floor are a coverage skip", () => {
    const src = edited(ringed(FULL), [
      "    roof overhang 400 wall main",
      "    roof overhang 400 wall main rise up pitch 30 eaves 1250\n    roof overhang 400 wall main",
    ]);
    expect(of(src)).toEqual([]);
    expect(skipsOf(src)).toEqual(["overlapping-roofs L3: Attic"]);
  });

  /** The attic's context, with `roofs` in place of what the storeys give. */
  const contextOf = (src: string, reasons: string[], roofs?: BuildingContext["roofs"]) => {
    const { ir, levels, plan } = resolvePlan(src);
    const { building } = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove })[1]!;
    const skip = (r: string) => void reasons.push(r);
    return buildLintContext(
      levels[1]!.ir,
      DEFAULT_RULESET,
      LINT_RULES,
      { ...building!, ...(roofs ? { roofs } : {}) },
      skip,
    );
  };

  it("past the step budget the rooms not yet read are not judged, and a warning already found stands", () => {
    const src = attic(
      '    room id=a at (0,0) size 4000x7000 label "A" uses storage\n    room id=b at (4000,0) size 5000x7000 label "B" uses storage\n',
    );
    const run = (used: number) => {
      const reasons: string[] = [];
      const ctx = contextOf(src, reasons);
      const { value, steps } = countAnalysisSteps(() => {
        ctx.building.roofs!();
        return 0;
      });
      expect(value).toBe(0);
      expect(steps).toBeGreaterThan(0);
      const counted = countAnalysisSteps(() => roomPastRoofMetered(ctx, used));
      return {
        found: counted.value.length,
        fixes: counted.value.filter((d) => d.fixes).length,
        reasons,
        steps: counted.steps,
      };
    };
    const whole = run(0);
    expect([whole.found, whole.reasons]).toEqual([2, []]);
    expect(run(MAX_EVAL_STEPS - whole.steps)).toMatchObject({ found: 2, reasons: [] });
    // Out of steps in the second room's fix: its warning was proven and stands, without the fix.
    expect(run(MAX_EVAL_STEPS - whole.steps + 1)).toMatchObject({ found: 2, fixes: 1, reasons: ["roof-line-budget"] });
    const first = run(MAX_EVAL_STEPS - whole.steps / 2);
    expect(first.found).toBe(1);
    expect(first.reasons).toEqual(["roof-line-budget"]);
    expect(run(MAX_EVAL_STEPS)).toMatchObject({ found: 0, reasons: ["roof-line-budget"] });
  });

  it("keeps the proof even when the meter cannot finish checking dormer coverage", () => {
    const reasons: string[] = [];
    const read = (start: number, end: number, used = 0) => {
      const ctx = contextOf(dormerPlan("plain", start, end), reasons);
      ctx.building.roofs!();
      return countAnalysisSteps(() => roomPastRoofMetered(ctx, used));
    };
    // Same two lines and four corners. The quiet room spends only the steps to judge both lines.
    const quiet = read(1552, 5448);
    expect(quiet.value).toEqual([]);
    for (const extra of [0, 1]) {
      const { value } = read(0, 7000, MAX_EVAL_STEPS - quiet.steps - extra);
      expect(value.map((d) => d.code)).toEqual([CODE]);
      expect(value[0]!.message).toContain("1551.7");
      expect(value[0]!.message).not.toContain("no headroom");
      expect(value[0]!.fixes).toBeUndefined();
    }
    expect(reasons).toEqual(["roof-line-budget", "roof-line-budget"]);
  });

  it("does not report a crossing while the meter is still checking the roof footprints", () => {
    // Mirrored so the covered bay is on the last line read.
    const reasons: string[] = [];
    const ctx = contextOf(dormerEdits("mirror").extended, reasons);
    ctx.building.roofs!();
    const whole = countAnalysisSteps(() => roomPastRoofMetered(ctx, 0));
    expect(whole.value).toEqual([]);
    expect(reasons).toEqual([]);
    expect(roomPastRoofMetered(ctx, MAX_EVAL_STEPS - whole.steps + 1)).toEqual([]);
    expect(reasons).toEqual(["roof-line-budget"]);
  });

  /** The point tests of the storey's faces that `run` makes: probes, and the inside tests of what covers them. */
  const tested = (ctx: ReturnType<typeof contextOf>, run: () => unknown) => {
    const { probes, coverTests } = faceWork(ctx)!;
    run();
    const after = faceWork(ctx)!;
    return { probes: after.probes - probes, coverTests: after.coverTests - coverTests };
  };

  it.each([8, 20])("%i fixes on one face measure it no more often than one, and pay for every test", (n) => {
    const reasons: string[] = [];
    const ctx = contextOf(strips(n), reasons);
    ctx.building.roofs!();
    const rule = tested(ctx, () => floorUnassigned.check(ctx));
    expect(rule.coverTests).toBeGreaterThan(n * n);
    let run = { value: [] as Diagnostic[], steps: 0 };
    const fix = tested(ctx, () => {
      run = countAnalysisSteps(() => roomPastRoofMetered(ctx, 0));
    });
    expect(run.value.map((d) => d.fixes?.length)).toEqual(Array(n).fill(1));
    // The cuts are harmless, so the face is measured once, with all of them.
    expect(fix.probes).toBeLessThanOrEqual(1.1 * rule.probes);
    expect(fix.coverTests).toBeLessThanOrEqual(1.1 * rule.coverTests);
    expect(run.steps * RING_READS_PER_STEP).toBeGreaterThan(fix.probes + fix.coverTests);
    expect(reasons).toEqual([]);
  });

  it("a check of the fixes that does not fit in the steps left withholds them, and every room is still judged", () => {
    const reasons: string[] = [];
    const ctx = contextOf(strips(20), reasons);
    ctx.building.roofs!();
    const { steps } = countAnalysisSteps(() => roomPastRoofMetered(ctx, 0));
    const fixes = (used: number) => roomPastRoofMetered(ctx, used).map((d) => d.fixes?.length ?? 0);
    expect(fixes(MAX_EVAL_STEPS - steps)).toEqual(Array(20).fill(1));
    const work = tested(ctx, () => expect(fixes(MAX_EVAL_STEPS - steps + 1)).toEqual(Array(20).fill(0)));
    expect(work).toEqual({ probes: 0, coverTests: 0 });
    expect(reasons).toEqual([]);
  });

  it("roofs past the budget: neither rule guesses", () => {
    const src = ringed("at (0,2600) size 9000x2848");
    const reasons: string[] = [];
    const known = contextOf(src, reasons);
    expect(floorUnassigned.check(known)).toHaveLength(1);
    expect(reasons).toEqual([]);
    const unknown = contextOf(src, reasons, () => "budget");
    expect([...floorUnassigned.check(unknown), ...roomPastRoofMetered(unknown, 0)]).toEqual([]);
    expect(reasons).toEqual(["roof-line-budget", "roof-line-budget"]);
  });
});

describe("what else the fix has to leave right", () => {
  const twice = (roofs: string) =>
    edited(ringed("at (0,1600) size 9000x5400", roofs), ["  units mm", "  units mm\n  grid 50"]);
  // Dormers too narrow to stand in at the south edge, whose floor is in no room.
  const slots = (...widths: number[]) =>
    widths
      .map((w, i) => [500 + i * 1500, w] as const)
      .map(([x, w]) => `    roof polygon (${x},0) (${x + w},0) (${x + w},3000) (${x},3000)\n`)
      .join("");

  it("counts the floor already in no room with the floor a coarse grid leaves", () => {
    // Of 8600 × 6600 the strip y 1551.7 to 1600 and 1700 mm of dormers, 1351.7 deep, are empty: 95.2 % is covered.
    // Ending the room at 5400 would leave 48.3 × 8600 more, 94.5 %.
    const src = twice(slots(500, 500, 500, 200));
    expect(of(src, EMPTY)).toEqual([]);
    expect(of(src).map((d) => d.fixes)).toEqual([undefined]);
    // By hand, as the hint says it: the cut is what raises the other warning.
    const cut = edited(src, ["at (0,1600) size 9000x5400", "at (0,1600) size 9000x3800"]);
    expect(of(cut, EMPTY)).toHaveLength(1);
    // With two dormers there is room for it.
    const fewer = twice(slots(500, 500));
    const [d] = of(fewer);
    const out = applyFixes(fewer, d!.fixes!).output;
    expect([...of(out), ...of(out, EMPTY)]).toEqual([]);
  });

  it("withholds fixes that are safe one by one and not together", () => {
    const pair = (a: number, b: number) =>
      edited(twice(slots(500, 500, 500, 100)), [
        'at (0,1600) size 9000x5400 label "Attic" uses storage',
        `at (0,1600) size 4500x${a} label "Attic" uses storage\n    room id=b at (4500,1600) size 4500x${b} label "B" uses storage`,
      ]);
    // 1600 mm of dormers, 1351.7 deep, and 48.3 × 8600 at the near line are empty: 95.5 %. Each cut leaves
    // 48.3 × 4300 more: 95.1 % after one, 94.7 % after both.
    const [both, one, other, none] = [pair(5400, 5400), pair(3800, 5400), pair(5400, 3800), pair(3800, 3800)];
    for (const src of [both, one, other]) expect(of(src, EMPTY)).toEqual([]);
    expect(of(none, EMPTY)).toHaveLength(1);
    expect(of(both).map((d) => d.fixes)).toEqual([undefined, undefined]);
    // With one room ended by hand, the other's cut is the one too many.
    for (const src of [one, other]) expect(of(src).map((d) => d.fixes)).toEqual([undefined]);
    // With two dormers there is room for both: 96.2 %.
    const fewer = edited(both, [slots(500, 500, 500, 100), slots(500, 500)]);
    const found = of(fewer);
    expect(found.map((d) => d.fixes?.length)).toEqual([1, 1]);
    const out = applyFixes(
      fewer,
      found.flatMap((d) => d.fixes!),
    ).output;
    expect([...of(out), ...of(out, EMPTY)]).toEqual([]);
  });

  it("keeps the fix of a room that only stands in the notch of the face", () => {
    // The hall is an L round room A, walled off from it. Of its 41.9 m² the dormers, 1200 × 1351.7, and 48.3 × 8600
    // at the near line are empty, 95.1 %; its cut leaves 48.3 × 4250 more, 94.6 %.
    const src = edited(twice(slots(500, 500, 200)), [
      'room id=attic at (0,1600) size 9000x5400 label "Attic" uses storage',
      'room id=attic polygon (0,1600) (9000,1600) (9000,3500) (4500,3500) (4500,7000) (0,7000) label "Hall" uses storage\n' +
        '    room id=a at (4500,3500) size 4500x3500 label "A" uses storage\n' +
        "    wall id=cross partition thickness 100 { (4500,7000) (4500,3500) (9000,3500) }",
    ]);
    expect(of(src, EMPTY)).toEqual([]);
    const found = of(src);
    expect(found.map((d) => [/"(\w+)"/.exec(d.message)![1], d.fixes?.length ?? 0])).toEqual([
      ["Hall", 0],
      ["A", 1],
    ]);
    const out = applyFixes(src, found[1]!.fixes!).output;
    expect(out).toContain('at (4500,3500) size 4500x1900 label "A"');
    expect(of(out, EMPTY)).toEqual([]);
    expect(of(edited(src, ["(4500,7000) (0,7000)", "(4500,5400) (0,5400)"]), EMPTY)).toHaveLength(1);
  });

  it("withholds a cut that joins two strips into a place to stand, whatever the share", () => {
    const src = cornered("at (700,0) size 700x2800");
    expect(of(src, EMPTY)).toEqual([]);
    expect(of(src).find((d) => d.message.startsWith('"Attic"'))!.fixes).toBeUndefined();
    const [d, ...more] = of(cornered("at (700,2100) size 700x700"), EMPTY);
    expect(more).toEqual([]);
    expect(d!.message).toContain("in one piece a person could stand in");
  });

  it("reads only the components a bare call reaches", () => {
    const opaque = registerElement({
      kind: "marker",
      keyword: "marker",
      parse: (ctx) => ({ kind: "marker", id: "", line: ctx.eatKeyword("marker").line }) as unknown as AstElement,
      idPrefix: () => "marker",
      resolve: (node, ctx) =>
        ({ kind: "marker", id: ctx.id, at: ctx.rooms[0]!.at, span: node.span }) as unknown as ResolvedElement,
      bounds: (e) => [(e as unknown as { at: Point }).at],
      render: () => [],
    });
    const fixes = (call: string) => {
      const src = edited(ringed(FULL, `    ${call}\n`), [
        "  level 2 ",
        "  component plain() { column at (1000,3000) size 200x200 }\n" +
          "  component follows() { marker }\n  component outer() { follows() }\n" +
          "  component named() { furniture wardrobe in attic centered size 1200x600 }\n  level 2 ",
      ]);
      const opts = { plugins: [opaque] };
      expect(compile(src, opts).errors).toEqual([]);
      return lint(src, opts)
        .filter((d) => d.code === CODE)
        .map((d) => d.fixes?.length ?? 0);
    };
    expect(fixes("plain()")).toEqual([1]);
    for (const call of ["follows()", "outer()", "named()", "if true { outer() }"]) expect(fixes(call)).toEqual([0]);
  });
});

describe("another roof that is itself below this floor in part", () => {
  const BAY = '    room id=bay at (3000,0) size 3000x1552 label "Bay" uses storage\n';
  const beside = (roof: string) =>
    edited(ringed("at (0,1552) size 9000x3896", BAY), [
      "    roof overhang 400 wall main",
      `    roof polygon (3000,0) (6000,0) (6000,3000) (3000,3000) ${roof}\n    roof overhang 400 wall main`,
    ]);
  const between = (roof: string) =>
    edited(
      ringed("at (0,1552) size 9000x3896", BAY),
      ["height 2570 slab 250", "height 2170 slab 250"],
      [
        "  level 3 ",
        '  level 3 "Mid" height 400 slab 200 {\n    room id=mid at (0,3000) size 9000x1000\n' +
          `    roof polygon (3000,0) (6000,0) (6000,3000) (3000,3000) ${roof}\n  }\n  level 4 `,
      ],
    );
  const bay = (src: string) => of(src).filter((d) => d.message.includes('"Bay"'));

  it("a dormer of the lower storey covers only the floor it stands above", () => {
    // 1900 at y 0 and 37° up: level with this floor, 2570 up, at y 670 / tan 37° = 889.1.
    const low = beside("rise down pitch 37 eaves 1900");
    expect(bay(low)).toHaveLength(1);
    expect(bay(low)[0]!.message).toContain("only what the other roof drawn over it covers can have headroom");
    expect(bay(low)[0]!.fixes).toBeUndefined();
    // Drawn from that height on, the bay is under the dormer.
    const at = (y: number) => edited(low, ["at (3000,0) size 3000x1552", `at (3000,${y}) size 3000x${1552 - y}`]);
    expect(bay(at(890))).toEqual([]);
    expect(bay(at(880))).toHaveLength(1);
    // Wholly above the floor, or with no planes to tell, it covers the bay as drawn.
    for (const roof of ["rise down pitch 37 eaves 2600", ""]) expect(bay(beside(roof))).toEqual([]);
    // Wholly below it, it covers nothing.
    expect(bay(beside("rise down pitch 5 eaves 1900"))[0]!.message).toContain("no headroom at all");
  });

  it("so does a roof of a storey between", () => {
    // The attic drawn on into the bay. 50 at y 0 and 1° up over 3000 mm is 102.4, under the 400 of its storey.
    const bayed = (roof: string) =>
      edited(between(roof), [
        "at (0,1552) size 9000x3896",
        "polygon (0,1552) (3000,1552) (3000,0) (6000,0) (6000,1552) (9000,1552) (9000,5448) (0,5448)",
      ]).replace(BAY, "");
    expect(of(bayed("rise down pitch 1 eaves 50")).map((d) => d.message)).toEqual([
      expect.stringContaining("no headroom at all"),
    ]);
    expect(of(bayed("rise down pitch 1 eaves 500"))).toEqual([]);
    expect(of(bayed(""))).toEqual([]);
  });

  describe("a room that stands wholly on roofs of a storey between is not judged by the roof further down", () => {
    const top = (roof: string, shape = FULL) =>
      edited(
        ringed(shape),
        ["height 2570 slab 250", "height 2170 slab 250"],
        [
          "  level 3 ",
          `  level 3 "Mid" height 400 slab 200 {\n    room id=mid at (0,3000) size 9000x1000\n${roof}  }\n  level 4 `,
        ],
      );
    // 50 at y 0 and 1° up over 7000 mm is 172.2, under the 400 of its storey; 5° up is 662.4, above it from y 4001 on.
    const deck = (ring: string, pitch = 1) => `    roof polygon ${ring} rise down pitch ${pitch} eaves 50\n`;
    const WHOLE = "(0,0) (9000,0) (9000,7000) (0,7000)";
    const LEFT = "(0,0) (4500,0) (4500,7000) (0,7000)";
    const CUT = "at (0,1552) size 9000x3896";

    it.each([
      ["one roof", deck(WHOLE)],
      ["one roof, partly above the floor", deck(WHOLE, 5)],
      ["two halves", deck(LEFT) + deck("(4500,0) (9000,0) (9000,7000) (4500,7000)")],
      ["two roofs that overlap", deck(LEFT) + deck("(4000,0) (9000,0) (9000,7000) (4000,7000)")],
      [
        "two outlines along a slant",
        "    roof polygon (0,0) (4000,0) (5000,7000) (0,7000)\n    roof polygon (4000,0) (9000,0) (9000,7000) (5000,7000)\n",
      ],
    ])("%s", (_name, roofs) => {
      expect(of(top(roofs))).toEqual([]);
      // The floor that is then no strip without headroom needs a room: 8600 × 1351.7 on each side.
      expect(
        of(top(roofs, CUT))
          .concat(of(top(roofs, CUT), EMPTY))
          .map((d) => `${d.code} ${/[\d.]+ m²/.exec(d.message)![0]}`),
      ).toEqual([`${EMPTY} 23.25 m²`]);
    });

    it("roofs that leave some of the room out do not settle it", () => {
      for (const roofs of ["", deck(LEFT), deck(LEFT) + deck("(4600,0) (9000,0) (9000,7000) (4600,7000)")]) {
        expect(of(top(roofs))).toHaveLength(1);
        expect(of(top(roofs, CUT), EMPTY)).toEqual([]);
      }
    });
  });

  it("a mono-pitch roof on a ring that rises above the floor only over its overhang covers none of it", () => {
    // 30° up over 1400 mm from eaves 1600 is 2408.3 at the far centreline, under the 2570, and 2697 at the outline.
    const lean = (eaves: number) =>
      edited(ringed("at (0,1552) size 9000x3896", BAY.replace("3000x1552", "3000x1400")), [
        "    roof overhang 400 wall main",
        "    wall id=lean exterior thickness 200 { (3000,0) (6000,0) (6000,1400) (3000,1400) close }\n" +
          `    roof overhang 400 wall lean rise down pitch 30 eaves ${eaves}\n    roof overhang 400 wall main`,
      ]);
    expect(bay(lean(1600)).map((d) => d.message)).toEqual([expect.stringContaining("no headroom at all")]);
    expect(bay(lean(2600))).toEqual([]);
  });

  it("the floor under the part below this floor is assigned, and the rest still needs a room", () => {
    const src = edited(beside("rise down pitch 37 eaves 1900"), [BAY, ""]);
    // 3000 × (1551.7 − 889.1), and the 0.3 mm to the rounded edge across the rest of the ring.
    expect(of(src, EMPTY).map((d) => /[\d.]+ m²/.exec(d.message)![0])).toEqual(["1.99 m²"]);
  });
});

describe("a strip with no entry among the covers", () => {
  it("counts as past the line; one written down as covered does not", () => {
    const { levels } = resolvePlan(ringed(FULL));
    const roofs = roofsAbove(levels)(1);
    if (!roofs || typeof roofs === "string") throw new Error("no roofs");
    const [c] = roofs.layers.flatMap((l) => l.flatMap((r) => r.carried ?? []));
    const room = [
      { x: 0, y: 0 },
      { x: 9000, y: 0 },
      { x: 9000, y: 7000 },
      { x: 0, y: 7000 },
    ];
    expect(c!.lines).toHaveLength(2);
    for (const line of c!.lines) {
      const strips = c!.strips.map((b) => [b, "covered"] as const);
      expect(runsPast(c!, line, room, new Map(strips))).toBe(false);
      expect(runsPast(c!, line, room, new Map())).toBe(true);
      expect(runsPast(c!, line, room, roofs.floor().past)).toBe(true);
    }
    // The strip a nearer roof covers whole is written down as covered, and only it.
    const own = resolvePlan(ringed(FULL, "    roof polygon (0,0) (9000,0) (9000,2000) (0,2000)\n")).levels;
    const read = roofsAbove(own)(1);
    if (!read || typeof read === "string") throw new Error("no roofs");
    expect([...read.floor().past.values()].map((v) => v === "covered").sort()).toEqual([false, true]);
  });
});

describe("every reader of lint gets the roofs", () => {
  const src = ringed(FULL);
  const names = (x: unknown): boolean => JSON.stringify(x).includes(CODE);

  it.each([
    ["lint()", () => lint(src)],
    ["the playground's and its worker's lint (src/lint-path.ts)", () => playgroundLint(src)],
    ["lintWithCoverage(), which tools/editor-host runs", () => lintWithCoverage(src).diagnostics],
    ["lintReport(), the CLI's and the hosted check's", () => lintReport(src)],
    ["impact()", () => impact(ringed("at (0,1552) size 9000x3896"), src)],
    ["taste()", () => taste(src)],
  ])("%s", (_name, read) => {
    expect(names(read())).toBe(true);
  });

  it("a context built without them throws, never reading as a storey no roof is carried onto", () => {
    const { ir, levels } = resolvePlan(src);
    const [lower, upper] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
    expect(lower!.building!.roofs).toBeUndefined();
    expect(() => upper!.building!.roofs!()).toThrow("without the roof reader");
  });
});

describe("W_FLOOR_UNASSIGNED beside the line", () => {
  it("the closed ring repeated and the room ended at the lines: the floor past them is assigned", () => {
    // Inside the walls, 8600 × 6600; past the lines 2 × (1551.7 − 200) × 8600 = 23.25 m² in no room.
    const src = ringed("at (0,1552) size 9000x3896");
    expect(of(src, EMPTY)).toEqual([]);
    // Without the roof below the same storey is reported.
    expect(of(edited(src, ["height 2570 slab 250", "slab 250"]), EMPTY)).toHaveLength(1);
  });

  it("floor under the roof that no room takes is still reported, at its own area", () => {
    const [d, ...more] = of(ringed("at (0,2600) size 9000x2848"), EMPTY);
    expect(more).toEqual([]);
    // 8600 × (2600 − 1551.7).
    expect(d!.message).toContain("9.02 m²");
  });

  it("a strip another roof covers in full is not assigned; one it only touches is", () => {
    const own = (y0: number, y1: number) =>
      ringed("at (0,1552) size 9000x3896", `    roof polygon (0,${y0}) (9000,${y0}) (9000,${y1}) (0,${y1})\n`);
    // The south strip inside the walls: 8600 × 1352, up to the room.
    expect(of(own(-300, 3000), EMPTY).map((d) => /[\d.]+ m²/.exec(d.message)![0])).toEqual(["11.63 m²"]);
    expect(of(own(1552, 3000), EMPTY)).toEqual([]);
  });

  it("cuts out a triangle by its outline and two overlapping dormers by their union", () => {
    const area = (...rings: string[]) =>
      of(ringed("at (0,1552) size 9000x3896", rings.map((r) => `    roof polygon ${r}\n`).join("")), EMPTY).map(
        (d) => /[\d.]+ m²/.exec(d.message)![0],
      );
    // Half of 3000 × 1352, then two 2000 × 1352 roofs sharing a metre.
    expect(area("(3000,200) (6000,200) (4500,1552)")).toEqual(["2.03 m²"]);
    expect(
      area("(3000,200) (5000,200) (5000,1552) (3000,1552)", "(4000,200) (6000,200) (6000,1552) (4000,1552)"),
    ).toEqual(["4.06 m²"]);
  });

  it("the sloping edges of a dormer leave the corners of a rectangular bay uncovered", () => {
    const roof = "    roof polygon (3000,1552) (4500,200) (6000,1552)\n";
    const bay = (tip: string) =>
      ringed(`polygon (0,1552) (3000,1552) ${tip} (6000,1552) (9000,1552) (9000,5448) (0,5448)`, roof);
    expect(of(bay("(3000,200) (6000,200)")).map((d) => d.fixes)).toEqual([undefined]);
    const trimmed = bay("(4500,200)");
    expect([...of(trimmed), ...of(trimmed, EMPTY), ...skipsOf(trimmed)]).toEqual([]);
  });

  it("a nearer roof can cover a whole strip without covering the whole room", () => {
    const src = ringed("at (0,0) size 9000x5448", "    roof polygon (0,0) (9000,0) (9000,2000) (0,2000)\n");
    expect([...of(src), ...of(src, EMPTY), ...skipsOf(src)]).toEqual([]);
  });

  for (const frame of ["plain", "mirror", "turn"] as const) {
    const plans = dormerEdits(frame);
    const quiet = (src: string) => {
      expect([...of(src), ...of(src, EMPTY)]).toEqual([]);
      expect(skipsOf(src)).toEqual([]);
    };

    for (const [name, before, after, hint] of [
      ["extend the attic into the bay", plans.cut, plans.extended, 'Extend "Attic"'],
      ["draw a bay under the lower storey's dormer", plans.lower, plans.below, "draw a room"],
      ["extend under a dormer on a storey between", plans.middle, plans.above, 'Extend "Attic"'],
      ["draw a single bay under two overlapping roofs", plans.two, plans.split, "draw a room"],
    ] as const) {
      it(`${name} (${frame})`, () => {
        expect(of(before)).toEqual([]);
        expect(of(before, EMPTY).map((d) => d.hints![0])).toEqual([expect.stringContaining(hint)]);
        quiet(after);
      });
    }

    it(`trim a room wholly past the line to the dormer outline (${frame})`, () => {
      expect(of(plans.whole).map((d) => d.hints![0])).toEqual([expect.stringContaining("trim the room")]);
      quiet(plans.trimmed);
    });

    it(`one millimetre wider than the cover still warns, even where the roofs overlap (${frame})`, () => {
      for (const [wide, trimmed] of [
        [plans.wide, plans.extended],
        [plans.overwide, plans.split],
      ] as const) {
        expect(of(wide).map((d) => d.fixes)).toEqual([undefined]);
        quiet(trimmed);
      }
    });

    it(`only the uncovered line is named when the attic crosses both (${frame})`, () => {
      const [d, ...more] = of(plans.far);
      expect(more).toEqual([]);
      expect(linesIn(d!)).toHaveLength(1);
      expect(d!.message).toContain(frame === "mirror" ? "y 1551.7" : frame === "turn" ? "x -5448.3" : "y 5448.3");
      expect(applyFixes(plans.far, d!.fixes!).output).toBe(plans.extended);
      quiet(plans.extended);
    });

    it(`a room wholly past the line has 3 of its 3.6 metres under a dormer (${frame})`, () => {
      const src = dormerPlan(frame, 0, 1500, false, 2700);
      const [d, ...more] = of(src);
      expect(more).toEqual([]);
      expect(d!.message).toContain("only what the other roof drawn over it covers can have headroom");
      expect(d!.hints![0]).toContain("Keep the part under the other roof");
      expect(d!.hints!.join(" ")).not.toMatch(/None of the room|take it out/);
      expect(d!.fixes).toBeUndefined();
    });

    it(`a dormer at one edge leaves the fix at the other edge safe (${frame})`, () => {
      const src = dormerPlan(frame, 1552, 7000, true);
      const found = of(src);
      expect(found.map((d) => d.fixes?.length)).toEqual([1]);
      const out = applyFixes(src, found[0]!.fixes!).output;
      expect(out).toBe(dormerPlan(frame, 1552, 5448, true));
      expect([...of(out), ...of(out, EMPTY), ...gained(src, out)]).toEqual([]);
      expect(others(out)).toEqual(others(src));
      expect(of(dormerPlan(frame, 0, 5448)).map((d) => d.fixes)).toEqual([undefined]);
    });

    it(`only the dormer needs a room after following the hint (${frame})`, () => {
      const start = dormerPlan(frame, 0, 7000);
      expect(of(start).map((d) => d.hints![1])).toEqual([expect.stringContaining("room of its own")]);
      const cut = dormerPlan(frame, 1552, 5448);
      // 3 m wide, from the inner face at 200 to the roof line at 1551.70,
      // plus the two rounding gaps of 0.30 mm across the whole face.
      expect(of(cut, EMPTY).map((d) => d.message)).toEqual([expect.stringContaining("4.06 m²")]);
      const split = dormerPlan(frame, 1552, 5448, true);
      expect([...of(split), ...of(split, EMPTY)]).toEqual([]);
      expect(skipsOf(split)).toEqual([]);
    });
  }

  it("beside a valley the floor is not assigned", () => {
    const ring = "    wall id=up exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }\n";
    const src = edited(
      WING_ATTIC.replace(/ {4}wall id=gw .*\n {4}wall id=ge .*\n/, ring).replace(/ {4}window id=wa .*\n/, ""),
      ["at (0,6200) size 11500x3940", "at (0,5942) size 11500x4456"],
    );
    expect(of(src)).toEqual([]);
    const [d, ...more] = of(src, EMPTY);
    expect(more).toEqual([]);
    // (11290 − 5744.95) × (5942 − 4610) = 7.386 m²: what the wing's roof stands over above this floor, from its own
    // 0 m line, 5690 + 20 / tan 20°, to the inner face (RM9.485, decision on #2299).
    expect(d!.message).toContain("7.39 m²");
  });

  describe("beside a mono-pitch wing too low to stand under (card RM9.435)", () => {
    const beside = (planes: string) => {
      const ring = "    wall id=up exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }\n";
      return edited(
        WING_ATTIC.replace(/ {4}wall id=gw .*\n {4}wall id=ge .*\n/, ring).replace(/ {4}window id=wa .*\n/, ""),
        ["at (0,6200) size 11500x3940", "at (0,5942) size 11500x4456"],
        ["ridge y pitch 20 eaves 2550 ceiling 2100 flat 2240", planes],
      );
    };
    const areas = (src: string) => of(src, EMPTY).map((d) => /[\d.]+ m²/.exec(d.message)![0]);
    const T10 = Math.tan((10 * Math.PI) / 180);
    // The main roof's outer plane, from 1250 at the outer face y 4190, meets the attic floor, 2570 up, at y 5941.70.
    const LINE = 4190 + 1320 / Math.tan((37 * Math.PI) / 180);
    // The wing's, from its outer face at y −210, run on to that line, is 1000 mm above the floor from this `eaves` on.
    const LEVEL = 3570 - (LINE + 210) * T10;

    it("the floor beside it is reported to no room", () => {
      expect(LINE).toBeCloseTo(5941.7, 1);
      // 215 mm at the line, where it is highest.
      expect(1700 + (LINE + 210) * T10 - 2570).toBeCloseTo(214.7, 0);
      for (const planes of ["rise down pitch 10 eaves 1700", "rise down pitch 10 eaves 1700 ceiling 1600"])
        expect([...areas(beside(planes)), ...of(beside(planes)), ...skipsOf(beside(planes))]).toEqual([]);
    });

    it("from 1000 mm at the main roof's line on it is floor to give a room, a millimetre either side", () => {
      const under = Math.floor(LEVEL);
      expect(LEVEL).toBeCloseTo(2485.28, 1);
      expect(areas(beside(`rise down pitch 10 eaves ${under}`))).toEqual([]);
      expect(areas(beside(`rise down pitch 10 eaves ${under + 1}`))).toEqual(["7.46 m²"]);
    });

    it("the same where the main roof has a wall dormer below this floor", () => {
      const dormered = (planes: string) =>
        edited(beside(planes), [
          "ceiling 1340 flat 2240",
          "ceiling 1340 flat 2240 dormer down 2000 4000 eaves 2000 pitch 5",
        ]);
      expect(areas(dormered(`rise down pitch 10 eaves ${Math.floor(LEVEL)}`))).toEqual([]);
      expect(areas(dormered(`rise down pitch 10 eaves ${Math.ceil(LEVEL)}`))).toEqual(["7.46 m²"]);
    });

    it.each([890, 892, 893])("a room over that floor is told nothing beside the wing: `eaves %i`", (eaves) => {
      const src = edited(
        WING_ATTIC,
        ["pitch 37 eaves 1250 ceiling 1340 flat 2240", "pitch 37 eaves 1250"],
        ["ridge y pitch 20 eaves 2550 ceiling 2100 flat 2240", `rise down pitch 20 eaves ${eaves}`],
        ["at (0,6200) size 11500x3940", "at (0,4400) size 11500x7540"],
      );
      // Level with the floor at the shared centreline near 892, and some 559 mm above it at the main roof's line.
      const [d, ...more] = of(src);
      expect(more).toEqual([]);
      expect(d!.message).toContain("y 5941.7 (x 0 to 5690)");
      const rooms = describePlan(src, { facts: ["headroom"] }).levels!.flatMap((l) => l.headroom?.rooms ?? []);
      // The headroom fact does read the wing's roof there (RM9.475): past the line 26.5 m² have none, and beside the
      // shared centreline the strip, 5810 long, that is still under the floor.
      const under = Math.max((2570 - eaves) / Math.tan((20 * Math.PI) / 180) - 210 - 4400, 0);
      const attic = rooms.find((r) => r.id === "attic")!;
      expect(attic.no_headroom_m2).toBeCloseTo(((5690 + 11500) * 1541.7 + 5810 * under) / 1e6, 2);
      expect(attic.uncovered_m2).toBeUndefined();
    });
  });
});
