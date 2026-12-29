/**
 * node scripts/recursion-audit.mjs (from the repo root). Compare the recursive strongly
 * connected components in src/ with test/recursion.allow.json. No emit or type checking.
 *
 * One vertex per named implementation, including nested helpers and methods. Resolve
 * direct names lexically, then through relative imports. A call written inside an inline
 * anonymous callback counts against the enclosing function. We cannot follow a function
 * passed as a value, infer the receiver of dynamic dispatch or prove a bound.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const extensions = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs"];
function* sources() {
  for (const path of ts.sys.readDirectory("src", extensions)) {
    yield [path, readFileSync(path, "utf8")];
  }
}

function unwrap(node) {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isExpressionWithTypeArguments(node)
  )
    node = node.expression;
  return node;
}

// Static property paths only. For example, this.#read is looked up on the enclosing class.
function reference(node) {
  node = unwrap(node);
  if (ts.isIdentifier(node)) return node.text;
  if (node.kind === ts.SyntaxKind.ThisKeyword) return "this";
  if (
    ts.isPropertyAccessExpression(node) ||
    (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression))
  ) {
    const base = reference(node.expression);
    if (base) return base + "." + (node.name ?? node.argumentExpression).text;
  }
}

// Keep only strings and lexical scopes between files. Resolve after visiting all bodies:
// a helper may be declared after its caller, even in another module.
function scan(path, text, graph) {
  const file = ts.createSourceFile(path, text, {
    languageVersion: ts.ScriptTarget.Latest,
    jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
  });
  const error = file.parseDiagnostics[0];
  if (error) throw new Error(path + ": " + ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  const module = { names: new Map(), exports: new Map(), stars: [], calls: [] };
  const counts = new Map();

  function visit(node, scope, owner, receiver, binding) {
    if (ts.isIdentifier(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier?.text;
      const target = spec?.startsWith(".") ? posix.join(posix.dirname(path), spec) : undefined;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (clause?.name) module.names.set(clause.name.text, { target, name: "default" });
        const imports = clause?.namedBindings;
        if (imports && ts.isNamespaceImport(imports)) module.names.set(imports.name.text, { target, name: "" });
        else
          for (const e of imports?.elements ?? []) {
            module.names.set(e.name.text, { target, name: (e.propertyName ?? e.name).text });
          }
      } else if (!node.exportClause && target) module.stars.push(target);
      else
        for (const e of node.exportClause?.elements ?? []) {
          module.exports.set(e.name.text, { target, name: (e.propertyName ?? e.name).text });
        }
      return;
    }
    if (ts.isExportAssignment(node)) {
      module.exports.set("default", { name: reference(node.expression) });
      return visit(unwrap(node.expression), scope, owner, receiver, "default");
    }
    if (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) {
      const key = node.name.text;
      if (ts.isVariableDeclaration(node) && key) scope.names.set(key, null);
      const name = ts.isVariableDeclaration(node) ? key : receiver && key && receiver + "." + key;
      if (node.initializer) visit(unwrap(node.initializer), scope, owner, receiver, name);
      return;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      visit(node.left, scope, owner, receiver);
      return visit(unwrap(node.right), scope, owner, receiver, reference(node.left));
    }
    if (ts.isClassLike(node) || ts.isObjectLiteralExpression(node)) {
      receiver = node.name?.text ?? binding ?? receiver;
      for (const member of node.members ?? node.properties) visit(member, scope, owner, receiver);
      return;
    }
    if (node.body && ts.isFunctionLike(node)) {
      let name = binding ?? node.name?.text;
      if (ts.isConstructorDeclaration(node)) name = receiver;
      if (ts.isMethodDeclaration(node)) name = receiver && name && receiver + "." + name;
      const isDefault = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      if (isDefault) module.exports.set("default", { name: name ?? "default" });
      if (isDefault && !name) name = "default";
      if (name) {
        const base = (owner ? owner + "." : path + ":") + name;
        const count = (counts.get(base) ?? 0) + 1;
        counts.set(base, count);
        owner = count === 1 ? base : base + "@" + count;
        graph.set(owner, new Set());
        if (!ts.isFunctionExpression(node) || binding) scope.names.set(name, owner);
      }
      scope = { parent: scope, names: new Map() };
      if (ts.isFunctionExpression(node) && node.name) scope.names.set(node.name.text, owner);
      for (const p of node.parameters) {
        if (p.name.text) scope.names.set(p.name.text, null);
        if (p.initializer) visit(p.initializer, scope, owner, receiver);
      }
      return visit(node.body, scope, owner, receiver);
    }
    if (ts.isBlock(node) || ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node))
      scope = { parent: scope, names: new Map() };
    if (owner && (ts.isCallExpression(node) || ts.isNewExpression(node))) {
      let name = reference(node.expression);
      if (name?.startsWith("this.") && receiver) name = receiver + name.slice(4);
      if (name) module.calls.push({ owner, scope, name });
    }
    ts.forEachChild(node, (child) => visit(child, scope, owner, receiver));
  }
  visit(file, module);
  return module;
}

function resolveCall(scope, name, modules, seen) {
  const dot = name.indexOf(".");
  const head = dot < 0 ? name : name.slice(0, dot);
  for (let s = scope; s; s = s.parent) {
    const local = s.names.get(name);
    if (typeof local === "string") return local;
    if (!s.names.has(head)) continue;
    const imported = s.names.get(head);
    if (!imported?.target) return;
    const suffix = name.slice(head.length + 1);
    return exported(imported.target, [imported.name, suffix].filter(Boolean).join("."), modules, seen);
  }
}

function exported(path, name, modules, seen = new Set()) {
  const stem = path.replace(/\.[cm]?js$/, "");
  const mod =
    modules.get(path) ??
    modules.get(stem + ".ts") ??
    modules.get(stem + ".tsx") ??
    modules.get(stem + ".mts") ??
    modules.get(stem + ".cts") ??
    modules.get(path + "/index.ts");
  if (!mod || !name) return;
  const key = path + ":" + name;
  if (seen.has(key)) return;
  seen.add(key);
  const alias = mod.exports.get(name);
  if (alias?.target) return exported(alias.target, alias.name, modules, seen);
  const local = resolveCall(mod, alias?.name ?? name, modules, seen);
  if (local) return local;
  for (const star of mod.stars) {
    const hit = exported(star, name, modules, seen);
    if (hit) return hit;
  }
}

// Kosaraju with explicit stacks: the audit itself can handle a very long chain or cycle.
function cycles(graph) {
  const reverse = new Map();
  for (const id of graph.keys()) reverse.set(id, []);
  for (const [id, edges] of graph) for (const dest of edges) reverse.get(dest).push(id);
  const seen = new Set();
  const order = [];
  for (const root of graph.keys()) {
    if (seen.has(root)) continue;
    const stack = [[root, false]];
    while (stack.length) {
      const [id, done] = stack.pop();
      if (done) order.push(id);
      else if (!seen.has(id)) {
        seen.add(id);
        stack.push([id, true]);
        for (const dest of graph.get(id)) stack.push([dest, false]);
      }
    }
  }
  const groups = [];
  seen.clear();
  for (const root of order.reverse()) {
    if (seen.has(root)) continue;
    const group = [];
    const stack = [root];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      group.push(id);
      for (const dest of reverse.get(id)) stack.push(dest);
    }
    if (group.length > 1 || graph.get(root).has(root)) groups.push(group.sort());
  }
  return groups.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function findCycles(files = sources()) {
  const graph = new Map();
  const modules = new Map();
  for (const [path, text] of files) {
    if (path.startsWith("src/") && !/\.d\.[cm]?ts$/.test(path)) modules.set(path, scan(path, text, graph));
  }
  for (const mod of modules.values()) {
    for (const { owner, scope, name } of mod.calls) {
      const target = resolveCall(scope, name, modules);
      if (target) graph.get(owner).add(target);
    }
  }
  return cycles(graph);
}

/** Compare exact memberships in both directions. Keep failure reports short even for a large component. */
export function compare(groups, rows) {
  const actual = new Map(groups.map((g) => [JSON.stringify(g), g]));
  const problems = [];
  let count = 0;
  function report(reason, group) {
    if (++count > 10) return;
    const names = group.slice(0, 4).map((s) => (s.length > 120 ? s.slice(0, 117) + "..." : s));
    problems.push(reason + ": " + names.join(", ") + (group.length > 4 ? " (+" + (group.length - 4) + ")" : ""));
  }
  for (const { functions, bound, gap, test } of rows) {
    if (!Array.isArray(functions) || !functions.length || functions.some((s) => typeof s !== "string" || !s.trim()))
      throw new Error("Expected a nonempty functions list in test/recursion.allow.json");
    if (!!bound?.trim() === !!gap?.trim()) report("Expected one bound or known gap", functions);
    if (!test?.startsWith("test/") || !test.endsWith(".test.ts") || !existsSync(test))
      report("Missing test", functions);
    if (!actual.delete(JSON.stringify([...functions].sort()))) report("Stale or duplicate", functions);
  }
  for (const group of actual.values()) report("Unregistered", group);
  if (count > problems.length) problems.push("And " + (count - problems.length) + " more");
  return problems;
}

export function audit() {
  const allow = JSON.parse(readFileSync("test/recursion.allow.json", "utf8"));
  const groups = findCycles();
  return { count: groups.length, problems: compare(groups, allow.cycles) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error("Usage: node scripts/recursion-audit.mjs");
  const { count, problems } = audit();
  console.log(count + " recursive components in src/");
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
}
