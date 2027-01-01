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
