/** RM9.862 — what a plugin hands back passes one check before the editor, a rename or the dependency
 *  report reads it: a fault in it never reaches the user as a throw, and never as an edit. */
import { describe as group, expect, it } from "vitest";
import { refactorActions } from "../src/lsp.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  applyFixes,
  compile,
  completion,
  definition,
  describe,
  type ElementDef,
  hover,
  impact,
  lint,
  renameOutcome,
  signatureHelp,
} from "../src/index.js";
import { createRegistry } from "../src/registry.js";

const SRC = `plan "P" {
  units mm
  let D = 100
  room id=hall at (0,0) size 3000x3000 label "Hall"
  box (D,0)
  column at (abs(D),500) size 100x100
}`;
const LET = SRC.indexOf("D =");
const IN_BOX = SRC.indexOf("(D") + 1;
const HALL = SRC.indexOf("hall");
const BOX = { start: SRC.indexOf("box"), end: SRC.indexOf("box") + "box (D,0)".length };

const num = (value: number) => ({ t: "num", value });
type Loose = Record<string, any>;

/** Reads `box (x,y)` as the grammar does; each fault below changes one thing about it. */
function box(ctx: any): Loose {
  const { line } = ctx.eatKeyword("box");
  return { kind: "box", id: "", line, at: ctx.parsePoint() };
}
const plugin = (over: Loose): ElementDef =>
  ({
    kind: "box",
    keyword: "box",
    parse: box,
    idPrefix: () => "box",
    resolve: (n: any, ctx: any) => ({ kind: "box", id: ctx.id, span: n.span }),
    bounds: () => [],
    render: () => [],
    ...over,
  }) as unknown as ElementDef;

/** The requests an editor makes, a rename of a binding and of an id included. */
function editor(def: ElementDef) {
  const registry = createRegistry([def]);
  for (let at = 0; at <= SRC.length; at += 7) signatureHelp(SRC, at, registry);
  const seen = [LET, IN_BOX, HALL, BOX.start, SRC.length].map((at) => {
    completion(SRC, at, registry);
    definition(SRC, at, registry);
    return hover(SRC, at, registry);
  });
  refactorActions(SRC, { start: 0, end: SRC.length }, { plugins: [def] });
  return {
    hover: seen[0]?.contents,
    let: renameOutcome(SRC, LET, "Width", registry),
    id: renameOutcome(SRC, HALL, "foyer", registry),
  };
}
const report = (def: ElementDef) => describe(SRC, { plugins: [def], facts: ["depends"] }).depends;
const edited = (def: ElementDef) => impact(SRC, SRC.replace("D = 100", "D = 200"), { plugins: [def] });

const cycle: Loose = { t: "unary", op: "-" };
cycle.e = cycle;
const LONG = "x".repeat(200_000);
const boom = (): never => {
  throw new Error("plugin fault");
};
const trap = new Proxy({}, { get: boom, has: boom, ownKeys: boom });

group("a fault in what a plugin's `reads` declares", () => {
  const withSpan = (span: unknown) => (s: Loose) => ({ exprs: [{ ...s.at.x, span }] });
  /** `invalid`: the report refuses it too. The rest are the editor's alone: nothing else reads a span. */
  const faults: [string, (s: Loose) => unknown, boolean][] = [
    ["throws", boom, true],
    ["returns nothing", () => undefined, true],
    ["returns no array", () => ({ exprs: {} }), true],
    ["returns ids that are no array", (s) => ({ exprs: [s.at.x], ids: "hall" }), true],
    ["refers to itself", () => ({ exprs: [cycle] }), true],
    ["is a value that throws when read", () => ({ exprs: [trap] }), true],
    ["names an id of 200,000 characters", (s) => ({ exprs: [s.at.x], ids: [LONG] }), true],
    ["stands at NaN", withSpan({ start: NaN, end: NaN }), false],
    ["has a span that throws", withSpan(trap), false],
    ["has a name of 200,000 characters", (s) => ({ exprs: [{ ...s.at.x, name: LONG }] }), false],
    [
      "throws on the second read of a span",
      (s) => {
        let reads = 0;
        const span = () => (reads++ > 0 ? boom() : s.at.x.span);
        return { exprs: [Object.defineProperty({ t: "ref", name: "D" }, "span", { get: span })] };
      },
      false,
    ],
  ];
  it.each(faults)("%s", (_, reads, invalid) => {
    const def = plugin({ reads });
    const got = editor(def);
    expect(got.hover).toContain("let D");
    // `D` is written in the box, whose reads are unknown: no edit may leave it behind.
    expect(got.let).toBeNull();
    const unknown = report(def)?.unknown?.map((u) => u.reason) ?? [];
    expect(unknown).toEqual(invalid ? ["reads-invalid"] : []);
    expect(edited(def).ok).toBe(true);
  });

  it("none: the use in the plugin's statement is renamed, and the plan still compiles", () => {
    const def = plugin({ reads: (s: Loose) => ({ exprs: [s.at.x, s.at.y] }) });
    const got = editor(def);
    if (!got.let || !("edits" in got.let)) throw new Error("expected edits");
    expect(got.let.edits.map((e) => e.span.start)).toEqual([LET, IN_BOX, SRC.lastIndexOf("D)")]);
    const { output } = applyFixes(SRC, [{ title: "", applicability: "machine-applicable", edits: got.let.edits }]);
    expect(output).toContain("box (Width,0)");
    expect(compile(output, { plugins: [def] }).errors).toEqual([]);
    expect(got.id).toHaveProperty("edits");
    expect(report(def)?.unknown).toBeUndefined();
  });

  it("an id it declares still refuses that id's rename", () => {
    const got = editor(plugin({ reads: () => ({ exprs: [], ids: ["hall"] }) }));
    expect(got.id).toEqual({ refused: expect.stringContaining('the plugin statement `box` reads the id "hall"') });
  });
});

group("a plugin's `parse` that yields no statement", () => {
  /** Reads the statement's text, then hands back `out` in its place. */
  const instead = (out: () => unknown) => (ctx: any) => {
    box(ctx);
    return out();
  };
  const faults: [string, (ctx: any) => unknown][] = [
    ["throws", instead(boom)],
    ["returns nothing", instead(() => undefined)],
    ["returns null", instead(() => null)],
    ["returns an array", (ctx) => [box(ctx)]],
    ["returns a string", instead(() => "box")],
    ["returns a promise", async (ctx) => box(ctx)],
    ["returns a frozen node", (ctx) => Object.freeze(box(ctx))],
    ["returns a value that throws when read", instead(() => trap)],
  ];
  it.each(faults)("%s", (_, parse) => {
    const def = plugin({ parse });
    const got = editor(def);
    expect(got.hover).toContain("let D");
    expect(got.let).toBeNull();
    for (const r of [compile(SRC, { plugins: [def] }), describe(SRC, { plugins: [def], facts: ["depends"] })])
      expect(r.diagnostics.filter((d) => d.severity === "error")).toMatchObject([
        { code: "E_PARSE", message: "Invalid plugin statement", span: { start: BOX.start } },
      ]);
    expect(edited(def).ok).toBe(false);
  });
});

group("a built-in statement a plugin returns without its fields", () => {
  const as = (kind: string, over: Loose = {}) => plugin({ parse: (ctx: any) => ({ ...box(ctx), kind, ...over }) });
  const faults: [string, ElementDef][] = [
    ["a let without a value", as("let")],
    ["a let whose name is not written there", as("let", { name: "D", value: num(1) })],
    ["a let whose name throws", as("let", { name: trap, value: num(1) })],
    ["a loop without a name", as("for", { iter: num(1), body: [] })],
    ["a strip without rooms", as("strip", { gap: num(0) })],
    ["a strip with a hole for a room", as("strip", { gap: num(0), rooms: [null] })],
    [
      "a function whose parameters run past the text",
      as("let", { name: "f", value: { t: "fnlit", params: Array(500).fill("D"), body: num(1) } }),
    ],
    ["an id that throws", plugin({ parse: (ctx: any) => Object.defineProperty(box(ctx), "id", { get: boom }) })],
  ];
  it.each(faults)("%s", (_, def) => {
    const got = editor(def);
    expect(got.hover).toContain("let D");
    expect(got.let).toBeNull();
  });

  it("nested statements at NaN bind nothing in the editor", () => {
    const span = { start: NaN, end: NaN };
    const inner = { kind: "let", name: "D", value: num(1), line: 1, span };
    expect(editor(as("zone", { body: [inner] })).let).toBeNull();
  });
});

it("a plugin statement that throws when it is compared is reported as not compared", () => {
  const def = plugin({ parse: (ctx: any) => ({ ...box(ctx), extra: trap }) });
  const r = edited(def);
  expect(r.ok).toBe(true);
  expect(r.coverage.elements).toMatchObject({ status: "not_compared", reason: "budget" });
});

it("one request asks plugins for no more than one budget of reads", () => {
  const src = SRC.replace("box (D,0)", "box (D,0)\n".repeat(200));
  const share = new Array(MAX_EVAL_STEPS + 1).fill(num(1));
  let asked = 0;
  const def = plugin({
    reads: () => {
      asked++;
      return { exprs: share };
    },
  });
  expect(hover(src, LET, createRegistry([def]))?.contents).toContain("let D");
  expect(asked).toBe(1);
});

it.each([
  ["a rotated and mirrored component", "component c() { box (D,0) }\n  place c() as a at (0,0) rotate 90 mirror x"],
  ["a loop", "for i in 0..1 { box (D,i) }"],
  ["a zone", "zone z { box (D,0) }"],
  ["a branch not taken", "if false { box (D,0) }"],
])("a faulty plugin statement in %s neither throws nor is edited", (_, body) => {
  const src = `plan "P" {\n  units mm\n  let D = 100\n  ${body}\n}`;
  const at = src.indexOf("D =");
  const over = { transform: (e: Loose, ctx: any) => ({ ...e, id: ctx.id }) };
  const good = plugin({ ...over, reads: (s: Loose) => ({ exprs: [s.at.x, s.at.y] }) });
  expect(compile(src, { plugins: [good] }).errors).toEqual([]);
  expect(renameOutcome(src, at, "W", createRegistry([good]))).toMatchObject({
    edits: [{ span: { start: at } }, { span: { start: src.indexOf("(D") + 1 } }],
  });
  for (const fault of [
    { reads: boom },
    { reads: () => ({ exprs: [cycle] }) },
    { parse: (ctx: any) => (box(ctx).at ? boom() : 0) },
    { parse: (ctx: any) => ({ ...box(ctx), kind: "let", name: trap }) },
  ]) {
    const registry = createRegistry([plugin({ ...over, ...fault })]);
    expect(hover(src, at, registry)?.contents).toContain("let D");
    expect(renameOutcome(src, at, "W", registry)).toBeNull();
  }
});

/** What each reader of a plan says of it: none of them may throw. */
function everyReader(src: string, def: ElementDef) {
  const plugins = [def];
  lint(src, { plugins });
  expect(impact(src, src, { plugins }).ok).toBe(false);
  const errors = [compile(src, { plugins }), describe(src, { plugins, facts: ["depends"] })].map((r) =>
    r.diagnostics.filter((d) => d.severity === "error"),
  );
  expect(errors[1]).toEqual(errors[0]);
  return errors[0]!;
}

group("a statement the plan cannot be resolved with is an error at it, for every reader (review round 1)", () => {
  const as = (over: Loose) => plugin({ parse: (ctx: any) => ({ ...box(ctx), at: undefined, ...over }) });
  const size = { w: num(1), h: num(1) };
  const at = { x: num(0), y: num(0) };
  it.each<[string, Loose, string]>([
    ["a let without a value", { kind: "let", name: "X" }, "The `let` statement"],
    ["a loop without a range", { kind: "for", varName: "i", body: [] }, "The `for` statement"],
    ["a strip without rooms", { kind: "strip", gap: num(0) }, "The `strip` statement"],
    ["a column without a position", { kind: "column", size }, "has no usable `at`."],
    ["a column without a size", { kind: "column", at: { x: num(0), y: num(0) } }, "The `column` statement"],
    ["a room without a placement", { kind: "room", size }, "has no usable `at`, `polygon`, `circle`, `rel`, `seed`."],
    ["a fence with a hole in it", { kind: "fence", style: "x", points: [null] }, "The `fence` statement"],
    [
      "an escalator without its `dir`",
      { kind: "escalator", at: { x: num(0), y: num(0) }, size },
      "has no usable `dir`.",
    ],
    [
      "a ground without its surface",
      { kind: "outdoor", at: { x: num(0), y: num(0) }, size },
      "has no usable `surface`.",
    ],
    ["a void without a size", { kind: "void", at }, "has no usable `size`, `polygon`."],
    ["a room without a size", { kind: "room", at }, "has no usable `size`, `clear`, `polygon`, `circle`, `seed`."],
    ["a ground without a size", { kind: "outdoor", surface: "lawn", at }, "has no usable `size`, `polygon`."],
    ["a stair without a size", { kind: "stair", dir: "up", at }, "has no usable `size`, `pieces`."],
    [
      "a ground whose surface is undefined",
      { kind: "outdoor", surface: undefined, at, size },
      "has no usable `surface`.",
    ],
    ["a section without its name", { kind: "section", from: at, to: at, look: "north" }, "has no usable `name`."],
    [
      "a piece with no placement",
      { kind: "furniture", category: "bed" },
      "`at`, `against`, `againstEdge`, `place`, `polygon`, `back`.",
    ],
    [
      "a back line without its points",
      { kind: "furniture", category: "worktop", back: { depth: at.x } },
      "has no usable `back.points`.",
    ],
    [
      "a back line with a hole in its points",
      { kind: "furniture", category: "worktop", back: { points: [at, undefined], depth: at.x } },
      "has no usable `back.points[]`.",
    ],
    [
      "a back line without a depth",
      { kind: "furniture", category: "worktop", back: { points: [at, at] } },
      "has no usable `back.depth`.",
    ],
    ["a let inside a zone", { kind: "zone", body: [{ kind: "let", name: "X" }] }, "The `let` statement"],
    ["a zone without a body", { kind: "zone" }, "The `zone` statement the plugin returned has no usable `body`."],
    ["a kind nobody registered", { kind: "Box" }, 'No element of kind "Box" is registered.'],
    ["a kind on several lines", { kind: "B\n\tox" }, 'No element of kind "B ox" is registered.'],
    ["a kind that is a member of every object", { kind: "constructor" }, 'No element of kind "constructor"'],
  ])("%s", (_, over, hint) => {
    expect(everyReader(SRC, as(over))).toMatchObject([
      { code: "E_PARSE", message: "Invalid plugin statement", span: { start: BOX.start, end: BOX.start + 3 } },
    ]);
    expect(everyReader(SRC, as(over))[0]!.hints).toEqual([expect.stringContaining(hint)]);
    editor(as(over));
  });

  it("does no harm in a branch not taken, as before", () => {
    const src = SRC.replace("box (D,0)", "if false { box (D,0) }");
    for (const over of [{ kind: "let", name: "X" }, { kind: "Box" }]) {
      const r = compile(src, { plugins: [as(over)] });
      expect(r.errors).toEqual([]);
      expect(r.svg).not.toBe("");
    }
    // `impact()` compares the statements that were not run too.
    for (const over of [{ kind: "let", name: "X" }, { kind: "for", varName: "i", body: [] }, { kind: "strip" }]) {
      const inZone = { kind: "zone", body: [over] };
      for (const s of [over, inZone])
        expect(impact(src, src.replace("D = 100", "D = 200"), { plugins: [as(s)] }).ok).toBe(true);
    }
  });

  it("a stair whose `dir` is a word of the plugin's own is drawn, as before", () => {
    for (const kind of ["stair", "escalator"]) {
      const r = compile(SRC, { plugins: [as({ kind, dir: "both", at, size: { w: num(1000), h: num(3000) } })] });
      expect(r.errors).toEqual([]);
      expect(r.svg).toContain("A-FLOR-STRS");
    }
  });

  it("a ground whose surface is undefined is the same error beside an outside door", () => {
    const src = `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  door on w at 1000 width 900
  box (0,0)
}`;
    const ground = { kind: "outdoor", surface: undefined, at: { x: num(0), y: num(-2000) } };
    const errors = everyReader(src, as({ ...ground, size: { w: num(4000), h: num(2000) } }));
    expect(errors).toMatchObject([{ hints: [expect.stringContaining("no usable `surface`")] }]);
  });

  it.each<[string, (s: Loose) => unknown, string]>([
    ["null", () => null, "The plugin returned something that is not a statement"],
    ["a list", (s) => [s], "The plugin returned something that is not a statement"],
    ["a frozen statement", (s) => Object.freeze(s), "The statement the plugin returned is frozen"],
  ])("the hint for %s does not say the plugin threw", (_, make, hint) => {
    const def = plugin({ parse: (ctx: any) => make(box(ctx)) });
    expect(everyReader(SRC, def)).toMatchObject([{ code: "E_PARSE", hints: [expect.stringContaining(hint)] }]);
  });

  it("a built-in kind replaced with its own `resolve` may return any shape", () => {
    const column = plugin({
      kind: "column",
      parse: (ctx: any) => ({ ...box(ctx), kind: "column", at: undefined }),
      resolve: (n: any, ctx: any) => ({
        kind: "column",
        id: ctx.id,
        at: { x: 0, y: 0 },
        size: { w: 9, h: 9 },
        span: n.span,
      }),
    });
    const src = SRC.replace(/\n {2}column.*/, "");
    expect(compile(src, { plugins: [column] }).errors).toEqual([]);
    // Beside a statement that is refused, it is not: the one error is the other plugin's.
    const bad = { ...as({ kind: "let", name: "X" }), kind: "bad", keyword: "bad" };
    const both = compile(src.replace("box (D,0)", "box (D,0)\n  box (D,0)").replace("box", "bad"), {
      plugins: [
        column,
        {
          ...bad,
          parse: (ctx: any) =>
            ({ kind: "let", name: "X", line: ctx.eatKeyword("bad").line, at: ctx.parsePoint() }) as any,
        },
      ],
    });
    expect(both.errors).toHaveLength(1);
  });

  it("a throw that is no statement's fault still stands", () => {
    expect(() => compile(SRC, { plugins: [plugin({ resolve: boom })] })).toThrow("plugin fault");
  });
});

it.each(["plan", "block"])("a `parse` that reads nothing ends, in a %s body", (where) => {
  const src = where === "plan" ? SRC : SRC.replace("box (D,0)", "zone z { box (D,0) }");
  let calls = 0;
  const parse = (ctx: any) => {
    // Without the check the loop never ends: stop it here, as a statement that is read.
    if (++calls > 500) return box(ctx);
    return { kind: "box", id: "", at: { x: num(0), y: num(0) } };
  };
  const def = plugin({ parse });
  expect(hover(src, LET, createRegistry([def]))?.contents).toContain("let D");
  const r = compile(src, { plugins: [def] });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toMatchObject([
    { code: "E_PARSE", hints: ["The plugin for `box` read nothing of the source."] },
  ]);
  expect(calls).toBeLessThan(20);
});

it("a rename is refused when the plugin cannot resolve the renamed plan", () => {
  const def = plugin({
    resolve: (n: any, ctx: any) => {
      const hall = ctx.group().find((e: Loose) => e.id === "hall");
      return { kind: "box", id: ctx.id, span: n.span, at: hall.at };
    },
    reads: (s: Loose) => ({ exprs: [s.at.x] }),
  });
  expect(compile(SRC, { plugins: [def] }).errors).toEqual([]);
  expect(renameOutcome(SRC, HALL, "foyer", createRegistry([def]))).toEqual({
    refused: 'the plan could no longer be read with "foyer"',
  });
});

it("an id that throws after `ctx.parseIdOpt()` read one is an error at the statement", () => {
  const src = SRC.replace("box (D,0)", "box id=b1 (D,0)");
  const def = plugin({
    parse(ctx: any) {
      const { line } = ctx.eatKeyword("box");
      ctx.parseIdOpt();
      return Object.defineProperty({ kind: "box", line, at: ctx.parsePoint() }, "id", { get: boom });
    },
  });
  expect(hover(src, LET, createRegistry([def]))?.contents).toContain("let D");
  expect(renameOutcome(src, LET, "W", createRegistry([def]))).toBeNull();
  expect(everyReader(src, def)).toMatchObject([{ hints: [expect.stringContaining("plugin")] }]);
});

it("an id that throws without one is found once the plan cannot be resolved", () => {
  const def = plugin({ parse: (ctx: any) => Object.defineProperty(box(ctx), "id", { get: boom }) });
  expect(everyReader(SRC, def)).toMatchObject([
    { hints: ["The statement the plugin returned cannot be read: plugin fault"] },
  ]);
});

it.each<[string, () => unknown, string]>([
  ["its message", () => new Error("no such desk"), "no such desk"],
  ["a message on several lines", () => new Error("no\n\tsuch desk"), "no such desk"],
  ["a long message", () => new Error("x".repeat(100_000)), `${"x".repeat(200)}…`],
  ["a value that is no error", () => "no desk", "no desk"],
  ["a value that cannot be read", () => Object.create(null), "a value that cannot be read"],
])("the hint quotes what the plugin threw: %s", (_, thrown, text) => {
  const def = plugin({
    parse: (ctx: any) => {
      box(ctx);
      throw thrown();
    },
  });
  expect(everyReader(SRC, def)[0]!.hints).toEqual([`The plugin for \`box\` threw: ${text}`]);
});

it("a plugin that is a class instance with private fields is named too", () => {
  class Box {
    #n = 1;
    kind = "box";
    keyword = "box";
    parse(ctx: any) {
      return { ...box(ctx), kind: "let", name: "X" };
    }
    idPrefix() {
      return `box${this.#n}`;
    }
    contextual() {
      return this.#n === 1;
    }
    resolve = boom;
    render = () => [];
  }
  expect(everyReader(SRC, new Box() as unknown as ElementDef)[0]!.hints?.[0]).toContain("The `let` statement");
});

group("an imperial length, read as drawn and again as written", () => {
  const src = `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=hall at (0,0) size 4000x3000 label "Hall"
  box 3ft
}`;
  it.each(["parse", "resolve"])("a plugin whose `%s` refuses a fraction still has its plan read", (where) => {
    const seen: number[] = [];
    const whole = (at: string, mm: number) => {
      if (at !== where) return;
      seen.push(mm);
      if (!Number.isInteger(mm)) throw new Error("whole millimetres only");
    };
    const plugins = [
      plugin({
        parse(ctx: any) {
          const { line } = ctx.eatKeyword("box");
          const size = ctx.eatNumber();
          whole("parse", size);
          return { kind: "box", id: "", line, size };
        },
        resolve(n: any, ctx: any) {
          whole("resolve", n.size);
          return { kind: "box", id: ctx.id, span: n.span };
        },
      }),
    ];
    const errorsOf = (r: { diagnostics: { severity: string }[] }) =>
      r.diagnostics.filter((d) => d.severity === "error");
    expect(errorsOf(compile(src, { plugins }))).toEqual([]);
    expect(errorsOf(describe(src, { plugins }))).toEqual([]);
    expect(lint(src, { plugins }).filter((d) => d.severity === "error")).toEqual([]);
    expect(seen).toContain(914);
    expect(seen.some((mm) => !Number.isInteger(mm))).toBe(true);
  });
});
