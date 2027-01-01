/** Every span and offset the library returns counts UTF-16 code units, not UTF-8 bytes (card RM9.186). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  completion,
  type Diagnostic,
  diagnosticToJson,
  lint,
  makeVirtualWorld,
  offsetToLineCol,
  parse,
  reroll,
  type Span,
} from "../src/index.js";

// Chinese (one unit, three bytes each) and an emoji (two units, four bytes) stand before every statement.
const plan = (body: string): string =>
  `# 玄关 🏠\nplan "住宅🏠" {\n  units mm\n  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n${body}}\n`;
const ROOM = 'room id=r at (0,0) size 5000x4000 label "客厅🏠"';
const DOOR = "door id=d at (2500,4000) width 900 wall exterior";

const text = (src: string, s: Span): string => src.slice(s.start, s.end);
/** What the same numbers cover when they are read as UTF-8 bytes. */
const byBytes = (src: string, s: Span): string => Buffer.from(src, "utf8").subarray(s.start, s.end).toString("utf8");
const only = (ds: Diagnostic[], code: string): Diagnostic => {
  const hits = ds.filter((d) => d.code === code);
  expect(hits, code).toHaveLength(1);
  return hits[0]!;
};

describe("spans count UTF-16 code units", () => {
  it("a diagnostic: its span, expectedAt, JSON span and fix, on one line after an emoji", () => {
    const src = 'plan "🏠" { room at (0,0) label "客🏠" sizee 3000x3000 }\n';
    const d = only(compile(src, { noCache: true }).diagnostics, "E_PARSE");
    expect(text(src, d.span!)).toBe('room at (0,0) label "客🏠"');
    expect(byBytes(src, d.span!)).not.toBe(text(src, d.span!));
    expect(src.slice(d.expectedAt!, d.expectedAt! + 5)).toBe("sizee");
    const edit = d.fixes![0]!.edits[0]!;
    expect(text(src, edit.span)).toBe("sizee");
    expect(applyFixes(src, d.fixes!, { maxApplicability: "maybe-incorrect" }).output).toBe(
      src.replace("sizee", "size"),
    );
    const json = diagnosticToJson(src, d);
    expect(json.span).toEqual([d.span!.start, d.span!.end]);
    // The emoji is two columns.
    expect([json.line, json.col]).toEqual([1, src.indexOf("room") + 1]);
    expect(offsetToLineCol(src, d.span!.start)).toEqual({ line: 1, col: 13 });
  });

  it("a lint finding", () => {
    const src = plan(`  ${ROOM}\n`);
    const spanned = lint(src).filter((d) => d.span !== undefined);
    expect(spanned.length).toBeGreaterThan(0);
    for (const d of spanned) {
      expect(text(src, d.span!)).toBe(ROOM);
      expect(byBytes(src, d.span!)).not.toBe(ROOM);
    }
  });

  it("a reroll proposal", () => {
    const run = [1, 2, 3].map((i) => `column at (${i}000,1000) size 200x200`).join("\n  ");
    const src = plan(`  ${ROOM}\n  ${DOOR}\n  ${run}\n`);
    const [r, ...rest] = reroll(src);
    expect(rest).toEqual([]);
    expect(text(src, r!.span)).toBe(run);
    expect(byBytes(src, r!.span)).not.toBe(run);
  });

  it("annotate's data-span", () => {
    const flags = readFileSync("docs/cli-reference.md", "utf8")
      .split("\n")
      .filter((s) => s.startsWith("| `--annotate`"));
    expect(flags.length).toBeGreaterThan(0);
    for (const row of flags) expect(row).toContain("UTF-16 code units");
    const src = plan(`  ${ROOM}\n  ${DOOR}\n`);
    const { svg } = compile(src, { annotate: true, noCache: true });
    const spans = [...svg.matchAll(/data-span="(\d+):(\d+)"/g)].map((m) => src.slice(Number(m[1]), Number(m[2])));
    expect([...new Set(spans)].sort()).toEqual([DOOR, ROOM]);
  });

  it("the offset completion() takes", () => {
    const src = plan(`  ${ROOM}\n  ${DOOR}\n`);
    const at = src.indexOf("exterior", src.indexOf(DOOR));
    const labels = (o: number): string[] => completion(src, o).map((i) => i.label);
    expect(labels(at)).toContain("exterior");
    expect(labels(Buffer.byteLength(src.slice(0, at), "utf8"))).not.toEqual(labels(at));
  });
});

describe("literal type errors (RM9.746 F3)", () => {
  it.each([
    ["if (1) {}", "1", "false"],
    ["while 0 {}", "0", "false"],
    ["if 5ft6in {}", "5ft6in", "false"],
    ["room at (true,0) size 1mx1m", "true", "100"],
    ["room at (0,false) size 1mx1m", "false", "100"],
    ["room at (0,0) size true x 1m", "true", "1m"],
    ["room at (0,0) size 1m x false", "false", "1m"],
    ["let x = 1 + true", "true", "2"],
    ["let x = !12", "12", "false"],
    ["let x = if 4 { 0 } else { 2 }", "4", "false"],
    ["let x = [3][false]", "false", "0"],
    ["let x = 5[0]", "5", "[5]"],
    ["let x = 1 && true", "1", "true"],
    ["let x = false || 1", "1", "false"],
    ["let x = false..3", "false", "0"],
    ["let x = 1..true", "true", "3"],
    ["for i in 9 {}", "9", "[1]"],
    ["let x = max(2, true)", "true", "3"],
    ["let x = len(42)", "42", '"ab"'],
  ])("locates the literal in %s", (body, word, correction) => {
    const src = 'plan "中文🏠" { ' + body + " }";
    const start = src.indexOf(word);
    const d = only(compile(src).diagnostics, "E_TYPE");
    expect(d.span).toEqual({ start, end: start + word.length });
    expect(compile(src.slice(0, start) + correction + src.slice(start + word.length)).errors).toEqual([]);
  });

  it("counts a leading BOM in the literal offset", () => {
    const src = '\uFEFFplan "屋🏠" { if 42 {} }';
    const start = src.indexOf("42");
    expect(only(compile(src).diagnostics, "E_TYPE").span).toEqual({ start, end: start + 2 });
    expect(compile(src.replace("42", "true")).errors).toEqual([]);
  });

  it("locates a bad component coordinate in its imported file", () => {
    const src = 'plan "main" { import "lib.arch": box\n place box() as b at (0,0) }';
    const lib = 'plan "库🏠" { component box() { room at (true,0) size 1mx1m } }';
    const run = (body: string) => compile(src, { world: makeVirtualWorld({ "lib.arch": body }), noCache: true });
    const start = lib.indexOf("true");
    expect(only(run(lib).diagnostics, "E_TYPE")).toMatchObject({
      file: "lib.arch",
      span: { start, end: start + 4 },
    });
    expect(run(lib.replace("true", "0")).errors).toEqual([]);
  });

  it("keeps the public parse tree free of literal metadata", () => {
    const stmt = parse('plan "P" { room at (true,0) size 1mx1m }').plan!.body[0]!;
    expect(stmt.kind).toBe("room");
    if (stmt.kind !== "room") throw new Error("Expected room");
    expect(stmt.at).toStrictEqual({ x: { t: "bool", value: true }, y: { t: "num", value: 0 } });
    expect(stmt.size?.w).toStrictEqual({ t: "num", value: 1000, unit: true });
  });
});

describe("operand type errors (RM9.769)", () => {
  const number = "Expected a number but got string";
  const boolean = "Expected a boolean but got string";

  it.each([
    ['let x = 1 + «"2"»', number, "2", "3"],
    ['let x = «"2"» + 1', number, "2", "3"],
    ['let x = sqrt(«"4"»)', number, "4", "9"],
    ['let x = -«"2"»', number, "2", "3"],
    ['let x = 1 <= «"2"»', number, "2", "3"],
    ['let x = true && «""»', boolean, "true", "false"],
    ['let x = «"a"» || false', boolean, "true", "false"],
    ['let x = !«"a"»', boolean, "true", "false"],
    ['let x = [4,5][«"0"»]', number, "0", "1"],
    ['let x = «"abc"»[0]', "Cannot index a string (only arrays)", "[4]", "[5]"],
    ['for i in «"0"»..3 {}', number, "0", "1"],
    ['for i in 0..«"3"» {}', number, "3", "4"],
    ['for i in «"3"» {}', '"for" expects an array or range but got a str', "[3]", "0..3"],
    ['let x = max(1, «"2"», 3)', number, "2", "4"],
    ['let x = if «"a"» { 1 } else { 2 }', boolean, "true", "false"],
    ['let a = "text" let x = sqrt(«a»)', number, "4", "9"],
    ["let x = len(«1 + 2»)", '"len" expects an array or string but got number', "[]", "[0]"],
    ["let x = 1 + «[2,3]»", "Expected a number but got array", "2", "3"],
    ["let x = true && «-(1 + 2)»", "Expected a boolean but got number", "true", "false"],
    ["let x = 1 + «!false»", "Expected a number but got boolean", "2", "3"],
    ['let x = 1 + «["2"][0]»', number, "2", "3"],
    ['let x = 1 + «([["2"]])[0][0]»', number, "2", "3"],
    ["let x = sqrt(«str(4)»)", number, "4", "9"],
    ['let x = 1 + sqrt(2 * («"屋🏠"» + 3))', number, "4", "9"],
    ['let f(n) = 2 * «n» let x = f("2")', number, "2", "3"],
    ['let f(n) = n let x = f(2 * «"2"»)', number, "2", "3"],
    ['component c(n) { column at (n,0) size 100x100 } c(1 + «"2"»)', number, "2", "3"],
    ['for i in [1] { let n = i + «"1"» }', number, "1", "2"],
  ])("selects only the marked operand in %s", (body, message, fix, alternative) => {
    const [left, bad, right] = plan(body).split(/[«»]/);
    const src = left! + bad! + right!;
    const start = left!.length;
    const end = start + bad!.length;
    const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
    expect(errors).toMatchObject([{ code: "E_TYPE", message, span: { start, end } }]);
    const d = errors[0]!;
    expect(diagnosticToJson(src, d).span).toEqual([start, end]);
    for (const value of [fix, alternative]) {
      const corrected = src.slice(0, d.span!.start) + value + src.slice(d.span!.end);
      expect(compile(corrected).errors).toEqual([]);
    }
  });

  it("keeps the public operator spans and non-type diagnostics unchanged", () => {
    const src = plan("let a = -[3][0] let b = 1 / 0 let c = sqrt(-1)");
    const stmt = parse(src).plan!.body.find((s) => s.kind === "let");
    if (stmt?.kind !== "let" || stmt.value.t !== "unary" || stmt.value.e.t !== "index") throw new Error("Missing AST");
    expect(text(src, stmt.value.span!)).toBe("-");
    expect(text(src, stmt.value.e.span!)).toBe("[0]");
    const ds = compile(src).diagnostics;
    expect(text(src, only(ds, "E_DIV_ZERO").span!)).toBe("1 / 0");
    expect(text(src, only(ds, "E_DOMAIN").span!)).toBe("sqrt(-1)");
  });

  it("preserves short circuiting and checks each independent operand", () => {
    expect(compile(plan('let a = false && "skip" let b = true || "skip"')).errors).toEqual([]);
    const src = plan('let n = "s" + "s"');
    const ds = compile(src).diagnostics.filter((d) => d.code === "E_TYPE");
    expect(ds.map((d) => d.span?.start)).toEqual([src.indexOf('"s"'), src.lastIndexOf('"s"')]);
  });

  it("locates the parameter read in an imported function on the upper storey", () => {
    const src = `plan "main" {
      import "lib.arch": box
      level 1 { place box(100) as a at (0,0) }
      level 2 { place box("2") as b at (0.5,0) rotate 90 mirror x }
    }`;
    const lib = `plan "库🏠" {
      let twice(n) = n * 2
      component box(p) { wall w thickness 100 { (1000,0) (twice(p),0) } }
    }`;
    const run = (body: string, entry = src) =>
      compile(entry, { world: makeVirtualWorld({ "lib.arch": body }), noCache: true });
    const start = lib.indexOf("n *");
    const d = only(run(lib).diagnostics, "E_TYPE");
    expect(d).toMatchObject({ file: "lib.arch", level: 2, message: number, span: { start, end: start + 1 } });
    const json = diagnosticToJson(src, d);
    expect(json.file).toBe("lib.arch");
    expect(json.line).toBeUndefined();
    for (const value of ["100", "200"]) {
      expect(run(lib.slice(0, start) + value + lib.slice(start + 1)).errors).toEqual([]);
      expect(run(lib, src.replace('"2"', value)).errors).toEqual([]);
    }
  });
});

describe("unexpected characters (RM9.769)", () => {
  it.each(["🏠", "𠮷", "@", "\ud83c", "\udfe0"])("covers the full character %j", (bad) => {
    for (const body of [`let n = 1 ${bad}`, `let n = "中🏡{1 ${bad}}"`]) {
      const src = plan(body);
      const start = src.lastIndexOf(bad);
      const d = only(compile(src).diagnostics, "E_PARSE");
      expect(d.message).toBe(`Unexpected character ${JSON.stringify(bad)}`);
      expect(d.span).toEqual({ start, end: start + bad.length });
      expect(compile(src.slice(0, d.span!.start) + src.slice(d.span!.end)).errors).toEqual([]);
    }
  });

  it("keeps the next token's UTF-16 offset", () => {
    const src = plan("let n = 1 🏠🏡@");
    const ds = compile(src).diagnostics.filter((d) => d.code === "E_PARSE");
    expect(ds.map((d) => text(src, d.span!))).toEqual(["🏠", "🏡", "@"]);
  });
});

describe("syntax inside string templates (RM9.746 F4)", () => {
  it.each([
    ["", "}", "", "\\}"],
    ["中🏠", "{", "", "\\{"],
    ["中{1 ", "@", "}", ""],
    ["\\{字\\}\\n{1+", "}", "", "2}"],
    ['中🏠\\"{', "}", "", "3}"],
    ["{2}\\n{1 ", "22", "}", "+22"],
    ["\\{\\}中{1+", ")", "}", "2"],
    ["{len(", "\\", ")}", "[1]"],
  ])("points inside the raw source after %s at %s", (left, bad, right, fix) => {
    const prefix = 'plan "🏠" { let a="' + left;
    const suffix = right + '" room at (0,0) size 1mx1m }';
    const d = only(compile(prefix + bad + suffix).diagnostics, "E_PARSE");
    expect(d.span).toEqual({ start: prefix.length, end: prefix.length + bad.length });
    expect(compile(prefix + fix + suffix).errors).toEqual([]);
  });

  it("counts both CR and LF before a missing interpolation operand", () => {
    const src = 'plan "家" {\r\n  let a="中🏠\\n{1+}"\r\n}';
    const start = src.indexOf("}");
    expect(only(compile(src).diagnostics, "E_PARSE").span).toEqual({ start, end: start + 1 });
    expect(compile(src.replace("1+", "1+2")).errors).toEqual([]);
  });

  it("keeps the coded lexer error alongside the first bad character", () => {
    const huge = "9".repeat(400);
    const src = 'plan "p" { let a="\\n中{1 @ ' + huge + ' $}" }';
    const ds = compile(src).diagnostics;
    expect(text(src, only(ds, "E_PARSE").span!)).toBe("@");
    expect(text(src, only(ds, "E_NON_FINITE").span!)).toBe(huge);
  });
});

describe("unterminated strings stop at the token end (RM9.635)", () => {
  it.each(['"', '"文字🏠', '"\\', '"escaped\\"'])("at EOF or before an empty last line: %s", (token) => {
    const prefix = 'plan "🏠" { room at (0,0) size 1 x ';
    for (const newline of ["", "\n"]) {
      const src = prefix + token + newline;
      const ds = compile(src).diagnostics;
      // An escaped newline is part of the token. A plain newline ends it.
      const literal = { start: prefix.length, end: token.endsWith("\\") ? src.length : prefix.length + token.length };
      expect(only(ds, "E_TYPE").span).toEqual(literal);
      expect(ds.filter((d) => d.code === "E_PARSE").map((d) => d.span)).toEqual([
        literal,
        { start: src.length, end: src.length },
      ]);
    }
  });

  it("a final backslash in a binding consumes no character past EOF", () => {
    const src = 'plan "P" { let x = "\\';
    const ds = compile(src).diagnostics;
    expect(ds.filter((d) => d.code === "E_PARSE").map((d) => d.span)).toEqual([
      { start: 19, end: 21 },
      { start: 21, end: 21 },
    ]);
  });

  it("a complete literal still includes both quotes", () => {
    const src = 'plan "p" { room at (0,0) size 1 x "x" }';
    expect(text(src, only(compile(src).diagnostics, "E_TYPE").span!)).toBe('"x"');
  });
});

describe("the pages say so", () => {
  const read = (p: string): string =>
    readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

  it("the reference's result and Diagnostics sections and the extension page name the unit; no page calls a span bytes", () => {
    const reference = read("docs/language-reference.md");
    const result = reference.slice(
      reference.indexOf("\n## Compilation result\n"),
      reference.indexOf("\n### Output formats\n"),
    );
    const from = reference.indexOf("\n### Diagnostics\n");
    const diagnostics = reference.slice(from, reference.indexOf("\n### ", from + 1));
    const extend = read("docs-site/extend.md");
    for (const part of [result, diagnostics, extend]) expect(part).toContain("UTF-16");
    // `edit` alone returns UTF-8 bytes (`src/edit.ts`): the reference does not describe its span, and a
    // sentence that comes to must say "UTF-8 byte span", which is let through.
    const wrong = /(?<!UTF-8\s)\bbyte[-\s]+`?(?:offset|span)/gi;
    expect("a byte\nspan, its byte `span`, byte-offset spans, a UTF-8 byte span".match(wrong)).toHaveLength(3);
    for (const page of [
      reference,
      extend,
      read("docs/says-no.md"),
      read("docs-site/mcp.md"),
      read("tools/editor-host/README.md"),
      read("tools/extend-without-fork/README.md"),
    ])
      expect(page.match(wrong) ?? []).toEqual([]);
  });
});
