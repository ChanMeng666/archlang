/** RM9.657: paste each end or width into the source that failed, then check the actual opening. */
import { describe, expect, it } from "vitest";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { placeOnEdge } from "../src/opening-relation.js";
import { compile, type Diagnostic, lint } from "../src/index.js";
import { passableDoorWidthMm } from "../src/lint/passable-door.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { MIN_SUGGESTED_LEAF_MM } from "../src/opening-junctions.js";
import { AF9_PLANS, af9Fixes, judgeFix, openingsOf, paste, plan } from "./helpers/opening-moves.js";

const walls = "walls from rooms exterior 200 partition 100";
const pair = (h: number, stmt: string) =>
  [`room id=a at (0,0) size 4000x${h} label "厨房"`, `room id=b at (4000,0) size 3000x${h} label ""`, walls, stmt].join(
    "\n",
  );
const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
function refusal(src: string, code: string): Diagnostic {
  const ds = errors(src);
  expect(ds.map((d) => d.code)).toEqual([code]);
  return ds[0]!;
}

function repairs(src: string, code: string, from: string, choices: string[]) {
  const d = refusal(src, code);
  expect(d.fixes?.map((f) => f.applicability)).toEqual(choices.map(() => "maybe-incorrect"));
  return choices.map((text, i) => {
    expect(d.hints?.join(" ")).toContain(`\`${text}\``);
    const fixed = paste(src, d.fixes![i]!);
    expect(fixed).toBe(src.replace(from, text));
    expect(errors(fixed)).toEqual([]);
    return fixed;
  });
}

const datum = "E_OPENING_DATUM";
const split = [
  "room id=a at (0,0) size 6000x3000",
  "wall id=w exterior thickness 200 { (0,0) (600,0) }",
  "wall id=y exterior thickness 200 { (600,0) (6000,0) }",
];
const nib = "E_OPENING_NIB";
const ends = (v: string) => [`at ${v} from start`, `at ${v} from end`];

describe("an offset with no datum", () => {
  it.each([
    ["window on a.top", "x"],
    ["door on a.bottom", "x"],
    ["opening on a.left", "y"],
    ["door between b and a", "y"],
    ["opening between a and b", "y"],
  ] as const)("%s offers both distinct centres", (lead, axis) => {
    const src = plan("edge", pair(4000, `${lead} at 1500 width 800`));
    const fixed = repairs(src, datum, "at 1500", ends("1500"));
    expect(fixed.map((p) => openingsOf(p)[0]!.at[axis])).toEqual([1500, 2500]);
    expect(refusal(src, datum).hints?.join(" ")).toContain(axis === "x" ? "left" : "top");
  });

  it("keeps the binding and edits only after the written expression", () => {
    const src = plan("binding", "let offset = 1000", pair(4000, "window on a.top at offset width 800 sill 600"));
    const fixed = repairs(src, datum, "at offset", ends("offset"));
    expect(fixed.map((p) => openingsOf(p.replace("1000", "1250"))[0]!.at.x)).toEqual([1250, 2750]);
    const parens = src.replace("at offset", "at (offset  +  200)");
    expect(paste(parens, refusal(parens, datum).fixes![0]!)).toBe(parens.replace("200)", "200) from start"));
  });

  it("checks both landings and lists a coincident centre once", () => {
    const src = plan("ends", pair(4000, "window on a.top at 2000 width 800"));
    repairs(src, datum, "at 2000", ["at 2000 from start"]);
    const blocked = src
      .replace("window", "wall partition thickness 100 { (1000,0) (1000,900) }\nwindow")
      .replace("at 2000", "at 1000");
    repairs(blocked, datum, "at 1000", ["at 1000 from end"]);
  });

  // The original AF9 offset and its ±50, ±150 and ±400 mm shifts. The three smaller offsets hit the ring.
  it.each([200, 450, 550, 600, 650, 750, 1000])("checks both ends of the AF9 offset at %i mm", (mm) => {
    const base = AF9_PLANS.nopos.replace("b width", "b at 600 width");
    const src = base.replace("at 600", `at ${mm}`);
    refusal(src, datum);
    const fixes = af9Fixes(src);
    expect(fixes.map(({ d }) => d.code)).toEqual(mm < 600 ? [] : [datum, datum]);
    for (const { d, f } of fixes) {
      expect(judgeFix(src, d, f, base)).toMatchObject({
        gone: true,
        fewerErrors: true,
        landed: true,
        sameRooms: true,
        settled: true,
        errors: [],
        newWarnings: [],
      });
    }
  });

  it("quotes a binding named axis as an expression and never copies a huge name", () => {
    const src = plan("keyword", "let axis = 1500", pair(4000, "window on a.top at axis width 800"));
    repairs(src, datum, "at axis", ends("(axis)"));
    const long = src.replaceAll("axis", "d".repeat(60_000));
    const d = refusal(long, datum);
    expect(JSON.stringify(d).length).toBeLessThan(1000);
    expect(d.fixes).toHaveLength(2);
    for (const f of d.fixes!) expect(errors(paste(long, f))).toEqual([]);
  });

  const edge = "window on a.top at 1500 width 800";
  const host = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
  it.each([
    [pair(4000, edge.replace("top", "right")), /partition/],
    [pair(4000, edge).replace(walls, ""), /no wall/i],
    [pair(4000, edge).replace(walls, host.replace("200", "200 status demolish")), /demolish/],
    [pair(4000, edge).replace(walls, host + "\n" + host.replace("id=w", "id=z")), /several walls|more than one wall/i],
    [
      pair(4000, "door between a and b at 1500 width 800").replace(walls, walls + " { open between a and b }"),
      /open between/,
    ],
  ] as const)("names the host problem instead of blaming the offset (%#)", (body, reason) => {
    const d = refusal(plan("no host", body), datum);
    const hint = d.hints?.join(" ");
    expect(hint).toMatch(reason);
    expect(hint).toContain("from start|end");
    expect(hint).not.toContain("Neither end");
    expect(d.fixes).toBeUndefined();
  });

  it("keeps the missing end beside a misspelt binding", () => {
    const src = plan("typo", "let offset = 1500", pair(4000, edge.replace("1500", "ofset")));
    const ds = errors(src);
    expect(ds.map((d) => d.code).sort()).toEqual([datum, "E_UNKNOWN_REF"]);
    expect(ds.find((d) => d.code === datum)?.hints?.join(" ")).toContain("from start|end");
    expect(errors(src.replace("at ofset", "at offset from start"))).toEqual([]);
  });

  it("quotes a usable distance for arithmetic on an axis", () => {
    const src = plan("axes", "axes { x at 1000 }", pair(4000, edge.replace("1500", "axis.1 + 500")));
    const d = refusal(src, datum);
    expect(d.hints?.join(" ")).toContain("at 1500 from start|end");
    expect(d.fixes?.[0]?.applicability).toBe("has-placeholders");
    const [edit] = d.fixes![0]!.edits;
    const fixed =
      src.slice(0, edit!.span.start) + edit!.newText.replace("<start or end>", "start") + src.slice(edit!.span.end);
    expect(fixed).toBe(src.replace("axis.1 + 500", "1500 from start"));
    expect(errors(fixed)).toEqual([]);
  });

  it("keeps the number even when no advice steps remain", () => {
    const ds: Diagnostic[] = [];
    const end = edge.indexOf(" width");
    const posSpan = { start: edge.indexOf("at "), end };
    const result = withStepMeter(
      0,
      () =>
        placeOnEdge(
          {
            wall: "a.top",
            wallSpan: { start: 10, end: 15 },
            span: { start: 7, end },
            pos: { kind: "mm", value: { t: "num", value: 1500 } },
            posSpan,
          },
          "window",
          800,
          {
            grid: 0,
            walls: [],
            diag: (d) => ds.push(d),
            evaluate: () => {
              throw new Error("no allowance to evaluate the offset");
            },
            snapPt: (p) => p,
            datums: {
              read: () => 0,
              table: {
                rooms: new Map([["a", { top: 0, bottom: 3000, left: 0, right: 4000, cx: 2000, cy: 1500 }]]),
                rings: new Map(),
                refused: new Map(),
                axes: [],
              },
            },
          },
          "Window",
        ),
      MAX_EVAL_STEPS / 20,
    );
    expect(result).toHaveProperty("value", null);
    expect(ds.map((d) => d.code)).toEqual([datum]);
    expect(ds[0]!.hints?.join(" ")).toContain("at 1500 from start|end");
    expect(ds[0]!.fixes?.[0]?.edits).toEqual([{ span: { start: end, end }, newText: " from <start or end>" }]);
  });

  it("a north bearing alone does not put a root edge in component coordinates", () => {
    const d = refusal(plan("north", "north right", pair(4000, edge)), datum);
    expect(d.hints).toHaveLength(2);
    expect(d.hints!.join(" ")).not.toContain("local coordinates");
  });

  it("distinguishes an offset outside the edge from a gap in its wall", () => {
    const d = refusal(plan("outside", ...split, edge.replace("1500", "7200")), datum);
    expect(d.hints?.join(" ")).toMatch(/outside.*edge|past.*edge/i);
    expect(d.hints?.join(" ")).not.toContain("No wall here");
    expect(d.fixes).toBeUndefined();
  });

  it("blames the offset only when both placements hit a junction", () => {
    const d = refusal(plan("nibs", pair(4000, edge.replace("1500", "100"))), datum);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).toContain("Neither end fits this offset and width.");
  });

  it("a window between rooms is still a grammar error", () => {
    refusal(plan("between", pair(4000, "window between a and b at 1500 width 800")), "E_PARSE");
  });

  it.each(["door", "window", "opening"])("a named wall already accepts %s at 1500", (kind) => {
    const src = plan("wall", "wall id=w exterior thickness 200 { (4000,0) (0,0) }", `${kind} on w at 1500 width 800`);
    expect(errors(src)).toEqual([]);
    expect(openingsOf(src)[0]!.at.x).toBe(2500);
  });
});

describe("no position fits the written width", () => {
  it.each([
    ["door between a and b at center", 760, 1160],
    ["door on b.right at center", 760, 1160],
    ["window on a.left", 700, 1100],
    ["opening between a and b at center", 900, 1100],
  ] as const)("%s keeps the centre, including the flush cased exception", (lead, max, run) => {
    // 1100 between centrelines, less two 100 mm half-walls leaves 900 clear. A door wants 60 mm more.
    const src = plan("width", pair(run, `${lead} width 1000`));
    const [out] = repairs(src, nib, "width 1000", [`width ${max}`]);
    expect(openingsOf(out!)[0]).toMatchObject({ width: max, at: { y: run / 2 } });
    refusal(src.replace("width 1000", `width ${max + 1}`), nib);
  });

  it("replaces only this width expression, including its parentheses", () => {
    const src = plan(
      "local",
      "let w = 800",
      pair(1160, "door between a and b at center width (w + 0) swing into b"),
      "window on a.top at center width w",
    );
    const [fixed] = repairs(src, nib, "width (w + 0)", ["width 760"]);
    expect(openingsOf(fixed!.replace("w = 800", "w = 950")).map((o) => o.width)).toEqual([760, 950]);
  });

  it("uses the host's half thickness and rounds down to the grid", () => {
    const src = plan(
      "grid",
      "grid 50",
      pair(1400, "door between a and b at center width 1000").replace("partition 100", "partition 350"),
    );
    repairs(src, nib, "width 1000", ["width 850"]);
    refusal(src.replace("width 1000", "width 900"), nib);
  });

  it("respects an off-centre end and the active leaf of a double door", () => {
    const src = plan("end", pair(1360, "door between a and b at 580 from end width 1000"));
    const [out] = repairs(src, nib, "width 1000", ["width 760"]);
    expect(openingsOf(out!)[0]!.at.y).toBe(780);
    expect(refusal(src, nib).hints?.join(" ")).toContain("at center width 960");
    expect(errors(src.replace("at 580 from end width 1000", "at center width 960"))).toEqual([]);
    const double = (h: number) => plan("leaves", pair(h, "door double between a and b at center width 1800"));
    repairs(double(1920), nib, "width 1800", ["width 1520"]);
    expect(refusal(double(1820), nib).fixes).toBeUndefined();
  });

  it("withholds a sub-grid window below the minimum, even though 249.999 compiles", () => {
    const src = plan(
      "snap",
      "grid 500",
      "room id=a at (0,0) size 2000x3000",
      "wall id=w exterior thickness 100 { (0,0) (2000,0) }",
      "wall partition thickness 500 { (500,0) (500,3000) }",
      "wall partition thickness 500 { (1500,0) (1500,3000) }",
      "window on a.top at center width 2000",
    );
    expect(refusal(src, nib).fixes).toBeUndefined();
    expect(errors(src.replace("width 2000", "width 249.999"))).toEqual([]);
    refusal(src.replace("width 2000", "width 250"), nib);
  });

  const wide = "window on a.left at center width 1000";
  it.each([
    [1100, "210 from start"],
    [405, "center"],
    [699, "center"],
  ] as const)("withholds a window below 300 mm on a %i mm run at %s", (height, position) => {
    const d = refusal(plan("narrow", pair(height, wide.replace("center", position))), nib);
    expect(d.hints?.join(" ")).toMatch(/no position.*width/i);
    expect(d.fixes).toBeUndefined();
  });

  it("offers 300 mm exactly", () => {
    repairs(plan("limit", pair(700, wide)), nib, "width 1000", ["width 300"]);
  });

  it("also reports the wider centred option without moving the door", () => {
    const src = plan("off", pair(1160, "door between a and b at 300 from start width 800"));
    const d = refusal(src, nib);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).toContain("at center width 760");
    expect(errors(src.replace("at 300 from start width 800", "at center width 760"))).toEqual([]);
    refusal(src.replace("at 300 from start width 800", "at center width 761"), nib);
    const blocked = src.replace("width 800", "width 800\ndoor between a and b at center width 760");
    expect(refusal(blocked, nib).hints?.join(" ")).not.toContain("at center width 760");
  });

  it("limits the refusal to the selected wall of a split edge", () => {
    const src = plan("split", ...split, "window on a.top at 100 from start width 700");
    expect(refusal(src, nib).hints?.join(" ")).toContain("on this wall");
    expect(errors(src.replace("100 from start", "center"))).toEqual([]);
  });

  it("limits the refusal to the selected run of a pair of rooms", () => {
    const src = plan(
      "runs",
      "room id=liv polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)",
      "room id=bed at (3000,3000) size 3000x3000",
      walls,
      "door between liv and bed at 200 from bed.top width 4000",
    );
    expect(refusal(src, nib).hints?.join(" ")).toContain("on this wall");
  });

  it("qualifies the wider centred position inside a placed component", () => {
    const rooms = pair(1160, "door between a and b at 300 from start width 800");
    const src = plan("placed", "component Unit() {", rooms, "}", "place Unit() as u at (0,0)");
    const d = refusal(src, nib);
    const hint = d.hints?.find((s) => s.includes("at center width 760"));
    expect(hint).toContain("The walls outside this component were not checked.");
    expect(errors(src.replace("300 from start width 800", "center width 760"))).toEqual([]);
    expect(refusal(plan("root", rooms), nib).hints?.join(" ")).not.toContain("outside this component");
  });

  it("checks the suggested width's own sliding panel at either centre", () => {
    const pocket = "door pocket between a and b at center width 800 slide right";
    const d = refusal(plan("short", pair(1160, pocket)), nib);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).not.toContain("width 760");
    const long = pocket.replace("center width 800", "580 from start width 2900");
    const src = plan("run", pair(3000, long));
    repairs(src, nib, "width 2900", ["width 760"]);
    expect(refusal(src, nib).hints?.join(" ")).not.toContain("at center width 2600");
    expect(refusal(src.replace("slide right", "slide left"), nib).fixes).toBeUndefined();
  });

  // RM9.1072: one panel of a `sliding` door opens, so half the width has to pass a person.
  it.each(["sliding", "glazed_sliding"])("a %s door is offered only a width its open half passes through", (kind) => {
    const narrow = (src: string) =>
      lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW" || d.code === "W_DOOR_CLEARANCE");
    let offered = 0;
    for (const h of [1750, 1800, 1850, 1900, 1919, 1920, 2000, 2300]) {
      const src = plan(
        "slide",
        pair(h, `door ${kind} between a and b at center width ${h}\ndoor on a.left at center width 900`),
      );
      const d = refusal(src, nib);
      const room = h - 400; // 100 of nib and 100 of wall at each end
      if (room < 1520) {
        expect(d.fixes, String(h)).toBeUndefined();
        expect(d.hints?.join(" "), String(h)).not.toMatch(/width \d/);
        continue;
      }
      offered++;
      const fixed = repairs(src, nib, `width ${h}`, [`width ${room}`])[0]!;
      expect(narrow(fixed), String(h)).toEqual([]);
      // The edge of the rule: the lint refuses the door just under it (1519 mm reads 699.5, which it rounds).
      if (room === 1520) expect(narrow(fixed.replace("width 1520", "width 1518"))).not.toEqual([]);
    }
    expect(offered).toBe(3);
    expect(2 * MIN_SUGGESTED_LEAF_MM).toBe(1520);
    expect(passableDoorWidthMm(DEFAULT_RULESET)).toBe(MIN_SUGGESTED_LEAF_MM);
  });

  it("the widest fit from a jamb distance follows the same rule", () => {
    const from = (h: number, kind: string) =>
      refusal(
        plan("jamb", pair(h, `door ${kind} between a and b at 200 from start to jamb width ${h - 250}`)),
        nib,
      ).hints?.join(" ") ?? "";
    expect(from(1900, "sliding")).not.toMatch(/width \d/);
    expect(from(1900, "hinged")).toContain("`width 1500`");
    expect(from(1920, "sliding")).toContain("`width 1520`");
  });

  const neighbor = "window on a.left at center width 300";
  it.each([wide + "\n" + neighbor, neighbor + "\n" + wide])("checks existing openings in either order (%#)", (body) => {
    const d = refusal(plan("taken", pair(1100, body)), nib);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).not.toContain("width 700");
  });

  it("reserves a width suggestion once but ignores the opposite wall", () => {
    const ds = errors(plan("twice", pair(1100, wide + "\n" + wide)));
    expect(ds.map((d) => [d.code, d.fixes?.length])).toEqual([
      [nib, 1],
      [nib, undefined],
    ]);
    repairs(plan("apart", pair(1100, wide + "\n" + neighbor.replace("a.left", "b.right"))), nib, "width 1000", [
      "width 700",
    ]);
  });

  it("does not overwrite one width for every iteration", () => {
    const src = plan("loop", pair(1100, "for i in 0..2 { door between a and b at center width 800 }"));
    expect(errors(src).map((d) => [d.code, d.fixes])).toEqual([
      [nib, undefined],
      [nib, undefined],
    ]);
  });

  it.each([1099, 400])("no door suggestion below the default passage width on a %i mm run", (h) => {
    const d = refusal(plan("tight", pair(h, "door between a and b at center width 800")), nib);
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).toMatch(/no position.*width/i);
  });
});

describe("edits belong to the opening's own frame and source", () => {
  it.each(["rotate 90", "mirror x", "rotate 90 mirror y"])("%s on the upper storey", (frame) => {
    const src = plan(
      "upper",
      "component Unit() {",
      pair(1160, "door between a and b at center width 800"),
      "}",
      "level 1 { room id=a at (0,0) size 5000x3000 }",
      `level 2 { place Unit() as u at (10000,10000) ${frame} }`,
    );
    repairs(src, nib, "width 800", ["width 760"]);
    const win = src.replace("door between a and b at center", "window on a.top at 1500");
    repairs(win, datum, "at 1500", ends("1500"));
    expect(refusal(win, datum).hints?.every((h) => /local|component/.test(h))).toBe(true);
    const twice = src.replace("level 2 {", "level 2 { place Unit() as v at (0,0)\n");
    expect(errors(twice).map((d) => [d.code, d.fixes])).toEqual([
      [nib, undefined],
      [nib, undefined],
    ]);
  });
});
