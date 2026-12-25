/**
 * A rename follows the compiler's scoping (RM9.560): the renamed plan compiles to the same drawing,
 * whatever block, storey, function, string or component reads the name.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, definition, describe as describePlan, hover, rename, signatureHelp } from "../src/index.js";
import { lex } from "../src/lexer.js";
import { exampleNames } from "./helpers/corpus.js";

const NEW = "zz_renamed";

const apply = (src: string, edits: { span: { start: number; end: number }; newText: string }[]): string =>
  [...edits]
    .sort((a, b) => b.span.start - a.span.start)
    .reduce((t, e) => t.slice(0, e.span.start) + e.newText + t.slice(e.span.end), src);

/** The source with each `«name»` unmarked, and the offsets of the marks. */
function marked(text: string): { src: string; at: number[] } {
  const at: number[] = [];
  const parts = text.split("«");
  let src = parts[0]!;
  for (const p of parts.slice(1)) {
    at.push(src.length);
    src += p.replace("»", "");
  }
  return { src, at };
}

/** Renaming at any mark edits every mark and nothing else, and jumps to the first. */
function renamesExactly(text: string, clean = true): void {
  const { src, at } = marked(text);
  if (clean) expect(compile(src).errors).toEqual([]);
  for (const a of at) {
    expect(
      rename(src, a, NEW)
        ?.map((e) => e.span.start)
        .sort((x, y) => x - y),
    ).toEqual(at);
    expect(definition(src, a)?.start).toBe(at[0]);
  }
  const out = compile(apply(src, rename(src, at[0]!, NEW)!));
  expect(out.svg).toBe(compile(src).svg);
}

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
const ROOM = "room id=r at (0,0) size 3000x3000";

describe("rename follows the compiler's scoping", () => {
  it.each<[string, string]>([
    [
      "a function called in a string, with a later room of its name",
      `let «area»(a, b) = a * b / 1000000
  ${ROOM} label "R {«area»(3000, 3000)} m2"
  room id=area right-of r size 3000x3000`,
    ],
    [
      "a function called twice in one string, once in an argument",
      `let «f»(a) = a + 1\n  ${ROOM} label "\\\\ \\{f(1)\\} {«f»(1)} {1 + «f»(«f»(2))}"`,
    ],
    [
      "the `if` block's own `let`",
      `let k = 1
  if k == 1 { let «d» = 3000 room id=a at (0,0) size «d» x 3000 } else { let d = 4000 room id=b at (0,0) size d x 3000 }`,
    ],
    [
      "the `else` block's own `let`",
      `let k = 2
  if k == 1 { let d = 3000 room id=a at (0,0) size d x 3000 } else { let «d» = 4000 room id=b at (0,0) size «d» x 3000 }`,
    ],
    [
      "one storey's `let` inside a zone",
      `level 1 { zone a { let d = 3000 } room id=a at (0,0) size d x 3000 }
  level 2 { zone b { let «d» = 4000 } room id=b at (0,0) size «d» x 3000 }`,
    ],
    [
      "an outer `let` hidden by a nested block's",
      `for i in 0..1 {
    let «d» = 1000 + i
    if i == 0 { let d = 500 column at (d,1000) size 200x200 }
    room at (i*8000,0) size «d»+3000 x 3000
  }`,
    ],
    [
      "the nested block's `let`",
      `for i in 0..1 {
    let d = 1000 + i
    if i == 0 { let «d» = 500 column at («d»,1000) size 200x200 }
    room at (i*8000,0) size d+3000 x 3000
  }`,
    ],
    [
      "a plan `let` named like a function's parameter",
      `let «w» = 3000\n  let f(w) = w * 2\n  room at (0,0) size f(1000) x «w»`,
    ],
    ["a function's parameter", `let w = 3000\n  let f(q, «w») = q + «w» * 2\n  room at (0,0) size f(1, 1000) x w`],
    [
      "a function that calls itself",
      `let «f»(n) = if n < 1 { 3000 } else { «f»(n - 1) }\n  room at (0,0) size «f»(3) x 3000`,
    ],
    [
      "an outer `let` an inner one starts from",
      `let «n» = 1000\n  for i in 0..1 { let n = «n» + i room at (i*8000,0) size 3000 x n+1000 }`,
    ],
    [
      "an inner `let` that starts from the outer one",
      `let n = 1000\n  for i in 0..1 { let «n» = n + i room at (i*8000,0) size 3000 x «n»+1000 }`,
    ],
    ["the `let` a loop's own range reads", `let «i» = 1\n  for i in 0..«i» { room at (i*8000,0) size 3000x3000 }`],
    [
      "a loop variable whose range reads an outer name",
      `let i = 1\n  for «i» in 0..i { room at («i»*8000,0) size 3000x3000 }`,
    ],
    [
      "an outer name read before the block's own",
      `let «d» = 500\n  if true { room at (0,0) size «d»+3000 x 3000 let d = 1 column at (d,1) size 200x200 }`,
    ],
    ["an assignment to an outer name", `let «d» = 500\n  if true { «d» = 3000 }\n  room at (0,0) size «d» x 3000`],
    [
      "a component used by `place` and called",
      `component «hut»() { ${ROOM} }\n  place «hut»() as a at (0,0)\n  place «hut»() as b at (9000,0)`,
    ],
    [
      "a `let` spelt like a component",
      `component hut(a) { room at (0,0) size a x 3000 }\n  let «hut» = 3000\n  hut(«hut»)`,
    ],
    ["a plan `let` a component reads", `component hut() { room at (0,0) size «w» x 3000 }\n  let «w» = 3000\n  hut()`],
    [
      "a component's parameter that hides a plan `let`",
      `let w = 3000\n  component hut(«w») { room at (0,0) size «w» x 3000 }\n  hut(w)`,
    ],
    [
      "a name a component reads from the storey that calls it: both storeys' `let`s",
      `component hut(n) { room at (0,0) size «w» x 3000 }
  level 1 { let «w» = 3000 hut(1) }
  level 2 { let «w» = 4000 hut(2) }`,
    ],
    ["a storey reading a plan `let` written after it", `level 1 { room at (0,0) size «w» x 3000 }\n  let «w» = 3000`],
    ["a storey's header reading its body's `let`", `level 1 height «h» { let «h» = 2800 ${ROOM} }`],
    ["a plan setting written above the `let`", `height «h»\n  let «h» = 2800\n  ${ROOM}`],
  ])("%s", (_name, body) => {
    // `definition` names the first mark, so a case that reads above its binding is checked by edits alone.
    const { src, at } = marked(plan(body));
    const first = src.slice(0, at[0]).match(/(let|component|for)\s$|\((\w+,\s*)?$/);
    if (first) return renamesExactly(plan(body));
    expect(compile(src).errors).toEqual([]);
    for (const a of at)
      expect(
        rename(src, a, NEW)
          ?.map((e) => e.span.start)
          .sort((x, y) => x - y),
      ).toEqual(at);
    expect(compile(apply(src, rename(src, at[0]!, NEW)!)).svg).toBe(compile(src).svg);
  });

  it("a plan being edited: a name read above its `let` still goes with it", () => {
    const { src, at } = marked(plan(`room at (0,0) size «w» x 3000\n  let «w» = 3000`));
    expect(rename(src, at[1]!, NEW)?.map((e) => e.span.start)).toHaveLength(2);
  });

  it("a second `let` of one scope is renamed alone, which is the fix of `E_REDEF`", () => {
    const { src, at } = marked(plan(`let d = 3000\n  let «d» = 4000\n  room id=r at (0,0) size d x 3000`));
    expect(rename(src, at[0]!, NEW)?.map((e) => e.span.start)).toEqual(at);
    expect(compile(apply(src, rename(src, at[0]!, NEW)!)).errors).toEqual([]);
  });

  it("an id, a label or a keyword spelt like a binding is no use of it", () => {
    const src = plan(`let bath = 3000\n  room id=bath at (0,0) size bath x 3000 label "bath"`);
    const id = src.indexOf("id=bath") + 4;
    expect(rename(src, id, NEW)).toBeNull();
    expect(definition(src, id)).toBeNull();
    expect(hover(src, id)).toBeNull();
    expect(rename(src, src.indexOf('"bath"') + 2, NEW)).toBeNull();
    expect(rename(src, src.indexOf("let bath") + 5, NEW)).toHaveLength(2);
  });

  it("hover shows the binding read there, and nothing of JavaScript's own", () => {
    const src = plan(
      `let n = 1000\n  for i in 0..1 { let n = n + i room id=constructor at (i*8000,0) size 3000 x n+1000 }`,
    );
    expect(hover(src, src.indexOf("n + i"))!.contents).toContain("let n");
    expect(hover(src, src.indexOf("constructor") + 2)).toBeNull();
    const fn = plan(`let w = 1\n  let f(w) = w * 2`);
    expect(hover(fn, fn.indexOf("w * 2"))!.contents).toContain("parameter w of f");
    expect(signatureHelp(plan("let a = constructor(1)"), plan("let a = constructor(").length - 3)).toBeNull();
  });

  it("a name in a line that does not parse is shown, and is not renamed past", () => {
    const src = plan(`let w = 3000\n  room at (0,0) size w x\n  column at (0,0) size w x w`);
    const broken = src.indexOf("size w") + 5;
    expect(definition(src, broken)?.start).toBe(src.indexOf("w = 3000"));
    expect(rename(src, src.indexOf("let w") + 4, NEW)).toBeNull();
  });

  it("a component that reads a name a built-in has too: which one depends on the call, so refused", () => {
    const src = plan(`component c() { room at (0,0) size max(1, 3000) x 3000 }\n  c()\n  let max(a, b) = 4000`);
    expect(rename(src, src.indexOf("let max") + 4, NEW)).toBeNull();
  });
});

describe("a new name that cannot be a name", () => {
  const src = plan(`let w = 3000\n  room at (0,0) size w x 3000`);
  it.each(["if", "true", "false", "my width", "9w", "", "a-b", "right-of", "a.b", "w\n", "w = 1 let y"])(
    "%j is refused",
    (name) => {
      expect(rename(src, src.indexOf("let w") + 4, name)).toBeNull();
    },
  );

  it("a word is refused only where the grammar reads it for itself", () => {
    const attach = plan(
      `wall id=a exterior thickness 200 { (0,0) (6000,0) }\n  let p = 900\n  door on a at p width 900`,
    );
    // `at center` is the wall's middle: the edit would move the door without an error.
    expect(rename(attach, attach.indexOf("let p") + 4, "center")).toBeNull();
    expect(rename(attach, attach.indexOf("let p") + 4, "middle")).toHaveLength(2);
    const called = plan(`component hut() { ${ROOM} }\n  hut()`);
    expect(rename(called, called.indexOf("hut"), "door")).toBeNull();
    expect(rename(called, called.indexOf("hut"), "shed")).toHaveLength(2);
    const assigned = plan(`let a = 1\n  a = 2`);
    expect(rename(assigned, assigned.indexOf("a = 1"), "grid")).toBeNull();
    expect(rename(src, src.indexOf("let w") + 4, "grid")).toHaveLength(2);
  });

  it("a refusal is found wherever the name is read, past statements written alike", () => {
    // The check reads one of the statements that parse alike, never one for another.
    const wall = "wall id=a exterior thickness 200 { (0,0) (9000,0) }\n  let p1 = 900\n  let p2 = 5000";
    const rows = (last: string) =>
      plan(`${wall}\n  door on a at p2 + p1 width 900\n  door on a at p2 + p1 width 800\n  ${last}`);
    const at = (src: string) => src.indexOf("p1 = ");
    expect(rename(rows("door on a at p1 width p2"), at(rows("")), "center")).toBeNull();
    expect(rename(rows("door on a at p2 width p1"), at(rows("")), "center")).toHaveLength(4);
    const nested = rows("if true { zone z { door on a at p1 width 700 } }");
    expect(rename(nested, at(nested), "center")).toBeNull();
    // Two storeys' `let`s written alike are both read back.
    const storeys = plan(`component c() { room at (0,0) size w x 3000 }
  level 1 { let w = 3000 c() column at (w,0) size 200x200 }
  level 2 { let w = 3000 c() column at (0,w) size 200x200 }`);
    expect(rename(storeys, storeys.indexOf("w = 3000"), "v")).toHaveLength(5);
  });

  it("a name already in use is the author's call", () => {
    const two = plan(`let a = 3000\n  let b = 3000\n  room at (0,0) size a x b`);
    expect(rename(two, two.indexOf("a = "), "b")).toHaveLength(2);
    const comps = plan(`component a() { ${ROOM} }\n  component b() { ${ROOM} }\n  a()`);
    expect(rename(comps, comps.indexOf("a()"), "b")).toHaveLength(2);
  });
});

describe("LAW: every name of every example can be renamed and the drawing does not change", () => {
  // Every name in turn, on the text the rename before it left: one compile then proves them all.
  it.each(exampleNames())(
    "%s",
    (file) => {
      const src = readFileSync(new URL(`../examples/${file}`, import.meta.url), "utf8");
      const names = new Map<string, string>();
      let text = src;
      for (let i = 0; i < lex(text).tokens.length; i++) {
        const t = lex(text).tokens[i]!;
        const fresh = `zz${names.size}z`;
        if (t.type !== "ident" || names.has(t.value) || definition(text, t.start)?.start !== t.start) continue;
        const edits = rename(text, t.start, fresh);
        expect(edits, `${t.value} at line ${t.line}`).not.toBeNull();
        text = apply(text, edits!);
        names.set(fresh, t.value);
      }
      const back = (s: string): string => s.replace(/\bzz\d+z\b/g, (n) => names.get(n)!);
      const compiled = (s: string) => {
        const { svg, diagnostics } = compile(s);
        return { svg, diagnostics: diagnostics.map((d) => [d.code, back(d.message)]) };
      };
      expect(compiled(text)).toEqual(compiled(src));
      expect(back(JSON.stringify(describePlan(text)))).toBe(JSON.stringify(describePlan(src)));
    },
    30_000,
  );
});
