/**
 * A component imported by name calls the components of its OWN file (RM9.935, `calledIn`, `src/import.ts`):
 * the ones written or imported there, before one of the same name in the plan that calls it. The oracle
 * is the same source in one file, or the module imported whole. A name its own file does not have is still
 * looked up where the component was called from, as it always was.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld } from "../src/index.js";
import { impact } from "../src/impact.js";
import type { Statement } from "../src/ast.js";
import { bindingSide, definitionsOf } from "../src/impact-bindings.js";
import { storeySharedStatements } from "../src/ir/shared-statements.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { refactor } from "../src/refactor.js";
import { resolvePlan } from "../src/resolve-full.js";
import { MAX_TRACE_WORK, traceScopes } from "../src/scope-trace.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const plan = (...body: string[]): string => `plan "P" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
const box = (name: string, w: number, d = 300): string =>
  `component ${name}() { room id=r at (0,0) size ${w}x${d} label "${name}" }`;
type Files = Record<string, string>;
const at = (files: Files) => ({ world: makeVirtualWorld(files), noCache: true });
const rooms = (src: string, files: Files): string[] => {
  const r = compile(src, at(files));
  expect(r.errors).toEqual([]);
  return describe(src, at(files)).rooms.map((x) => `${x.id} ${x.bbox!.w}x${x.bbox!.h}`);
};

const HELPER = { "m.arch": plan(box("s2", 2000), "component s1() { place s2() as i at (0,0) }") };
const CHAIN = {
  "n.arch": plan(box("s2", 2000)),
  "m.arch": plan('import "n.arch": s2', "component s1() { place s2() as i at (0,0) }"),
};
const S1 = ['import "m.arch": s1', "place s1() as g at (0,0)"];

suite("a component imported by name calls its own file's components", () => {
  it.each([
    ["written there", HELPER],
    ["imported there", CHAIN],
  ])("one %s, with nothing of that name in the plan", (_, files) => {
    expect(rooms(plan(...S1), files)).toEqual(["g.i.r 2000x300"]);
  });

  it.each([
    ["written there", HELPER],
    ["imported there", CHAIN],
  ])("one %s, not the plan's own of the same name", (_, files) => {
    expect(rooms(plan(box("s2", 777), ...S1, "place s2() as own at (5000,0)"), files)).toEqual([
      "g.i.r 2000x300",
      "own.r 777x300",
    ]);
  });

  it("by a bare call, in a loop, a branch and a zone", () => {
    const body = (inner: string): Files => ({ "m.arch": plan(box("s2", 2000), `component s1() { ${inner} }`) });
    for (const inner of ["s2()", "for i in 0..1 { s2() }", "if 1 < 2 { s2() }", "zone z { s2() }"])
      expect(rooms(plan(box("s2", 777), ...S1), body(inner))).toEqual(["g.r 2000x300"]);
  });

  it("under another name, and through a helper's helper", () => {
    const files = {
      "m.arch": plan(
        box("s3", 2000),
        "component s2() { place s3() as k at (0,0) }",
        "component s1() { place s2() as i at (0,0) }",
      ),
    };
    const src = plan('import "m.arch": s1 as s3', box("s2", 777), "place s3() as g at (0,0)");
    expect(rooms(src, files)).toEqual(["g.i.k.r 2000x300"]);
  });

  it("two files with a helper of one name each keep theirs, in either order", () => {
    const files = {
      "a.arch": plan(box("h", 1000), "component a() { place h() as i at (0,0) }"),
      "b.arch": plan(
        box("h", 2000),
        'import "a.arch": a',
        "component b() { place h() as i at (0,0)\n place a() as j at (0,300) }",
      ),
    };
    const places = ["place a() as x at (0,0)", "place b() as y at (9000,0)"];
    const imports = ['import "a.arch": a', 'import "b.arch": b'];
    const want = ["x.i.r 1000x300", "y.i.r 2000x300", "y.j.i.r 1000x300"];
    expect(rooms(plan(...imports, ...places), files)).toEqual(want);
    expect(rooms(plan(...imports.reverse(), ...places), files)).toEqual(want);
  });

  it.each(["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"])(
    "draws what one file draws, placed%s",
    (turn) => {
      const files = {
        "m.arch": plan(
          "let W = 5000",
          "component shell() { wall id=s exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close }\n door id=d on s at 1000 width 900 }",
          "component s1() { room id=r at (0,0) size W x 3000\n shell() }",
        ),
      };
      const one = files["m.arch"].replace(/\n}\n$/, `\n  place s1() as g at (0,0)${turn}\n}\n`);
      const src = plan('import "m.arch": s1', box("shell", 777), `place s1() as g at (0,0)${turn}`);
      expect(compile(src, at(files)).svg).toBe(compile(one, { noCache: true }).svg);
      expect(compile(src, at(files)).diagnostics.map((d) => d.code)).toEqual(
        compile(one).diagnostics.map((d) => d.code),
      );
      expect(lint(src, at(files)).map((d) => d.code)).toEqual(lint(one).map((d) => d.code));
    },
  );

  it("takes the `set` of the file the helper is written in, over the caller's file's", () => {
    const door =
      "component s2() { wall id=w exterior thickness 200 { (0,0) (5000,0) }\n door id=d on w at 1000 width 900 }";
    const files = {
      "n.arch": plan("set door(swing: out)", door),
      "m.arch": plan("set door(hinge: right)", 'import "n.arch": s2', "component s1() { s2() }"),
    };
    const own =
      "wall id=w exterior thickness 200 { (0,0) (5000,0) }\n door id=d on w at 1000 width 900 hinge right swing out";
    expect(compile(plan('import "m.arch": s1', "s1()"), at(files)).svg).toBe(compile(plan(own), { noCache: true }).svg);
  });
});

suite("a name the component's own file does not have", () => {
  const CALLS = {
    "m.arch": plan(box("s2", 2000), "component s1() { place s2() as i at (0,0)\n place x() as j at (0,300) }"),
  };

  it("is the calling plan's, whose own calls stay its own", () => {
    const src = plan(box("s2", 777), "component x() { place s2() as k at (0,0) }", ...S1);
    expect(rooms(src, CALLS)).toEqual(["g.i.r 2000x300", "g.j.k.r 777x300"]);
  });

  it("is refused where nothing on the way has it, with the nearest of its own file's names", () => {
    const files = { "m.arch": plan(box("sofa_set", 2000), "component s1() { sofa_sett() }") };
    const [e] = compile(plan(...S1), at(files)).diagnostics;
    expect([e!.code, e!.file, e!.hints]).toEqual(["E_UNKNOWN_COMPONENT", "m.arch", ['did you mean "sofa_set"?']]);
  });

  it("is not looked up past a file imported whole", () => {
    const files = { "m.arch": plan("x()") };
    const src = plan('import "m.arch" as w', box("x", 777), "place w() as g at (0,0)");
    expect(compile(src, at(files)).diagnostics.map((d) => d.code)).toContain("E_UNKNOWN_COMPONENT");
  });
});

suite("the readers of the source follow the same component", () => {
  const wide = {
    "m.arch": plan(
      "component s2(w) { let d = w\n room id=r at (0,0) size w x d }",
      "component s1() { let q = 2000\n place s2(q) as i at (0,0) }",
    ),
  };
  const src = plan("component s2(z) { room id=r at (0,0) size z x 300 }", ...S1);
  const rowOf = (s: string, files: Files) =>
    describe(s, { ...at(files), facts: ["depends"] }).depends!.elements.find((e) => e.id === "g.i.r")!;

  it("`depends` reads the names its own file binds", () => {
    expect(rowOf(src, wide).params).toEqual(["d", "w"]);
    expect(describe(src, { ...at(wide), facts: ["provenance"] }).provenance).toEqual(
      describe(plan(...S1), { ...at(wide), facts: ["provenance"] }).provenance,
    );
  });

  it("`impact` names the change in the helper, not the plan's component of that name", () => {
    const after = { "m.arch": wide["m.arch"].replace("q = 2000", "q = 2500") };
    const both = (s: string) => impact(s, s, { beforeWorld: makeVirtualWorld(wide), world: makeVirtualWorld(after) });
    expect(both(src)).toEqual(both(plan(...S1)));
  });

  it("`refactor` refuses a name only a helper of an imported file reads", () => {
    const files = {
      "m.arch": plan("component s2() { column at (0,0) size BAY x 300 }", "component s1() { if 2 < 1 { s2() } }"),
    };
    const by = (s: string) => refactor(s, { kind: "extract-let", name: "BAY", literal: "3000", at: "all" }, at(files));
    expect(by(plan(...S1, "room id=a at (0,0) size 3000x3000"))).toEqual(
      by(plan('import "m.arch": s1, s2', S1[1]!, "room id=a at (0,0) size 3000x3000")),
    );
    expect(by(plan(...S1, "room id=a at (0,0) size 3000x3000")).ok).toBe(false);
  });

  it("a fix is withheld from a helper two storeys reach", () => {
    const files = { "m.arch": plan(box("s2", 2000), "component s1() { s2() }") };
    const s = `plan "P" {\n import "m.arch": s1\n ${box("s2", 777)}\n level 1 { s1() }\n level 2 { s1() }\n level 3 { s2() }\n}`;
    const linked = link(parse(s, BUILTIN_REGISTRY).plan!, makeVirtualWorld(files), BUILTIN_REGISTRY).plan;
    const shared = [...(storeySharedStatements(linked) as ReadonlySet<Statement>)].filter((x) => x.kind === "room") as {
      label?: unknown;
    }[];
    expect(shared).toHaveLength(1);
    expect(JSON.stringify(shared[0]!.label)).toContain('"s2"');
    expect(linked.components.get("s2")!.body).not.toContain(shared[0]);
  });
});

suite("a helper reached only through another component", () => {
  const opening = "wall id=w exterior thickness 200 { (0,0) (5000,0) }\n window id=o on w at 1000 width 900 sill 600";
  it.each([
    ["by a bare call", "h()"],
    ["in a zone", "zone z { h() }"],
    ["in a branch", "if 1 < 2 { h() }"],
  ])("writes its heights into `describe()` as in one file, called %s", (_, call) => {
    const body = [`component h() { ${opening} }`, `component g() { ${call} }`, `component f() { g() }`];
    const files = { "m.arch": plan(...body, "f()") };
    const one = describe(plan(...body, "f()"));
    expect(JSON.stringify(one)).toContain("600");
    expect(describe(plan('import "m.arch": f', "f()"), at(files))).toEqual(one);
    expect(describe(plan('import "m.arch" as m', "m()"), at(files)).windows).toEqual(one.windows);
  });

  // `b` calls `x`, which its own file does not have: it is `a`'s when `a` calls `b`, and nobody's in the plan.
  const files = (bay = 3000) => ({
    "b.arch": plan("component b() { let q = 1000\n x(q) }"),
    "a.arch": plan(
      'import "b.arch": b',
      `let BAY = ${bay}`,
      "component x(w) { room id=r at (w,0) size BAY x 3000 }",
      "component a() { b() }",
    ),
  });
  const ba = ['import "b.arch": b', 'import "a.arch": a'];
  const orders: [string, string[]][] = [
    ["b first", ba],
    ["a first", [...ba].reverse()],
    ["a alone", [ba[1]!]],
  ];
  const keep = "keep min clear g.r 1000";
  const body = ["place a() as g at (0,0)", keep];
  const facts = (src: string, f: Files) => describe(src, { ...at(f), facts: ["depends", "provenance"] });

  it.each(orders)("is read by `depends` and `provenance` whatever the import order: %s", (_, imports) => {
    const r = facts(plan(...imports, ...body), files());
    expect(r.depends!.elements.find((e) => e.id === "g.r")!.params).toEqual(["BAY", "w"]);
    const first = facts(plan(...orders[2]![1], ...body), files());
    expect(r.depends).toEqual(first.depends);
    expect(r.provenance).toEqual(first.provenance);
  });

  it.each(orders)("is read by `impact` whatever the import order: %s", (_, imports) => {
    const change = (i: string[], after: Files) => {
      const src = plan(...i, ...body);
      return impact(src, src, { beforeWorld: makeVirtualWorld(files()), world: makeVirtualWorld(after) });
    };
    const arg = { ...files(), "b.arch": files()["b.arch"].replace("1000", "1500") };
    for (const after of [files(3500), arg]) {
      const r = change(imports, after);
      expect(r.ok && JSON.stringify(r.changed)).toContain("g.r");
      const alone = change(orders[2]![1], after);
      expect([r.lets, r.changed]).toEqual([alone.lets, alone.changed]);
    }
  });

  it("is two components where two callers give the name two", () => {
    const own = "component x(w) { let PLAN = 700\n room id=r at (w,0) size PLAN x 300 }";
    const calls = ["place b() as p at (0,9000)", "place a() as g at (0,0)"];
    for (const imports of [ba, [...ba].reverse()])
      for (const order of [calls, [...calls].reverse()]) {
        const src = plan(...imports, own, ...order);
        const rows = facts(src, files()).depends!.elements;
        expect(["p.r", "g.r"].map((id) => rows.find((e) => e.id === id)!.params)).toEqual([
          ["PLAN", "w"],
          ["BAY", "w"],
        ]);
      }
  });

  // `b` calls `x(q)`: the plan's own where the plan calls `b`, and `a`'s where `a` does.
  const TWO = [
    "component x(z) { room id=r at (z,0) size 700 x 300 }",
    "place b() as p at (0,9000)",
    "place a() as g at (0,0)",
  ];
  const WHY = (r: ReturnType<typeof impact>, id: string) => r.changed.find((c) => c.id === id)?.why.map((w) => w.name);

  it("`impact` names the parameter of each component one call can run", () => {
    const after = { ...files(), "b.arch": files()["b.arch"].replace("1000", "1500") };
    const worlds = { beforeWorld: makeVirtualWorld(files()), world: makeVirtualWorld(after) };
    for (const imports of [ba, [...ba].reverse()]) {
      const src = plan(...imports, ...TWO);
      const r = impact(src, src, worlds);
      expect(WHY(r, "p.r")).toEqual(["z", "q"]);
      expect(WHY(r, "g.r")).toEqual(["w", "q"]);
    }
  });

  it("an argument written another way is reported for each component its call can run", () => {
    const b = (arg: string) => ({ ...files(), "b.arch": plan(`component b() { let q = 1000\nx(${arg}) }`) });
    const detail = (from: string, to: string, imports: readonly string[]) => {
      const src = plan(...imports, ...TWO);
      const r = impact(src, src, { beforeWorld: makeVirtualWorld(b(from)), world: makeVirtualWorld(b(to)) });
      return ["p.r", "g.r"].map((id) => r.changed.find((c) => c.id === id)?.detail);
    };
    for (const imports of [ba, [...ba].reverse()]) {
      const rule = (name: string) => `placement rule changed: it reads ${name}, which is defined another way`;
      expect(detail("1000", "q", imports)).toEqual([rule("z"), rule("w")]);
      expect(detail("q", "q * 1", imports)).toEqual([rule("z"), rule("w")]);
      // One written number in place of another is a move alone.
      expect(detail("1000", "1500", imports)).toEqual(["moved 500 mm right", "moved 500 mm right"]);
      // Both parameters keep the argument itself, not only its text.
      const src = plan(...imports, ...TWO);
      const ast = resolvePlan(src, { world: makeVirtualWorld(b("1000")) }).plan!;
      const defs = definitionsOf(ast)![0]!;
      const { groups } = bindingSide(src, ast, defs, traceScopes(() => undefined).trace, new Map())!;
      const params = [...groups.values()].filter((g) => g.name === "z" || g.name === "w");
      expect(params.map((g) => [g.name, g.plain]).sort()).toEqual([
        ["w", true],
        ["z", true],
      ]);
    }
  });

  it("an argument is written out once however many components its call can run, within the trace's bound", () => {
    const n = 40;
    const many: Files = { "b.arch": plan("component b() { x(1000) }") };
    for (let i = 0; i < n; i++)
      many[`a${i}.arch`] = plan(
        'import "b.arch": b',
        `component x(w${i}) { room id=r at (w${i},${i * 400}) size 300 x 300 }`,
        `component a${i}() { b() }`,
      );
    const each = Array.from({ length: n }, (_, i) => i);
    const src = plan(
      ...each.map((i) => `import "a${i}.arch": a${i}`),
      ...each.map((i) => `place a${i}() as g${i} at (0,0)`),
    );
    const world = makeVirtualWorld(many);
    const ast = resolvePlan(src, { world }).plan!;
    const defs = definitionsOf(ast)![0]!;
    const call = [...defs.values()].find((d) => d.def.name === "b")!;
    expect(call.runs.get("x")!.size).toBe(n);
    let reads = 0;
    const statement = call.def.body[0] as { args: unknown[] };
    const arg = statement.args[0] as { value: number };
    const { value } = arg;
    Object.defineProperty(arg, "value", { enumerable: true, get: () => value + 0 * reads++ });
    const side = (room?: number) => {
      const { trace } = traceScopes(() => undefined);
      if (room !== undefined) trace.spend(MAX_TRACE_WORK - room);
      const before = trace.work;
      return { side: bindingSide(src, ast, defs, trace, new Map()), work: trace.work - before };
    };
    const whole = side();
    expect(whole.side).toBeDefined();
    expect(reads).toBeLessThanOrEqual(2);
    expect(whole.work).toBeGreaterThanOrEqual(n);
    expect(side(whole.work).side).toBeDefined();
    expect(side(whole.work - 1).side).toBeUndefined();
  });

  it("withholds a fix that would change another storey, whichever component each storey's call runs", () => {
    const shared: Files = {
      "b.arch": plan("component b() { x() }"),
      "a.arch": plan(
        'import "b.arch": b',
        "component x() { room id=r at (0,0) size 3000x3000 }",
        "component a() { b() }",
      ),
    };
    const own =
      "component x() { wall id=w exterior thickness 200 { (0,0) (5000,0) }\n door id=d on w at 1000 width 900 head 2700 }";
    const levels = ["height 2400 { b() }", "height 3000 { b() }", "{ a() }", "{ a() }"];
    for (const order of [levels, [...levels].reverse()]) {
      const src = plan(...ba, own, ...order.map((l, i) => `level ${i + 1} ${l}`));
      const above = compile(src, at(shared)).diagnostics.filter((d) => d.code === "E_OPENING_ABOVE_WALL");
      expect(above).toHaveLength(1);
      expect(above[0]!.fixes).toBeUndefined();
      const linked = link(parse(src, BUILTIN_REGISTRY).plan!, makeVirtualWorld(shared), BUILTIN_REGISTRY).plan;
      const kinds = [...(storeySharedStatements(linked) as ReadonlySet<Statement>)].map((s) => s.kind).sort();
      expect(kinds).toEqual(["door", "instance", "instance", "room", "wall"]);
    }
  });

  it("is refused by `refactor` in either import order", () => {
    for (const [, imports] of orders) {
      const src = plan(...imports, "place a() as g at (0,0)", "room id=k at (0,9000) size 2500x2500");
      const r = refactor(src, { kind: "extract-let", name: "BAY", literal: "2500", at: "all" }, at(files()));
      expect(r.ok ? "" : r.reason).toBe("imported-name");
    }
  });

  it("is read a bounded number of times where each file has two ways to the next", () => {
    const deep: Files = { "z.arch": plan("component z() { x() }") };
    const names = ["p", "q"];
    for (let k = 0; k < 24; k++)
      for (const n of names)
        deep[`${n}${k}.arch`] = plan(
          ...(k === 23 ? ['import "z.arch": z'] : names.map((m) => `import "${m}${k + 1}.arch": ${m}${k + 1}`)),
          `component ${n}${k}() { ${k === 23 ? "z()" : `if 2 < 1 { p${k + 1}()\n q${k + 1}() }`} }`,
        );
    const src = plan('import "p0.arch": p0', "p0()", "room id=k at (0,0) size 2500x2500");
    const r = facts(src, deep);
    expect(r.rooms.map((x) => x.id)).toEqual(["k"]);
    expect(r.depends!.omitted).toBe("budget");
    const edit = refactor(src, { kind: "extract-let", name: "BAY", literal: "2500", at: "all" }, at(deep));
    expect(edit.ok ? "" : edit.reason).toBe("too-large");
    const storeys = plan('import "p0.arch": p0', "level 1 { p0() }", "level 2 { p0() }");
    const linked = link(parse(storeys, BUILTIN_REGISTRY).plan!, makeVirtualWorld(deep), BUILTIN_REGISTRY).plan;
    expect(storeySharedStatements(linked)).toBe("all");
    expect(impact(src, src, { beforeWorld: makeVirtualWorld(deep), world: makeVirtualWorld(deep) }).ok).toBe(true);
  }, 60_000);
});
