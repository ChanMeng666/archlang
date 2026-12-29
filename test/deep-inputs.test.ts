/** RM9.759 — traversals over source, linked plans and resolution traces. */
import { expect, it } from "vitest";
import { impact, parse } from "../src/index.js";
import { BindingChanges, type BindingSide } from "../src/impact-bindings.js";
import { ScopeTrace } from "../src/scope-trace.js";
import type { Expr } from "../src/expr.js";

const plan = (body: string) => `plan "T" {\nunits mm\n${body}\n}`;

// Exercise the trace in isolation so constructing a deep chain does not spend
// the evaluator's budget copying environments before the comparison starts.
function side(n: number, v: number, fn = false): BindingSide {
  const trace = new ScopeTrace(),
    scope = {};
  const stmt = parse(plan("place c(0) as p at (0,0)")).plan!.body[0]!;
  for (let i = n; i >= 0; i--) {
    const body: Expr =
      i === n
        ? { t: "num", value: v }
        : fn
          ? { t: "call", callee: "f" + (i + 1), args: [] }
          : { t: "ref", name: "f" + (i + 1) };
    trace.bind(
      scope,
      "f" + i,
      fn ? { t: "fn", params: [], body, closure: new Map(), file: null } : { t: "num", v },
      body,
      stmt,
      scope,
      undefined,
      undefined,
    );
  }
  const at = { scope, env: new Map(), seq: n + 2 };
  const floor = { elements: new Map([["x", at]]), walls: new Map(), places: new Map(), bindings: [] };
  return { trace, groups: new Map(), texts: new Map(), groupOf: new Map(), storeys: new Map([[undefined, floor]]) };
}

it("follows placed reads to a leaf or keeps the original read for a closed group", () => {
  const source = (v: number, extra = "") =>
    plan(`let x = ${v}
component c(a,b) {
a = b${extra}
b = a
column id=k at (a,0) size 200x200
}
place c(1,${v}) as p at (0,0)`);
  for (const [extra, names] of [
    ["", ["a", "b"]],
    [" + x", ["x"]],
  ] as const) {
    const result = impact(source(1, extra), source(2, extra));
    expect(result.ok).toBe(true);
    expect(result.changed.map((c) => [c.id, c.why.map((s) => s.name)])).toEqual([["p.k", names]]);
  }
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
