/**
 * An imported component starts from the `set` defaults of the file it is written in (RM9.555;
 * `enterComponent`, `src/ir/expand.ts`). The oracle is the module compiled alone, or the same
 * source written inline.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, makeVirtualWorld, planToJson } from "../src/index.js";
import { parse } from "../src/parser.js";
import { link } from "../src/import.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { evaluationSteps, resolveAll } from "../src/ir.js";
import type { RDoor } from "../src/ir.js";

const plan = (...body: string[]): string => `plan "P" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;
/** A component `name` that is one room with one door, whose clauses are `door`. */
const shop = (name: string, door = "", inner = ""): string =>
  `component ${name}() {\n    ${inner}\n    room id=r at (0,0) size 5000x4000 label "Shop"\n    wall id=s exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n    door id=d on s at 1000 width 900 ${door}\n  }`;

type Files = Record<string, string>;
function resolved(src: string, files: Files) {
  const world = makeVirtualWorld(files);
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  const linked = link(ast!, world, BUILTIN_REGISTRY);
  const all = resolveAll(linked.plan, BUILTIN_REGISTRY, world);
  expect(compile(src, { world, noCache: true }).errors).toEqual([]);
  return all;
}
/** Every door of the plan as `id: hinge swing`, sorted by id. */
function doors(src: string, files: Files = {}): string[] {
  const { ir, levels } = resolved(src, files);
  return (levels.length > 0 ? levels.map((l) => l.ir) : [ir])
    .flatMap((p) => p.elements)
    .filter((e): e is RDoor => e.kind === "door")
    .map((d) => `${d.id}: ${d.hinge} ${d.swing}`)
    .sort();
}

suite("a component starts from its own file's `set` (RM9.555)", () => {
  const LIBS = plan("set door(swing: out)", shop("c"), "place c() as a at (0,0)");

  it("the card's example: whole-file and by name, the door opens as in the file alone", () => {
    expect(doors(LIBS)).toEqual(["a.d: left out"]);
    expect(doors(plan('import "l.arch" as wing', "place wing() as x at (0,0)"), { "l.arch": LIBS })).toEqual([
      "x.a.d: left out",
    ]);
    expect(doors(plan('import "l.arch": c', "place c() as x at (0,0)"), { "l.arch": LIBS })).toEqual(["x.d: left out"]);
    expect(doors(plan('import "l.arch": c as k', "k()"), { "l.arch": LIBS })).toEqual(["d: left out"]);
  });

  it.each([0, 90, 180, 270].flatMap((r) => ["", " mirror x", " mirror y"].map((m) => `rotate ${r}${m}`)))(
    "draws what the inline form draws under `place … %s`",
    (frame) => {
      const world = makeVirtualWorld({ "l.arch": LIBS });
      const at = `place c() as x at (9000,9000) ${frame}`;
      expect(compile(plan('import "l.arch": c', at), { world, noCache: true }).svg).toBe(
        compile(plan("set door(swing: out)", shop("c"), at), { noCache: true }).svg,
      );
    },
  );

  it("wins over the importing plan's `set` key by key; a key it does not write comes from that plan", () => {
    const root = plan(
      "set door(hinge: right, swing: in)",
      'import "l.arch": c',
      'import "l.arch" as wing',
      "place c() as x at (0,0)",
      "place wing() as y at (9000,0)",
    );
    expect(doors(root, { "l.arch": LIBS })).toEqual(["x.d: right out", "y.a.d: right out"]);
  });

  it("the component's own `set` and the door's own clause win over the module's", () => {
    const files = {
      "l.arch": plan("set door(swing: out)", shop("c", "", "set door(swing: in)"), shop("e", "swing in")),
    };
    const root = plan('import "l.arch": c, e', "place c() as x at (0,0)", "place e() as y at (9000,0)");
    expect(doors(root, files)).toEqual(["x.d: left in", "y.d: left in"]);
  });

  it("never reaches the importing plan, its components, or another module's", () => {
    const files = { "l.arch": LIBS, "m.arch": plan(shop("e")) };
    const root = plan(
      'import "l.arch": c',
      'import "m.arch": e',
      shop("own"),
      "place c() as x at (0,0)",
      "place e() as y at (9000,0)",
      "place own() as z at (18000,0)",
    );
    expect(doors(root, files)).toEqual(["x.d: left out", "y.d: left in", "z.d: left in"]);
  });

  it("a `set` in a zone counts; one in an `if` or a `for` ends with its block", () => {
    const at = (body: string): string[] =>
      doors(plan('import "l.arch": c', "place c() as x at (0,0)"), { "l.arch": plan(body, shop("c")) });
    expect(at("zone z { set door(swing: out) }")).toEqual(["x.d: left out"]);
    expect(at("if true { set door(swing: out) }")).toEqual(["x.d: left in"]);
    expect(at("let a = 1\n  for i in 0..2 { zone z { set door(swing: out) } }")).toEqual(["x.d: left in"]);
    expect(at('let S = "out"\n  set door(swing: "{S}")')).toEqual(["x.d: left out"]);
  });

  it("a whole file is that component: a `set` between two `place`s is read at each, as in the file alone", () => {
    const l = plan(
      "set door(swing: out)",
      shop("c"),
      "place c() as a at (0,0)",
      "set door(swing: in, hinge: right)",
      "place c() as b at (9000,0)",
    );
    expect(doors(l)).toEqual(["a.d: left out", "b.d: right in"]);
    expect(doors(plan('import "l.arch" as w', "place w() as x at (0,0)"), { "l.arch": l })).toEqual([
      "x.a.d: left out",
      "x.b.d: right in",
    ]);
    // By name there is no place in the file to read it at: the end of the file.
    expect(doors(plan('import "l.arch": c', "place c() as x at (0,0)"), { "l.arch": l })).toEqual(["x.d: right in"]);
  });

  it("through a chain of files, each lays its own over the file that imports it", () => {
    const files = {
      "n.arch": plan("set door(hinge: right)", shop("n1")),
      "m.arch": plan(
        "set door(swing: out, hinge: left)",
        'import "n.arch": n1',
        "component m1() { place n1() as k at (0,0) }",
        "place m1() as a at (0,0)",
        "place n1() as b at (9000,0)",
      ),
    };
    const alone = ["a.k.d: right out", "b.d: right out"];
    expect(doors(files["m.arch"], files)).toEqual(alone);
    expect(doors(plan('import "m.arch" as w', "place w() as x at (0,0)"), files)).toEqual(alone.map((d) => `x.${d}`));
    expect(doors(plan('import "m.arch": *', "place m1() as x at (0,0)"), files)).toEqual(["x.k.d: right out"]);
  });

  it("applies on each storey", () => {
    const root = `plan "P" {\n  units mm\n  import "l.arch": c\n  level 0 { place c() as x at (0,0) }\n  level 1 { place c() as x at (0,0) }\n}\n`;
    expect(doors(root, { "l.arch": LIBS })).toEqual(["x.d: left out", "x.d: left out"]);
  });

  it("a `set` value that fails is reported once, in the module, however many instances read it", () => {
    const files = { "l.arch": plan("set door(swing: Q + 1)", shop("c")) };
    const root = plan('import "l.arch": c', "place c() as x at (0,0)", "place c() as y at (9000,0)");
    const errs = compile(root, { world: makeVirtualWorld(files), noCache: true }).diagnostics.filter(
      (d) => d.severity === "error",
    );
    expect(errs.map((d) => [d.code, d.file])).toEqual([["E_UNKNOWN_REF", "l.arch"]]);
  });

  it("Plan JSON states the same swing", () => {
    const world = makeVirtualWorld({ "l.arch": LIBS });
    const json = JSON.stringify(planToJson(plan('import "l.arch" as w', "place w() as x at (0,0)"), { world }));
    expect(json).toContain('"swing":"out"');
  });
});

suite("the work it adds", () => {
  const steps = (src: string, files: Files): number => evaluationSteps(resolved(src, files));

  it("a module runs once, not once per instance", () => {
    const at = (lets: number, n: number): number =>
      steps(plan('import "l.arch": c', `for i in 0..${n} { c() }`), {
        "l.arch": plan(
          ...Array.from({ length: lets }, (_, k) => `let v${k} = 1`),
          "set door(swing: out)",
          "component c() { column at (0,0) size 100x100 }",
        ),
      });
    expect(at(200, 20) - at(200, 10)).toBe(at(0, 20) - at(0, 10));
    expect(at(200, 10)).toBeGreaterThan(at(0, 10));
  });

  it("a door is charged for each key every file above it sets", () => {
    // `depth` files, each importing the next and setting `keys` keys; `n` doors in the last.
    const at = (depth: number, keys: number, n: number): number => {
      const files: Files = {};
      const set = `set door(${Array.from({ length: keys }, (_, k) => `k${k}: 1`).join(", ")})`;
      for (let i = 0; i < depth; i++)
        files[`m${i}.arch`] =
          i === depth - 1
            ? plan(
                set,
                `component c${i}() { wall id=w exterior thickness 200 { (0,0) (90000,0) }\n    for i in 0..${n} { door on w at 1000 + i * 1000 width 900 }\n  }`,
              )
            : plan(set, `import "m${i + 1}.arch": *`, `component c${i}() { place c${i + 1}() as p at (0,0) }`);
      return steps(plan('import "m0.arch": *', "place c0() as x at (0,0)"), files);
    };
    const perDoor = (depth: number, keys: number): number => (at(depth, keys, 30) - at(depth, keys, 20)) / 10;
    expect(perDoor(4, 50) - perDoor(4, 1)).toBe(4 * 49);
    expect(perDoor(2, 50) - perDoor(2, 1)).toBe(2 * 49);
  });
});
