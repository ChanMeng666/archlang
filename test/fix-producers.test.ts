/** off-wall opening fix (W_*_OFF_WALL → attachment form); opening width fix (E_*_WIDTH → has-placeholders); attach-position fix (E_ATTACH_POS_RANGE → machine-app… */

import { describe, expect, it } from "vitest";
import { applyFixes, compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";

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
      const src = shell(`${kw} id=x at (2500,9000) width 1000`);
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

describe("safe off-wall placements (RM9.637)", () => {
  const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
  const wall = "wall id=w exterior thickness 200 { (0,0) (5000,0) }";
  const low = "wall id=p partition thickness 100 height 1800 { (0,1000) (5000,1000) }";
  const arc = "wall id=w exterior thickness 100 { (0,0) arc (5000,0) radius 2500 cw }";
  const door = "door at (2500,800) width 800";
  const diag = (src: string) => {
    const ds = compile(src, { noCache: true }).diagnostics;
    expect(ds.map((d) => d.code)).toEqual([expect.stringMatching(/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/)]);
    return ds[0]!;
  };
  const paste = (src: string, placement: string, review = false) => {
    const fixes = diag(src).fixes!;
    expect(fixes).toHaveLength(1);
    expect(fixes[0]!.applicability).toBe(review ? "maybe-incorrect" : "machine-applicable");
    if (review) expect(applyFixes(src, fixes).output).toBe(src);
    const { applied, output } = applyFixes(src, fixes, {
      maxApplicability: review ? "maybe-incorrect" : "machine-applicable",
    });
    expect(applied).toHaveLength(1);
    expect(output).toContain(placement);
    expect(compile(output, { noCache: true }).diagnostics).toEqual([]);
    expect(lint(output)).toEqual([]);
    return output;
  };

  it.each(["door", "window", "opening"])("keeps a %s on the named wall or category", (kind) => {
    const at = `${kind} at (2500,800) width 800 wall`;
    for (const other of [low, low.replace(" height 1800", "")]) {
      for (const ref of ["w", "exterior"]) {
        paste(plan(wall, other, `${at} ${ref}`), `${kind} on w at 50% width 800`);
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
    const slide = "door sliding at (2000,-400) width 900";
    paste(plan(curve, straight, slide), "door sliding on y at 50% width 900");
    const ds = compile(plan(curve, slide)).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_DOOR_OFF_WALL", "E_DOOR_KIND_CURVED"]);
    expect(ds[0]!.fixes).toBeUndefined();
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
    paste(plan(long, at(450)), "door on w at 450 width 900");
    paste(plan(long, at(33553550)), "door on w at 33553550 width 900");
    paste(plan(wall, at(450)), "door on w at 9% width 900");
    paste(plan(wall, at(4550)), "door on w at 91% width 900");
    for (const x of [0, 449, 4551, 5000]) expect(diag(plan(wall, at(x))).fixes).toBeUndefined();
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

  it("reserves a proposed spot for one edit only", () => {
    const src = plan(wall, door, "window at (2500,1600) width 800");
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
