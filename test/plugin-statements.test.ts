/** RM9.759 — plugin statements in comparisons and the counted-loop pre-filter. */
import { expect, it } from "vitest";
import { indexStatements } from "../src/analyze/depends.js";
import { idDeltas, MAX_STATEMENT_DEPTH } from "../src/id-deltas.js";
import { type Expr, MAX_NEST_DEPTH } from "../src/expr.js";
import { statementReads } from "../src/cursor-reads.js";
import { findRun, rerollChecked } from "../src/reroll.js";
import { applyFixes, compile, describe, impact, parse } from "../src/index.js";
import { BUILTIN_REGISTRY, createRegistry } from "../src/registry.js";
import { resolvePlan } from "../src/resolve-full.js";
import { canonicalShapeAt, proveWhileFixes, referencesName } from "../src/while-fix.js";
import { marker, plan } from "./tables/id-deltas.js";

function parsedField(field: unknown, def = marker): typeof marker {
  return { ...def, parse: (ctx) => ({ ...def.parse(ctx), field }) };
}

it("checks plugin statements separately from their resolved values", () => {
  const src = plan("marker (0,0)");
  const child = { value: 1 };
  const cycle: unknown[] = [];
  cycle.push(cycle);
  let at: unknown = 1;
  // The statement itself takes the first object slot.
  for (let i = 1; i < MAX_STATEMENT_DEPTH; i++) at = [at];
  let deep: unknown = at;
  for (let i = MAX_STATEMENT_DEPTH; i < 12000; i++) deep = [deep];
  for (const field of [[child, child], at]) {
    const r = impact(src, src, { plugins: [parsedField(field)] });
    expect(r.ok).toBe(true);
    expect(r.coverage.elements.status).toBe("compared");
    expect(r.coverage.id_deltas.status).toBe("compared");
  }
  const refused = { status: "undecided", reason: "budget" };
  const map = new Map();
  map.set("self", map);
  for (const field of [[at], deep, cycle, map]) {
    const plugins = [parsedField(field)];
    const r = impact(src, src, { plugins });
    expect(r.ok).toBe(true);
    expect(r.coverage.elements).toMatchObject({ status: "not_compared", reason: "budget" });
    expect(r.id_deltas).toEqual(refused);

    // Exercise each id reader without the earlier element comparison.
    const d = resolvePlan(src, { plugins });
    const index = indexStatements(d.plan!, plugins);
    const side = { ...d, index };
    expect(idDeltas(side, side)).toEqual(refused);
    expect(idDeltas(d, d)).toEqual(refused);
    const inventory = { ir: d.ir, levels: d.levels, index };
    expect(idDeltas(inventory, inventory)).toEqual(refused);
  }
  // A parser override alone can add fields to a built-in statement.
  const col = plan("column at (0,0) size 100x100");
  const plugin = parsedField(cycle, BUILTIN_REGISTRY.byKind.get("column")!);
  expect(impact(col, col, { plugins: [plugin] }).coverage.elements.reason).toBe("budget");
});

it("declines a loop rewrite when plugin statements cannot be read completely", () => {
  const loop = (field: unknown, inside: boolean) => {
    const stamp = "marker (0,0)";
    const src = plan(`let i = 0
while i < 2 {
  ${inside ? stamp : "column at (i * 200,0) size 100x100"}
  i = i + 1
}
${inside ? "" : stamp}`);
    const parsed = parse(src, createRegistry([parsedField(field)]));
    expect(parsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return canonicalShapeAt(parsed.plan!.body, 1);
  };
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  let deep: unknown = 0;
  for (let i = 0; i < 12000; i++) deep = { child: deep };
  const shared = { value: 1 };
  for (const inside of [true, false]) {
    expect(loop([shared, shared], inside)?.name).toBe("i");
    expect(loop(deep, inside)).toBeNull();
    expect(loop(cycle, inside)).toBeNull();
  }
  expect(loop({ kind: "assign" }, true)).toBeNull();
  expect(loop({ t: "ref", name: "i" }, false)).toBeNull();
  expect(referencesName(shared, "i")).toBe(false);
  expect(referencesName(deep, "i")).toBe(true);
  expect(referencesName(cycle, "i")).toBe(true);
});

it("identifies a custom parser by its dispatch, including the walls directive", () => {
  const field: unknown[] = [];
  field.push(field);
  const alias: typeof marker = {
    ...marker,
    parse(ctx) {
      const kw = ctx.eatKeyword("marker");
      const size = { w: { t: "num", value: 100 }, h: { t: "num", value: 100 } } as const;
      return { kind: "column", id: "", at: ctx.parsePoint(), size, line: kw.line, field };
    },
  };
  const walls = BUILTIN_REGISTRY.byKind.get("walls")!;
  const rooms = plan("let d = 200\nroom id=r at (0,0) size 3000x3000\nwalls from rooms exterior d partition 100");
  const named: unknown[] & { extra?: unknown } = [];
  named.extra = named;
  for (const [plugin, src] of [
    [alias, plan("marker (0,0)")],
    [parsedField(field, walls), rooms],
    [parsedField(named, walls), rooms],
  ] as const) {
    const r = impact(src, src, { plugins: [plugin] });
    expect(r.ok).toBe(true);
    expect(r.coverage.elements).toMatchObject({ status: "not_compared", reason: "budget" });
    expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  }
});

it("accepts parser-height expressions in loop proofs and statement comparisons", () => {
  const expr = (n: number) => "abs(".repeat(n) + "1" + ")".repeat(n);
  for (const depth of [130, MAX_NEST_DEPTH - 1]) {
    const src = plan(`let i = 0
while i < 2 {
  column at (i * 300,0) size 100x100
  i = i + 1
}
let x = ${expr(depth)}`);
    expect(parse(src).diagnostics.map((d) => d.code)).toEqual(["W_WHILE_DEPRECATED"]);
    const fixes = proveWhileFixes(src);
    expect(fixes).toHaveLength(1);
    const { output } = applyFixes(src, [fixes[0]!.fix]);
    expect(output).toContain("for i in 0..2");
    const before = compile(src);
    expect(before.errors).toEqual([]);
    expect(compile(output).svg).toBe(before.svg);
    const stamp = plan(`marker (${expr(depth)},0)`);
    const r = impact(stamp, stamp, { plugins: [marker] });
    expect(r.coverage.elements.status).toBe("compared");
    expect(r.coverage.id_deltas.status).toBe("compared");
  }
  expect(parse(plan("let x = " + expr(MAX_NEST_DEPTH))).diagnostics).toContainEqual(
    expect.objectContaining({ code: "E_PARSE" }),
  );
});

it("pays for the same parsed field once across loop instances", () => {
  const src = plan("for i in 0..9 { marker (i,0) }");
  const r = impact(src, src, { plugins: [parsedField("x".repeat(60000))] });
  expect(r.ok).toBe(true);
  expect(r.coverage.elements.status).toBe("compared");
  expect(r.coverage.id_deltas.status).toBe("compared");
});

it("checks the height of declared expression trees before exposing them to readers", () => {
  const s = parse(plan("column at (0,0) size 100x100")).plan!.body[0]!;
  let e: Expr = { t: "ref", name: "x" };
  const plugin = { ...marker, reads: () => ({ exprs: [e] }) };
  for (let i = 1; i < MAX_NEST_DEPTH; i++) e = { t: "call", callee: "abs", args: [e] };
  expect(statementReads(s, plugin)?.exprs[0]).toBe(e);
  e = { t: "call", callee: "abs", args: [e] };
  expect(statementReads(s, plugin)).toBeNull();
  for (let i = 0; i < 12000; i++) e = { t: "call", callee: "abs", args: [e] };
  expect(statementReads(s, plugin)).toBeNull();
  const facts = describe(plan("marker (0,0)"), { plugins: [plugin], facts: ["depends"] });
  expect(facts.depends!.unknown?.map((u) => u.reason)).toEqual(["reads-invalid"]);
});

it("only compares complete plugin templates when detecting a run", () => {
  const src = plan("marker (0,0)\nmarker (1,0)\nmarker (2,0)");
  const run = (field: unknown) => {
    const parsed = parse(src, createRegistry([parsedField(field)]));
    expect(parsed.diagnostics).toEqual([]);
    return findRun(parsed.plan!.body, 0);
  };
  const child = { t: "str", parts: ["ok"] };
  expect(run([child, child])?.length).toBe(3);
  const cycle: unknown[] = [];
  cycle.push(cycle);
  expect(run(cycle)).toBeNull();
  let deep: unknown = 1;
  for (let i = 0; i < 12000; i++) deep = [deep];
  expect(run(deep)).toBeNull();
  expect(run({ t: "str", parts: [deep] })).toBeNull();
  for (const field of [cycle, deep]) {
    expect(rerollChecked(src, { plugins: [parsedField(field)] }).suggestions).toEqual([]);
  }
});

const post = "column at (1,0) size 100x100";
const builtin = BUILTIN_REGISTRY.byKind.get("column")!;
const pluginNode = (body: string, field: unknown): typeof marker => ({
  ...builtin,
  parse(ctx) {
    builtin.parse(ctx);
    const node = parse(plan(body)).plan!.body[0]!;
    if (node.kind === "zone") {
      for (const child of node.body) Object.assign(child, { field });
    } else if (node.kind === "let") Object.assign(node.value, { field });
    else if (node.kind === "strip") Object.assign(node.rooms[0]!, { field });
    else if (node.kind === "if") Object.assign(node.cond, { field });
    return node as ReturnType<typeof builtin.parse>;
  },
});

it.each([
  "let x = 1",
  `zone z { ${post} }`,
  "strip right at (0,0) gap 0 height 3000 { room id=a size 1000 }",
  "if true { let x = 1 }",
])("input validation %#", (body) => {
  const imported = body.startsWith("if");
  const src = plan(imported ? 'import "kit": C\nC()' : post);
  const world = { read: () => plan(`let y = 1\n${post}\ncomponent C() { room at (0,0) size 1000x1000 }`) };
  const cycle: unknown[] = [];
  cycle.push(cycle);
  for (const field of [1, cycle]) {
    const opts = { plugins: [pluginNode(body, field)], world };
    const r = impact(src, src, opts);
    expect(r.ok).toBe(true);
    if (field === 1) {
      expect(r.coverage.elements.status).toBe("compared");
      expect(r.coverage.id_deltas.status).toBe("compared");
    } else {
      expect(r.coverage.elements).toMatchObject({ status: "not_compared", reason: "budget" });
      const d = resolvePlan(src, opts);
      expect(idDeltas(d, d)).toEqual({ status: "undecided", reason: "budget" });
      expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
    }
  }
});

it("bounded work", () => {
  const cycle: unknown[] = [];
  cycle.push(cycle);
  for (const field of [1, cycle]) {
    const plugin = pluginNode(`zone z { ${post}\n${post}\n${post} }`, field);
    const root = parse(plan(post), createRegistry([plugin])).plan!.body[0]!;
    if (root.kind !== "zone") throw new Error("expected a parsed zone");
    const run = findRun(root.body, 0);
    if (field === 1) expect(run?.length).toBe(3);
    else expect(run).toBeNull();
  }
});

it("input validation", () => {
  const src = plan("column at (if true { 1 } else { 0 },0) size 100x100");
  let expr: Expr = { t: "num", value: 0 };
  for (let i = 2; i < MAX_NEST_DEPTH; i++) expr = { t: "call", callee: "abs", args: [expr] };
  const plugin: typeof marker = {
    ...builtin,
    parse(ctx) {
      const node = builtin.parse(ctx);
      if (node.kind !== "column" || node.at.x.t !== "if") throw new Error("expected a conditional");
      node.at.x = { ...node.at.x, else: expr };
      return node;
    },
  };
  const read = () => describe(src, { plugins: [plugin], facts: ["depends"] }).depends!;
  expect(read().elements.map((e) => e.id)).toEqual(["column_1"]);
  expr = { t: "call", callee: "abs", args: [expr] };
  expect(read().unknown?.map((e) => e.reason)).toEqual(["reads-invalid"]);
  expect(impact(src, src, { plugins: [plugin] }).unknown?.map((e) => e.reason)).toContain("reads-invalid");
});

it("input validation and bounded work", () => {
  const expr = "abs(".repeat(MAX_NEST_DEPTH - 1) + "1" + ")".repeat(MAX_NEST_DEPTH - 1);
  const nested = "if true { ".repeat(MAX_NEST_DEPTH - 1) + `marker (${expr},0)` + " }".repeat(MAX_NEST_DEPTH - 1);
  const src = plan(`if false { ${nested} }\n${post}`);
  const opts = { plugins: [marker] };
  expect(parse(src, createRegistry(opts.plugins)).diagnostics).toEqual([]);
  const r = impact(src, src, opts);
  expect(r.ok).toBe(true);
  expect(r.coverage.elements.status).toBe("compared");
  expect(r.coverage.id_deltas.status).toBe("compared");
  const body = "if false { ".repeat(MAX_NEST_DEPTH) + `let x = ${expr}` + " }".repeat(MAX_NEST_DEPTH);
  expect(parse(plan(body)).diagnostics).toEqual([]);
  const extra = impact(plan(post), plan(post), { plugins: [pluginNode(body, 1)] });
  expect(extra.coverage.elements.status).toBe("compared");
  expect(extra.coverage.id_deltas.status).toBe("compared");
});
