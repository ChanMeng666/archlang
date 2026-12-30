/**
 * Imperial input literals (preview-and-remodel card B5, decision D8): `12ft`, `6in` and
 * `12ft6in` are length literals, converted exactly (1 in = 25.4 mm) and rounded half away from
 * zero to a whole millimetre PER LITERAL, at lex time, through `imperialToMm`
 * (`src/num-format.ts`). Input only: no output format changes.
 *
 * The laws pinned here:
 *  - the conversion and its rounding, checked against an independent BigInt reference;
 *  - the refused shapes (`12'6"`, `1/2in`, `6in12ft`, `12ft6`, …) are ONE `E_IMPERIAL_FORM` each,
 *    with a UTF-16 span, never a throw, and the message names the accepted forms;
 *  - the twin-plan law: a plan written in feet compiles to the same SVG, `describe()`, `lint()`
 *    and diagnostics as its millimetre twin (values chosen so every conversion is exact);
 *  - the modelling range still holds for an imperial literal;
 *  - a relational opening whose line misses a wall by at most half a millimetre per imperial literal
 *    the plan writes (and its imports), 5 mm at most, names both coordinates and, conditionally, the
 *    per-literal rounding in its first hint (UF.13, #1273); its exact millimetre twin keeps the hint
 *    it had. `arch fmt` writes millimetres, so a formatted plan no longer gets that hint.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { IMPERIAL_MESSAGE, lex } from "../src/lexer.js";
import { link } from "../src/import.js";
import { imperialToMm, MODEL_RANGE_MM } from "../src/num-format.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeVirtualWorld, type World } from "../src/world.js";

/** The single number token's folded value for a bare fragment. */
function foldOne(src: string): number {
  const r = lex(src);
  expect(r.errors).toEqual([]);
  const toks = r.tokens.filter((t) => t.type !== "eof");
  expect(toks).toHaveLength(1);
  return toks[0]!.num!;
}

/** An independent reference: BigInt rational arithmetic, rounded half away from zero. */
function reference(feet: string, inches: string): bigint {
  const rat = (s: string): [bigint, bigint] => {
    if (s === "") return [0n, 1n];
    const [a = "", b = ""] = s.split(".");
    return [BigInt(`${a || "0"}${b}`), 10n ** BigInt(b.length)];
  };
  const [fn, fd] = rat(feet);
  const [inn, ind] = rat(inches);
  // mm = (12·ft + in) · 254/10 = (12·fn·ind + inn·fd) · 254 / (fd·ind·10)
  const num = (12n * fn * ind + inn * fd) * 254n;
  const den = fd * ind * 10n;
  return (2n * num + den) / (2n * den); // non-negative: half away from zero = floor(x + 1/2)
}

suite("imperial literals — conversion and rounding", () => {
  it("folds the three forms to whole millimetres", () => {
    expect(foldOne("12ft")).toBe(3658); // 3657.6
    expect(foldOne("6in")).toBe(152); // 152.4
    expect(foldOne("12ft6in")).toBe(3810); // exact
    expect(foldOne("5ft")).toBe(1524); // exact
    expect(foldOne("1in")).toBe(25); // 25.4
    expect(foldOne("3in")).toBe(76); // 76.2
    expect(foldOne("1ft1in")).toBe(330); // 330.2
  });

  it("rounds a half away from zero, symmetrically under negation", () => {
    expect(foldOne("2.5in")).toBe(64); // 63.5, a tie
    expect(foldOne("0.5in")).toBe(13); // 12.7
    expect(foldOne(".5in")).toBe(13);
    expect(foldOne("1.5ft")).toBe(457); // 457.2
    // A literal is never negative (negation is the unary operator), so `-2.5in` is -(64).
    const neg = compile(
      `plan "n" {\n  let a = -2.5in\n  let b = -2.5in + 64\n  room id=r at (0,0) size 3000x3000 label "{a} {b}"\n}\n`,
    );
    expect(neg.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(neg.svg).toContain(">-64 0<");
  });

  it("rounds per literal, before arithmetic", () => {
    const r = compile(`plan "a" {\n  let k = 3 * 1in\n  room id=r at (0,0) size 3000x3000 label "{k} {3in}"\n}\n`);
    expect(r.svg).toContain(">75 76<");
  });

  it("matches a BigInt reference over many decimals", () => {
    let seed = 12345;
    const rnd = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const dec = (): string => {
      const int = String(rnd(5000));
      const places = rnd(5);
      let frac = "";
      for (let k = 0; k < places; k++) frac += String(rnd(10));
      return places > 0 ? `${int}.${frac}` : int;
    };
    for (let k = 0; k < 2000; k++) {
      const ft = k % 3 === 2 ? "" : dec();
      const inch = k % 3 === 1 ? "" : dec();
      if (ft === "" && inch === "") continue;
      expect(imperialToMm(ft, inch)).toBe(Number(reference(ft, inch)));
      const src = ft === "" ? `${inch}in` : inch === "" ? `${ft}ft` : `${ft}ft${inch}in`;
      expect(foldOne(src)).toBe(Number(reference(ft, inch)));
    }
  });

  it("carries the whole literal in the token value and span; dimensions take it per component", () => {
    const t = lex("12ft6in").tokens[0]!;
    expect(t).toMatchObject({ type: "number", value: "12ft6in", num: 3810, start: 0, end: 7 });
    const d = lex("12ft6inx10ft").tokens[0]!;
    expect(d).toMatchObject({ type: "dimension", num: 3810, num2: 3048 });
    expect(lex("2mx6in").tokens[0]).toMatchObject({ type: "dimension", num: 2000, num2: 152 });
  });
});

suite("imperial literals — boundaries that must NOT fold", () => {
  const shape = (src: string) =>
    lex(src)
      .tokens.filter((t) => t.type !== "eof")
      .map((t) => `${t.type}:${t.value}`);

  it("a letter after the suffix keeps it an identifier, like the metric suffixes", () => {
    expect(shape("6inch")).toEqual(["number:6", "ident:inch"]);
    expect(shape("12fts")).toEqual(["number:12", "ident:fts"]);
  });

  it("a spaced `1 / 2in` is a division, and `in` as a keyword is untouched", () => {
    expect(shape("1 / 2in")).toEqual(["number:1", "slash:/", "number:2in"]);
    expect(shape("w/2in")).toEqual(["ident:w", "slash:/", "number:2in"]);
    expect(shape("for i in 0..3")).toEqual(["ident:for", "ident:i", "ident:in", "number:0", "dotdot:..", "number:3"]);
    expect(shape("0ft..12ft")).toEqual(["number:0ft", "dotdot:..", "number:12ft"]);
  });
});

suite("imperial literals — refused shapes", () => {
  const REFUSED: [string, number][] = [
    [`12'6"`, 5],
    [`12'`, 3],
    [`6"`, 2],
    ["1/2in", 5],
    [`1/2"`, 4],
    ["6in12ft", 7],
    ["12ft6", 5],
    ["12ft6m", 6],
    ["12ft6inch", 9],
    ["6in.5", 5],
  ];

  it.each(REFUSED)("`%s` is one E_IMPERIAL_FORM over the literal", (form, len) => {
    const r = lex(form);
    expect(r.errors).toEqual([{ message: IMPERIAL_MESSAGE, span: { start: 0, end: len }, code: "E_IMPERIAL_FORM" }]);
    const toks = r.tokens.filter((t) => t.type !== "eof");
    expect(toks).toEqual([expect.objectContaining({ type: "number", num: 0, start: 0, end: len })]);
  });

  it.each(REFUSED)("`%s` in a plan is exactly one diagnostic, at its UTF-16 span, never a throw", (form, len) => {
    const src = `plan "r" {\n  let w = ${form}\n  room id=r at (0,0) size 3000x3000\n}\n`;
    const start = src.indexOf(form);
    const r = compile(src, { noCache: true });
    expect(r.diagnostics).toEqual([
      { severity: "error", message: IMPERIAL_MESSAGE, code: "E_IMPERIAL_FORM", span: { start, end: start + len } },
    ]);
  });

  it("the message names every accepted form", () => {
    for (const f of ["`12ft`", "`6in`", "`12ft6in`"]) expect(IMPERIAL_MESSAGE).toContain(f);
  });

  it("a refused WxH component keeps the other component and the statement shape", () => {
    const r = lex(`12'6"x10ft`);
    expect(r.tokens[0]).toMatchObject({ type: "dimension", num: 0, num2: 3048 });
    expect(r.errors.map((e) => e.code)).toEqual(["E_IMPERIAL_FORM"]);
  });

  it("locates a glued inch fraction in the height and keeps the width", () => {
    for (const [width, mm] of [
      ["1m", 1000],
      ["12ft6in", 3810],
    ] as const) {
      const dim = `${width}x1/2in`;
      const src = `plan "房" { room at (0,0) size ${dim} }`;
      const start = src.indexOf("1/2in");
      expect(lex(dim).tokens[0]).toMatchObject({ type: "dimension", value: dim, num: mm, num2: 0, end: dim.length });
      expect(parse(src).diagnostics).toMatchObject([{ code: "E_IMPERIAL_FORM", span: { start, end: start + 5 } }]);
      const fixed = src.replaceAll("1/2in", "0.5in");
      expect(compile(fixed).errors).toEqual([]);
      expect(describe(fixed).rooms[0]?.bbox).toMatchObject({ w: mm, h: 13 });
    }
    for (const dim of ["1mx1 / 2in", "1mx1/2mm", "1mx1m/2in"]) expect(lex(dim).errors).toEqual([]);
  });

  it("inside a string interpolation it is reported at its span in the source", () => {
    const src = `plan "s" {\n  room id=r at (0,0) size 3000x3000 label "{1/2in}"\n}\n`;
    const start = src.indexOf("1/2in");
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.map((d) => [d.code, d.span])).toEqual([["E_IMPERIAL_FORM", { start, end: start + 5 }]]);
  });
});

suite("imperial literals — the modelling range still holds", () => {
  it("a length past MODEL_RANGE_MM written in feet is E_OUT_OF_RANGE", () => {
    const inside = Math.floor(MODEL_RANGE_MM / 304.8); // 110086 ft
    expect(foldOne(`${inside}ft`)).toBeLessThanOrEqual(MODEL_RANGE_MM);
    expect(foldOne(`${inside + 1}ft`)).toBeGreaterThan(MODEL_RANGE_MM);
    const codes = (ft: number) =>
      compile(`plan "m" {\n  room id=r at (0,0) size ${ft}ftx10ft\n}\n`, { noCache: true }).diagnostics.map(
        (d) => d.code,
      );
    expect(codes(inside)).not.toContain("E_OUT_OF_RANGE");
    expect(codes(inside + 1)).toContain("E_OUT_OF_RANGE");
  });

  it("a literal past the doubles is E_NON_FINITE, as a metric one is", () => {
    const r = lex(`${"9".repeat(400)}ft`);
    expect(r.errors.map((e) => e.code)).toEqual(["E_NON_FINITE"]);
    expect(r.tokens[0]!.num).toBe(0);
  });
});

suite("imperial literals — the twin-plan byte-identity law", () => {
  // Every imperial value below converts EXACTLY (a multiple of 5 in = 127 mm), so the twin is
  // the same plan; rounding is pinned separately above. Each pair is padded with leading zeros
  // to one length (`05ft` / `1524`), so the twins have the same UTF-16 offsets and every
  // diagnostic's `span` is compared byte for byte too.
  type Pair = readonly [imperial: string, mm: string];
  const twins = (parts: readonly (string | Pair)[]): [string, string] => {
    let ft = "";
    let mm = "";
    for (const p of parts) {
      if (typeof p === "string") {
        ft += p;
        mm += p;
        continue;
      }
      const n = Math.max(p[0].length, p[1].length);
      ft += p[0].padStart(n, "0");
      mm += p[1].padStart(n, "0");
    }
    return [ft, mm];
  };
  const [feet, millimetres] = twins([
    `plan "Room graph" {\n  units mm\n  grid 1\n`,
    "  room id=living at (0,0) size ",
    ["15ft", "4572"],
    "x",
    ["20ft", "6096"],
    " uses living\n  room id=hall right-of living size ",
    ["5ft", "1524"],
    "x",
    ["20ft", "6096"],
    " uses hall\n  room id=bedroom right-of hall size ",
    ["12ft6in", "3810"],
    "x",
    ["20ft", "6096"],
    " uses bedroom\n  room id=store below bedroom size ",
    ["5ft", "1524"],
    "x",
    ["5ft", "1524"],
    " uses storage\n  walls from rooms exterior ",
    ["10in", "254"],
    " partition ",
    ["5in", "127"],
    " { open between living and hall }\n  door on hall.bottom at center width ",
    ["35in", "889"],
    " swing into hall\n  door between hall and bedroom at ",
    ["30in", "762"],
    " from start width ",
    ["30in", "762"],
    " swing into bedroom\n  window on living.left width ",
    ["5ft", "1524"],
    "\n  window on bedroom.right width ",
    ["4ft2in", "1270"],
    "\n  furniture bed in bedroom anchor bottom-right flush size ",
    ["5ft", "1524"],
    "x",
    ["6ft8in", "2032"],
    "\n}\n",
  ]);

  it("the feet plan and its millimetre twin compile to the same bytes", () => {
    expect(feet).toContain("12ft6in");
    expect(millimetres).not.toMatch(/[0-9](ft|in)/);
    expect(feet.length).toBe(millimetres.length);
    const a = compile(feet, { noCache: true });
    const b = compile(millimetres, { noCache: true });
    expect(a.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(a.svg).toBe(b.svg);
    expect(a.svg.length).toBeGreaterThan(1000);
    expect(JSON.stringify(describe(feet))).toBe(JSON.stringify(describe(millimetres)));
    expect(JSON.stringify(a.diagnostics)).toBe(JSON.stringify(b.diagnostics));
    const la = lint(feet);
    expect(la.length).toBeGreaterThan(0); // the doorless store warns, so the lint channel is not vacuous
    expect(JSON.stringify(la)).toBe(JSON.stringify(lint(millimetres)));
  });

  it("control: a one-inch slip in the feet twin is seen", () => {
    const slipped = feet.replace("35in", "36in");
    expect(compile(slipped, { noCache: true }).svg).not.toBe(compile(millimetres, { noCache: true }).svg);
  });
});

suite("imperial near miss: an opening's line 1 mm off its wall may be the rounding (UF.13, #1273)", () => {
  // The issue's repro: a `24ft` shell (7315) round two stacked `12ft` rooms (3658 + 3658 = 7316).
  // It writes 15 imperial literals, so the bound is min(5, 15 / 2) = 5 mm.
  const REPRO = [
    'plan "ft rounding" {',
    "  units mm",
    "  wall id=shell exterior thickness 12in { (0,0) (20ft,0) (20ft,24ft) (0,24ft) close }",
    "  wall id=w2 partition thickness 4in { (0,12ft) (20ft,12ft) }",
    "  room id=a at (0,0)    size 20ftx12ft",
    "  room id=b at (0,12ft) size 20ftx12ft",
    "  door id=d on b.bottom at center width 3ft",
    "}",
    "",
  ].join("\n");
  // Its millimetre twin: every literal written as the whole millimetres it rounds to, so the plan
  // resolves to the same numbers with no imperial literal in it.
  const TWIN = REPRO.replace("12in", "305")
    .replaceAll("20ft", "6096")
    .replaceAll("24ft", "7315")
    .replace("4in", "102")
    .replaceAll("12ft", "3658")
    .replace("3ft", "914");
  const ADD =
    "Add the wall (`walls from rooms` derives it, or write it by hand on that line), or place the opening on a wall that exists.";
  const ROUNDING =
    "If these lengths are sums or multiples of imperial literals, they round to a whole millimetre one by one, so they can miss the same length written once (`12ft + 12ft` is 7316, `24ft` is 7315): write each length once and build on it (`let H = 12ft`, then `2 * H`), or draw the wall to the datum";
  const MESSAGE =
    'Door "d" has no wall to stand in: no wall lies on the edge `on b.bottom` names (on y 7316, x 0–6096)';
  const near = (wall: string, at: string, off: number, datum = "b.bottom", line = "y 7316", run = "edge") =>
    `The ${run} is on ${line} and ${wall} on ${at}, ${off} mm off. ${ROUNDING} \`${datum}\`.`;
  const noWall = (src: string, world?: World) =>
    compile(src, { noCache: true, ...(world ? { world } : {}) }).diagnostics.filter(
      (d) => d.code === "E_OPENING_NO_SHARED_WALL",
    );
  const hintsOf = (src: string, world?: World) => {
    const found = noWall(src, world);
    expect(found).toHaveLength(1);
    return found[0]!.hints;
  };
  const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

  it("the repro's refusal names both coordinates and the possible rounding, first", () => {
    const found = noWall(REPRO);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toBe(MESSAGE);
    expect(found[0]!.hints).toEqual([near('wall "shell"', "y 7315", 1), ADD]);
  });

  it("each way out the hint names resolves the repro", () => {
    expect(errors(REPRO.replace("(20ft,24ft) (0,24ft)", "(20ft,b.bottom) (0,b.bottom)"))).toEqual([]);
    const reused = REPRO.replace("  wall id=shell", "  let H = 12ft\n  wall id=shell")
      .replace("(20ft,24ft) (0,24ft)", "(20ft,2 * H) (0,2 * H)")
      .replaceAll("size 20ftx12ft", "size 20ft x H");
    expect(errors(reused)).toEqual([]);
  });

  it("a shared edge `between` two rooms names the wall beside it and the first room's edge on the run", () => {
    const src = [
      'plan "ft between" {',
      "  units mm",
      "  wall id=shell exterior thickness 12in { (0,0) (24ft,0) (24ft,12ft) (0,12ft) close }",
      "  wall id=mid partition thickness 4in { (9ft + 3ft,0) (9ft + 3ft,12ft) }",
      "  room id=a at (0,0)    size 12ftx12ft",
      "  room id=b at (12ft,0) size 12ftx12ft",
      "  door id=d between a and b at center width 3ft",
      "}",
    ].join("\n");
    expect(hintsOf(src)).toEqual([near('wall "mid"', "x 3657", 1, "a.right", "x 3658", "shared edge"), ADD]);
    // Named the other way round, the edge is `b`'s left.
    expect(hintsOf(src.replace("between a and b", "between b and a"))).toEqual([
      near('wall "mid"', "x 3657", 1, "b.left", "x 3658", "shared edge"),
      ADD,
    ]);
  });

  it("the bound is 5 mm at most: a wall 5 mm off is named, one 6 mm off is not", () => {
    const at = (mm: number) => REPRO.replace("(20ft,24ft) (0,24ft)", `(20ft,24ft - ${mm}) (0,24ft - ${mm})`);
    expect(hintsOf(at(4))).toEqual([near('wall "shell"', "y 7311", 5), ADD]);
    expect(hintsOf(at(5))).toEqual([ADD]);
  });

  it("the bound is half a millimetre per imperial literal: one literal covers no whole-millimetre miss", () => {
    // The metric twin (1 mm off) with one imperial literal: 0.5 mm, so nothing is said.
    expect(hintsOf(TWIN.replace("width 914", "width 3ft"))).toEqual([ADD]);
    // Two literals: 1 mm, so the 1 mm miss is named.
    expect(hintsOf(TWIN.replace("width 914", "width 3ft").replace("thickness 102", "thickness 4in"))).toEqual([
      near('wall "shell"', "y 7315", 1),
      ADD,
    ]);
    // Two literals do not cover 3 mm.
    const three = TWIN.replace("width 914", "width 3ft")
      .replace("thickness 102", "thickness 4in")
      .replace("(6096,7315) (0,7315)", "(6096,7313) (0,7313)");
    expect(hintsOf(three)).toEqual([ADD]);
  });

  it("a parallel wall within the bound that does not overlap the run is not named", () => {
    const outer = REPRO.replace("(20ft,24ft) (0,24ft)", "(20ft,24ft + 100) (0,24ft + 100)");
    // 1 mm off the line but beyond the run's x 0–6096.
    expect(
      hintsOf(
        outer.replace("  room id=a", "  wall id=stub exterior thickness 12in { (7000,24ft) (8000,24ft) }\n  room id=a"),
      ),
    ).toEqual([ADD]);
    // Control: the same stub reaching back over the run is named.
    expect(
      hintsOf(
        outer.replace("  room id=a", "  wall id=stub exterior thickness 12in { (5000,24ft) (8000,24ft) }\n  room id=a"),
      ),
    ).toEqual([near('wall "stub"', "y 7315", 1), ADD]);
  });

  it("a demolished wall, and on an edge that needs an exterior wall a partition, are not named", () => {
    expect(hintsOf(REPRO.replace("thickness 12in {", "thickness 12in status demolish {"))).toEqual([ADD]);
    const outer = REPRO.replace("(20ft,24ft) (0,24ft)", "(20ft,24ft + 100) (0,24ft + 100)");
    const part = outer.replace(
      "  room id=a",
      "  wall id=p partition thickness 4in { (0,24ft) (20ft,24ft) }\n  room id=a",
    );
    expect(hintsOf(part)).toEqual([ADD]);
    // Control: the same wall as an exterior one is named.
    expect(hintsOf(part.replace("id=p partition", "id=p exterior"))).toEqual([near('wall "p"', "y 7315", 1), ADD]);
  });

  it("negative: the exact millimetre twin is unchanged, with no rounding named", () => {
    expect(TWIN).not.toMatch(/[0-9](ft|in)/);
    const found = noWall(TWIN);
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toBe(MESSAGE);
    expect(found[0]!.hints).toEqual([ADD]);
  });

  it("end to end: imperial literals that only an imported module writes count too", () => {
    const root = TWIN.replace("  units mm\n", '  units mm\n  import "m.arch" as m\n');
    const feet = makeVirtualWorld({ "m.arch": 'plan "m" {\n  units mm\n  room id=r at (0,0) size 10ftx10ft\n}\n' });
    expect(hintsOf(root, feet)).toEqual([near('wall "shell"', "y 7315", 1), ADD]);
    const mm = makeVirtualWorld({ "m.arch": 'plan "m" {\n  units mm\n  room id=r at (0,0) size 3048x3048\n}\n' });
    expect(hintsOf(root, mm)).toEqual([ADD]);
  });

  it("the count: each accepted imperial literal in the source and the modules it imports, never a metric one", () => {
    expect(parse(REPRO).plan?.imperial).toBe(15);
    expect(parse(TWIN).plan?.imperial).toBeUndefined();
    const words = 'plan "t" {\n  units mm\n  let s = "12ft" # 6in\n  room id=r at (0,0) size 3000x3000\n}\n';
    expect(parse(words).plan?.imperial).toBeUndefined();
    const root = 'plan "t" {\n  units mm\n  import "m.arch" as m\n  let w = 3ft\n}\n';
    const feet = makeVirtualWorld({ "m.arch": 'plan "m" {\n  units mm\n  room id=r at (0,0) size 10ftx10ft\n}\n' });
    expect(link(parse(root).plan!, feet, BUILTIN_REGISTRY).plan.imperial).toBe(3);
    const mm = makeVirtualWorld({ "m.arch": TWIN });
    expect(link(parse(root).plan!, mm, BUILTIN_REGISTRY).plan.imperial).toBe(1);
  });
});
