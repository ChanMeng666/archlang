/**
 * `W_OPENING_ABOVE_LINING`, `W_OPENING_ABOVE_ROOF` and the coverage skips beside them: an opening's written
 * head against the declared slopes over it, across its whole width.
 *
 * Every height is worked out by hand. The shell's inner faces are x 0 to 6000 and y 0 to 4000 and its walls
 * are 200 mm thick, so its outer faces are x -200 and 6200. With `ridge y pitch 45 eaves 1200 ceiling 1000` a
 * millimetre of run is a millimetre of rise: over x the lining stands at 1000 + min(x, 6000 - x), and the
 * roof at 1200 at the outer faces, 1400 + min(x, 6000 - x) in all.
 */
import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { makeFrame, tp } from "../src/frame.js";
import { applyFixes, compile, type Diagnostic, lint, lintWithCoverage } from "../src/index.js";
import { resolveAll } from "../src/ir.js";
import { buildLintContext } from "../src/lint/context.js";
import type { LintSkipReason } from "../src/lint/coverage.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { openingHeadMetered, openingHeadSlope } from "../src/lint/rules/opening-head.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { parse } from "../src/parser.js";
import { makeVirtualWorld } from "../src/world.js";

const LINING = "W_OPENING_ABOVE_LINING";
const ROOF = "W_OPENING_ABOVE_ROOF";
const SKIPS: readonly LintSkipReason[] = ["no-roof-plane", "roof-junction", "curved-opening-host", "slope-budget"];

const plan = (body: string) => `plan "Heads" {\n  units mm\n${body}\n}\n`;
const SHELL = `  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom`;
const GABLE = "  roof overhang 500 ridge y pitch 45 eaves 1200 ceiling 1000";
/** A window in the top wall, a gable end: `x` its centre. */
const top = (x: number, width: number, head: number | string) =>
  `  window id=v1 at (${x},-100) width ${width} sill 300 head ${head}`;

const opts = (modules?: Record<string, string>) => (modules ? { world: makeVirtualWorld(modules) } : {});

/** The two codes' findings on a plan that compiles, and the skips beside them with the rooms they name. */
function read(src: string, modules?: Record<string, string>): { found: Diagnostic[]; skips: string[] } {
  const errors = compile(src, opts(modules)).diagnostics.filter((d) => d.severity === "error");
  expect(errors).toEqual([]);
  const r = lintWithCoverage(src, opts(modules));
  const family = r.coverage!.families.find((f) => f.family === "openings")!;
  return {
    found: r.diagnostics.filter((d) => d.code === LINING || d.code === ROOF),
    skips: (family.skipped ?? [])
      .filter((s) => SKIPS.includes(s.reason))
      .map((s) => `${s.reason}: ${(s.rooms ?? []).join(", ")}`),
  };
}

/** `code width-in-conflict of width, height there, place, excess`, off the message. */
function brief(d: Diagnostic): string {
  const m = d.message;
  const over = /over (?:(\d+) mm of its|its whole) (\d+) mm width/.exec(m)!;
  const down = /down to (-?\d+) mm at \((-?\d+), (-?\d+)\) \((\d+) mm too high\)/.exec(m)!;
  return `${d.code === LINING ? "lining" : "roof"} ${over[1] ?? over[2]}/${over[2]} z ${down[1]} at ${down[2]},${down[3]} +${down[4]}`;
}
const briefs = (src: string, modules?: Record<string, string>) => read(src, modules).found.map(brief);

describe("openings after a roof replacement", () => {
  const old = "  roof overhang 500 ridge y pitch 26 eaves 900 ceiling 600 status demolish";
  const body = `${SHELL}\n${top(1500, 1000, 2600)}`;

  it("checks both heights on the new slope without a junction or an extra skip", () => {
    const next = `${body}\n${GABLE} status new`;
    const only = read(plan(next));
    expect(only.found.map((d) => d.code)).toEqual([LINING, ROOF]);
    expect(only.skips).toEqual([]);
    expect(read(plan(`${next}\n${old}`))).toEqual(only);
  });

  it("spends no slope steps when the only roof and its skylight come out", () => {
    const src = plan(
      `  height 2600\n${body}\n${old}\n  roof_window at (1500,2000) width 680 length 980 status demolish`,
    );
    expect(read(src)).toEqual({ found: [], skips: [] });
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES);
    expect(countAnalysisSteps(() => openingHeadMetered(ctx, 0)).steps).toBe(0);
  });
});

describe("the lining on the room side", () => {
  it("one jamb too high and the other fine: the low jamb is found, not the centre", () => {
    // Jambs at x 1000 and 2000: the lining is 2000 and 3000 there, 2500 at the centre, against a 2100 head.
    const src = plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${GABLE}`);
    const { found, skips } = read(src);
    expect(found.map(brief)).toEqual(["lining 100/1000 z 2000 at 1000,-100 +100"]);
    expect(found[0]!.message).toBe(
      'The window of "Attic" has its head above the sloped ceiling: the head is at 2100 mm, and over 100 mm of its ' +
        "1000 mm width the ceiling lining is lower, down to 2000 mm at (1000, -100) (100 mm too high).",
    );
    expect(src.slice(found[0]!.span!.start, found[0]!.span!.end)).toBe(top(1500, 1000, 2100).trim());
    expect(found[0]!.fixes).toBeUndefined();
    expect(skips).toEqual([]);
  });

  it("the other jamb, on the far side of the ridge", () => {
    expect(briefs(plan(`${SHELL}\n${top(4500, 1000, 2100)}\n${GABLE}`))).toEqual([
      "lining 100/1000 z 2000 at 5000,-100 +100",
    ]);
  });

  it("both jambs too high and the middle fine", () => {
    // Jambs at 500 and 5500, the lining 1500 at each: under 2100 for 600 mm in from either.
    expect(briefs(plan(`${SHELL}\n${top(3000, 5000, 2100)}\n${GABLE}`))).toEqual([
      "lining 1200/5000 z 1500 at 500,-100 +600",
      // The roof is 400 mm higher, 1900 at each jamb: under 2100 for 200 mm in from either.
      "roof 400/5000 z 1900 at 500,-100 +200",
    ]);
  });

  it("a high window under the ridge is legal up to the millimetre", () => {
    // Jambs at 2000 and 4000: the lining is exactly 3000 at both.
    expect(read(plan(`${SHELL}\n${top(3000, 2000, 3000)}\n${GABLE}`))).toEqual({ found: [], skips: [] });
    const [d] = read(plan(`  height 4000\n${SHELL}\n${top(3000, 2000, 3001)}\n${GABLE}`)).found;
    expect(brief(d!)).toBe("lining 2/2000 z 3000 at 2000,-100 +1");
  });

  it("a flat collar is read as flat, and the crossing into it is read", () => {
    // The collar stands at 2200 from x 1200 on. Jambs at 1000 (2000) and 3000 (2200).
    const roof = `${GABLE} flat 2200`;
    expect(briefs(plan(`${SHELL}\n${top(2000, 2000, 2200)}\n${roof}`))).toEqual([
      "lining 200/2000 z 2000 at 1000,-100 +200",
    ]);
    expect(briefs(plan(`${SHELL}\n${top(2000, 1600, 2200)}\n${roof}`))).toEqual([]);
    expect(briefs(plan(`${SHELL}\n${top(2000, 1600, 2250)}\n${roof}`))).toEqual([
      "lining 1600/1600 z 2200 at 1200,-100 +50",
    ]);
  });

  it("a partition has a lining on both faces, and the lower one is named", () => {
    // Faces at x 1950 and 2050: 2950 and 3050. The partition is no junction of the roof with a wing.
    const src = (head: number) =>
      plan(`  height 4000
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  wall id=mid partition thickness 100 { (2000,-100) (2000,4100) }
  room id=a at (-100,-100) size 2100x4200 label "A"
  room id=b at (2000,-100) size 4100x4200 label "B"
  door id=d1 at (2000,2000) width 900 head ${head}
${GABLE}`);
    const { found, skips } = read(src(2960));
    expect(found.map(brief)).toEqual(["lining 900/900 z 2950 at 2000,1550 +10"]);
    expect(found[0]!.message).toContain('The door between "A" and "B"');
    expect(skips).toEqual([]);
    expect(briefs(src(2950))).toEqual([]);
  });

  it("a wall at an angle to the slope is read along itself", () => {
    // The centreline x = y from (1000,1000); 100 mm thick, so the face nearer x 0 stands 50/√2 = 35.36 mm
    // lower in x. Centre 2000, half the width 500·√2/2 = 353.55: the low jamb's face is at x 1611.09, so 2611.09.
    const src = plan(`  height 4000
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  wall id=slant partition thickness 100 { (1000,1000) (3000,3000) }
  opening id=o1 on slant at center width 1000 head 2700
${GABLE}`);
    expect(briefs(src)).toEqual(["lining 126/1000 z 2611 at 1646,1646 +89"]);
  });
});

describe("the roof over the wall", () => {
  it("a head through the roof and the lining raises both, each with its own figures", () => {
    // x 500 to 1500: lining 1500 to 2500, roof 1900 to 2900, against 2000.
    const { found } = read(plan(`${SHELL}\n${top(1000, 1000, 2000)}\n${GABLE}`));
    expect(found.map(brief)).toEqual([
      "lining 500/1000 z 1500 at 500,-100 +500",
      "roof 100/1000 z 1900 at 500,-100 +100",
    ]);
    expect(found[1]!.message).toBe(
      'The window of "Attic" has its head above the roof: the head is at 2000 mm, and over 100 mm of its 1000 mm width ' +
        "the roof plane is lower, down to 1900 mm at (500, -100) (100 mm too high).",
    );
  });

  it("a head between the two planes is a lining conflict only", () => {
    expect(briefs(plan(`${SHELL}\n${top(1000, 1000, 1800)}\n${GABLE}`))).toEqual([
      "lining 300/1000 z 1500 at 500,-100 +300",
    ]);
  });

  it("in a bearing wall the roof is lowest at the outer face, and that governs", () => {
    // Over the left wall the roof climbs from 1200 outside to 1400 inside, so 1300 is through it.
    const left = (head: number) =>
      plan(
        `${SHELL}\n  window id=v1 at (-100,2000) width 1000 sill 300 head ${head}\n  roof overhang 500 ridge y pitch 45 eaves 1200`,
      );
    expect(briefs(left(1300))).toEqual(["roof 1000/1000 z 1200 at -100,2500 +100"]);
    expect(briefs(left(1200))).toEqual([]);
  });

  it("every kind of opening is read", () => {
    const at = (kind: string) => plan(`${SHELL}\n  ${kind} id=v1 at (1500,-100) width 1000 head 2100\n${GABLE}`);
    for (const kind of ["door", "window", "opening"])
      expect(briefs(at(kind)), kind).toEqual(["lining 100/1000 z 2000 at 1000,-100 +100"]);
  });
});

describe("each declared form", () => {
  it("a mono-pitch, rising either way", () => {
    expect(
      briefs(
        plan(`${SHELL}\n${top(1500, 1000, 2100)}\n  roof overhang 500 rise right pitch 45 eaves 1200 ceiling 1000`),
      ),
    ).toEqual(["lining 100/1000 z 2000 at 1000,-100 +100"]);
    expect(
      briefs(
        plan(`${SHELL}\n${top(1500, 1000, 2100)}\n  roof overhang 500 rise left pitch 45 eaves 1200 ceiling 1000`),
      ),
    ).toEqual([]);
    expect(
      briefs(
        plan(`${SHELL}\n${top(4500, 1000, 2100)}\n  roof overhang 500 rise left pitch 45 eaves 1200 ceiling 1000`),
      ),
    ).toEqual(["lining 100/1000 z 2000 at 5000,-100 +100"]);
  });

  it("a ridge along x: the side walls are the gable ends", () => {
    // Over y the lining stands at 1000 + min(y, 4000 - y); the window runs y 1000 to 2000.
    expect(
      briefs(
        plan(
          `${SHELL}\n  window id=v1 at (-100,1500) width 1000 sill 300 head 2100\n  roof overhang 500 ridge x pitch 45 eaves 1200 ceiling 1000`,
        ),
      ),
    ).toEqual(["lining 100/1000 z 2000 at -100,1000 +100"]);
  });

  it("a `roof polygon` with a rectangle's plane", () => {
    // Its eaves are at its own edge, x -600: 1200 + (x + 600), so 2800 at the jamb at x 1000.
    const roof = "  roof polygon (-600,-600) (6600,-600) (6600,4600) (-600,4600) rise right pitch 45 eaves 1200";
    expect(briefs(plan(`${SHELL}\n${top(1500, 1000, 2850)}\n${roof}`))).toEqual([
      "roof 50/1000 z 2800 at 1000,-100 +50",
    ]);
    expect(briefs(plan(`${SHELL}\n${top(1500, 1000, 2800)}\n${roof}`))).toEqual([]);
  });

  it("a `roof polygon` with hips, crossing from one face into the next", () => {
    // Every edge an eave at 1200, rising at 45 degrees inward. At the top wall's outer face (y -200) the top
    // face stands at 1200 + 400 = 1600, and the left face at 1200 + (x + 600), lower only while x < -200.
    const roof =
      "  roof polygon (-600,-600) (6600,-600) (6600,4600) (-600,4600) edges eave eave eave eave pitch 45 eaves 1200";
    expect(briefs(plan(`${SHELL}\n${top(1500, 1000, 1650)}\n${roof}`))).toEqual([
      "roof 1000/1000 z 1600 at 1000,-100 +50",
    ]);
    expect(briefs(plan(`${SHELL}\n${top(1500, 1000, 1600)}\n${roof}`))).toEqual([]);
  });

  it("a valley between two patches inside the width, whose jambs both pass", () => {
    // Two mono-pitches falling to x 3000, 2000 high there: 2500 at the jambs, x 2500 and 3500.
    const roofs =
      "  roof polygon (-600,-600) (3000,-600) (3000,4600) (-600,4600) rise left pitch 45 eaves 2000\n" +
      "  roof polygon (3000,-600) (6600,-600) (6600,4600) (3000,4600) rise right pitch 45 eaves 2000";
    const { found, skips } = read(plan(`${SHELL}\n${top(3000, 1000, 2100)}\n${roofs}`));
    expect(found.map(brief)).toEqual(["roof 200/1000 z 2000 at 3000,-100 +100"]);
    expect(skips).toEqual([]);
    expect(briefs(plan(`${SHELL}\n${top(3000, 1000, 2000)}\n${roofs}`))).toEqual([]);
  });
});

describe("the written head, before the host wall clamps it", () => {
  // The wall stands 1800 high, so a 2100 head is clamped to 1800, under the 2000 lining it conflicts with.
  const src = plan(
    `  wall id=shell exterior thickness 200 height 1800 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom
${top(1500, 1000, 2100)}
${GABLE}`,
  );

  it("the clamp does not hide the conflict from the rule", () => {
    const { ir, diagnostics } = resolveAll(parse(src).plan!);
    expect(diagnostics.map((d) => d.code)).toContain("E_OPENING_ABOVE_WALL");
    const v = ir.elements.find((e) => e.kind === "window")!;
    expect([v.head, v._head]).toEqual([1800, 2100]);
    const found = openingHeadSlope.check(buildLintContext(ir, DEFAULT_RULESET, LINT_RULES));
    expect(found.map(brief)).toEqual(["lining 100/1000 z 2000 at 1000,-100 +100"]);
  });

  it("through lint(): the error comes first, its own fix leaves no conflict, and a taller wall shows it", () => {
    expect(lint(src)).toEqual([]);
    const { output } = applyFixes(
      src,
      compile(src).diagnostics.flatMap((d) => d.fixes ?? []),
    );
    expect(output).toContain("head 1800");
    expect(briefs(output)).toEqual([]);
    expect(briefs(src.replace("height 1800", "height 3000"))).toEqual(["lining 100/1000 z 2000 at 1000,-100 +100"]);
  });

  it("an opening that writes no head says nothing, whatever its default", () => {
    // A door's default is 2100 and the lining here is 1000.
    const none = plan(
      `${SHELL}\n  door at (-100,2000) width 900\n  window at (6100,2000) width 900\n  opening at (1000,4100) width 900\n${GABLE}`,
    );
    expect(read(none)).toEqual({ found: [], skips: [] });
    expect(
      briefs(none.replace("door at (-100,2000) width 900", "door at (-100,2000) width 900 head 2100")),
    ).toHaveLength(2);
  });

  it("a head written as an expression is known", () => {
    expect(briefs(plan(`  let h = 2000\n${SHELL}\n${top(1500, 1000, "h + 100")}\n${GABLE}`))).toEqual([
      "lining 100/1000 z 2000 at 1000,-100 +100",
    ]);
  });
});

describe("where no plane settles the width: a coverage skip, never a guess", () => {
  const HALF = "  roof polygon (-600,-600) (3000,-600) (3000,4600) (-600,4600) rise left pitch 45 eaves 2200";

  it("part of the width under no plane, and the rest still compared", () => {
    expect(read(plan(`${SHELL}\n${top(3000, 1000, 2200)}\n${HALF}`))).toEqual({
      found: [],
      skips: ["no-roof-plane: Attic"],
    });
    const { found, skips } = read(plan(`${SHELL}\n${top(3000, 1000, 2300)}\n${HALF}`));
    expect(found.map(brief)).toEqual(["roof 100/1000 z 2200 at 3000,-100 +100"]);
    expect(skips).toEqual(["no-roof-plane: Attic"]);
    expect(read(plan(`${SHELL}\n${top(2500, 1000, 2200)}\n${HALF}`)).skips).toEqual([]);
  });

  it("a canopy whose edge only touches the wall's outer face is not over the door", () => {
    const { found, skips } = read(
      plan(`${SHELL}\n  door at (3000,4100) width 1000 head 2100
  roof polygon (2000,4200) (4000,4200) (4000,5700) (2000,5700) rise down pitch 10 eaves 1500`),
    );
    expect(found).toEqual([]);
    expect(skips).toEqual(["no-roof-plane: Attic"]);
  });

  const LEFT = "  window id=v1 at (-100,2000) width 1000 sill 300 head 2100";

  it("a dormer drawn with no planes takes the main roof's word away; without it the conflict is certain", () => {
    const dormer = "  roof polygon (-300,1000) (2000,1000) (2000,3000) (-300,3000)";
    expect(briefs(plan(`${SHELL}\n${LEFT}\n${GABLE}`))).toEqual([
      "lining 1000/1000 z 1000 at -100,2500 +1100",
      "roof 1000/1000 z 1200 at -100,2500 +900",
    ]);
    expect(read(plan(`${SHELL}\n${LEFT}\n${GABLE}\n${dormer}`))).toEqual({
      found: [],
      skips: ["roof-junction: Attic"],
    });
  });

  it("a dormer with its own plane: the two disagree, or agree", () => {
    const dormer = (eaves: number) =>
      `  roof polygon (-300,1000) (2000,1000) (2000,3000) (-300,3000) rise left pitch 1 eaves ${eaves}`;
    const bare = GABLE.replace(" ceiling 1000", "");
    // 2300 and up over the window: the main roof says through, the dormer says under.
    expect(read(plan(`${SHELL}\n${LEFT}\n${bare}\n${dormer(2300)}`))).toEqual({
      found: [],
      skips: ["roof-junction: Attic"],
    });
    // Both under the head: the higher of the two is what is left to clear, the dormer's. It rises leftwards
    // from x 2000, so over this wall it is lowest at the inner face, x 0: 1900 + 2000·tan 1° = 1934.9.
    const { found, skips } = read(plan(`${SHELL}\n${LEFT}\n${bare}\n${dormer(1900)}`));
    expect(found.map(brief)).toEqual(["roof 1000/1000 z 1934 at -100,2500 +166"]);
    expect(skips).toEqual([]);
  });

  it("a wing with no plane: the door into it and its own window are not judged", () => {
    const src = (head: number) =>
      plan(`${SHELL}
  wall id=wing exterior thickness 200 { (6100,1000) (9000,1000) (9000,3000) (6100,3000) }
  room id=wing_room at (6100,1000) size 2900x2000 label "Wing"
  door id=d1 at (6100,2000) width 900 head ${head}
  window id=v1 at (9000,2000) width 900 head 2100
${GABLE}`);
    expect(read(src(2100))).toEqual({
      found: [],
      skips: ["roof-junction: Attic, Wing", "no-roof-plane: Wing"],
    });
    // A head under every plane declared there has nothing unsettled about it.
    expect(read(src(1000)).skips).toEqual(["no-roof-plane: Wing"]);
  });

  describe("a wing's own wall, under the main roof's eaves", () => {
    // The main roof reaches 500 mm past the outer face at x 6200, to 6700, and falls from 1200 to 700 there.
    // The wing's top wall runs from x 6100 to 9000, so the eaves hang over its first stretch.
    const WING = `  wall id=wing exterior thickness 200 { (6100,1000) (9000,1000) (9000,3000) (6100,3000) }`;
    const WING_ROOM = `  room id=wing_room at (6100,1000) size 2900x2000 label "Wing"`;
    /** The same gable as `overhang 500 … eaves 1200`, drawn as an outline that names no wall. */
    const OUTLINE = "  roof polygon (-700,-700) (6700,-700) (6700,4700) (-700,4700) ridge y pitch 45 eaves 700";
    const onWing = (x: number, width: number, head: number) =>
      `  window id=v2 at (${x},1000) width ${width} sill 300 head ${head}`;

    for (const [name, roof] of [
      ["overhang", GABLE],
      ["polygon", OUTLINE],
    ] as const) {
      it(`${name}: the eaves alone prove nothing there`, () => {
        // From x 6300 to 7300: the eaves over its first 400 mm, no plane over the rest.
        const wing = `${SHELL}\n${WING}\n${WING_ROOM}`;
        const part = plan(`${wing}\n${onWing(6800, 1000, 2100)}\n${roof}`);
        expect(read(part)).toEqual({ found: [], skips: ["no-roof-plane: Wing", "roof-junction: Wing"] });
        expect(read(plan(`${wing}\n${onWing(6450, 400, 2100)}\n${roof}`))).toEqual({
          found: [],
          skips: ["roof-junction: Wing"],
        });
        // A head lower than the eaves has nothing unsettled about it.
        expect(read(plan(`${wing}\n${onWing(6450, 400, 600)}\n${roof}`))).toEqual({ found: [], skips: [] });
      });

      it(`${name}: the same with no room drawn, and in every turn and mirror`, () => {
        const bare = plan(`${SHELL.split("\n")[0]}\n${WING}\n${onWing(6800, 1000, 2100)}\n${roof}`);
        expect(read(bare)).toEqual({ found: [], skips: ["no-roof-plane: ", "roof-junction: "] });
        const mod = plan(`${SHELL}\n${WING}\n${WING_ROOM}\n${onWing(6800, 1000, 2100)}\n${roof}`);
        for (const rotate of [0, 90, 180, 270])
          for (const mirror of ["", " mirror x", " mirror y"]) {
            const turn = `${rotate ? ` rotate ${rotate}` : ""}${mirror}`;
            const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${turn}\n}\n`;
            expect(read(src, { "m.arch": mod }), turn).toEqual({
              found: [],
              skips: ["no-roof-plane: Wing", "roof-junction: Wing"],
            });
          }
      });

      it(`${name}: the main roof's own walls are still judged beside the wing`, () => {
        // The right wall from y 50 to 850, clear of the wing: 1200 all along its outer face, so the first jamb is named.
        const src = plan(
          `${SHELL}\n${WING}\n${WING_ROOM}\n  window id=v1 at (6100,450) width 800 sill 300 head 1300\n${roof}`,
        );
        expect(briefs(src)).toContain("roof 800/800 z 1200 at 6100,50 +100");
      });
    }

    it("a wing with its own plane is judged by it, and by the eaves where both are lower", () => {
      // The wing's roof rises from 1500 at x 5900, so it is 1500 + 350·tan 1° = 1506.1 at the jamb at x 6250.
      const own = "  roof polygon (5900,800) (9200,800) (9200,3200) (5900,3200) rise right pitch 1 eaves 1500";
      const src = plan(`${SHELL}\n${WING}\n${WING_ROOM}\n${onWing(6450, 400, 2100)}\n${GABLE}\n${own}`);
      const { found, skips } = read(src);
      expect(found.map(brief)).toEqual(["roof 400/400 z 1506 at 6250,1000 +594"]);
      expect(skips).toEqual([]);
    });
  });

  describe("a link between two blocks, each end of it under one block's eaves", () => {
    // Block A is the shell, block B the same 10000 mm to the right. The link runs from x 6100 to 9900 between
    // them: A's eaves reach x 6700 and B's start at x 9300, so its middle is under neither.
    const ring = (id: string, x: number) =>
      `  wall id=${id} exterior thickness 200 { (${x - 100},-100) (${x + 6100},-100) (${x + 6100},4100) (${x - 100},4100) close }`;
    const floor = (id: string, x: number, label: string) =>
      `  room id=${id} at (${x - 100},-100) size 6200x4200 label "${label}"`;
    const roofOf = (form: string, id: string, x: number) =>
      form === "overhang"
        ? `  roof overhang 500 wall ${id} ridge y pitch 45 eaves 1200`
        : `  roof polygon (${x - 700},-700) (${x + 6700},-700) (${x + 6700},4700) (${x - 700},4700) ridge y pitch 45 eaves 700`;
    const blocks = (a: string, b: string, opening: string, rooms = true) =>
      plan(
        [
          ring("a", 0),
          ring("b", 10000),
          "  wall id=link exterior thickness 200 { (6100,1000) (9900,1000) (9900,3000) (6100,3000) }",
          ...(rooms
            ? [
                floor("room_a", 0, "A"),
                floor("room_b", 10000, "B"),
                '  room id=link_room at (6100,1000) size 3800x2000 label "Link"',
              ]
            : []),
          opening,
          roofOf(a, "a", 0),
          roofOf(b, "b", 10000),
        ].join("\n"),
      );
    const WINDOW = "  window id=v1 at (6800,1000) width 1000 sill 300 head 2100";
    const DOOR = "  door id=d1 at (6100,2000) width 900 head 2100";

    it("a two-point run does not assign the polygon roof to another block", () => {
      const base = blocks("polygon", "polygon", WINDOW, false);
      const run = "  wall id=a exterior thickness 200 { (0,0) (3000,0) close }";
      // Keep the window's source span identical so the entire diagnostic can be compared.
      const open = run.replace("close", " ".repeat("close".length));
      const expected = read(base.replace(ring("a", 0), open));
      expect(expected.found.map((d) => d.code)).toEqual([ROOF]);
      expect(read(base.replace(ring("a", 0), run))).toEqual(expected);
      expect(read(base).found).toHaveLength(0);
    });

    for (const [a, b] of [
      ["polygon", "polygon"],
      ["polygon", "overhang"],
      ["overhang", "polygon"],
      ["overhang", "overhang"],
    ] as const) {
      it(`${a} and ${b}: neither its window nor the door into it is judged, in every turn and mirror`, () => {
        const part = ["no-roof-plane: Link", "roof-junction: Link"];
        expect(read(blocks(a, b, WINDOW))).toEqual({ found: [], skips: part });
        expect(read(blocks(a, b, DOOR))).toEqual({ found: [], skips: ["roof-junction: A, Link"] });
        expect(read(blocks(a, b, WINDOW, false))).toEqual({ found: [], skips: ["no-roof-plane: ", "roof-junction: "] });
        for (const rotate of [0, 90, 180, 270])
          for (const mirror of ["", " mirror x", " mirror y"]) {
            const turn = `${rotate ? ` rotate ${rotate}` : ""}${mirror}`;
            const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${turn}\n}\n`;
            expect(read(src, { "m.arch": blocks(a, b, WINDOW) }), turn).toEqual({ found: [], skips: part });
            const door = read(src, { "m.arch": blocks(a, b, DOOR) });
            expect(door.found, turn).toEqual([]);
            // Which room is named first follows the wall's drawn direction.
            expect(door.skips, turn).toHaveLength(1);
            expect(door.skips[0], turn).toMatch(/^roof-junction: (A, Link|Link, A)$/);
          }
      });

      it(`${a} and ${b}: with no room drawn, the door is one in block A's own wall`, () => {
        // Nothing says it leads into the link. The roof is 1200 high at that wall's outer face.
        expect(briefs(blocks(a, b, DOOR, false))).toEqual(["roof 900/900 z 1200 at 6100,1550 +900"]);
      });
    }
  });

  it("two abutting half roofs cover one room between them, though neither does alone", () => {
    // The core stands whole under the left half, so only the two taken together keep the room from reaching out.
    const src = (rooms: string) =>
      plan(`${rooms}
  wall id=core partition thickness 100 { (1000,2500) (2000,2500) (2000,3500) (1000,3500) close }
${top(3000, 1000, 2100)}
  roof polygon (-600,-600) (3000,-600) (3000,4600) (-600,4600) rise left pitch 45 eaves 2000
  roof polygon (3000,-600) (6600,-600) (6600,4600) (3000,4600) rise right pitch 45 eaves 2000`);
    for (const rooms of [SHELL, SHELL.split("\n")[0]!]) {
      const { found, skips } = read(src(rooms));
      expect(found.map(brief)).toEqual(["roof 200/1000 z 2000 at 3000,-100 +100"]);
      expect(skips).toEqual([]);
    }
  });

  it("an outline drawn to the walls' inner faces still owns the walls around it", () => {
    // Its edge is x 0, 1000 high: 2000 at the jamb at x 1000.
    const roof = "  roof polygon (0,-200) (6000,-200) (6000,4200) (0,4200) ridge y pitch 45 eaves 1000";
    const { found, skips } = read(plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${roof}`));
    expect(found.map(brief)).toEqual(["roof 100/1000 z 2000 at 1000,-100 +100"]);
    expect(skips).toEqual([]);
  });

  it("an opening off every wall is left to its own finding", () => {
    const src = plan(`${SHELL}\n  window id=v1 at (1500,1200) width 1000 sill 300 head 2100\n${GABLE}`);
    expect(
      lint(src)
        .concat(compile(src).diagnostics)
        .map((d) => d.code),
    ).toContain("W_WINDOW_OFF_WALL");
    expect(read(src)).toEqual({ found: [], skips: [] });
  });

  it("an opening on a curved wall is not read", () => {
    const { found, skips } = read(
      plan(`  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  wall id=bow partition thickness 100 { (1000,1000) arc (3000,1000) radius 1500 }
  opening id=o1 on bow at center width 700 head 2900
${GABLE}`),
    );
    expect(found).toEqual([]);
    expect(skips).toEqual(["curved-opening-host: "]);
  });

  it("past the step budget the rest is not judged; a storey with no planes spends nothing", () => {
    const run = (src: string, used: number) => {
      const reasons: string[] = [];
      const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES, undefined, (r) =>
        reasons.push(r),
      );
      const { value, steps } = countAnalysisSteps(() => openingHeadMetered(ctx, used));
      return { found: value.length, reasons, steps };
    };
    const src = plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${GABLE}`);
    const whole = run(src, 0);
    expect([whole.found, whole.reasons]).toEqual([1, []]);
    expect(whole.steps).toBeGreaterThan(0);
    expect(run(src, MAX_EVAL_STEPS - whole.steps).found).toBe(1);
    expect(run(src, MAX_EVAL_STEPS - whole.steps + 1)).toMatchObject({ found: 0, reasons: ["slope-budget"] });
    expect(run(plan(`${SHELL}\n${top(1500, 1000, 2100)}\n  roof overhang 500`), 0)).toEqual({
      found: 0,
      reasons: [],
      steps: 0,
    });
  });
});

describe("the step charge", () => {
  const steps = (roofs: string) => {
    const ctx = buildLintContext(
      resolvePlan(plan(`  height 40000\n${SHELL}\n${top(3000, 5000, 2100)}\n${roofs}`)).ir!,
      DEFAULT_RULESET,
      LINT_RULES,
    );
    return countAnalysisSteps(() => openingHeadMetered(ctx, 0)).steps;
  };
  const CROSSING =
    "  for i in 0..20 { roof polygon (-600,-600) (6600,-600) (6600,4600) (-600,4600) rise right pitch 20+i eaves 3000-i*90 }\n";
  const far = (n: number) =>
    `${CROSSING}  for k in 0..${n} { roof polygon (100000+k*10,0) (100005+k*10,0) (100005+k*10,5) }`;

  it("a roof nowhere near the opening adds its own outline and box test, and nothing per cut", () => {
    const [none, some, more] = [steps(CROSSING), steps(far(1000)), steps(far(4000))];
    // Each is a step for its outline and four reads, at 14 to the step, for its box.
    expect(some).toBeGreaterThan(none + 1000);
    expect(more).toBeGreaterThan(some + 3000);
    expect(more).toBeLessThan(none + 2 * 4000);
  });

  it("a roof over the opening is charged at every cut", () => {
    const bare = (n: number) =>
      `${CROSSING}  for k in 0..${n} { roof polygon (-600,-600) (6600,-600) (6600,4600) (-600,4600) }`;
    expect(steps(bare(40))).toBeGreaterThan(2 * steps(CROSSING));
  });
});

describe("frames and storeys", () => {
  it("every turn and mirror of a placed plan: the same finding, its place carried by the frame", () => {
    const mod = plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${GABLE}`);
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x", "y"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`;
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        const at = tp(f, { x: 1000, y: -100 });
        expect(read(src, { "m.arch": mod }), extra).toMatchObject({
          found: [
            {
              code: LINING,
              message: expect.stringContaining(`down to 2000 mm at (${at.x}, ${at.y}) (100 mm too high)`),
            },
          ],
          skips: [],
        });
      }
  });

  it("each storey's heads are read against its own roof, from its own floor", () => {
    const storey = (more: string) => `${SHELL}\n${top(1500, 1000, 2100)}${more}`;
    const src = plan(
      `  level 0 height 2800 {\n${storey("")}\n  }\n  level 1 height 3000 {\n${storey(`\n${GABLE}`)}\n  }`,
    );
    const { found, skips } = read(src);
    expect(found.map((d) => [d.level, brief(d)])).toEqual([[1, "lining 100/1000 z 2000 at 1000,-100 +100"]]);
    expect(skips).toEqual([]);
  });
});

describe("what the first reviews left (RM9.281)", () => {
  /** Two mono-pitches meeting along x 3000, each `eaves` high there, with a partition centred on that line. */
  const HALVES = (eaves: number, pitch: number, right = true) =>
    `  roof polygon (-600,-600) (3000,-600) (3000,4600) (-600,4600) rise left pitch ${pitch} eaves ${eaves}` +
    (right
      ? `\n  roof polygon (3000,-600) (6600,-600) (6600,4600) (3000,4600) rise right pitch ${pitch} eaves ${eaves}`
      : "");
  const halves = (thickness: number, head: number, roofs: string) =>
    plan(`${SHELL.split("\n")[0]}
  wall id=mid partition thickness ${thickness} { (3000,-100) (3000,4100) }
  room id=a at (-100,-100) size 3100x4200 label "A"
  room id=b at (3000,-100) size 3100x4200 label "B"
  door id=d1 at (3000,2000) width 900 head ${head}
${roofs}`);

  it("two roofs that share out the rooms of a door leave no junction undeclared", () => {
    const { found, skips } = read(halves(100, 2100, HALVES(1500, 20)));
    expect(found.map(brief)).toEqual(["roof 900/900 z 1500 at 3000,1550 +600"]);
    expect(skips).toEqual([]);
    expect(read(halves(100, 1500, HALVES(1500, 20)))).toEqual({ found: [], skips: [] });
    // With one of the two missing, nothing says what stands over the other room.
    const half = read(halves(100, 2100, HALVES(1500, 20, false)));
    expect(half.found).toEqual([]);
    expect(half.skips).toContain("roof-junction: A, B");
  });

  it("a wing's roof that only comes up to the wall leaves the door into it unsettled", () => {
    // The main roof is 1200 to 1400 over the wall; the wing's, from the outer face on, is 2450 at the jambs.
    const wing = (x: number) =>
      plan(`${SHELL}
  wall id=wing exterior thickness 200 { (6100,1000) (9000,1000) (9000,3000) (6100,3000) }
  room id=wing_room at (6100,1000) size 2900x2000 label "Wing"
  door id=d1 at (6100,2000) width 900 head 2100
  roof polygon (-200,-200) (6200,-200) (6200,4200) (-200,4200) ridge y pitch 45 eaves 1200
  roof polygon (${x},900) (9100,900) (9100,3100) (${x},3100) ridge x pitch 45 eaves 1800`);
    // Drawn to the outer face, to the centreline and to the inner one: never a warning.
    for (const x of [6200, 6100, 6000])
      for (const rotate of [0, 90, 180, 270])
        for (const mirror of ["", " mirror x", " mirror y"]) {
          const turn = `${rotate ? ` rotate ${rotate}` : ""}${mirror}`;
          const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${turn}\n}\n`;
          const { found, skips } = read(src, { "m.arch": wing(x) });
          expect(found, `${x}${turn}`).toEqual([]);
          expect(skips.join(), `${x}${turn}`).toMatch(/^roof-junction: (Attic, Wing|Wing, Attic)$/);
        }
  });

  it("a room that wraps round an outline of many edges is read within the steps charged", () => {
    // The reviewer's plan, smaller: cutting the room by the outline would gain corners at every one of its edges.
    const src = (edges: number, turns: number) => {
      const half = edges / 2;
      const ring = Array.from({ length: edges + 1 }, (_, k) => k - half).map(
        (i) => `(${1400 * i},${i * i - half * half})`,
      );
      const far = 1400 * half - 440;
      const room = Array.from({ length: turns }, (_, j) => [
        `(${-far - j},-10)`,
        `(0,${-3 * half * half - 20 * j - 10})`,
        `(${far + j},-10)`,
        `(0,${-3 * half * half - 20 * j - 20})`,
      ]).flat();
      const close = [`(${-far - turns},-10)`, `(${-far + 560},-2)`, `(${far / 2},-2)`, `(${far / 2},-900)`];
      return plan(`  roof polygon ${ring.join(" ")} edges ${"verge ".repeat(edges)}eave pitch 1 eaves 1000
  room id=z polygon ${[...room, ...close].join(" ")}
  wall id=w partition thickness 100 { (0,-2) (${far / 2 - 1000},-2) }
  window at (${Math.round(far / 4)},-2) width 1000 sill 300 head 2000`);
    };
    const steps = (edges: number, turns: number) => {
      const ctx = buildLintContext(resolvePlan(src(edges, turns)).ir!, DEFAULT_RULESET, LINT_RULES);
      return countAnalysisSteps(() => openingHeadMetered(ctx, 0)).steps;
    };
    const [one, both] = [steps(100, 25), steps(200, 50)];
    // The outline's edges times the room's, six reads each at 14 to the step: four times as much for twice of both.
    expect(both).toBeGreaterThan((6 * 200 * 200) / 14);
    expect(both).toBeLessThan(5 * one);
  });

  it("a gutter inside the wall's thickness is lower than both its faces", () => {
    // 45 degrees and a 200 mm wall: 2100 at either face, 2000 on the line between them.
    const { found, skips } = read(halves(200, 2050, HALVES(2000, 45)));
    expect(found.map(brief)).toEqual(["roof 900/900 z 2000 at 3000,1550 +50"]);
    expect(skips).toEqual([]);
    expect(read(halves(200, 2000, HALVES(2000, 45)))).toEqual({ found: [], skips: [] });
  });

  it("a room with a bay past the outline is still the roof's own, and the bay's walls are not", () => {
    // The bay runs 1000 mm out of the bottom wall. Beside it stands a room wholly under the roof.
    const bay = (opening: string) =>
      plan(`  height 4000
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (4000,4100) (4000,5100) (2000,5100) (2000,4100) (-100,4100) close }
  wall id=mid partition thickness 100 { (4500,-100) (4500,4100) }
  room id=main polygon (-100,-100) (4500,-100) (4500,4100) (4000,4100) (4000,5100) (2000,5100) (2000,4100) (-100,4100) label "Main"
  room id=side at (4500,-100) size 1600x4200 label "Side"
${opening}
  roof polygon (-700,-700) (6700,-700) (6700,4700) (-700,4700) ridge y pitch 45 eaves 700`);
    const { found, skips } = read(bay(top(1500, 1000, 2500)));
    expect(found.map(brief)).toEqual(["roof 100/1000 z 2400 at 1000,-100 +100"]);
    expect(skips).toEqual([]);
    // The bay's own side wall runs out from under the outline: what is over it is not declared.
    const own = read(bay("  window id=v1 at (2000,4600) width 600 sill 300 head 3500"));
    expect(own.found).toEqual([]);
    expect(own.skips).toContain("roof-junction: Main");
  });

  it("a collar raised under a lining steeper than the roof takes the eaves with it, and what it asks for works", () => {
    const src = plan(
      `${SHELL}\n${top(3000, 600, 2500)}\n  roof overhang 500 ridge y pitch 20 eaves 1500 ceiling 1000 slope 1/1 flat 1700`,
    );
    const hint = read(src).found[0]!.hints![1]!;
    const [, by, flat] = /raise the roof's `eaves` by (\d+) mm or more and its `flat` to (\d+): /.exec(hint)!;
    const raised = (more: number) =>
      src.replace("flat 1700", `flat ${flat}`).replace("eaves 1500", `eaves ${1500 + more}`);
    expect(read(raised(Number(by)))).toEqual({ found: [], skips: [] });
    // The collar alone, or a millimetre less, does not compile.
    for (const more of [0, Number(by) - 1])
      expect(compile(raised(more)).diagnostics.map((d) => d.code)).toContain("E_ROOF_CEILING");
  });

  it("the same where one side is level at the collar, or writes an `eaves` of its own", () => {
    // The right side starts at the collar, so its lining would rise from there at the common slope.
    const src = plan(
      `${SHELL}\n${top(3000, 600, 1700)}\n  roof overhang 500 ridge y pitch 20 eaves 1500 ceiling 1000 slope 1/1 flat 1600 right eaves 1550 ceiling 1600`,
    );
    const hint = read(src).found[0]!.hints![1]!;
    const said = /`eaves` of (\d+) mm and (\d+) mm, each by (\d+) mm or more and its `flat` to (\d+): /.exec(hint)!;
    expect(said.slice(1, 3)).toEqual(["1500", "1550"]);
    const raised = (by: number) =>
      src
        .replace("eaves 1500", `eaves ${1500 + by}`)
        .replace("eaves 1550", `eaves ${1550 + by}`)
        .replace("flat 1600", `flat ${said[4]}`);
    expect(read(raised(Number(said[3])))).toEqual({ found: [], skips: [] });
    expect(compile(raised(Number(said[3]) - 1)).diagnostics.map((d) => d.code)).toContain("E_ROOF_CEILING");
  });

  it("an opening's written id is quoted whatever it looks like", () => {
    const hint = (id: string) =>
      read(plan(`${SHELL}\n  opening ${id}at (1500,-100) width 1000 head 2100\n${GABLE}`)).found[0]!.hints![0]!;
    expect(hint("id=opening_1 ")).toContain("on `opening_1`");
    expect(hint("")).not.toContain("opening_1");
  });
});

describe("the hint", () => {
  it("quotes a head that clears the warning on a plan that still compiles", () => {
    for (const [src, code] of [
      [plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${GABLE}`), LINING],
      [plan(`${SHELL}\n${top(1000, 1000, 2000)}\n${GABLE}`), LINING],
      [plan(`${SHELL}\n${top(1000, 1000, 2000)}\n${GABLE}`), ROOF],
      [
        plan(`${SHELL}\n${top(1500, 1000, 2300)}\n  roof overhang 500 rise right pitch 20 eaves 1500 ceiling 1200`),
        LINING,
      ],
    ] as const) {
      const d = read(src).found.find((x) => x.code === code)!;
      const quoted = /Write `(head \d+)` or less on `v1`/.exec(d.hints![0]!)![1]!;
      const pasted = src.replace(/head \d+/, quoted);
      expect(read(pasted).found.filter((x) => x.code === code)).toEqual([]);
      // And it is the highest whole head that does.
      const more = src.replace(/head \d+/, `head ${Number(quoted.slice(5)) + 1}`);
      expect(read(more).found.filter((x) => x.code === code)).toHaveLength(1);
    }
  });

  it("under a flat collar it offers the collar, and raising it as quoted clears the warning", () => {
    const roof = `${GABLE} flat 2200`;
    // x 2200 to 3800: the slopes carried on are 3200 at both jambs, so only the collar is in the way.
    const src = plan(`${SHELL}\n${top(3000, 1600, 2250)}\n${roof}`);
    const [d] = read(src).found;
    expect(d!.hints![1]).toMatch(
      /^Or raise the roof's `flat` to 2250 or more: nothing under that collar is higher than 2200 mm\./,
    );
    expect(read(src.replace("flat 2200", "flat 2250"))).toEqual({ found: [], skips: [] });
    // What it no longer offers, tried: a higher kneewall leaves the collar where it was.
    expect(briefs(src.replace("ceiling 1000", "ceiling 1100"))).toEqual(["lining 1600/1600 z 2200 at 2200,-100 +50"]);
    // From x 1000 the slope is 2000 there, under the head too: the collar alone would not do.
    const both = plan(`${SHELL}\n${top(2000, 2000, 2250)}\n${roof}`);
    expect(read(both).found[0]!.hints![1]).toMatch(
      /^Or raise the roof's `ceiling` and its `flat` collar, at 2200 mm, together\./,
    );
    expect(briefs(both.replace("flat 2200", "flat 2250"))).toHaveLength(1);
    expect(briefs(both.replace("ceiling 1000", "ceiling 1250").replace("flat 2200", "flat 2250"))).toEqual([]);
    // A head under the collar is the slope's alone, and a move does help.
    const slope = plan(`${SHELL}\n${top(1500, 1000, 2100)}\n${roof}`);
    expect(read(slope).found[0]!.hints![1]).toMatch(/^Or move `v1` to where the ceiling is higher, or raise/);
  });

  it("offers no move where nothing is high enough", () => {
    // The gable's lining peaks at 4000.
    const src = plan(`  height 6000\n${SHELL}\n${top(3000, 1000, 4500)}\n${GABLE}`);
    const d = read(src).found.find((x) => x.code === LINING)!;
    expect(d.hints![1]).toMatch(/^Or raise the roof's `ceiling`\./);
  });

  it("names an opening by its id only when the author wrote one", () => {
    for (const kind of ["door", "window", "opening"]) {
      const src = (id: string) => plan(`${SHELL}\n  ${kind} ${id}at (1500,-100) width 1000 head 2100\n${GABLE}`);
      const hints = (id: string) => read(src(id)).found[0]!.hints!.join(" ");
      expect(hints("id=mine "), kind).toContain("less on `mine`, which");
      expect(hints(""), kind).not.toMatch(/`\w+_1`/);
      expect(hints(""), kind).toMatch(/less on the \w+( opening)? .*"Attic".*, which clears/);
    }
  });

  it("quotes none at or under the window's sill, and no message quotes an id", () => {
    const src = plan(`${SHELL}\n  window id=v1 at (-100,2000) width 1000 sill 1000 head 2100\n${GABLE}`);
    const { found } = read(src);
    expect(found.map((d) => d.hints![0]!.startsWith("Write"))).toEqual([false, true]);
    for (const d of found) expect(d.message).not.toMatch(/v1|shell|attic\b/);
  });
});
