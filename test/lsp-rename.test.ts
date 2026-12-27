/**
 * A rename follows the compiler's scoping (RM9.560): the renamed plan compiles to the same drawing,
 * whatever block, storey, function, string or component reads the name.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, definition, describe as describePlan, hover, rename, signatureHelp } from "../src/index.js";
import { lex } from "../src/lexer.js";

/** `on`: the check of a new name reads every statement back, none left out. */
const readAll = vi.hoisted(() => ({ on: false }));
vi.mock("../src/lsp-scope.js", async (original) => {
  const real = await original<typeof import("../src/lsp-scope.js")>();
  return { ...real, unread: (...args: Parameters<typeof real.unread>) => (readAll.on ? [] : real.unread(...args)) };
});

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
    // The room's id is a name of its own (RM9.53): renamed alone, never with the `let`.
    const name = { start: id - 1, end: id + 3 };
    expect(rename(src, id, NEW)).toEqual([{ span: name, newText: NEW }]);
    expect(definition(src, id)).toEqual(name);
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

describe("review round 1 of RM9.560", () => {
  const at = (src: string, needle: string): number => src.indexOf(needle) + needle.search(/\w+$/);
  const BOARDS = `let a = 90
  strip right at (0,0) gap 0 height 3000 { room id=r1 size 3000 label "R {a}" floor boards 145x1200 along a  room id=r2 size 3000 label "S" }
  strip right at (0,4000) gap 0 height 3000 { room id=r3 size 3000 label "R {a}" floor boards 145x1200 along 0  room id=r4 size 3000 label "S" }`;

  it("two statements that differ after a string's `{…}`, a comment's quote or an inch mark are both read back", () => {
    // `along x` is an axis: the edit would turn the boards without an error.
    expect(rename(plan(BOARDS), at(plan(BOARDS), "let a"), "x")).toBeNull();
    expect(rename(plan(BOARDS), at(plan(BOARDS), "let a"), "y1")).toHaveLength(4);
    const row = (along: string, note: string): string => `strip right at (0,0) gap 0 height 3000 { # ${note}
    room id=r1 size a*30 floor boards 145x1200 along ${along} label "S" }`;
    const quoted = plan(`let a = 90\n  ${row("a", 'a 6" step')}\n  ${row("0", 'a 6" step')}`);
    expect(rename(quoted, at(quoted, "let a"), "x")).toBeNull();
  });

  it.each(["rotate", "mirror"])("a statement before one that starts with the name is read back (%s)", (name) => {
    const src = plan(`component hut() { column at (0,0) size 200x200 }
  level 1 { place hut() as a at (5000,0)  hut() }
  level 2 { place hut() as a at (5000,0) }`);
    expect(compile(src).errors).toEqual([]);
    expect(rename(src, at(src, "component hut"), name)).toBeNull();
    expect(rename(src, at(src, "component hut"), "shed")).toHaveLength(4);
  });

  const B = "room id=b at (9000,0) size w x 3000";
  it.each<[string, string, string]>([
    ["a refused strip in a block", `if true { strip right at (0,0) gap 0 height w { room id=a size w } }`, "height w"],
    ["a clause written twice", `room id=a at (0,0) size 3000x3000 label "a" label "{w}"`, '"{w'],
    ["a level inside a level", `level 1 { level 2 { room at (0,0) size w x 1 } }`, "size w"],
    ["a roof in a component", `component c() { roof gable overhang w }`, "overhang w"],
    ["text after a stray `}`", `}\n  room id=c at (0,0) size w x 1`, "size w"],
    ["a block nested too deep", `${"if true { ".repeat(260)}column at (w,0) size 1x1 ${"}".repeat(260)}`, "at (w"],
    ["a setting written again", `height w\n  height 2700`, "height w"],
    ["a second `site`", `site { street north }\n  site { street south slope w }`, "slope w"],
    [
      "a component written twice",
      `component d() { column at (w,0) size 1x1 }\n  component d() { column at (0,0) size 1x1 }`,
      "at (w",
    ],
  ])("text the parser drops may use the name: %s", (_name, body, use) => {
    const src = plan(`let w = 3000\n  ${B}\n  ${body}`);
    const off = src.lastIndexOf(use) + use.length - 1;
    // Either every use goes with it, or nothing is changed.
    const words = [...src.matchAll(/\bw\b/g)].length;
    const edits = rename(src, at(src, "let w"), NEW);
    if (edits) expect(edits).toHaveLength(words);
    expect(definition(src, off)?.start).toBe(at(src, "let w"));
    expect(hover(src, off)?.contents).toContain("let w");
  });

  it.each([32767, 32768])("checks unread text literally for a %i-letter name", (length) => {
    const name = "k".repeat(length);
    const start = 'plan "P" {\nlet ';
    const src = `${start}${name} = 1\nroom at (`;
    const edits = rename(src, start.length, "u");
    expect(edits).toEqual([{ span: { start: start.length, end: start.length + length }, newText: "u" }]);
    const out = apply(src, edits!);
    expect(out).toBe(`${start}u = 1\nroom at (`);
    const tail = "0,0) size 3000x3000\n}";
    expect(compile(src + tail).errors).toEqual([]);
    expect(compile(out + tail).errors).toEqual([]);
    expect(describePlan(out + tail).rooms).toEqual(describePlan(src + tail).rooms);

    for (const use of [name, `"{${name}}"`]) expect(rename(src + use, start.length, "u")).toBeNull();
    for (const other of [`a${name}`, `${name}_`]) expect(rename(src + other, start.length, "u")).toEqual(edits);

    const valid = `${src}0,0) size 3000x3000 label "{${name}}"\n}`;
    const renamed = apply(valid, rename(valid, start.length, "u")!);
    expect(renamed).toBe(`${out}0,0) size 3000x3000 label "{u}"\n}`);
    expect(compile(valid).errors).toEqual([]);
    expect(compile(renamed).errors).toEqual([]);
    expect(describePlan(renamed).rooms[0]?.label).toBe("1");
    expect(describePlan(renamed).rooms).toEqual(describePlan(valid).rooms);
  });

  it("an error that drops nothing, or drops another name, refuses nothing", () => {
    const mixed = plan(`let w = 3000\n  ${B}\n  level 1 { room id=w at (0,0) size w x 3000 }\n  level 1 { ${ROOM} }`);
    expect(compile(mixed).diagnostics.map((d) => d.code)).toEqual(
      expect.arrayContaining(["E_LEVEL_MIX", "E_LEVEL_DUP"]),
    );
    expect(rename(mixed, at(mixed, "let w"), NEW)).toHaveLength(3);
    const other = plan(
      `let w = 3000\n  let v = 1\n  ${B}\n  if true { strip right at (0,0) gap 0 height v { room size v } }`,
    );
    expect(rename(other, at(other, "let w"), NEW)).toHaveLength(2);
    expect(rename(other, at(other, "let v"), NEW)).toBeNull();
  });

  it("a plan setting reads the plan's own `let`, whatever built-in shares its name", () => {
    const src = plan(`let max = 2800\n  height max\n  ${ROOM}`);
    expect(rename(src, at(src, "let max"), NEW)).toHaveLength(2);
  });

  it("LAW: the renamed copy without the statements written alike answers as the whole text does", () => {
    const all = [
      plan(BOARDS),
      ...["terrace-row", "clinic", "parametric", "two-storey"].map((f) =>
        readFileSync(new URL(`../examples/${f}.arch`, import.meta.url), "utf8"),
      ),
      plan(`component hut() { column at (0,0) size 200x200 }
  wall id=q exterior thickness 200 { (0,0) (9000,0) }
  let p = 900
  door on q at p width 900
  level 1 { place hut() as a at (5000,0)  hut() column at (p,0) size 200x200 place hut() as b at (p,0) }
  level 2 { place hut() as a at (5000,0) column at (p,0) size 200x200 column at (p,9) size 200x200 }`),
    ];
    let refused = 0;
    let done = 0;
    for (const src of all) {
      const seen = new Set<number>();
      for (const t of lex(src).tokens) {
        const def = t.type === "ident" ? definition(src, t.start)?.start : undefined;
        if (def === undefined || seen.has(def)) continue;
        seen.add(def);
        for (const name of ["center", "x", "y", "rotate", "mirror", "grid", "zz9"]) {
          const short = rename(src, t.start, name);
          readAll.on = true;
          const whole = rename(src, t.start, name);
          readAll.on = false;
          expect(short, `${t.value} → ${name}`).toEqual(whole);
          if (short) done++;
          else refused++;
        }
      }
    }
    expect(refused).toBeGreaterThan(3);
    expect(done).toBeGreaterThan(100);
  }, 60_000);
});

const PLANS = ["", "showcase/", "lib/", "showcase/lib/"].flatMap((dir) =>
  readdirSync(`examples/${dir}`)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => dir + f),
);

/** Where a source declares a name: what `let`, `for` and `component` are followed by, and their parameters. */
function declared(src: string): string[] {
  const { tokens } = lex(src);
  const out: string[] = [];
  tokens.forEach((t, i) => {
    if (t.type !== "ident" || !["let", "for", "component"].includes(t.value)) return;
    const [name, open] = [tokens[i + 1]!, tokens[i + 2]!];
    if (name.type !== "ident" || !(t.value === "for" ? open.value === "in" : /^(equals|lparen)$/.test(open.type)))
      return;
    out.push(name.value);
    if (open.type !== "lparen") return;
    for (let k = i + 3; tokens[k]!.type !== "rparen"; k++) if (tokens[k]!.type === "ident") out.push(tokens[k]!.value);
  });
  return out;
}

describe("LAW: every name of every example can be renamed and the drawing does not change", () => {
  // Every name in turn, on the text the rename before it left: one compile then proves them all.
  it.each(PLANS)(
    "%s",
    (file) => {
      const src = readFileSync(new URL(`../examples/${file}`, import.meta.url), "utf8");
      const names = new Map<string, string>();
      let text = src;
      for (let i = 0; i < lex(text).tokens.length; i++) {
        const t = lex(text).tokens[i]!;
        const fresh = `zz${names.size}z`;
        if (t.type !== "ident" || names.has(t.value) || definition(text, t.start)?.start !== t.start) continue;
        // An element's `id=` name is not a binding: its rename has its own law (RM9.53,
        // `test/id-rename-law.test.ts`), which refuses where this one must not.
        const [eq, kw] = [lex(text).tokens[i - 1], lex(text).tokens[i - 2]];
        if (eq?.type === "equals" && kw?.type === "ident" && kw.value === "id") continue;
        const edits = rename(text, t.start, fresh);
        expect(edits, `${t.value} at line ${t.line}`).not.toBeNull();
        text = apply(text, edits!);
        names.set(fresh, t.value);
      }
      // Not one was passed over.
      expect(declared(text).filter((n) => !/^zz\d+z$/.test(n))).toEqual([]);
      expect(declared(text)).toHaveLength(declared(src).length);
      const world = makeNodeWorld(dirname(fileURLToPath(new URL(`../examples/${file}`, import.meta.url))));
      const back = (s: string): string => s.replace(/\bzz\d+z\b/g, (n) => names.get(n)!);
      const compiled = (s: string) => {
        const { svg, diagnostics } = compile(s, { world });
        return { svg, diagnostics: diagnostics.map((d) => [d.code, back(d.message)]) };
      };
      expect(compiled(text)).toEqual(compiled(src));
      expect(back(JSON.stringify(describePlan(text, { world })))).toBe(JSON.stringify(describePlan(src, { world })));
    },
    30_000,
  );
});
