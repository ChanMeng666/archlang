/** expressions; Value coercions (errors-as-data, never thrown); expression grammar (T2.2). */

import { resolve } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, diagnosticToJson, ERROR_CATALOG } from "../src/index.js";
import { parse } from "../src/parser.js";
import {
  asNum,
  asStr,
  evalExpr,
  numberSpelling,
  POISON,
  parseExpr,
  typeName,
  withStepMeter,
  type Env,
  type ExprTokens,
  type Value,
} from "../src/expr.js";
import { lex } from "../src/lexer.js";
import { DIM_COUNT } from "../src/dimension.js";
import type { Diagnostic } from "../src/diagnostics.js";

/** Build an ExprTokens stream over a source fragment (for grammar unit tests). */
function tokens(src: string): ExprTokens {
  const { tokens: toks } = lex(src);
  let pos = 0;
  const at = (o = 0) => toks[Math.min(pos + o, toks.length - 1)]!;
  return {
    peek: (o = 0) => at(o),
    next: () => toks[Math.min(pos++, toks.length - 1)]!,
    fail: (msg) => {
      throw new Error(msg);
    },
  };
}

/** Parse + evaluate an expression fragment, returning its Value and diagnostics. */
function ev(src: string, env: Env = new Map()): { value: Value; diags: Diagnostic[] } {
  const e = parseExpr(tokens(src));
  const diags: Diagnostic[] = [];
  const value = evalExpr(e, env, (d) => diags.push(d));
  return { value, diags };
}

/** Resolve a single-room plan and return its IR room. */
function room(body: string): { at: { x: number; y: number }; size: { w: number; h: number } } {
  const { plan } = parse(`plan "E" { ${body} }`);
  const { ir } = resolve(plan!);
  return ir.elements.find((e) => e.kind === "room") as never;
}

describe("expressions", () => {
  it("compiles the DoD example with parenthesised arithmetic in a size", () => {
    const { svg, errors } = compile(`plan "E" { room id=r at (0,0) size (3000) x (3000-500) label "R" }`, {
      noCache: true,
    });
    expect(errors).toEqual([]);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(room(`room id=r at (0,0) size (3000) x (3000-500) label "R"`).size).toEqual({ w: 3000, h: 2500 });
  });

  it("honours operator precedence (* before +)", () => {
    expect(room(`room id=r at (2+3*4, 0) size 100x100`).at.x).toBe(14);
  });

  it("honours parentheses over precedence", () => {
    expect(room(`room id=r at ((2+3)*4, 0) size 100x100`).at.x).toBe(20);
  });

  it("supports unary minus and division", () => {
    expect(room(`room id=r at (-100, 6000/2) size 100x100`).at).toEqual({ x: -100, y: 3000 });
  });

  it("accepts the `<expr> x <expr>` size form", () => {
    expect(room(`room id=r at (0,0) size (1000+500) x (2000)`).size).toEqual({ w: 1500, h: 2000 });
  });

  it("reports division by zero and aborts rendering", () => {
    const { svg, diagnostics } = compile(`plan "E" { room id=r at (0,0) size (10/0) x 1000 }`, { noCache: true });
    expect(svg).toBe("");
    expect(diagnostics.some((d) => d.code === "E_DIV_ZERO")).toBe(true);
  });

  it("preserves numberSpelling without changing the public number node", () => {
    const e = parseExpr(tokens("4.00m"));
    expect(numberSpelling(e)).toBe("4.00m");
    expect(e).toStrictEqual({ t: "num", value: 4000, unit: true });
    expect(numberSpelling(parseExpr(tokens("4000")))).toBeUndefined();
  });

  it.each(["4.00mx3000.0", "4.00m x 3000.0"])("keeps the spelling and unit of each side of %s", (size) => {
    const { plan, diagnostics } = parse(`plan "E" { room at (0,0) size ${size} }`);
    expect(diagnostics).toEqual([]);
    const stmt = plan!.body[0]!;
    if (stmt.kind !== "room" || !stmt.size) throw new Error("Expected a sized room");
    const { w, h } = stmt.size;
    expect([numberSpelling(w), numberSpelling(h)]).toEqual(["4.00m", "3000.0"]);
    expect(w).toStrictEqual({ t: "num", value: 4000, unit: true });
    expect(h).toStrictEqual({ t: "num", value: 3000 });
  });

  it("still accepts the literal WxH dimension form (back-compat)", () => {
    expect(room(`room id=r at (0,0) size 4000x3000`).size).toEqual({ w: 4000, h: 3000 });
  });
});

describe("Value coercions (errors-as-data, never thrown)", () => {
  const collect = () => {
    const diags: Diagnostic[] = [];
    return { diags, onError: (d: Diagnostic) => diags.push(d) };
  };

  it("asNum diagnoses a non-number and yields a safe default", () => {
    const { diags, onError } = collect();
    const n = asNum({ t: "str", v: "x" }, onError);
    expect(n).toBe(0);
    expect(diags[0]?.code).toBe("E_TYPE");
    expect(diags[0]?.message).toContain("number");
  });

  it("evalExpr reports a type mismatch using a string binding in arithmetic", () => {
    const env: Env = new Map<string, Value>([["s", { t: "str", v: "hi" }]]);
    const { diags, onError } = collect();
    // s + 1 — string used where a number is needed.
    const out = evalExpr({ t: "bin", op: "+", l: { t: "ref", name: "s" }, r: { t: "num", value: 1 } }, env, onError);
    // The mismatch is diagnosed once and the sum is the error value (AF3), not a guessed 0 + 1.
    expect(out).toBe(POISON);
    expect(diags.some((d) => d.code === "E_TYPE")).toBe(true);
  });

  it("asStr stringifies every Value deterministically", () => {
    expect(asStr({ t: "num", v: 12.5 })).toBe("12.5");
    expect(asStr({ t: "num", v: 3 })).toBe("3");
    expect(asStr({ t: "bool", v: true })).toBe("true");
    expect(asStr({ t: "str", v: "Bed" })).toBe("Bed");
    expect(
      asStr({
        t: "arr",
        v: [
          { t: "num", v: 1 },
          { t: "str", v: "a" },
        ],
      }),
    ).toBe("[1, a]");
  });

  it("typeName names each Value kind", () => {
    expect(typeName({ t: "num", v: 0 })).toBe("number");
    expect(typeName({ t: "bool", v: false })).toBe("boolean");
    expect(typeName({ t: "str", v: "" })).toBe("string");
    expect(typeName({ t: "arr", v: [] })).toBe("array");
  });
});

describe("expression grammar (T2.2)", () => {
  it("boolean literals", () => {
    expect(ev("true").value).toEqual({ t: "bool", v: true });
    expect(ev("false").value).toEqual({ t: "bool", v: false });
  });

  it("comparison operators yield booleans", () => {
    expect(ev("3 < 5").value).toEqual({ t: "bool", v: true });
    expect(ev("5 <= 5").value).toEqual({ t: "bool", v: true });
    expect(ev("3 > 5").value).toEqual({ t: "bool", v: false });
    expect(ev("6 >= 7").value).toEqual({ t: "bool", v: false });
  });

  it("equality works within and across types", () => {
    expect(ev("2 == 2").value).toEqual({ t: "bool", v: true });
    expect(ev("2 != 3").value).toEqual({ t: "bool", v: true });
    expect(ev('"a" == "a"').value).toEqual({ t: "bool", v: true });
    expect(ev("1 == true").value).toEqual({ t: "bool", v: false }); // cross-type
    expect(ev("[1,2] == [1,2]").value).toEqual({ t: "bool", v: true }); // deep
  });

  it("logical operators short-circuit (no spurious errors)", () => {
    expect(ev("true && false").value).toEqual({ t: "bool", v: false });
    expect(ev("false || true").value).toEqual({ t: "bool", v: true });
    const r = ev("false && unknown"); // RHS never evaluated
    expect(r.value).toEqual({ t: "bool", v: false });
    expect(r.diags).toEqual([]);
  });

  it("honours precedence: arithmetic > comparison > && > ||", () => {
    expect(ev("2 + 3 * 4").value).toEqual({ t: "num", v: 14 });
    expect(ev("1 + 2 < 4").value).toEqual({ t: "bool", v: true }); // (1+2) < 4
    expect(ev("true || false && false").value).toEqual({ t: "bool", v: true }); // || lowest
    expect(ev("!(1 == 2)").value).toEqual({ t: "bool", v: true });
  });

  it("array literals", () => {
    expect(ev("[10, 20, 30]").value).toEqual({
      t: "arr",
      v: [
        { t: "num", v: 10 },
        { t: "num", v: 20 },
        { t: "num", v: 30 },
      ],
    });
  });

  it("ranges are half-open integer arrays", () => {
    // Each item says what it is proven to be (AF10 step 2): it counts, so it is a plain number or
    // that many millimetres (`d`, `src/dimension.ts`). The numbers are what they were.
    expect(ev("0..3").value).toEqual({
      t: "arr",
      v: [
        { t: "num", v: 0, d: DIM_COUNT },
        { t: "num", v: 1, d: DIM_COUNT },
        { t: "num", v: 2, d: DIM_COUNT },
      ],
    });
    expect(ev("3..0").value).toEqual({ t: "arr", v: [] });
  });

  it("refuses a unit step that repeats or jumps, at the whole range, without running a partial loop", () => {
    for (const range of [
      "9007199254740994..9007199254740996",
      "-9007199254740994..-9007199254740992",
      "9007199254740991..9007199254740994",
      "-9007199254740996..-9007199254740994",
    ]) {
      const src = `plan "P" { for i in ${range} { let x=1/0 } }`;
      const start = src.indexOf(range);
      expect(
        compile(src).diagnostics.filter((d) => d.severity === "error"),
        range,
      ).toMatchObject([{ code: "E_OUT_OF_RANGE", span: { start, end: start + range.length } }]);
    }
    const counts = (v: number) => ({ t: "num", v, d: DIM_COUNT });
    for (const lo of [0, 0.5, -(2 ** 53), 2 ** 53 - 2]) {
      const run = withStepMeter(0, () => ev(`${lo}..${lo + 2}`));
      expect(run).toMatchObject({
        used: 3 + Number(lo < 0) * 2 + 2, // range, endpoints, unary signs, two items
        value: { diags: [], value: { t: "arr", v: [counts(lo), counts(lo + 1)] } },
      });
    }
    expect(ev("9007199254740996..9007199254740994")).toEqual({ value: { t: "arr", v: [] }, diags: [] });
  });

  it("the range advice gives usable offsets for both missing rooms", () => {
    const range = "9007199254740994..9007199254740996";
    const src = `plan "P" { for i in ${range} { room at (i*1000,0) size 1mx1m } }`;
    const error = compile(src).diagnostics.find((d) => d.code === "E_OUT_OF_RANGE")!;
    const { fix } = diagnosticToJson(src, error);
    expect(ERROR_CATALOG.E_OUT_OF_RANGE!.message).toContain("coordinate");
    expect(fix).toMatch(/^For dimensions and coordinates,/);
    const offsets = fix?.match(/`(\d+\.\.\d+)`/)?.[1];
    expect(offsets).toBe("0..2");
    const fixed = src.replaceAll(range, offsets!);
    expect(compile(fixed).errors).toEqual([]);
    expect(describePlan(fixed).rooms.map((r) => r.bbox.x)).toEqual([0, 1000]);
  });

  it("keeps five iterations for 0.61..4.61 as on main", () => {
    const src = 'plan "P" { for i in 0.61..4.61 { column at (round(i*1000),0) size 100x100 } }';
    expect(compile(src).errors).toEqual([]);
    const columns = resolve(parse(src).plan!).ir.elements.filter((e) => e.kind === "column");
    expect(columns.map((c) => c.at.x)).toEqual([610, 1610, 2610, 3610, 4610]);
  });

  it("keeps every successive value in a fractional range across 2^52", () => {
    const result = ev("4503599627370495.5..4503599627370500");
    expect(result.diags).toEqual([]);
    expect(result.value).toEqual({
      t: "arr",
      v: [4503599627370495.5, 4503599627370496, 4503599627370497, 4503599627370498, 4503599627370499].map((v) => ({
        t: "num",
        v,
        d: DIM_COUNT,
      })),
    });
  });

  it("indexing, with bounds checking", () => {
    expect(ev("[10,20,30][1]").value).toEqual({ t: "num", v: 20 });
    const oob = ev("[1,2][5]");
    expect(oob.value).toEqual({ t: "num", v: 0 });
    expect(oob.diags.some((d) => d.code === "E_INDEX")).toBe(true);
  });

  it("if-else as an expression", () => {
    expect(ev("if 3 > 2 { 100 } else { 200 }").value).toEqual({ t: "num", v: 100 });
    expect(ev("if false { 1 } else { 2 }").value).toEqual({ t: "num", v: 2 });
  });

  it("string interpolation templates", () => {
    expect(ev('"plain"').value).toEqual({ t: "str", v: "plain" });
    expect(ev('"Bed {n}"', new Map([["n", { t: "num", v: 3 }]])).value).toEqual({ t: "str", v: "Bed 3" });
    expect(
      ev(
        '"sum {a + b}"',
        new Map([
          ["a", { t: "num", v: 2 }],
          ["b", { t: "num", v: 5 }],
        ]),
      ).value,
    ).toEqual({ t: "str", v: "sum 7" });
    expect(ev('"x \\{ y"').value).toEqual({ t: "str", v: "x { y" }); // escaped brace
  });

  it("type mismatch in arithmetic is a diagnostic, not a throw", () => {
    const r = ev('"a" + 1');
    expect(r.value).toBe(POISON); // the error value (AF3), not a guessed 0 + 1
    expect(r.diags.some((d) => d.code === "E_TYPE")).toBe(true);
  });

  it("the new grammar flows through resolve into coordinates", () => {
    const r = room(`room id=r at (if 1 < 2 { 600 } else { 0 }, [0, 300, 600][2]) size 100x100`);
    expect(r.at).toEqual({ x: 600, y: 600 });
  });
});
