/**
 * The optional packages are opaque to a consumer's bundler, in the form that ships (#2728).
 *
 * The core loads `pdfkit`, `@resvg/resvg-js`, `clipper2-wasm` and the CJK font package only when one
 * is needed, and an app may have none of them. Vite resolves every `import()` whose name is a plain
 * string, `@vite-ignore` or not: its dev server refused the page over `clipper2-wasm`. The source
 * had `"clipper2-wasm" as string`, but the build drops the cast. `src/optional-import.ts` names
 * each package by a constant instead, as `src/backends/font.ts` does.
 *
 * What these tests pin, on BUILT output, which is what a bundler reads:
 *  - each loader built as tsup builds it, and minified as an app may build it, has no `import()`
 *    that holds one of the names, so a build that folds the constant back fails here;
 *  - no `dist/*.js` file has one either (skipped when there is no `dist/`).
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const HAS_DIST = existsSync(join(DIST, "index.js"));
const NAMES = ["clipper2-wasm", "pdfkit", "@resvg/resvg-js", "@chanmeng666/archlang-font-cjk"];

/** Every `import(…)` in `code` that names an optional package as a plain string. */
function namedImports(code: string): string[] {
  const re = /\bimport\s*\((?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*(["'`])([^"'`]+)\1/g;
  return [...code.matchAll(re)].map((m) => m[2]!).filter((name) => NAMES.includes(name));
}

describe("the optional imports as a bundler reads them (#2728)", () => {
  it("the scanner sees the form Vite resolves, and not a constant", () => {
    // 1.83.0's dist, verbatim.
    const shipped = `const mod = await import(
        /* webpackIgnore: true */
        /* @vite-ignore */
        "clipper2-wasm"
      );`;
    expect(namedImports(shipped)).toEqual(["clipper2-wasm"]);
    expect(namedImports("import('pdfkit');import(`@resvg/resvg-js`)")).toEqual(["pdfkit", "@resvg/resvg-js"]);
    expect(namedImports('load("pdfkit"); import(name); import("node:fs")')).toEqual([]);
  });

  it.each(["src/geometry/clipper.ts", "src/backends/png.ts", "src/export/pdf.ts", "src/backends/font.ts"])(
    "%s, built and minified",
    async (entry) => {
      for (const minify of [false, true]) {
        const out = await build({
          entryPoints: [join(ROOT, entry)],
          bundle: true,
          platform: "node",
          format: "esm",
          target: "es2022",
          external: NAMES,
          minify,
          write: false,
          logLevel: "silent",
        });
        const code = out.outputFiles[0]!.text;
        expect(NAMES.some((name) => code.includes(name))).toBe(true);
        expect(namedImports(code)).toEqual([]);
      }
    },
    30_000,
  );
});

describe.skipIf(!HAS_DIST)("the built dist/ (#2728; needs `npm run build`)", () => {
  it("no dist/*.js file has an import() that names an optional package", () => {
    const found = readdirSync(DIST, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".js"))
      .flatMap((f) => namedImports(readFileSync(join(DIST, f), "utf8")).map((name) => `${f}: ${name}`));
    expect(found).toEqual([]);
  });
});
