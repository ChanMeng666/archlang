/**
 * `1e30` is one literal, refused (plan-soundness PS0.27, card RM1.5b).
 *
 * A digit run, `e` or `E`, an optional sign and digits used to lex as the number before the `e` and
 * a name after it, so `keep fixed a.left at 1e30` read the value 1 and then refused a stray
 * statement `e30`. It is now ONE token: `E_NUMBER_EXPONENT`, spanned on the whole literal, its value
 * 0 so the rest of the plan still reads.
 *
 * ## The byte-identity law
 *
 * The new branch of the lexer is taken exactly where a number's digits are followed by an exponent,
 * and it always reports. So a source that raises no `E_NUMBER_EXPONENT` lexed through the old path
 * at every number, token for token. The law below holds every `.arch` file in the repository to
 * that: none raises it. (Measured before the change as well: the lex of each of the 68 shipped
 * examples, tokens, errors and comments, has the same SHA-256 on `main` at `8fc0d42` and on this
 * branch.) The corpus-wide surface laws (`test/byte-identity-baseline.ts`) pin what those plans draw
 * and say.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { EXPONENT_MESSAGE, lexUnmemoised } from "../src/lexer.js";
import { walkFiles } from "./helpers/corpus.js";

const lexed = (src: string) => {
  const { tokens, errors } = lexUnmemoised(src);
  return {
    tokens: tokens.filter((t) => t.type !== "eof").map((t) => [t.type, t.value] as const),
    errors: errors.map((e) => [e.code, src.slice(e.span.start, e.span.end)] as const),
  };
};

describe("an exponent literal is one refused token", () => {
  it.each([
    ["1e30", "1e30"],
    ["2E-3", "2E-3"],
    ["1.5e+3", "1.5e+3"],
    [".5e2", ".5e2"],
    ["1e3mm", "1e3mm"],
    ["0e0", "0e0"],
  ])("`%s` is one number token and one E_NUMBER_EXPONENT over `%s`", (form, whole) => {
    const r = lexed(form);
    expect(r.tokens).toEqual([["number", whole]]);
    expect(r.errors).toEqual([["E_NUMBER_EXPONENT", whole]]);
    expect(lexUnmemoised(form).tokens[0]!.num).toBe(0);
    expect(lexUnmemoised(form).errors[0]!.message).toBe(EXPONENT_MESSAGE);
  });

  it("the three pinned forms: `at 1e30`, `size 1e3x2`, `let x = 2E-3`", () => {
    expect(lexed("at 1e30")).toEqual({
      tokens: [
        ["ident", "at"],
        ["number", "1e30"],
      ],
      errors: [["E_NUMBER_EXPONENT", "1e30"]],
    });
    // The dimension is still one token: its first component is the refused literal.
    expect(lexed("size 1e3x2")).toEqual({
      tokens: [
        ["ident", "size"],
        ["dimension", "1e3x2"],
      ],
      errors: [["E_NUMBER_EXPONENT", "1e3"]],
    });
    expect(lexed("size 2x1e3").errors).toEqual([["E_NUMBER_EXPONENT", "1e3"]]);
    const r = lexed("let x = 2E-3");
    expect(r.tokens.map(([t]) => t)).toEqual(["ident", "ident", "equals", "number"]);
    expect(r.errors).toEqual([["E_NUMBER_EXPONENT", "2E-3"]]);
  });

  it("compile() returns it as a catalogued diagnostic on the literal, once, and reads the rest", () => {
    const src = `plan "t" {\n  units mm\n  room id=r at (1e30,0) size 3000x3000 label "R"\n}\n`;
    const out = compile(src);
    expect(out.diagnostics.map((d) => [d.code, d.severity, src.slice(d.span!.start, d.span!.end)])).toEqual([
      ["E_NUMBER_EXPONENT", "error", "1e30"],
    ]);
    expect(out.diagnostics[0]!.message).toBe(EXPONENT_MESSAGE);
  });

  it("what is not an exponent lexes as before: `e` needs a digit after it", () => {
    // A number, then a name: no digit follows the `e`, or a sign with no digit after it.
    expect(lexed("90east")).toEqual({
      tokens: [
        ["number", "90"],
        ["ident", "east"],
      ],
      errors: [],
    });
    expect(lexed("3e").tokens).toEqual([
      ["number", "3"],
      ["ident", "e"],
    ]);
    expect(lexed("3e-x").tokens.map(([t]) => t)).toEqual(["number", "ident", "minus", "ident"]);
    // A name that only looks like one, a spaced `e`, a string and a comment are untouched.
    expect(lexed("e3 + 1").errors).toEqual([]);
    expect(lexed("1 e3").tokens).toEqual([
      ["number", "1"],
      ["ident", "e3"],
    ]);
    expect(lexed(`"#1e2127"`).errors).toEqual([]);
    expect(lexed("1 # 2e3").errors).toEqual([]);
    // The unit and imperial suffixes keep their forms.
    expect(lexed("3m 2cm 12ft6in 3mx4").errors).toEqual([]);
  });
});

describe("the byte-identity law: no plan in the repository wrote one", () => {
  it("every .arch file lexes with no E_NUMBER_EXPONENT, so every number took the old path", () => {
    const files = [...walkFiles("examples"), ...walkFiles("test"), ...walkFiles("eval"), ...walkFiles("docs")];
    expect(files.length).toBeGreaterThan(300);
    const raised = files.filter((p) =>
      lexUnmemoised(readFileSync(p, "utf8")).errors.some((e) => e.code === "E_NUMBER_EXPONENT"),
    );
    expect(raised).toEqual([]);
  });
});
