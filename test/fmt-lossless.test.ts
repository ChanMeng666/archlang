/**
 * M.8 / AF6 — `arch fmt` prints every number literal losslessly: the text reads back as the same
 * double, so a formatted plan compiles to the same drawing, facts and findings, and `fmt` stays a
 * fixed point. Where 3 dp already reads back, the bytes are the historical ones.
 *
 * One accepted exception (UF.13, ruling RM-D149): `fmt` writes an imperial literal as its whole
 * millimetres (`12ft` → `3658`), so a formatted plan holds no imperial literal, and the hint an
 * `E_OPENING_NO_SHARED_WALL` near miss gives in a plan written in feet (which counts the literals,
 * `PlanNode.imperial`) is no longer given; `astToJson` does not carry that count either. The drawing,
 * facts, findings and every other diagnostic are unchanged. `fmt` is not changed for it.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, format, formatChecked, lint, repair } from "../src/index.js";
import { readsBack } from "../src/format.js";
import { parse } from "../src/parser.js";
import { lex } from "../src/lexer.js";
import { fmtSource, plainDigits } from "../src/num-format.js";
import { fmtLiteral } from "../src/num-format-literal.js";

/** The number a source literal lexes to (one token, as the formatter writes it). */
const lexed = (s: string): number => {
  const toks = lex(s).tokens.filter((t) => t.type === "number");
  expect(toks, s).toHaveLength(1);
  return toks[0]!.num!;
};

/** A fixed linear congruential generator: reproducible without a dependency. */
function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

/** Span-like keys dropped: formatting moves bytes, so a span is the one thing allowed to differ. */
const SPANNY = new Set(["span", "spans", "line", "col"]);
const facts = (v: unknown): string => JSON.stringify(v, (k, x) => (SPANNY.has(k) ? undefined : x));

/** The whole agent-facing surface of a source, spans left out. */
const surface = (src: string): string[] => {
  const c = compile(src, { noCache: true });
  return [c.svg, facts(c.diagnostics), facts(describePlan(src)), facts(lint(src))];
};

describe("fmtLiteral: every finite literal value reads back as itself", () => {
  /** `v`'s literal: never an exponent, a sign only on a negative, and the digits lex back as |v|. */
  const roundTrips = (v: number): void => {
    const s = fmtLiteral(v);
    expect(s, String(v)).toMatch(/^-?\d+(\.\d+)?$/);
    expect(s.startsWith("-"), String(v)).toBe(v < 0);
    // A negative literal is the unary `-` before the number, so the lexer reads the digits alone.
    expect(lexed(s.replace(/^-/, "")), s).toBe(Math.abs(v));
    expect(Number(s), s).toBe(v);
  };

  it("5,000 doubles of either sign, from below 1e-300 to above 1e300, with up to 17 significant digits", () => {
    const next = lcg(20261118);
    for (let i = 0; i < 5000; i++) {
      const digits = 1 + Math.floor(next() * 17);
      const magnitude = 10 ** Math.floor(-320 + next() * 628); // 1e-320 (subnormal) .. 1e307
      const v = Number((next() * 9 * magnitude + magnitude).toPrecision(digits));
      if (!Number.isFinite(v) || v === 0) continue;
      roundTrips(next() < 0.5 ? -v : v);
    }
  });

  it("the extremes: the smallest subnormal, the largest double, and the edges of fmtSource's 3 dp branch", () => {
    for (const v of [
      Number.MIN_VALUE,
      2.2250738585072014e-308,
      1e-7,
      0.0005,
      Number.MAX_VALUE,
      Number.MAX_SAFE_INTEGER,
      2 ** 53 / 1000,
      2 ** 53 / 1000 + 0.5,
      999999999999740600000,
      1e21,
      1.5e300,
    ])
      for (const s of [v, -v]) roundTrips(s);
  });

  it("is fmtSource wherever fmtSource already reads back (the historical bytes), and differs only where it moved the value", () => {
    const next = lcg(7);
    let differed = 0;
    for (let i = 0; i < 3000; i++) {
      const v = Math.round(next() * 1e7) / 10 ** Math.floor(next() * 6);
      const old = fmtSource(v);
      if (lexed(old) === v) expect(fmtLiteral(v), String(v)).toBe(old);
      else differed++;
    }
    // The sample reaches values 3 dp cannot carry, or the comparison above proved nothing.
    expect(differed).toBeGreaterThan(100);
  });

  it("keeps the 3 dp printer's lattice values and its backstops", () => {
    for (const [v, s] of [
      [0, "0"],
      [-0, "0"],
      [1.5, "1.5"],
      [0.001, "0.001"],
      [1234.567, "1234.567"],
      [0.0004, "0.0004"],
      [1.0005, "1.0005"],
      [1e-7, "0.0000001"],
      [1e21, `1${"0".repeat(21)}`],
      [Number.NaN, "0"],
      [Number.POSITIVE_INFINITY, "0"],
    ] as const)
      expect(fmtLiteral(v), String(v)).toBe(s);
  });
});

describe("format() keeps a literal's precision (M.8)", () => {
  it("the M.8 re-run: `at (0.0004,1.0005)` is no longer `at (0, 1.001)`", () => {
    const src = 'plan "P" { units mm room id=a at (0.0004,1.0005) size 4000x3000 label "A" }\n';
    expect(format(src)).toContain("room id=a at (0.0004, 1.0005) size 4000x3000");
  });

  /** One literal of more than 3 dp in every numeric slot the formatter prints itself or through the shared printers. */
  const PRECISE = `plan "P" {
  units mm
  north 30.00004
  theme { lineWeight: 1.00005 }
  style wall { stroke: "#123456" }
  let w = 900.0049
  level 1 "Ground" {
    wall id=sh exterior thickness 200.0004 { (0,0) (6000.0049,0) (6000.0049,4000.0049) (0,4000.0049) close }
    room id=a at (0.0049,0.0049) size 3000.0049x4000.0049 label "A"
    room id=b at (3000.0049,0.0049) size 3000.0001x4000.0049 label "B"
    door on sh at 33.33333% width w
    window on sh at 1500.0049 from start width 1200.0049
    furniture bed in a anchor center size 1600.0049x2000.0049
    dim (0.0049,0)->(6000.0049,0) offset 300.0049
  }
  level 2 "Upper" height 2800.0049 {
    room id=c at (0.0049,0.0049) size 6000.0049x4000.0049 label "C"
  }
}
`;

  it("a header setting keeps its digits too (`grid`)", () => {
    const once = format('plan "P" { units mm grid 12.5005 room at (0,0) size 4000x3000 label "R" }\n');
    expect(once).toContain("grid 12.5005\n");
    expect(format(once)).toBe(once);
  });

  it("every slot keeps its digits, the text is a fixed point, and it compiles to the same bytes", () => {
    const once = format(PRECISE);
    for (const lit of ["30.00004", "1.00005", "900.0049", "200.0004", "6000.0049", "3000.0001", "33.33333%"])
      expect(once, lit).toContain(lit);
    expect(format(once)).toBe(once);
    expect(compile(PRECISE, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(surface(once)).toEqual(surface(PRECISE));
  });

  it("the comparison can fail: the 3 dp printer's text draws, describes and lints a different plan", () => {
    // What `format()` wrote before M.8: every literal through fmtSource (33.33333% became
    // 33.333%, 1500.0049 became 1500.005). The drawing, `describe()` and `lint()` all move
    // with it, which is what ADR 0022 §5's amendment states.
    const old = PRECISE.replace(/\d+\.\d+/g, (m) => fmtSource(Number(m)));
    expect(old).not.toBe(PRECISE);
    const [svgOld, , describeOld, lintOld] = surface(old);
    const [svg, , describeNow, lintNow] = surface(PRECISE);
    expect(svgOld, "drawing").not.toBe(svg);
    expect(describeOld, "describe()").not.toBe(describeNow);
    expect(lintOld, "lint()").not.toBe(lintNow);
  });

  it("generated plans with arbitrary-precision coordinates compile to the same bytes after format, and stay a fixed point", () => {
    const next = lcg(424242);
    // A value with 4 to 15 significant digits, written as a lexable literal (no exponent).
    const val = (max: number): number => Number((next() * max).toPrecision(4 + Math.floor(next() * 12)));
    const lit = (max: number, add = 0): string => plainDigits(add + val(max));
    for (let k = 0; k < 25; k++) {
      const rooms = Array.from(
        { length: 3 },
        (_, i) =>
          `room id=r${i} at (${lit(9000)},${lit(9000)}) size ${lit(3000, 1000)}x${lit(3000, 1000)} label "R${i}"`,
      );
      const src = `plan "G${k}" {\n units mm\n ${rooms.join("\n ")}\n let t = ${lit(100)}\n}\n`;
      const once = format(src);
      expect(format(once), src).toBe(once);
      expect(surface(once), src).toEqual(surface(src));
    }
  });
});

describe("repair retains existing literals (RM9.770)", () => {
  it("moves the bed without disabling the room or accepting a rounded read-back", () => {
    const src =
      'plan "P" { wall w thickness 200 { (0,0) (3000,0) } furniture bed at (500,0) if 0.0004 > 0 { room at (4000,0) size 3000x3000 } }';
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.unresolved).toEqual([]);
    expect(r.source).toContain("at (500,100)");
    expect(r.source).toContain("if 0.0004 > 0");
    expect(compile(r.source).errors).toEqual([]);
    expect(describePlan(r.source).rooms).toEqual(describePlan(src).rooms);
    expect(readsBack(parse(src).plan!, src.replace("0.0004", "0"), true)).toBe(false);
  });

  it("repair keeps the 3 dp printer for the values it computes", () => {
    // The new position rounds at the point of computation. The binding keeps all its digits.
    const src = `plan "P" {
  units mm
  wall id=w exterior thickness 100.0008 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "R"
  furniture id=f bed at (-200,1000) size 1600x2000
  let k = 1.0005
}
`;
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(r.source).toContain("let k = 1.0005");
    expect(r.source).toContain("thickness 100.0008");
    expect(r.source).toContain("bed at (50,950)");
    format(src);
    expect(repair(src).source).toBe(r.source);
  });
});

describe("keep boundaries after settings move to the header (RM9.632)", () => {
  const room = "room id=r at (0,0) size 2000x3000";
  const roundTrip = (...lines: string[]) => {
    const src = ['plan "P" {', ...lines, "}"].join("\n");
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    // A refused second pass would also return the same text.
    expect(formatChecked(once.formatted)).toEqual(once);
    const before = compile(src);
    expect(before.svg, src).not.toBe("");
    expect(compile(once.formatted).svg).toBe(before.svg);
    const after = describePlan(once.formatted);
    expect(after.keeps).toEqual(describePlan(src).keeps);
    return { text: once.formatted, after };
  };

  it.each(["north up", ""])("ends the target list before a route with separator '%s'", (separator) => {
    const { after } = roundTrip(
      "axes { x at 0 }",
      room,
      "keep align r.left axis 1",
      separator,
      "route ped (0,0) (0,2000)",
    );
    expect(after.keeps).toMatchObject([{ targets: ["r.left", "axis 1"], holds: true, residual_mm: 0 }]);
    expect(after.routes).toMatchObject([{ kind: "ped", length_mm: 2000 }]);
  });

  it("recognizes a named route and a route whose first point has nested parentheses", () => {
    const { after } = roundTrip(
      "axes { x at 0 }",
      room,
      "keep align r.left axis 1",
      "route id=walk ped (0,0) (0,2000)",
      "keep align r.left axis 1",
      "route fire ((1 + 1),0) (2,3000)",
    );
    expect(after.routes).toMatchObject([
      { id: "walk", length_mm: 2000 },
      { kind: "fire", length_mm: 3000 },
    ]);
  });

  it.each(["", " ped", "\nped(1, 2)", "\nid = 2"])("keeps route as a real target before '%s'", (suffix) => {
    const { after } = roundTrip(
      "let id = 1",
      "component ped(a,b) {}",
      room,
      "room id=route at (2000,0) size 2000x3000",
      "room id=ped at (4000,0) size 2000x3000",
      `keep equal width r route${suffix}`,
    );
    expect(after.keeps?.[0]?.targets).toEqual(suffix === " ped" ? ["r", "route", "ped"] : ["r", "route"]);
    expect(after.routes).toBeUndefined();
  });

  it("stops at sheet text after north moves", () => {
    const { text, after } = roundTrip(
      "axes { x at 0 }",
      room,
      "keep align r.left axis 1",
      "north up",
      'sheet text { total "SUMME" }',
    );
    expect(text).toContain("axis 1\n  sheet text {");
    expect(after.keeps).toMatchObject([{ targets: ["r.left", "axis 1"] }]);
  });

  it("stops a stacked level list at datum level", () => {
    const { text, after } = roundTrip(
      "height 3000",
      `level 1 { ${room} }`,
      `level 2 { ${room} }`,
      "keep stacked r on levels 1 2",
      "datum level 1",
    );
    expect(text).toContain("datum level 1\n\n  level 1");
    expect(after.keeps).toMatchObject([{ keep: "stacked r on levels 1 2", holds: true }]);
  });

  it("recognizes show route only with a kind", () => {
    const { text, after } = roundTrip(
      room,
      "room id=b at (0,3000) size 2000x3000",
      "keep align r.left b.left",
      "show route ped",
    );
    expect(text).toContain("show route ped\n\n  room");
    expect(after.keeps).toMatchObject([{ targets: ["r.left", "b.left"] }]);
    const targets = roundTrip(
      room,
      "room id=show at (2000,0) size 2000x3000",
      "room id=route at (4000,0) size 2000x3000",
      "keep equal width r show route",
    );
    expect(targets.after.keeps).toMatchObject([{ targets: ["r", "show", "route"] }]);
  });

  it("keeps a section after an align list", () => {
    const { text } = roundTrip(
      "axes { x at 0 }",
      room,
      "keep align r.left axis 1",
      "north up",
      "section A (0,0)->(0,2000) look east",
    );
    expect(text).toContain("axis 1\n  section A ");
  });

  it.each(["at (4200,1500) width (680) length (1180)", "id=sky at (4200,1500) width 680 length 1180"])(
    "keeps roof_window %s after an align list",
    (window) => {
      const { text } = roundTrip(
        "height 2600",
        "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }",
        "room id=r at (100,100) size 7800x4800",
        "roof overhang 600 ridge x pitch 26",
        "axes { x at 100 }",
        "keep align r.left axis 1",
        "north up",
        `roof_window ${window}`,
      );
      expect(text).toContain("axis 1\n  roof_window ");
    },
  );

  it.each(["id = 2\nfoo(1)\nwidth = 3", "at(1)\nwidth = 3", "at(1)\nwidth(2)"])(
    "keeps roof_window as a target before %s",
    (suffix) => {
      const { after } = roundTrip(
        "let id = 1",
        "let width = 1",
        "component foo(a) {}",
        "component at(a) {}",
        "component width(a) {}",
        room,
        "room id=roof_window at (2000,0) size 2000x3000",
        "keep equal width r roof_window",
        suffix,
      );
      expect(after.keeps).toMatchObject([{ targets: ["r", "roof_window"], holds: true }]);
    },
  );

  for (const name of ["hard", "soft", "advisory"]) {
    it(`writes hard before a call to ${name}`, () => {
      const { text, after } = roundTrip(
        `component ${name}() {}`,
        room,
        "keep fixed r.left at 0",
        "north up",
        `${name}()`,
      );
      expect(text).toContain(`keep fixed r.left at 0 hard\n  ${name}()`);
      expect(after.keeps).toMatchObject([{ grade: "hard", holds: true }]);
    });

    it(`writes the site default before an assignment to ${name}`, () => {
      const { text, after } = roundTrip(
        `let ${name} = 1`,
        "site { street south boundary (0,0) (10000,0) (10000,10000) (0,10000) }",
        "wall exterior thickness 200 { (2000,2000) (4000,2000) (4000,4000) (2000,4000) close }",
        "keep site coverage max 50%",
        "north up",
        `${name} = 2`,
      );
      expect(text).toContain(`keep site coverage max 50% advisory\n  ${name} = 2`);
      expect(after.keeps).toMatchObject([{ grade: "advisory", holds: true }]);
    });
  }

  it("leaves explicit grades and ordinary neighbors alone", () => {
    const { text } = roundTrip(
      "component hard() {}",
      "component other() {}",
      room,
      "keep fixed r.left at 0 soft",
      "hard()",
      "keep fixed r.top at 0",
      "north up",
      "other()",
    );
    expect(text).toContain("keep fixed r.left at 0 soft\n  hard()\n  keep fixed r.top at 0\n  other()");
  });
});

describe("repair verifies the edited tree before accepting its print (RM9.632)", () => {
  const box = [
    "wall id=w exterior thickness 100 { (0,0) (5000,0) (5000,5000) (0,5000) close }",
    "room id=r at (0,0) size 5000x5000",
    "furniture id=f bed at (-200,1000) size 1500x2000",
  ];
  it("moves the bed but retains the independent column call and both CRLF settings", () => {
    const src = [
      'plan "P" {',
      "component rotate(a) {column at (3000,3000) size 200x200}",
      ...box,
      "north up",
      "grid 50",
      "rotate(90)",
      "}",
    ].join("\r\n");
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(once.formatted).not.toContain("\r");
    expect(formatChecked(once.formatted)).toEqual(once);
    expect(compile(src).svg).not.toBe("");
    expect(compile(once.formatted).svg).toBe(compile(src).svg);
    const fixed = repair(src);
    expect(fixed.changed).toBe(true);
    expect(fixed.unresolved).toEqual([]);
    expect(fixed.changes).toMatchObject([{ id: "f", kind: "moved", to: { x: 50, y: 1000 } }]);
    expect(fixed.source).toBe(src.replace("(-200,1000)", "(50,1000)"));
    const expected = compile(src.replace("(-200,1000)", "(50,1000)"));
    expect(expected.svg).not.toBe("");
    expect(compile(fixed.source).svg).toBe(expected.svg);
    expect(repair(fixed.source).changed).toBe(false);
  });

  it("preserves the keep targets even when a full reprint would change them", () => {
    const src = [
      'plan "P" {',
      ...box,
      ...["b", "show", "route", "ped"].map((id, i) => `room id=${id} at (${(i + 1) * 5000},0) size 5000x5000`),
      "keep equal width r b show",
      "route ped",
      "}",
    ].join("\n");
    expect(compile(src).errors).toEqual([]);
    expect(formatChecked(src)).toMatchObject({ parsed: false, refusal: "readback", formatted: src });
    const fixed = repair(src);
    expect(fixed).toMatchObject({
      changed: true,
      source: src.replace("(-200,1000)", "(50,1000)"),
      changes: [{ id: "f", to: { x: 50, y: 1000 } }],
      unresolved: [],
    });
    expect(describePlan(fixed.source).keeps).toMatchObject([{ targets: ["r", "b", "show", "route", "ped"] }]);
  });
});

/** RM9.774. Locate the token before each marker independently of the printer's statement spans.
 * Existing exceptions put comments inside an `expect … reason` prefix above it, comments between
 * positions in an `axes` row above the row, and standalone comments between clauses of a statement
 * such as `room` after the statement. */
function commentOwners(source: string): string[] {
  const { comments, tokens } = lex(source);
  return comments.map((c) => {
    const token = tokens.filter((t) => t.end <= c.span.start).at(-1);
    return `${c.text.trimEnd()} after ${token?.type} ${token?.value}`;
  });
}

it("keeps comments inside the expression they follow, even between two bindings on one line", () => {
  for (const body of [
    "let a=1 let b=2 + # B\n3",
    "let a=1 let b=2 + # B\n3 * # factor\n4 # done\nlet c=5",
    "for i in 0..2 { let a=1 let b=(2 +\n# inside\n3) }",
    "let a=1 room at (0,0)\n# size\nsize 3000 + # extra\n10 x 2000",
    "let a=1 room at (1 +\n# x\n2,0) size 2000x3000",
    "let a=1 if 1 + # condition\n1 > 0 { let x=0 }",
    "let a=1 wall w thickness 90 + # extra\n10 { (0,0) (3000,0) }",
    "let a=1 wall w thickness 100 { (0,0) (3000 +\n# tip\n10,0) }",
    "let a=1 wall w thickness 100 { (0,0) (3000 + # tip\n10,0) }",
  ]) {
    const src = 'plan "P" { ' + body + "\n}";
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(once.formatted).toContain("let a = 1\n");
    expect(commentOwners(once.formatted), src).toEqual(commentOwners(src));
    expect(formatChecked(once.formatted)).toEqual(once);
  }
});

it("keeps a trailing comment on each kind of setting, including those without AST spans", () => {
  for (const setting of [
    "north up",
    "north hidden",
    "units mm",
    "grid 0",
    "paper A4",
    "scale 1:100",
    "scale hidden",
    "height 3000 clear 2500",
    "datum level 0",
    "site { street south }",
    "dims auto",
    "schedule rooms net",
    "schedule openings sizes",
    "schedule outdoor",
    "schedule fixtures",
    "legend all",
    "show route ped",
    "title hidden",
    'notes "一" "二"',
    'accTitle "标题"',
    'accDescr "描述"',
    'theme from "#123456"',
    "theme blueprint",
    'theme { font: "sans" }',
    'style wall { stroke: "#123456" }',
    'grid 10 north up # first\nnotes "last"',
    "height 2500 + # extra\n500",
  ]) {
    const tail = setting.startsWith("datum") ? "level 0 {}" : "";
    const src = 'plan "P" { let a=1 ' + setting + " # N\n" + tail + "}";
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(commentOwners(once.formatted), src).toEqual(commentOwners(src));
    expect(once.formatted).toContain("let a = 1\n");
    expect(formatChecked(once.formatted), src).toEqual(once);
  }
  expect(format('plan "P" { let a=1 north up # N\n}')).toContain("north up  # N\n");
  expect(format('plan "P" { let a=1 north up }')).toContain("north up\n\n  let a = 1");
});

it("keeps a file footer outside the closing brace, with its own line breaks", () => {
  for (const eol of ["\n", "\r\n", "\r"]) {
    for (const [footer, suffix] of [
      [" # end", "}  # end\n"],
      ["\n# second\n# } third", "}\n# second\n# } third\n"],
      [" # end\n\n\n# last\n# 尾", "}  # end\n\n# last\n# 尾\n"],
    ] as const) {
      const src = ('plan "P" {}' + footer + "\n").replaceAll("\n", eol);
      const once = formatChecked(src, { preserveLineEndings: true });
      expect(once.parsed).toBe(true);
      expect(once.formatted.endsWith(suffix.replaceAll("\n", eol)), src).toBe(true);
      expect(commentOwners(once.formatted)).toEqual(commentOwners(src));
      expect(formatChecked(once.formatted, { preserveLineEndings: true })).toEqual(once);
    }
  }
  const src = 'plan "P" { level 0 { # inside\n} # level\n} # file';
  expect(format(src)).toContain("    # inside\n  }  # level\n}  # file\n");
});

it("keeps one blank line between wall points with or without a comment", () => {
  for (const eol of ["\n", "\r\n", "\r"]) {
    for (const suffix of ["", " # corner"]) {
      const src = ('plan "P" { wall w thickness 100 { (0,0)' + suffix + "\n \n\t\n(3000,0) } }").replaceAll("\n", eol);
      const once = formatChecked(src);
      expect(once.parsed).toBe(true);
      expect(once.formatted).toContain("(0, 0)" + (suffix ? "  # corner" : "") + "\n\n    (3000, 0)");
      expect(formatChecked(once.formatted)).toEqual(once);
    }
  }
  const points = "(0,0)\n\narc (3000,0) radius 2000 cw\n\n(3000,3000)\n\nclose";
  const wall = (s: string) => format('plan "P" { wall w thickness 100 { ' + s + " } }");
  expect(wall(points)).toContain("(0, 0)\n\n    arc (3000, 0) radius 2000 cw\n\n    (3000, 3000)\n\n    close");
  expect(wall("\n\n(0,0)\n(3000,0)")).toContain("{ (0, 0) (3000, 0) }");
});

function codesOf(src: string) {
  return describePlan(src)
    .diagnostics.map((d) => d.code)
    .sort();
}

it("retains the written settings behind each parser warning, including duplicates across statements", () => {
  for (const [settings, warning] of [
    ["north up north down", "W_SETTING_REPEATED"],
    ["grid 10 grid 20 grid 30", "W_SETTING_REPEATED"],
    ['theme { foo: "x" }', "W_UNKNOWN_THEME_KEY"],
    ['style wall { strok: "x" }', "W_UNKNOWN_STYLE_KEY"],
    ['title { project "A" project "B" }', "W_SETTING_REPEATED"],
    ['accTitle "中文" accTitle ""', "W_DUP_ACC_METADATA"],
    ['theme { foo: "x" foo: "y" font: "abc" }', "W_UNKNOWN_THEME_KEY"],
  ] as const) {
    const src = 'plan "P" { ' + settings + " }";
    const once = formatChecked(src);
    expect(codesOf(src), src).toContain(warning);
    expect(once.parsed, src).toBe(true);
    expect(once.formatted).toContain(settings);
    expect(codesOf(once.formatted)).toEqual(codesOf(src));
    expect(formatChecked(once.formatted)).toEqual(once);
  }

  const src = 'plan "P" { north up let a=1 north down let b=2 north right }';
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toContain("north up\n  let a = 1\n  north down\n  let b = 2\n  north right");
  expect(codesOf(once.formatted)).toEqual(["W_EMPTY_PLAN", "W_SETTING_REPEATED", "W_SETTING_REPEATED"]);
  expect(formatChecked(once.formatted)).toEqual(once);
});

it("preserves settings beyond the parser warning limit", () => {
  const setting = 'theme { foo: "x" }';
  const src = 'plan "P" { ' + "let true=1 ".repeat(510) + setting + " }";
  expect(parse(src).diagnostics.at(-1)?.code).toBe("W_DIAGNOSTIC_LIMIT");
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted.includes(setting)).toBe(true);
  expect(formatChecked(once.formatted)).toEqual(once);
});

it("preserves comment owners and diagnostic multiplicity on seeded combinations of settings and gaps", () => {
  const random = lcg(0x3700abcd);
  const seen = new Set<string | undefined>();
  const openings = new Set<string>();
  for (let i = 0; i < 96; i++) {
    const pick = (choices: string[]) => choices[Math.floor(random() * choices.length)]!;
    const gap = (label: string) =>
      pick([
        " ",
        "\n\n",
        " # " + label + "\n",
        " # " + label + "\n\n\n",
        "\n# " + label + "\n",
        "\n\n# " + label + "\n\n",
      ]);
    const n = 100 + Math.floor(random() * 900);
    const settings = [
      "north " + pick(["up", "right", "down"]),
      pick(["grid 50", "north left", "north up north down"]),
      "theme { " + pick(["font", "foont", "foo"]) + ': "中文" }',
      "style wall { " + pick(["stroke", "strok"]) + ': "#123456" }',
    ];
    // Standalone comments and comments following an opening brace also
    // exercise the nested block printers. The separate RM9.525 test covers
    // the else separator, whose comments deliberately lead the second body.
    const opening = (label: string) => pick([" ", " # " + label + "\n", "\n# " + label + "\n\n"]);
    const nested =
      pick(["if true", "while false", "for k in 0..2"]) +
      pick([" ", " # condition\n"]) +
      "{" +
      opening("nested") +
      "let z=" +
      n +
      "\n# done\n}";
    const body = [
      "let a=" + n,
      "let b=a +" + gap("sum") + n,
      "for j in 0..1 {" + opening("loop") + nested + " }",
      "wall w thickness 100 { (0,0)" + gap("point") + "(3000,0) }",
    ];
    // Keep the interleaved plans and add opening runs in canonical order,
    // with and without explicit units and with a multi-row notes statement.
    const headerFirst = i >= 64;
    const lines = headerFirst
      ? [
          ...(i % 2 ? ["units mm"] : []),
          "grid 50",
          settings[0]!,
          'notes "A" "B"',
          'accTitle "T"',
          ...settings.slice(2),
          ...body,
        ]
      : [
          body[0]!,
          settings.splice(Math.floor(random() * settings.length), 1)[0]!,
          body[1]!,
          ...settings,
          ...body.slice(2),
        ];
    openings.add(lines[0]!.split(" ")[0]!);
    const header = 'plan "P" {' + pick([" ", " # plan\n"]);
    const gaps = lines.map((_, j) => gap(String(j)));
    const footer = "}" + gap("file");
    const src = header + lines.map((line, j) => line + gaps[j]).join("") + footer;
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(formatChecked(once.formatted), src).toEqual(once);
    const before = codesOf(src);
    // The opening runs already have canonical order. The readback retry
    // for repeated or unknown settings also preserves the original order.
    let expected = src;
    if (
      !headerFirst &&
      !before.some(
        (code) => code === "W_SETTING_REPEATED" || code === "W_UNKNOWN_THEME_KEY" || code === "W_UNKNOWN_STYLE_KEY",
      )
    ) {
      // Move just the generated setting and its attached comments. A
      // detached comment stays in its original gap between body statements.
      const pieces = lines.slice();
      const top = ["grid", "north", "theme", "style"].map((word) => {
        const j = lines.findIndex((line) => line.startsWith(word + " "));
        expect(j, src).toBeGreaterThan(0);
        const leading = gaps[j - 1]!.startsWith("\n#") ? gaps.splice(j - 1, 1, " ")[0]! : "";
        const trailing = gaps[j]!.startsWith(" #") ? gaps.splice(j, 1, " ")[0]! : "";
        pieces[j] = "";
        return leading + lines[j] + trailing;
      });
      expected = header + "units mm\n" + top.join("\n") + "\n" + pieces.map((s, j) => s + gaps[j]).join("") + footer;
    }
    expect(commentOwners(once.formatted), src).toEqual(commentOwners(expected));
    expect(commentOwners(expected), src).toHaveLength(commentOwners(src).length);
    expect(codesOf(once.formatted), src).toEqual(before);
    for (const code of before) seen.add(code);
  }
  expect(openings).toEqual(new Set(["let", "units", "grid"]));
  for (const code of ["W_SETTING_REPEATED", "W_UNKNOWN_THEME_KEY", "W_UNKNOWN_STYLE_KEY"])
    expect(seen.has(code)).toBe(true);
});

it("normalizes all CRs at the end of a comment inside retained text", () => {
  for (const eol of ["\r\r\n", "\r\r\r\n", "\r \r\n"]) {
    const src = 'plan "P" { let b=2 + # B' + eol + "3 }";
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(once.formatted).toContain("+ # B\n");
    expect(formatChecked(once.formatted)).toEqual(once);
    const kept = formatChecked(src, { preserveLineEndings: true });
    expect(kept.formatted).toContain("+ # B\r\n");
    expect(formatChecked(kept.formatted, { preserveLineEndings: true })).toEqual(kept);
  }
});

it("keeps one gap between strip rooms with or without a comment", () => {
  for (const eol of ["\n", "\r\n", "\r"]) {
    for (const suffix of ["", " # divider"]) {
      const src = [
        'plan "P" { strip right at (0,0) gap 100 height 3000 {',
        "room id=a size 3000" + suffix,
        "  ",
        "",
        "room id=b size 2000 } }",
      ].join(eol);
      const once = formatChecked(src);
      expect(once.parsed).toBe(true);
      expect(once.formatted).toContain("size 3000" + (suffix ? "  # divider" : "") + "\n\n    room id=b size 2000");
      expect(formatChecked(once.formatted)).toEqual(once);
    }
  }
});

it("retains just the commented level header and formats the rooms below it", () => {
  const src = 'plan "P" { level 1 height 2700 + # slab\n    300 {room at (0,0) size 3000x2000} }';
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe(
    'plan "P" {\n  units mm\n\n  level 1 height 2700 + # slab\n  300 {\n    room at (0, 0) size 3000x2000\n  }\n}\n',
  );
  expect(formatChecked(once.formatted)).toEqual(once);
});

it("keeps opening and header comments on their own side of the brace", () => {
  for (const [header, item] of [
    ['level 1 "Ground"', "let x=2"],
    ["for i in 0..2", "let x=2"],
    ["while false", "let x=2"],
    ["if true", "let x=2"],
    ["zone west", "room at (0,0) size 3000x2000"],
    ["component Hall()", "let x=2"],
    ["strip right at (0,0) gap 100 height 3000", "room id=a size 3000"],
    ["stair id=s dir up width 1000", "flight at (0,0) size 1000x1540"],
    ["wall w thickness 100", "(0,0) (3000,0)"],
  ] as const) {
    const src = 'plan "P" { ' + header + " # existing\n{ # open\n" + item + " } }";
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(commentOwners(once.formatted), src).toEqual(commentOwners(src));
    expect(once.formatted, src).toContain(header + " # existing\n  {");
    expect(formatChecked(once.formatted), src).toEqual(once);
  }
  const src = 'plan "P" { # N\ngrid 50 let a=1 }';
  expect(format(src)).toBe('plan "P" {  # N\n  units mm\n  grid 50\n\n  let a = 1\n}\n');
});

it.each(["    ", "\t", ""])("formats every setting around a comment with input indent %j", (indent) => {
  const src = [
    'plan "P" {',
    ...["units   mm", "# half metres", "grid   50", "north   up", "room at (0,0) size 3000x2000"].map(
      (line) => indent + line,
    ),
    "}",
  ].join("\n");
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe(
    'plan "P" {\n  units mm\n  # half metres\n  grid 50\n  north up\n\n  room at (0, 0) size 3000x2000\n}\n',
  );
  expect(formatChecked(once.formatted)).toEqual(once);
});

it("orders and prints settings around a single retained setting", () => {
  const src =
    'plan "P" { let a=1 north    up # N\nheight   2700 + # slab\n\t   300 grid  50 # G\nsite {street south} # S\n}';
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe(
    'plan "P" {\n  units mm\n  grid 50  # G\n  height   2700 + # slab\n  300\n  north up  # N\n  site {\n    street south\n    hemisphere north\n  }  # S\n\n  let a = 1\n}\n',
  );
  expect(formatChecked(once.formatted)).toEqual(once);
});

it("moves an adjacent note with its setting and leaves detached notes in place", () => {
  const room = "room at (0,0) size 3000x2000";
  const main = "\n\n  let a = 1\n";
  const site = "  site {\n    street south\n    hemisphere north\n  }";
  const header = 'plan "P" {\n  units mm\n';
  for (const [prefix, expected] of [
    ["# street is south\n", header + "  # street is south\n" + site + main],
    ["# file note\n\n", header + site + main + "  # file note\n\n"],
    ["# file note\n\n# site\n# facing\n", header + "  # site\n  # facing\n" + site + main + "  # file note\n\n"],
  ] as const) {
    const src = 'plan "P" { let a=1\n' + prefix + "site { street south }\n" + room + " }";
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(once.formatted, src).toBe(expected + "  room at (0, 0) size 3000x2000\n}\n");
    expect(formatChecked(once.formatted), src).toEqual(once);
  }
});

it("leaves a detached note between header rows", () => {
  const src = 'plan "P" {\n  units mm\n  # file note\n\n  grid 50\n  north up\n\n  let a = 1\n}\n';
  expect(formatChecked(src)).toMatchObject({ parsed: true, formatted: src });
});

it("keeps a file note when its following default setting prints no row", () => {
  for (const setting of ["grid 0", "theme {}"]) {
    for (const body of ["", "let a=1"]) {
      const src = 'plan "P" { units mm\n# file note\n\n' + setting + "\n" + body + " }";
      const once = formatChecked(src);
      expect(once.parsed, src).toBe(true);
      expect(commentOwners(once.formatted), src).toEqual(commentOwners(src));
      expect(formatChecked(once.formatted), src).toEqual(once);
    }
  }
});

it("coalesces the gaps on both sides of an omitted setting", () => {
  const src = 'plan "P" { units mm\n# first\n\ngrid 0\n\n# second\n\nnorth up }';
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe('plan "P" {\n  units mm\n  # first\n\n  # second\n\n  north up\n}\n');
  expect(formatChecked(once.formatted)).toEqual(once);
});

describe.each(["    ", "\t", ""])("reindenting retained settings with input indent %j", (pad) => {
  const check = (lines: string[], expected: string) => {
    const src = ['plan "P" {', ...lines.map((line) => pad + line), "}"].join("\n");
    const once = formatChecked(src);
    expect(once.parsed, src).toBe(true);
    expect(once.formatted, src).toBe(expected);
    expect(formatChecked(once.formatted), src).toEqual(once);
  };

  it("indents the fields of a commented site", () => {
    check(
      ["site {", "street south  # road", "hemisphere north", "}"],
      'plan "P" {\n  units mm\n  site {\n    street south  # road\n    hemisphere north\n  }\n}\n',
    );
  });

  it("indents a commented theme without counting braces in strings or comments", () => {
    check(
      ["theme {", 'font: "sans{"  # {{', "# }", "}"],
      'plan "P" {\n  units mm\n\n  theme {\n    font: "sans{"  # {{\n    # }\n  }\n}\n',
    );
  });

  it("indents an unknown theme key on the in-place retry", () => {
    check(["theme {", 'foo: "x"', "}"], 'plan "P" {\n  theme {\n    foo: "x"\n  }\n}\n');
  });
});

it("indents nested terrain and a style on a repeated-setting retry", () => {
  const src =
    'plan "P" {\nnorth up\nsite {\nterrain {\ntri (0,0,0) (1000,0,0) (0,1000,0)  # tile\n}\n}\nstyle wall {\nstroke: "#123456"  # ink\n}\nnorth down\n}';
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe(
    'plan "P" {\n  north up\n  site {\n    terrain {\n      tri (0,0,0) (1000,0,0) (0,1000,0)  # tile\n    }\n  }\n  style wall {\n    stroke: "#123456"  # ink\n  }\n  north down\n}\n',
  );
  expect(formatChecked(once.formatted)).toEqual(once);
});

it.each([
  [
    'plan "P" {\ngrid 50\n\n# drafting\n\nnorth up\n}',
    'plan "P" {\n  units mm\n  grid 50\n\n  # drafting\n\n  north up\n}\n',
  ],
  [
    'plan "P" {\nunits mm\nnotes "A" "B"\n# legal\n\naccTitle "T"\n}',
    'plan "P" {\n  units mm\n  notes "A"\n  notes "B"\n  # legal\n\n  accTitle "T"\n}\n',
  ],
  [
    'plan "P" {\nunits mm\nnotes "A" "B"\n# legal\naccTitle "T"\n}',
    'plan "P" {\n  units mm\n  notes "A"\n  notes "B"\n  # legal\n  accTitle "T"\n}\n',
  ],
  [
    'plan "P" {\n# file\n\ngrid 50\n# drafting\n\nnotes "A" "B"\n# legal\n\naccTitle "T"\n}',
    'plan "P" {\n  # file\n\n  units mm\n  grid 50\n  # drafting\n\n  notes "A"\n  notes "B"\n  # legal\n\n  accTitle "T"\n}\n',
  ],
  [
    'plan "P" {\nnotes "A" "B" # both\n# legal\n\naccTitle "T"\n}',
    'plan "P" {\n  units mm\n  notes "A"\n  notes "B"  # both\n  # legal\n\n  accTitle "T"\n}\n',
  ],
])("counts printed header rows around file notes in %j", (src, expected) => {
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toBe(expected);
  expect(formatChecked(once.formatted)).toEqual(once);
});
