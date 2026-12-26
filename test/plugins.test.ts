/** T4.1 — cache key reflects plugin identity. */

import { resolvePlan, resolveAll } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import {
  BUILTIN_REGISTRY,
  compile,
  clearCache,
  createRegistry,
  describe as describePlan,
  diffPlans,
  hover,
  impact,
  lint,
  registerElement,
  rename,
} from "../src/index.js";
import type {
  DependsUnknown,
  ElementDef,
  ElementReads,
  ImpactUnknown,
  ParseCtx,
  ResolveCtx,
  RenderCtx,
} from "../src/index.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { evaluateIn, evaluatorOf, markNativeEvaluator } from "../src/evaluator.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { link } from "../src/import.js";
import { droppedForErrorValue } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { NULL_WORLD } from "../src/world.js";

/**
 * A genuine third-party element added with ZERO core edits: `tree (x,y) r <n>`
 * draws a green diamond. It introduces a NEW `kind` ("tree") and a new keyword,
 * and casts its custom node at the parse/resolve boundary (the normal plugin
 * experience — the core only ever calls the def's own methods + reads .kind/.id).
 */
function makeTreePlugin(): ElementDef {
  return registerElement({
    kind: "tree",
    keyword: "tree",
    parse(ctx: ParseCtx) {
      const kw = ctx.eatKeyword("tree");
      const at = ctx.parsePoint();
      ctx.eatKeyword("r");
      const r = ctx.parseExpr();
      // Custom node shape; the core treats it opaquely (reads only .kind/.id/.span).
      return { kind: "tree", id: "", at, r, line: kw.line } as any;
    },
    idPrefix: () => "tree",
    resolve(node: any, ctx: ResolveCtx) {
      const at = ctx.snapPt(ctx.evalPt(node.at));
      const r = ctx.snap(ctx.evaluate(node.r));
      return { kind: "tree", id: ctx.id, at, r, span: node.span } as any;
    },
    bounds(resolved: any) {
      const { at, r } = resolved;
      return [
        { x: at.x - r, y: at.y - r },
        { x: at.x + r, y: at.y + r },
      ];
    },
    render(resolved: any, _ctx: RenderCtx) {
      const { at, r } = resolved;
      const pts = [
        { x: at.x, y: at.y - r },
        { x: at.x + r, y: at.y },
        { x: at.x, y: at.y + r },
        { x: at.x - r, y: at.y },
      ];
      return [
        {
          layer: "furniture",
          prim: { t: "polygon", pts },
          paint: { fill: "#2e7d32", stroke: "#1b5e20", width: 10 },
        },
      ];
    },
  });
}

const SRC = `plan "P" {
  units mm
  grid 50
  room at (0,0) size 4000x3000 label "R"
  tree (1000,1000) r 400
}`;

describe("T4.1 — third-party element via { plugins }", () => {
  it("compiles a new element with zero core edits and emits its primitive", () => {
    const tree = makeTreePlugin();
    const { svg, errors } = compile(SRC, { plugins: [tree], noCache: true });
    expect(errors).toEqual([]);
    expect(svg.startsWith("<svg")).toBe(true);
    // The diamond fill colour the plugin emitted is present in the SVG.
    expect(svg).toContain("#2e7d32");
  });

  it("is an error WITHOUT the plugin (proves the keyword isn't a core builtin)", () => {
    const { errors } = compile(SRC, { noCache: true });
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => /tree/i.test(e.message) || /unknown/i.test(e.message))).toBe(true);
  });

  it("does not mutate global state: a plugin compile never leaks into a later plain compile", () => {
    const tree = makeTreePlugin();
    compile(SRC, { plugins: [tree], noCache: true });
    const { errors } = compile(SRC, { noCache: true });
    expect(errors.length).toBeGreaterThan(0); // 'tree' is unknown again
  });

  it("registerElement rejects a malformed def", () => {
    // @ts-expect-error missing required methods
    expect(() => registerElement({ kind: "x", keyword: "x" })).toThrow();
  });
});

/**
 * `ResolveCtx.evaluate` is the evaluator; the old member name is kept as a deprecated alias for
 * third-party plugins (ADR 0018: the public surface is append-only, a removal is a MAJOR). The
 * alias is read here by element access or through a variable, never as a call written after a dot,
 * so this file holds no text a dynamic-code scanner reads as a call to the global evaluator
 * (`test/no-dynamic-code.test.ts`).
 */
describe("ResolveCtx.evaluate and its deprecated alias", () => {
  const OLD = "eval" as const;
  type Expr = Parameters<ResolveCtx["evaluate"]>[0];

  /** The tree plugin written the old way: it calls the alias (`ctx[OLD]`), not `evaluate`. */
  function oldStyleTree(seen: ResolveCtx[]): ElementDef {
    const def = makeTreePlugin();
    return registerElement({
      ...def,
      resolve(node: any, ctx: ResolveCtx) {
        seen.push(ctx);
        const legacy = ctx[OLD];
        return {
          kind: "tree",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          r: ctx.snap(legacy(node.r)),
          span: node.span,
        } as any;
      },
    });
  }

  it("the alias is the same function as `evaluate`", () => {
    const seen: ResolveCtx[] = [];
    compile(SRC, { plugins: [oldStyleTree(seen)], noCache: true });
    expect(seen.length).toBeGreaterThan(0);
    for (const ctx of seen) {
      expect(typeof ctx.evaluate).toBe("function");
      expect(ctx[OLD]).toBe(ctx.evaluate);
    }
  });

  it("a plugin written against the alias draws byte for byte what one written against `evaluate` draws", () => {
    const a = compile(SRC, { plugins: [makeTreePlugin()], noCache: true });
    const b = compile(SRC, { plugins: [oldStyleTree([])], noCache: true });
    expect(b.errors).toEqual([]);
    expect(b.svg).toBe(a.svg);
  });

  it("type level: old-style reads and a method-syntax mock still type-check against ResolveCtx", () => {
    // A plugin that reads the alias with a dot (the old style) type-checks: `ctx.eval` is
    // `(e: Expr) => number`. Written through a variable so no call follows the name.
    const readAlias = (ctx: ResolveCtx): ((e: Expr) => number) => ctx.eval;
    // An object-literal mock that implements the alias with METHOD syntax (as one written before
    // `evaluate` existed would) is still assignable; the computed key keeps the text free of the
    // scanned call pattern.
    const mock: Pick<ResolveCtx, "evaluate" | "eval"> = {
      evaluate(_e: Expr) {
        return 1;
      },
      [OLD](_e: Expr) {
        return 2;
      },
    };
    expect(readAlias(mock as ResolveCtx)({} as Expr)).toBe(2);
    expect(mock.evaluate({} as Expr)).toBe(1);
  });

  it("type level: the alias stays a METHOD, so a narrower-parameter implementation is assignable (as before)", () => {
    // A method's parameter checks bivariantly; a function-typed property's would not, and this
    // assignment would then fail under strictFunctionTypes. Before `evaluate` existed the member
    // was a method, and it still is.
    type NumExpr = Extract<Expr, { t: "num" }>;
    const narrow: Pick<ResolveCtx, "eval"> = { eval: (e: NumExpr) => e.value };
    const legacy = narrow[OLD];
    expect(legacy({ t: "num", value: 7 })).toBe(7);
  });
});

/**
 * A plugin may wrap a built-in element and hand it a context of its own. Before `evaluate`
 * existed a wrapper replaced the old member and the built-in honoured it; it still does, and a
 * wrapper that replaces `evaluate` is honoured too (`evaluatorOf`, `src/evaluator.ts`).
 */
describe("a plugin wrapping a built-in can replace either evaluator member", () => {
  const OLD = "eval" as const;
  type Expr = Parameters<ResolveCtx["evaluate"]>[0];
  const COLUMN = BUILTIN_DEFS.find((d) => d.kind === "column")!;
  const PLAN = `plan "P" {
  units mm
  grid 50
  room at (0,0) size 4000x3000 label "R"
  column at (1000,1000) size 300x300
}`;
  /** `column`, resolved by the built-in with the context `wrap` makes of the one it is given. */
  const wrapped = (wrap: (ctx: ResolveCtx) => ResolveCtx): ElementDef =>
    registerElement({ ...COLUMN, resolve: (node, ctx) => COLUMN.resolve(node, wrap(ctx)) });
  /** Compile {@link PLAN} with `plugins`, asserting it has no error. */
  const compileWith = (plugins: ElementDef[]) => {
    const r = compile(PLAN, { plugins, noCache: true });
    expect(r.errors).toEqual([]);
    return r;
  };

  it("unwrapped: a plain compile and a pass-through wrapper draw the same bytes", () => {
    const plain = compile(PLAN, { noCache: true });
    expect(plain.errors).toEqual([]);
    expect(plain.svg).toContain("<svg");
    expect(compileWith([wrapped((ctx) => ({ ...ctx }))]).svg).toBe(plain.svg);
  });

  it("a wrapper that replaces only the old member is honoured (as it was before `evaluate`)", () => {
    const plain = compile(PLAN, { noCache: true }).svg;
    const doubled = compileWith([wrapped((ctx) => ({ ...ctx, [OLD]: (e: Expr) => 2 * ctx[OLD](e) }))]).svg;
    expect(doubled).not.toBe(plain);
    // Doubling the written size is the same drawing as writing it doubled.
    const written = compile(PLAN.replace("size 300x300", "size 600x600"), { noCache: true }).svg;
    expect(doubled).toBe(written);
  });

  it("a wrapper that replaces only `evaluate` is honoured", () => {
    const doubled = compileWith([wrapped((ctx) => ({ ...ctx, evaluate: (e: Expr) => 2 * ctx.evaluate(e) }))]).svg;
    const written = compile(PLAN.replace("size 300x300", "size 600x600"), { noCache: true }).svg;
    expect(doubled).toBe(written);
  });

  it("the rule, member by member (`evaluatorOf`)", () => {
    const native = markNativeEvaluator((_e: Expr) => 0);
    const a = (_e: Expr) => 1;
    const b = (_e: Expr) => 2;
    const pick = (evaluate: unknown, legacy: unknown) => evaluatorOf({ evaluate, [OLD]: legacy });
    expect(pick(a, undefined)).toBe(a); // only one is a function: that one
    expect(pick(undefined, b)).toBe(b);
    expect(pick(native, native)).toBe(native); // the same function: it
    expect(pick(native, b)).toBe(b); // different: the one that is not the compiler's
    expect(pick(a, native)).toBe(a);
    expect(pick(a, b)).toBe(a); // neither is the compiler's: `evaluate`
    const otherNative = markNativeEvaluator((_e: Expr) => 0);
    expect(pick(native, otherNative)).toBe(native); // both are, different: `evaluate`
    // Called on the context, as a member call is.
    const host = {
      scale: 3,
      evaluate(this: { scale: number }, _e: Expr) {
        return this.scale;
      },
    };
    expect(evaluateIn(host, { t: "num", value: 0 })).toBe(3);
  });

  it("the old member set to another resolve's compiler evaluator is NOT honoured: the built-in uses `evaluate`", () => {
    // Both members are then the compiler's and differ, so `evaluatorOf` takes `evaluate` (rule 4 in
    // `src/evaluator.ts`): the column draws this plan's 300, where a built-in that read the old
    // member, as every one did before `evaluate` existed, drew the other plan's 600.
    const sized = (n: number) =>
      PLAN.replace("grid 50\n", `grid 50\n  let S = ${n}\n`).replace("size 300x300", "size S x S");
    const compileSized = (n: number, plugins: ElementDef[] = []) => {
      const r = compile(sized(n), { plugins, noCache: true });
      expect(r.errors).toEqual([]);
      return r.svg;
    };
    // The 600 plan's own evaluator, taken from its resolve by a pass-through wrapper.
    let captured: ResolveCtx["evaluate"] | undefined;
    compileSized(600, [
      wrapped((ctx) => {
        captured = ctx.evaluate;
        return ctx;
      }),
    ]);
    const other = captured!;
    const plain300 = compileSized(300);
    const plain600 = compileSized(600);
    expect(plain300).not.toBe(plain600);
    expect(compileSized(300, [wrapped((ctx) => ({ ...ctx, [OLD]: other }))])).toBe(plain300);
    // It really is the 600 plan's: handed as both members (rule 2) it draws 600.
    expect(compileSized(300, [wrapped((ctx) => ({ ...ctx, evaluate: other, [OLD]: other }))])).toBe(plain600);
  });

  it("a context with only the old member (no `evaluate`) compiles, nothing thrown", () => {
    const plain = compile(PLAN, { noCache: true }).svg;
    const onlyOld = (ctx: ResolveCtx): ResolveCtx => {
      const { evaluate: _drop, ...rest } = ctx;
      return rest as ResolveCtx;
    };
    let svg = "";
    expect(() => {
      svg = compileWith([wrapped(onlyOld)]).svg;
    }).not.toThrow();
    expect(svg).toBe(plain);
  });
});

describe("T4.1 — cache key reflects plugin identity", () => {
  it("same plugins array → cache HIT (identical result object)", () => {
    clearCache();
    const tree = makeTreePlugin();
    const a = compile(SRC, { plugins: [tree] });
    const b = compile(SRC, { plugins: [tree] });
    expect(a).toBe(b); // reference equality = served from cache
  });

  it("a distinct (but equal) plugin object → cache MISS (no cross-plugin bleed)", () => {
    clearCache();
    const a = compile(SRC, { plugins: [makeTreePlugin()] });
    const b = compile(SRC, { plugins: [makeTreePlugin()] });
    expect(a).not.toBe(b); // different object identity → distinct key
    expect(a.svg).toBe(b.svg); // ...but the output is still identical (determinism)
  });

  it("plain compile (no plugins) is unaffected and still cached", () => {
    clearCache();
    const plain = `plan "P" { units mm grid 50 room at (0,0) size 4000x3000 label "R" }`;
    const a = compile(plain);
    const b = compile(plain);
    expect(a).toBe(b);
  });
});

/**
 * AF27: what a plugin's element depends on. The core cannot read a plugin's own node, so the
 * element says what its statement reads (`ElementDef.reads`), or the dependency facts list it as
 * unknown with its span. Nothing that reads dependencies throws on it, and an empty list never
 * stands in for "depends on nothing" unless the plugin declared exactly that.
 */
describe("AF27 — a plugin element's dependencies and edit preview", () => {
  const BASE = `plan "P" {
  units mm
  grid 50
  room id=a at (0,0) size 4000x3000 label "R"
  tree (1000,1000) r 400
}`;
  const TREE = "tree (1000,1000) r 400";
  /** The three edits of the card: the radius, a parameter inserted and read, only the room. */
  const RADIUS = BASE.replace("r 400", "r 600");
  const PARAM = BASE.replace("  room id=a", "  let T = 600\n  room id=a").replace("r 400", "r T");
  const ROOM = BASE.replace("4000x3000", "4500x3000");
  const legacy = makeTreePlugin();
  /** What the tree's statement reads: its point and its radius. */
  const treeReads = (n: any): ElementReads => ({ exprs: [n.at.x, n.at.y, n.r] });
  /** The same tree, declaring what it reads. */
  const declared = registerElement({ ...makeTreePlugin(), reads: treeReads });
  /** A tree with a written id (`tree id=t1 (x,y) r n`), so a lock can name it. */
  const named = (reads: boolean): ElementDef =>
    registerElement({
      ...makeTreePlugin(),
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("tree");
        const id = ctx.parseIdOpt();
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "tree", id, at, r: ctx.parseExpr(), line: kw.line } as any;
      },
      ...(reads ? { reads: treeReads } : {}),
    });
  const depends = (src: string, plugins: ElementDef[]) => describePlan(src, { plugins, facts: ["depends"] }).depends!;
  const ids = (xs: ReadonlyArray<{ id?: string; name: string }>) => xs.map((x) => x.id ?? x.name);

  it("nothing that reads dependencies throws on a plugin element, declared or not", { timeout: 60_000 }, () => {
    // A typo poisons room `a`: the resolver then sweeps what reads it, through every statement.
    const poisoned = BASE.replace("size 4000x3000", "size wdth x 3000");
    for (const tree of [legacy, declared, named(false), named(true)]) {
      const plugins = [tree];
      for (const src of [BASE, RADIUS, PARAM, ROOM, poisoned]) {
        expect(() => compile(src, { plugins, noCache: true })).not.toThrow();
        expect(() => describePlan(src, { plugins })).not.toThrow();
        expect(() => describePlan(src, { plugins, facts: ["depends"] })).not.toThrow();
        expect(() => diffPlans(BASE, src, { plugins })).not.toThrow();
        expect(() => impact(BASE, src, { plugins, lock: ["a", "tree_1", "t1", "nope"] })).not.toThrow();
      }
      expect(compile(poisoned, { plugins, noCache: true }).errors.length).toBeGreaterThan(0);
    }
  });

  it("a plugin that declares no reads: no row with empty lists, but an unknown entry with its span", () => {
    const d = depends(BASE, [legacy]);
    expect(d.elements.map((e) => e.id)).toEqual(["a"]);
    const start = BASE.indexOf(TREE);
    const unknown: DependsUnknown[] = [
      { id: "tree_1", kind: "tree", reason: "reads-undeclared", span: [start, start + TREE.length] },
    ];
    expect(d.unknown).toEqual(unknown);
    // Declared, the same tree has a row: here its lists are empty because it reads only literals.
    const proven = depends(BASE, [declared]);
    expect(proven.unknown).toBeUndefined();
    expect(proven.elements).toContainEqual({ id: "tree_1", kind: "tree", on: [], params: [], axes: [] });
  });

  it("declared reads become params, datum rooms and axes, as a built-in's expressions do", () => {
    const src = PARAM.replace("tree (1000,1000)", "tree (a.cx, axis.1)").replace(
      "  grid 50\n",
      "  grid 50\n  axes { x at 0, 1000 y at 0, 1000 }\n",
    );
    expect(describePlan(src).ok, "without the plugin `tree` is not a statement").toBe(false);
    const d = depends(src, [declared]);
    expect(d.unknown).toBeUndefined();
    expect(d.elements.find((e) => e.id === "tree_1")).toEqual({
      id: "tree_1",
      kind: "tree",
      on: ["a"],
      params: ["T"],
      axes: ["1"],
    });
    // `ids` it names outside an expression go to `on`, as written.
    const withIds = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: ["a"] }) });
    expect(depends(BASE, [withIds]).elements.find((e) => e.id === "tree_1")?.on).toEqual(["a"]);
  });

  it("legacy: each edit's preview names the tree as unknown, and never as held", () => {
    for (const [after, changed] of [
      [RADIUS, ["tree_1"]],
      [PARAM, ["tree_1"]],
      [ROOM, ["a"]],
    ] as const) {
      const r = impact(BASE, after, { plugins: [legacy] });
      expect(r.ok).toBe(true);
      expect(ids(r.changed)).toEqual(changed);
      expect(r.held).toEqual([]);
      expect(r.unknown?.map((u) => [u.id, u.reason])).toEqual([["tree_1", "reads-undeclared"]]);
      expect(r.summary).toContain("Unknown dependencies (1):");
    }
    // Nothing recorded reaches the tree, so its own edited statement is all the chain says.
    const t = impact(BASE, PARAM, { plugins: [legacy] }).changed[0]!;
    expect([t.why, t.root]).toEqual([[], "edited"]);
  });

  it("declared: the radius is its own edit, the parameter is the chain, the room is not its business", () => {
    const radius = impact(BASE, RADIUS, { plugins: [declared] });
    expect(radius.unknown).toBeUndefined();
    expect(radius.changed.map((c) => [c.id, c.change, c.root, c.why.length])).toEqual([
      ["tree_1", "changed", "edited", 0],
    ]);
    const before = PARAM.replace("T = 600", "T = 400");
    const param = impact(before, PARAM, { plugins: [declared] });
    expect(param.changed.map((c) => [c.id, c.root, c.why])).toEqual([
      ["tree_1", "let", [{ via: "param", name: "T", change: "400 → 600" }]],
    ]);
    // A tree at fixed coordinates does not follow the room: proven, so it is neither changed nor held.
    const room = impact(BASE, ROOM, { plugins: [declared] });
    expect([ids(room.changed), room.held, room.unknown]).toEqual([["a"], [], undefined]);
    // One that reads the room does: moved with its width, held when only its height changes.
    const onRoom = BASE.replace("tree (1000,1000)", "tree (a.cx, 1000)");
    const wider = impact(onRoom, onRoom.replace("4000x3000", "5000x3000"), { plugins: [declared] });
    expect(wider.changed.find((c) => c.id === "tree_1")).toMatchObject({
      change: "moved",
      why: [{ via: "on", name: "a", change: "resized" }],
    });
    const taller = impact(onRoom, onRoom.replace("4000x3000", "4000x3500"), { plugins: [declared] });
    expect(taller.held).toEqual([
      { name: "tree_1", id: "tree_1", kind: "tree", because: [{ via: "on", name: "a", change: "resized" }] },
    ]);
  });

  it("a lock on a plugin element cannot pass by mistake", () => {
    const BASE_T1 = BASE.replace("tree (", "tree id=t1 (");
    for (const reads of [false, true]) {
      const plugins = [named(reads)];
      const moved = impact(BASE_T1, BASE_T1.replace("r 400", "r 600"), { plugins, lock: ["t1"] }).lock!;
      expect(moved.ok).toBe(false);
      expect(moved.violations.map((v) => [v.code, v.id, v.change])).toEqual([
        ["E_LOCKED_ELEMENT_CHANGED", "t1", "changed"],
      ]);
      const start = BASE_T1.indexOf("tree id=t1");
      expect(moved.violations[0]!.before?.span[0]).toBe(start);
      // The room alone changed: the locked tree did not.
      expect(impact(BASE_T1, BASE_T1.replace("4000x3000", "4500x3000"), { plugins, lock: ["t1"] }).lock?.ok).toBe(true);
      // An assigned id, and a name nothing carries, are refused rather than passed.
      const refused = impact(BASE, RADIUS, { plugins, lock: ["tree_1", "nope"] }).lock!;
      expect(refused.ok).toBe(false);
      expect(refused.refused.map((f) => [f.code, f.id, f.before?.span[0]])).toEqual([
        ["E_LOCK_UNNAMED", "tree_1", BASE.indexOf(TREE)],
        ["E_LOCK_UNNAMED", "nope", undefined],
      ]);
    }
  });

  it("the no-plugin control and native diagnostics are what they were without a plugin", () => {
    const control = BASE.replace(`  ${TREE}\n`, "");
    for (const tree of [legacy, declared]) {
      const plugins = [tree];
      expect(JSON.stringify(depends(control, plugins))).toBe(JSON.stringify(depends(control, [])));
      expect(depends(control, plugins).unknown).toBeUndefined();
      expect(compile(control, { plugins, noCache: true }).diagnostics).toEqual(
        compile(control, { noCache: true }).diagnostics,
      );
      expect(JSON.stringify(impact(control, control.replace("4000x3000", "4500x3000"), { plugins }))).toBe(
        JSON.stringify(impact(control, control.replace("4000x3000", "4500x3000"))),
      );
    }
  });
  /** A `column` replaced by a round one (`column at (x,y) r <n>`): no `size` in its node. */
  const roundColumn = (reads: boolean): ElementDef =>
    registerElement({
      ...makeTreePlugin(),
      kind: "column",
      keyword: "column",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("column");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "column", id: "", at, r: ctx.parseExpr(), line: kw.line } as any;
      },
      idPrefix: () => "column",
      resolve(node: any, ctx: ResolveCtx) {
        return {
          kind: "column",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          r: ctx.snap(ctx.evaluate(node.r)),
          span: node.span,
        } as any;
      },
      ...(reads ? { reads: treeReads } : {}),
    });

  it("a replaced built-in kind is opaque too: unknown without `reads`, read through it with", {
    timeout: 60_000,
  }, () => {
    const COL = "column at (1000,1000) r 200";
    const src = BASE.replace(TREE, COL);
    const typo = src.replace("size 4000x3000", "size wdth x 3000");
    const start = src.indexOf(COL);
    for (const plugins of [[roundColumn(false)], [roundColumn(true)]]) {
      for (const s of [src, typo]) {
        expect(() => compile(s, { plugins, noCache: true })).not.toThrow();
        expect(() => describePlan(s, { plugins, facts: ["depends"] })).not.toThrow();
        expect(() => lint(s, { plugins })).not.toThrow();
        expect(() => impact(src, s, { plugins, lock: ["column_1"] })).not.toThrow();
      }
      // With an error nothing resolves, so nothing is compared or listed: the error is the report.
      const failed = impact(src, typo, { plugins });
      expect([failed.ok, failed.unknown, failed.diagnostics.broke.map((d) => d.code)]).toEqual([
        false,
        undefined,
        ["E_UNKNOWN_REF"],
      ]);
    }
    const legacy = depends(src, [roundColumn(false)]);
    expect(legacy.elements.map((e) => e.id)).toEqual(["a"]);
    expect(legacy.unknown).toEqual([
      { id: "column_1", kind: "column", reason: "reads-undeclared", span: [start, start + COL.length] },
    ]);
    const after: ImpactUnknown[] = [
      { id: "column_1", kind: "column", reason: "reads-undeclared", span: [start, start + COL.length], side: "after" },
    ];
    expect(impact(src, src.replace("r 200", "r 300"), { plugins: [roundColumn(false)] }).unknown).toEqual(after);
    const declared = depends(src, [roundColumn(true)]);
    expect(declared.unknown).toBeUndefined();
    expect(declared.elements).toContainEqual({ id: "column_1", kind: "column", on: [], params: [], axes: [] });
  });

  it("a plugin whose `resolve` drops `span` is unknown as `no-statement`, with no span", () => {
    const spanless = registerElement({
      ...makeTreePlugin(),
      resolve(node: any, ctx: ResolveCtx) {
        return {
          kind: "tree",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          r: ctx.snap(ctx.evaluate(node.r)),
        } as any;
      },
      reads: treeReads,
    });
    expect(depends(BASE, [spanless]).unknown).toEqual([{ id: "tree_1", kind: "tree", reason: "no-statement" }]);
    expect(impact(BASE, RADIUS, { plugins: [spanless] }).unknown).toEqual([
      { id: "tree_1", kind: "tree", reason: "no-statement", side: "after" },
    ]);
  });

  it("a malformed `reads` is `reads-invalid`, never a bogus id in `on`, never a throw", () => {
    const start = BASE.indexOf(TREE);
    const invalid: DependsUnknown[] = [
      { id: "tree_1", kind: "tree", reason: "reads-invalid", span: [start, start + TREE.length] },
    ];
    const withReads = (reads: (n: any) => unknown): ElementDef[] => [
      registerElement({ ...makeTreePlugin(), reads: reads as ElementDef["reads"] }),
    ];
    for (const reads of [
      () => ({ exprs: [5] }),
      () => ({ exprs: "r" }),
      () => null,
      (n: any) => ({ exprs: [n.r], ids: ["ghost"] }),
      (n: any) => ({ exprs: [n.r], ids: [7] }),
      () => {
        throw new Error("a plugin's own bug");
      },
    ]) {
      expect(depends(BASE, withReads(reads)).unknown).toEqual(invalid);
      expect(impact(BASE, RADIUS, { plugins: withReads(reads) }).unknown?.map((u) => u.reason)).toEqual([
        "reads-invalid",
      ]);
    }
    // An `undefined` entry (an optional clause not written) is skipped; a real id is kept.
    const optional = depends(
      BASE,
      withReads((n: any) => ({ exprs: [n.at.x, undefined, n.r, n.height], ids: ["a"] })),
    );
    expect(optional.unknown).toBeUndefined();
    expect(optional.elements.find((e) => e.id === "tree_1")?.on).toEqual(["a"]);
  });

  it("the error-value sweep: an evaluation that read the error value drops the tree; nothing proves a sweep", () => {
    const poisoned = (tree: string) =>
      BASE.replace("size 4000x3000", "size wdth x 3000").replace(
        TREE,
        `room id=b at (5000,0) size 3000x3000\n  ${tree}`,
      );
    const dropped = (src: string, plugins: ElementDef[]) => {
      const registry = createRegistry(plugins);
      const r = resolveAll(link(parse(src, registry).plan!, NULL_WORLD, registry).plan, registry, NULL_WORLD);
      return {
        dropped: [...droppedForErrorValue(r.ir)].sort(),
        codes: compile(src, { plugins, noCache: true }).diagnostics.map((d) => d.code),
      };
    };
    const declaredIds = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: ["a"] }) });
    for (const tree of [legacy, declared, declaredIds]) {
      // Positioned from the poisoned room: its own evaluation read the error value, so it went too,
      // and the only diagnostic is the typo's (AF3: nothing left names what went).
      expect(dropped(poisoned("tree (a.cx, 1000) r 400"), [tree])).toEqual({
        dropped: ["a", "tree_1"],
        codes: ["E_UNKNOWN_REF"],
      });
    }
    // At fixed coordinates: only a declared id takes it with the room; undeclared, nothing proves it.
    expect(dropped(poisoned(TREE), [legacy]).dropped).toEqual(["a"]);
    expect(dropped(poisoned(TREE), [declared]).dropped).toEqual(["a"]);
    expect(dropped(poisoned(TREE), [declaredIds]).dropped).toEqual(["a", "tree_1"]);
  });

  it("the error-value sweep charges what a plugin's `reads` declares to the step meter (RM9.287)", () => {
    // One more id than the whole plan's budget: the sweep reads every declared id, so the plan
    // must stop at E_STEP_LIMIT rather than walk a list no budget paid for.
    const poisoned = BASE.replace("size 4000x3000", "size wdth x 3000").replace(
      TREE,
      `room id=b at (5000,0) size 3000x3000\n  ${TREE}`,
    );
    const many = new Array<string>(MAX_EVAL_STEPS + 1).fill("a");
    const flood = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: many }) });
    const few = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: ["a"] }) });
    const codes = (plugins: ElementDef[]) =>
      compile(poisoned, { plugins, noCache: true }).diagnostics.map((d) => d.code);
    expect(codes([few])).toEqual(["E_UNKNOWN_REF"]);
    expect(codes([flood])).toContain("E_STEP_LIMIT");
  }, 60_000);

  it("the sweep charges a declared expression's own lists: a string's parts, a function's parameters (RM9.287)", () => {
    const poisoned = BASE.replace("size 4000x3000", "size wdth x 3000").replace(
      TREE,
      `room id=b at (5000,0) size 3000x3000\n  ${TREE}`,
    );
    const over = MAX_EVAL_STEPS + 1;
    const ref = { t: "ref", name: "a" };
    const declares = (expr: object) =>
      registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r, expr], ids: [] }) });
    const codes = (plugins: ElementDef[]) =>
      compile(poisoned, { plugins, noCache: true }).diagnostics.map((d) => d.code);
    // A handful of each is read as declared, and costs nothing visible.
    expect(codes([declares({ t: "fnlit", params: ["p"], body: ref })])).toEqual(["E_UNKNOWN_REF"]);
    expect(codes([declares({ t: "str", parts: ["s", ref] })])).toEqual(["E_UNKNOWN_REF"]);
    // One more entry than the budget, in either list: the plan stops at the step limit.
    expect(codes([declares({ t: "fnlit", params: new Array<string>(over).fill("p"), body: ref })])).toContain(
      "E_STEP_LIMIT",
    );
    expect(codes([declares({ t: "str", parts: new Array<string>(over).fill("s") })])).toContain("E_STEP_LIMIT");
  }, 60_000);

  it("a spanless element a new plugin kind resolves to a built-in kind proves nothing: no empty row (RM9.287)", () => {
    // `tree` resolves to a `column` and drops its span, so no statement can be found for it.
    const asColumn = registerElement({
      ...makeTreePlugin(),
      resolve: (node: any, ctx: ResolveCtx) =>
        ({ kind: "column", id: ctx.id, at: ctx.snapPt(ctx.evalPt(node.at)), size: { w: 300, h: 300 } }) as any,
    });
    const facts = describePlan(BASE, { plugins: [asColumn], facts: ["depends"] }).depends!;
    expect(facts.elements.map((e) => e.id)).not.toContain("tree_1");
    expect(facts.unknown).toEqual([{ id: "tree_1", kind: "column", reason: "no-statement" }]);
    // The core's own column, written in the plan, is still a row.
    const own = BASE.replace(TREE, "column id=c at (1000,1000) size 300x300");
    expect(describePlan(own, { facts: ["depends"] }).depends!.elements.map((e) => e.id)).toContain("c");
  }, 60_000);

  it("a plugin that freezes what it resolves still compiles: the core writes nothing to it (RM9.287)", () => {
    const frozen = registerElement({
      ...makeTreePlugin(),
      resolve: (node: any, ctx: ResolveCtx) =>
        Object.freeze({
          kind: "tree",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          r: ctx.snap(ctx.evaluate(node.r)),
          span: node.span,
        }) as any,
    });
    let out: ReturnType<typeof compile> | undefined;
    expect(() => {
      out = compile(BASE, { plugins: [frozen], noCache: true });
    }).not.toThrow();
    expect(out!.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  }, 60_000);

  it("LSP rename: a declared plugin's use is edited; an undeclared one's refuses the rename", () => {
    const src = PARAM;
    const at = src.indexOf("let T") + 4;
    const sites = (plugins: ElementDef[]) => rename(src, at, "U", createRegistry(plugins))?.map((e) => e.span.start);
    // Declared: the binding and its use inside the tree statement.
    expect(sites([declared])).toEqual([at, src.indexOf("r T") + 2]);
    // Undeclared: the use inside the tree cannot be seen, so no partial edit.
    expect(rename(src, at, "U", createRegistry([legacy]))).toBeNull();
    // A name the opaque statement never writes still renames.
    const elsewhere = BASE.replace("  room id=a", "  let W = 4000\n  room id=a").replace(
      "size 4000x3000",
      "size W x 3000",
    );
    const w = elsewhere.indexOf("let W") + 4;
    expect(rename(elsewhere, w, "V", createRegistry([legacy]))?.length).toBe(2);
  });

  it("malformed expressions in `reads` never throw: not in describe, impact, the LSP or compile()", {
    timeout: 60_000,
  }, () => {
    const cyclic: any = { t: "unary", op: "-" };
    cyclic.e = cyclic;
    const shared = { t: "num", value: 1 };
    const start = PARAM.indexOf("tree (");
    const typo = PARAM.replace("size 4000x3000", "size wdth x 3000");
    for (const bad of [
      { t: "bin", op: "+" },
      { t: "ref" },
      { t: "call", callee: "f" },
      cyclic,
      { t: "bin", op: "+", l: shared, r: shared },
    ]) {
      const plugins = [registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r, bad] }) })];
      expect(depends(PARAM, plugins).unknown?.map((u) => u.reason)).toEqual(["reads-invalid"]);
      expect(impact(BASE, PARAM, { plugins }).unknown?.map((u) => u.reason)).toEqual(["reads-invalid"]);
      const registry = createRegistry(plugins);
      expect(rename(PARAM, PARAM.indexOf("let T") + 4, "U", registry)).toBeNull();
      expect(() => hover(PARAM, start, registry)).not.toThrow();
      expect(compile(typo, { plugins, noCache: true }).diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
    }
  });

  it("LSP rename: an expression whose span lies outside its statement is never edited", () => {
    const outside = registerElement({
      ...makeTreePlugin(),
      reads: (n: any) => ({ exprs: [n.r, { t: "ref", name: "W", span: { start: 0, end: 1 } }] }),
    });
    const registry = createRegistry([outside]);
    expect(depends(PARAM, [outside]).unknown).toBeUndefined();
    // `T` is written in the statement: refused. `W` is not: renamed, and position 0 untouched.
    expect(rename(PARAM, PARAM.indexOf("let T") + 4, "U", registry)).toBeNull();
    const src = PARAM.replace("  room id=a", "  let W = 4000\n  room id=a").replace("size 4000x3000", "size W x 3000");
    const w = src.indexOf("let W") + 4;
    expect(rename(src, w, "V", registry)?.map((e) => e.span.start)).toEqual([w, src.indexOf("size W") + 5]);
  });

  it("LSP rename: a name written in an opaque statement's string (`{T}`) refuses the rename", () => {
    /** A tree with a label (`tree (x,y) r n label "<text>"`), its label an interpolated string. */
    const labelled = (reads: boolean): ElementDef =>
      registerElement({
        ...makeTreePlugin(),
        parse(ctx: ParseCtx) {
          const kw = ctx.eatKeyword("tree");
          const at = ctx.parsePoint();
          ctx.eatKeyword("r");
          const r = ctx.parseExpr();
          ctx.eatKeyword("label");
          return { kind: "tree", id: "", at, r, label: ctx.parseStringExpr(), line: kw.line } as any;
        },
        ...(reads ? { reads: (n: any) => ({ exprs: [n.at.x, n.at.y, n.r, n.label] }) } : {}),
      });
    const src = BASE.replace("  room id=a", "  let T = 600\n  room id=a").replace("r 400", 'r 400 label "{T}"');
    const at = src.indexOf("let T") + 4;
    expect(rename(src, at, "U", createRegistry([labelled(false)]))).toBeNull();
    // Declared, the use inside the string is an expression like any other: it is edited.
    expect(rename(src, at, "U", createRegistry([labelled(true)]))?.map((e) => e.span.start)).toEqual([
      at,
      src.indexOf("{T}") + 1,
    ]);
  });

  it("a wrapper keeping the built-in `resolve` is read as the built-in; a replacement with its own is not", () => {
    const furn = BUILTIN_REGISTRY.byKind.get("furniture")!;
    /** Draws through the built-in: the same `resolve`, so the core reads its node itself. */
    const wrapper = registerElement({ ...furn, render: (el, ctx) => furn.render(el, ctx) });
    /** Its own `resolve`, which pins every piece at one point, whatever room its clauses name. */
    const pinned = registerElement({
      ...furn,
      resolve: (n: any, ctx: ResolveCtx) =>
        furn.resolve(
          {
            ...n,
            againstEdge: undefined,
            room: undefined,
            at: { x: { t: "num", value: 5100 }, y: { t: "num", value: 100 } },
          },
          ctx,
        ),
    });
    const sweep = (src: string, plugins: ElementDef[]) => {
      const registry = createRegistry(plugins);
      const r = resolveAll(link(parse(src, registry).plan!, NULL_WORLD, registry).plan, registry, NULL_WORLD);
      return {
        dropped: [...droppedForErrorValue(r.ir)].sort(),
        ids: r.ir.elements.map((e) => e.id),
        codes: compile(src, { plugins, noCache: true }).diagnostics.map((d) => d.code),
      };
    };
    const plan = (body: string) =>
      `plan "P" {\n  units mm\n  grid 50\n  room id=a at (0,0) size wdth x 3000 label "R"\n${body}\n}`;
    // `in a` at fixed coordinates: the piece is the poisoned room's (the sweep's first guard).
    const inA = plan("  room id=b at (5000,0) size 3000x3000\n  furniture bed at (100,100) in a");
    // Against `b.right`, beside a `walls from rooms` that went with `a` (the second guard).
    const byRooms = plan(
      "  room id=b at (4000,0) size 3000x3000\n  walls from rooms exterior 200 partition 100 { open between a and b }\n" +
        "  furniture bed against b.right size 1500x2000",
    );
    for (const src of [inA, byRooms]) {
      expect(sweep(src, [wrapper])).toEqual(sweep(src, []));
      expect(sweep(src, []).dropped).toContain("bed_1");
      // Opaque: no `reads`, so nothing proves it read `a`, and the sweep leaves it.
      expect(sweep(src, [pinned]).dropped).not.toContain("bed_1");
      expect(sweep(src, [pinned]).ids).toContain("bed_1");
    }
    // The same rule in the dependency facts and the LSP: the wrapper's piece has the built-in's row.
    const healthy = inA.replace("wdth", "4000");
    expect(JSON.stringify(depends(healthy, [wrapper]))).toBe(JSON.stringify(depends(healthy, [])));
    expect(depends(healthy, [pinned]).unknown?.map((u) => [u.id, u.reason])).toEqual([["bed_1", "reads-undeclared"]]);
    // Every built-in def passed back as a plugin is still the core's: only the tree is unknown.
    expect(depends(BASE, [...BUILTIN_REGISTRY.order, legacy]).unknown?.map((u) => u.id)).toEqual(["tree_1"]);
    expect(JSON.stringify(depends(BASE, [...BUILTIN_REGISTRY.order, legacy]))).toBe(
      JSON.stringify(depends(BASE, [legacy])),
    );
  });

  it("a declared id naming nothing is invalid everywhere: the sweep takes none, the LSP refuses", () => {
    const poisoned = BASE.replace("size 4000x3000", "size wdth x 3000").replace(
      TREE,
      `room id=b at (5000,0) size 3000x3000\n  ${TREE}`,
    );
    const ghost = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: ["a", "ghost"] }) });
    const registry = createRegistry([ghost]);
    const r = resolveAll(link(parse(poisoned, registry).plan!, NULL_WORLD, registry).plan, registry, NULL_WORLD);
    expect([...droppedForErrorValue(r.ir)]).toEqual(["a"]);
    expect(depends(BASE, [ghost]).unknown?.map((u) => u.reason)).toEqual(["reads-invalid"]);
    expect(rename(PARAM, PARAM.indexOf("let T") + 4, "U", createRegistry([ghost]))).toBeNull();
  });

  it("lint draws with the compile's plugins: a plugin element adds no finding and never throws", {
    timeout: 60_000,
  }, () => {
    const control = BASE.replace(`  ${TREE}\n`, "");
    const codes = (src: string, plugins: ElementDef[]) => lint(src, { plugins }).map((d) => d.code);
    expect(codes(control, [])).toEqual(["W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
    expect(codes(BASE, [legacy])).toEqual(["W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
    // A replaced kind is measured and drawn by its own def: the built-in `column` would read a
    // `size` the round one has not, so a drafting rule drawing with the built-ins threw here.
    const round = BASE.replace(TREE, "column at (1000,1000) r 200");
    expect(codes(round, [roundColumn(false)])).toEqual(["W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
  });

  it("impact sees every field a plugin resolves: `clearSpan`, `_w`, a Map, a Set; a lock on it fails", () => {
    const BASE_T1 = BASE.replace("tree (", "tree id=t1 (");
    /** A tree that draws at a fixed radius and keeps the written one in `field`. */
    const keeping = (field: (v: number) => object): ElementDef =>
      registerElement({
        ...named(true),
        resolve(node: any, ctx: ResolveCtx) {
          const v = ctx.snap(ctx.evaluate(node.r));
          return {
            kind: "tree",
            id: ctx.id,
            at: ctx.snapPt(ctx.evalPt(node.at)),
            r: 300,
            ...field(v),
            span: node.span,
          } as any;
        },
      });
    for (const field of [
      (v: number) => ({ clearSpan: v }),
      (v: number) => ({ _w: v }),
      (v: number) => ({ m: new Map([["r", v]]) }),
      (v: number) => ({ s: new Set([v]) }),
    ]) {
      const plugins = [keeping(field)];
      const moved = impact(BASE_T1, BASE_T1.replace("r 400", "r 600"), { plugins, lock: ["t1"] });
      expect(moved.changed.map((c) => c.id)).toEqual(["t1"]);
      expect(moved.lock?.violations.map((v) => [v.code, v.id])).toEqual([["E_LOCKED_ELEMENT_CHANGED", "t1"]]);
      // Its span is the core's bookkeeping: moved by a line above it, the tree is unchanged.
      const shifted = impact(BASE_T1, BASE_T1.replace("  tree", "  # a note\n  tree"), { plugins, lock: ["t1"] });
      expect([shifted.changed, shifted.lock?.ok]).toEqual([[], true]);
    }
  });

  /** A `furniture` a plugin resolves itself (`furniture at (x,y) k <n>`), with no written id: the
   *  built-in fields, and `k`'s value kept in `field`. `reads` declared only when asked. */
  const ownFurniture = (field: (v: number) => object, reads: boolean): ElementDef =>
    registerElement({
      ...makeTreePlugin(),
      kind: "furniture",
      keyword: "furniture",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("furniture");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("k");
        return { kind: "furniture", id: "", at, k: ctx.parseExpr(), line: kw.line } as any;
      },
      idPrefix: () => "furniture",
      resolve(node: any, ctx: ResolveCtx) {
        return {
          kind: "furniture",
          id: ctx.id,
          category: "chair",
          at: ctx.snapPt(ctx.evalPt(node.at)),
          size: { w: 500, h: 500 },
          r: 300,
          ...field(ctx.snap(ctx.evaluate(node.k))),
          span: node.span,
        } as any;
      },
      ...(reads ? { reads: (n: any): ElementReads => ({ exprs: [n.at.x, n.at.y, n.k] }) } : {}),
    });

  it("impact sees every field of an unnamed plugin furniture, written or from a `let`; never held", () => {
    const piece = BASE.replace(TREE, "furniture at (1000,1000) k 400");
    const fromLet = BASE.replace("  room id=a", "  let K = 400\n  room id=a").replace(
      TREE,
      "furniture at (1000,1000) k K",
    );
    for (const field of [
      (v: number) => ({ clearSpan: v }),
      (v: number) => ({ _w: v }),
      (v: number) => ({ m: new Map([["k", v]]) }),
      (v: number) => ({ s: new Set([v]) }),
    ]) {
      const plugins = [ownFurniture(field, true)];
      const written = impact(piece, piece.replace("k 400", "k 600"), { plugins });
      expect(written.changed.map((c) => c.id)).toEqual(["furniture_1"]);
      expect(written.held.map((h) => h.id)).not.toContain("furniture_1");
      const bound = impact(fromLet, fromLet.replace("K = 400", "K = 600"), { plugins });
      expect(bound.changed.map((c) => c.id)).toEqual(["furniture_1"]);
      expect(bound.held.map((h) => h.id)).not.toContain("furniture_1");
      // A line above it moves only its span: the piece is unchanged.
      expect(impact(piece, piece.replace("  furniture", "  # a note\n  furniture"), { plugins }).changed).toEqual([]);
    }
  });

  it("`unknown` follows the furniture pairing: the removed piece is listed, the kept one once", () => {
    const plugins = [ownFurniture((v) => ({ clearSpan: v }), false)];
    const two = BASE.replace(TREE, "furniture at (1000,1000) k 400\n  furniture at (2500,1000) k 500");
    const one = BASE.replace(TREE, "furniture at (2500,1000) k 500");
    expect(impact(two, one, { plugins }).unknown?.map((u) => [u.id, u.side, u.reason])).toEqual([
      ["furniture_1", "after", "reads-undeclared"],
      ["furniture_1", "before", "reads-undeclared"],
    ]);
  });

  it("the dependency facts never read a replaced built-in's resolved shape: no throw, no contacts", () => {
    /** A round piece of furniture (`furniture at (x,y) r <n>`), declaring its reads. Since RM-D331 it
     *  carries the fields the core reads for a piece (`category`, `size`: `E_PLUGIN_SHAPE` refuses one
     *  without, `test/plugin-shape.test.ts`); its own `r` is still a field the facts never read. */
    const roundFurniture = registerElement({
      ...makeTreePlugin(),
      kind: "furniture",
      keyword: "furniture",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("furniture");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "furniture", id: "", at, r: ctx.parseExpr(), line: kw.line } as any;
      },
      idPrefix: () => "furniture",
      resolve(node: any, ctx: ResolveCtx) {
        const r = ctx.snap(ctx.evaluate(node.r));
        return {
          kind: "furniture",
          id: ctx.id,
          category: "table",
          at: ctx.snapPt(ctx.evalPt(node.at)),
          size: { w: 2 * r, h: 2 * r },
          r,
          span: node.span,
        } as any;
      },
      reads: treeReads,
    });
    const round = BASE.replace(TREE, "furniture at (1000,1000) r 400");
    expect(depends(round, [roundFurniture]).elements).toContainEqual({
      id: "furniture_1",
      kind: "furniture",
      on: [],
      params: [],
      axes: [],
    });
    // A round `column` (`at` and `r`, no `size`, its own `bounds`) is a shape the core does not hold
    // to the built-in's (RM9.311), so here the facts would meet a missing field if they read one.
    const roundColumn = registerElement({
      ...makeTreePlugin(),
      kind: "column",
      keyword: "column",
      parse: (ctx: ParseCtx) => {
        const kw = ctx.eatKeyword("column");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "column", id: "", at, r: ctx.parseExpr(), line: kw.line } as any;
      },
      idPrefix: () => "column",
      resolve: (node: any, ctx: ResolveCtx) =>
        ({
          kind: "column",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          r: ctx.snap(ctx.evaluate(node.r)),
          span: node.span,
        }) as any,
      reads: treeReads,
    });
    const roundPost = BASE.replace(TREE, "column at (1000,1000) r 400");
    expect(
      resolvePlan(roundPost, { plugins: [roundColumn] }).ir!.elements.find((e) => e.kind === "column"),
    ).not.toHaveProperty("size");
    expect(depends(roundPost, [roundColumn]).elements).toContainEqual({
      id: "column_1",
      kind: "column",
      on: [],
      params: [],
      axes: [],
    });
    // A wall replaced with its own `resolve` (the same shape here): the core does not measure it.
    const wallDef = BUILTIN_REGISTRY.byKind.get("wall")!;
    const ownWall = registerElement({
      ...wallDef,
      resolve: (n: any, ctx: ResolveCtx) => wallDef.resolve(n, ctx),
      reads: () => ({ exprs: [] }),
    });
    const walled = BASE.replace(`  ${TREE}\n`, "  wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\n");
    const row = (plugins: ElementDef[]) => depends(walled, plugins).elements.find((e) => e.id === "w1");
    expect(row([])?.contacts).toEqual([{ room: "a", edge: "top" }]);
    expect(row([ownWall])).toEqual({ id: "w1", kind: "wall", on: [], params: [], axes: [] });
  });

  it("an element unknown after the edit is never held by what it read before", () => {
    /** A tree declaring that it reads room `a`; the edit deletes `a`, so its declaration names nothing. */
    const readsA = registerElement({ ...makeTreePlugin(), reads: (n: any) => ({ exprs: [n.r], ids: ["a"] }) });
    const ROOM_A = `  room id=a at (0,0) size 4000x3000 label "R"\n`;
    const before = BASE.replace(ROOM_A, `${ROOM_A}  room id=b at (5000,0) size 3000x3000\n`);
    const report = impact(before, before.replace(ROOM_A, ""), { plugins: [readsA] });
    expect(report.unknown?.map((u) => [u.id, u.reason, u.side])).toEqual([["tree_1", "reads-invalid", "after"]]);
    expect(report.held.map((h) => h.id ?? h.name)).toEqual([]);
    expect(report.changed.map((c) => c.id ?? c.name)).toEqual(["a"]);
  });
});
