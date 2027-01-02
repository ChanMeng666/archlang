/**
 * Walls that stand in an opening and were not reported (RM9.704), and openings past a wall end that meets
 * something (RM9.903). Every plan here was silent, or worded wrongly, before `src/wall-bodies.ts`.
 */
import { describe, expect, it, vi } from "vitest";
import {
  applyFixes,
  compile,
  describe as describePlan,
  type Diagnostic,
  lint,
  lintReport,
  resolvePlan,
} from "../src/index.js";
import { compileDrawing } from "../src/compile-drawing.js";
import type { ResolvedPlan } from "../src/ir.js";
import { EDIT_ADVICE } from "../src/edit-advice-path.js";
import { KEEP_MEASURES, SHEET_RENDERERS } from "../src/keep-measures-path.js";
import type { EditAdvice } from "../src/publish-fixes.js";
import { WALL_ADVICE } from "../src/wall-advice.js";
import { spansOn } from "../src/lint/in-line-run.js";
import type { LintContext } from "../src/lint/context.js";
import * as grid from "../src/geometry/grid-index.js";
import { wallEndsOf } from "../src/ir/side-tables.js";
import { standingJunctionSpans } from "../src/opening-junctions.js";
import * as bodies from "../src/wall-bodies.js";
import { foldCoverage } from "../src/lint/coverage.js";
import { pairReads } from "../src/lint/pair-steps.js";
import * as allowance from "../src/lint/storey-allowance.js";
import { segmentsOfWall } from "../src/geometry.js";

const AT = "W_OPENING_AT_JUNCTION";
const PAST = "W_OPENING_PAST_WALL_END";
const RULES = [AT, PAST, "W_DOOR_NEAR_CORNER", "W_OPENING_LONGER_THAN_WALL"];
const plan = (body: string) => `plan "P" {\n${body}\n}`;
/** The same plan drawn by a placed component, turned and mirrored. */
const FRAMES = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
const placed = (body: string, how: string) =>
  plan(how === "" ? body : `component c() {\n${body}\n}\nplace c() as i at (0,0) ${how}`);
const found = (src: string): Diagnostic[] => {
  expect(compile(src).diagnostics, src).toEqual([]);
  return lint(src).filter((d) => RULES.includes(d.code!));
};
const codes = (src: string) => found(src).map((d) => d.code);

/** Apply every position a finding's hints quote to the opening's clause, and expect no finding left. */
function pasteBack(body: string, clause: string): number {
  const quoted = found(plan(body)).flatMap((d) =>
    d.hints!.flatMap((h) => [...h.matchAll(/`((?:at \(|on )[^`]*)`/g)].map((m) => m[1]!)),
  );
  for (const q of quoted) {
    expect(body.split(clause)).toHaveLength(2);
    for (const how of FRAMES) expect(codes(placed(body.replace(clause, q), how)), `${q} ${how}`).toEqual([]);
  }
  return quoted.length;
}

const HOSTS = ["(0,0) (6000,0)", "(6000,0) (0,0)"];

describe("a wall that reaches the host by its square end only", () => {
  const stem = (y: number, host = HOSTS[0]!, kind = "door") =>
    `wall id=n exterior thickness 300 { ${host} }\nwall partition thickness 120 { (3000,${y}) (3000,3000) }\n${kind} at (2700,0) width 800 wall n`;

  it.each(["door", "window", "opening"])("is reported in a %s, turned, mirrored and reversed", (kind) => {
    for (const host of HOSTS) {
      for (const how of FRAMES) expect(codes(placed(stem(160, host, kind), how)), how).toEqual([AT]);
      expect(pasteBack(stem(160, host, kind), "at (2700,0)")).toBe(2);
    }
  });

  it("counts while the cap reaches the face, and no further", () => {
    // Half the host is 150 and half the stem 60, so the cap reaches the face up to y 210.
    for (const y of [140, 150, 151, 160, 209]) expect(codes(plan(stem(y))), `${y}`).toEqual([AT]);
    for (const y of [212, 260]) expect(codes(plan(stem(y))), `${y}`).toEqual([]);
  });

  it("does not count an end that is drawn without its cap", () => {
    // Its cap would reach the host, but the end is a corner it shares with a wall that runs along the host, clear of it.
    const src = `${stem(200)}\nwall partition thickness 80 { (3000,200) (5000,200) }`;
    expect(codes(plan(stem(200)))).toEqual([AT]);
    for (const how of FRAMES) expect(codes(placed(src, how)), how).toEqual([]);
  });

  it("leaves a wall whose centreline reaches the host to its faces, with or without a vertex there", () => {
    // The partition's face is at x 3215, 165 from the window. Its cap, read at the depth of the centreline, is at 3065.
    for (const run of ["(0,0) (3000,0) (6000,0)", "(0,0) (6000,0)", "(6000,0) (3000,0) (0,0)", "(6000,0) (0,0)"])
      for (const wall of ["(3150,0) (5150,2000)", "(5150,2000) (3150,0)"]) {
        const body = (x: number) =>
          `wall id=n exterior thickness 300 { ${run} }\nwall partition thickness 120 { ${wall} }\nwindow at (${x},0) width 800 wall n`;
        for (const how of FRAMES) {
          expect(codes(placed(body(2650), how)), `${run} ${how}`).toEqual([]);
          expect(codes(placed(body(2900), how)), `${run} ${how}`).toEqual([AT]);
        }
      }
  });

  it("gives one verdict with and without a vertex, at every place and angle", () => {
    for (const end of ["(5150,2000)", "(4000,2000)", "(3150,2000)", "(1150,2000)", "(6150,900)"])
      for (const x of [2940, 3060, 3150])
        for (let at = 2100; at <= 4100; at += 200) {
          const body = (run: string) =>
            `wall id=n exterior thickness 300 { ${run} }\nwall partition thickness 120 { (${x},0) ${end} }\nwindow at (${at},0) width 800 wall n`;
          expect(codes(plan(body("(0,0) (3000,0) (6000,0)"))), `${end} ${x} ${at}`).toEqual(
            codes(plan(body("(0,0) (6000,0)"))),
          );
        }
  });

  it("reads an upper storey and a wall drawn by a component", () => {
    const upper = `plan "P" {\nlevel 0 "G" { wall exterior thickness 300 { (0,0) (6000,0) } }\nlevel 1 "F" {\n${stem(160)}\n}\n}`;
    expect(lint(upper).filter((d) => d.code === AT)).toHaveLength(1);
    const twice = `component c() {\n${stem(160)}\n}\nplace c() as a at (0,0)\nplace c() as b at (9000,0)`;
    expect(codes(plan(twice))).toEqual([AT, AT]);
  });

  it("the off-wall fix no longer attaches the door across it", () => {
    const off = (y: number) => plan(stem(y).replace("(2700,0)", "(2700,-600)"));
    for (const src of [off(160), off(200)]) {
      const d = compile(src).diagnostics.find((x) => x.code === "W_DOOR_OFF_WALL")!;
      expect(d.fixes ?? []).toEqual([]);
    }
    // Nor does the one for a position past the wall's end.
    const past = (y: number) =>
      compile(
        plan(
          `wall id=n exterior thickness 300 { (0,0) (6000,0) }\nwall partition thickness 120 { (5500,${y}) (5500,3000) }\ndoor on n at 7000 width 800`,
        ),
      ).diagnostics.find((x) => x.code === "E_ATTACH_POS_RANGE")!.fixes!;
    expect(past(400)[0]!.edits[0]!.newText).toBe("on n at 5600");
    expect(past(200)[0]!.edits[0]!.newText).toBe("on n at 4890");
    // An end with no cap is no obstacle, and a cased opening can use a wall's face as its jamb.
    const corner = `${off(200).slice(0, -2)}\nwall partition thickness 80 { (3000,200) (5000,200) }\n}`;
    expect(
      compile(corner)
        .diagnostics.flatMap((x) => x.fixes ?? [])
        .map((f) => f.applicability),
    ).toEqual(["machine-applicable"]);
    const flush = (kind: string) =>
      compile(plan(stem(160, HOSTS[0], kind).replace("(2700,0)", "(2540,-600)"))).diagnostics.flatMap(
        (x) => x.fixes ?? [],
      );
    expect(flush("opening")).toHaveLength(1);
    expect(flush("door")).toEqual([]);
    const clear = compile(off(260)).diagnostics.find((x) => x.code === "W_DOOR_OFF_WALL")!;
    expect(clear.fixes!.map((f) => f.applicability)).toEqual(["machine-applicable"]);
  });
});

describe("a curved wall that crosses the host part-way along itself", () => {
  // Radius 2000 about (3131.37, 1000): it meets the line y 0 at x 3131.37 -+ sqrt(3) * 1000.
  const X = 3131.37 - 1732.05;
  const arc = (path: string) => `wall partition thickness 120 { ${path} }`;
  const WHOLE = "(1131.37,1000) arc (5131.37,1000) radius 2000 cw";
  const SPLIT = `(1131.37,1000) arc (${X},0) radius 2000 cw arc (5131.37,1000) radius 2000 cw`;
  const body = (path: string, x: number, host = HOSTS[0]!, kind = "door") =>
    `wall id=h partition thickness 200 { ${host} }\n${arc(path)}\n${kind} at (${x},0) width 900 wall h`;

  it.each(["door", "window", "opening"])("is reported in a %s with or without a vertex at the crossing", (kind) => {
    let hit = 0;
    for (let x = 500; x <= 5400; x += 70) {
      const whole = codes(plan(body(WHOLE, x, HOSTS[0], kind)));
      expect(codes(plan(body(SPLIT, x, HOSTS[0], kind))), `${x}`).toEqual(whole);
      expect(codes(plan(body(WHOLE, x, HOSTS[1], kind))), `${x}`).toEqual(whole);
      expect(whole.length).toBeLessThanOrEqual(1);
      // The curve's centreline crosses inside the opening: certainly a wall standing in it.
      if ([X, 3131.37 + 1732.05].some((c) => Math.abs(c - x) < 450)) {
        expect(whole, `${x}`).toEqual([AT]);
        hit++;
      }
    }
    expect(hit).toBeGreaterThan(20);
    // Half way between the crossings nothing stands within a metre.
    expect(codes(plan(body(WHOLE, 3100, HOSTS[0], kind)))).toEqual([]);
  });

  it("keeps the verdict turned and mirrored, and its hints clear it", () => {
    for (const how of FRAMES) expect(codes(placed(body(WHOLE, 1500), how)), how).toEqual([AT]);
    expect(pasteBack(body(WHOLE, 1500), "at (1500,0)")).toBeGreaterThan(0);
  });

  it("leaves a curve that only touches the host alone", () => {
    const drum = "(1131.37,2000) arc (5131.37,2000) radius 2000 cw";
    expect(codes(plan(body(drum, 3100, HOSTS[0], "opening")))).toEqual([]);
  });

  it("the off-wall fix no longer attaches a door across it", () => {
    const d = compile(plan(body(WHOLE, 1400).replace("(1400,0)", "(1400,-600)"))).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["W_DOOR_OFF_WALL"]);
    expect(d[0]!.fixes ?? []).toEqual([]);
  });
});

describe("an off-wall fix with a column in front of the doorway", () => {
  const src = (column: string, kind = "door") =>
    plan(`wall id=n exterior thickness 200 { (0,0) (6000,0) }\n${column}\n${kind} at (2500,-700) width 900 wall n`);
  const fixOf = (s: string) => compile(s).diagnostics.find((d) => d.code?.endsWith("_OFF_WALL"))!.fixes![0]!;

  it("asks for review, and says why", () => {
    for (const y of [150, -450]) {
      const s = src(`column at (2350,${y}) size 300x300`);
      const fix = fixOf(s);
      expect(fix.applicability).toBe("maybe-incorrect");
      expect(fix.title).toContain("where a column stands in front of it");
      expect(applyFixes(s, [fix]).output).toBe(s);
      expect(applyFixes(s, [fix], { maxApplicability: "maybe-incorrect" }).output).toContain("door on n at 41.667%");
    }
  });

  it("stays automatic with the column clear of the doorway, and for a window", () => {
    for (const c of ["column at (3000,150) size 300x300", "column at (2350,1100) size 300x300", ""])
      expect(fixOf(src(c)).applicability).toBe("machine-applicable");
    expect(fixOf(src("column at (2350,150) size 300x300", "window")).applicability).toBe("machine-applicable");
  });
});

describe("how far out a column counts as in front", () => {
  const fixOf = (column: string, opening: string) =>
    compile(
      plan(
        `wall id=n exterior thickness 200 { (0,0) (9000,0) }\n${column}\n${opening.replace("at", "at (4500,-700) width 2400")} wall n`,
      ),
    ).diagnostics.find((d) => d.code?.endsWith("_OFF_WALL"))!.fixes![0]!.applicability;
  const AUTO = "machine-applicable";

  it("is a hinged leaf's width, and 300 mm for anything that does not swing", () => {
    const far = (y: number) => `column at (4350,${y}) size 300x300`;
    for (const o of ["opening at", "door at sliding", "door at pocket"]) {
      expect(fixOf(far(200), o), o).toBe("maybe-incorrect");
      expect(fixOf(far(450), o), o).toBe(AUTO);
    }
    expect(fixOf(far(2000), "door at")).toBe("maybe-incorrect");
    expect(fixOf(far(2600), "door at")).toBe(AUTO);
    // Each leaf of a double door is half as wide.
    expect(fixOf(far(1200), "door at double")).toBe("maybe-incorrect");
    expect(fixOf(far(1400), "door at double")).toBe(AUTO);
    // A folded pair comes out by half the opening, and a garage door's panel stands as deep as it is drawn.
    for (const o of ["door at bifold", "door at garage"]) {
      for (const y of [450, 1290, -1590]) expect(fixOf(far(y), o), `${o} ${y}`).toBe("maybe-incorrect");
      for (const y of [1310, -1610]) expect(fixOf(far(y), o), `${o} ${y}`).toBe(AUTO);
    }
  });
});

describe("the fix for a position past the wall's end, where it chooses a room (RM9.704)", () => {
  const office = (over: string, q = "wall id=q partition thickness 100 { (6000,2000) (6000,4000) }") => `
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (0,2000) (9000,2000) }
  ${q}
  room id=a at (0,0) size 9000x2000 label "Hall" uses hall
  room id=b at (0,2000) size 6000x2000 label "Office" uses office
  room id=c at (6000,2000) size 3000x2000 label "Store" uses storage
  door on w at 4000 width 900
  door on w at 12000 width 900
  ${over}`;
  const fixOf = (src: string) => compile(src).diagnostics.find((d) => d.code === "E_ATTACH_POS_RANGE")!.fixes![0]!;

  it("needs review where another wall meets the host between its ends", () => {
    for (const q of [
      "wall id=q partition thickness 100 { (6000,2000) (6000,4000) }",
      "wall id=q partition thickness 100 { (6000,4000) (6000,2000) }",
      "wall id=q partition thickness 100 { (6000,2050) (6000,4000) }",
      "wall id=q partition thickness 100 { (6000,1000) (6000,4000) }",
      "wall id=q partition thickness 100 { (5000,1500) arc (7000,1500) radius 1000 ccw }",
      "component c() { wall id=q partition thickness 100 { (0,0) (0,2000) } }\n  place c() as i at (6000,2000)",
    ]) {
      const src = plan(office("door id=d on p at 101% width 900", q));
      const fix = fixOf(src);
      expect([fix.edits[0]!.newText, fix.applicability], q).toEqual(["on p at 92.777%", "maybe-incorrect"]);
      expect(fix.title).toBe(
        "move it to 92.777%, the nearest position where it fits. Another wall meets this one, so check that it is in the right room",
      );
      expect(applyFixes(src, [fix]).output).toBe(src);
    }
    // Chosen, it would leave the Office shut off, which is why a person confirms it.
    const src = plan(office("door id=d on p at 101% width 900"));
    const out = applyFixes(src, [fixOf(src)], { maxApplicability: "maybe-incorrect" }).output;
    expect(
      lint(out)
        .filter((d) => d.code === "W_ROOM_DISCONNECTED")
        .map((d) => d.message)[0],
    ).toContain("Office");
  });

  it("stays automatic where nothing is chosen: walls that meet it at its ends alone", () => {
    for (const q of [
      "",
      "wall id=q partition thickness 100 { (9000,2000) (9500,2000) }",
      "wall id=q partition thickness 100 status demolish { (6000,2000) (6000,4000) }",
    ])
      expect(fixOf(plan(office("door id=d on p at 101% width 900", q))).applicability, q).toBe("machine-applicable");
  });

  it("keeps a pocket door's panel off a vertex, which ends the space it slides in", () => {
    const body = (run: string, slide: string) =>
      plan(`wall id=n partition thickness 100 { ${run} }\ndoor pocket on n at 9000 width 1000 ${slide}`);
    // The panel needs 1050 past its jamb, so 2050 with the door: a last segment of 1500 has no room for both.
    for (const [run, slide, at] of [
      ["(0,0) (4000,0)", "slide left", "on n at 3500"],
      ["(0,0) (1500,0) (4000,0)", "slide left", "on n at 3500"],
      ["(0,0) (2500,0) (4000,0)", "slide left", "on n at 2000"],
    ] as const) {
      const src = body(run, slide);
      const fix = fixOf(src);
      expect(fix.edits[0]!.newText, run).toBe(at);
      expect(codes(applyFixes(src, [fix]).output), run).toEqual([]);
    }
  });

  it("reads the whole straight run at the end, past a vertex", () => {
    const body = (run: string, at: string) =>
      plan(
        `wall id=n partition thickness 100 { ${run} }\nwall partition thickness 120 { (2870,80) (2870,3000) }\ndoor on n at ${at} width 900`,
      );
    for (const [run, at] of [
      ["(0,0) (3000,0) (3900,0)", "5000"],
      ["(3900,0) (3000,0) (0,0)", "-5"],
    ] as const) {
      const src = body(run, at);
      const fix = fixOf(src);
      expect(fix.edits[0]!.newText).toBe(fixOf(body(run.replace("(3000,0) ", ""), at)).edits[0]!.newText);
      expect(fix.applicability).toBe("maybe-incorrect");
      expect(codes(applyFixes(src, [fix], { maxApplicability: "maybe-incorrect" }).output)).toEqual([]);
    }
  });
});

describe("the fix for a position past the wall's end, with a column in front (RM9.704)", () => {
  const src = (column: string, kind = "door") =>
    plan(`wall id=n exterior thickness 200 { (0,0) (6000,0) }\n${column}\n${kind} on n at 7000 width 900`);
  const fixOf = (s: string, advice?: EditAdvice) =>
    (advice
      ? compileDrawing(s, {}, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS, advice)
      : compile(s)
    ).diagnostics.find((d) => d.code === "E_ATTACH_POS_RANGE")!.fixes![0]!;

  it("asks for review there, and stays automatic elsewhere", () => {
    const blocked = src("column at (5400,150) size 300x300");
    const fix = fixOf(blocked);
    expect([fix.applicability, fix.title]).toEqual([
      "maybe-incorrect",
      "move it to 5550, the nearest position where it fits, where a column stands in front of it",
    ]);
    expect(applyFixes(blocked, [fix]).output).toBe(blocked);
    for (const s of [
      src(""),
      src("column at (1000,150) size 300x300"),
      src("column at (5400,150) size 300x300", "window"),
    ])
      expect(fixOf(s).applicability).toBe("machine-applicable");
    // The column may be written after the opening.
    const after = src("").replace("width 900", "width 900\ncolumn at (5400,150) size 300x300");
    expect(fixOf(after).applicability).toBe("maybe-incorrect");
  });

  it("the page's compile without the checks leaves every place to review, in a result of its own", () => {
    const s = src("");
    const page = fixOf(s, EDIT_ADVICE);
    expect(page.applicability).toBe("maybe-incorrect");
    expect(page.title).toContain("not checked for a wall or a column in the way");
    expect(fixOf(s).applicability).toBe("machine-applicable");
    expect(fixOf(s, WALL_ADVICE)).toEqual(fixOf(s));
    expect(describePlan(s).diagnostics).toEqual(compile(s).diagnostics);
    expect(resolvePlan(s).diagnostics).toEqual(compile(s).diagnostics);
    const off = plan("wall id=n exterior thickness 200 { (0,0) (6000,0) }\ndoor at (2500,-700) width 900 wall n");
    const d = compileDrawing(off, {}, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS, EDIT_ADVICE).diagnostics;
    expect(d[0]!.fixes!.map((f) => f.applicability)).toEqual(["maybe-incorrect"]);
  });
});

describe("an opening past an end that is not free (RM9.903)", () => {
  const one = (d: Diagnostic[]) => {
    expect(d.map((x) => x.code)).toEqual([PAST]);
    expect(d[0]!.hints!.join(" ")).not.toContain("extend");
    return d[0]!.message;
  };

  it("reports a centre beyond an arc's end where a partition meets it", () => {
    for (const path of ["(0,0) arc (6000,0) radius 3000 cw", "(6000,0) arc (0,0) radius 3000 ccw"])
      for (const kind of ["door", "window", "opening"])
        for (const at of ["(5990,100)", "(6000,200)", "(6000,300)"]) {
          const body = `wall id=w partition thickness 400 { ${path} }\nwall partition thickness 400 { (6000,0) (9000,0) }\n${kind} at ${at} width 800 wall w`;
          expect(one(found(plan(body)))).toContain("The wall meets another wall there, but the centre of the opening");
          for (const how of FRAMES) expect(codes(placed(body, how)), how).toEqual([PAST]);
        }
  });

  it("reports an opening beyond its own wall's corner, as it does with two walls", () => {
    const one1 = "wall id=w partition thickness 400 { (0,0) (3000,0) (3000,3000) }";
    const two =
      "wall id=w partition thickness 400 { (0,0) (3000,0) }\nwall partition thickness 400 { (3000,0) (3000,3000) }";
    const at = "window at (3500,0) width 200";
    expect(one(found(plan(`${one1}\n${at} wall w`)))).toContain(
      "runs 600 mm past the end of its wall at x 3000 (its span is x 3400–3600). The wall turns there, but the opening lies entirely beyond the end.",
    );
    expect(one(found(plan(`${two}\n${at} wall w`)))).toContain("The wall meets another wall there");
    for (const how of FRAMES) expect(codes(placed(`${one1}\n${at} wall w`, how)), how).toEqual([PAST]);
    expect(pasteBack(`${one1}\n${at} wall w`, "at (3500,0)")).toBe(1);
    // Nearer, the other leg stands in the opening, which is the junction's finding alone.
    expect(codes(plan(`${one1}\nwindow at (3300,0) width 400 wall w`))).toEqual([AT]);
  });

  it("says the wall stops at an open boundary, not that it meets a wall", () => {
    const body = (x: number, path = "(1000,1500) (3000,1500)") =>
      `room id=a at (0,0) size 3000x3000 label ""
room id=b at (3000,0) size 3000x3000 label "乙"
walls from rooms exterior 200 partition 100 { open between a and b }
wall id=w partition thickness 100 { ${path} }
window at (${x},1500) width 300 wall w`;
    for (const path of ["(1000,1500) (3000,1500)", "(3000,1500) (1000,1500)"])
      for (const x of [3300, 3500]) {
        const src = plan(body(x, path));
        // The compiler has its own warning for a point this far from the wall.
        expect(compile(src).diagnostics.map((d) => d.code)).toEqual(["W_WINDOW_OFF_WALL"]);
        // The boundary's own opening, which the wall stands in, is a finding of its own.
        const ofWindow = (text: string) =>
          lint(text).filter((d) => RULES.includes(d.code!) && d.message.startsWith("The window"));
        const ds = ofWindow(src);
        const text = one(ds);
        expect(text).toContain(
          "The wall stops there at an open boundary, where nothing is built, and the opening lies",
        );
        expect(text).not.toContain("another wall");
        const back = /`(at \([^)]+\))`/.exec(ds[0]!.hints!.join(" "))![1]!;
        expect(ofWindow(src.replace(`at (${x},1500)`, back))).toEqual([]);
      }
  });
});

describe("the search is bounded", () => {
  it("says it was the search for walls that stopped, whichever rule asked for it", () => {
    const rules = ["opening-overlap", "opening-past-wall-end", "opening-at-junction"].map((name) => ({
      name,
      family: "openings" as const,
      codes: [`W_${name}`],
    }));
    const note = (rule: string, inRun?: boolean) => ({
      rule,
      family: "openings" as const,
      reason: "opening-budget" as const,
      ...(inRun ? { inRun } : {}),
    });
    const why = (...notes: ReturnType<typeof note>[]) =>
      foldCoverage(rules, notes, [], 1).families[0]!.skipped!.map((s) => s.why);
    const walls = "the step limit stopped the search for walls that stand in openings on this storey";
    for (const r of rules) expect(why(note(r.name, true)), r.name).toEqual([walls]);
    expect(why(note("opening-past-wall-end"), note("opening-past-wall-end", true))).toEqual([
      "the step limit stopped the wall-end check for openings on this storey",
      walls,
    ]);
    expect(why(note("opening-overlap"))).toEqual(["the step limit stopped the opening-overlap check on this storey"]);
  });

  const src = plan(
    Array.from(
      { length: 12 },
      (_, i) =>
        `wall id=h${i} partition thickness 200 { (0,${i * 3000}) (6000,${i * 3000}) }\nwall partition thickness 120 { (3000,${i * 3000 + 110}) (3000,${i * 3000 + 2500}) }\ndoor at (3000,${i * 3000}) width 900 wall h${i}`,
    ).join("\n"),
  );

  it("finds every one within the allowance", () => {
    const r = lintReport(src);
    expect(r.diagnostics.filter((d) => d.code === AT)).toHaveLength(12);
  });

  it("charges before it reads, and says when it stopped", () => {
    const ir = resolvePlan(src).ir as ResolvedPlan;
    const building = { planSteps: { left: 1e6 } };
    const run = (left: number, stop?: "plan-budget") => {
      const asked: number[] = [];
      const skipped: string[] = [];
      const make = vi.spyOn(allowance, "pairAllowance").mockImplementation(() => ({
        refused: new Set(),
        stop,
        take: (n) => {
          asked.push(n);
          left -= n;
          return left >= 0;
        },
      }));
      try {
        // A list of its own each time: the rules remember what they read by it.
        const wallSegs = ir.walls.flatMap((w) => segmentsOfWall(w));
        const ctx = {
          ir,
          wallSegs,
          building,
          skip: (reason: string) => skipped.push(reason),
        } as unknown as LintContext;
        return { found: spansOn(ctx, wallSegs[0]!, false).length, asked, skipped };
      } finally {
        make.mockRestore();
      }
    };
    const { asked, ...whole } = run(1e6);
    expect(whole).toEqual({ found: 1, skipped: [] });
    // Listing reads each of the 24 segments four times, before anything else.
    expect(asked[0]).toBe(pairReads(96));
    const cost = asked.reduce((n, k) => n + k, 0);
    expect(run(cost)).toEqual({ found: 1, asked, skipped: [] });
    // Short of any one of its charges it stops there, and keeps the first reading.
    for (let k = 0, sum = 0; k < asked.length; k++) {
      sum += asked[k]!;
      expect(run(sum - 1)).toEqual({ found: 0, asked: asked.slice(0, k + 1), skipped: ["opening-budget"] });
    }
    expect(run(0, "plan-budget").skipped).toEqual(["plan-budget"]);
    // A storey's first steps are free, and every one past them comes off the plan's own total.
    const many = resolvePlan(
      plan(
        Array.from(
          { length: 60 },
          (_, i) => `wall id=w${i} partition thickness 100 { (0,${i * 900}) (6000,${i * 900}) }`,
        ).join("\n"),
      ),
    ).ir!;
    const spent = (free: number): number => {
      const wallSegs = many.walls.flatMap((w) => segmentsOfWall(w));
      const planSteps = { left: 1e6 };
      const real = allowance.pairAllowance;
      const make = vi.spyOn(allowance, "pairAllowance").mockImplementation((total) => real(total, free));
      try {
        const ctx = { ir: many, wallSegs, building: { planSteps }, skip: () => {} } as unknown as LintContext;
        for (const host of wallSegs) spansOn(ctx, host, false);
      } finally {
        make.mockRestore();
      }
      return 1e6 - planSteps.left;
    };
    const all = spent(0);
    expect(all).toBeGreaterThan(10);
    expect(spent(10)).toBe(all - 10);
  });

  /** Every segment's spans, the work its reads did, and the steps they were charged. */
  const workOf = (source: string) => {
    const ir = resolvePlan(source).ir!;
    const wallSegs = ir.walls.flatMap((w) => segmentsOfWall(w));
    let steps = 0;
    let work = 4 * wallSegs.length;
    const take = (n: number): boolean => {
      steps += n;
      return true;
    };
    const spies = [
      vi.spyOn(allowance, "pairAllowance").mockImplementation(() => ({ refused: new Set(), take })),
      vi.spyOn(grid, "boxesMeet"),
      vi.spyOn(bodies, "wallBodySpans"),
    ] as const;
    try {
      const ctx = { ir, wallSegs, building: {}, skip: () => {} } as unknown as LintContext;
      const spans = wallSegs.map((host) => spansOn(ctx, host, false));
      work += spies[1].mock.calls.length;
      for (const [, near, first] of spies[2].mock.calls) work += bodies.bodyReads(near) + first.length;
      return { ir, wallSegs, spans, work, steps, ofBodies: spies[2].mock.calls.map(([, near]) => near.length) };
    } finally {
      for (const s of spies) s.mockRestore();
    }
  };

  it("charges for every wall it reads, and reads those near the run alone", () => {
    /** Rows of walls end to end, each row 5000 from the next: a floor of the reference tower. */
    const floor = (w: number, d: number): string =>
      plan(
        Array.from(
          { length: w * d },
          (_, k) =>
            `wall partition thickness 100 { (${(k % w) * 4000},${Math.floor(k / w) * 5000}) (${((k % w) + 1) * 4000},${Math.floor(k / w) * 5000}) }`,
        ).join("\n"),
      );
    for (const source of [src, floor(20, 10), floor(10, 20), floor(1, 100)]) {
      const { work, steps, wallSegs, ofBodies } = workOf(source);
      const n = wallSegs.length;
      // Besides what is counted: a sort of the boxes each way, and a bisection a wall.
      const log = Math.ceil(Math.log2(n + 1));
      expect(steps).toBeGreaterThanOrEqual(pairReads(work));
      expect(steps).toBeLessThanOrEqual(pairReads(work + 2 * n * (1 + log) + n * (log + 1)));
      // The wall itself and those that touch it.
      expect(Math.max(...ofBodies)).toBeLessThanOrEqual(3);
    }
    // Every wall against every wall was 200 x 4 reads a wall.
    expect(workOf(floor(20, 10)).steps).toBeLessThan(1000);
  });

  /** What a read of every listed wall finds on each straight segment, and how often it adds to or takes from the first. */
  const fromEvery = ({ ir, wallSegs, spans }: ReturnType<typeof workOf>, source: string): number => {
    const byId = new Map(ir.walls.map((w) => [w.id, w]));
    const every = bodies.wallBodies(
      wallSegs,
      new Set(),
      (id, which) => !byId.get(id)!.closed && !wallEndsOf(byId.get(id)!)?.[which],
    );
    let more = 0;
    for (const [i, host] of wallSegs.entries()) {
      if (host.arc) continue;
      const first = standingJunctionSpans(host, wallSegs, new Set());
      const want = bodies.wallBodySpans(host, every, first);
      if (want !== first) more++;
      expect(spans[i], `${source}\n${host.wallId}`).toEqual(want);
    }
    return more;
  };

  it("asks about a curve past the run's end that a tangent reads into it", () => {
    const source = plan(`wall id=h partition thickness 468 { (0,0) (3000,0) }
wall partition thickness 206 { (3992.323,-501.241) arc (4248.737,133.268) radius 495.587 ccw arc (4766.981,1691.372) radius 1117.638 cw }`);
    expect(fromEvery(workOf(source), source)).toBe(1);
  });

  it("finds what a read of every wall finds, in all eight turns", () => {
    let seed = 20;
    const rnd = (a: number, b: number): number => {
      seed = (seed * 48271) % 2147483647;
      return Math.round(a + ((b - a) * seed) / 2147483647);
    };
    const pick = <T>(of: readonly T[]): T => of[rnd(0, of.length - 1)]!;
    const walls = (): string => {
      const out: string[] = [];
      for (let h = 0; h < 4; h++) {
        const [y, th] = [h * 2500, pick([60, 100, 200, 400])];
        out.push(
          `wall partition thickness ${th} { (0,${y}) (${rnd(1000, 3000)},${y}) (6000,${y + pick([0, 0, 1500])}) }`,
        );
        for (let i = 0; i < 4; i++) {
          const [x, t] = [rnd(-700, 6700), pick([60, 120, 200])];
          const from = `(${x},${y + pick([0, th / 2 + rnd(0, t / 2 + 4), rnd(-400, 400)])})`;
          const to = [x + rnd(-3000, 3000), y + pick([1, -1]) * rnd(450, 2400)] as const;
          const arc = pick(["", "", "arc "]);
          const end = arc ? ` radius ${rnd(4200, 9000)} ${pick(["cw", "ccw"])}` : "";
          out.push(`wall partition thickness ${t} { ${from} ${arc}(${to[0]},${to[1]})${end} }`);
        }
      }
      return out.join("\n");
    };
    let more = 0;
    for (let k = 0; k < 8; k++) {
      const body = walls();
      for (const turn of ["", " mirror x"])
        for (const r of [0, 90, 180, 270]) {
          const source = `plan "T" {\ncomponent c() {\n${body}\n}\nplace c() as i at (0,0) rotate ${r}${turn}\n}`;
          more += fromEvery(workOf(source), source);
        }
    }
    expect(more).toBeGreaterThan(100);
  });
});
