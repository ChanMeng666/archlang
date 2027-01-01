/** the public type surface is closed; resolvePlan from the package root keeps linked content; DIM_TICK is the drawn tick. */

import { walkFiles as walk } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.js";
import { namespaceNames } from "../scripts/gen-surface.js";

/**
 * The public surface must be CLOSED — every type you can reach from a value we
 * export must itself be nameable from `src/index.ts`.
 *
 * `describe()` is the agent-facing facts channel, so `SceneSummary` is the type a
 * TypeScript consumer actually writes down: `function check(s: SceneSummary)`,
 * `const g: AccessGraph = s.access`, `s.access.rooms.map((r: AccessRoomNode) => …)`.
 * A field whose type has no export is readable but unnameable — you can consume the
 * value and never annotate it, wrap it, or narrow it in a signature.
 *
 * Five such holes shipped (`OpeningSummary`, `InstanceSummary`, `AccessGraph`,
 * `AccessRoomNode`, `AccessEdge`) plus two this guard found on first run (`DoorKind`,
 * `RelatedSpan`). They were invisible because nothing in the repo consumes the package
 * the way a downstream package does: inside `src/`, every module imports from its
 * neighbour's real path, so `index.ts` being incomplete costs nothing here.
 *
 * The requirement list is **derived, never retyped** (the repo's generator doctrine
 * applied to a test): the TypeScript compiler walks `SceneSummary`'s declaration, follows
 * every type reference transitively into whatever `src/` module declares it, and the set
 * that walk returns IS the list. Add a field to `SceneSummary` whose type lives in an
 * unexported module and this test goes red with no edit to it.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const SRC = resolve(REPO, "src").replace(/\\/g, "/");
const INDEX = resolve(SRC, "index.ts");
// `SceneSummary` is declared in `describe/types.ts` and re-exported by `describe.ts`.
const DESCRIBE = resolve(SRC, "describe/types.ts");

/**
 * The resolved-plan seam a downstream consumer reads (ADR 0031): each value and the module
 * that declares it. Only these are walked; the types they reach are DERIVED below.
 */
const SEAM_VALUES: ReadonlyArray<readonly [name: string, module: string]> = [
  ["resolvePlan", "resolve-full.ts"],
  ["joinWallSet", "wall-join.ts"],
  ["loopsToPolygons", "geometry/joinery.ts"],
  ["doorSwing", "geometry.ts"],
  ["doorLeaves", "geometry.ts"],
  ["windowFloorSide", "index.ts"],
  ["hatchKey", "hatches.ts"],
  ["hatchOf", "hatches.ts"],
  ["treadCount", "elements/vertical-glyphs.ts"],
  ["symbolSeating", "elements/symbol-seating.ts"],
  ["winderTreads", "vertical.ts"],
  ["roofValleys", "analyze/roof-valleys.ts"],
  ["dormeredSurfaces", "analyze/roof-valleys.ts"],
];

/**
 * The element type names `ResolvedElement` carries that no exported signature reaches
 * (ADR 0031 decision 3). A named list, because a union member is not a signature: these are
 * what a consumer writes instead of `Extract<ResolvedElement, { kind: "stair" }>`.
 */
const ELEMENT_TYPE_NAMES = ["ROpening", "RStair", "RElevator", "REscalator", "RRoof", "RVoid", "ROutdoor", "RFence"];

/** The compiler options the repo actually builds `src/` with — read, not restated. */
function compilerOptions(): ts.CompilerOptions {
  const configPath = resolve(REPO, "tsconfig.json");
  const raw = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(raw.error, "tsconfig.json must parse").toBeUndefined();
  const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, REPO, undefined, configPath);
  return { ...parsed.options, noEmit: true, skipLibCheck: true };
}

interface OwnedType {
  name: string;
  decl: ts.Declaration;
  file: string;
}

/**
 * The interface/alias/enum declaration a type-reference identifier resolves to — but only
 * when WE declare it. Lib types (`Record`, `Array`, `Partial`, …) and anything outside
 * `src/` return null here, which is the whole filter: they have no declaration in the
 * source tree we own, so there is nothing for `index.ts` to export.
 */
function ownedNamedType(checker: ts.TypeChecker, id: ts.Identifier): OwnedType | null {
  let sym = checker.getSymbolAtLocation(id);
  if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
  const decl = (sym?.declarations ?? []).find(
    (d) => ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d) || ts.isEnumDeclaration(d),
  );
  if (!sym || !decl) return null;
  const file = decl.getSourceFile().fileName.replace(/\\/g, "/");
  if (!file.startsWith(`${SRC}/`) || file.includes("/node_modules/")) return null;
  return { name: sym.getName(), decl, file };
}

/**
 * Every named type declared under `src/` that is transitively reachable from `roots`, as
 * `name -> declaring file`. Breadth-first over type-reference and `import("…").T` nodes. A
 * name in `stopAt` is recorded but not expanded: the frontier walk of a function signature
 * stops where the root already gives the consumer a name, so a pre-existing hole behind an
 * exported type is not charged to the function that reaches it.
 */
function reachableNamedTypes(
  checker: ts.TypeChecker,
  roots: readonly ts.Node[],
  stopAt: ReadonlySet<string> = new Set(),
): Map<string, string> {
  const found = new Map<string, string>();
  const queue: ts.Node[] = [...roots];
  const visited = new Set<ts.Node>(roots);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const visit = (node: ts.Node): void => {
      // A named type is written either as a reference (`T`, `ns.T`) or inline as
      // `import("./m.js").T`; the latter is an ImportTypeNode, not a TypeReferenceNode.
      const nameNode = ts.isTypeReferenceNode(node)
        ? node.typeName
        : ts.isImportTypeNode(node)
          ? node.qualifier
          : undefined;
      if (nameNode) {
        const id = ts.isIdentifier(nameNode) ? nameNode : nameNode.right;
        const hit = ownedNamedType(checker, id);
        if (hit) {
          if (!found.has(hit.name)) found.set(hit.name, relative(REPO, hit.file).replace(/\\/g, "/"));
          if (!visited.has(hit.decl) && !stopAt.has(hit.name)) {
            visited.add(hit.decl);
            queue.push(hit.decl);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    if (roots.includes(current) && !ts.isInterfaceDeclaration(current) && !ts.isTypeAliasDeclaration(current)) {
      visit(current);
    } else {
      ts.forEachChild(current, visit);
    }
  }
  return found;
}

/**
 * The type-bearing parts of an exported function's SIGNATURE — type parameters (their
 * constraints carry `W extends JoinableWall`), parameters and the return type — never its
 * body, whose local types are no part of what a caller writes down. A `const f = (…): T => …`
 * contributes its annotation or its arrow function's parameters and return type.
 */
function signatureNodes(decl: ts.Declaration): ts.Node[] {
  const of = (fn: ts.SignatureDeclarationBase): ts.Node[] => [
    ...(fn.typeParameters ?? []),
    ...fn.parameters,
    ...(fn.type ? [fn.type] : []),
  ];
  if (ts.isFunctionDeclaration(decl)) return of(decl);
  if (ts.isVariableDeclaration(decl)) {
    if (decl.type) return [decl.type];
    const init = decl.initializer;
    if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) return of(init);
  }
  return [];
}

describe("the public type surface is closed", () => {
  it("accepts formatChecked as a map callback and with explicit options", () => {
    const source = 'plan "P" {\r\n}\r\n';
    const [mapped] = [source].map(core.formatChecked);
    expect(mapped?.formatted).toContain("\n");
    expect(mapped?.formatted).not.toContain("\r");
    expect(core.formatChecked(source, { preserveLineEndings: true }).formatted).toContain("\r\n");
  });

  it("accepts repair as a unary callback and ignores every array index", () => {
    const plans = ["A", "B", "C"].map((name) => `plan "${name}" { import "lib.arch": box box() }`);
    const mapped = plans.map(core.repair);
    expect(mapped).toEqual(plans.map((s) => core.repair(s)));
    expect(mapped.map((r) => r.source)).toEqual(plans);
    for (const result of mapped) {
      expect(result.changed).toBe(false);
      expect(result.unresolved[0]?.reason).toContain("does not resolve");
    }
  });

  it("uses the imported wall when repair receives a World", () => {
    const world = core.makeVirtualWorld({
      "lib.arch": 'plan "L" { component box() { wall exterior thickness 200 { (0,0) (6000,0) } } }',
    });
    const source = `plan "P" {
      import "lib.arch": box
      box()
      furniture sofa at (800,50) size 1200x700
    }`;
    const result = core.repair(source, world);
    expect(result.unresolved).toEqual([]);
    expect(result.source).toBe(source.replace("(800,50)", "(800,100)"));
  });

  const program = ts.createProgram(
    [INDEX, DESCRIBE, ...SEAM_VALUES.map(([, m]) => resolve(SRC, m))],
    compilerOptions(),
  );
  const checker = program.getTypeChecker();

  const describeFile = program.getSourceFile(DESCRIBE);
  const indexFile = program.getSourceFile(INDEX);

  it("finds the two source files the surface is defined by", () => {
    expect(describeFile, "src/describe/types.ts must be in the program").toBeDefined();
    expect(indexFile, "src/index.ts must be in the program").toBeDefined();
  });

  const sceneSummary = (() => {
    let hit: ts.InterfaceDeclaration | undefined;
    if (describeFile) {
      ts.forEachChild(describeFile, (n) => {
        if (ts.isInterfaceDeclaration(n) && n.name.text === "SceneSummary") hit = n;
      });
    }
    return hit;
  })();

  const exportedFromIndex = (() => {
    const names = new Set<string>();
    if (!indexFile) return names;
    const sym = checker.getSymbolAtLocation(indexFile);
    if (!sym) return names;
    for (const e of checker.getExportsOfModule(sym)) names.add(e.getName());
    return names;
  })();

  const reachable = sceneSummary ? reachableNamedTypes(checker, [sceneSummary]) : new Map();

  // ——— The machinery has to be doing real work before its verdict means anything. ———
  it("actually resolves SceneSummary and the index's exports", () => {
    expect(sceneSummary, "SceneSummary must be declared in src/describe/types.ts").toBeDefined();
    // A collapsed walk (0 or a handful of names) would pass the closure check vacuously.
    expect(reachable.size).toBeGreaterThan(20);
    // Likewise a failed module read would make every name "missing" — or, if the sets
    // were reversed, would make nothing missing.
    expect(exportedFromIndex.size).toBeGreaterThan(50);
    expect(exportedFromIndex.has("compile")).toBe(true);
  });

  it("walks TRANSITIVELY, not just SceneSummary's own fields", () => {
    // `AccessGraph` is one hop (`SceneSummary.access`); `AccessRoomNode` is two
    // (`AccessGraph.rooms`) and lives in a different module. Finding the second proves
    // the queue recurses across file boundaries — the exact depth at which three of the
    // original holes hid.
    expect([...reachable.keys()]).toContain("AccessGraph");
    expect(reachable.get("AccessRoomNode")).toBe("src/analyze/access-graph.ts");
  });

  it("exports the LSP code-action surface: the quickfix pair and the separate refactor pair", () => {
    // `codeActions`/`CodeAction` keep their historical quickfix-only contract; the re-roll
    // refactor is its own additive pair, so an embedder can name both result types.
    for (const name of ["codeActions", "CodeAction", "refactorActions", "RefactorAction"]) {
      expect(exportedFromIndex.has(name), `${name} must be exported from src/index.ts`).toBe(true);
    }
  });

  it("exports every src/ type reachable from SceneSummary", () => {
    const missing = [...reachable.entries()]
      .filter(([name]) => !exportedFromIndex.has(name))
      .map(([name, file]) => `${name} (declared in ${file})`)
      .sort();
    expect(
      missing,
      "these types are reachable from describe()'s result but cannot be named by a consumer — " +
        "re-export them from src/index.ts, routed through the module that surfaces them",
    ).toEqual([]);
  });

  // ——— The resolved-plan seam (ADR 0031): the signatures of the values it exports. ———
  const seamDecl = (name: string, module: string): ts.Declaration | undefined => {
    const file = program.getSourceFile(resolve(SRC, module));
    let hit: ts.Declaration | undefined;
    if (!file) return hit;
    const visit = (n: ts.Node): void => {
      if (ts.isFunctionDeclaration(n) && n.name?.text === name) hit = n;
      else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) hit = n;
      else ts.forEachChild(n, visit);
    };
    ts.forEachChild(file, visit);
    return hit;
  };
  // Where the walk stops: an exported name inside the IR vocabulary `resolvePlan`'s own
  // signature reaches (`ResolvedPlan`, `RWall`, `CompileOptions`, …). That vocabulary's full
  // closure is a pre-existing hole ADR 0031 scopes out (it reaches the expression parser's
  // internals); every type the seam itself introduces (`JoinedCut`, `DoorLike`, `Edge`, …) is
  // walked through, so a field added to one of them later with an unexported type goes red.
  const resolvePlanDecl = seamDecl("resolvePlan", "resolve-full.ts");
  const irVocabulary = new Set(
    [...(resolvePlanDecl ? reachableNamedTypes(checker, signatureNodes(resolvePlanDecl)) : new Map()).keys()].filter(
      (n) => exportedFromIndex.has(n),
    ),
  );
  const seam = new Map(
    SEAM_VALUES.map(([name, module]) => {
      const decl = seamDecl(name, module);
      return [name, decl ? reachableNamedTypes(checker, signatureNodes(decl), irVocabulary) : null] as const;
    }),
  );

  it("walks each seam value's signature, through constraints and aliases", () => {
    for (const [name, module] of SEAM_VALUES) {
      expect(seam.get(name), `${name} must be declared in src/${module}`).toBeTruthy();
    }
    // Non-vacuous: `JoinableWall` is reached only through the constraint `W extends
    // JoinableWall`, `JoinedCut` one hop past the return type, `EdgeLoop` through the
    // `loops` parameter's array type, `DoorSwingDir` only through `DoorLike`'s fields.
    expect([...(seam.get("joinWallSet")?.keys() ?? [])]).toEqual(
      expect.arrayContaining(["JoinableWall", "JoinedWallSet", "JoinedCut"]),
    );
    // `EdgeLoop` (and the `Edge`/`Arc` it is made of) is IR vocabulary since a room carries its
    // exact arc edges (`RRoom.edges`, card ARC2), so the walk records it and stops there; it was
    // walked through to `Arc` before.
    expect(seam.get("loopsToPolygons")?.get("EdgeLoop")).toBe("src/geometry/band.ts");
    expect(irVocabulary.has("EdgeLoop")).toBe(true);
    expect(seam.get("doorSwing")?.get("DoorSwingDir")).toBe("src/grammar/tokens.ts");
    expect(seam.get("resolvePlan")?.has("AnalyzeOptions")).toBe(true);
    expect(seam.get("hatchOf")?.get("HatchSpec")).toBe("src/hatches.ts");
    // And the stop set is the IR vocabulary, not empty and not the whole root.
    expect(irVocabulary.has("ResolvedPlan")).toBe(true);
    expect(irVocabulary.has("JoinedCut")).toBe(false);
  });

  it("exports the seam's values", () => {
    for (const [name] of SEAM_VALUES) {
      expect(typeof (core as Record<string, unknown>)[name], `${name} must be exported from src/index.ts`).toBe(
        "function",
      );
    }
  });

  it("exports every src/ type the seam's signatures reach", () => {
    const missing = [...seam.entries()]
      .flatMap(([fn, types]) =>
        [...(types ?? new Map<string, string>()).entries()]
          .filter(([name]) => !exportedFromIndex.has(name))
          .map(([name, file]) => `${name} (declared in ${file}, reached from ${fn})`),
      )
      .sort();
    expect(
      missing,
      "these types are reachable from an exported seam function's signature but cannot be named by a consumer",
    ).toEqual([]);
  });

  it("names every element type a downstream consumer switches on", () => {
    for (const name of ELEMENT_TYPE_NAMES) {
      expect(exportedFromIndex.has(name), `${name} must be exported from src/index.ts`).toBe(true);
    }
  });
});

/** Every `examples/**\/*.arch`, keyed by its path relative to `examples/`, as a whole-file
 *  `import` resolves it. */
function exampleFiles(): Record<string, string> {
  const root = resolve(REPO, "examples");
  return Object.fromEntries(walk(root).map((p) => [relative(root, p).replace(/\\/g, "/"), readFileSync(p, "utf8")]));
}

describe("resolvePlan from the package root keeps linked content", () => {
  // `resolveAll(compile(src).ast)` reads the UNLINKED tree and silently drops imported and
  // placed elements; `resolvePlan` is the complete path. Pinned against that unlinked path
  // (more elements where the plan imports or places, the same where it does not), and against
  // `describe()`, never against an element count an example edit would move.
  const files = exampleFiles();
  const world = core.makeVirtualWorld(files);
  const links: Record<string, boolean> = {
    "imports.arch": true,
    "museum-wings.arch": true,
    "laneway-house.arch": false,
  };
  for (const [name, imports] of Object.entries(links)) {
    it(name, () => {
      const source = files[name];
      expect(source, `examples/${name} must exist`).toBeDefined();
      const { ir } = core.resolvePlan(source ?? "", { world });
      expect(ir, `${name} must resolve`).not.toBeNull();
      const ast = core.compile(source ?? "", { world }).ast;
      expect(ast, `${name} must parse`).toBeTruthy();
      const unlinked = ast ? core.resolveAll(ast).ir.elements.length : 0;
      const linked = ir?.elements.length ?? 0;
      if (imports) expect(linked).toBeGreaterThan(unlinked);
      else expect(linked).toBe(unlinked);
      const summary = core.describe(source ?? "", { world });
      const kinds = (k: string): number => ir?.elements.filter((e) => e.kind === k).length ?? -1;
      expect(kinds("room")).toBe(summary.rooms.length);
      expect(kinds("furniture")).toBe(summary.furniture.length);
      expect(summary.rooms.length + summary.furniture.length).toBeGreaterThan(0);
    });
  }
});

describe("DIM_TICK from the package root (ADR 0031, amendment 2026-12-04)", () => {
  it("is the tick the drawing draws: two strokes of 2 × refDim × DIM_TICK, centred on the dimension line's ends", () => {
    const source = `plan "tick" {
  wall id=a partition thickness 100 { (0,0) (4000,0) }
  dim (0,0)->(4000,0) offset 800
}`;
    const { scene, errors } = core.compile(source, { noCache: true });
    expect(errors).toEqual([]);
    if (!scene) throw new Error("the plan must draw");
    const tick = scene.sizes.refDim * core.DIM_TICK;
    expect(tick).toBeGreaterThan(0);
    const lines = scene.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "line" ? [n.prim] : []));
    const ticks = lines.filter((l) => Math.abs(Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) - 2 * tick) < 1e-6);
    expect(ticks).toHaveLength(2);
    // The dimension line is the one line joining the two ticks' middles.
    const [m1, m2] = ticks.map((l) => ({ x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 }));
    if (!m1 || !m2) throw new Error("two ticks");
    const joins = lines.filter(
      (l) => Math.hypot(l.a.x - m1.x, l.a.y - m1.y) < 1e-6 && Math.hypot(l.b.x - m2.x, l.b.y - m2.y) < 1e-6,
    );
    expect(joins).toHaveLength(1);
  });
});

describe("the surface map's consumer scan reads a namespace through a cast (RM9.126 (8))", () => {
  it("sees `(ns as T).name`, `Pick<typeof ns, …>` and `typeof ns extends { name: … }`", () => {
    // The reads of a module that binds `import * as coreNamespace` to the package (the import line is
    // left out, so the surface map's own scan does not read this file as a consumer).
    const text = [
      'const newerCore = coreNamespace as Partial<Pick<typeof coreNamespace, "PNG_PREVIEW_WIDTH" | "diagnosticRule">>;',
      "type ExplainUnfixed = typeof coreNamespace extends { explainUnfixed: infer F } ? F : never;",
      "const strictLabel = (coreNamespace as unknown as { strictDiagnostics?: X }).strictDiagnostics;",
      "const direct = coreNamespace.compile;",
    ].join("\n");
    expect(namespaceNames(text, "coreNamespace").sort()).toEqual([
      "PNG_PREVIEW_WIDTH",
      "compile",
      "diagnosticRule",
      "explainUnfixed",
      "strictDiagnostics",
    ]);
  });

  it("reads a cast whose type holds brackets, and every key of `typeof ns extends { … }` (RM9.126 review round 1)", () => {
    const text = [
      "const fn = (ns as unknown as { f?: (src: string, opts?: { a: number }) => [number] }).f;",
      "const g = (ns as Partial<Record<string, (x: number) => void>>).g;",
      "type Both = typeof ns extends {",
      "  first: (s: string) => { nested: number };",
      "  readonly second?: infer S;",
      "  third: [number, string] } ? S : never;",
    ].join("\n");
    expect(namespaceNames(text, "ns").sort()).toEqual(["f", "first", "g", "second", "third"]);
  });

  it("finds `packages/mcp`'s reads of `explainUnfixed` and `strictDiagnostics`, which the map lists", () => {
    const tools = readFileSync(resolve(REPO, "packages/mcp/src/tools.ts"), "utf8");
    const names = new Set(namespaceNames(tools, "coreNamespace"));
    for (const n of ["explainUnfixed", "strictDiagnostics", "diagnosticOverprint", "isOptionalDepError"])
      expect(names.has(n), n).toBe(true);
    const map = readFileSync(resolve(REPO, "docs/agents/public-surface.md"), "utf8");
    for (const n of ["explainUnfixed", "strictDiagnostics"])
      expect(map.split("\n").find((l) => l.startsWith(`| \`${n}\` |`))).toContain("`packages/mcp`");
  });
});
