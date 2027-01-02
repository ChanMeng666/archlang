/**
 * The programs of the JavaScript page also check as they stand in a strict `.ts` file (RM9.1068).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

// With `/` on Windows too: the compiler asks its host for files by that spelling only.
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..").replaceAll("\\", "/");

/** Every message `tsc --strict` has about `text`, pasted into a module of its own beside the core's types. */
function problems(text: string): string[] {
  const at = `${ROOT}/test/pasted-program.ts`;
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ["node"],
    paths: { "@chanmeng666/archlang": [`${ROOT}/src/index.ts`] },
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.fileExists = (f) => f === at || fileExists(f);
  host.getSourceFile = (f, v) => (f === at ? ts.createSourceFile(f, text, v) : getSourceFile(f, v));
  const program = ts.createProgram([at], options, host);
  const file = program.getSourceFile(at);
  return [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)].map((d) =>
    ts.flattenDiagnosticMessageText(d.messageText, "\n"),
  );
}

it("type-checks each program of the JavaScript page in strict mode", () => {
  const page = readFileSync(`${ROOT}/docs-site/javascript.md`, "utf8").replaceAll("\r\n", "\n");
  const programs = [...page.matchAll(/^```js\n([\s\S]*?)^```$/gm)].map((m) => m[1]!);
  expect(programs).toHaveLength(2);
  // One module each, in one program of the compiler: a block keeps their names apart, the imports stay outside.
  const imports = programs.flatMap((p) => p.match(/^import .*$/gm)!);
  const names = new Map<string, Set<string>>();
  for (const line of imports) {
    const [, what, from] = /^import \{ (.*) \} from "(.*)";$/.exec(line)!;
    for (const n of what!.split(", ")) names.set(from!, (names.get(from!) ?? new Set()).add(n));
  }
  const head = [...names].map(([from, what]) => `import { ${[...what].join(", ")} } from "${from}";`);
  const bodies = programs.map((p) => `{\n${p.replace(/^import .*$/gm, "")}\n}`);
  // What the page once had, so that the check is known to see it.
  const before = '{ const { scene } = compile("x"); toDxf(scene); }';
  const found = problems([...head, ...bodies, before].join("\n"));
  expect(found).toHaveLength(1);
  expect(found[0]).toContain("'Scene | undefined' is not assignable");
}, 60_000);
