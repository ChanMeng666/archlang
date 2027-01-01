/** A partition outside the shell and an opening wider than its host (RM9.42); the whole straight run
 * and an opening past a free end (RM9.95). */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it, vi } from "vitest";
import * as wallFaces from "../src/analyze/wall-faces.js";
import { compile, lint, lintReport, lintWithCoverage, makeVirtualWorld, planToJson } from "../src/index.js";
import { ownerOfSpan } from "../src/diagnostic-owner.js";
import { lintWork } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { wallOutsideShell } from "../src/lint/rules/enclosure.js";
import { inLineRunOf } from "../src/lint/in-line-run.js";
import { openingLongerThanWall, openingPastWallEnd } from "../src/lint/rules/openings.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { DIAGNOSTIC_STEPS, MAX_EVAL_STEPS } from "../src/expr.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import * as junctions from "../src/opening-junctions.js";

const shell = "wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }";
const plan = (body: string) => `plan "Wall extents" { units mm\n${body}\n}`;
const partition = (x: number) => `wall partition id=divider thickness 100 { (${x},0) (${x},8000) }`;
const probe = (x: number, width: number, kind = "door", y = 4000) =>
  plan(`${shell}
${partition(x)}
room id=bed at (0,0) size 4500x8000 label "Bedroom"
room id=living at (4500,0) size 7500x8000 label "Living"
${kind} at (${x},${y}) width ${width} wall partition
window at (12000,4000) width 1200 wall exterior`);

const wallCode = "W_WALL_OUTSIDE_SHELL";
const openingCode = "W_OPENING_LONGER_THAN_WALL";
function warnings(src: string, code: string) {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === code);
}

describe("wall and opening extents", () => {
  it("P3 measures the partition centreline from the shell's outer face and locates the wall", () => {
    const src = probe(-4000, 900);
    const ds = warnings(src, wallCode);
    expect(ds).toHaveLength(1);
    const [d] = ds;
    expect(d!.message).toContain("3900 mm");
    expect(d!.hints?.some((h) => h.includes("door") && h.includes("outside the shell"))).toBe(true);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(partition(-4000));
    expect(d!.fixes).toBeUndefined();
    expect(warnings(probe(4500, 900), wallCode)).toEqual([]);
  });

  it.each([
    ["door", 7600],
    ["window", 7600],
    ["opening", 7800],
  ] as const)("P2 measures the %s at its centre, including its jambs and the flush cased exception", (kind, widest) => {
    const src = probe(4500, 20000, kind);
    const ds = warnings(src, openingCode);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    expect(d.severity).toBe("warning");
    // The warning must not resize the user's opening in the exported plan.
    expect(planToJson(src).json!.openings[0]).toMatchObject({ kind, x: 4500, y: 4000, width: 20000 });
    expect(warnings(probe(4500, widest, kind), openingCode)).toEqual([]);
    for (const mm of [20000, 8000, widest]) expect(d.message).toContain(`${mm} mm`);
    expect(src.slice(d.span!.start, d.span!.end)).toBe(`${kind} at (4500,4000) width 20000 wall partition`);
    expect(d.fixes).toBeUndefined();
    expect(lint(probe(4500, widest, kind)).map((w) => w.code)).not.toContain("W_OPENING_AT_JUNCTION");
    expect(warnings(probe(4500, 8000, kind), openingCode)).toEqual([]);
  });

  it("keeps an off-centre opening in place when quoting a width", () => {
    expect(warnings(probe(4500, 20000, "door", 1000), openingCode)[0]!.message).toContain("1600 mm");
  });

  it.each([
    ["door", 7600],
    ["opening", 7800],
  ] as const)("the relational %s accepts the quoted maximum and refuses one more millimetre", (kind, max) => {
    const src = probe(4500, 20000, kind);
    const relational = (width: number) =>
      src.replace(
        `${kind} at (4500,4000) width 20000 wall partition`,
        `${kind} between bed and living at center width ${width}`,
      );
    expect(warnings(src, openingCode)[0]!.hints![0]).toContain(`width ${max}`);
    expect(compile(relational(max)).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(relational(max + 1)).diagnostics.map((d) => d.code)).toContain("E_OPENING_NIB");
  });

  it("uses a single arc segment's run length, including a width longer than its chord", () => {
    const arc = "wall id=curve partition thickness 100 { (0,0) arc (6000,0) radius 3000 }";
    const draw = (width: number) => plan(`${arc}\nwindow on curve at 50% width ${width}`);
    expect(warnings(draw(8000), openingCode)).toEqual([]);
    expect(warnings(draw(12000), openingCode)[0]!.message).toContain("9424.778 mm host wall segment");
    expect(warnings(draw(12000), openingCode)[0]!.hints![0]).toContain("longer clear wall segment");
  });

  const splitShell = shell.replace("wall exterior", "wall id=s exterior").replace("(0,0)", "(0,0) (3000,0)");
  const splitWindow = (at: number, width: number) => plan(`${splitShell}\nwindow on s at ${at} width ${width}`);
  it.each([2900, 3000])("allows 4000 mm of glazing across the in-line vertex from %i", (at) => {
    expect(warnings(splitWindow(at, 4000), openingCode)).toEqual([]);
  });

  it.each([0.5, 1, 5])("checks the run's far end with the wall meeting tolerance (%s mm offset)", (offset) => {
    const src = splitWindow(3000, 4000).replace("(12000,0)", `(12000,${offset})`);
    const ds = warnings(src, openingCode);
    if (offset <= 1) expect(ds).toEqual([]);
    else expect(ds[0]!.message).toContain("3000 mm host wall run");
  });

  it("measures to the ends of the straight run and quotes a usable maximum", () => {
    const [d] = warnings(splitWindow(2900, 13000), openingCode);
    expect(d!.message).toContain("12000 mm host wall run");
    expect(d!.hints![0]).toContain("Use width 5400 ");
    expect(warnings(splitWindow(2900, 5400), "W_OPENING_AT_JUNCTION")).toEqual([]);
    expect(warnings(splitWindow(2900, 5401), "W_OPENING_AT_JUNCTION")).toHaveLength(1);
    // From the second segment, the limiting corner lies beyond its in-line start.
    expect(warnings(splitWindow(4100, 13000), openingCode)[0]!.hints![0]).toContain("Use width 7800 ");
  });

  it("joins the last and first in-line segments of a closed wall and stops at a turn", () => {
    const wrapped = "wall id=p exterior thickness 200 { (3000,0) (12000,0) (12000,8000) (0,8000) (0,0) close }";
    expect(warnings(plan(`${wrapped}\nwindow on p at 100 width 11500`), openingCode)).toEqual([]);
    const gap = "wall id=p partition thickness 100 { (0,0) (3000,0) (3000,1000) (5000,1000) (5000,0) (9000,0) }";
    expect(warnings(plan(`${gap}\nwindow on p at 1500 width 4000`), openingCode)[0]!.message).toContain("3000 mm");
  });

  it("reads junctions once for overlong openings on different segments of one free-standing run", () => {
    const src = plan(`wall id=p partition thickness 100 { (0,0) (3000,0) (8000,0) }
window on p at 2500 width 9000
window on p at 4000 width 9000`);
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, [openingLongerThanWall]);
    const scan = vi.spyOn(junctions, "standingJunctionSpans");
    try {
      const ds = openingLongerThanWall.check(ctx);
      expect(scan).toHaveBeenCalledTimes(1);
      expect(ds.map((d) => d.hints![0])).toEqual([
        "Use width 5000 here, or choose a longer clear wall run.",
        "Use width 8000 here, or choose a longer clear wall run.",
      ]);
      expect(ds[1]!.message).toContain("the widest opening that fits is 8000 mm.");
    } finally {
      scan.mockRestore();
    }
  });

  it("reports no width at a crossing, and leaves off-host openings to the placement diagnostic", () => {
    const tee = plan(`${partition(4500)}
wall partition thickness 100 { (0,4000) (6000,4000) }
opening on divider at 4000 width 20000`);
    expect(warnings(tee, openingCode)[0]!.message).toContain("No positive width fits");
    expect(warnings(plan(`${partition(4500)}\ndoor at (4500,14000) width 20000 wall divider`), openingCode)).toEqual(
      [],
    );
  });

  it("rounds a width inward on the plan grid and checks the cased flush exemption after snapping", () => {
    const src = plan(`grid 250\n${shell}\n${partition(4500)}\nopening on divider at 4000 width 20000`);
    const d = warnings(src, openingCode)[0]!;
    const quoted = /Use width ([\d.]+)/.exec(d.hints![0]!)![1]!;
    const ds = lint(src.replace("width 20000", `width ${quoted}`));
    expect(ds.map((w) => w.code)).not.toContain("W_OPENING_AT_JUNCTION");
    expect(ds.map((w) => w.code)).not.toContain(openingCode);
    expect(Number(quoted) % 250).toBe(0);
  });

  it.each([
    "outdoor lawn at (-5000,0) size 2000x2000",
    'outdoor paving at (-5000,0) size 2000x2000 label "Terrace"',
    "outdoor deck at (-5000,0) size 2000x2000",
  ])("accepts a partition on %s", (outside) => {
    const edge = "wall partition thickness 100 { (-4000,500) (-4000,1500) }";
    expect(warnings(plan(`${shell}\n${outside}`), wallCode)).toEqual([]);
    expect(warnings(plan(`${shell}\n${outside}\n${edge}`), wallCode)).toEqual([]);
    expect(warnings(plan(`${shell}\n${edge}`), wallCode)).toHaveLength(1);
  });

  it.each([
    "fence panel { (-5000,0) (-5000,8000) }",
    "site { street north boundary (-5000,-1000) (13000,-1000) (13000,9000) (-5000,9000) }",
    "wall garden thickness 200 { (-5000,0) (-5000,8000) }",
    "wall exterior thickness 200 { (-5000,0) (-5000,8000) }",
  ])("leaves deliberate exterior work alone: %s", (outside) => {
    expect(warnings(plan(`${shell}\n${outside}`), wallCode)).toEqual([]);
    expect(warnings(plan(`${shell}\n${outside}\n${partition(4500)}`), wallCode)).toEqual([]);
    const work = `${shell}\n${outside}\n${partition(-5000)}`;
    expect(warnings(plan(`${work}\noutdoor paving at (-6000,0) size 2000x8000`), wallCode)).toEqual([]);
    const bare = plan(work);
    expect(warnings(bare, wallCode).map((d) => bare.slice(d.span!.start, d.span!.end))).toEqual([partition(-5000)]);
  });

  it.each([
    "fence panel { (-5000,0) (-5000,8000) }",
    "site { street north boundary (-5000,0) (13000,0) (13000,9000) (-5000,9000) }",
  ])("still reports the indoor wall placed along %s", (outside) => {
    const src = plan(`${shell}\n${outside}\n${partition(-5000)}`);
    expect(warnings(src, wallCode).map((d) => src.slice(d.span!.start, d.span!.end))).toEqual([partition(-5000)]);
  });

  it.each([
    [
      shell,
      `wall exterior thickness 200 { (14000,8000) (14000,0) (20000,0) (20000,8000) }
wall partition thickness 100 { (17000,0) (17000,3000) }
room id=g at (14000,0) size 6000x8000 label "Garage" uses garage`,
    ],
    [
      "wall exterior thickness 150 { (14000,0) (16000,0) (16000,2000) (14000,2000) close }",
      "wall exterior thickness 200 { (1000,0) (10000,0) (10000,8000) (0,8000) (0,0) }",
    ],
    [
      "wall exterior thickness 300 { (2000,2000) (2600,2000) (2600,2600) (2000,2600) close }",
      `wall exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) }
wall exterior thickness 200 { (0,0) (0,3000) }
wall exterior thickness 200 { (0,4000) (0,8000) }`,
    ],
  ])("declines to measure an open building's partition against another closed ring", (closed, open) => {
    const src = plan(`${closed}\n${partition(5000)}\n${open}`);
    expect(warnings(src, wallCode)).toEqual([]);
    const family = lintWithCoverage(src).coverage!.families.find((f) => f.family === "enclosure");
    expect(family?.skipped).toContainEqual(expect.objectContaining({ reason: "open-exterior-run" }));
  });

  it("records a storey skip even when the free exterior ends are on a distant detached wall", () => {
    const src = plan(`${shell}\n${partition(-4000)}\nwall exterior thickness 200 { (-20000,0) (-20000,8000) }`);
    expect(warnings(src, wallCode)).toEqual([]);
    const enclosure = lintWithCoverage(src).coverage!.families.find((f) => f.family === "enclosure");
    expect(enclosure?.skipped).toContainEqual(expect.objectContaining({ reason: "open-exterior-run" }));
  });

  it("detects free exterior ends on a closed house and accepts ends meeting a partition", () => {
    const arms = `wall exterior thickness 200 { (12000,0) (18000,0) }
wall exterior thickness 200 { (12000,8000) (18000,8000) }`;
    const carport = `${shell}\n${arms}\nwall partition thickness 100 { (15000,0) (15000,3000) }
room at (12000,0) size 6000x8000 label "Carport" uses garage`;
    const open = plan(carport);
    expect(warnings(open, wallCode)).toEqual([]);
    expect(warnings(open, "W_EXTERIOR_RING_OPEN")).toHaveLength(1);
    const skips = lintWithCoverage(open).coverage!.families.find((f) => f.family === "enclosure")?.skipped;
    expect(skips).toContainEqual(expect.objectContaining({ reason: "open-exterior-run" }));
    const closed = plan(`${carport}\nwall partition thickness 100 { (18000,0) (18000,8000) }\n${partition(-4000)}`);
    expect(warnings(closed, wallCode).map((d) => closed.slice(d.span!.start, d.span!.end))).toEqual([partition(-4000)]);
  });

  it.each(["exterior", "partition"])(
    "records an enclosure refusal when too many %s segments need measuring",
    (kind) => {
      const n = Math.ceil(Math.sqrt(wallFaces.MAX_WALL_CONTACTS)) + 1;
      const src = plan(`${shell}\n${partition(-4000)}
room at (0,0) size 12000x8000 label "Hall"
for i in 1..${n} {
  wall ${kind} thickness 10 { (i * 100,0) (i * 100,8000) }
  wall ${kind} thickness 10 { (0,i * 100) (12000,i * 100) }
}`);
      const skip = vi.fn();
      const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, [wallOutsideShell], undefined, skip);
      expect(wallOutsideShell.check(ctx)).toEqual([]);
      expect(skip.mock.calls).toEqual(
        kind === "exterior" ? [["enclosure-budget"]] : [["enclosure-budget", undefined, "regions"]],
      );
    },
  );

  it("records the room when its supporting floor could not be measured", () => {
    const src = probe(-4000, 900);
    const skip = vi.fn();
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, [wallOutsideShell], undefined, skip);
    const floor = vi.spyOn(wallFaces, "roomOutside").mockReturnValueOnce(null);
    try {
      expect(wallOutsideShell.check(ctx)).toEqual([]);
      expect(skip).toHaveBeenCalledWith("unmeasured-floor", ctx.rooms[0]);
    } finally {
      floor.mockRestore();
    }
  });

  it("recognises a partition edging a deck and a screen completing a mixed-wall annex", () => {
    const edge = "wall partition thickness 100 { (-3000,1000) (-3000,4000) }";
    expect(warnings(plan(`${shell}\n${edge}\noutdoor deck at (-3000,1000) size 3000x3000`), wallCode)).toEqual([]);
    const annex = `${shell}\n${edge}\nroom at (-3000,1000) size 3000x3000 label "Porch"`;
    expect(warnings(plan(annex), wallCode)).toHaveLength(1);
    expect(
      warnings(
        plan(`${annex}
wall exterior thickness 200 { (-3000,1000) (0,1000) }
wall exterior thickness 200 { (-3000,4000) (0,4000) }`),
        wallCode,
      ),
    ).toEqual([]);
  });

  it("a partition can meet the outer face of a curved shell within its own thickness", () => {
    const arc = "wall exterior thickness 200 { (0,0) arc (6000,0) radius 3000 arc (0,0) radius 3000 }";
    expect(warnings(plan(`${arc}\nwall partition thickness 100 { (3000,0) (3000,3120) }`), wallCode)).toEqual([]);
    expect(warnings(plan(`${arc}\nwall partition thickness 100 { (3000,0) (3000,3500) }`), wallCode)).toHaveLength(1);
  });

  it("checks every building on the storey and measures the inside of a courtyard as outdoors", () => {
    const court = "wall exterior thickness 200 { (3000,2000) (9000,2000) (9000,6000) (3000,6000) close }";
    const second = "wall exterior thickness 200 { (15000,0) (20000,0) (20000,8000) (15000,8000) close }";
    const src = plan(
      `${shell}\n${court}\n${second}\n${partition(17500)}\nwall interior thickness 100 { (6000,3000) (6000,5000) }`,
    );
    const ds = warnings(src, wallCode);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain("1900 mm");
  });

  it("needs a closed shell, and judges a crossing of a concave recess even with both ends inside", () => {
    expect(warnings(plan(shell.replace(" close", "") + "\n" + partition(-4000)), wallCode)).toEqual([]);
    const recess =
      "wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (5000,6000) (5000,2000) (3000,2000) (3000,6000) (0,6000) close }";
    expect(
      warnings(plan(recess + "\nwall partition thickness 100 { (1000,4000) (7000,4000) }"), wallCode)[0]!.message,
    ).toContain("900 mm");
  });
});

describe("the whole straight run (RM9.95 item 1)", () => {
  const tee = "wall partition thickness 100 { (3500,0) (3500,3000) }";
  const vertex = plan(
    `wall id=p partition thickness 100 { (0,0) (3000,0) (8000,0) }\n${tee}\nwindow on p at 2500 width 2000`,
  );
  const joint = (b = "(3000,0) (8000,0)", t = 100) =>
    plan(`wall id=p partition thickness 100 { (0,0) (3000,0) }
wall id=q partition thickness ${t} { ${b} }
${tee}
window on p at 2500 width 2000`);
  const one = plan(`wall id=p partition thickness 100 { (0,0) (8000,0) }\n${tee}\nwindow on p at 2500 width 2000`);
  const fact = "the partition wall at x 3500 stands inside its span (x 1500–3500; that wall occupies x 3450–3550";

  it.each([
    ["past an in-line vertex", vertex],
    ["past the joint with a wall drawn on", joint()],
    ["past the joint with a wall drawn back towards it", joint("(8000,0) (3000,0)")],
  ])("W_OPENING_AT_JUNCTION sees a wall meeting the run %s, as on one segment", (_, src) => {
    expect(warnings(one, "W_OPENING_AT_JUNCTION")[0]!.message).toContain(fact);
    const ds = warnings(src, "W_OPENING_AT_JUNCTION");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain(fact);
    // The quoted move keeps to the host segment and was checked over the whole run: pasted, it is clear.
    const quoted = /`(on p at \d+)`/.exec(ds[0]!.hints![0]!)![1]!;
    expect(warnings(src.replace("on p at 2500", quoted), "W_OPENING_AT_JUNCTION")).toEqual([]);
  });

  it("stops at a thicker wall, which the opening's cut does not take through", () => {
    expect(warnings(joint("(3000,0) (8000,0)", 200), "W_OPENING_AT_JUNCTION")).toEqual([]);
  });

  const across = (b: string, t: number) =>
    plan(`wall id=a partition thickness 100 { (0,0) (3000,0) }
wall id=b partition thickness ${t} { ${b} }
window on a at 2500 width 4000`);
  it.each([
    ["drawn on", "(3000,0) (8000,0)"],
    ["drawn back", "(8000,0) (3000,0)"],
  ])("W_OPENING_LONGER_THAN_WALL measures across another wall %s along the line", (_, b) => {
    expect(warnings(across(b, 100), openingCode)).toEqual([]);
  });

  it.each([
    ["a thicker wall", "(3000,0) (8000,0)", 200],
    ["a thinner wall", "(3000,0) (8000,0)", 50],
    ["a gap", "(3002,0) (8000,0)", 100],
  ])("still measures to %s carrying on", (_, b, t) => {
    expect(warnings(across(b, t), openingCode)[0]!.message).toContain("3000 mm host wall run");
  });

  it("reads the same run from either wall at a joint that turns by a hair", () => {
    // Two walls meeting at (1000,333): from `a`, `b`'s far end is 9.5 mm off `a`'s line; from `b`, `a`'s
    // far end is 0.3 mm off `b`'s. The joint turns by far less than 5 degrees and the run is straight to
    // 0.4 mm, so both read one run: neither window is longer than its wall, and the two overlap.
    const src = plan(`wall id=a partition thickness 100 { (0,0) (1000,333) }
wall id=b partition thickness 100 { (1000,333) (30000,10000) }
window on a at 900 width 1200
window on b at 50 width 1200`);
    expect(warnings(src, openingCode)).toEqual([]);
    expect(warnings(src, "W_OPENING_OVERLAP")).toHaveLength(1);
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, []);
    const [a, b] = ctx.wallSegs;
    expect(inLineRunOf(ctx, a!).group).toBe(inLineRunOf(ctx, b!).group);
  });

  it("reads each run once for the lint run, charged before the work and never on a hit", () => {
    const src = plan(`wall id=p partition thickness 100 { (0,0) (3000,0) (8000,0) }\n${tee}`);
    const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, []);
    const [s0, s1] = ctx.wallSegs.filter((s) => s.wallId === "p");
    const first = inLineRunOf(ctx, s0!);
    const spent = ctx.work.inLineRunTests ?? 0;
    // The end index (one per segment) and the reads that grew the run, before the work.
    expect(spent).toBeGreaterThan(ctx.wallSegs.length);
    expect(inLineRunOf(ctx, s0!)).toBe(first);
    const second = inLineRunOf(ctx, s1!);
    expect(ctx.work.inLineRunTests).toBe(spent);
    // Each member sees the run as its own, under its own identity, and shares the run's id.
    expect([second.run.wallId, second.run.index]).toEqual(["p", 1]);
    expect([first.run.wallId, first.run.index]).toEqual(["p", 0]);
    expect(second.key).toBe(first.key);
    expect([first.offset, second.offset]).toEqual([0, 3000]);
    expect(first.members).toHaveLength(2);
    expect([first.run.a, first.run.b]).toEqual([
      { x: 0, y: 0 },
      { x: 8000, y: 0 },
    ]);
  });

  it("grows with the plan, never with every opening against every wall", () => {
    const tests = (src: string) => lintWork(src).inLineRunTests ?? 0;
    // One straight wall per host, none joined: the end index (one per segment), two bucket reads per
    // host growing its run, and one per opening for the overlap rule's grouping.
    const walls = (n: number) =>
      plan(
        Array.from(
          { length: n },
          (_, i) => `wall id=w${i} partition thickness 100 { (0,${i * 1000}) (3000,${i * 1000}) }
window on w${i} at 1500 width 900`,
        ).join("\n"),
      );
    for (const n of [1, 8, 20]) expect(tests(walls(n))).toBe(4 * n);
    // One wall of n in-line segments, a tee and a window on each: the run, its meeting walls and the
    // overlap sweep are read once; each opening's reach into them is a binary search.
    const tees = (n: number) =>
      plan(`wall id=p partition thickness 100 { ${Array.from({ length: n + 1 }, (_, i) => `(${i * 2000},0)`).join(" ")} }
${Array.from({ length: n }, (_, i) => `wall partition thickness 100 { (${i * 2000 + 1500},0) (${i * 2000 + 1500},1000) }\nwindow on p at ${i * 2000 + 600} width 400`).join("\n")}`);
    for (const n of [10, 20]) expect(tests(tees(2 * n))).toBeLessThanOrEqual(2.5 * tests(tees(n)));
    const windows = (n: number) =>
      plan(`wall id=p partition thickness 100 { (0,0) (60000,0) }
${Array.from({ length: n }, (_, i) => `window on p at ${1000 + i * 2000} width 900`).join("\n")}`);
    expect(tests(windows(25))).toBeLessThanOrEqual(25 * tests(windows(2)));
    // n runs of two walls, a door hosted on each but off its run: only W_DOOR_NEAR_CORNER reads the
    // runs. Each run sorts its members by storey order, read once for the storey, never per run.
    const doorsOff = (n: number) =>
      plan(
        Array.from(
          { length: n },
          (_, i) => `wall id=a${i} partition thickness 100 { (0,${i * 1000}) (1500,${i * 1000}) }
wall id=b${i} partition thickness 100 { (1500,${i * 1000}) (3000,${i * 1000}) }
door at (700,${i * 1000 + 400}) width 600 wall a${i}`,
        ).join("\n"),
      );
    for (const n of [10, 20, 40]) expect(tests(doorsOff(2 * n))).toBeLessThanOrEqual(2.5 * tests(doorsOff(n)));
  });
});

describe("an opening past a free end (RM9.95 item 2)", () => {
  const code = "W_OPENING_PAST_WALL_END";
  const freeEnd = (clause: string) =>
    plan(`${shell}
wall id=d partition thickness 100 { (4500,0) (4500,5000) }
room id=bed at (0,0) size 4500x8000 label "Bedroom"
room id=living at (4500,0) size 7500x8000 label "Living"
${clause}`);

  it("names the overhang and the free end, and its hints paste clean", () => {
    const src = freeEnd("door on d at 4700 width 900");
    const ds = warnings(src, code);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    expect(d.message).toContain("runs 150 mm past the free end of its wall at y 5000 (its span is y 4250–5150)");
    expect(src.slice(d.span!.start, d.span!.end)).toBe("door on d at 4700 width 900");
    expect(d.fixes).toBeUndefined();
    expect(d.hints).toContain("Or use width 600, the widest that fits at this centre.");
    const moved = /`(on d at \d+)`/.exec(d.hints![0]!)![1]!;
    for (const fixed of [src.replace("on d at 4700", moved), src.replace("width 900", "width 600")]) {
      const codes = lint(fixed).map((w) => w.code);
      expect(codes).not.toContain(code);
      expect(codes).not.toContain("W_OPENING_AT_JUNCTION");
    }
  });

  it.each([
    ["window", "window on p at 2500 width 2000", "x 3000", 500],
    ["cased opening", "opening on p at 300 width 1000", "x 0", 200],
  ])("reports a %s on a free-standing wall", (_, clause, end, over) => {
    const ds = warnings(plan(`wall id=p partition thickness 100 { (0,0) (3000,0) }\n${clause}`), code);
    expect(ds.map((d) => d.message.slice(0, d.message.indexOf(" ("))).map((m) => m.slice(m.indexOf("runs")))).toEqual([
      `runs ${over} mm past the free end of its wall at ${end}`,
    ]);
  });

  it("measures the far end of the whole run, and names a curve's end without a span", () => {
    const src = plan(`wall id=a partition thickness 100 { (0,0) (3000,0) }
wall id=b partition thickness 100 { (8000,0) (3000,0) }
window on a at 1500 width 4000`);
    expect(warnings(src, code)[0]!.message).toContain("runs 500 mm past the free end of its wall at x 0");
    // A wall folding back on itself at its end stops there too.
    const fold = plan("wall id=a partition thickness 100 { (0,0) (5000,0) (3000,0) }\nwindow on a at 4800 width 1000");
    expect(warnings(fold, code)[0]!.message).toContain("runs 300 mm past the free end of its wall at x 5000");
    const arc = plan(
      `wall id=c partition thickness 100 { (0,0) arc (6000,0) radius 3000 }\nwindow on c at 200 width 1000`,
    );
    const [d] = warnings(arc, code);
    expect(d!.message).toContain("runs 300 mm past the free end of its wall at (0, 0). No wall meets it there");
  });

  it.each([
    ["inside its wall", "door on d at 4500 width 900", []],
    ["past an end another wall meets (the junction's report)", "door on d at 100 width 900", ["W_OPENING_AT_JUNCTION"]],
    ["wider than its whole run (the longer-than-wall report)", "opening on d at 2500 width 6000", [openingCode]],
  ])("says nothing for an opening %s", (_, clause, others) => {
    const codes = lint(freeEnd(clause)).map((w) => w.code);
    expect(codes).not.toContain(code);
    for (const o of others) expect(codes).toContain(o);
  });

  it.each([200, 50])("says nothing where a wall %i mm thick carries the line on (a known limit)", (t) => {
    const src = plan(`wall id=a partition thickness 100 { (0,0) (3000,0) }
wall id=b partition thickness ${t} { (3000,0) (8000,0) }
window on a at 2800 width 800`);
    expect(warnings(src, code)).toEqual([]);
  });

  it.each([
    [
      "a wall across the line just past the free end",
      `wall id=h partition thickness 100 { (0,5050) (9000,5050) }
wall id=d partition thickness 100 { (4500,0) (4500,4980) }
door on d at 4700 width 900`,
    ],
    [
      "a tee inside the span near the free end",
      `wall id=d partition thickness 100 { (0,0) (5000,0) }
wall partition thickness 100 { (4800,0) (4800,3000) }
window on d at 4700 width 1000`,
    ],
    [
      "a tee inside the span at the far jamb",
      `wall id=a partition thickness 100 { (0,0) (3000,0) }
wall partition thickness 100 { (100,0) (100,3000) }
window on a at 300 width 900`,
    ],
  ])("leaves the opening to W_OPENING_AT_JUNCTION alone when %s", (_, body) => {
    const ds = lint(plan(body)).filter((d) => /^W_OPENING_/.test(d.code!));
    expect(ds.map((d) => d.code)).toEqual(["W_OPENING_AT_JUNCTION"]);
  });

  it.each([
    [
      "a corner at the other end",
      "wall id=a partition thickness 100 { (0,3000) (0,0) (1000,0) }\ndoor on a at 3525 width 990",
      "W_DOOR_NEAR_CORNER",
      "runs 20 mm past the free end of its wall at x 1000",
    ],
    [
      "a tee at the other end",
      "wall id=a partition thickness 100 { (0,0) (1000,0) }\nwall partition thickness 100 { (100,0) (100,2000) }\nwindow on a at 600 width 900",
      "W_OPENING_AT_JUNCTION",
      "runs 50 mm past the free end of its wall at x 1000",
    ],
  ])("reports both defects when %s is met as well", (_, body, other, past) => {
    const ds = lint(plan(body)).filter((d) => /^W_OPENING_|CORNER/.test(d.code!));
    expect(ds.map((d) => d.code).sort()).toEqual([other, code].sort());
    expect(ds.find((d) => d.code === code)!.message).toContain(past);
  });
});

describe("an opening centred past a free end (RM9.828)", () => {
  const code = "W_OPENING_PAST_WALL_END";
  const wall = (path: string) => `wall id=w partition thickness 400 { ${path} }`;
  const line = wall("(0,0) (3000,0)");
  const at = (kind: string, x: number, y = 0) => `${kind} at (${x},${y}) width 800 wall w`;

  it("fails strict lint even when the resolver accepts the whole window outside the wall", () => {
    const src = plan(`${line}\n${at("window", 3500)}`);
    expect(compile(src).diagnostics).toEqual([]);
    const strict = lintReport(src, { strict: true });
    expect(strict.ok).toBe(false);
    expect(strict.diagnostics.map((d) => d.code)).toEqual([code]);
    const [d] = lint(src);
    expect(d!.message).toContain("runs 900 mm past the free end of its wall at x 3000 (its span is x 3100–3900)");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(at("window", 3500));
    expect(d!.hints!.join(" ")).not.toContain("use width");
    const move = /`(at \([^)]+\))`/.exec(d!.hints![0]!)![1]!;
    const fixed = src.replace("at (3500,0)", move);
    for (const s of [fixed, fixed.replace("width 800", "width 700"), src.replace("(3000,0)", "(3900,0)")]) {
      expect(compile(s).diagnostics).toEqual([]);
      expect(lintReport(s, { strict: true }).ok).toBe(true);
    }
  });

  it.each(["door", "window", "opening"])("checks %s jambs at both ends in either direction", (kind) => {
    for (const path of ["(0,0) (3000,0)", "(3000,0) (0,0)"]) {
      for (const x of [2600, 2600.125, 3000, 3050, 3400, 3500, 3600, 5000]) {
        for (const centre of [x, 3000 - x]) {
          const src = plan(`${wall(path)}\n${at(kind, centre)}`);
          const ds = warnings(src, code);
          expect(ds, src).toHaveLength(x === 2600 ? 0 : 1);
          if (x === 5000)
            expect(compile(src).diagnostics.map((d) => d.code)).toEqual([`W_${kind.toUpperCase()}_OFF_WALL`]);
        }
      }
    }
    expect(warnings(plan(`${line}\n${at(kind, 1500, 900)}`), code)).toEqual([]);
  });

  it.each(["door", "window", "opening"])("measures %s jambs past either end of a curved wall", (kind) => {
    // Beyond the east end by atan(1/6) radians. Parallel jambs span a chord on the inner face.
    for (const path of ["(0,0) arc (6000,0) radius 3000 cw", "(6000,0) arc (0,0) radius 3000 ccw"]) {
      const src = plan(`${wall(path)}\n${at(kind, 6000, 500)}`);
      expect(compile(src).diagnostics).toEqual([]);
      const ds = lint(src).filter((d) => d.code === code);
      expect(ds).toHaveLength(1);
      expect(ds[0]!.message).toContain(
        `${kind === "window" ? 895 : 925} mm past the free end of its wall at (6000, 0)`,
      );
      expect(warnings(src.replace("6000,500", "6000,-500"), code)).toEqual([]);
    }
  });

  it("reports a span wholly past a joined wall end unless the junction owns the defect", () => {
    for (const path of ["(0,0) (3000,0)", "(3000,0) (0,0)"]) {
      const host = `wall id=w exterior thickness 400 { ${path} }
wall partition thickness 100 { (3000,-1000) (3000,2000) }`;
      const reports = (x: number) => {
        const src = plan(`${host}\nwindow at (${x},0) width 500 wall w`);
        expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        return lint(src).filter((d) => d.code === code || d.code === "W_OPENING_AT_JUNCTION");
      };
      const far = reports(3500);
      expect(far.map((d) => d.code)).toEqual([code]);
      expect(far[0]!.message).toContain("750 mm past the end of its wall at x 3000");
      expect(far[0]!.message).toContain("meets another wall");
      expect(far[0]!.message).not.toContain("free end");
      expect(far[0]!.hints!.join(" ")).not.toContain("extend");
      // The face is at 3050. At exactly 200 mm of nib the junction rule is silent.
      for (const x of [3499.875, 3300, 3280, 3200])
        expect(reports(x).map((d) => d.code)).toEqual(["W_OPENING_AT_JUNCTION"]);
    }
  });

  it("reads a centre beyond the arc sweep out to the host's radial reach", () => {
    for (const path of ["(0,0) arc (6000,0) radius 3000 cw", "(6000,0) arc (0,0) radius 3000 ccw"]) {
      const src = plan(`${wall(path)}\n${at("window", 6300, 500)}`);
      expect(compile(src).diagnostics).toEqual([]);
      expect(warnings(src, code).map((d) => d.message)).toEqual([
        expect.stringContaining("851 mm past the free end of its wall at (6000, 0)"),
      ]);
      // The resolver centres the first point on the circle. These keep their written coordinates.
      for (const off of [src.replace("thickness 400", "thickness 360"), src.replace("6300,500", "6300,520")]) {
        expect(compile(off).diagnostics.map((d) => d.code)).toEqual(["W_WINDOW_OFF_WALL"]);
        expect(warnings(off, code)).toHaveLength(1);
      }
      expect(warnings(src.replace("6300,500", "6600,500"), code)).toEqual([]);
    }
  });

  it("offers a checked move onto a wall beside a room from wholly outside", () => {
    const src = plan(`wall id=w exterior thickness 400 { (0,0) (3000,0) }
room id=r at (0,0) size 3000x3000
${at("window", 3500)}`);
    const [d] = warnings(src, code);
    const first = d!.hints![0]!;
    expect(first).toMatch(/^Move the window /);
    expect(first).not.toContain("still opens between");
    const move = /`(at \([^)]+\))`/.exec(first)![1]!;
    expect(move).toBe("at (2600, 0)");
    const fixed = src.replace("at (3500,0)", move);
    for (const s of [fixed, fixed.replace("width 800", "width 700")]) {
      expect(warnings(s, code)).toEqual([]);
      expect(warnings(s, "W_OPENING_AT_JUNCTION")).toEqual([]);
    }
  });

  it("moves a window with one jamb still on the wall back beside the room", () => {
    const src = plan(`wall id=w exterior thickness 200 { (0,0) (3000,0) }
room id=r at (0,0) size 3000x3000
${at("window", 3250)}`);
    expect(compile(src).diagnostics).toEqual([]);
    const [d] = warnings(src, code);
    const first = d!.hints![0]!;
    expect(first).toMatch(/^Move the window /);
    const move = /`(at \([^)]+\))`/.exec(first)![1]!;
    expect(move).toBe("at (2600, 0)");
    const fixed = src.replace("at (3250,0)", move);
    for (const s of [fixed, fixed.replace("width 800", "width 700")]) {
      expect(compile(s).diagnostics).toEqual([]);
      expect(lint(s).filter((w) => w.code === code || w.code === "W_OPENING_AT_JUNCTION")).toEqual([]);
    }
  });

  it("still suggests moving a partly overhanging window when no checked position fits", () => {
    const src = plan(`${line}
window at (1500,0) width 2200 wall w
${at("window", 3250)}`);
    const [d] = warnings(src, code);
    expect(d!.hints![0]).toBe("Move the window back along its wall.");
    expect(d!.hints!.join(" ")).not.toContain("`at (");
  });

  it("keeps the 150 mm door overrun on the upper storey", () => {
    const src = plan(`level 0 { room at (0,0) size 3000x3000 }
level 1 {
wall id=w partition thickness 200 { (0,0) (3000,0) }
door on w at 2750 width 800
}`);
    const { ir, levels, diagnostics } = resolvePlan(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const upper = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[1]!;
    const total = upper.building!.planSteps!;
    total.left = 0;
    const skips: string[] = [];
    const ctx = buildLintContext(upper.ir, DEFAULT_RULESET, [], upper.building, (reason) => skips.push(reason));
    const found = openingPastWallEnd.check(ctx);
    expect(found.map((d) => d.code)).toEqual([code]);
    expect(found[0]!.message).toContain("150 mm past the free end of its wall at x 3000");
    expect(skips).toEqual([]);
    expect(total.left).toBe(0);
  });

  it("bounded work across storeys", () => {
    const points = Array.from({ length: 480 }, (_, i) => `(${i * 1000},3000)`).join(" ");
    const src = plan(`${line}
wall partition thickness 100 { ${points} }
for i in 0..251 { window at (3500,0) width 3200 wall w }`);
    const { ir, diagnostics } = resolvePlan(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const run = (left: number) => {
      const planSteps = { left };
      const skips: string[] = [];
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, [], undefined, (reason) => skips.push(reason));
      expect(ctx.wallSegs).toHaveLength(480);
      const found = openingPastWallEnd.check({ ...ctx, building: { ...ctx.building, planSteps } });
      return { count: found.length, skips, left: planSteps.left };
    };
    expect(run(0)).toEqual({ count: 250, skips: ["plan-budget"], left: 0 });
    expect(run(1023)).toEqual({ count: 250, skips: ["plan-budget"], left: 63 });
    expect(run(1024)).toEqual({ count: 251, skips: [], left: 0 });
  });

  it("distinguishes a short meeting wall from a return of the host and a junction set back from its end", () => {
    const src = plan(`${line}
wall partition thickness 100 { (3000,0) (3000,100) }
window at (3500,0) width 500 wall w`);
    expect(warnings(src, code)[0]!.message).toContain("meets another wall");
    const setBack = src.replace("(3000,0) (3000,100)", "(2900,-1000) (2900,2000)").replace("3500,0", "3300,0");
    expect(warnings(setBack, "W_OPENING_AT_JUNCTION")).toHaveLength(1);
    expect(warnings(setBack, code)).toEqual([]);
    const corner = src.replace("window", "door");
    expect(warnings(corner, "W_DOOR_NEAR_CORNER")).toHaveLength(1);
    expect(warnings(corner, code)).toEqual([]);
  });

  it("keeps a flush cased jamb distinct from a window at the same junction", () => {
    const host = `${line}
wall partition thickness 100 { (3000,-1000) (3000,2000) }`;
    for (const kind of ["door", "window", "opening"]) {
      const src = plan(`${host}\n${kind} at (3300,0) width 500 wall w`);
      const ds = lint(src).filter((d) => d.code === code || d.code === "W_OPENING_AT_JUNCTION");
      expect(ds.map((d) => d.code)).toEqual([kind === "opening" ? code : "W_OPENING_AT_JUNCTION"]);
      const far = src.replace("3300,0", "3500,0");
      const [d] = warnings(far, code);
      const move = /`(at \([^)]+\))`/.exec(d!.hints![0]!)![1]!;
      const fixed = far.replace("at (3500,0)", move);
      expect(warnings(fixed, code)).toEqual([]);
      expect(warnings(fixed, "W_OPENING_AT_JUNCTION")).toEqual([]);
    }
  });

  it("bounded work", () => {
    const src = plan(`${line}
wall partition thickness 100 { (3000,-1000) (3000,2000) }
window at (3500,0) width 500 wall w
window at (4500,0) width 500 wall w`);
    const { ir } = resolvePlan(src);
    const first = DIAGNOSTIC_STEPS + 5;
    const run = (left: number) => {
      const remaining = { left: MAX_EVAL_STEPS };
      const storey = storeyAllowance(remaining);
      storey.take(MAX_EVAL_STEPS - left);
      const skips: string[] = [];
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, [], undefined, (reason) => skips.push(reason));
      const found = openingPastWallEnd.check(ctx, storey);
      return { skipped: skips, count: found.length, left: remaining.left };
    };
    const measure = vi.spyOn(junctions, "standingJunctionSpans");
    try {
      expect(run(1)).toMatchObject({ skipped: ["opening-budget"], count: 0, left: 1 });
      expect(measure).not.toHaveBeenCalled();
    } finally {
      measure.mockRestore();
    }
    expect(run(2)).toMatchObject({ skipped: ["opening-budget"], count: 0, left: 0 });
    expect(run(4)).toMatchObject({ skipped: ["opening-budget"], count: 0, left: 1 });
    expect(run(2 * first - 1)).toMatchObject({ skipped: ["opening-budget"], count: 1, left: DIAGNOSTIC_STEPS - 1 });
    expect(run(2 * first)).toMatchObject({ skipped: [], count: 2, left: 0 });

    const check = openingPastWallEnd.check;
    const spy = vi.spyOn(openingPastWallEnd, "check").mockImplementation((ctx) => {
      const budget = storeyAllowance(undefined);
      budget.take(MAX_EVAL_STEPS - first);
      return check(ctx, budget);
    });
    try {
      const { diagnostics, coverage } = lintWithCoverage(src);
      const family = coverage!.families.find((f) => f.family === "openings")!;
      expect(family.status).toBe("partial");
      expect(family.skipped).toContainEqual({
        reason: "opening-budget",
        codes: [code],
        why: "the step limit stopped the wall-end check for openings on this storey",
      });
      expect(diagnostics.filter((d) => d.code === code).map((d) => d.message)).toEqual([
        expect.stringContaining("750 mm past the end"),
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  it("distinguishes a free end from an internal vertex, a continuation and a closed corner", () => {
    const past = at("window", 3500);
    for (const host of [
      wall("(0,0) (3000,0) (7000,0)"),
      wall("(0,2000) (0,0) (3000,0) (3000,2000)"),
      wall("(0,0) (3000,0) (3000,2000) (0,2000) close"),
      wall("(0,0) (3000,0) (3000,100) (0,100) close"),
      `${line}\nwall partition thickness 400 { (7000,0) (3000,0) }`,
    ]) {
      expect(warnings(plan(`${host}\n${past}`), code), host).toEqual([]);
    }
    expect(warnings(plan(`${wall("(0,0) (1500,0) (3000,0)")}\n${past}`), code)).toHaveLength(1);
  });

  it("quotes the checked centre without rounding a jamb back outside", () => {
    const src = plan(`${wall("(0,0) (3000.875,0)")}\n${at("window", 3500.875)}`);
    const [d] = warnings(src, code);
    const move = /`(at \([^)]+\))`/.exec(d!.hints![0]!)![1]!;
    expect(move).toBe("at (2600.875, 0)");
    expect(warnings(src.replace("at (3500.875,0)", move), code)).toEqual([]);
  });

  it("does not suggest a one-ended extension for a span passing both ends", () => {
    const src = plan(`${line}\nwindow at (3500,0) width 9000 wall w`);
    const [d] = warnings(src, code);
    expect(d!.hints).toContain("Move the window to a longer clear stretch of wall.");
    expect(d!.hints!.join(" ")).not.toContain("extend");
  });

  it("keeps the source and storey of each transformed instance", () => {
    const lib = plan(`component Bay() {\n${line}\n${at("window", 3500)}\n}`);
    const world = makeVirtualWorld({ "bay.arch": lib });
    const src = plan(`import "bay.arch": Bay
level 1 { place Bay() as a at (0,0) rotate 90 }
level 2 { place Bay() as a at (0,0) mirror x
place Bay() as b at (6000,0) rotate 270 mirror y }`);
    expect(compile(src, { world }).diagnostics).toEqual([]);
    const ds = lint(src, { world }).filter((d) => d.code === code);
    expect(ds.map((d) => [d.file, d.level, ownerOfSpan(d.span)?.id])).toEqual([
      ["bay.arch", 1, "a.window_1"],
      ["bay.arch", 2, "a.window_1"],
      ["bay.arch", 2, "b.window_1"],
    ]);
    for (const d of ds) expect(d.message).toContain("runs 900 mm past");
  });
});

describe("a door's corner past an in-line vertex (RM9.95)", () => {
  it("is W_DOOR_NEAR_CORNER's, as with no vertex", () => {
    const corner = (pts: string) =>
      lint(plan(`wall id=s exterior thickness 200 { ${pts} close }\ndoor on s at 7400 width 900`))
        .filter((d) => /CORNER|OPENING_/.test(d.code!))
        .map((d) => `${d.code}: ${d.message}`);
    const plain = corner("(0,0) (8000,0) (8000,5000) (0,5000)");
    expect(plain).toHaveLength(1);
    expect(plain[0]).toContain("W_DOOR_NEAR_CORNER: ");
    expect(corner("(0,0) (7500,0) (8000,0) (8000,5000) (0,5000)")).toEqual(plain);
  });
});

describe("openings on one run across a joint (RM9.95)", () => {
  it("overlap as they do on one wall", () => {
    const pair = (walls: string, second: string) =>
      lint(plan(`${walls}\nwindow on a at 2500 width 4000\n${second}`))
        .filter((d) => d.code === "W_OPENING_OVERLAP")
        .map((d) => d.message);
    const one = pair("wall id=a partition thickness 100 { (0,0) (3000,0) (8000,0) }", "window on a at 4000 width 1000");
    const two = pair(
      "wall id=a partition thickness 100 { (0,0) (3000,0) }\nwall id=b partition thickness 100 { (3000,0) (8000,0) }",
      "window on b at 1000 width 1000",
    );
    expect(one).toHaveLength(1);
    expect(two).toEqual(one);
  });
});

describe("the open-shell skip reads every exterior wall that stands (RM9.95 item 3)", () => {
  const outside = `${shell}\n${partition(-4000)}`;
  const detached = (attrs: string) => `wall exterior thickness 200 ${attrs}{ (20000,0) (20000,8000) }`;
  it.each([
    ["storey-high", "", 0],
    ["parapet-high", "height 900 ", 0],
    ["demolished", "status demolish ", 1],
  ])("a %s detached exterior wall with free ends", (_, attrs, fired) => {
    const src = plan(`${outside}\n${detached(attrs)}`);
    expect(warnings(src, wallCode)).toHaveLength(fired);
    const skipped = lintWithCoverage(src).coverage!.families.find((f) => f.family === "enclosure")?.skipped ?? [];
    expect(skipped.some((s) => s.reason === "open-exterior-run")).toBe(fired === 0);
  });
});
