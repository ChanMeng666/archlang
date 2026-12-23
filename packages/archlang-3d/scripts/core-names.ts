/**
 * Which of the core's names a declaration file refers to, and which names a core exports. The built
 * declarations may use only names the peer floor has: a consumer on that core, without `skipLibCheck`,
 * cannot compile one that names a newer type (issue #2149). `e2e/pack.e2e.ts` compares the two offline,
 * against `e2e/fixtures/core-floor-exports.json`; `prove-pack.ts` compiles against the real core.
 *
 * Names only: a member a newer core added to a type the floor has (`RRoof["surfaces"]`) is `prove-pack`'s to find.
 *
 * When the floor moves, take the fixture again from the published package of the new floor:
 *   npx tsx scripts/core-names.ts <unpacked core dir> > e2e/fixtures/core-floor-exports.json
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const CORE = "@chanmeng666/archlang";
const parse = (text: string): ts.SourceFile => ts.createSourceFile("a.d.ts", text, ts.ScriptTarget.Latest, true);
const isCore = (n: ts.Node | undefined): boolean => n !== undefined && ts.isStringLiteral(n) && n.text === CORE;
const leftmost = (n: ts.EntityName): ts.Identifier => (ts.isIdentifier(n) ? n : leftmost(n.left));

/** The core's names `text` refers to: imported, re-exported, or read off a namespace or an `import()` type. */
export function coreNamesIn(text: string): string[] {
  const names = new Set<string>();
  const spaces = new Set<string>();
  const file = parse(text);
  for (const s of file.statements) {
    if (ts.isImportDeclaration(s) && isCore(s.moduleSpecifier)) {
      if (s.importClause?.name) names.add("default");
      const b = s.importClause?.namedBindings;
      if (b && ts.isNamespaceImport(b)) spaces.add(b.name.text);
      else if (b) for (const e of b.elements) names.add((e.propertyName ?? e.name).text);
    } else if (ts.isExportDeclaration(s) && isCore(s.moduleSpecifier)) {
      if (s.exportClause && ts.isNamedExports(s.exportClause))
        for (const e of s.exportClause.elements) names.add((e.propertyName ?? e.name).text);
    }
  }
  const visit = (n: ts.Node): void => {
    if (ts.isQualifiedName(n) && ts.isIdentifier(n.left) && spaces.has(n.left.text)) names.add(n.right.text);
    if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && isCore(n.argument.literal) && n.qualifier)
      names.add(leftmost(n.qualifier).text);
    ts.forEachChild(n, visit);
  };
  visit(file);
  return [...names].sort();
}

/** The names a core's bundled `dist/index.d.ts` exports: one `export { … }` list, as tsup writes it. */
export function exportedNames(text: string): string[] {
  return parse(text)
    .statements.flatMap((s) =>
      ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)
        ? s.exportClause.elements.map((e) => e.name.text)
        : [],
    )
    .sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? ".");
  const { name, version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  if (name !== CORE) throw new Error(`${dir} is not ${CORE}`);
  const names = exportedNames(readFileSync(join(dir, "dist/index.d.ts"), "utf8"));
  process.stdout.write(`${JSON.stringify({ core: version, names }, null, 2)}\n`);
}
