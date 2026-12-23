/**
 * `test/INDEX.md` lists every root test file once, names only tracked files, and each line comes from its own file.
 *
 * The expected sets come from an independent `git ls-files` listing here (not from the generator's
 * own reader), so a generator that silently skips a directory fails this test instead of agreeing
 * with itself. Staleness (a changed import or header) is `check:drift`'s job.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIndex, directImports, headerSentence, unimportedModules } from "../scripts/gen-test-index.js";

const ls = (...specs: string[]): string[] =>
  execFileSync("git", ["ls-files", ...specs], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

const tracked = new Set(ls(":(glob)src/**/*.ts", ":(glob)test/**/*.ts"));
const testFiles = ls(":(glob)test/**/*.test.ts");
const index = readFileSync("test/INDEX.md", "utf8");
const section = (title: string): string[] => {
  const start = index.indexOf(`\n## ${title}`);
  expect(start, title).toBeGreaterThan(-1);
  const end = index.indexOf("\n## ", start + 1);
  return index.slice(start, end < 0 ? undefined : end).split("\n");
};
const paths = (lines: string[], re: RegExp): string[] =>
  lines.flatMap((l) => {
    const m = re.exec(l);
    return m ? [m[1] as string] : [];
  });
/** The paths a line's closing imports clause names (a header sentence's own backticked paths are prose, not imports). */
const named = (line: string): string[] => {
  const at = Math.max(line.lastIndexOf(" Imports `"), line.lastIndexOf(" — imports `"));
  return at < 0 ? [] : [...line.slice(at).matchAll(/`((?:src|test)\/[^`]+\.ts)`/g)].map((m) => m[1]!);
};

describe("test/INDEX.md covers the tree", () => {
  const perTest = section("Test files");
  const helpers = section("Helpers");

  it("every root test file has exactly one line in the test section, and each names a tracked file", () => {
    const listed = paths(perTest, /^- `(test\/[^`]+)`/);
    expect([...listed].sort()).toEqual([...testFiles].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("every helper line is a tracked non-test file under test/, once", () => {
    const listed = paths(helpers, /^- `(test\/[^`]+)`/);
    expect(listed.length).toBeGreaterThan(5);
    expect(listed).toContain("test/helpers/cli.ts");
    for (const h of listed) {
      expect(tracked.has(h), h).toBe(true);
      expect(h.endsWith(".test.ts"), h).toBe(false);
    }
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("every path a line names is tracked", () => {
    let seen = 0;
    for (const line of [...perTest, ...helpers].filter((l) => l.startsWith("- `"))) {
      for (const p of named(line)) {
        seen++;
        expect(tracked.has(p), `${p} in ${line.slice(0, 80)}`).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });

  /** The first file whose line names `path` as an import, and that file's text really imports it. */
  const importerOf = (path: string, lines: string[]): string => {
    const line = lines.find((l) => named(l).includes(path));
    expect(line, path).toBeDefined();
    const file = /^- `([^`]+)`/.exec(line as string)?.[1] as string;
    const stem = path.replace(/\.ts$/, "").replace(/^test\//, "(?:test/)?");
    expect(readFileSync(file, "utf8"), file).toMatch(new RegExp(`["'](?:\\.\\.?/)+${stem}(?:\\.js|\\.ts)?["']`));
    return file;
  };

  it("a module's path finds a test that really imports it", () => {
    for (const m of ["src/lint.ts", "src/analyze.ts"]) importerOf(m, perTest);
  });

  it("a module a helper imports is found by following the lines back: the helper's line, then a line naming the helper", () => {
    // `src/cli/run.ts` reaches most tests through `test/helpers/cli.ts`.
    const line = helpers.find((l) => l.startsWith("- `test/helpers/cli.ts`"));
    expect(named(line ?? "")).toContain("src/cli/run.ts");
    importerOf("test/helpers/cli.ts", perTest);
  });
});

describe("the generator's contract", () => {
  it("quotes the first sentence of a header, and not an e.g. inside it", () => {
    expect(headerSentence("/** Pins the thing, e.g. the other. Then more. */\nimport x from 'y';")).toBe(
      "Pins the thing, e.g. the other.",
    );
    expect(headerSentence("// One line.\n// Two.\nimport x from 'y';")).toBe("One line.");
    expect(headerSentence("import x from 'y';")).toBeNull();
  });

  it("fails, naming the file, when a test has no header", () => {
    const files = new Map([
      ["src/a.ts", "export const a = 1;\n"],
      ["test/a.test.ts", 'import { a } from "../src/a.js";\n'],
    ]);
    expect(() => buildIndex({ files })).toThrow(/test\/a\.test\.ts/);
  });

  const base = new Map([
    ["src/index.ts", 'export * from "./a.js";\n'],
    ["src/a.ts", "export const a = 1;\n"],
    ["src/b.ts", "export const b = 1;\n"],
    ["test/helpers/h.ts", 'import { b } from "../../src/b.js";\nexport { b };\n'],
    ["test/helpers/none.ts", "export const n = 1;\n"],
    ["test/x.test.ts", '/** X. */\nimport "./helpers/h.js";\nimport "archlang";\n'],
    ["test/y.test.ts", '/** Y. */\nimport { a } from "../src/a.js";\nimport { a as again } from "../src/a";\n'],
  ]);
  const lines = (m: Map<string, string>): string[] => buildIndex({ files: m }).split("\n");

  it("lists a file's direct imports only: a helper on its own line, the barrel not followed", () => {
    expect(directImports("test/x.test.ts", base)).toEqual(["src/index.ts", "test/helpers/h.ts"]);
    expect(directImports("test/y.test.ts", base)).toEqual(["src/a.ts"]);
    const out = lines(base);
    expect(out).toContain("- `test/x.test.ts` — X. Imports `src/index.ts`, `test/helpers/h.ts`.");
    expect(out).toContain("- `test/helpers/h.ts` — imports `src/b.ts`.");
    expect(out.some((l) => l.includes("test/helpers/none.ts"))).toBe(false);
  });

  it.each([
    'it("x", async () => { await import("../src/a.js") })',
    'const item = { name: "a", load: () => import("../src/a.js") };',
    '/* label */ import { a } from "../src/a.js";',
  ])("finds an import after a closed string or comment: %s", (source) => {
    const files = new Map(base);
    files.set("test/z.test.ts", source);
    expect(directImports("test/z.test.ts", files)).toEqual(["src/a.ts"]);
  });

  it("skips escaped quotes and commented imports between two real imports", () => {
    const files = new Map(base);
    files.set("src/c.ts", "");
    files.set(
      "test/z.test.ts",
      String.raw`import "../src/a.js"; const sample = 'it\'s from "../src/c.js"'; /* from "../src/c.js" */ import "../src/b.js"; // from "../src/c.js"`,
    );
    expect(directImports("test/z.test.ts", files)).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("finds a final import on a long line of mixed fixtures and real imports", () => {
    const files = new Map(base);
    const pair = `'import "../src/b.js"'; import "../src/a.js"; `;
    files.set("test/z.test.ts", pair.repeat(5_000) + 'import "./helpers/h.js";');
    expect(directImports("test/z.test.ts", files)).toEqual(["src/a.ts", "test/helpers/h.ts"]);
  }, 30_000);

  it("does not count a specifier in a comment line or in a fixture string", () => {
    const files = new Map([
      ["src/a.ts", "export const a = 1;\n"],
      ["src/b.ts", "export const b = 1;\n"],
      [
        "test/z.test.ts",
        '/** Z. */\n// import "../src/a.js";\n * from "../src/a.js"\nconst f = `x\\nimport { b } from "../src/b.js";`;\nconst g = \'import "../src/b.js"\';\nconst h = await import("../src/b.js");\n',
      ],
    ]);
    // Only the real dynamic import on the last line counts.
    expect(directImports("test/z.test.ts", files)).toEqual(["src/b.ts"]);
  });

  it("--unimported's list: the modules no test reaches, through any chain of helpers, stopping at src", () => {
    const files = new Map([
      ...base,
      ["src/c.ts", "export const c = 1;\n"],
      ["test/helpers/deep.ts", 'import { c } from "../../src/c.js";\n'],
      ["test/helpers/mid.ts", 'import "./deep.js";\n'],
      ["test/helpers/orphan.ts", 'import "../../src/a.js";\n'],
    ]);
    // `src/c.ts` hangs off a helper chain no test imports yet; the orphan helper reaches nothing on its own.
    expect(unimportedModules(files)).toEqual(["src/c.ts"]);
    files.set("test/w.test.ts", '/** W. */\nimport "./helpers/mid.js";\n');
    expect(unimportedModules(files)).toEqual([]);
  });

  it("an edit to one file moves only that file's line; a body edit moves nothing", () => {
    const was = lines(base);
    const body = new Map(base);
    body.set("test/y.test.ts", `${base.get("test/y.test.ts")}it("more", () => {});\n`);
    body.set("src/a.ts", "export const a = 2;\nexport const z = 3;\n");
    expect(lines(body)).toEqual(was);

    const helper = new Map(base);
    helper.set("test/helpers/h.ts", 'import { a } from "../../src/a.js";\nexport { a };\n');
    const now = lines(helper);
    expect(now).toHaveLength(was.length);
    expect(now.filter((l, i) => l !== was[i])).toEqual(["- `test/helpers/h.ts` — imports `src/a.ts`."]);

    const added = new Map(base);
    added.set("test/w.test.ts", '/** W. */\nimport "../src/b.js";\n');
    expect(lines(added).filter((l) => !was.includes(l))).toEqual(["- `test/w.test.ts` — W. Imports `src/b.ts`."]);
    expect(lines(added)).toHaveLength(was.length + 1);
  });
});
