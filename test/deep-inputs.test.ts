/** RM9.759 — traversals over source, linked plans and resolution traces. */
import { indexStatements } from "../src/analyze/depends.js";
import type { PlanNode, Statement, ComponentDef } from "../src/ast.js";
import { keepResultsOf } from "../src/ir/side-table-reads.js";
import { keepFacts } from "../src/analyze/keep-facts.js";
import { resolvePlan } from "../src/resolve-full.js";
import { indexProvenance } from "../src/analyze/placement-written.js";
import { soilBands } from "../src/elements/wall-soil-band.js";
import { idDeltas, pairFurniture } from "../src/id-deltas.js";
import { impactPaths } from "../src/impact.js";
import { link } from "../src/import.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { expect, it } from "vitest";
import { describe, impact, parse, sanitizeConfig } from "../src/index.js";
import { BindingChanges, type BindingSide } from "../src/impact-bindings.js";
import { type Binding, ScopeTrace } from "../src/scope-trace.js";
import type { Expr } from "../src/expr.js";

const plan = (body: string) => `plan "T" {\nunits mm\n${body}\n}`;

// Exercise the trace in isolation so constructing a deep chain does not spend
// the evaluator's budget copying environments before the comparison starts.
function side(n: number, v: number, fn = false): BindingSide {
  const trace = new ScopeTrace(),
    scope = {};
  const stmt = parse(plan("place c(0) as p at (0,0)")).plan!.body[0]!;
  const at = { scope, env: new Map(), seq: 1 };
  const literal: Expr = { t: "num", value: v };
  const number = { t: "num" as const, v };
  const closure = new Map();
  // Only the root needs a scope lookup. Link its sources directly instead
  // of building two large variable tables for each walk.
  const call = (i: number): Expr => (i === n ? literal : { t: "call", callee: "f" + (i + 1), args: [] });
  const value = (body: Expr) => (fn ? { t: "fn" as const, params: [], body, closure, file: null } : number);
  trace.bind(scope, "f0", value(call(0)), undefined, stmt, scope, undefined, undefined);
  let parent = trace.read(at, new Set(["f0"])).get("f0")!.binding;
  if (fn) parent.exprs.add(call(0));
  for (let i = 1; i <= n; i++) {
    const body = fn ? call(i) : literal;
    const child: Binding = {
      ...parent,
      name: "f" + i,
      values: [value(body)],
      exprs: fn ? new Set([body]) : parent.exprs,
      sources: [],
    };
    parent.sources.push([child]);
    parent = child;
  }
  const floor = { elements: new Map([["x", at]]), walls: new Map(), places: new Map(), bindings: [] };
  return { trace, groups: new Map(), texts: new Map(), groupOf: new Map(), storeys: new Map([[undefined, floor]]) };
}

it("follows placed reads to a leaf or keeps the original read for a closed group", () => {
  const source = (v: number) =>
    plan(`let x = ${v}
component closed(a,b) {
a = b
b = a
column id=k at (a,0) size 200x200
}
component open(a,b) {
a = b + x
b = a
column id=k at (a,0) size 200x200
}
place closed(1,${v}) as p at (0,0)
place open(1,${v}) as q at (0,1000)`);
  const result = impact(source(1), source(2));
  expect(result.ok).toBe(true);
  expect(result.changed.map((c) => [c.id, c.why.map((s) => s.name)])).toEqual([
    ["p.k", ["a", "b"]],
    ["q.k", ["x"]],
  ]);
  const n = 6000;
  const storey = new BindingChanges(side(n, 1), side(n, 2)).storeys(undefined, undefined);
  expect(storey.readBy(["f0"], "x", "x", "", false, false).map((p) => p.name)).toEqual(["f6000"]);
});

it("settles indirect function reads in postorder, including the unchanged case", () => {
  const f = (v: number) => plan(`let z() = ${v}\nlet b() = z()\nlet a() = b()`);
  expect(impact(f(1), f(2)).lets.map((l) => [l.name, l.reads])).toEqual([
    ["a", ["b"]],
    ["b", ["z"]],
    ["z", undefined],
  ]);
  for (const [n, v, expected] of [
    [3, 1, []],
    [4000, 2, ["f4000"]],
  ] as const) {
    const changes = new BindingChanges(side(n, 1, true), side(n, v, true));
    const floor = changes.storeys(undefined, undefined);
    expect(floor.readBy(["f0"], "x", "x", "", false, false).map((p) => p.name)).toEqual(expected);
  }
});

it("reports nested strips at their closes and skips a single over-depth block", () => {
  const header = "strip right at (0,0) gap 0 height 100 {";
  for (const n of [3, 256, 257, 5000]) {
    const src = plan(header.repeat(n) + "}".repeat(n) + "\nlet tail = 1");
    const { diagnostics, plan: tree } = parse(src);
    const start = src.indexOf("strip");
    const expected = Array.from({ length: Math.min(n, 256) - 1 }, (_, i) => {
      const level = Math.min(n, 256) - 1 - i;
      return ["E_STRIP_NEST", start + level * header.length, start + n * header.length + n - level];
    });
    if (n > 256) {
      const open = start + 257 * header.length - 1;
      expected.unshift(["E_PARSE", open, open + 1]);
    }
    expect(diagnostics.map((d) => [d.code, d.span?.start, d.span?.end])).toEqual(expected);
    expect(tree?.body.map((s) => s.kind)).toEqual(["strip", "let"]);
  }
});

it("links dependencies before siblings and caches only finished modules", () => {
  const root = parse(plan('import "a": *\nimport "./b": C\nimport "missing": *')).plan!;
  const files = new Map([
    ["a", plan('import "b": *\nimport "missing": *\ncomponent C() {}')],
    ["b", plan('import "a": *\ncomponent C() {}')],
  ]);
  const reads: string[] = [];
  const linked = link(
    root,
    {
      read(path) {
        reads.push(path);
        return files.get(path) ?? null;
      },
    },
    BUILTIN_REGISTRY,
  );
  expect(reads).toEqual(["a", "b", "missing"]);
  expect(linked.diagnostics.map((d) => [d.code, d.file])).toEqual([
    ["E_IMPORT_CYCLE", "b"],
    ["E_IMPORT_CONFLICT", "a"],
    ["E_IMPORT_NOT_FOUND", "a"],
    ["E_IMPORT_CONFLICT", undefined],
  ]);
  expect(linked.plan.components.get("C")?.file).toBe("a");
  const start = parse(plan('import "0": *')).plan!;
  const end = parse(plan("component C() {}"));
  const template = start.imports[0]!;
  const n = 5000;
  // Reuse a parse template to measure linking independently of lexing.
  const deep = link(start, { read: (path) => path }, BUILTIN_REGISTRY, (path) =>
    Number(path) === n
      ? end
      : {
          plan: { ...start, imports: [{ ...template, spec: String(Number(path) + 1) }] },
          diagnostics: [],
        },
  );
  expect(deep.diagnostics).toEqual([]);
  expect(deep.modules?.size).toBe(n + 1);
  expect(deep.plan.components.get("C")?.file).toBe(String(n));
});

it("copies deep config in key order and drops only active references", () => {
  const shared = { color: "<script>" };
  const array: unknown[] = [shared];
  const root = { array, constructor: "no", other: shared };
  array.push(root, array, "tail");
  const { value, diagnostics } = sanitizeConfig<typeof root>(root);
  expect(value).toEqual({ array: [{ color: "" }, "tail"], other: { color: "" } });
  expect(value.array[0]).not.toBe(value.other);
  expect(diagnostics.map((d) => d.message)).toEqual([
    "Stripped a disallowed config value",
    "Ignored cyclic config reference",
    "Ignored cyclic config reference",
    'Ignored disallowed config key "constructor"',
    "Stripped a disallowed config value",
  ]);
  expect(diagnostics.every((d) => d.code === "W_SANITIZED_CONFIG")).toBe(true);
  let raw: unknown = "url(bad)";
  for (let i = 0; i < 10000; i++) raw = { nested: [raw] };
  const deep = sanitizeConfig(raw);
  let cursor = deep.value;
  for (let i = 0; i < 10000; i++) cursor = (cursor as { nested: unknown[] }).nested[0];
  expect(cursor).toBe("");
  expect(deep.diagnostics.map((d) => d.code)).toEqual(["W_SANITIZED_CONFIG"]);
});

it("reads static component calls even behind an untaken branch", () => {
  for (const n of [2, 4000]) {
    const defs = Array.from({ length: n }, (_, i) => `component C${i}() { C${(i + 1) % n}() }`).join("\n");
    const src = plan(`${defs}
if false { C0() }
let w = 1000
room id=r at (0,0) size w x 1000
keep fixed r.right at 1000`);
    expect(describe(src, { facts: ["depends"] }).depends?.keeps).toMatchObject([
      { targets: ["r.right"], constrains: ["w"] },
    ]);
  }
});

// Model linked whole-file components without charging parsing thousands of
// source files to each independent consumer. The leaf has a second alias.
function nested(n: number, body: Statement[], source = plan("")) {
  const leaf: ComponentDef = { name: "leaf", file: "lib", body, params: [], line: 1 };
  let scope: PlanNode["components"] = new Map([["inner", leaf]]);
  for (let i = 0; i < n; i++)
    scope = new Map([["part", { name: "part", file: String(i), scope, body: [], params: [], line: 1 }]]);
  scope.set("alias", leaf);
  leaf.scope = scope;
  return { ...parse(source).plan!, components: scope };
}

it("indexes nested definitions before siblings with overlapping source positions", () => {
  const first = parse(plan("let w = 1")).plan!.body;
  const other = parse(plan("let w = 2")).plan!.body;
  for (const n of [2, 8000]) {
    const p = nested(n, first);
    p.components.delete("alias");
    p.components.set("later", { name: "later", file: "lib", params: [], line: 1, body: other });
    expect(indexStatements(p).statement(first[0]!.span, "lib")).toBe(first[0]);
  }
});

it("finds the names read in a nested definition when closing a keep", () => {
  const src = plan("let w = 0\nroom id=r at (0,0) size 1000x1000\nkeep fixed r.left at w");
  const { ir, levels } = resolvePlan(src);
  const body = parse(plan("let w = h")).plan!.body;
  for (const n of [2, 7000]) {
    const p = nested(n, body, src);
    p.components.delete("alias");
    const facts = keepFacts(p, ir!, levels, keepResultsOf(ir!, levels)!, () => undefined);
    expect(facts.map((f) => f.constrains)).toEqual([["h", "w"]]);
  }
});

it("keeps first-seen alias order and charges a nested body once", () => {
  const body = parse(plan("let w = 1")).plan!.body;
  for (const n of [2, 7000]) {
    const p = nested(n, body);
    const ix = indexProvenance(p, indexStatements(p));
    expect(ix.cost).toBe(1);
    expect([...ix.site(body[0]!.span, "lib")!.names]).toEqual(["inner", "alias"]);
  }
});

it("finishes soil rays at the last representable station", () => {
  const base = resolvePlan(plan("wall exterior thickness 100 retaining right { (0,0) (1024,0) }")).ir!.walls[0]!;
  const bands = (r: number) => {
    const a = { x: r, y: r },
      b = { x: 0, y: 0 };
    return soilBands({
      ...base,
      thickness: r,
      points: [a, b, { x: 1024, y: 0 }, { x: 512, y: 1.5 * r }],
      arcs: [{ a, b, center: { x: r, y: 0 }, r, start: Math.PI / 2, sweep: Math.PI / 2 }],
    });
  };
  const normal = bands(1);
  // The long edge's band, then the return's (the arc draws none). The long one has 17 points since RM9.918:
  // its earlier 8 were the defect, an outer side sloping across the edge with its full-width run left out.
  expect(normal.map((b) => b.ring.length)).toEqual([17, 3]);
  expect(normal[0]!.ring[1]!.y).toBe(0.5);
  const thin = bands(1e-16);
  expect(thin[1]!.ring.slice(0, 2)).toEqual([
    { x: 0, y: 5e-17 },
    { x: 1024, y: 5e-17 },
  ]);
  expect(thin.flatMap((b) => b.ring).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
});

const blank = () => ({ bodies: new Map(), fp: new Map(), stmt: new Map(), pluginKinds: new Set<string>() });
it("uses nested declaration targets when deciding whether ids can be paired", () => {
  // Supply the primary pairs so this only exercises the declaration index.
  const pairs = pairFurniture(blank(), blank())!;
  const draft = (n: number, xs: number[], target: string) => {
    const src = plan(xs.map((x) => `column at (${x},0) size 100x100`).join("\n"));
    const d = resolvePlan(src);
    const { components } = nested(n, []);
    components.get("alias")!.name = target;
    components.delete("alias");
    const tree = { ...d.plan!, components };
    return { ...d, plan: tree, index: indexStatements(tree) };
  };
  for (const n of [2, 4500]) {
    const rows = idDeltas(draft(n, [1000, 5000], "A"), draft(n, [5000, 1000], n === 2 ? "A" : "B"), pairs);
    expect(rows).toMatchObject(
      n === 2
        ? [{ after: "column_2" }, { after: "column_1" }]
        : [
            { status: "undecided", after: null },
            { status: "undecided", after: null },
          ],
    );
  }
});

it("interns a furniture loop in the linked file once across aliases", () => {
  const body = parse(plan("for i in 0..2 { furniture chair at (0,0) size 100x100 }")).plan!.body;
  const stmt = body[0]!;
  if (stmt.kind !== "for") throw new Error("Expected a loop");
  const key = JSON.stringify(["lib", stmt.body[0]!.span!.start]);
  for (const n of [2, 7000]) {
    const loops = pairFurniture({ ...blank(), plan: nested(n, body) }, blank())!.loops;
    if ("signal" in loops) throw new Error("Unexpected budget refusal");
    expect([...loops.value.a]).toEqual([[key, { header: 1, bindings: 2 }]]);
  }
});

it("finds the first reachable cause before truncation, stopping at that edge", () => {
  for (const n of [2, 12000]) {
    const edges = (k: string) => {
      const targets =
        k === "start"
          ? ["idle", "dead", "0", "last"]
          : k === "dead"
            ? ["start"]
            : Number(k) < n
              ? [String(Number(k) + 1)]
              : [];
      return targets.map((key) => ({ key, via: "param" as const }));
    };
    const graph = impactPaths(
      edges,
      (k) => k !== "idle",
      (k) => (k === String(n) || k === "last" ? "let" : undefined),
      true,
      () => false,
    );
    graph.reach("start");
    expect(graph.nextOf.get("start")?.key).toBe("0");
    expect(graph.nextOf.get(String(n - 1))?.key).toBe(String(n));
    expect(graph.nextOf.size).toBe(n + 2);
    expect(graph.readers.get("start")).toEqual(["dead"]);
    expect(graph.readers.has("last")).toBe(false);
    const fallback = impactPaths(
      (k) => (k === "dead" ? [{ key: "end", via: "param" }] : edges(k)),
      (k) => k !== "idle",
      () => undefined,
      false,
      (k) => k === "dead",
    );
    fallback.reach("start");
    expect(fallback.nextOf.get("start")?.key).toBe("dead");
    expect(fallback.nextOf.get("dead")).toBeUndefined();
  }
});
