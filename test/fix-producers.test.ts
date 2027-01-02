/** off-wall opening fix (W_*_OFF_WALL → attachment form); opening width fix (E_*_WIDTH → has-placeholders); attach-position fix (E_ATTACH_POS_RANGE → machine-app… */

import { readFileSync } from "node:fs";
import { sha256 } from "./helpers/digest.js";
import { WINDOW_INLINE_ROWS } from "./tables/window-kinds-plans.js";
import { ROOF_EDGES_INLINE_ROWS } from "./tables/roof-edges-plans.js";
import { ROOF_PLANES_INLINE_ROWS } from "./tables/roof-planes-plans.js";
import { named } from "./helpers/off-wall.js";
import { describe, expect, it } from "vitest";
import { type Diagnostic, applyFixes, compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";

/**
 * Fix producers (T2c): the syntactic suggestions a compile attaches to specific
 * diagnostics. Each test drives the full loop an agent / `arch fix` uses — read the
 * `diagnostics[].fixes`, apply via `applyFixes`, recompile — and asserts the result
 * is diagnostic-free with the intended geometry. Machine-applicable producers are
 * held to the boundary law: the applied edit must compile to the intended plan.
 */

const shell = (door: string): string => `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Room"
  ${door}
}`;

describe("off-wall opening fix (W_*_OFF_WALL → attachment form)", () => {
  it.each(["door", "window", "opening"])("attaches a %s without reprinting the other clauses (RM9.770)", (kind) => {
    const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
    for (const [width, mm] of [
      ["1/0.00125", 800],
      ["(1 / 0.00100)", 1000],
    ] as const) {
      const src = `plan "P" { ${wall} ${kind} at (1500,500) head 2100.00004 wall w  width ${width} }`;
      const d = compile(src).diagnostics.find((d) => d.code?.endsWith("_OFF_WALL"))!;
      const { output, applied } = applyFixes(src, d.fixes!);
      expect(applied).toHaveLength(1);
      expect(output).toBe(src.replace("at (1500,500)", "on w at 37.5%").replace(" wall w ", " "));
      expect(compile(output).diagnostics).toEqual([]);
      expect(resolvePlan(output).ir!.elements.find((e) => e.kind === kind)).toMatchObject({ width: mm });
      if (kind === "door") expect(describePlan(output).doors[0]!.width).toBe(mm);
    }
  });

  it("rewrites a floating door onto its nearest wall (machine-applicable) and the applied plan hosts it", () => {
    const src = shell("door id=d at (2500,9000) width 900 wall exterior hinge left swing in");
    const diag = compile(src).diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL");
    expect(diag).toBeDefined();
    const fixes = diag!.fixes!;
    expect(fixes).toHaveLength(1);
    expect(fixes[0]!.applicability).toBe("machine-applicable");
    // The rewrite pins the door to wall w1 at the projected position (63.889%).
    expect(fixes[0]!.edits[0]!.newText).toBe("door id=d on w1 at 63.889% width 900 hinge left swing in");

    const applied = applyFixes(src, fixes).output;
    const r2 = compile(applied);
    // No residual off-wall warning (the door now has a host).
    expect(r2.diagnostics.map((d) => d.code)).not.toContain("W_DOOR_OFF_WALL");
    const d = describePlan(applied).doors.find((x) => x.id === "d")!;
    expect(d.between).toEqual(["exterior", "r"]);

    // Golden: the applied plan is byte-identical to the equivalent hand-attached door.
    const hand = shell("door id=d on w1 at 63.889% width 900 hinge left swing in");
    expect(compile(applied).svg).toBe(compile(hand).svg);
  });

  it("applies to windows and openings too", () => {
    for (const [kw, code] of [
      ["window", "W_WINDOW_OFF_WALL"],
      ["opening", "W_OPENING_OFF_WALL"],
    ] as const) {
      const src = shell(`${kw} id=x at (2500,9000) width 1000 wall w1`);
      const diag = compile(src).diagnostics.find((d) => d.code === code)!;
      expect(diag.fixes![0]!.applicability).toBe("machine-applicable");
      const applied = applyFixes(src, diag.fixes!).output;
      expect(applied).toContain(`${kw} id=x on w1 at`);
      expect(compile(applied).diagnostics.map((d) => d.code)).not.toContain(code);
    }
  });
});

describe("opening width fix (E_*_WIDTH → has-placeholders)", () => {
  it("suggests a placeholder width that is never auto-applied", () => {
    const src = shell("door id=d at (2500,0) width 0 wall exterior");
    const diag = compile(src).diagnostics.find((d) => d.code === "E_DOOR_WIDTH")!;
    expect(diag.fixes![0]!.applicability).toBe("has-placeholders");
    expect(diag.fixes![0]!.edits[0]!.newText).toContain("width <positive-number>");
    // has-placeholders is refused by applyFixes at every gate.
    expect(applyFixes(src, diag.fixes!).applied).toHaveLength(0);
    expect(applyFixes(src, diag.fixes!, { maxApplicability: "maybe-incorrect" }).applied).toHaveLength(0);
    expect(applyFixes(src, diag.fixes!).output).toBe(src);
  });
});

describe("attach-position fix (E_ATTACH_POS_RANGE → machine-applicable)", () => {
  it("moves an out-of-range percent to the nearest place the door fits, and the applied plan raises nothing about it", () => {
    const src = shell("door id=d on w1 at 150% width 900");
    const diag = compile(src).diagnostics.find((d) => d.code === "E_ATTACH_POS_RANGE")!;
    expect(diag.fixes![0]!.applicability).toBe("machine-applicable");
    const applied = applyFixes(src, diag.fixes!).output;
    // The ring is 18000 long, its last side from 14000. The jamb keeps 100 to the corner's face, itself 100
    // from the axis: 4000 - 100 - 100 - 450 = 3350, and 17350 / 18000 rounds down to 96.388 %.
    expect(applied).toContain("on w1 at 96.388%");
    expect(compile(applied).diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
    const plain = new Set(lint(shell("")).map((d) => d.code));
    expect(lint(applied).filter((d) => !plain.has(d.code))).toEqual([]);
  });
});

describe("off-wall placements (RM9.637)", () => {
  const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
  const arc = "wall id=w exterior thickness 100 { (0,0) arc (5000,0) radius 2500 cw }";
  const diag = (src: string) => {
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.map((d) => d.code)).toEqual([expect.stringMatching(/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/)]);
    return ds[0]!;
  };
  /** `review` false: applied unasked once the statement names its wall, and for review until then (RM9.915). */
  const paste = (from: string, placement: string, review = false) => {
    const src = review ? from : named(from, diag(from));
    const warning = diag(src);
    const fixes = warning.fixes!;
    expect(describePlan(src).diagnostics.find((d) => d.code === warning.code)?.fixes).toEqual(fixes);
    expect(fixes).toHaveLength(1);
    const maxApplicability = review ? "maybe-incorrect" : "machine-applicable";
    expect(fixes[0]!.applicability).toBe(maxApplicability);
    if (review) expect(applyFixes(src, fixes).output).toBe(src);
    const { applied, output } = applyFixes(src, fixes, { maxApplicability });
    expect(applied).toHaveLength(1);
    expect(output).toContain(placement);
    expect(compile(output, { noCache: true }).diagnostics).toEqual([]);
    expect(lint(output)).toEqual([]);
    return output;
  };

  const wall = "wall id=w exterior thickness 200 { (0,0) (5000,0) }";
  const other = "wall id=p partition thickness 100 { (0,3000) (5000,3000) }";

  const bend = "wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) }";
  const ring = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
  const corner = "The nearest point is a wall corner. Move along one wall segment.";
  const split = "A room corner would fall between the jambs.";
  const floating = "door at (5500,-500) width 900";
  const refused = (src: string, hint?: string) => {
    const warning = diag(src);
    expect(warning.fixes).toBeUndefined();
    expect(warning.hints).toEqual(hint ? [hint] : undefined);
    expect(describePlan(src).diagnostics).toEqual([warning]);
  };

  it("explains a wall turn, including the closing vertex, and keeps a free end distinct (RM9.675)", () => {
    refused(plan(bend, floating), corner);
    refused(plan(ring, "window at (-500,-500) width 900"), corner);
    for (const at of ["(-500,-500)", "(4999,-500)"])
      refused(plan(bend, `window at ${at} width 900`), "Too little clear wall. Reduce the width or move it.");
    refused(plan(bend, "door at (5500,-500) width 6000"));
    refused(plan(arc, "door at (2500,0) width 900"), "The whole arc is equally near its centre.");
    // The line and arc share a tangent at (0,0).
    refused(plan(arc.replace("(0,0)", "(0,5000) (0,0)"), "window at (-500,0) width 900"));
    for (const width of [900, 1000])
      expect(compile(plan(bend, `door at (2500,0) width ${width}`)).diagnostics).toEqual([]);
  });

  it.each([
    [
      "the pocket panel needs more wall",
      plan(
        "wall id=w exterior thickness 200 { (0,0) (1500,0) (1500,1500) }",
        "door pocket at (2000,-500) width 900 slide left",
      ),
    ],
    [
      "windows occupy both runs",
      plan(
        "wall id=w exterior thickness 200 { (0,0) (2000,0) (2000,2000) }",
        "window at (1000,0) width 1200",
        "window at (2000,1000) width 1200",
        "door at (2500,-500) width 900",
      ),
    ],
    [
      "the corner clearances leave too little wall",
      plan(
        "wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,1000) (0,1000) close }",
        "door at (1400,-500) width 900",
      ),
    ],
  ])("withholds the corner move when %s (RM9.675)", (_, src) => refused(src));

  it("finds the only clear centre from either end of a run (RM9.675)", () => {
    // Two 200 mm corner clearances leave exactly 900 mm between x=200 and x=1100.
    const square = "wall id=w exterior thickness 200 { (0,0) (1300,0) (1300,1300) (0,1300) close }";
    for (const x of [-500, 1800]) {
      refused(plan(square, `door at (${x},-500) width 900`), corner);
      refused(plan(square, `door at (${x},-500) width 901`));
    }
    const moved = plan(square, "door at (650,0) width 900");
    expect(compile(moved).diagnostics).toEqual([]);
    expect(lint(moved)).toEqual([]);
  });

  it("explains a room corner strictly inside the printed jambs on one wall (RM9.675)", () => {
    // Top and bottom tie. 15% of the 20000 mm ring lands at (3000,0), with jambs at 2550 and 3450.
    const rooms = (x: number, y = 0) =>
      plan(
        ring,
        `room id=a at (0,${y}) size ${x}x4000 label ""`,
        `room id=b at (${x},${y}) size ${6000 - x}x4000 label "卧室"`,
        "opening at (3000,2000) width 900",
      );
    refused(rooms(3000), split);
    refused(rooms(3449).replace("opening", "door"), split);
    for (const x of [3450, 3451]) {
      const src = rooms(x).replace("opening", "window");
      const warning = diag(src);
      expect(warning.hints).toBeUndefined();
      expect(warning.fixes).toHaveLength(1);
      const { output } = applyFixes(src, warning.fixes!, { maxApplicability: "maybe-incorrect" });
      expect(output).toContain("window on w at 15% width 900");
      expect(compile(output).diagnostics).toEqual([]);
    }
    expect(compile(rooms(3000).replace("(3000,2000)", "(1500,0)")).diagnostics).toEqual([]);
    // Both still block a move, but neither proves a corner on the wall.
    refused(rooms(3000, 1));
    refused(
      plan(ring, "room id=a polygon (0,0) (3000,0) (6000,0) (6000,4000) (0,4000)", "window at (3000,2000) width 900"),
    );
  });

  it("keeps a tied alternative and never attributes one wall's corner to another (RM9.675)", () => {
    const second = "wall id=p partition thickness 100 { (500,-1000) (8500,-1000) }";
    paste(plan(bend, second, "window at (5000,-500) width 900"), "window on p at 56.25% width 900", true);
    refused(plan(bend, second, floating + " wall w"));
    const opposite = "wall id=p partition thickness 100 { (0,-1000) (5000,-1000) (5000,-4000) }";
    refused(plan(bend, opposite, floating));
    refused(plan(opposite, bend, floating));
  });

  it("uses the placed wall's turn and keeps each storey's own answer (RM9.675)", () => {
    const unit = ["component c() {", bend, "}", "place c() as west at (0,0)"];
    const mirrored = [...unit, "place c() as east at (15000,0) mirror x"];
    refused(plan(...mirrored, "door at (9500,-500) width 900 wall east.w"), corner);
    // Same source span. The note points at the middle of west.w, but only east.w is eligible.
    refused(plan(...mirrored, "door at (2500,-500) width 900 wall east.w"));
    refused(plan(...unit, "place c() as east at (15000,0) rotate 90", "door at (15500,5500) width 900"), corner);
    const src = plan("level 1 {", bend, floating, "}", "level 2 {", wall.replace("5000", "11000"), floating, "}");
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "W_DOOR_OFF_WALL"]);
    expect(ds[0]!.hints).toEqual([corner]);
    expect(ds[0]!.fixes).toBeUndefined();
    expect(ds[1]!.hints).toBeUndefined();
    expect(ds[1]!.fixes?.[0]?.edits[0]?.newText).toBe("door on w at 50% width 900");
    refused(applyFixes(src, ds[1]!.fixes!, { maxApplicability: "maybe-incorrect" }).output, corner);
  });

  it("uses a meeting wall's face as the jamb of a cased opening only", () => {
    const meeting = "wall id=p partition thickness 100 { (2000,0) (2000,3000) }";
    const src = plan(wall, meeting, "opening at (2500,400) width 900");
    // 2500 - 450 = 2000 + 50. At 2499 we cut the face, at 2501 we leave a 1 mm nib.
    paste(src, "opening on w at 50% width 900");
    for (const x of [2499, 2501, 2599]) {
      const near = src.replace("2500", String(x));
      expect(diag(near).fixes).toBeUndefined();
      expect(lint(near.replace(`at (${x},400)`, `on w at ${x}`)).map((d) => d.code)).toContain("W_OPENING_AT_JUNCTION");
    }
    paste(src.replace("2500", "2600"), "opening on w at 52% width 900");
    for (const kind of ["window", "door"]) expect(diag(src.replace("opening", kind)).fixes).toBeUndefined();
  });

  const left = "door id=a on w at 40% width 900 hinge left";
  const right = "door id=b at (2900,-800) width 900 hinge right";
  it("recognises a shared latch but keeps the full mullion between independent doors", () => {
    // Latch at 2450 from both sides. A hinge there, a gap or an overlap breaks the pair.
    const src = plan(wall, left, right);
    paste(src, "door id=b on w at 58% width 900 hinge right");
    expect(diag(src.replace("hinge right", "hinge left")).fixes).toBeUndefined();
    for (const x of [2899, 2901, 2999]) expect(diag(src.replace("2900", String(x))).fixes).toBeUndefined();
    paste(src.replace("2900", "3000"), "door id=b on w at 60% width 900");
  });

  it("can apply both leaves in one pass in either order", () => {
    const floating = `${left.replace("on w at 40%", "at (2000,-800)")} wall w`;
    for (const pair of [
      [floating, `${right} wall w`],
      [`${right} wall w`, floating],
    ]) {
      const src = plan(wall, ...pair);
      const ds = compile(src).diagnostics;
      expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "W_DOOR_OFF_WALL"]);
      const fixes = ds.flatMap((d) => d.fixes ?? []);
      expect(fixes.map((f) => f.applicability)).toEqual(["machine-applicable", "machine-applicable"]);
      const { output, applied } = applyFixes(src, fixes);
      expect(applied).toHaveLength(2);
      expect(output).toContain(left);
      expect(output).toContain("door id=b on w at 58% width 900 hinge right");
      expect(compile(output, { noCache: true }).diagnostics).toEqual([]);
      expect(lint(output)).toEqual([]);
    }
  });

  it("checks the shared latch again after printing the proposed position", () => {
    // 57.988% of 5001 is 2899.97988. Use millimetres to keep both jambs at 2450.
    paste(plan(wall.replace("5000", "5001"), left.replace("40%", "2000"), right), "on w at 2900 width 900", true);
  });

  it("reserves a component's own proposed window before moving an outside door", () => {
    const src = plan(
      "component c() {",
      wall.replace("id=w", "id=shell"),
      "window at (2500,-800) width 900 wall shell",
      "}",
      "place c() as west at (0,0)",
      "door at (2500,400) width 900",
    );
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_WINDOW_OFF_WALL", "W_DOOR_OFF_WALL"]);
    expect(ds[1]!.fixes).toBeUndefined();
    // The component holds no room, so its window waits for review (RM9.915).
    const { applied, output } = applyFixes(
      src,
      ds.flatMap((d) => d.fixes ?? []),
      { maxApplicability: "maybe-incorrect" },
    );
    expect(applied).toHaveLength(1);
    expect(output).toContain("window on shell at 50% width 900");
    expect(diag(output).code).toBe("W_DOOR_OFF_WALL");
    expect(lint(output)).toEqual([]);
    const both = output.replace("at (2500,400)", "on west.shell at 50%");
    expect(lint(both).map((d) => d.code)).toContain("W_OPENING_OVERLAP");
    paste(output.replace("2500,400", "1000,400"), "door on west.shell at 20% width 900");
  });

  it("checks the opening of the named instance in the plan's frame", () => {
    const component = (extra = "") =>
      plan(
        "component c() {",
        wall.replace("id=w", "id=shell"),
        extra,
        "}",
        "place c() as west at (0,0)",
        "place c() as east at (15000,0) mirror x",
        "door at (2500,400) width 900",
      );
    paste(component(), "door on west.shell at 50% width 900");
    expect(diag(component("window at (2500,150) width 900")).fixes).toBeUndefined();
    const pair = component("door id=a on shell at 40% width 900 hinge left").replace(
      "door at (2500,400) width 900",
      right,
    );
    paste(pair, "door id=b on west.shell at 58% width 900 hinge right");
    const blocked = component("window on shell at 50% width 900");
    expect(diag(blocked).fixes).toBeUndefined();
    const reflected = blocked.replace("2500,400", "12500,400");
    expect(diag(reflected).fixes).toBeUndefined();
    expect(lint(reflected.replace("at (12500,400)", "on east.shell at 50%")).map((d) => d.code)).toContain(
      "W_OPENING_OVERLAP",
    );
    paste(reflected.replace("12500,400", "14000,400"), "door on east.shell at 20% width 900");
    const rotated = blocked.replace("mirror x", "rotate 90").replace("2500,400", "15400,2500");
    expect(diag(rotated).fixes).toBeUndefined();
    paste(rotated.replace("15400,2500", "15400,1000"), "door on east.shell at 20% width 900");
  });

  it("tries the other equally near wall and explains a short straight run", () => {
    const short = wall.replace("5000", "2600");
    const floating = "opening at (2500,1500) width 900";
    const blocked = diag(plan(short, floating));
    expect(blocked.fixes).toBeUndefined();
    expect(blocked.hints).toEqual([expect.stringContaining("Too little clear wall")]);
    paste(plan(short, floating.replace("2500", "1300")), "opening on w at 50% width 900");
    paste(plan(short, other, floating), "opening on p at 50% width 900", true);
    paste(plan(wall, other, "window on w at 50% width 900", floating), "opening on p at 50% width 900", true);
    expect(diag(plan(short, other, floating + " wall w")).fixes).toBeUndefined();
    expect(diag(plan(short, other, floating.replace("1500", "1499"))).fixes).toBeUndefined();
  });

  it.each([
    ["window", "hinge left", "E_WINDOW_KIND_CLAUSE", "window on w at 50% width 900"],
    ["door sliding", "hinge left", "E_DOOR_KIND_CLAUSE", "door sliding on w at 50% width 1600"],
    ["door sliding", "open 2", "E_DOOR_OPEN_RANGE", "door sliding on w at 50% width 1600 open 1"],
  ])("keeps comments when fixing %s %s by default", (kind, clause, code, corrected) => {
    const width = /width \d+/.exec(corrected)![0];
    for (const placement of ["on w at 50%", "at (2500,0)"]) {
      for (const gap of [" ", " # keep me\n  ", " # keep me\r\n  ", "\n  "]) {
        const src = plan(wall, `${kind} ${placement}${gap}${width} ${clause}`);
        const ds = compile(src, { noCache: true }).diagnostics;
        expect(ds.map((d) => d.code)).toEqual([code]);
        const fixes = ds[0]!.fixes!;
        const wrapped = gap.includes("\n");
        expect(fixes.map((f) => f.applicability)).toEqual([wrapped ? "maybe-incorrect" : "machine-applicable"]);
        if (wrapped) expect(applyFixes(src, fixes).output).toBe(src);
        const { output, applied } = applyFixes(src, fixes, { maxApplicability: "maybe-incorrect" });
        expect(applied).toHaveLength(1);
        expect(output).toBe(
          plan(wall, placement.startsWith("on") ? corrected : corrected.replace("on w at 50%", "at (2500, 0)")),
        );
        expect(compile(output).diagnostics).toEqual([]);
        expect(lint(output)).toEqual([]);
      }
    }
  });

  it("retains the nearer wall's projection in either order and preserves the authored width", () => {
    for (const [first, last, ref] of [
      [wall, other, "exterior"],
      [other, wall, "w"],
    ] as const) {
      const src = plan("let W = 800", first, last, `door at (2500,800) width W wall ${ref}`);
      const fixed = paste(src, "door on w at 50% width W");
      const wider = fixed.replace("W = 800", "W = 900");
      expect(compile(wider).diagnostics).toEqual([]);
      expect(lint(wider)).toEqual([]);
      expect(resolvePlan(wider).ir!.elements.find((e) => e.kind === "door")).toMatchObject({ width: 900 });
    }
  });

  it("keeps both the exact jamb limit and an unoccupied location next to a window", () => {
    // 450 / 5000 = 9%, so the left jamb is at 0.
    paste(plan(wall, "window at (450,900) width 900"), "window on w at 9% width 900");
    paste(plan(wall, "door at (450,1000) width 900"), "door on w at 9% width 900");
    const beside = "window on w at 1000 width 800";
    const floating = "opening at (2500,800) width 800";
    // [600,1400] and [2100,2900] leave 700 mm of solid wall.
    for (const lines of [
      [beside, floating],
      [floating, beside],
    ]) {
      paste(plan(wall, ...lines), "opening on w at 50% width 800");
    }
  });

  it("requires review for distinct walls at equal distance and keeps one shared foot on a straight run", () => {
    paste(plan(wall, other, "opening at (2500,1500) width 900"), "opening on w at 50% width 900", true);
    const split = wall.replace("(5000,0)", "(2500,0) (5000,0)");
    paste(plan(split, "door at (2500,800) width 800"), "door on w at 50% width 800");
  });

  it("only drops the refused clause when reprinting the shared door and window forms", () => {
    for (const [accepted, extra] of [
      ["door pocket on w at 50% width 900", "hinge near start"],
      ["door sliding on w at 50% width 1600", "swing inward"],
      ["door on w at 50% width 900", "lift high 2500"],
      ["window fixed on w at 50% width 900 sill 500 head 1900", "hinge left"],
    ] as const) {
      const src = plan(wall, `${accepted} ${extra}`);
      const ds = compile(src, { noCache: true }).diagnostics;
      expect(ds.map((d) => d.code)).toEqual([
        accepted.startsWith("door") ? "E_DOOR_KIND_CLAUSE" : "E_WINDOW_KIND_CLAUSE",
      ]);
      const { output, applied } = applyFixes(src, ds[0]!.fixes!);
      expect(applied).toHaveLength(1);
      expect(output).toBe(plan(wall, accepted));
      expect(compile(output, { noCache: true }).diagnostics).toEqual([]);
      expect(lint(output)).toEqual([]);
    }
  });

  it.each(["cw", "ccw"])("projects radially and counts the whole arc before a straight run (%s)", (dir) => {
    const curve = arc.replace("cw", dir);
    const sign = dir === "cw" ? -1 : 1;
    const fixed = paste(plan(curve, `window at (1000,${1500 * sign}) width 800`), "window on w at 25% width 800");
    const point = resolvePlan(fixed).ir!.elements.find((e) => e.kind === "window")!.at;
    expect(point.x).toBeCloseTo(2500 - 2500 / Math.SQRT2, 6);
    expect(point.y).toBeCloseTo((sign * 2500) / Math.SQRT2, 6);
    const mixed = curve.replace(" }", " (10000,0) }");
    // (2500π + 2500) / (2500π + 5000), rounded to three decimal places as a percentage.
    paste(plan(mixed, "window at (7500,1500) width 800"), "window on w at 80.551% width 800");
  });

  it("uses the nearer straight run in preference to the curve's chord, and refuses a slide on the curve", () => {
    const curve = "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2000 cw }";
    const straight = "wall id=y partition thickness 100 { (0,-1000) (4000,-1000) }";
    const slide = "door sliding at (2000,-400) width 1600";
    paste(plan(curve, straight, slide), "door sliding on y at 50% width 1600");
    const ds = compile(plan(curve, slide)).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "E_DOOR_KIND_CURVED"]);
    expect(ds[0]!.fixes).toBeUndefined();
  });

  it("keeps the width expression and checks both curved jambs", () => {
    const src = plan("let W = 800", arc, "opening at (1000,-1500) width W");
    const fixed = paste(src, "opening on w at 25% width W");
    const changed = fixed.replace("W = 800", "W = 900");
    expect(compile(changed).diagnostics).toEqual([]);
    expect(lint(changed)).toEqual([]);
    expect(resolvePlan(changed).ir!.elements.find((e) => e.kind === "opening")).toMatchObject({ width: 900 });
    expect(diag(plan(arc, "window at (1000,-1500) width 4000")).fixes).toBeUndefined();
  });

  it.each(["cw", "ccw"])("explains a window that cannot fit and a point at the arc centre (%s)", (dir) => {
    const curve = arc.replace("cw", dir);
    const at = dir === "cw" ? "(1000,-1500)" : "(1000,1500)";
    // A quarter run here is 2500π/4 < 2000. One jamb would pass the end.
    for (const [statement, hint] of [
      [`window at ${at} width 4000`, "Reduce the width"],
      ["window at (2500,0) width 800", "equally near its centre"],
      ["door at (2500,0) width 800", "equally near its centre"],
    ] as const) {
      const src = plan(curve, statement);
      const warning = diag(src);
      expect(warning.fixes).toBeUndefined();
      expect(warning.hints).toEqual([expect.stringContaining(hint)]);
      expect(describePlan(src).diagnostics.find((d) => d.code === warning.code)?.hints).toEqual(warning.hints);
    }
    paste(plan(curve, `window at ${at} width 800`), "window on w at 25% width 800");
    const chosen = plan(curve, "window on w at 50% width 800");
    expect(compile(chosen).diagnostics).toEqual([]);
    expect(lint(chosen)).toEqual([]);
  });

  it.each(["door", "window", "opening"])("keeps a comment inside a %s out of automatic rewrites", (kind) => {
    for (const eol of ["\n", "\r\n"]) {
      const src = plan(arc, `${kind} at (1000,-1500) # keep me${eol} width 800`);
      // The default pass must retain every byte. The explicit opt-in
      // still has to give a valid attachment and clear the warning.
      paste(src, `${kind} on w at 25% # keep me${eol} width 800`, true);
    }
    const out = paste(plan(arc, `${kind} at (1000,-1500) width 800 # keep me`), `${kind} on w at 25% width 800`);
    expect(out).toContain("width 800 # keep me");
  });

  it("does not let a distance fallback cut into a meeting wall", () => {
    const meeting = "wall id=p partition thickness 100 { (450,0) (450,3000) }";
    const x = wall.replace("5000", "33554000");
    expect(diag(plan(x, meeting, "door at (450,1000) width 900 wall w")).fixes).toBeUndefined();
  });

  const low = "wall id=p partition thickness 100 height 1800 { (0,1000) (5000,1000) }";
  const door = "door at (2500,800) width 800";
  it("skips a nearer demolished wall and attaches to the wall that stays", () => {
    const src = plan(wall.replace(" {", " status demolish {"), other, door);
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "E_OPENING_ON_DEMOLISHED_WALL"]);
    const { output, applied } = applyFixes(src, ds[0]!.fixes!, { maxApplicability: "maybe-incorrect" });
    expect(applied).toHaveLength(1);
    expect(output).toContain("door on p at 50% width 800");
    expect(compile(output).diagnostics).toEqual([]);
    expect(lint(output)).toEqual([]);
  });

  it("withholds an attachment when the wall id also names another wall's category", () => {
    const src = plan(wall.replace("id=w", "id=partition"), other, door);
    expect(diag(src).fixes).toBeUndefined();
    const ambiguous = src.replace(door, "door on partition at 50% width 800");
    expect(compile(ambiguous).diagnostics.map((d) => d.code)).toEqual(["E_ATTACH_WALL_REF"]);
    paste(plan(wall, other, door), "door on w at 50% width 800");
  });

  it("declines a move through a junction or into another opening on the chosen wall", () => {
    const pinned = door + " wall w";
    const cross = "wall id=q partition thickness 100 { (2400,0) (2400,3000) }";
    expect(diag(plan(wall, low, cross, pinned)).fixes).toBeUndefined();
    expect(diag(plan(wall, low, pinned, "opening on w at 2700 width 900")).fixes).toBeUndefined();
    paste(plan(wall, low, cross.replaceAll("2400", "1000"), pinned), "door on w at 50%", true);
  });
  it.each(["door", "window", "opening"])("keeps a %s on the named wall or category", (kind) => {
    const at = `${kind} at (2500,800) width 800 wall`;
    for (const other of [low, low.replace(" height 1800", "")]) {
      for (const ref of ["w", "exterior"]) {
        paste(plan(wall, other, `${at} ${ref}`), `${kind} on w at 50% width 800`, true);
      }
    }
    expect(diag(plan(wall, `${at} missing`)).fixes).toBeUndefined();
    expect(diag(plan(wall.replace("5000", "500"), low, `${at} w`)).fixes).toBeUndefined();
  });

  it("keeps a parameterised width and reads the actual height on a short wall", () => {
    const src = plan("let W = 800", wall, low, "door at (2500,800) width W wall p head 1600");
    const patched = paste(src, "door on p at 50% width W head 1600");
    const changed = patched.replace("W = 800", "W = 900");
    expect(compile(changed).diagnostics).toEqual([]);
    expect(lint(changed)).toEqual([]);
    expect(resolvePlan(changed).ir!.elements.find((e) => e.kind === "door")).toMatchObject({ width: 900 });
    const tooLow = compile(plan(wall, low, door + " wall p")).diagnostics;
    expect(tooLow.map((d) => d.code)).toContain("E_OPENING_ABOVE_WALL");
    expect(tooLow.find((d) => d.code === "W_DOOR_OFF_WALL")).toMatchObject({ code: "W_DOOR_OFF_WALL" });
    expect(tooLow.find((d) => d.code === "W_DOOR_OFF_WALL")?.fixes).toBeUndefined();
  });

  it("distinguishes equal feet on a ring from one shared vertex", () => {
    const middle = "door at (2000,2000) width 900";
    for (const points of ["(0,0) (4000,0) (4000,4000) (0,4000)", "(4000,0) (4000,4000) (0,4000) (0,0)"]) {
      paste(plan(`wall id=w exterior thickness 100 { ${points} close }`, middle), "door on w at 12.5%", true);
    }
    paste(plan(wall.replace("(5000,0)", "(2500,0) (5000,0)"), door), "door on w at 50%");
    paste(
      plan(wall.replace("(5000,0)", "(4000,0) (4000,4000) (0,4000) close"), middle.replace("2000,2000", "2000,1200")),
      "door on w at 12.5%",
    );
  });

  it("checks both printed jambs and falls back to millimetres only when they fit", () => {
    const at = (x: number) => `door at (${x},1000) width 900`;
    const long = wall.replace("5000", "33554000");
    paste(plan(long, at(450)), "door on w at 450 width 900", true);
    paste(plan(long, at(33553550)), "door on w at 33553550 width 900", true);
    paste(plan(wall, at(450)), "door on w at 9% width 900");
    paste(plan(wall, at(4550)), "door on w at 91% width 900");
    for (const x of [0, 449, 4551, 5000]) expect(diag(plan(wall, at(x))).fixes).toBeUndefined();
  });

  it("checks the jamb after snapping a sloping wall's projected point to the grid", () => {
    const slope = "wall id=w exterior thickness 200 { (0,0) (4000,3000) }";
    const at = "door at (1300,-800) width 1100";
    // The foot is 560 mm along the run. (448,336) snaps to (400,300),
    // only 500 mm from the end, less than the 550 mm half-width.
    const src = plan("grid 100", slope, at);
    expect(diag(src).fixes).toBeUndefined();
    const past = src.replace(at, "door on w at 11.2% width 1100");
    expect(lint(past).map((d) => d.code)).toEqual(["W_OPENING_PAST_WALL_END"]);
    paste(plan("grid 10", slope, at), "door on w at 11.2% width 1100");
  });

  it.each([101, 300])("reserves a window %i mm off the wall centreline at its settled position", (y) => {
    const host = wall.replace("5000", "6000");
    const at = "door id=a at (3000,-1000) width 900";
    const win = `window id=b at (3300,${y}) width 900`;
    const attached = "door id=a on w at 50% width 900";
    // Both offsets exceed the 100 mm half-thickness but are within the
    // 300 mm reach. [2550,3450] and [2850,3750] overlap by 600 mm.
    for (const lines of [
      [at, win],
      [win, at],
    ]) {
      const src = plan(host, ...lines);
      expect(diag(src).fixes).toBeUndefined();
      expect(lint(src)).toEqual([]);
      expect(lint(src.replace(at, attached)).map((d) => d.code)).toEqual(["W_OPENING_OVERLAP"]);
      paste(src.replace("3300", "4500"), attached);
    }
  });

  it.each(["door", "window", "opening"])("checks occupancy before and after a floating %s", (kind) => {
    const floating = door.replace("door", kind);
    const window = "window on w at 50% width 800";
    for (const lines of [
      [floating, window],
      [window, floating],
    ]) {
      const src = plan(wall, ...lines);
      expect(diag(src).fixes).toBeUndefined();
      paste(src.replace("50%", "20%"), `${kind} on w at 50% width 800`);
    }
  });

  it("reads the same reference and occupancy after a quarter turn or reflection", () => {
    for (const sign of [1, -1]) {
      const vertical = `wall id=w exterior thickness 200 { (0,0) (0,${sign * 5000}) }`;
      const near = `wall id=p partition thickness 100 { (1000,0) (1000,${sign * 5000}) }`;
      const floating = `window at (800,${sign * 2500}) width 800 wall exterior`;
      paste(plan(near, vertical, floating), "window on w at 50% width 800", true);
      expect(diag(plan(vertical, near, floating, "door on w at 2500 width 900")).fixes).toBeUndefined();
    }
  });

  it("reserves a proposed spot for one edit only", () => {
    const src = plan(wall, `${door} wall w`, "window at (2500,1600) width 800 wall w");
    const ds = compile(src).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "W_WINDOW_OFF_WALL"]);
    const applied = applyFixes(
      src,
      ds.flatMap((d) => d.fixes ?? []),
    );
    expect(applied.applied).toHaveLength(1);
    expect(diag(applied.output).fixes).toBeUndefined();
    expect(lint(applied.output)).toEqual([]);
  });
});

// Originally measured on 167a70a65. Remove only the optional edits for
// these three warnings. All remaining fields (including order), every SVG
// and every lint diagnostic must retain their old bytes, even on refusals.
describe("off-wall edit boundaries (RM9.637b)", () => {
  const expected: Record<string, string> = {
    // RM9.675 (was 3f977fb6). Hint only for the window at the (8000,5000) turn.
    "inline:window-refusals": "6b797ab684910f8c3aae550abeefbd9b31094cd07d12d877d1a8b5204b012ded",
    // RM9.675 (was ca43ced4). Hint only for the Verge/Edges split between the jambs.
    // RM9.718 (was 7140870e). W_HABITABLE_NO_WINDOW hint only.
    // RM9.952 (was eb58c353): `W_BOUNDARY_NO_WALL` first hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 7227863f).
    // RM9.909 (was 7227863f). W_BOUNDARY_NO_WALL measures to the wall faces.
    // RM9.905 (was e23b1271): W_HABITABLE_NO_WINDOW hint and JSON fix only.
    "inline:edge-words-as-names": "9abecce33d44eb642e4dfd511d045604b94c45d9a049fa20c0fe07dbc4413e25",
    // RM9.675 (was b34f089a). Hint only for the Flat/Rise split between the jambs.
    // RM9.718 (was 82c32585). W_HABITABLE_NO_WINDOW hint only.
    // RM9.952 (was f04bf7f6): `W_BOUNDARY_NO_WALL` first hint only.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was bdcd8a0b).
    // RM9.909 (was bdcd8a0b). W_BOUNDARY_NO_WALL measures to the wall faces.
    // RM9.905 (was 17bb91a8): W_HABITABLE_NO_WINDOW hint and JSON fix only.
    "inline:clause-words-as-names": "3f3f9ad2bbbd48f342ba5b75fd60aab4ed7f0e49e641c382290ddef6526b036e",
    // RM9.952 (was 05e5754b): `W_BOUNDARY_NO_WALL` first hint only.
    // RM9.909 (was f4f1155d). W_BOUNDARY_NO_WALL measures to the wall faces.
    "test/fixtures/zones-wings.arch": "a10d589e98ea2627500cec70fd398e497bf5294a08a777a0c6e4c2fbb0317359",
    // RM9.675 (was 1d122d51). Hint only for the door at the w3 turn.
    "test/resolve-order/rooms-and-walls-diagnose.arch":
      "c348814ff02474f34154da99746d57d28fdaa105e5ebbc108eec51eba723addb",
    "examples/museum-wings.arch": "d09389a771224d15687f405a0e33839ae28a87995aff4dd4f52bb8a0d08f1eff",
  };
  const strip = (ds: readonly Diagnostic[]) =>
    ds.map((d) => {
      if (!d.code?.endsWith("_OFF_WALL")) return d;
      const { fixes: _, ...rest } = d;
      return rest;
    });
  const rows = [...WINDOW_INLINE_ROWS, ...ROOF_EDGES_INLINE_ROWS, ...ROOF_PLANES_INLINE_ROWS];
  it.each(Object.keys(expected))("preserves all other bytes of %s", (name) => {
    const src = name.startsWith("inline:") ? rows.find((r) => r.name === name)!.src : readFileSync(name, "utf8");
    const c = compile(src, { noCache: true }),
      d = describePlan(src);
    const off = c.diagnostics.filter((x) => x.code?.endsWith("_OFF_WALL"));
    expect(off.length).toBe(name.includes("wings") ? 2 : 1);
    expect(d.diagnostics.filter((x) => x.code?.endsWith("_OFF_WALL")).map((x) => x.fixes)).toEqual(
      off.map((x) => x.fixes),
    );
    if (name.includes("zones-wings")) {
      expect(off.map((x) => x.fixes?.[0]?.edits[0]?.newText)).toEqual([
        "door id=d_gal on exterior_1 at 10% width 900",
        "door id=d_east on exterior_1 at 20% width 900",
      ]);
    } else for (const x of off) expect(x.fixes).toBeUndefined();
    expect(
      sha256(
        JSON.stringify([
          c.pages?.map((p) => p.svg) ?? [c.svg],
          strip(c.diagnostics),
          { ...d, diagnostics: strip(d.diagnostics) },
          lint(src),
        ]),
      ),
    ).toBe(expected[name]);
  });
});
