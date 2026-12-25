/**
 * What `npm run digest:preview` can leave out because the change cannot move it (`scripts/digest-preview.ts`).
 *
 * A digest test's result is a function of the code it loads and the files it reads. A change set is TEXT-ONLY
 * when each changed path, against the merge base, is one of:
 *   - a TypeScript or JavaScript file whose emitted JavaScript is the same once comments and types are gone
 *     (the compiler's own printer over both versions, imports kept as written);
 *   - a Markdown or `.txt` page outside the folders the corpus lives in ({@link CORPUS_FOLDERS}).
 * No loaded module then behaves differently, so only a test that reads source or page TEXT can: one whose import
 * closure names such a file, a source folder, a child process or a bundler ({@link readsText}). Those still run.
 *
 * Everything is one-sided. Any other path (a plan, a JSON table, a lockfile, a new or deleted module, a syntax
 * error, a declaration file, a path that is not a file, a 64-hex literal that moved inside a comment) proves
 * nothing, and the whole preview runs. So does a missing merge base, anything that throws while proving, and an empty
 * change set: there the caller asked for the measurement itself.
 *
 * TypeScript loads only when a proof needs it: a change a path already rules out never pays for it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import type TS from "typescript";
import { aliases } from "./select.js";

let loaded: typeof TS | undefined;
const typescript = (): typeof TS => (loaded ??= createRequire(import.meta.url)("typescript") as typeof TS);

const CODE = /\.(?:ts|mts|cts|js|mjs|cjs)$/;
const DECLARES = /\.d\.[cm]?ts$/;
const PAGE = /\.(?:md|txt)$/;
/** Folders whose plans the digests are taken over: a page there may sit in a listing, so it proves nothing. */
const CORPUS_FOLDERS = /^(?:examples|eval|dataset|test|packages\/[^/]+\/test)\//;
const HEX64 = /\b[0-9a-f]{64}\b/g;

/** `text` as JavaScript without comments or types, or null when it does not parse. Imports stay as written. */
export function emitted(file: string, text: string): string | null {
  if (DECLARES.test(file)) return null;
  const ts = typescript();
  const out = ts.transpileModule(text.replaceAll("\r\n", "\n"), {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      removeComments: true,
      verbatimModuleSyntax: true,
      allowJs: true,
      newLine: ts.NewLineKind.LineFeed,
    },
  });
  return (out.diagnostics ?? []).some((d) => d.category === ts.DiagnosticCategory.Error) ? null : out.outputText;
}

/** Why a changed path proves nothing whatever changed in it, or undefined. */
function ruledOut(file: string): string | undefined {
  if (PAGE.test(file)) return CORPUS_FOLDERS.test(file) ? "a page in a corpus folder" : undefined;
  if (DECLARES.test(file)) return "a declaration file";
  return CODE.test(file) ? undefined : "not code or a page";
}

/** Why a changed file can move a digest by being loaded, or undefined when only its text moved. `null`: no such file. */
export function behaves(file: string, before: string | null, after: string | null): string | undefined {
  const why = ruledOut(file);
  if (why !== undefined || PAGE.test(file)) return why;
  if (before === null || after === null) return before === null ? "a new module" : "a deleted module";
  const hex = (s: string) => (s.match(HEX64) ?? []).join();
  if (hex(before) !== hex(after)) return "a 64-hex literal moved";
  const was = emitted(file, before);
  const is = emitted(file, after);
  if (was === null || is === null) return "it does not parse";
  return was === is ? undefined : "its code changed";
}

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
/** A file API, a child process or a bundler. */
const OPENS_FILES =
  /node:fs|node:child_process|\b(?:readFile|readdir|opendir|createReadStream|execFile|spawn|ls-files|esbuild|tsup)/;
const STARTS_OR_BUNDLES = /node:child_process|\b(?:execFile|spawn|ls-files|esbuild|tsup)|\bimport\.meta\.glob\b/;
/** The ending of a source file or a page, in a path. */
const TEXT_ENDING = /(?:^|\.)(?:ts|tsx|mts|cts|js|mjs|cjs|vue|md|txt)$/;
/** The same in a pattern: `\.ts$`, `(arch|md|ts)`. */
const TEXT_PATTERN = /[.|(](?:ts|tsx|mts|cts|js|mjs|cjs|vue|md|txt)\b/;
const TEXT_NAMES = ["ts", "tsx", "mts", "cts", "js", "mjs", "cjs", "vue", "md", "txt"].map((e) => `src/a.${e}`);
/** Whether a pattern picks a source or page ending, however it is spelled: `\.[cm]?[jt]s$`. One any ending passes does not. */
function picksText(source: string, flags: string): boolean {
  if (TEXT_PATTERN.test(source)) return true;
  let re: RegExp;
  try {
    re = new RegExp(source, flags.replace(/[gy]/g, ""));
  } catch {
    return true;
  }
  return TEXT_NAMES.some((n) => re.test(n)) && !re.test("src/a.zzq");
}
/**
 * A folder that holds source or pages, itself or a path below it that is not a plan or a data file. Not the
 * corpus folders: a page there proves nothing anyway, and a test that lists code there names its ending.
 */
const TEXT_FOLDER =
  /^(?:\.{0,2}\/)*(?:src|docs|docs-site|scripts|skills|playground|packages|editors|plugins)(?:\/(?!.*\.(?:arch|json|svg|png)$).*)?$/;

/** Whether one module (as {@link emitted} writes it) can put source or page text into a result. */
export function readsText(file: string, code: string): boolean {
  const ts = typescript();
  // The core opens files only in its CLI; elsewhere its strings name file endings for people.
  if (file.startsWith("src/") && !OPENS_FILES.test(code) && !/\bimport\s*\(/.test(code)) return false;
  if (STARTS_OR_BUNDLES.test(code)) return true;
  // There a bare `"md"` is an output format; a test may compare one with a file's ending.
  const ending = file.startsWith("src/") ? /\.(?:ts|js|md|txt)$/ : TEXT_ENDING;
  let found = false;
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.ESNext, true);
  const constants = new Map<string, string>();
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const d of s.declarationList.declarations)
      if (ts.isIdentifier(d.name) && d.initializer && ts.isStringLiteral(d.initializer))
        constants.set(d.name.text, d.initializer.text);
  }
  const quiet = file.startsWith("src/") && !OPENS_FILES.test(code);
  const visit = (n: TS.Node): void => {
    if (found || ts.isImportDeclaration(n) || (ts.isExportDeclaration(n) && n.moduleSpecifier)) return;
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      // A module only the run names may be anything; a package named by a constant of this file is known.
      const arg = n.arguments[0];
      const name = arg !== undefined && ts.isIdentifier(arg) ? constants.get(arg.text) : undefined;
      found = !(arg !== undefined && ts.isStringLiteral(arg)) && (name === undefined || /^[./]/.test(name));
      return;
    }
    // `vi.mock("../src/x.js", …)` names a module, not a file to read.
    const mocks = ts.isCallExpression(n) && /^vi\.(?:mock|doMock)$/.test(n.expression.getText());
    const slash = ts.isRegularExpressionLiteral(n) ? n.text.lastIndexOf("/") : 0;
    const made =
      (ts.isNewExpression(n) || ts.isCallExpression(n)) && n.expression.getText() === "RegExp"
        ? n.arguments?.[0]
        : undefined;
    if (quiet) {
      // Only its `import()` calls matter.
    } else if (ts.isRegularExpressionLiteral(n)) found = picksText(n.text.slice(1, slash), n.text.slice(slash + 1));
    else if (made && ts.isStringLiteralLike(made)) found = picksText(made.text, "");
    else if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) {
      // A path holds no space; a sentence that names a file is a message.
      found = !/\s/.test(n.text) && (ending.test(n.text) || TEXT_FOLDER.test(n.text));
    }
    if (!found) for (const c of n.getChildren()) visitChild(c, mocks);
  };
  const visitChild = (c: TS.Node, mocks: boolean): void => {
    if (mocks && c.kind === ts.SyntaxKind.SyntaxList) {
      for (const [i, arg] of c.getChildren().entries()) if (i > 0 || !ts.isStringLiteral(arg)) visit(arg);
    } else visit(c);
  };
  visit(sf);
  return found;
}

/** Of `tests`, those that read source or page text, each with the module of its import closure that does. */
export function textReaders(root: string, tests: string[]): Map<string, string> {
  const alias = aliases(root);
  const facts = new Map<string, { reads: boolean; deps: string[] }>();
  const factsOf = (file: string) => {
    let f = facts.get(file);
    if (f === undefined) {
      const text = readFileSync(join(root, file), "utf8");
      const code = CODE.test(file) ? emitted(file, text) : null;
      const deps: string[] = [];
      // An import with no file behind it cannot be followed.
      let lost = false;
      for (const m of (code ?? "").matchAll(SPECIFIER)) {
        const spec = m[1] as string;
        const p = alias[spec] ?? (spec.startsWith(".") ? resolve(root, dirname(file), spec) : undefined);
        if (p === undefined) continue;
        const hit = [p, p.replace(/\.js$/, ".ts"), p.replace(/\.mjs$/, ".mts"), `${p}.ts`, join(p, "index.ts")].find(
          (c) => existsSync(c) && statSync(c).isFile(),
        );
        if (hit !== undefined) deps.push(relative(root, hit).replaceAll("\\", "/"));
        else lost = true;
      }
      // A module that does not parse may do anything.
      f = { reads: CODE.test(file) && (code === null || lost || readsText(file, code)), deps };
      facts.set(file, f);
    }
    return f;
  };
  const out = new Map<string, string>();
  for (const t of tests) {
    const seen = new Set([t]);
    for (const f of seen) {
      const { reads, deps } = factsOf(f);
      if (reads) {
        out.set(t, f);
        break;
      }
      for (const d of deps) seen.add(d);
    }
  }
  return out;
}

export type Unmoved =
  | { proven: false; why: string }
  | { proven: true; base: string; changed: string[]; readers: Map<string, string> };

/** What the change set against `base` proves about `tests`: nothing, or that only `readers` can have moved. */
export function unmoved(root: string, tests: string[], base = "origin/main"): Unmoved {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
  const paths = (s: string) => s.split("\0").filter(Boolean);
  let mergeBase: string;
  let changed: string[];
  try {
    // `root` must be the checkout itself: from a folder inside one, git's paths would not be the tests'.
    if (git("rev-parse", "--show-prefix").trim() !== "") return { proven: false, why: "not a checkout of its own" };
    mergeBase = git("merge-base", "HEAD", base).trim();
    changed = [
      ...new Set([
        ...paths(git("diff", "--name-only", "--no-renames", "-z", mergeBase)),
        ...paths(git("ls-files", "--others", "--exclude-standard", "-z")),
      ]),
    ].sort();
  } catch {
    return { proven: false, why: `no merge base with ${base}` };
  }
  if (changed.length === 0) return { proven: false, why: `nothing changed against ${base}` };
  for (const f of changed) {
    const at = join(root, f);
    // `git ls-files --others` lists a nested checkout as a folder.
    const why = existsSync(at) && !statSync(at).isFile() ? "not a file" : ruledOut(f);
    if (why !== undefined) return { proven: false, why: `${f}: ${why}` };
  }
  let at = "";
  try {
    for (const f of changed) {
      at = `${f}: `;
      let before: string | null = null;
      try {
        before = git("show", `${mergeBase}:${f}`);
      } catch {}
      const after = existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : null;
      const why = behaves(f, before, after);
      if (why !== undefined) return { proven: false, why: `${f}: ${why}` };
    }
    at = "";
    return { proven: true, base: mergeBase, changed, readers: textReaders(root, tests) };
  } catch (e) {
    return {
      proven: false,
      why: `${at}the proof failed (${e instanceof Error ? e.message.split("\n")[0] : String(e)})`,
    };
  }
}
