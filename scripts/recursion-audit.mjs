/**
 * node scripts/recursion-audit.mjs (from the repo root). Compare the recursive strongly
 * connected components in src/ with test/recursion.allow.json. No emit or type checking.
 *
 * One vertex per named implementation, including nested helpers and methods. Resolve
 * direct names lexically, then through relative imports. A call written inside an inline
 * anonymous callback counts against the enclosing function. We cannot follow a function
 * passed as a value, infer the receiver of dynamic dispatch or prove a bound.
 */
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Read the syntax kind once per node instead of calling each TypeScript predicate on every visit.
const { SyntaxKind: Kind, forEachChild, isTypeNode, isFunctionLike } = ts;
const extensions = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs"];
const implementation = (path) => path.startsWith("src/") && !/\.d\.[cm]?ts$/.test(path);

const wrappers = new Set([
  Kind.ParenthesizedExpression,
  Kind.AsExpression,
  Kind.NonNullExpression,
  Kind.SatisfiesExpression,
  Kind.TypeAssertionExpression,
  Kind.ExpressionWithTypeArguments,
]);

function unwrap(node) {
  while (wrappers.has(node.kind)) node = node.expression;
  return node;
}

// Static property paths only. For example, this.#read is looked up on the enclosing class.
function reference(node) {
  node = unwrap(node);
  if (node.kind === Kind.Identifier) return node.text;
  if (node.kind === Kind.ThisKeyword) return "this";
  if (
    node.kind === Kind.PropertyAccessExpression ||
    (node.kind === Kind.ElementAccessExpression && node.argumentExpression.kind === Kind.StringLiteral)
  ) {
    const base = reference(node.expression);
    if (base) return base + "." + (node.name ?? node.argumentExpression).text;
  }
}

// Resolve local calls after all declarations are known. Release the AST, lexical scopes
// and unresolved external calls before reading the next file. Only imports need linking.
function scan(path, text) {
  const graph = new Map();
  const calls = [];
  const file = ts.createSourceFile(path, text, {
    languageVersion: ts.ScriptTarget.Latest,
    jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
  });
  const error = file.parseDiagnostics[0];
  if (error) throw new Error(path + ": " + ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  const module = { names: new Map(), exports: new Map(), stars: [], graph, imports: [] };
  const counts = new Map();

  function visit(node, scope, owner, receiver, binding) {
    const kind = node.kind;
    if (kind <= Kind.LastToken || isTypeNode(node) || kind === Kind.InterfaceDeclaration) return;
    if (kind === Kind.ImportDeclaration || kind === Kind.ExportDeclaration) {
      const spec = node.moduleSpecifier?.text;
      const target = spec?.startsWith(".") ? posix.join(posix.dirname(path), spec) : undefined;
      if (kind === Kind.ImportDeclaration) {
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
    if (kind === Kind.ExportAssignment) {
      module.exports.set("default", { name: reference(node.expression) });
      return visit(unwrap(node.expression), scope, owner, receiver, "default");
    }
    if (kind === Kind.VariableDeclaration || kind === Kind.PropertyAssignment || kind === Kind.PropertyDeclaration) {
      const key = node.name.text;
      if (kind === Kind.VariableDeclaration && key) scope.names.set(key, null);
      const name = kind === Kind.VariableDeclaration ? key : receiver && key && receiver + "." + key;
      if (node.initializer) visit(unwrap(node.initializer), scope, owner, receiver, name);
      return;
    }
    if (kind === Kind.BinaryExpression && node.operatorToken.kind === Kind.EqualsToken) {
      visit(node.left, scope, owner, receiver);
      return visit(unwrap(node.right), scope, owner, receiver, reference(node.left));
    }
    if (kind === Kind.ClassDeclaration || kind === Kind.ClassExpression || kind === Kind.ObjectLiteralExpression) {
      receiver = node.name?.text ?? binding ?? receiver;
      for (const member of node.members ?? node.properties) visit(member, scope, owner, receiver);
      return;
    }
    if (isFunctionLike(node) && node.body) {
      let name = binding ?? node.name?.text;
      if (kind === Kind.Constructor) name = receiver;
      if (kind === Kind.MethodDeclaration) name = receiver && name && receiver + "." + name;
      const isDefault = node.modifiers?.some((m) => m.kind === Kind.DefaultKeyword);
      if (isDefault) module.exports.set("default", { name: name ?? "default" });
      if (isDefault && !name) name = "default";
      if (name) {
        const base = (owner ? owner + "." : path + ":") + name;
        const count = (counts.get(base) ?? 0) + 1;
        counts.set(base, count);
        owner = count === 1 ? base : base + "@" + count;
        graph.set(owner, new Set());
        if (kind !== Kind.FunctionExpression || binding) scope.names.set(name, owner);
      }
      scope = { parent: scope, names: new Map() };
      if (kind === Kind.FunctionExpression && node.name) scope.names.set(node.name.text, owner);
      for (const p of node.parameters) {
        if (p.name.text) scope.names.set(p.name.text, null);
        if (p.initializer) visit(p.initializer, scope, owner, receiver);
      }
      return visit(node.body, scope, owner, receiver);
    }
    if (
      kind === Kind.Block ||
      kind === Kind.ForStatement ||
      kind === Kind.ForOfStatement ||
      kind === Kind.ForInStatement
    )
      scope = { parent: scope, names: new Map() };
    if (owner && (kind === Kind.CallExpression || kind === Kind.NewExpression)) {
      let name = reference(node.expression);
      if (name?.startsWith("this.") && receiver) name = receiver + name.slice(4);
      if (name) calls.push({ owner, scope, name });
    }
    forEachChild(node, (child) => visit(child, scope, owner, receiver));
  }
  visit(file, module);
  for (const { owner, scope, name } of calls) {
    const ref = resolveCall(scope, name);
    if (typeof ref === "string") graph.get(owner).add(ref);
    else if (ref) module.imports.push({ owner, ...ref });
  }
  return module;
}

function resolveCall(scope, name) {
  const dot = name.indexOf(".");
  const head = dot < 0 ? name : name.slice(0, dot);
  for (let s = scope; s; s = s.parent) {
    const local = s.names.get(name);
    if (typeof local === "string") return local;
    if (!s.names.has(head)) continue;
    const imported = s.names.get(head);
    if (!imported?.target) return;
    const suffix = name.slice(head.length + 1);
    return { target: imported.target, name: [imported.name, suffix].filter(Boolean).join(".") };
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
  const local = resolveCall(mod, alias?.name ?? name);
  if (typeof local === "string") return local;
  if (local) return exported(local.target, local.name, modules, seen);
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

function linkedCycles(modules) {
  const graph = new Map();
  for (const mod of modules.values()) {
    for (const [id, edges] of mod.graph) graph.set(id, new Set(edges));
    const cache = new Map();
    for (const { owner, target, name } of mod.imports) {
      const key = target + ":" + name;
      if (!cache.has(key)) cache.set(key, exported(target, name, modules));
      const destination = cache.get(key);
      if (destination) graph.get(owner).add(destination);
    }
  }
  return cycles(graph);
}

export function findCycles(files) {
  const modules = new Map();
  for (const [path, text] of files) if (implementation(path)) modules.set(path, scan(path, text));
  return linkedCycles(modules);
}

export const registrationHelp =
  "Update test/recursion.allow.json. In cycles, remove stale rows and give each recursive group one row. " +
  "List every member in functions. In bound, name the guard or the quantity that decreases and explain " +
  "why it limits every descent. If no bound is known, use gap instead and cite the tracking card. " +
  "For both cycles and knownInvisible, set test to an existing test/...test.ts file. " +
  "Omit coverage for direct limit tests or specify 'upstream limit' or 'nearby only'.";

/** Compare exact memberships in both directions. Keep failure reports short even for a large component. */
export function compare(groups, rows, knownInvisible = []) {
  const actual = new Map(groups.map((g) => [JSON.stringify(g), g]));
  const problems = [];
  let count = 0;
  function report(reason, group) {
    if (++count > 10) return;
    const names = group.slice(0, 4).map((s) => (s.length > 120 ? s.slice(0, 117) + "..." : s));
    problems.push(reason + ": " + names.join(", ") + (group.length > 4 ? " (+" + (group.length - 4) + ")" : ""));
  }
  function checkMetadata({ bound, gap, test, coverage }, names) {
    if (!!bound?.trim() === !!gap?.trim()) report("Expected one bound or known gap", names);
    if (
      typeof test !== "string" ||
      !test.startsWith("test/") ||
      !test.endsWith(".test.ts") ||
      !statSync(test, { throwIfNoEntry: false })?.isFile()
    )
      report("Missing test", names);
    if (coverage !== undefined && coverage !== "upstream limit" && coverage !== "nearby only")
      report("Invalid coverage", names);
  }
  for (const row of rows) {
    const { functions } = row;
    if (!Array.isArray(functions) || !functions.length || functions.some((s) => typeof s !== "string" || !s.trim()))
      throw new Error("Expected a nonempty functions list. " + registrationHelp);
    checkMetadata(row, functions);
    if (!actual.delete(JSON.stringify([...functions].sort()))) report("Stale or duplicate", functions);
  }
  for (const row of knownInvisible) {
    if (typeof row.path !== "string" || !row.path.trim())
      throw new Error("Expected a nonempty knownInvisible path. " + registrationHelp);
    checkMetadata(row, [row.path]);
  }
  for (const group of actual.values()) report("Unregistered", group);
  if (count > problems.length) problems.push("And " + (count - problems.length) + " more");
  return problems;
}

// The test lists and reads src/ explicitly so check:quick recognizes it as a source-tree guard.
// Share filtering, path normalization and the entire scan with the standalone command.
export function repositoryAudit(files, read) {
  function* sources() {
    for (const entry of files) {
      const path = "src/" + entry.replaceAll("\\", "/");
      if (implementation(path) && extensions.includes(posix.extname(path))) yield [path, read(path)];
    }
  }
  const { cycles, knownInvisible } = JSON.parse(readFileSync("test/recursion.allow.json", "utf8"));
  if (!Array.isArray(knownInvisible)) throw new Error("Expected a knownInvisible list. " + registrationHelp);
  const groups = findCycles(sources());
  return { count: groups.length, problems: compare(groups, cycles, knownInvisible) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error("Usage: node scripts/recursion-audit.mjs");
  const files = readdirSync("src", { recursive: true, encoding: "utf8" });
  const { count, problems } = repositoryAudit(files, (path) => readFileSync(path, "utf8"));
  console.log(count + " recursive components in src/");
  if (problems.length) {
    console.error(problems.join("\n") + "\n" + registrationHelp);
    process.exitCode = 1;
  }
}
