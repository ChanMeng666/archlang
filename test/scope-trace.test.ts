/**
 * PS4.7 (card RM2.3): `impact` resolves bindings, not names. One binding is one variable of one scope,
 * and what is compared is the value an element read. And the whole-plan warning of PS4.6, which pairs
 * by the floor it is about. The same edit on two storeys, in two instances, and with an element gone.
 */
import { describe as suite, expect, it, vi } from "vitest";
import * as pieces from "../src/analyze/unassigned-pieces.js";
import type { RoomNode } from "../src/ast.js";
import { bindingSide, BindingChanges, definitionsOf, timesZero } from "../src/impact-bindings.js";
import { impact, lint, makeVirtualWorld, NULL_WORLD, parse, resolvePlan } from "../src/index.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAllUnmemoised } from "../src/resolve-full.js";
import { MAX_TRACE_WORK, traceScopes } from "../src/scope-trace.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
type Report = ReturnType<typeof impact>;
/** The report of one text replacement, which must be there once. */
const edit = (src: string, from: string, to: string, world?: ReturnType<typeof makeVirtualWorld>): Report => {
  expect(src.split(from)).toHaveLength(2);
  const r = impact(src, src.replace(from, to), world ? { world } : {});
  expect(r.ok, r.summary.join("\n")).toBe(true);
  return r;
};
const why = (steps: Report["held"][number]["because"]): string => steps.map((s) => `${s.name} ${s.change}`).join(" < ");
const changed = (r: Report): string[] => r.changed.map((c) => `${c.name}: ${why(c.why)}`);
const held = (r: Report): string[] => r.held.map((h) => `${h.name}: ${why(h.because)}`);
const letsOf = (r: Report): string[] => r.lets.map((l) => (l.reads ? `${l.name} reads ${l.reads}` : l.name));

suite("a binding is one variable of one scope", () => {
  const TWO = plan(`  let A = 3000
  let B = 3000
  component unit(w) {
    let BEDW = w - 1000
    room id=r at (0,0) size 4000x4000
    furniture bed id=b at (0,0) size BEDW x 2000
  }
  place unit(A) as p at (0,0)
  place unit(B) as q at (9000,0) rotate 90 mirror x`);

  it("a component's `let` is one per placed instance: the other instance neither changed nor held", () => {
    const p = edit(TWO, "A = 3000", "A = 3500");
    expect(changed(p)).toEqual(["p.b: BEDW reads w < w reads A < A 3000 → 3500"]);
    expect(held(p)).toEqual([]);
    const q = edit(TWO, "B = 3000", "B = 3500");
    expect(changed(q)).toEqual(["q.b: BEDW reads w < w reads B < B 3000 → 3500"]);
    expect(held(q)).toEqual([]);
  });

  it("an argument written differently is the root of what reads it, in its own instance", () => {
    const r = edit(TWO, "unit(B)", "unit(3500)");
    expect(changed(r)).toEqual(["q.b: BEDW reads w < w changed"]);
    expect(r.changed[0]!.root).toBe("let");
    expect(held(r)).toEqual([]);
  });

  it("a block's `let W` is not the plan's `W`", () => {
    const src = plan(`  let W = 3000
  let K = 1000
  room id=a at (0,0) size W x 3000
  if true {
    let W = K
    room id=c at (0,9000) size W x 3000
  }`);
    const r = edit(src, "K = 1000", "K = 2000");
    expect(r.lets).toEqual([
      { name: "K", before: "1000", after: "2000" },
      { name: "W", before: "K", after: "K", reads: ["K"] },
    ]);
    expect(changed(r)).toEqual(["c: W reads K < K 1000 → 2000"]);
    expect(held(r)).toEqual([]);
    const top = edit(src, "W = 3000", "W = 3500");
    expect(changed(top)).toEqual(["a: W 3000 → 3500"]);
    expect(held(top)).toEqual([]);
  });

  it("a name rebound later in the same scope is read as it stood where it was read", () => {
    const src = plan(`  let W = 1000
  let K = 500
  room id=a at (0,0) size 3000 x 3000
  furniture table id=t at (W,0) size 500x500
  W = W + K
  furniture table id=u at (W,0) size 500x500`);
    const r = edit(src, "K = 500", "K = 900");
    expect(changed(r)).toEqual(["u: W reads K < K 500 → 900"]);
    expect(held(r)).toEqual([]);
  });

  it("each storey binds for itself, and similar rooms on two storeys are told apart", () => {
    const src = plan(`  let G = 3000
  level 1 {
    let W = G
    room id=a at (0,0) size W x 3000
  }
  level 2 {
    let W = 3000
    room id=a at (0,0) size W x 3000
  }`);
    const up = edit(src, "W = 3000", "W = 3500");
    expect(changed(up)).toEqual([]);
    expect(held(up)).toEqual([]);
    expect(up.other_storeys!.map((s) => [s.level, s.changed.map((c) => `${c.name}: ${why(c.why)}`)])).toEqual([
      [2, ["a: W 3000 → 3500"]],
    ]);
    const down = edit(src, "G = 3000", "G = 3500");
    expect(changed(down)).toEqual(["a: W reads G < G 3000 → 3500"]);
    expect(down.other_storeys).toBeUndefined();
  });

  it("a module's `let` and the plan's of the same name, read through an imported component", () => {
    const world = makeVirtualWorld({
      "u.arch": `plan "U" {\n  let D = 2000\n  component u(w) { room id=r at (0,0) size w x D }\n}\n`,
    });
    const src = `${plan(`  import "u.arch": u\n  let N = 3000\n  place u(N) as p at (0,0)\n  place u(4000) as q at (9000,0)`)}`;
    const r = edit(src, "N = 3000", "N = 3500", world);
    expect(changed(r)).toEqual(["p.r: N 3000 → 3500"]);
    expect(held(r)).toEqual([]);
  });

  it("two components of one name, one of them imported, are two: the changed one's `let` is listed", () => {
    const cell = (d: number, name: string) =>
      `  component ${name}(w) { let D = ${d}\n    room id=r at (0,0) size w x D }\n`;
    const world = (d: number) =>
      makeVirtualWorld({
        "u.arch": `plan "U" {\n${cell(d, "cell")}  place cell(3000) as in at (0,0)\n}\n`,
      });
    const src = plan(`  import "u.arch" as unit\n${cell(2000, "cell")}  place unit() as p at (0,0)
  place cell(4000) as q at (9000,0)`);
    const imported = impact(src, src, { beforeWorld: world(2500), world: world(2600) });
    expect(changed(imported)).toEqual(["p.in.r: D changed"]);
    expect(letsOf(imported)).toEqual(["D"]);
    const own = edit(src, "D = 2000", "D = 2100", world(2500));
    expect(changed(own)).toEqual(["q.r: D 2000 → 2100"]);
    expect(own.lets).toEqual([{ name: "D", before: "2000", after: "2100" }]);
  });

  it("identical files bind their own names even when the parser shares the whole body", () => {
    const source = plan(`  import "a.arch" as a
  import "b.arch" as b
  let K = 2000
  place a() as p at (0,0)
  place a() as q at (8000,0) rotate 90 mirror x
  place b() as s at (16000,0)`);
    const body = plan(`  component cell(w) {
    let D = w
    room id=r at (0,0) size 3000 x D
  }
  place cell(K) as inner at (0,0)`);
    for (const second of [body, body + "\n"]) {
      const world = makeVirtualWorld({ "a.arch": body, "b.arch": second });
      const r = edit(source, "K = 2000", "K = 2500", world);
      // Two definitions, three placements, one caller's K.
      expect(letsOf(r)).toEqual(["D reads w", "D reads w", "K", "w reads K", "w reads K"]);
      expect(changed(r)).toEqual(["p", "q", "s"].map((id) => `${id}.inner.r: D reads w < w reads K < K 2000 → 2500`));
      expect(held(r)).toEqual([]);
    }
    // Starting from identical files, changing either call affects exactly that file's placements.
    const beforeWorld = makeVirtualWorld({ "a.arch": body, "b.arch": body });
    const revised = body.replace("cell(K)", "cell(2500)");
    for (const [a, b, ids] of [
      [revised, body, ["p.inner.r", "q.inner.r"]],
      [body, revised, ["s.inner.r"]],
    ] as const) {
      const world = makeVirtualWorld({ "a.arch": a, "b.arch": b });
      const r = impact(source, source, { beforeWorld, world });
      expect(r.ok).toBe(true);
      expect(letsOf(r)).toEqual(["D reads w", "w"]);
      expect(r.changed.map((c) => c.name)).toEqual(ids);
      expect(held(r)).toEqual([]);
    }
  });

  it("two whole-file aliases bind separately, repeated placements of one alias together", () => {
    const body = plan(`  let D = K
  for i in 0..2 {
    let x = i * D
    room at (x,0) size D x 3000 label ""
  }`);
    const world = makeVirtualWorld({ "unit.arch": body });
    const src = plan(`  import "unit.arch" as east
  import "./unit.arch" as west
  let K = 2000
  place east() as a at (0,0)
  place east() as b at (8000,0) rotate 90 mirror x
  place west() as c at (16000,0)`);
    const r = edit(src, "K = 2000", "K = 2500", world);
    expect(letsOf(r)).toEqual(["D reads K", "D reads K", "K", "x reads D", "x reads D"]);
    expect(r.changed).toHaveLength(6);
    expect(held(r)).toEqual([]);
    expect(impact(src, src, { world }).lets).toEqual([]);
  });

  it.each(["whole", "named"])("keeps a shared helper's arguments and lets apart across %s imports", (kind) => {
    const cell = `  component cell(w) {
    let D = w
    room id=r at (0,0) size 3000 x D
  }`;
    const whole = kind === "whole";
    const world = makeVirtualWorld({
      "m.arch": plan(whole ? `${cell}\n  place cell(K) as inner at (0,0)` : cell),
    });
    const alias = whole ? "as" : ": cell as";
    const arg = whole ? "" : "K";
    const src = plan(`  import "m.arch" ${alias} first
  import "m.arch" ${alias} second
  let K = 2000
  place first(${arg}) as p at (0,0)
  place first(${arg}) as q at (8000,0)
  place second(${arg}) as s at (16000,0)`);
    const r = edit(src, "K = 2000", "K = 2500", world);
    expect(letsOf(r)).toEqual(["D reads w", "D reads w", "K", "w reads K", "w reads K"]);
    expect(changed(r)).toEqual(
      ["p", "q", "s"].map((id) => `${id}.${whole ? "inner." : ""}r: D reads w < w reads K < K 2000 → 2500`),
    );
    expect(held(r)).toEqual([]);
  });

  const importedCell = plan(`  component cell(w) {
    let D = w
    room id=r at (0,0) size 3000 x D
  }`);
  const aliases = (p: string, q: string, k: number, second = q) =>
    plan(`  import "m.arch": cell as ${p}
  ${p === second ? "" : `import "m.arch": cell as ${second}`}
  let K = ${k}
  place ${p}(2000) as p at (0,0)
  place ${q}(K) as q at (8000,0)`);

  it.each([
    ["renamed", aliases("first", "second", 2000), aliases("first", "third", 2500)],
    ["redirected", aliases("first", "second", 2000), aliases("first", "first", 2500, "second")],
    ["split", aliases("first", "first", 2000), aliases("second", "third", 2500)],
  ])("retains the changed binding when the import is %s, in either direction", (_, a, b) => {
    const world = makeVirtualWorld({ "m.arch": importedCell });
    for (const [from, to, change] of [
      [a, b, "2000 → 2500"],
      [b, a, "2500 → 2000"],
    ] as const) {
      const r = impact(from, to, { world });
      expect(r.ok).toBe(true);
      expect(changed(r)).toEqual([`q.r: D reads w < w reads K < K ${change}`]);
      expect(letsOf(r)).toEqual(["D reads w", "K", "w reads K"]);
    }
  });

  it.each(["combined", "swapped"])("keeps unchanged arguments when aliases are %s", (how) => {
    const world = makeVirtualWorld({ "m.arch": importedCell });
    const calls = (p: string, q: string) =>
      plan(`  ${p === q ? "" : 'import "m.arch": cell as first'}
  import "m.arch": cell as second
  place ${p}(2000) as p at (0,0)
  place ${q}(3000) as q at (8000,0)`);
    const a = calls("first", "second");
    const b = calls("second", how === "swapped" ? "first" : "second");
    for (const r of [impact(a, b, { world }), impact(b, a, { world })]) {
      expect(r.ok).toBe(true);
      expect([letsOf(r), changed(r), held(r)]).toEqual([[], [], []]);
    }
  });

  it("charges unequal call lists before scanning even an unchanged alias prefix", () => {
    const world = makeVirtualWorld({ "m.arch": plan("  component cell(w) { let D = w }") });
    const side = (n: number) => {
      const src = plan(`  import "m.arch": cell as first
  for i in 0..${n} { first(2000) }`);
      const ast = resolvePlan(src, { world }).plan!;
      const { trace, value } = traceScopes(() => resolveAllUnmemoised(ast, BUILTIN_REGISTRY, world));
      expect(value.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const storey = trace.storeys.get(value.ir!)!;
      const s = bindingSide(src, ast, definitionsOf(ast)![0]!, trace, new Map([[undefined, storey]]))!;
      expect(trace.spend(MAX_TRACE_WORK - trace.work)).toBe(true);
      return s;
    };
    for (const [a, b] of [
      [2, 3],
      [3, 2],
    ] as const)
      expect(new BindingChanges(side(a), side(b)).exhausted).toBe(true);
  });

  it("a new unused alias before a fallback's whole-file import cannot take its binding", () => {
    const source = (extra: boolean) =>
      plan(`  ${extra ? 'import "m.arch" as earlier' : ""}
  import "m.arch" as unused
  import "m.arch": cell
  place cell() as p at (0,0)`);
    const world = (k: number) =>
      makeVirtualWorld({
        "m.arch": plan(`  let K = ${k}
  let D = K
  component cell() { room id=r at (0,0) size 3000 x D }`),
      });
    for (const extra of [false, true]) {
      const r = impact(source(extra), source(!extra), {
        beforeWorld: world(extra ? 2500 : 2000),
        world: world(extra ? 2000 : 2500),
      });
      expect(r.ok).toBe(true);
      expect(letsOf(r)).toEqual(["D reads K", "K"]);
      expect(r.changed.map((c) => c.name)).toEqual(["p.r"]);
    }
  });

  it("traces a helper imported by a module through each alias of that module", () => {
    const world = makeVirtualWorld({
      "inner.arch": importedCell,
      "m.arch": plan(`  import "inner.arch": cell
  place cell(K) as inner at (0,0)`),
    });
    const src = plan(`  import "m.arch" as first
  import "m.arch" as second
  let K = 2000
  place first() as p at (0,0)
  place second() as q at (8000,0)`);
    const r = edit(src, "K = 2000", "K = 2500", world);
    expect(letsOf(r)).toEqual(["D reads w", "D reads w", "K", "w reads K", "w reads K"]);
  });

  it("keeps a module fallback's dependent let when its whole-file import is never placed", () => {
    const source = plan(`  import "m.arch" as unused
  import "m.arch": cell
  place cell() as p at (0,0)`);
    const world = (k: number) =>
      makeVirtualWorld({
        "m.arch": plan(`  let K = ${k}
  let D = K
  component cell() { room id=r at (0,0) size 3000 x D }`),
      });
    const r = impact(source, source, { beforeWorld: world(2000), world: world(2500) });
    expect(r.ok).toBe(true);
    expect(changed(r)).toEqual(["p.r: D reads K < K changed"]);
    expect(letsOf(r)).toEqual(["D reads K", "K"]);
  });

  it("charges a long imported name before repeating it across aliases", () => {
    const world = makeVirtualWorld({ "m.arch": plan(`  component cell(w) { let ${"D".repeat(60_000)} = w }`) });
    const compare = (n: number) => {
      const names = Array.from({ length: n }, (_, i) => `alias${i}`);
      const src = plan(`${names.map((name) => `  import "m.arch": cell as ${name}`).join("\n")}
  let K = 1
${names.map((name) => `  ${name}(K)`).join("\n")}`);
      return edit(src, "K = 1", "K = 2", world);
    };
    expect(compare(2).lets.filter((l) => l.name.length === 60_000)).toHaveLength(2);
    // The names alone would take 10,200,000 characters, twice that with the summary.
    const r = compare(170);
    expect(r.coverage.elements).toMatchObject({ status: "not_compared", reason: "budget" });
    expect([r.lets, r.changed, r.held]).toEqual([[], [], []]);
    expect(JSON.stringify(r).length).toBeLessThan(60_000);
  }, 30_000);

  it("a component moved to an import, unchanged, is no change of its `let`", () => {
    const body = "component c(w) { let D = 2000\n    room id=r at (0,0) size w x D }";
    const place = "  place c(3000) as p at (0,0)";
    const world = makeVirtualWorld({ "c.arch": `plan "C" {\n  ${body}\n}\n` });
    const r = impact(plan(`  ${body}\n${place}`), plan(`  import "c.arch": c\n${place}`), { world });
    expect([r.ok, letsOf(r), changed(r), held(r)]).toEqual([true, [], [], []]);
  });

  it("an element taken away leaves the others' bindings as they were", () => {
    const src = plan(`  let D = 1000
  room id=h at (0,0) size 9000x4000
  for i in 0..3 { furniture chair at (i*D + 500, 500) size 500x500 }`);
    const r = edit(src, "0..3", "0..2");
    expect(changed(r).map((c) => c.split(":")[0])).toEqual(["chair_3"]);
    expect(held(r)).toEqual([]);
  });
});

suite("a value, not a name", () => {
  it("a binding whose value stayed changes nothing and holds nothing", () => {
    const src = plan(`  let W = 3000
  let x = 0 * W
  let y = max(W, 9000)
  room id=r at (0,0) size 9000x9000
  furniture bed id=b at (x, 0) size 1000x2000
  furniture bed id=c at (0, y - 3000) size 1000x2000
  for i in 0..3 { furniture chair at (i*W, 4000) size 500x500 }`);
    const r = edit(src, "W = 3000", "W = 3500");
    expect(letsOf(r)).toEqual(["W"]);
    expect(changed(r)).toEqual(["chair_4: W 3000 → 3500", "chair_5: W 3000 → 3500"]);
    // The loop's first chair stands at 0*W: nothing it reads could have moved it.
    expect(held(r)).toEqual([]);
  });

  it("0 and -0 are one value", () => {
    const src = plan(`  let W = 3000
  let x = 0 * W
  room id=r at (0,0) size 9000x9000
  furniture bed id=b at (x, 0) size 1000x2000`);
    const r = edit(src, "W = 3000", "W = 0 - 3000");
    expect([letsOf(r), changed(r), held(r)]).toEqual([["W"], [], []]);
  });

  it("an element that did not follow a value it reads is still held", () => {
    const src = plan(`  let W = 3000
  room id=r at (0,0) size 9000x9000
  furniture bed id=b at (min(W, 2000), 0) size 1000x2000`);
    const r = edit(src, "W = 3000", "W = 3500");
    expect(changed(r)).toEqual([]);
    expect(held(r)).toEqual(["b: W 3000 → 3500"]);
  });

  it("a `let` written another way for the same value is listed, and reaches nothing", () => {
    const src = plan(`  let W = 3000\n  room id=r at (0,0) size W x 3000`);
    const r = edit(src, "W = 3000", "W = 2 * 1500");
    expect(letsOf(r)).toEqual(["W"]);
    expect([changed(r), held(r)]).toEqual([[], []]);
  });

  it("a function changed with its text, or with what it reads", () => {
    const src = plan(`  let K = 100
  let f(a) = a + K
  room id=r at (0,0) size f(3000) x 3000`);
    expect(changed(edit(src, "K = 100", "K = 200"))).toEqual(["r: f reads K < K 100 → 200"]);
    expect(changed(edit(src, "a + K", "a - K"))).toEqual([
      "r: f(a) = a + K".replace("f(a) = a + K", "f a + K → a - K"),
    ]);
  });
});

suite("a long program", () => {
  it("a `while` of thousands of turns, each reading the last, is answered without running deep", () => {
    const src = plan(`  let N = 1
  let x = 0
  let n = 0
  while n < 5000 { let t = x + N
    x = t
    n = n + 1 }
  room id=r at (0,0) size 3000 x (x + 1000)`);
    const r = edit(src, "N = 1", "N = 2");
    expect(r.changed.map((c) => [c.name, c.root])).toEqual([["r", "let"]]);
    expect(r.changed[0]!.why.at(-1)).toMatchObject({ name: "N", change: "1 → 2" });
  }, 30_000);
});

suite("a warning about a piece of floor (PS4.6)", () => {
  // The floor right of `a` and `b` is in no room; the warning sits on the first room beside it.
  const src = plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  room id=a at (0,0) size 5000x3000 label "A"
  room id=b at (0,3000) size 5000x3000 label "B"`);
  const site = (s: string): string => {
    const d = lint(s).filter((x) => x.code === "W_FLOOR_UNASSIGNED");
    expect(d).toHaveLength(1);
    return s.slice(d[0]!.span!.start, d[0]!.span!.end).slice(0, 9);
  };
  const floors = (r: Report) =>
    [r.diagnostics.broke, r.diagnostics.healed].map((xs) => xs.filter((d) => d.code === "W_FLOOR_UNASSIGNED").length);

  it("is one finding when another room comes to stand beside the floor first", () => {
    const after = src.replace("  room id=a", '  room id=n at (5000,0) size 1000x6000 label "N"\n  room id=a');
    expect([site(src), site(after)]).toEqual(["room id=a", "room id=n"]);
    expect(floors(impact(src, after))).toEqual([0, 0]);
    expect(floors(impact(after, src))).toEqual([0, 0]);
  });

  it.each([3000, 2999, 2950, 2900])("a partition at y=%i adds one warning, its removal heals one", (y) => {
    const split = src.replace("  room id=a", `  wall partition thickness 100 { (0,${y}) (9000,${y}) }\n  room id=a`);
    // Clear depth 5800. At 3000 the pieces are 2850 each, at 2950 one is exactly half.
    const count = (s: string) => lint(s).filter((d) => d.code === "W_FLOOR_UNASSIGNED").length;
    expect([count(src), count(split)]).toEqual([1, 2]);
    for (const [a, b, expected] of [
      [src, split, [1, 0]],
      [split, src, [0, 1]],
    ] as const) {
      const r = impact(a, b);
      expect(r.ok).toBe(true);
      expect(floors(r)).toEqual(expected);
    }
  });

  // A wall takes floor, so the surviving half alone falls short of half the original.
  // The room across the other half removes that half's warning, not its walls.
  const divided = (edge: string, cuts: number[], filled: number, turn = "") =>
    plan(`  component flat() {
    wall exterior thickness 200 { (0,0) (9000,0) ${edge} (0,6000) close }
    ${cuts.map((y) => `wall partition thickness 100 { (0,${y}) (11000,${y}) }`).join("\n    ")}
    room id=a at (0,0) size 5000x6000 label "客厅"
    ${filled ? `room id=b at (5000,0) size 6000x${filled} label "客厅"` : ""}
  }
  place flat() as unit at (15000,15000) ${turn}`);
  const carry = (whole: string, parts: string, count: number) => {
    const warnings = (s: string) => lint(s).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
    expect([warnings(whole).length, warnings(parts).length]).toEqual([1, count]);
    const split = impact(whole, parts);
    const join = impact(parts, whole);
    expect([split.ok, join.ok]).toEqual([true, true]);
    expect(floors(split)).toEqual([count - 1, 0]);
    expect(floors(join)).toEqual([0, count - 1]);
  };

  it.each([
    ["rectangular", "(9000,6000)", ""],
    ["angled", "(8500,6000)", ""],
    ["curved", "arc (9000,6000) radius 5000 cw", ""],
    ["turned and mirrored", "(9000,6000)", "rotate 90 mirror x"],
  ])("a filled half still counts toward the split (%s shell)", (_, edge, turn) => {
    carry(divided(edge, [], 0, turn), divided(edge, [3000], 3000, turn), 1);
  });

  it("carries only one warning across a three-way split, even with two parts filled", () => {
    const shell = (cuts: number[], filled: number) => divided("(9000,6000)", cuts, filled);
    const whole = shell([], 0);
    carry(whole, shell([2000, 4000], 0), 3);
    carry(whole, shell([2000, 4000], 4000), 1);
  });

  it.each(["", "rotate 90", "mirror x", "rotate 270 mirror y"])(
    "a new empty place beyond the partition replaces the old warning (%s)",
    (turn) => {
      const shell = (after: boolean) =>
        plan(`  component flat() {
    wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    room id=a at (0,0) size ${after ? 1000 : 4000}x6000
    ${after ? "wall partition thickness 100 { (4000,0) (4000,6000) }\n    room id=b at (4000,0) size 5000x6000" : ""}
  }
  place flat() as unit at (15000,15000) ${turn}`);
      const [a, b] = [shell(false), shell(true)];
      site(a);
      site(b);
      for (const r of [impact(a, b), impact(b, a)]) {
        expect(r.ok).toBe(true);
        expect(floors(r)).toEqual([1, 1]);
      }
    },
  );

  it("pairs by the same walls even when a room moves inside them", () => {
    const shell = (x: number) =>
      plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  room id=a at (${x},0) size 5000x6000`);
    carry(shell(0), shell(4000), 1);
  });

  // Judge the new left face with the old room. An independent lint run on that
  // combination tells us whether there was already a warning in that place.
  it.each<[number, number, number, number, number, string, number?]>([
    [12000, 6000, 5900, 200, 0, ""],
    [12000, 6000, 5900, 200, 0, "rotate 90 mirror x"],
    [12000, 6000, 5900, 200, 0, "mirror x", 0],
    [12000, 6000, 5900, 391, 1, ""],
    [12000, 6000, 5900, 390, 0, ""],
    [32000, 16000, 15000, 700, 1, ""],
    [32000, 16000, 15000, 699, 0, "mirror y"],
    [5000, 2200, 2150, 350, 1, ""],
    [5000, 2200, 2150, 349, 0, ""],
  ])(
    "tests the old cover on the split face (%i × %i, x=%i, room y=%i, keep=%i, %s)",
    (w, h, x, y, kept, turn, next = 200) => {
      const shell = (split: boolean, moved: boolean) =>
        plan(`  component flat() {
    wall exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }
    room id=a at (0,${moved ? next : y}) size ${moved ? 1000 : x}x${h - (moved ? next : y)}
    ${
      split
        ? `wall partition thickness 100 { (${x},0) (${x},${h}) }
    room id=b at (${x},0) size ${w - x}x${h}`
        : ""
    }
  }
  place flat() as unit at (40000,40000) ${turn}`);
      const a = shell(false, false);
      const b = shell(true, true);
      site(a);
      site(b);
      expect(lint(shell(true, false)).filter((d) => d.code === "W_FLOOR_UNASSIGNED")).toHaveLength(kept);
      for (const r of [impact(a, b), impact(b, a)]) {
        expect(r.ok).toBe(true);
        expect(floors(r)).toEqual([1 - kept, 1 - kept]);
      }
    },
  );

  const hall = (walls: number, room: number, width = 52000) =>
    plan(`  wall exterior thickness 200 { (0,0) (${width},0) (${width},45000) (0,45000) close }
  room id=a at (0,0) size ${room}x45000
  for i in 0..15 {
    for j in 0..${walls / 15} {
      wall partition thickness 100 { (6000+i*3000,2000+j*3000) (7000+i*3000,2000+j*3000) }
    }
  }`);

  it("keeps a hall with 150 free-standing walls paired without any intersections", () => {
    const a = hall(150, 4000);
    const b = hall(150, 4100);
    site(a);
    site(b);
    for (const r of [impact(a, b), impact(b, a)]) {
      expect(r.ok).toBe(true);
      expect(floors(r)).toEqual([0, 0]);
      expect(r.coverage.diagnostics.status).toBe("compared");
      expect(r.summary.join("\n")).not.toContain("Unassigned floors not compared");
    }
  }, 30_000);

  const splitFloor = (split: boolean) =>
    `  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
  room id=a at (0,200) size ${split ? 1000 : 5900}x5800
  ${split ? "wall partition thickness 100 { (5900,0) (5900,6000) }\n  room id=b at (5900,0) size 6100x6000" : ""}`;

  it("does not infer a changed warning when the old cover on the split face cannot be traced", () => {
    const a = plan(splitFloor(false));
    const b = plan(splitFloor(true));
    // Both actual faces warn by share alone. Only the cross-plan reading needs the pieces.
    const read = vi.spyOn(pieces, "unassignedPieces");
    try {
      for (const [before, after] of [
        [a, b],
        [b, a],
      ] as const) {
        expect(floors(impact(before, after))).toEqual([1, 1]);
        read.mockClear().mockReturnValueOnce("unread");
        const r = impact(before, after);
        expect(read).toHaveBeenCalledTimes(1);
        expect(r.ok).toBe(true);
        expect(floors(r)).toEqual([0, 0]);
        expect(r.coverage.diagnostics.not_read).toContain("W_FLOOR_UNASSIGNED");
        expect(r.summary).toContain("Unassigned floors not compared (could not trace the empty floor)");
      }
    } finally {
      read.mockRestore();
    }
  });

  it.each(["unread", "unafforded"] as const)("limits omitted floor comparisons by reason (%s)", (reason) => {
    const neighbour = (
      full: boolean,
    ) => `wall exterior thickness 200 { (15000,0) (21000,0) (21000,6000) (15000,6000) close }
    room id=c at (15000,0) size ${full ? 6000 : 3000}x6000`;
    const building = (split: boolean) =>
      plan(`  level 1 {
    ${neighbour(split)}
  }
  level 2 {
    ${splitFloor(split)}
    ${neighbour(false)}
  }
  level 3 {
    ${neighbour(!split)}
  }
  level 4 {
    ${neighbour(false)}
  }`);
    // Only the level 2 cross-plan reading needs the pieces. Levels 1 and 3 change in
    // opposite directions. Levels 2 and 4 each have one exact match beside the edit.
    const read = vi.spyOn(pieces, "unassignedPieces");
    const on = (rows: Report["diagnostics"]["broke"]) =>
      rows
        .filter((d) => d.code === "W_FLOOR_UNASSIGNED")
        .map((d) => d.level)
        .sort();
    try {
      for (const join of [false, true]) {
        const a = building(join);
        const b = building(!join);
        const control = impact(a, b);
        expect(control.ok).toBe(true);
        expect(on(control.diagnostics.broke)).toEqual(join ? [1, 2] : [2, 3]);
        expect(on(control.diagnostics.healed)).toEqual(join ? [2, 3] : [1, 2]);
        read.mockClear().mockReturnValueOnce(reason);
        const r = impact(a, b);
        expect(read).toHaveBeenCalledTimes(1);
        expect(r.ok).toBe(true);
        expect(r.coverage.diagnostics.not_read).toContain("W_FLOOR_UNASSIGNED");
        const local = reason === "unread";
        expect(on(r.diagnostics.broke)).toEqual(local ? [join ? 1 : 3] : []);
        expect(on(r.diagnostics.healed)).toEqual(local ? [join ? 3 : 1] : []);
        expect(r.diagnostics.unchanged_count).toBe(control.diagnostics.unchanged_count - (local ? 1 : 2));
        expect(r.summary).toContain(
          local
            ? "Unassigned floors not compared on level 2 (could not trace the empty floor)"
            : "Unassigned floors not compared (comparison budget exhausted)",
        );
      }
    } finally {
      read.mockRestore();
    }
  });

  it("reports an unaffordable comparison of changed walls without guessing a floor change", () => {
    const a = hall(195, 4000);
    const b = hall(195, 4100, 52100);
    site(a);
    site(b);
    for (const r of [impact(a, b), impact(b, a)]) {
      expect(r.ok).toBe(true);
      expect(floors(r)).toEqual([0, 0]);
      expect(r.coverage.diagnostics.not_read).toContain("W_FLOOR_UNASSIGNED");
      expect(r.summary.join("\n")).toContain("Unassigned floors not compared (comparison budget exhausted)");
    }
  }, 30_000);

  it("ignores a covered neighbour crossing the old shell and a matching face on another storey", () => {
    // Of the original 5800 mm depth, only the upper 2850 mm is still wholly inside.
    const shell = (height: number) =>
      `wall exterior thickness 200 { (0,0) (9000,0) (9000,${height}) (0,${height}) close }`;
    const other = `${shell(6000)}
    wall partition thickness 100 { (0,3000) (9000,3000) }
    room at (0,0) size 9000x6000`;
    const levels = (after: boolean) =>
      plan(`  level 1 { ${other} }
  level 2 {
    ${shell(after ? 7000 : 6000)}
    room id=a at (0,0) size 5000x3000
    ${after ? "wall partition thickness 100 { (0,3000) (9000,3000) }\n    room at (0,3000) size 9000x4000" : ""}
  }`);
    const r = impact(levels(false), levels(true));
    expect(r.ok).toBe(true);
    expect(floors(r)).toEqual([1, 1]);
    for (const rows of [r.diagnostics.broke, r.diagnostics.healed])
      expect(rows.filter((d) => d.code === "W_FLOOR_UNASSIGNED").map((d) => d.level)).toEqual([2]);
  });

  it("one small remnant alone is a different floor, even if wholly contained", () => {
    const shell = (height: number) =>
      plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,${height}) (0,${height}) close }
  room id=a at (0,0) size 5000x2000`);
    // 3100 leaves 2900 clear, exactly half. One millimetre less no longer qualifies.
    for (const [height, expected] of [
      [3100, [0, 0]],
      [3099, [1, 1]],
    ] as const) {
      const small = shell(height);
      site(small);
      const r = impact(shell(6000), small);
      expect(r.ok).toBe(true);
      expect(floors(r)).toEqual(expected);
    }
  });

  it("is two when the box of one floor holds the other: a cell, and the L round it", () => {
    const CELL = '  room id=closet at (5000,0) size 3000x3000 label "Closet"\n';
    const L = "(0,0) (5000,0) (5000,3000) (8000,3000) (8000,6000) (0,6000)";
    const shell = (rooms: string, x = 5000) =>
      plan(`  wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=c partition thickness 100 { (${x},0) (${x},3000) (8000,3000) }
  door id=d at (6500,3000) width 800 wall c
${rooms}`);
    const hall = '  room id=hall at (0,3000) size 2000x3000 label "Hall"';
    const before = shell(CELL + hall);
    const after = shell(`  room id=hall polygon ${L} label "Hall"`);
    for (const s of [before, after]) site(s);
    expect(floors(impact(before, after))).toEqual([1, 1]);
    expect(floors(impact(after, before))).toEqual([1, 1]);
    // The same L with the cell's wall 400 mm further in is one floor still.
    expect(
      floors(impact(before, shell(CELL.replace("5000", "5400").replace("size 3000", "size 2600") + hall, 5400))),
    ).toEqual([0, 0]);
  });

  it("two separate floors on one wall are two, though both are raised on that wall", () => {
    const cells = (first: string, second: string) =>
      plan(`  wall id=w exterior thickness 200 { (0,0) (12000,0) }
  wall exterior thickness 200 { (0,0) (0,4000) (4000,4000) (4000,0) }
  wall exterior thickness 200 { (8000,0) (8000,4000) (12000,4000) (12000,0) }
  room id=far at (20000,0) size 3000x3000 label "Far"
  door id=d1 at (2000,0) width 900 wall w
  door id=d2 at (10000,0) width 900 wall w
${first}${second}`);
    const room = (id: string, x: number) => `  room id=${id} at (${x},0) size 4000x4000 label "${id}"\n`;
    const [a, b] = [cells(room("one", 0), ""), cells("", room("two", 8000))];
    expect([site(a).slice(0, 9), site(b).slice(0, 9)]).toEqual(["wall id=w", "wall id=w"]);
    expect(floors(impact(a, b))).toEqual([1, 1]);
  });

  it("is two when the floor is another one", () => {
    // The same rooms, and the empty floor is in another shell.
    const two = (first: number, second: number) =>
      plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall exterior thickness 200 { (20000,0) (29000,0) (29000,6000) (20000,6000) close }
  room id=a at (0,0) size ${first}x6000 label "A"
  room id=b at (20000,0) size ${second}x6000 label "B"`);
    expect(floors(impact(two(5000, 9000), two(9000, 5000)))).toEqual([1, 1]);
  });
});

suite("beside the rows (RM2.3)", () => {
  const room = 'room id=h at (0,0) size 9000x4000 label "Hall"\n';
  const paving = (xs: readonly number[], clause = "") =>
    xs.map((x) => `outdoor paving at (${x},5000) size 2000x1000${clause}\n`).join("");

  it("outdoor surfaces with no written id pair by where they stand, not by their number", () => {
    const [a, b] = [plan(room + paving([0, 3000, 6000])), plan(room + paving([3000, 6000]))];
    const gone = impact(a, b);
    expect(gone.changed.map((c) => [c.name, c.change, c.by_number])).toEqual([["paving_1", "removed", undefined]]);
    const came = impact(b, a);
    expect(came.changed.map((c) => [c.name, c.change, c.by_number])).toEqual([["paving_1", "added", undefined]]);
    // One that moved while another went cannot be told from them all: said, not guessed in silence.
    const both = impact(a, plan(room + paving([3400, 6400])));
    expect(both.changed.length).toBeGreaterThan(0);
    const moved = both.changed.filter((x) => x.change === "moved");
    expect(moved.length).toBeGreaterThan(0);
    for (const c of moved) expect(c.by_number).toBe(true);
  });

  it("a storey's own figures are named in `not_read`, and an edit of one has no row", () => {
    const src = plan(
      "  level 1 height 2800 { room id=a at (0,0) size 3000x3000 }\n  level 2 { room id=b at (0,0) size 3000x3000 }",
    );
    const r = edit(src, "height 2800", "height 3100");
    expect(changed(r)).toEqual([]);
    for (const part of [r.coverage!.elements, r.coverage!.other_storeys!])
      expect(part.not_read).toEqual(expect.arrayContaining(["level.height", "level.clear", "level.slab"]));
  });

  it("the exterior walls two instances derived have a name each; one alone keeps the plain one", () => {
    const unit = `  component u(w) {
    room id=a at (0,0) size w x 3000
    walls from rooms exterior 200 partition 100
  }\n`;
    const two = plan(`${unit}  place u(3000) as p at (0,0)\n  place u(4000) as q at (20000,0) rotate 90`);
    const names = (r: Report) => r.changed.filter((c) => c.kind === "wall").map((c) => c.name);
    expect(names(edit(two, "u(4000)", "u(4500)"))).toEqual(["the exterior wall derived from the rooms in q"]);
    expect(names(edit(two, "u(3000)", "u(3500)"))).toEqual(["the exterior wall derived from the rooms in p"]);
    const one = plan(`${unit}  place u(3000) as p at (0,0)`);
    expect(names(edit(one, "u(3000)", "u(3500)"))).toEqual(["the exterior wall derived from the rooms"]);
  });

  it("an error both sides have is listed, beside the ones only one has", () => {
    const src = plan("  room id=a at (0,0) size 3000x3000\n  room id=a at (9000,0) size 3000x3000");
    const r = impact(src, src.replace("9000", "8000").replace("units mm", "units mm\n  furniture bed at (nope,0)"));
    expect(r.ok).toBe(false);
    expect(r.diagnostics.unchanged_errors?.map((d) => d.code)).toEqual(["E_DUP_ID"]);
    expect(r.diagnostics.broke.map((d) => d.code)).toContain("E_UNKNOWN_REF");
    expect(r.diagnostics.broke.map((d) => d.code)).not.toContain("E_DUP_ID");
    expect(r.summary.some((l) => l === "Errors both sides have (1):")).toBe(true);
    const fine = plan("  room id=a at (0,0) size 3000x3000");
    expect(impact(fine, fine).diagnostics).not.toHaveProperty("unchanged_errors");
  });
});

const lets = (n: number): string => Array.from({ length: n }, (_, i) => `  let a${i} = ${i}`).join("\n");
const names = (n: number, by: string): string => Array.from({ length: n }, (_, i) => `a${i}`).join(by);
/** One plan resolved without the trace and with it, outside every memo. */
const both = (src: string) => {
  const ast = parse(src).plan!;
  const run = () => resolveAllUnmemoised(ast, BUILTIN_REGISTRY, NULL_WORLD);
  return { plain: run(), traced: traceScopes(run) };
};

suite("the trace beside the resolution", () => {
  /** What the review of this card found: many places, each with a thousand bindings in sight. */
  const PLACES = plan(
    `${lets(1000)}
  component c() { room id=r at (0,0) size 3000x3000 }
${Array.from({ length: 1400 }, (_, i) => `  place c() as u${i} at (${i * 4000},0)`).join("\n")}`,
  );

  it("costs the plan no step and changes no diagnostic, however much is in sight of a `place`", () => {
    const { plain, traced } = both(PLACES);
    expect(evaluationSteps(plain)).toBeGreaterThan(4_500_000);
    expect(evaluationSteps(traced.value)).toBe(evaluationSteps(plain));
    expect(traced.value.diagnostics).toEqual(plain.diagnostics);
    expect(plain.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(traced.trace.exhausted).toBe(false);
  }, 60_000);

  it("and resolves to the same plan, function values and frames aside", () => {
    const src = plan(`  let W = 3000
  let f(a) = a + W
  component c(w) { let H = f(w) - w
    room id=r at (0,0) size w x H
    furniture chair at (H/2, 200) size 500x500 }
  for i in 0..3 { room at (i*W, 9000) size W x 3000 }
  place c(W) as p at (20000,0) rotate 90
  W = W + 1
  place c(W) as q at (30000 + W,0) mirror x`);
    const { plain, traced } = both(src);
    expect(traced.value.ir!.elements).toHaveLength(7);
    expect(traced.value.ir).toEqual(plain.ir);
    expect(traced.value.diagnostics).toEqual(plain.diagnostics);
    expect(evaluationSteps(traced.value)).toBe(evaluationSteps(plain));
  });

  it("asking `impact` for the bindings leaves the plan everyone else reads as it was", () => {
    const src = plan("  let W = 3000\n  room id=r at (0,0) size W x 3000");
    const snapshot = structuredClone(resolvePlan(src).ir!.elements);
    impact(src, src.replace("3000\n", "3500\n"));
    expect(resolvePlan(src).ir!.elements).toEqual(snapshot);
  });

  it("work count: a name is looked up in no more than the bindings in sight, whatever the depth", () => {
    // 6,000 turns of a sum of 200 names, 120 blocks deep: a walk of every block for every name reads 144 M.
    const inner = `for i in 0..6000 { let t = ${names(200, " + ")} }`;
    const src = plan(`${lets(200)}\n${"  if true {".repeat(120)} ${inner}${" }".repeat(120)}`);
    const { plain, traced } = both(src);
    expect(plain.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(traced.trace.work).toBeGreaterThan(6000 * 200);
    expect(traced.trace.work).toBeLessThan(6000 * 210);
    // Blocks that bind something of their own are read too, each once for all the names.
    const own = Array.from({ length: 100 }, (_, i) => `  if true { let b${i} = 1`).join("\n");
    const deep = both(plan(`${lets(200)}\n${own} ${inner.replace("6000", "4000")}${" }".repeat(100)}`));
    expect(deep.traced.trace.work).toBeLessThan(evaluationSteps(deep.plain));
  }, 60_000);

  it("a trace past its own count is said as not compared, and nothing is guessed", () => {
    // 2,000 names of a module, in a branch that is never taken: the resolution never reads them.
    const world = makeVirtualWorld({
      "m.arch": `plan "M" {
${lets(2000)}
  component c(n) {
    let z = a0
    room id=r at (0,0) size n x 3000
    for i in 0..6000 { let t = false && max(${names(2000, ", ")}) > 0 }
  }
}
`,
    });
    const src = plan('  import "m.arch": c\n  let N = 3000\n  place c(N) as p at (0,0)');
    const r = edit(src, "N = 3000", "N = 3500", world);
    expect([r.lets, r.changed, r.held]).toEqual([[], [], []]);
    expect(r.coverage!.elements).toMatchObject({ status: "not_compared", reason: "budget" });
    expect(r.summary.some((l) => l.startsWith("Lets and elements not compared"))).toBe(true);
  }, 60_000);

  it.each(["", "level 2 "])(
    "a trace that runs out in the reads of the report is said as not compared too (%s)",
    (storey) => {
      // The after side resolves some 350 units under its count, and its 700 rooms read past it: from there on
      // a room had no binding of `W`, and was held by `W 3000 → (none)`.
      const world = makeVirtualWorld({
        "m.arch": `plan "M" {
${lets(2000)}
  component c(k) {
    let z = a0
    for i in 0..k { let t = false && max(${names(2000, ", ")}) > 0 }
  }
}
`,
      });
      const rooms = "for i in 0..700 { room at (i * W, 9000) size 3000x3000 }";
      const src = plan(`  import "m.arch": c
  let K = 4900
  let W = 3000
  ${storey ? `level 1 { place c(K) as p at (0,0) }\n  ${storey}{ ${rooms} }` : `place c(K) as p at (0,0)\n  ${rooms}`}`);
      const r = edit(src, "K = 4900", "K = 4970", world);
      expect(r.coverage!.elements).toMatchObject({ status: "not_compared", reason: "budget" });
      expect([r.lets, r.changed, r.held, r.other_storeys]).toEqual([[], [], [], undefined]);
      expect(r.summary.some((l) => l.startsWith("Lets and elements not compared"))).toBe(true);
    },
    60_000,
  );

  it("work count: a product of factors is asked once for each whether it is zero", () => {
    const count = (n: number): number => {
      const e = (parse(plan(`  room id=r at (${names(n, " * ")}, 0) size 3000x3000`)).plan!.body.at(-1) as RoomNode)
        .at!;
      let work = 0;
      const spend = (k: number): boolean => {
        work += k;
        return true;
      };
      const left = timesZero(spend, { node: e, env: new Map([["a0", { t: "num", v: 0 }]]) });
      expect(left.size).toBe(n - 1);
      return work;
    };
    const [half, whole] = [count(128), count(256)];
    expect(whole).toBeGreaterThan(256);
    expect(whole).toBeLessThan(2.1 * half);
  });
});
