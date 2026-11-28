/**
 * The bundled-font lookup is opaque to a consumer's bundler, in the form that ships (backlog BND.1).
 *
 * `bundledFontPath()` (`src/backends/font.ts`) finds Roboto next to the emitted chunk under Node. A
 * browser bundler that imports the core reads `new URL(<string>, import.meta.url)` on the global
 * `URL` as an asset to resolve and copy: Next.js 15.5 `next dev --turbopack` constant-folds
 * `"./assets/" + file`, copies the font into the client output, and fails the whole page with
 * `Module not found: Can't resolve '../../assets/fonts/Roboto-Regular.ttf'` on the source-layout
 * candidate. A split string literal is no defence: the core's own build folds it back. So the lookup
 * builds its URLs with `url.URL` off the ignored `node:url` namespace, which Turbopack 15.5, webpack 5.113 and Vite 6.4 do not trace.
 *
 * What these tests pin, on the BUILT output and not on `src/` text (the build is what a consumer
 * reads, and what folded the split literal):
 *  - `src/backends/font.ts` built as tsup builds it (esbuild, tsup's target) has no global
 *    `new URL(…, import.meta.url)`, and its lookup still names both layouts;
 *  - every `dist/*.js` file has none either, and the dist chunk that holds the lookup builds its
 *    URLs on the namespace (skipped when there is no `dist/`; CI's build job runs this file after
 *    `npm run build`);
 *  - under Node the font is still found from `dist/assets` (the shipped layout, through `toPdf`
 *    imported from `dist/index.js`) and from the repository source (`assets/fonts`).
 * The consumer builds themselves (Turbopack, webpack, Vite) are recorded in the PR that made this.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { bundledFontPath } from "../src/backends/font.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const HAS_DIST = existsSync(join(DIST, "index.js"));
const FONT_FILE = '"Roboto-Regular.ttf"';

/** The JS target tsup builds the core for, read from `tsup.config.ts`. */
function tsupTarget(): string {
  const m = /const TARGET = "([^"]+)"/.exec(readFileSync(join(ROOT, "tsup.config.ts"), "utf8"));
  if (!m?.[1]) throw new Error("tsup.config.ts declares no TARGET");
  return m[1];
}

/** The argument text of the call whose `(` is at `open`, up to its matching `)`. */
function callArgs(code: string, open: number): string {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")" && --depth === 0) return code.slice(open + 1, i);
  }
  return code.slice(open + 1);
}

/**
 * Every `new URL(…)` on the GLOBAL constructor whose arguments read `import.meta.url`: the form a
 * bundler resolves as an asset. `new url.URL(…)` (a member of some namespace) is not one.
 */
function globalUrlAssets(code: string): string[] {
  const out: string[] = [];
  const re = /new\s+URL\s*\(/g;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    const before = m.index > 0 ? code[m.index - 1]! : "";
    if (/[\w$.]/.test(before)) continue;
    const args = callArgs(code, m.index + m[0].length - 1);
    if (args.includes("import.meta.url")) out.push(`new URL(${args})`);
  }
  return out;
}

/** The text of the lookup, from the font's file name to the `throw` after the loop. */
function lookupBody(code: string): string {
  const at = code.indexOf(FONT_FILE);
  if (at < 0) return "";
  const end = code.indexOf("could not be located", at);
  return code.slice(at, end < 0 ? at + 600 : end);
}

/** What a built lookup must look like: both layouts, each through a namespace's `URL`. */
function expectOpaqueLookup(code: string): void {
  const body = lookupBody(code);
  expect(body, "the built output holds the font lookup").not.toBe("");
  expect(body).toContain('"./assets/"');
  expect(body).toContain('"../../assets/fonts/"');
  expect(body).toMatch(/new [\w$]+\.URL\(/);
  expect(body).toContain("import.meta.url");
  expect(globalUrlAssets(code)).toEqual([]);
}

describe("the font lookup as a bundler reads it (BND.1)", () => {
  it("the scanner sees the form Turbopack resolves, and not the namespace form", () => {
    // 1.69.0's dist, verbatim: Turbopack failed on the second line.
    const shipped = `const candidates = [
    new URL("./assets/" + file, import.meta.url),
    new URL("../../assets/fonts/" + file, import.meta.url)
  ];`;
    expect(globalUrlAssets(shipped)).toHaveLength(2);
    expect(globalUrlAssets("new n.URL(r + t, import.meta.url); new URL(x); renewURL(import.meta.url)")).toEqual([]);
  });

  it("src/backends/font.ts built as tsup builds it", async () => {
    const out = await build({
      entryPoints: [join(ROOT, "src/backends/font.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: tsupTarget(),
      write: false,
      logLevel: "silent",
    });
    expect(out.errors).toEqual([]);
    expectOpaqueLookup(out.outputFiles[0]!.text);
  }, 30_000);
});

describe.skipIf(!HAS_DIST)("the built dist/ (BND.1; needs `npm run build`)", () => {
  const files = HAS_DIST
    ? readdirSync(DIST, { recursive: true, encoding: "utf8" })
        .map((f) => f.replaceAll("\\", "/"))
        .filter((f) => f.endsWith(".js"))
    : [];

  it("no dist/*.js file has a global new URL(…, import.meta.url)", () => {
    const found = files.flatMap((f) =>
      globalUrlAssets(readFileSync(join(DIST, f), "utf8")).map((call) => `${f}: ${call}`),
    );
    expect(found).toEqual([]);
  });

  it("the dist chunk that holds the lookup builds its URLs on the node:url namespace", () => {
    const holders = files.filter((f) => readFileSync(join(DIST, f), "utf8").includes(FONT_FILE));
    expect(holders).toHaveLength(1);
    expectOpaqueLookup(readFileSync(join(DIST, holders[0]!), "utf8"));
  });

  it("under Node, the shipped build finds the font in dist/assets", async () => {
    const core = (await import(pathToFileURL(join(DIST, "index.js")).href)) as typeof import("../src/index.js");
    let pdf: Uint8Array;
    try {
      pdf = await core.toPdf(
        core.compile('plan "F" {\n  units mm\n  room id=a at (0,0) size 3000x3000 label "A"\n}\n').scene!,
      );
    } catch (e) {
      // pdfkit is an optional dependency: absent, skip visibly here and fail under CI.
      if (!process.env.CI && /optional dependency 'pdfkit'/.test(String(e))) {
        console.warn("font-url-bundlers: pdfkit is not installed; the dist/assets lookup was not exercised");
        return;
      }
      throw e;
    }
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe("%PDF-");
    expect(existsSync(join(DIST, "assets", "Roboto-Regular.ttf"))).toBe(true);
  }, 60_000);
});

describe("the repository source layout", () => {
  it("under Node, src/backends/font.ts finds the font in assets/fonts", async () => {
    const p = (await bundledFontPath()).replace(/\\/g, "/");
    expect(p.endsWith("/assets/fonts/Roboto-Regular.ttf")).toBe(true);
    expect(existsSync(p)).toBe(true);
  });
});
