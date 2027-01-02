/**
 * The cursor's `statementExprs` is a compiler-enforced mapped type (`STATEMENT_EXPRS`):
 * adding a `Statement` kind now fails typecheck until it is handled. That guarantees
 * every KIND has a handler; it says nothing about whether a handler lists every FIELD
 * the AST actually holds for that kind — which is exactly how `opening` went unhandled
 * and `furniture`'s `against`/`place` clauses, a door's `open`, a wall's `arc radius`s
 * and a `level`'s `height` went missing before this task, each silently invisible to
 * `eachExpr` and so to LSP rename/references.
 *
 * This file closes THAT gap with an independent oracle: a reflective walk of a
 * statement's own object tree (recursing into every plain object/array field, treating
 * anything shaped like an {@link Expr} as a leaf, and refusing to descend into a NESTED
 * statement body — `body`/`then`/`else`, the same boundary `statementExprs` itself
 * draws) must find exactly the same set of `Expr` objects, BY REFERENCE, as
 * `statementExprs(s)` returns. A field the mapped-type handler forgets shows up here as
 * an `Expr` the reflective walk found that `statementExprs` did not return.
 *
 * A walk of parsed sources sees only the fields some source writes, and no example wrote a room
 * polygon's `arc … radius` or a landing's `winders` as RM9.338 found them missing. So a second
 * oracle reads the `Statement` TYPE (`src/ast.ts`, through the TypeScript checker): every field
 * that can hold an `Expr`, however deep, must come back from `statementExprs` when it is set.
 */

import { exampleNames, libNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import ts from "typescript";
import { parse } from "../src/parser.js";
import { hasStatementRow } from "../src/cursor-reads.js";
import { eachExpr, eachStatement, statementExprs } from "../src/cursor-walk.js";
import { describe as describePlan } from "../src/describe-full.js";
import { impact } from "../src/impact.js";
import { rename } from "../src/lsp.js";
import type { PlanNode, Statement } from "../src/ast.js";
import type { Expr } from "../src/expr.js";
import { archPlan } from "./helpers/arbitrary-plan.js";
import { runs } from "./setup/fast-check.js";

// `Expr`'s own discriminant (`src/expr.ts`) — a type union, so there is no runtime
// table to derive this from; it is exhaustively listed there via a switch with no
// `default`, which is the same guarantee this list leans on.
const EXPR_TAGS = new Set([
  "num",
  "bool",
  "str",
  "arr",
  "ref",
  "unary",
  "bin",
  "range",
  "index",
  "call",
  "fnlit",
  "if",
]);

function isExprLike(v: unknown): v is Expr {
  return (
    typeof v === "object" &&
    v !== null &&
    "t" in v &&
    typeof (v as { t: unknown }).t === "string" &&
    EXPR_TAGS.has((v as { t: string }).t)
  );
}

/** The nested-statement-list field names — the ONE boundary `statementExprs` itself
 *  draws (a nested statement's own fields are that statement's business, reached
 *  separately by `statementBodies`/`eachStatement`). Every other field is fair game. */
const BODY_FIELDS = new Set(["body", "then", "else"]);

/** Reflectively collect every `Expr`-shaped object directly reachable from `node`,
 *  stopping at each one found (an `Expr`'s own children are `exprChildren`'s job, not
 *  `statementExprs`'s) and never crossing into a nested statement body. */
function reflectiveExprs(node: unknown, out: Expr[]): void {
  if (node === null || typeof node !== "object") return;
  if (isExprLike(node)) {
    out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) reflectiveExprs(item, out);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (BODY_FIELDS.has(key)) continue;
    reflectiveExprs(value, out);
  }
}

/**
 * Assert `statementExprs(s)` is exactly the reflective set, by object identity — a SET
 * comparison, not a multiset one: a `dim radius|diameter` call-out's `from`/`to` are, by
 * construction (`elements/dim.ts`'s parser), the SAME placeholder `ExprPoint` object, so
 * both the reflective walk and `statementExprs` visit its `x`/`y` twice over. That is a
 * pre-existing AST-sharing quirk orthogonal to what this walk checks (field COVERAGE),
 * so it is tolerated here rather than asserted against.
 */
function checkStatement(s: Statement): void {
  const reflective: Expr[] = [];
  reflectiveExprs(s, reflective);
  const declared = statementExprs(s);

  const reflectiveSet = new Set(reflective);
  const declaredSet = new Set(declared);
  for (const e of declared) {
    expect(reflectiveSet.has(e), `statementExprs("${s.kind}") returned an Expr not reachable on the node`).toBe(true);
  }
  for (const e of reflective) {
    expect(declaredSet.has(e), `statementExprs("${s.kind}") is missing a field the AST holds`).toBe(true);
  }
}

/** The plan-level fields that hold, or contain, a nested {@link Statement}/component
 *  list — `eachStatement`'s job, not a plain reflective walk's; everything else on
 *  {@link PlanNode} is fair game, so a FUTURE plan-level `Expr` field is caught here
 *  automatically, the same way {@link BODY_FIELDS} catches one on a statement. */
const PLAN_BODY_FIELDS = new Set(["body", "components", "imports", "comments"]);

/**
 * Assert `eachExpr` visits every `Expr`-shaped value reachable on the PLAN's own
 * fields (outside any statement/component body) — `height`, `axes { x/y }` and
 * `site { boundary }` today. `eachExpr` visits strictly more than this (every
 * statement's exprs too, and every expr's own children), so this is a one-way
 * subset check: reflective ⊆ eachExpr, which is exactly "eachExpr forgot nothing".
 */
function checkPlanLevelExprs(plan: PlanNode): void {
  const visited = new Set<Expr>();
  eachExpr(plan, (e) => visited.add(e));

  const reflective: Expr[] = [];
  for (const [key, value] of Object.entries(plan)) {
    if (PLAN_BODY_FIELDS.has(key)) continue;
    reflectiveExprs(value, reflective);
  }
  for (const e of reflective) {
    expect(visited.has(e), "eachExpr did not visit a plan-level Expr field (outside any statement)").toBe(true);
  }
}

function checkSource(src: string): void {
  const { plan } = parse(src);
  expect(plan, "fixture failed to parse").toBeTruthy();
  // `eachStatement` already walks every component body, not just the plan body.
  eachStatement(plan!, checkStatement);
  checkPlanLevelExprs(plan!);
}

const EXAMPLES = exampleNames();
const LIBS = libNames().map((f) => `lib/${f}`);
const ALL = [...EXAMPLES, ...LIBS];
const readExample = (name: string): string => readFileSync(`examples/${name}`, "utf8");

describe("cursor.ts — statementExprs matches a reflective AST walk", () => {
  // `relational.arch` (PS3.6) is the example that caught `walls from rooms` pair clauses' `width`/`thickness` missing.
  for (const name of ALL) {
    it(`every Expr field of every statement in ${name} is exactly what statementExprs sees`, () => {
      checkSource(readExample(name));
    });
  }

  it("also holds over fc.sample(archPlan) — wall/room/door/window/opening/furniture/dim/column", () => {
    for (const src of fc.sample(archPlan, { numRuns: runs(200), seed: 20260927 })) checkSource(src);
  });
});

describe("cursor.ts — statementExprs emits in the grammar's own order (regression pin)", () => {
  it("visits both lining parameters after ceiling on an edges roof", () => {
    const src = [
      'plan "P" {',
      "  units mm",
      "  let rise = 1/2",
      "  let collar = 2200",
      "  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
      "  roof overhang 400 wall s edges eave eave eave eave pitch 37 eaves 1500 ceiling 1300 slope rise flat collar",
      "}",
    ].join("\n");
    const { plan, diagnostics } = parse(src);
    expect(diagnostics).toEqual([]);
    const refs: string[] = [];
    eachExpr(plan!, (e) => {
      if (e.t === "ref") refs.push(e.name);
    });
    expect(refs).toEqual(["rise", "collar"]);
    checkSource(src);
  });

  it("a wall with a material scale/angle, a height and an arc pins the exact sequence", () => {
    const src = [
      'plan "P" {',
      "  units mm",
      "  wall id=w1 exterior thickness 200 material brick scale 2 angle 45 height 2500 {",
      "    (0,0) arc (1000,500) radius 800 close",
      "  }",
      "}",
    ].join("\n");
    const { plan } = parse(src);
    expect(plan).toBeTruthy();
    const wall = plan!.body.find((s) => s.kind === "wall");
    expect(wall).toBeDefined();
    const values = statementExprs(wall!).map((e) => (e.t === "num" ? e.value : e));
    // thickness, materialScale, materialAngle, height, then per vertex (x, y, [radius]):
    // point0 has no arriving arc; point1 arrives via the one arc, so its radius trails it.
    expect(values).toEqual([200, 2, 45, 2500, 0, 0, 1000, 500, 800]);
  });

  it("walls from rooms: exterior, partition, then each pair clause's width or thickness in order", () => {
    // Both arms of the pair clauses (PS3.6 fixed the handler, which pushed only the first two).
    const src = [
      'plan "P" {',
      "  units mm",
      "  room id=a at (0,0) size 4000x3000",
      "  room id=b at (4000,0) size 3000x3000",
      "  room id=c at (0,3000) size 7000x2000",
      "  walls from rooms exterior 200 partition 100 { open between a and b width 900  between a and c thickness 150  open between b and c }",
      "}",
    ].join("\n");
    const { plan } = parse(src);
    const walls = plan!.body.find((s) => s.kind === "walls");
    expect(walls).toBeDefined();
    expect(statementExprs(walls!).map((e) => (e.t === "num" ? e.value : e))).toEqual([200, 100, 900, 150]);
  });
});

describe("cursor.ts — eachExpr visits plan-level settings, not just statements", () => {
  it("a plan-level height, axes and site.boundary Expr are each visited", () => {
    const src = [
      'plan "P" {',
      "  units mm",
      "  let H = 3000",
      "  let AXX = 1000",
      "  let BW = 6000",
      "  height H",
      "  north up",
      "  site { street north boundary (0,0) (BW,0) (BW,5000) (0,5000) }",
      "  axes { x at AXX  y at 0 }",
      "  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }",
      "}",
    ].join("\n");
    const { plan, diagnostics } = parse(src);
    expect(
      diagnostics.some((d) => d.severity === "error"),
      JSON.stringify(diagnostics),
    ).toBe(false);
    expect(plan).toBeTruthy();

    const refNames: string[] = [];
    eachExpr(plan!, (e) => {
      if (e.t === "ref") refNames.push(e.name);
    });
    expect(refNames).toContain("H"); // plan.height
    expect(refNames).toContain("AXX"); // axes.x
    expect(refNames).toContain("BW"); // site.boundary

    // The generic reflective check (checkSource, above) also covers this plan, so a
    // future plan-level Expr field failing to be visited fails there automatically —
    // this test just pins the three known fields concretely, by name.
    checkPlanLevelExprs(plan!);
  });
});

// ---- the type-derived oracle (RM9.338) ----

/** One statement built from its type, and the type path of each `Expr` put in it. */
interface Built {
  node: Statement;
  at: Map<unknown, string>;
}

/**
 * For each member of the `Statement` union, the paths of its fields that can hold an `Expr`
 * (`arcs[].radius`), and nodes that between them set every one: for each path, one node with
 * only its required fields and that path, and one with every field. Two, because some fields
 * exclude each other (a stair's `size` and `pieces`) and some need another (`arcs`, `polygon`).
 */
function statementsFromTypes(): { kind: string; paths: Set<string>; built: Built[] }[] {
  const program = ts.createProgram(["src/ast.ts"], {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    // Follow the AST imports without loading unrelated ambient types from every installed @types package.
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });
  const checker = program.getTypeChecker();
  const file = program.getSourceFile("src/ast.ts")!;
  const members = (t: ts.Type): ts.Type[] => (t.isUnion() ? t.types : [t]);
  const declared = (path: string, name: string): ts.Type => {
    const module = checker.getSymbolAtLocation(program.getSourceFile(path)!)!;
    const symbol = checker.getExportsOfModule(module).find((x) => x.name === name);
    if (!symbol) throw new Error(`${path} exports no type ${name}`);
    return checker.getDeclaredTypeOfSymbol(symbol);
  };
  const exprs = new Set(members(declared("src/expr.ts", "Expr")));
  const statements = members(declared("src/ast.ts", "Statement"));
  const nested = new Set(statements);

  /** The members of a field's type that matter: an `Expr` counts once, `undefined` never. */
  const shapes = (t: ts.Type): (ts.Type | "expr")[] => {
    const all = members(t).filter((m) => !(m.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)));
    const rest = all.filter((m) => !exprs.has(m));
    return rest.length < all.length ? ["expr", ...rest] : rest;
  };
  const element = (t: ts.Type): ts.Type | undefined => checker.getIndexTypeOfType(t, ts.IndexKind.Number);
  const isObject = (t: ts.Type): boolean => (t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0;
  const fields = (t: ts.Type) =>
    checker.getPropertiesOfType(t).map((p) => ({
      name: p.name,
      optional: (p.flags & ts.SymbolFlags.Optional) !== 0,
      type: checker.getTypeOfSymbolAtLocation(p, file),
    }));

  /** Every path below `t` that can hold an `Expr`. A recursive type fails loudly. */
  const pathsOf = (t: ts.Type, path: string, out: Set<string>, depth = 0): void => {
    if (depth > 12) throw new Error(`${path}: a recursive type, which this walk does not read`);
    for (const m of shapes(t)) {
      if (m === "expr") out.add(path);
      else if (nested.has(m) || !isObject(m)) continue;
      else if (checker.isArrayType(m) || checker.isTupleType(m)) pathsOf(element(m)!, `${path}[]`, out, depth + 1);
      else for (const f of fields(m)) pathsOf(f.type, path ? `${path}.${f.name}` : f.name, out, depth + 1);
    }
  };
  const under = (want: string, path: string): boolean =>
    want === path || (want.startsWith(path) && (want[path.length] === "." || want[path.length] === "["));

  /** A value of type `t`: along `want` when given, else with every optional field. */
  const value = (t: ts.Type, path: string, want: string | undefined, at: Map<unknown, string>): unknown => {
    const all = shapes(t);
    // Of a union, the member that leads to `want`; else the first that is not a nested statement.
    const m =
      (want !== undefined && under(want, path)
        ? all.find((x) => {
            const found = new Set<string>();
            if (x !== "expr") pathsOf(x, path, found);
            return x === "expr" ? want === path : found.has(want);
          })
        : undefined) ?? all[0];
    if (m === undefined) return undefined;
    if (m === "expr") {
      const e: Expr = { t: "num", value: at.size };
      at.set(e, path);
      return e;
    }
    if (nested.has(m)) return undefined;
    if (m.isLiteral()) return m.value;
    if (m.flags & ts.TypeFlags.BooleanLiteral) return checker.typeToString(m) === "true";
    if (m.flags & ts.TypeFlags.String) return "x";
    if (m.flags & ts.TypeFlags.Number) return 0;
    if (!isObject(m)) return undefined;
    // Two items, so an item that belongs to a pair of others (an arc, to two points) has its pair.
    if (checker.isArrayType(m) || checker.isTupleType(m))
      return nested.has(shapes(element(m)!)[0] as ts.Type)
        ? []
        : [0, 1].map(() => value(element(m)!, `${path}[]`, want, at));
    const node: Record<string, unknown> = {};
    for (const f of fields(m)) {
      const p = path ? `${path}.${f.name}` : f.name;
      if (!f.optional || want === undefined || under(want, p)) node[f.name] = value(f.type, p, want, at);
    }
    return node;
  };

  return statements.map((t) => {
    const paths = new Set<string>();
    // A member's own fields: `pathsOf` stops at a statement, so the walk starts one level in.
    for (const f of fields(t)) pathsOf(f.type, f.name, paths);
    const build = (want: string | undefined): Built => {
      const at = new Map<unknown, string>();
      const node: Record<string, unknown> = {};
      for (const f of fields(t))
        if (!f.optional || want === undefined || under(want, f.name)) node[f.name] = value(f.type, f.name, want, at);
      return { node: node as unknown as Statement, at };
    };
    return { kind: String((build("").node as { kind: string }).kind), paths, built: [...paths, undefined].map(build) };
  });
}

/** The `kind: path` of every field that can hold an `Expr` and that `read` returns from no node. */
function unread(all: ReturnType<typeof statementsFromTypes>, read: (s: Statement) => readonly Expr[]): string[] {
  return all.flatMap(({ kind, paths, built }) => {
    const seen = new Set(built.flatMap(({ node, at }) => read(node).map((e) => at.get(e))));
    return [...paths].filter((p) => !seen.has(p)).map((p) => `${kind}: ${p}`);
  });
}

describe("cursor.ts — statementExprs returns every field the Statement type can hold an Expr in", () => {
  it("misses none, and a reader that forgets one field is caught, whichever it is", () => {
    const all = statementsFromTypes();
    expect(all.filter((s) => !hasStatementRow(s.kind))).toEqual([]);
    expect(unread(all, statementExprs)).toEqual([]);

    // The control: hide each field in turn from the table's answer.
    const total = all.reduce((n, s) => n + s.paths.size, 0);
    expect(total).toBeGreaterThan(100);
    for (const one of all) {
      const paths = new Map(one.built.flatMap((b) => [...b.at]));
      for (const path of one.paths)
        expect(unread([one], (s) => statementExprs(s).filter((e) => paths.get(e) !== path))).toEqual([
          `${one.kind}: ${path}`,
        ]);
    }
  }, 30_000);
});

/** A parameter `p` read in one clause; `other` is a second valid value. */
const READS: [name: string, id: string, value: string, other: string, body: string][] = [
  [
    "a window's reveal",
    "w",
    "50",
    "60",
    "room id=a at (0,0) size 3000x3000\n  walls from rooms exterior 300 partition 100\n  window id=w on a.top at center width 900 reveal outside p",
  ],
  [
    "a window's frame",
    "w",
    "50",
    "60",
    "room id=a at (0,0) size 3000x3000\n  walls from rooms exterior 300 partition 100\n  window id=w on a.top at center width 900 frame p",
  ],
  [
    "a room polygon's arc radius",
    "a",
    "3000",
    "3500",
    "room id=a polygon (0,0) (4000,0) arc (4000,4000) radius p cw (0,4000)",
  ],
  [
    "a room's clear width",
    "a",
    "3000",
    "3500",
    "room id=a at (0,0) clear p x 3000\n  walls from rooms exterior 200 partition 100",
  ],
  [
    "a room's clear depth",
    "a",
    "3000",
    "3500",
    "room id=a at (0,0) clear 3000 x p\n  walls from rooms exterior 200 partition 100",
  ],
  [
    "the exterior thickness a clear size is measured to",
    "a",
    "200",
    "300",
    "room id=a at (0,0) clear 3000x3000\n  walls from rooms exterior p partition 100",
  ],
  [
    "the partition thickness a clear size is measured to",
    "a",
    "100",
    "150",
    "room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000\n  walls from rooms exterior 200 partition p",
  ],
  [
    "the pair thickness a clear size is measured to",
    "b",
    "150",
    "250",
    "room id=a at (0,0) size 3175x3200\n  room id=b right-of a clear 3000x3000\n  walls from rooms exterior 200 partition 100 { between a and b thickness p }",
  ],
  ["a board's width", "a", "200", "250", "room id=a at (0,0) size 4000x3000 floor boards p x 2000"],
  ["a board's length", "a", "2000", "2500", "room id=a at (0,0) size 4000x3000 floor boards 200 x p"],
  ["the joint between boards", "a", "5", "8", "room id=a at (0,0) size 4000x3000 floor boards 200x2000 joint p"],
  ["the direction of boards", "a", "30", "45", "room id=a at (0,0) size 4000x3000 floor boards 200x2000 along p"],
  ["the origin of boards", "a", "50", "80", "room id=a at (0,0) size 4000x3000 floor boards 200x2000 origin (p,0)"],
  [
    "a landing's winders",
    "s",
    "3",
    "4",
    "stair id=s dir up width 1000 { flight at (1500,1100) size 1000x1000 landing at (1500,100) size 1000x1000 winders p flight at (100,100) size 1400x1000 }",
  ],
  ...(
    [
      ["the stools of a seated side", "2", "3", "bottom stools p overhang 300"],
      ["the overhang of a seated side", "300", "200", "bottom stools 2 overhang p"],
      ["the floor asked for behind the stools", "900", "800", "bottom stools 2 overhang 300 clear behind p"],
    ] as const
  ).map(([name, value, other, clause]): [string, string, string, string, string] => [
    name,
    "i",
    value,
    other,
    `furniture island id=i at (0,0) size 2000x1000 seating ${clause}`,
  ]),
  [
    "the end of a seated edge",
    "i",
    "0",
    "2000",
    "furniture island id=i polygon (1000,0) (2000,1000) (1000,2000) (0,1000) seating edge from (1000,0) to (p,1000) stools 2 overhang 300",
  ],
  [
    "how far a garage door's panel goes up",
    "d",
    "1200",
    "900",
    "height 5000\n  wall id=w exterior thickness 200 { (0,0) (6000,0) }\n  door garage id=d on w at 3000 width 3000 lift high p head 3500",
  ],
  [
    "how wide a door's own leaf is",
    "d",
    "826",
    "726",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) }\n  door id=d on w at 3000 width 900 leaf p",
  ],
  [
    "what a door leaves to walk through",
    "d",
    "765",
    "715",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) }\n  door id=d on w at 3000 width 900 clear opening p",
  ],
  ["a room's floor offset", "k", "300", "280", "room id=k at (0,0) size 3000x3000 floor_offset p"],
];
const withP = (body: string, value: string): string => `plan "P" {\n  let p = ${value}\n  ${body}\n}\n`;

describe("a parameter read in a clause the table once missed (RM9.338)", () => {
  it.each(READS)("%s: depends, impact and rename see it", (_name, id, value, other, body) => {
    const src = withP(body, value);
    const facts = describePlan(src, { facts: ["depends"] });
    expect(facts.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(facts.depends!.elements.find((e) => e.id === id)!.params).toEqual(["p"]);

    const row = impact(src, withP(body, other)).changed.find((c) => c.id === id);
    // A clear size follows the wall the thickness is written for, and that wall the parameter (RM9.932).
    const wall = /^the (exterior|partition|pair) thickness/.test(_name) ? row?.why?.[0] : undefined;
    if (wall)
      expect(wall).toMatchObject({
        via: "on",
        name: expect.stringMatching(/^the exterior wall derived|^the partition between/),
      });
    expect(row?.why?.slice(wall ? 1 : 0).map((w) => [w.via, w.name])).toEqual([["param", "p"]]);

    // The binding and its one read: an editor that renames only the first breaks the plan.
    expect(rename(src, src.indexOf("p ="), "q")).toHaveLength(2);
  });

  it("a tall cabinet's height and a section's: depends, impact and rename see both", () => {
    // The two change together, or the sections no longer make up the cabinet.
    const src = withP("furniture larder id=i at (0,0) size 500x500 sections height p { oven height p }", "600");
    expect(describePlan(src, { facts: ["depends"] }).depends!.elements.find((e) => e.id === "i")!.params).toEqual([
      "p",
    ]);
    const row = impact(src, src.replace("p = 600", "p = 700")).changed.find((c) => c.id === "i");
    expect(row?.why?.map((w) => [w.via, w.name])).toEqual([["param", "p"]]);
    expect(rename(src, src.indexOf("p ="), "q")).toHaveLength(3);
  });

  it("a strip's room child: rename reaches its boards", () => {
    const src = withP(
      "strip right at (0,0) gap 0 height 3000 { room id=a size 4000 floor boards 200x2000 joint p }",
      "5",
    );
    expect(rename(src, src.indexOf("p ="), "q")).toHaveLength(2);
  });
});
