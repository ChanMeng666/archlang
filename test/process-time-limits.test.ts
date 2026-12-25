/**
 * A test that starts a process states its own time limit (RM9.573).
 *
 * Starting `git` or `node` takes milliseconds on Linux and up to half a second on Windows, so a test that passes
 * here in under a second went over vitest's default 5 s there and turned `main` red (#2410). PR CI runs few Windows
 * tests, so the limit is asked for where the test is written: `it(name, fn, 30_000)`, a `{ timeout }` on the test or
 * on a `describe` around it, or `vi.setConfig({ testTimeout })`.
 *
 * What starts a process is read from the syntax tree, never listed: a name bound to `node:child_process`, and every
 * function whose body names one, through helpers in the same file, in the test folders and in `scripts/`
 * ({@link starters}). Blind spots, accepted: a process started by the core or by a package, one started only in a
 * hook (`beforeAll` has a limit of its own, 10 s), and a runner passed around inside an object made by a call.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { walkFiles } from "./helpers/corpus.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Tests that start a process with no limit of their own, per file, as they stood when the guard came in. The number
 * only goes down: a new test states its limit, and a file at 0 leaves the table.
 */
const EXISTING: Record<string, number> = {
  "test/agent-gallery.test.ts": 5,
  "test/biome-steps.test.ts": 1,
  "test/ci-push-range.test.ts": 1,
  "test/cloud-no-prompt-hook.test.ts": 3,
  "test/dist-lock.test.ts": 3,
  "test/docs-sync-list.test.ts": 1,
  "test/early-tests.test.ts": 4,
  "test/eval-live-sources.test.ts": 1,
  "test/gen-test-durations.test.ts": 9,
  "test/heavy-lock.test.ts": 1,
  "test/indexnow-script.test.ts": 2,
  "test/local-gate-hook.test.ts": 1,
  "test/main-red.test.ts": 1,
  "test/module-map.test.ts": 1,
  "test/mutants-sampler.test.ts": 2,
  "test/new-families-byte-identity.test.ts": 2,
  "test/no-control-bytes.test.ts": 1,
  "test/no-replace-chain-escapers.test.ts": 1,
  "test/release-workflow.test.ts": 1,
  "test/rm89-families-byte-identity.test.ts": 1,
  "test/share-codec.test.ts": 4,
  "test/sync-pr.test.ts": 1,
  "test/task-skills.test.ts": 1,
  "test/tmp-helper.test.ts": 1,
  "test/tools-editor-host.test.ts": 1,
  "test/tools-extend-without-fork.test.ts": 2,
  "test/tools-plan-to-geojson.test.ts": 1,
};

const CHILD = /^(?:node:)?child_process$/;
/** The folders whose modules a test may start a process through. */
const FOLLOWED = /^(?:test|scripts|(?:packages\/[^/]+|playground|editors\/vscode)\/(?:test|scripts))\//;

/** Whether module `from` starts a process through its export `name`, `*` for any. */
type Imported = (from: string, name: string) => boolean;

const parse = (file: string, text: string): ts.SourceFile =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

/** Every name a binding introduces: `a`, `{ a, b: c }`, `[a]`. */
const bound = (n: ts.BindingName): ts.Identifier[] =>
  ts.isIdentifier(n) ? [n] : n.elements.flatMap((e) => (ts.isBindingElement(e) ? bound(e.name) : []));

const scopes = new WeakMap<ts.Node, Map<string, ts.Identifier>>();
/** The names `n` itself declares (a file, a block, a function's parameters, a `for` or `catch` head). */
function scopeOf(n: ts.Node): Map<string, ts.Identifier> {
  const hit = scopes.get(n);
  if (hit) return hit;
  const map = new Map<string, ts.Identifier>();
  const add = (ids: ts.Identifier[]) => {
    for (const i of ids) map.set(i.text, i);
  };
  if (ts.isSourceFile(n) || ts.isBlock(n)) {
    for (const s of n.statements) {
      if (ts.isVariableStatement(s)) add(s.declarationList.declarations.flatMap((d) => bound(d.name)));
      else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) add([s.name]);
      else if (ts.isImportDeclaration(s) && s.importClause && !s.importClause.isTypeOnly) {
        const { name, namedBindings: b } = s.importClause;
        if (name) add([name]);
        if (b) add(ts.isNamespaceImport(b) ? [b.name] : b.elements.map((e) => e.name));
      }
    }
  } else if (ts.isFunctionLike(n)) add(n.parameters.flatMap((p) => bound(p.name)));
  else if (ts.isCatchClause(n) && n.variableDeclaration) add(bound(n.variableDeclaration.name));
  else if ((ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isForStatement(n)) && n.initializer) {
    if (ts.isVariableDeclarationList(n.initializer)) add(n.initializer.declarations.flatMap((d) => bound(d.name)));
  }
  scopes.set(n, map);
  return map;
}

/** The declaration a use of a name reads, by scope; undefined for a global. */
function declarationOf(id: ts.Identifier): ts.Identifier | undefined {
  for (let n: ts.Node | undefined = id.parent; n; n = n.parent) {
    const d = scopeOf(n).get(id.text);
    if (d) return d;
  }
  return undefined;
}

/** What in a module starts a process: declarations, and the namespaces whose members have to be asked for by name. */
interface Starters {
  names: Set<ts.Identifier>;
  namespaces: Map<ts.Identifier, string>;
  imported: Imported;
}

/** Whether `node` uses a starter as a value (a property or a key of that spelling is not one). */
const uses = (node: ts.Node, s: Starters): boolean => {
  if (ts.isTypeNode(node)) return false;
  if (ts.isIdentifier(node)) {
    const p = node.parent;
    const label =
      (ts.isPropertyAccessExpression(p) && p.name === node) ||
      (ts.isPropertyAssignment(p) && p.name === node) ||
      (ts.isBindingElement(p) && p.propertyName === node);
    const d = label ? undefined : declarationOf(node);
    if (d === undefined || d === node) return false;
    if (s.names.has(d)) return true;
    const from = s.namespaces.get(d);
    if (from === undefined) return false;
    return s.imported(from, ts.isPropertyAccessExpression(p) && p.expression === node ? p.name.text : "*");
  }
  return ts.forEachChild(node, (c) => uses(c, s)) ?? false;
};

/** A value that can start a process when used later: a function, an object of them, or a wrapper of one (`promisify(execFile)`). */
const deferred = (init: ts.Expression, s: Starters): boolean => {
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init) || ts.isObjectLiteralExpression(init))
    return uses(init, s);
  if (ts.isCallExpression(init)) return init.arguments.some((a) => ts.isIdentifier(a) && uses(a, s));
  return ts.isIdentifier(init) && uses(init, s);
};

/** The starters of a module: what it imports, then every function that uses one, to a fixed point. */
function starters(sf: ts.SourceFile, imported: Imported): Starters {
  const s: Starters = { names: new Set(), namespaces: new Map(), imported };
  for (const i of sf.statements) {
    if (!ts.isImportDeclaration(i) || !ts.isStringLiteral(i.moduleSpecifier) || !i.importClause) continue;
    if (i.importClause.isTypeOnly) continue;
    const from = i.moduleSpecifier.text;
    const child = CHILD.test(from);
    const { name, namedBindings: b } = i.importClause;
    if (name && (child || imported(from, "default"))) s.names.add(name);
    if (b && ts.isNamespaceImport(b)) {
      if (child) s.names.add(b.name);
      else if (imported(from, "*")) s.namespaces.set(b.name, from);
    } else if (b) {
      for (const e of (b as ts.NamedImports).elements)
        if (child || imported(from, (e.propertyName ?? e.name).text)) s.names.add(e.name);
    }
  }
  if (s.names.size === 0 && s.namespaces.size === 0) return s;
  const functions: { name: ts.Identifier; starts: () => boolean }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionDeclaration(n) && n.name && n.body) {
      const body = n.body;
      functions.push({ name: n.name, starts: () => uses(body, s) });
    } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const init = n.initializer;
      functions.push({ name: n.name, starts: () => deferred(init, s) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of functions) {
      if (s.names.has(f.name) || !f.starts()) continue;
      s.names.add(f.name);
      grew = true;
    }
  }
  return s;
}

const memo = new Map<string, Set<string>>();
/** The top-level names of a file on disk that start a process, its local imports followed. A cycle reads as starting nothing. */
function startersOf(file: string): Set<string> {
  const hit = memo.get(file);
  if (hit) return hit;
  memo.set(file, new Set());
  const sf = parse(file, readFileSync(join(ROOT, file), "utf8"));
  const { names } = starters(sf, followed(file));
  const top = new Set([...scopeOf(sf)].filter(([, d]) => names.has(d)).map(([n]) => n));
  memo.set(file, top);
  return top;
}
const followed =
  (file: string): Imported =>
  (from, name) => {
    if (!from.startsWith(".")) return false;
    const p = resolve(ROOT, dirname(file), from);
    const at = [p, p.replace(/\.js$/, ".ts"), `${p}.ts`].find((c) => existsSync(c) && statSync(c).isFile());
    if (at === undefined) return false;
    const rel = relative(ROOT, at).replaceAll("\\", "/");
    if (!FOLLOWED.test(rel) || !/\.[cm]?[jt]s$/.test(rel)) return false;
    const set = startersOf(rel);
    return name === "*" ? set.size > 0 : set.has(name);
  };

/** `it`, `test`, `describe` behind their modifiers: `it.each(rows)(…)`, `describe.skipIf(x)(…)`, `it.skip(…)`. */
const rootName = (n: ts.Expression): string | undefined => {
  if (ts.isIdentifier(n)) return n.text;
  if (ts.isPropertyAccessExpression(n) || ts.isCallExpression(n) || ts.isTaggedTemplateExpression(n))
    return rootName(ts.isTaggedTemplateExpression(n) ? n.tag : n.expression);
  return undefined;
};

/** The names `vitest` exports as this file calls them: `describe as suite` is still a `describe`. */
function vitestNames(sf: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const i of sf.statements) {
    if (!ts.isImportDeclaration(i) || !ts.isStringLiteral(i.moduleSpecifier) || i.moduleSpecifier.text !== "vitest")
      continue;
    const b = i.importClause?.namedBindings;
    if (b && ts.isNamedImports(b)) for (const e of b.elements) out.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  return out;
}
const TEST_CALLS: Record<string, "test" | "suite"> = { it: "test", test: "test", describe: "suite", suite: "suite" };

/** The names of the tests in a file that start a process and state no time limit. */
function unlimited(sf: ts.SourceFile, s: Starters): string[] {
  if (s.names.size === 0 && s.namespaces.size === 0) return [];
  const out: string[] = [];
  const names = vitestNames(sf);
  const visit = (n: ts.Node, limited: boolean): void => {
    let inner = limited;
    if (ts.isCallExpression(n)) {
      const root = rootName(n.expression);
      const call = root === undefined ? undefined : TEST_CALLS[names.get(root) ?? root];
      const fn = n.arguments.findIndex(
        (a, i) => i > 0 && !ts.isStringLiteralLike(a) && !ts.isObjectLiteralExpression(a),
      );
      if (fn > 0 && call !== undefined) {
        const options = n.arguments.some(
          (a, i) =>
            i > 0 &&
            ts.isObjectLiteralExpression(a) &&
            a.properties.some((p) => p.name !== undefined && p.name.getText(sf) === "timeout"),
        );
        const has = limited || options || n.arguments.length > fn + 1;
        const body = n.arguments[fn] as ts.Expression;
        if (call === "suite") inner = has;
        else if (!has && uses(body, s)) out.push((n.arguments[0] as ts.Expression).getText(sf));
      }
    }
    ts.forEachChild(n, (c) => visit(c, inner));
  };
  visit(sf, /\bvi\.setConfig\(\s*\{[^}]*\btestTimeout\b/.test(sf.text));
  return out;
}

const SELF = "test/process-time-limits.test.ts";
const TEST_ROOTS = [
  "test",
  "playground/test",
  "editors/vscode/test",
  ...readdirSync(join(ROOT, "packages")).map((p) => `packages/${p}/test`),
];
const TESTS = TEST_ROOTS.filter((d) => existsSync(join(ROOT, d)))
  .flatMap((d) => walkFiles(join(ROOT, d), (f) => f.endsWith(".test.ts")))
  .map((f) => relative(ROOT, f).replaceAll("\\", "/"))
  .filter((f) => f !== SELF && !f.includes("node_modules/"));

describe("a test that starts a process states its time limit", () => {
  it("every one does, but for the ones that stood when the guard came in", () => {
    let starting = 0;
    const found: Record<string, number> = {};
    const said: string[] = [];
    for (const f of TESTS) {
      const text = readFileSync(join(ROOT, f), "utf8");
      const sf = parse(f, text);
      const s = starters(sf, followed(f));
      if (s.names.size > 0) starting++;
      const none = unlimited(sf, s);
      if (none.length === 0) continue;
      found[f] = none.length;
      if (none.length > (EXISTING[f] ?? 0))
        said.push(`${f} (${none.length}, ${EXISTING[f] ?? 0} allowed): ${none.join("; ")}`);
    }
    expect(starting, "the scan sees the files that start processes").toBeGreaterThan(40);
    expect(said, "give each new test a limit, `it(name, fn, 30_000)`: Windows starts a process slowly").toEqual([]);
    expect(found, "lower the number in EXISTING, or drop the row, for a test that now has a limit").toEqual(EXISTING);
  }, 60_000);

  const of = (text: string, helper = "") => {
    const sf = parse("a.test.ts", text);
    const does: Imported = (from, name) => from === "./h.js" && helper !== "" && (name === "*" || name === helper);
    return unlimited(sf, starters(sf, does));
  };
  const HEAD = `import { execFileSync, spawnSync as sp } from "node:child_process";\n`;

  it("sees a direct call, a renamed import, a helper of a helper, and an imported one", () => {
    expect(of(`${HEAD}it("a", () => { execFileSync("git"); });`)).toEqual(['"a"']);
    expect(of(`${HEAD}it("a", () => { sp("git"); });`)).toEqual(['"a"']);
    expect(
      of(
        `${HEAD}const git = (...a) => execFileSync("git", a);\nfunction repo() { git("init"); }\ntest("a", () => { repo(); });`,
      ),
    ).toEqual(['"a"']);
    expect(of(`import * as cp from "child_process";\nit("a", () => { cp.spawnSync("x"); });`)).toEqual(['"a"']);
    expect(of(`import { run } from "./h.js";\nit("a", () => { run(); });`, "run")).toEqual(['"a"']);
    expect(of(`import * as h from "./h.js";\nit("a", () => { h.run(); });`, "run")).toEqual(['"a"']);
    expect(of(`${HEAD}const p = promisify(execFileSync);\nit("a", async () => { await p("x"); });`)).toEqual(['"a"']);
    expect(of(`${HEAD}const o = { go: () => sp("x") };\nit("a", () => { o.go(); });`)).toEqual(['"a"']);
  });

  it("sees a table, a condition, and a test with options that hold no timeout", () => {
    expect(of(`${HEAD}it.each([1, 2])("n %i", (n) => { sp("x"); });`)).toEqual(['"n %i"']);
    expect(of(`${HEAD}it.skipIf(x)("a", () => { sp("x"); });`)).toEqual(['"a"']);
    expect(of(`${HEAD}it("a", { retry: 0 }, () => { sp("x"); });`)).toEqual(['"a"']);
  });

  it("knows describe and it under another name, for the limit they give and the one they lack", () => {
    const AS = `${HEAD}import { describe as suite, it as spec } from "vitest";\n`;
    expect(of(`${AS}suite("d", () => { spec("a", () => { sp("x"); }); });`)).toEqual(['"a"']);
    expect(of(`${AS}suite("d", { timeout: 9 }, () => { spec("a", () => { sp("x"); }); });`)).toEqual([]);
    expect(of(`${AS}suite("d", () => { spec.each([1])("a", () => { sp("x"); }); }, 30_000);`)).toEqual([]);
    expect(of(`${HEAD}import { it as test, vi as it } from "vitest";\nit("a", () => { sp("x"); });`)).toEqual([]);
  });

  it("takes a limit on the test, in its options, on a describe around it, or for the file", () => {
    expect(of(`${HEAD}it("a", () => { sp("x"); }, 30_000);`)).toEqual([]);
    expect(of(`${HEAD}it.each([1])("a", () => { sp("x"); }, LIMIT);`)).toEqual([]);
    expect(of(`${HEAD}it("a", { timeout: 30_000 }, () => { sp("x"); });`)).toEqual([]);
    expect(of(`${HEAD}describe("d", { timeout: 9 }, () => { it("a", () => { sp("x"); }); });`)).toEqual([]);
    expect(of(`${HEAD}describe("d", () => { it("a", () => { sp("x"); }); }, 30_000);`)).toEqual([]);
    expect(of(`${HEAD}vi.setConfig({ testTimeout: 30_000 });\nit("a", () => { sp("x"); });`)).toEqual([]);
  });

  it("leaves out a test that starts nothing, reads a result made at load, or names a key of that spelling", () => {
    expect(of(`${HEAD}sp("x");\nit("a", () => { expect(1).toBe(1); });`)).toEqual([]);
    expect(of(`${HEAD}const r = sp("x");\nit("a", () => { expect(r.status).toBe(0); });`)).toEqual([]);
    expect(of(`${HEAD}it("a", () => { expect(x.sp).toBe({ sp: 1 }); });`)).toEqual([]);
    expect(of(`it("a", () => { sp("x"); });`)).toEqual([]);
    expect(of(`${HEAD}it("a", () => { const sp = 1; expect(sp).toBe(1); });`)).toEqual([]);
    expect(of(`import * as h from "./h.js";\nit("a", () => { h.pure(); });`, "run")).toEqual([]);
  });
});
