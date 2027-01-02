/** RM9.862 — every field of every statement the grammar makes, taken away one at a time from the
 *  statement a plugin hands back: no reader of a plan throws for it, and a refusal says what is missing. */
import { expect, it } from "vitest";
import type { Statement } from "../src/ast.js";
import { eachStatement } from "../src/cursor-walk.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { compile, describe, type ElementDef, impact, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const SHELL = `wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n`;
const W = `${SHELL}room id=r1 at (0,0) size 4000x6000 label "A"\n`;

/** One plan for each way of writing each kind, the statement a plugin makes instead between two `§`. */
const FORMS: [name: string, body: string][] = [
  ["wall", `${SHELL}§wall id=w2 partition thickness 100 { (4000,0) (4000,6000) }§`],
  ["room at", `§room id=q at (0,0) size 3000x3000 label "Q"§`],
  ["room clear", `walls from rooms exterior 200 partition 100\n§room id=q at (0,0) clear 3000x3000 label "Q"§`],
  ["room poly", `§room id=q polygon (0,0) (3000,0) (3000,3000) label "Q"§`],
  ["furniture poly", `${SHELL}§furniture counter polygon (500,500) (1500,500) (1500,1100) (500,1100)§`],
  ["room circle", `§room id=q circle at (3000,3000) radius 1000 label "Q"§`],
  ["room rel", `${W}§room id=q right-of r1 align top gap 0 size 1000x1000 label "Q"§`],
  ["room seed", `${SHELL}§room id=q from walls at (6000,3000) label "Q"§`],
  ["door at", `${SHELL}§door id=d at (1000,0) width 900 wall w1§`],
  ["door on", `${SHELL}§door id=d on w1 at 20% width 900 hinge left swing in§`],
  ["window at", `${SHELL}§window id=d at (1000,0) width 900 wall w1§`],
  ["window on", `${SHELL}§window id=d on w1 at 20% width 900 sill 900 head 2000§`],
  ["opening at", `${SHELL}§opening id=d at (1000,0) width 900 wall w1§`],
  ["opening on", `${SHELL}§opening id=d on w1 at 20% width 900§`],
  ["furniture at", `${SHELL}§furniture bed at (1000,1000) size 1000x2000 label "B"§`],
  ["furniture against", `${W}§furniture desk against wall w1 segment 0 offset 500 size 1000x500 in r1§`],
  ["furniture edge", `${W}§furniture desk against r1.top offset 500 size 1000x500§`],
  ["furniture in", `${W}§furniture desk in r1 centered size 1000x500§`],
  ["dim", `${SHELL}§dim (0,0)->(4000,0) offset 500 text "x"§`],
  ["column", `${SHELL}§column at (1000,1000) size 300x300§`],
  ["stair at", `${SHELL}§stair at (1000,1000) size 1000x3000 dir up§`],
  [
    "stair pieces",
    `${SHELL}§stair id=s dir up width 900 {\n flight at (500,500) size 900x2500\n landing at (500,3000) size 1900x900\n flight at (1500,500) size 900x2500\n }§`,
  ],
  ["elevator", `${SHELL}§elevator at (1000,1000) size 1600x1600§`],
  ["escalator", `${SHELL}§escalator at (1000,1000) size 1000x3000 dir up§`],
  ["roof", `${SHELL}§roof overhang 300§`],
  ["roof poly", `${SHELL}§roof polygon (0,0) (8000,0) (8000,6000) (0,6000)§`],
  ["roof gable", `${SHELL}§roof overhang 300 ridge x pitch 35 eaves 2400§`],
  ["void", `${SHELL}§void at (1000,1000) size 1000x1000§`],
  ["void poly", `${SHELL}§void polygon (1000,1000) (2000,1000) (2000,2000) (1000,2000)§`],
  ["outdoor", `${SHELL}door on w1 at 5% width 900\n§outdoor lawn id=o at (0,-3000) size 3000x3000 label "L"§`],
  ["outdoor poly", `${SHELL}§outdoor lawn polygon (0,-3000) (3000,-3000) (3000,-500) (0,-500)§`],
  ["fence", `${SHELL}§fence panel { (0,-3000) (5000,-3000) }§`],
  ["walls", `room id=a at (0,0) size 3000x3000\n§walls from rooms exterior 200 partition 100§`],
  ["section", `${SHELL}§section A (-500,3000)->(8500,3000) look north§`],
  ["route", `${SHELL}§route id=e ped (1000,1000) (3000,1000) label "E"§`],
  [
    "roof_window",
    `${SHELL}roof overhang 300 ridge x pitch 35 eaves 2400\n§roof_window at (3000,1500) width 800 length 1200§`,
  ],
  ["strip", `§strip right at (0,0) gap 0 height 3000 { room id=a size 2000\n room id=b size 2000 }§`],
  ["let", `${SHELL}§let X = 5§`],
  ["assign", `${SHELL}let X = 5\n§X = 6§`],
  ["for", `${SHELL}§for i in 0..2 { column at (1000+i*1000,1000) size 200x200 }§`],
  ["if", `${SHELL}§if true { column at (1000,1000) size 200x200 } else { let Z = 1 }§`],
  ["while", `${SHELL}let i = 0\n§while i < 2 { i = i + 1 }§`],
  ["instance", `${SHELL}component c(x){ column at (x,1000) size 200x200 }\n§c(1000)§`],
  [
    "place",
    `${SHELL}component c(x){ column at (x,1000) size 200x200 }\n§place c(1000) as k at (0,0) rotate 90 mirror x§`,
  ],
  ["set", `${SHELL}§set door(width: 800)§`],
  ["level", `§level 1 "One" height 3000 { ${SHELL} }§`],
  ["zone", `${SHELL}§zone z "Z" { column at (1000,1000) size 200x200 }§`],
  ["keep align", `${W}room id=r2 at (4000,0) size 4000x6000\n§keep align r1.top r2.top§`],
  ["keep min", `${W}§keep min clear r1 1000§`],
  ["keep offset", `${W}§keep offset r1.right from r1.left 4000§`],
  [
    "keep axis",
    `${SHELL}wall id=w3 partition thickness 100 { (4000,0) (4000,6000) }\naxes { x at 4000 }\n§keep on axis 1 w3§`,
  ],
  ["keep stacked", `level 1 { ${W} }\nlevel 2 { ${W} }\n§keep stacked r1 on levels 1 2§`],
  ["keep fixed", `${W}§keep fixed r1.left at 0§`],
  [
    "door between",
    `${W}room id=r2 at (4000,0) size 4000x6000\nwalls from rooms exterior 200 partition 100\n§door id=d between r1 and r2 at 800 from start width 800 swing into r2§`,
  ],
  [
    "keep setback",
    `site { street south boundary (-5000,-5000) (20000,-5000) (20000,30000) (-5000,30000) }\n${SHELL}§keep site setback front 1m side 1m rear 1m§`,
  ],
  [
    "keep coverage",
    `site { street south boundary (-5000,-5000) (20000,-5000) (20000,30000) (-5000,30000) }\n${SHELL}§keep site coverage max 90%§`,
  ],
  [
    "keep far",
    `site { street south boundary (-5000,-5000) (20000,-5000) (20000,30000) (-5000,30000) }\n${SHELL}§keep site far max 2§`,
  ],
  [
    "dim curve",
    `wall id=c exterior thickness 250 { (0,0) (6000,0) arc (6000,6000) radius 3000 ccw (0,6000) close }\n§dim radius c segment 1§`,
  ],
  ["furniture turned", `${W}§furniture desk at (1000,1000) size 1000x500 rotate 90 in r1 clear front 500§`],
  ["void rail", `${SHELL}§void at (1000,1000) size 1000x1000 rail top left§`],
  ["door lift", `${SHELL}§door garage id=d at (4000,0) width 2400 wall w1 lift high 200 head 2100§`],
  ["keep equal", `${W}room id=r2 at (4000,0) size 4000x6000\n§keep equal width r1 r2§`],
];

type Node = Record<string, any>;
const planOf = (body: string) => `plan "P" {\n${body}\n}`;

/** The statement between the marks, as the built-in parser reads it. */
function nodeOf(body: string): Statement {
  const { plan, diagnostics } = parse(planOf(body.replaceAll("§", "")));
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const at = planOf(body).indexOf("§");
  let found: Statement | undefined;
  eachStatement(plan!, (s) => {
    if (s.span?.start === at) found ??= s;
  });
  return found!;
}

/** The path of every field, and of those inside it: not inside an expression, which one check reads
 *  whole, nor a span. Of a list only the first entry, for the entries after it are read the same. */
function fieldsOf(node: Node, at: string[] = []): string[][] {
  return Object.entries(node).flatMap(([k, v]) => {
    if (v === undefined || /span$/i.test(k) || (Array.isArray(node) && k !== "0")) return [];
    const path = [...at, k];
    const inner =
      v &&
      typeof v === "object" &&
      !("t" in v && !("room" in v || "label" in v || "id" in v)) &&
      !("x" in v && "y" in v);
    return inner ? [path, ...fieldsOf(v, path)] : [path];
  });
}

/** `undefined` passes an `in` that a deleted field does not; a deleted entry is a hole `some` skips. */
function without(node: Statement, path: readonly string[]): Node {
  const copy: Node = structuredClone(node);
  let holder = copy;
  for (const k of path.slice(0, -1)) holder = holder[k];
  const last = path[path.length - 1]!;
  if (Array.isArray(holder)) delete holder[last as never];
  else holder[last] = undefined;
  return copy;
}

/** Of a kind, each field inside a clause once, and each of these once, whatever form it stands in. */
const asked = new Set<string>();
const COMMON = ["kind", "id", "line"];
const isNew = (node: Statement, path: readonly string[]): boolean => {
  const key = `${node.kind}.${path.join(".")}`;
  return asked.size < asked.add(key).size || (path.length === 1 && !COMMON.includes(path[0]!));
};

it.each(FORMS)("%s", (_, body) => {
  const node = nodeOf(body);
  const paths = fieldsOf(node).filter((path) => isNew(node, path));
  // `box (n,0)` stands for the statement without its n-th field, and `box (0,0)` for the whole one.
  const planWith = (n: number) => planOf(body.replace(/§[^§]*§/, `box (${n},0)`));
  const box = {
    kind: "box",
    keyword: "box",
    params: [],
    parse(ctx: any) {
      ctx.eatKeyword("box");
      const n: number = ctx.parsePoint().x.value;
      return n === 0 ? structuredClone(node) : without(node, paths[n - 1]!);
    },
    idPrefix: () => "b",
    resolve: () => null,
    bounds: () => [],
    render: () => [],
  };
  const plugins = [box as unknown as ElementDef];
  const errorsOf = (r: { diagnostics: Diagnostic[] }) => r.diagnostics.filter((d) => d.severity === "error");
  const read = (n: number) => {
    const errors = errorsOf(compile(planWith(n), { plugins }));
    expect(errorsOf(describe(planWith(n), { plugins, facts: ["depends"] }))).toEqual(errors);
    lint(planWith(n), { plugins });
    return errors;
  };
  expect(read(0)).toEqual([]);

  const resolved = [0];
  const refused: number[] = [];
  paths.forEach((path, i) => {
    let errors: Diagnostic[] = [];
    expect(() => {
      errors = read(i + 1);
    }, path.join(".")).not.toThrow();
    const invalid = errors.filter((d) => d.message === "Invalid plugin statement");
    for (const d of invalid) expect(d.hints, path.join(".")).toEqual([expect.stringContaining("statement")]);
    (errors.length ? refused : resolved).push(i + 1);
  });
  // `impact()` reads two plans and compares them where both resolve: two fields at a time.
  for (const some of [resolved, refused])
    for (let i = 0; i < some.length; i += 2) {
      const [a, b] = [some[i]!, some[i + 1] ?? some[0]!];
      const both = () => impact(planWith(a), planWith(b), { plugins });
      expect(both, `impact: ${[a, b].map((n) => paths[n - 1]?.join("."))}`).not.toThrow();
    }
});

it("the forms above are of every kind of statement", () => {
  const control = ["let", "assign", "for", "if", "while", "instance", "place", "set", "strip", "level", "zone", "keep"];
  const kinds = new Set(FORMS.map(([, body]) => nodeOf(body).kind));
  expect([...kinds].sort()).toEqual([...BUILTIN_REGISTRY.byKind.keys(), ...control].sort());
});
