/** RM9.657: paste each end or width into the source that failed, then check the actual opening. */
import { describe, expect, it } from "vitest";
import { compile, type Diagnostic } from "../src/index.js";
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

  it("never offers an end that leaves the opening in a wall or on a partition", () => {
    for (const target of ["a.right at 1500", "a.top at 100"]) {
      const d = refusal(plan("no end", pair(4000, `window on ${target} width 800`)), datum);
      expect(d.fixes).toBeUndefined();
      expect(d.hints?.join(" ")).toContain("Neither end");
    }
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
    ["door between a and b at center", 700],
    ["door on b.right at center", 700],
    ["window on a.left", 700],
    ["opening between a and b at center", 900],
  ] as const)("%s keeps the centre, including the flush cased exception", (lead, max) => {
    // 1100 between centrelines, less two 100 mm half-walls leaves 900 clear.
    const src = plan("width", pair(1100, `${lead} width 1000`));
    const [out] = repairs(src, nib, "width 1000", [`width ${max}`]);
    expect(openingsOf(out!)[0]).toMatchObject({ width: max, at: { y: 550 } });
    refusal(src.replace("width 1000", `width ${max + 1}`), nib);
  });

  it("replaces only this width expression, including its parentheses", () => {
    const src = plan(
      "local",
      "let w = 800",
      pair(1100, "door between a and b at center width (w + 0) swing into b"),
      "window on a.top at center width w",
    );
    const [fixed] = repairs(src, nib, "width (w + 0)", ["width 700"]);
    expect(openingsOf(fixed!.replace("w = 800", "w = 950")).map((o) => o.width)).toEqual([700, 950]);
  });

  it("uses the host's half thickness and rounds down to the grid", () => {
    const src = plan(
      "grid",
      "grid 50",
      pair(1300, "door between a and b at center width 900").replace("partition 100", "partition 350"),
    );
    repairs(src, nib, "width 900", ["width 750"]);
    refusal(src.replace("width 900", "width 800"), nib);
  });

  it("respects an off-centre end and the active leaf of a double door", () => {
    const src = plan("end", pair(1300, "door between a and b at 550 from end width 1000"));
    const [out] = repairs(src, nib, "width 1000", ["width 700"]);
    expect(openingsOf(out!)[0]!.at.y).toBe(750);
    const double = (h: number) => plan("leaves", pair(h, "door double between a and b at center width 1800"));
    repairs(double(1800), nib, "width 1800", ["width 1400"]);
    expect(refusal(double(1700), nib).fixes).toBeUndefined();
  });

  it("keeps a positive width that would snap to zero", () => {
    const src = plan(
      "snap",
      "grid 500",
      "room id=a at (0,0) size 2000x3000",
      "wall id=w exterior thickness 100 { (0,0) (2000,0) }",
      "wall partition thickness 500 { (500,0) (500,3000) }",
      "wall partition thickness 500 { (1500,0) (1500,3000) }",
      "window on a.top at center width 2000",
    );
    repairs(src, nib, "width 2000", ["width 249.999"]);
    refusal(src.replace("width 2000", "width 250"), nib);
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
    expect(d.hints?.join(" ")).toMatch(/no width|only|below|too narrow/i);
  });
});

describe("edits belong to the opening's own frame and source", () => {
  it.each(["rotate 90", "mirror x", "rotate 90 mirror y"])("%s on the upper storey", (frame) => {
    const src = plan(
      "upper",
      "component Unit() {",
      pair(1100, "door between a and b at center width 800"),
      "}",
      "level 1 { room id=a at (0,0) size 5000x3000 }",
      `level 2 { place Unit() as u at (10000,10000) ${frame} }`,
    );
    repairs(src, nib, "width 800", ["width 700"]);
    const win = src.replace("door between a and b at center", "window on a.top at 1500");
    repairs(win, datum, "at 1500", ends("1500"));
    const twice = src.replace("level 2 {", "level 2 { place Unit() as v at (0,0)\n");
    expect(errors(twice).map((d) => [d.code, d.fixes])).toEqual([
      [nib, undefined],
      [nib, undefined],
    ]);
  });
});
