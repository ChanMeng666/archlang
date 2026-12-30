/** RM9.759 — plugin statements in comparisons and the counted-loop pre-filter. */
import { expect, it } from "vitest";
import { indexStatements } from "../src/analyze/depends.js";
import { idDeltas } from "../src/id-deltas.js";
import { impact, parse } from "../src/index.js";
import { BUILTIN_REGISTRY, createRegistry } from "../src/registry.js";
import { resolvePlan } from "../src/resolve-full.js";
import { canonicalShapeAt, referencesName } from "../src/while-fix.js";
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
  for (let i = 0; i < 255; i++) at = [at];
  let deep: unknown = at;
  for (let i = 255; i < 12000; i++) deep = [deep];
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
