/**
 * `EXAMPLE_ROWS` (playground/src/examples.ts), read from plain Node: the one parser of the table
 * that decides which plans have a static page at `https://playground.archlang.uk/examples/<name>.html`.
 *
 * That file is a TypeScript module full of Vite `?raw` import specifiers, so it cannot be
 * imported from Node, but its table is declared literal and uniformly shaped for exactly this
 * reason. Three builds read it through this module: `gen-static.mjs` (the pages, the sitemap and
 * the plan gallery), `docs-site/sync-docs.mjs` (the docs host's links to those pages) and the
 * playground's e2e. `test/playground-examples-rows.test.ts` parses it with its own copy of the
 * pattern and fails if the two copies differ, so a parser that drifted cannot pass over a table
 * the build reads differently.
 *
 * The optional trailing comma in the pattern is not cosmetic: Biome's 120-column formatter breaks
 * these rows across four lines and adds one, so a pattern that demanded `"]` would match zero
 * rows the moment anyone ran `npm run lint:fix`.
 *
 * Plain JavaScript with no package dependency, so a Node build script and the vitest suite import the
 * same function.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PLAYGROUND_ORIGIN } from "../../scripts/gen-permalink.mjs";

/**
 * The showcase set (showcase-redesign ruling SR-D2): the plans the public surfaces show, beside the
 * top-level `examples/*.arch` test corpus. Flat like `examples/` itself, so one non-recursive
 * listing reads it and its component library stays a subdirectory (`lib/`), as `examples/lib/` does.
 */
export const SHOWCASE_DIR = "examples/showcase";

/**
 * `<name>.inline.arch` beside `<name>.arch` is that plan's import-free twin: the same drawing with
 * its `import`ed components pasted in, which is what a host without a World (the docs site's
 * /examples page, its widgets and its `#z=` links) compiles. `test/showcase-coverage.test.ts` holds
 * the twin to that. The playground has a World (card SR8.2), so it compiles the plan's own file.
 */
export const TWIN_SUFFIX = ".inline";

/**
 * The showcase's component library: the modules its plans `import` as `lib/<file>.arch`, which
 * the playground bundles and serves to every `import` it compiles (playground/src/libs.ts, card
 * SR8.2) and `archlang link` compiles links against (src/cli/link.ts `playgroundLibs`).
 */
export const SHOWCASE_LIB_DIR = `${SHOWCASE_DIR}/lib`;

/**
 * The playground's World's files for the checkout at `repo`: every `.arch` file of
 * {@link SHOWCASE_LIB_DIR} keyed `lib/<file>.arch`, in name order (playground/src/bundled-libs.ts).
 *
 * @param {string} repo
 * @returns {Record<string, string>}
 */
export function playgroundLibs(repo) {
  const dir = join(repo, SHOWCASE_LIB_DIR);
  /** @type {Record<string, string>} */
  const files = {};
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith(".arch"))
    .sort()) {
    files[`lib/${f}`] = readFileSync(join(dir, f), "utf8");
  }
  return files;
}

/**
 * The fingerprint of each showcase plan and any additional deferred examples. The keys
 * are basenames and the values SHA-256 in hex of the source with `\n`
 * line ends, by the rule of `playground/src/source-digest.js` `sourceDigest`. The page compares a
 * `#z=` link's or a draft's fingerprint with these, so a showcase plan word for word is known
 * without loading its chunk. Eager examples are already available for exact text comparison.
 *
 * @param {string} repo
 * @param {{ name: string }[]} rows
 * @param {readonly string[]} [extra] Additional top-level names loaded on demand.
 * @returns {Record<string, string>}
 */
export function showcaseDigests(repo, rows, extra = []) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const { name } of rows) {
    const file = exampleFile(repo, name);
    if (!file.startsWith(`${SHOWCASE_DIR}/`) && !extra.includes(name)) continue;
    const src = readFileSync(join(repo, file), "utf8").replace(/\r\n?/g, "\n");
    out[name] = createHash("sha256").update(src, "utf8").digest("hex");
  }
  return out;
}

/** A dotted basename (`drafting-sheets.mono`) is a variant of the plan named before its first dot. */
export const isVariant = (name) => name.includes(".");

const archNames = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".arch") && statSync(join(dir, f)).isFile())
    .map((f) => f.slice(0, -".arch".length))
    .sort();

/**
 * The showcase plans of the checkout at `repo`, by basename, sorted: every `examples/showcase/*.arch`
 * but the import-free twins, theme variants included. Throws when one shares a basename with a
 * top-level example, since every host keys a plan by its basename alone.
 *
 * @param {string} repo
 * @returns {string[]}
 */
export function showcaseNames(repo) {
  const top = new Set(archNames(join(repo, "examples")));
  const names = archNames(join(repo, SHOWCASE_DIR)).filter((n) => !n.endsWith(TWIN_SUFFIX));
  const clash = names.filter((n) => top.has(n));
  if (clash.length > 0) {
    throw new Error(`${SHOWCASE_DIR}: ${clash.join(", ")} shares a basename with a top-level example.`);
  }
  return names;
}

/**
 * Where the plan `name` lives, repo-relative: `examples/<name>.arch`, else
 * `examples/showcase/<name>.arch`. Throws when neither exists.
 *
 * @param {string} repo
 * @param {string} name
 * @returns {string}
 */
export function exampleFile(repo, name) {
  for (const dir of ["examples", SHOWCASE_DIR]) {
    const rel = `${dir}/${name}.arch`;
    if (existsSync(join(repo, rel))) return rel;
  }
  throw new Error(`no examples/${name}.arch or ${SHOWCASE_DIR}/${name}.arch`);
}

/**
 * The file a host without a World compiles for the plan `name`: its import-free twin when it has
 * one ({@link TWIN_SUFFIX}), else {@link exampleFile}. The playground's own surfaces (its gallery,
 * its static pages and their `#z=` links) compile {@link exampleFile} against {@link playgroundLibs}.
 *
 * @param {string} repo
 * @param {string} name
 * @returns {string}
 */
export function standaloneFile(repo, name) {
  const file = exampleFile(repo, name);
  const twin = file.replace(/\.arch$/, `${TWIN_SUFFIX}.arch`);
  return existsSync(join(repo, twin)) ? twin : file;
}

/** @typedef {{ name: string, label: string, group: string, blurb: string }} ExampleRow */

/** The table's file, relative to the repo root. */
export const EXAMPLES_TS = "playground/src/examples.ts";

/** Where the static example pages are served: the one origin, `src/cli/share-codec.mjs`. */
export { PLAYGROUND_ORIGIN };

/**
 * The rows out of the text of `examples.ts`, in table order. Throws when the table lost its
 * shape: every caller is a build that must stop rather than publish without it.
 *
 * @param {string} src
 * @returns {ExampleRow[]}
 */
export function parseExampleRows(src) {
  const block = /const EXAMPLE_ROWS = \[([\s\S]*?)\n\] as const;/.exec(src);
  if (!block) {
    throw new Error(
      `${EXAMPLES_TS} no longer declares \`const EXAMPLE_ROWS = [ … ] as const;\` as a ` +
        "literal table. That table is the single source of the menu, the static example pages and the sitemap; " +
        "restore the shape, or update this parser and test/playground-examples-rows.test.ts together.",
    );
  }
  const rows = [...block[1].matchAll(/\[\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"((?:[^"\\]|\\.)*)"\s*,?\s*\]/g)].map(
    (m) => ({ name: m[1], label: m[2], group: m[3], blurb: m[4] }),
  );
  if (rows.length === 0) throw new Error(`${EXAMPLES_TS}: EXAMPLE_ROWS parsed to zero rows.`);
  return rows;
}

/**
 * The rows of the checkout at `repo` (its root directory).
 *
 * @param {string} repo
 * @returns {ExampleRow[]}
 */
export function readExampleRows(repo) {
  return parseExampleRows(readFileSync(join(repo, EXAMPLES_TS), "utf8"));
}

/**
 * The row a first, unshared, unsaved visit opens (`DEFAULT_EXAMPLE`), out of the text of
 * `examples.ts`: the row named by its `const DEFAULT_EXAMPLE_NAME = "…";` (card RM9.232), which
 * `examples.ts` itself looks up the same way. Throws when the constant lost its shape or names no
 * row, as {@link parseExampleRows} does.
 *
 * @param {string} src
 * @returns {ExampleRow}
 */
export function parseDefaultExampleRow(src) {
  const m = /\nconst DEFAULT_EXAMPLE_NAME = "([^"]+)";\n/.exec(src);
  if (!m) {
    throw new Error(
      `${EXAMPLES_TS} no longer declares \`const DEFAULT_EXAMPLE_NAME = "…";\`: the plan a first visit ` +
        "opens. Restore the shape, or update this parser and its readers together.",
    );
  }
  const row = parseExampleRows(src).find((r) => r.name === m[1]);
  if (!row) throw new Error(`${EXAMPLES_TS}: DEFAULT_EXAMPLE_NAME "${m[1]}" names no EXAMPLE_ROWS row.`);
  return row;
}

/**
 * The default row of the checkout at `repo` ({@link parseDefaultExampleRow}).
 *
 * @param {string} repo
 * @returns {ExampleRow}
 */
export function readDefaultExampleRow(repo) {
  return parseDefaultExampleRow(readFileSync(join(repo, EXAMPLES_TS), "utf8"));
}

/**
 * The static page of the example `name`: `html_handling: "none"` makes the `.html` part of the URL.
 *
 * @param {string} name
 * @returns {string}
 */
export const examplePageUrl = (name) => `${PLAYGROUND_ORIGIN}/examples/${name}.html`;

/**
 * `name → its static page's URL` for every row, in table order: what the docs host links. A plan
 * with no row has no entry, so a card can link a static page only when one is published.
 *
 * @param {ExampleRow[]} rows
 * @returns {Record<string, string>}
 */
export function examplePageLinks(rows) {
  return Object.fromEntries(rows.map((r) => [r.name, examplePageUrl(r.name)]));
}

/**
 * Where the row `name` sits: the rows before and after it in table order (null at either end),
 * and the other rows of its group, in table order.
 *
 * @param {ExampleRow[]} rows
 * @param {string} name
 * @returns {{ prev: ExampleRow | null, next: ExampleRow | null, siblings: ExampleRow[] }}
 */
export function rowNeighbours(rows, name) {
  const i = rows.findIndex((r) => r.name === name);
  if (i < 0) throw new Error(`${EXAMPLES_TS}: no row named ${JSON.stringify(name)}.`);
  const row = rows[i];
  return {
    prev: i > 0 ? rows[i - 1] : null,
    next: i < rows.length - 1 ? rows[i + 1] : null,
    siblings: rows.filter((r) => r.group === row.group && r.name !== name),
  };
}
