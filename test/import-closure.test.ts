/**
 * scripts/import-closure.mjs, which tells `check:quick` what the built playground is made of and what decides the 3D
 * package's geometry (RM9.602). On the real tree both answers are held to esbuild's own list of what it bundled.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  core3dModules,
  importClosure,
  playgroundAliases,
  playgroundInputs,
  taken3d,
  valueImports,
  // @ts-expect-error — a zero-dep .mjs script with no type declarations.
} from "../scripts/import-closure.mjs";

// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { selectionInputs } from "../scripts/nearest-tests.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
  .trim()
  .split("\n");

/** The repository files esbuild puts in a bundle of `entries`, tree-shaken modules included. */
const bundled = async (entries: string[], aliases: Record<string, string> = {}): Promise<string[]> => {
  const out = await build({
    absWorkingDir: ROOT,
    entryPoints: entries,
    outdir: join(ROOT, "import-closure-out"),
    write: false,
    metafile: true,
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "node",
    logLevel: "silent",
    loader: { ".css": "empty", ".arch": "text", ".ttf": "empty", ".woff2": "empty", ".wasm": "empty", ".svg": "text" },
    plugins: [
      {
        name: "as-vite-resolves",
        setup(b) {
          // Leave ordinary relative imports to esbuild, without an IPC round trip per edge.
          b.onResolve({ filter: /^[^.]|\?/ }, (a) => {
            if (a.kind === "entry-point") return undefined;
            const aliased = Object.hasOwn(aliases, a.path) ? aliases[a.path] : undefined;
            if (aliased !== undefined) return { path: join(ROOT, aliased) };
            if (!a.path.startsWith(".")) return { path: a.path, external: true };
            return /\?/.test(a.path) ? { path: join(a.resolveDir, a.path.replace(/\?.*$/, "")) } : undefined;
          });
        },
      },
    ],
  });
  return Object.keys(out.metafile.inputs);
};

describe("valueImports", () => {
  it("reads imports, re-exports and lazy imports; no type-only one, no comment, no string", () => {
    const text = [
      'import a, { type T, b } from "./a.js";',
      "import {",
      "  c, // a comment",
      '} from "./c.js";',
      'import "./side.js";',
      'export * from "./star.js";',
      'export { d } from "./d.js";',
      'const l = () => Promise.all([import("./l1.js"), import("./l2.js")]);',
      'import raw from "./plan.arch?raw";',
      'import type { X } from "./no-type.js";',
      'export type { Y } from "./no-type.js";',
      "/**",
      ' * import { z } from "./no-doc.js";',
      ' * import("./no-doc.js")',
      " */",
      '// import("./no-line.js")',
      'export const s = "./no-string.js";',
    ].join("\n");
    expect([...valueImports(text)].sort()).toEqual(
      ["./a.js", "./c.js", "./d.js", "./l1.js", "./l2.js", "./plan.arch?raw", "./side.js", "./star.js"].sort(),
    );
  });
});

describe("valueImports: a comment inside the statement", () => {
  it("does not hide it, whatever quote, bracket or keyword the comment holds; a string's // is no comment", () => {
    const text = [
      "import {",
      "  a, // the wall's end",
      '  b, /* f(x) = "y"; */',
      '} from "./a.js"; // import "./no.js"',
      "/*",
      'import "./no-block.js";',
      "*/",
      'const url = "https://x.y"; const l = import(/* lazy */ "./l.js");',
      "const it = `it's`;",
      'export { c } from "./c.js";',
    ].join("\n");
    expect([...valueImports(text)].sort()).toEqual(["./a.js", "./c.js", "./l.js"]);
  });
});

describe("importClosure", () => {
  it("follows a cycle once, an alias, and a file that is no code; a missing one ends the walk", () => {
    const dir = mkdtempSync(join(tmpdir(), "import-closure-"));
    try {
      for (const [f, text] of Object.entries({
        "a/one.ts": 'import "../b/two.js";\nimport plan from "../p.arch?raw";\n',
        "b/two.ts": 'import "../a/one.js";\nimport "core";\nimport "./gone.js";\n',
        "src/index.ts": "export {};\n",
        "p.arch": 'import "./not-code.js"\n',
        "not-code.js": "",
      })) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), text);
      }
      const got = importClosure(dir, ["a/one.ts"], { core: "src/index.ts" });
      expect([...got].sort()).toEqual(["a/one.ts", "b/two.ts", "p.arch", "src/index.ts"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("on the real tree", () => {
  // One checkout, one read per path. esbuild still reads the tree independently.
  const snapshot = selectionInputs(ROOT, files);
  const inputs: Set<string> = playgroundInputs(ROOT, snapshot);
  const tracked = new Set(files);

  it("the playground's inputs are what a bundler takes, plus the entries that only split the core", async () => {
    const aliases = playgroundAliases(ROOT, snapshot);
    const truth = await bundled(["playground/src/main.ts", "playground/src/embed.ts"], aliases);
    expect(truth.length).toBeGreaterThan(500);
    const bundledFiles = new Set(truth);
    expect(truth.filter((f) => !inputs.has(f))).toEqual([]);
    const extra = [...inputs].filter((f) => /^(?:src|playground\/src|packages\/archlang-3d\/src|examples)\//.test(f));
    expect(extra.filter((f) => !bundledFiles.has(f) && !/^src\/[\w-]+-path\.ts$/.test(f))).toEqual([]);
  }, 30_000);

  it("a budget, a page, the build's config and the lockfile count; a CLI module, a test and a page of docs do not", () => {
    for (const f of [
      "playground/e2e/startup-chunks.baseline.json",
      "playground/embed.html",
      "playground/vite.config.js",
      "playground/scripts/core-files.mjs",
      "tsup.config.ts",
      "tsconfig.json",
      "playground/tsconfig.json",
      "package-lock.json",
      "examples/one-room.arch",
    ])
      expect(inputs.has(f), f).toBe(true);
    for (const f of ["src/cli/io.ts", "src/cli/run.ts", "playground/test/share.test.ts", "docs/testing.md"])
      expect(inputs.has(f), f).toBe(false);
    for (const f of inputs) expect(tracked.has(f), f).toBe(true);
  });

  it("what the 3D package takes from the core is every name its syntax trees read off it, but the read-outs", () => {
    const names = new Set<string>();
    let spaces = 0;
    for (const f of files.filter((f) => /^packages\/archlang-3d\/src\/.*\.ts$/.test(f))) {
      const text = snapshot.text(f);
      // A module specifier is a string literal. Keep every possible escaped spelling too.
      if (!text.includes("@chanmeng666/archlang") && !text.includes("\\")) continue;
      const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest);
      let space = "";
      for (const s of sf.statements) {
        if (!ts.isImportDeclaration(s) || (s.moduleSpecifier as ts.StringLiteral).text !== "@chanmeng666/archlang")
          continue;
        const bound = s.importClause?.namedBindings;
        if (bound === undefined || s.importClause?.isTypeOnly) continue;
        if (ts.isNamespaceImport(bound)) space = bound.name.text;
        else
          for (const e of bound.elements) {
            const name = (e.propertyName ?? e.name).text;
            // The strip's numbers and the drawing beside the preview.
            if (!e.isTypeOnly && !["compile", "describe", "lint"].includes(name)) names.add(name);
          }
      }
      if (space === "") continue;
      spaces++;
      const visit = (n: ts.Node): void => {
        if (ts.isPropertyAccessExpression(n)) {
          let of: ts.Expression = n.expression;
          while (ts.isParenthesizedExpression(of) || ts.isAsExpression(of)) of = of.expression;
          if (ts.isIdentifier(of) && of.text === space) names.add(n.name.text);
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(spaces).toBeGreaterThan(3);
    expect(names.size).toBeGreaterThan(20);
    const got: Set<string> = taken3d(ROOT, files, snapshot);
    expect([...names].filter((n) => !got.has(n))).toEqual([]);
    // Beyond them only the type names read off the namespace (`core.RWall`), which name no value.
    expect([...got].filter((n) => !names.has(n) && !/^R[A-Z]/.test(n))).toEqual([]);
  });

  it("the core's 3D geometry is the resolver and what the 3D package calls, never a lint rule or a back end", async () => {
    const core: Set<string> = core3dModules(ROOT, files, snapshot);
    const seam = await bundled(["src/resolve-full.ts"]);
    expect(seam.length).toBeGreaterThan(100);
    expect(seam.filter((f) => !core.has(f))).toEqual([]);
    for (const f of [
      "src/wall-join.ts",
      "src/vertical-entry.ts",
      "src/geometry/joinery.ts",
      "src/elements/stair.ts",
      // Read off the namespace, and what `describe()` gives the scene: slabs and drops, followed walls, headrooms.
      "src/analyze/roof-valleys.ts",
      "src/analyze/carried-roof.ts",
      "src/lint/shaft-climbs.ts",
      "src/describe.ts",
      "src/steps-height.ts",
      "src/analyze/depends.ts",
      "src/analyze/headroom.ts",
    ])
      expect(core.has(f), f).toBe(true);
    expect([...core].filter((f) => /^src\/(?:lint\/rules|backends|cli)\//.test(f))).toEqual([]);
    expect(core.size).toBeLessThan(files.filter((f) => /^src\/.*\.ts$/.test(f)).length * 0.6);
  }, 30_000);
});
