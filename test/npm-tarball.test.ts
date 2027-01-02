/**
 * What `npm publish` actually ships — asked of npm itself, not of `package.json`.
 *
 * The `files` list is only an input: npm adds `package.json`, `README.md` and
 * `LICENSE` on its own, and drops anything the list names that is not there. So
 * the one honest answer to "is X in the tarball?" is `npm pack --dry-run --json`,
 * which computes the file list `npm publish` would upload without writing a tarball.
 *
 * The case that made this test: `CHANGELOG.md` was never in the tarball. Embedders
 * are told, release after release, to read the new version's "For embedders"
 * paragraph — and an agent doing a dependency bump in a sandbox reads
 * `node_modules`, found no changelog, and had to reverse-engineer 1.41.0 from a
 * tarball diff. The release notes now ship, and README.md says where.
 *
 * Pinned is the set of files at the package ROOT, exactly: one added or dropped is a
 * change to what every consumer installs, and should be a decision made here, not a
 * side effect of a `files` edit. `dist/` and `examples/` are left to their own
 * tests: `dist/` exists only after `npm run build` (CI's shards run this suite without one, its builds job with one),
 * and the examples are covered by the golden suites.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { npmPrinted, packedList } from "./helpers/npm-pack.js";

interface PackEntry {
  path: string;
  size: number;
}

/** The file list `npm publish` would upload, from npm itself. */
function packedFiles(): PackEntry[] {
  // `--ignore-scripts`: the dry run must not build or test. Windows needs a shell to
  // run `npm.cmd`; the arguments are fixed literals, so nothing is interpolated.
  const r = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: resolve("."),
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (r.status !== 0) throw new Error(`npm pack --dry-run failed (${r.status}):\n${r.stderr}`);
  const out = packedList<{ name: string; files: PackEntry[] }>(r.stdout);
  expect(out).toHaveLength(1); // the root package only, never a workspace
  const [pkg] = out;
  if (pkg === undefined) throw new Error("npm pack --dry-run --json listed no package");
  expect(pkg.name).toBe("@chanmeng666/archlang");
  return pkg.files;
}

describe("npm pack --json, in either shape npm prints", () => {
  it("reads npm 10's array and npm 12's object, as each printed them, as the same list", () => {
    for (const [file, ids] of [
      ["pack-one", ["@scope/a@1.0.0"]],
      ["pack-two", ["@scope/a@1.0.0", "b@1.0.0"]],
    ] as const) {
      const ten = packedList<{ id: string }>(npmPrinted(`${file}.npm-10`));
      expect(ten.map((p) => p.id)).toEqual(ids);
      expect(packedList(npmPrinted(`${file}.npm-12`))).toEqual(ten);
    }
  });

  it("keeps an empty answer visible to the count", () => {
    for (const none of ["[]", "{}"]) expect(packedList(none)).toHaveLength(0);
  });
});

describe("npm tarball (npm pack --dry-run)", () => {
  const files = packedFiles();
  const paths = files.map((f) => f.path.replace(/\\/g, "/"));

  it("ships exactly these files at the package root", () => {
    const root = paths.filter((p) => !p.includes("/")).sort();
    expect(root).toEqual([
      "CHANGELOG.md",
      "LICENSE",
      "README.md",
      "THIRD-PARTY-NOTICES.md",
      "llms-full.txt",
      "package.json",
      "spec.llm.md",
    ]);
  });

  it("ships nothing outside the root files, dist/, examples/ and the skills", () => {
    const strays = paths.filter(
      (p) => p.includes("/") && !/^(dist|examples)\//.test(p) && !/^skills\/[a-z0-9-]+\/SKILL\.md$/.test(p),
    );
    expect(strays).toEqual([]);
    // The umbrella skill ships beside the task skills it lists; the root holds no SKILL.md.
    expect(paths).toContain("skills/archlang/SKILL.md");
    expect(paths.filter((p) => p.startsWith("skills/")).length).toBeGreaterThan(1);
    // The README and the 3D and web component READMEs send an offline reader here.
    expect(paths).toContain("examples/write-an-extension.md");
  });

  // test:dist runs this file after building. The source-only shards have no dist/.
  it.skipIf(!existsSync(resolve("dist/index.js")))("the editor error catalogue contains no drawing functions", () => {
    const js = readFileSync("dist/error-catalog.js", "utf8");
    const map: { sources: string[] } = JSON.parse(readFileSync("dist/error-catalog.js.map", "utf8"));
    expect(js).toContain("W_FURNITURE_OVERLAP");
    expect(js).not.toMatch(/\bfunction\s+draw\w*\s*\(/);
    expect(map.sources.some((path) => path.endsWith("/src/error-catalog/furniture-checks.ts"))).toBe(true);
    expect(map.sources.filter((path) => /\/elements\/(?:glyphs?-|fixtures-glyphs)/.test(path))).toEqual([]);
  });

  it("keeps dist/error-catalog.js and its map out of the tarball", () => {
    // Built for the repository's playground alone (card RM0.7, tsup.config.ts): no `exports` entry
    // names it, so nothing in the package can load it. The exclusion is pinned in `files`, which
    // this suite can read without a build, and in npm's own list, which names dist/ only after one.
    const pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as { files: string[] };
    expect(pkg.files).toContain("!dist/error-catalog.js");
    expect(pkg.files).toContain("!dist/error-catalog.js.map");
    expect(paths.filter((p) => p.startsWith("dist/error-catalog"))).toEqual([]);
  });

  it("keeps dist/compile-path.js, dist/describe-path.js, dist/inspect-path.js, dist/first-use-path.js, dist/actions-path.js, dist/lint-path.js, dist/resolve-full.js, dist/pdf-path.js, dist/site-keeps-path.js, dist/keep-measures-path.js, dist/edit-advice-path.js, dist/opening-measure.js, dist/scene-annotations.js, dist/roof-dormer-tools.js and their maps out of the tarball, and nothing the package loads", () => {
    // Build entries for the repository's playground alone (cards RM0.7f, RM9.285, EB.2, 3.18 and 3.19b and backlog U.18, tsup.config.ts):
    // each holds only imports and exports, no `exports` entry names it and nothing imports it.
    // Their chunks are imported by dist/index.js too, so they must ship. Checked from the sources,
    // which this suite can read without a build: the `files` negations are exactly the
    // playground-only builds,
    // so none can drop a chunk; and every file package.json points a consumer at is built by a
    // tsup entry and excluded by no negation.
    const pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
      files: string[];
      exports: Record<string, { types: string; import: string }>;
      bin: Record<string, string>;
      main: string;
      types: string;
    };
    const negations = pkg.files.filter((f) => f.startsWith("!"));
    expect(negations.sort()).toEqual(
      [
        "!dist/compile-path.js",
        "!dist/compile-path.js.map",
        "!dist/describe-path.js",
        "!dist/describe-path.js.map",
        "!dist/inspect-path.js",
        "!dist/inspect-path.js.map",
        "!dist/first-use-path.js",
        "!dist/first-use-path.js.map",
        "!dist/actions-path.js",
        "!dist/actions-path.js.map",
        "!dist/lint-path.js",
        "!dist/lint-path.js.map",
        "!dist/resolve-full.js",
        "!dist/resolve-full.js.map",
        "!dist/pdf-path.js",
        "!dist/pdf-path.js.map",
        "!dist/site-keeps-path.js",
        "!dist/site-keeps-path.js.map",
        "!dist/keep-measures-path.js",
        "!dist/keep-measures-path.js.map",
        "!dist/edit-advice-path.js",
        "!dist/edit-advice-path.js.map",
        "!dist/opening-measure.js",
        "!dist/opening-measure.js.map",
        "!dist/scene-annotations.js",
        "!dist/scene-annotations.js.map",
        "!dist/roof-dormer-tools.js",
        "!dist/roof-dormer-tools.js.map",
        "!dist/error-catalog.js",
        "!dist/error-catalog.js.map",
        "!dist/text-cuts.js",
        "!dist/text-cuts.js.map",
      ].sort(),
    );
    const tsup = readFileSync(resolve("tsup.config.ts"), "utf8");
    const list = (re: RegExp) => [...(re.exec(tsup)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1] as string);
    const entries = list(/\n {2}entry: \[([^\]]*)\]/);
    const dtsEntries = list(/\n {2}dts: \{ entry: \[([^\]]*)\]/);
    const BUILD_ONLY = [
      "compile-path",
      "describe-path",
      "inspect-path",
      "first-use-path",
      "actions-path",
      "lint-path",
      "resolve-full",
      "pdf-path",
      "site-keeps-path",
      "keep-measures-path",
      "edit-advice-path",
      "opening-measure",
      "roof-dormer-tools",
    ];
    // The playground's own copy of the annotations, one file from a build of its own (RM9.926): no entry of the list.
    expect(tsup).toContain('entry: { "scene-annotations": "src/scene-annotations.ts" }');
    expect(dtsEntries).not.toContain("src/scene-annotations.ts");
    expect(paths.filter((p) => p.startsWith("dist/scene-annotations"))).toEqual([]);
    for (const buildOnly of BUILD_ONLY.map((name) => `src/${name}.ts`)) {
      expect(entries).toContain(buildOnly);
      expect(dtsEntries, `no declaration file for the build-only entry ${buildOnly}`).not.toContain(buildOnly);
    }
    // `./dist/cli/link.js` ← `src/cli/link.ts`, `./dist/index.d.ts` ← a dts entry `src/index.ts`.
    const source = (target: string) => target.replace(/^\.?\/?dist\//, "src/").replace(/(\.d)?\.js$|\.d\.ts$/, ".ts");
    const targets = [
      ...Object.values(pkg.exports).flatMap((e) => [e.import, e.types]),
      ...Object.values(pkg.bin),
      pkg.main,
      pkg.types,
    ];
    for (const target of targets) {
      const rel = target.replace(/^\.\//, "");
      expect(rel, `${target} is under dist/`).toMatch(/^dist\//);
      expect(negations, `${target} is not excluded from the tarball`).not.toContain(`!${rel}`);
      const from = target.endsWith(".d.ts") ? dtsEntries : entries;
      expect(from, `${target} is built by a tsup entry`).toContain(source(target));
    }
    expect(targets.map((t) => t.replace(/^\.\//, ""))).toContain("dist/cli/link.js");
    expect(paths.filter((p) => BUILD_ONLY.some((name) => p.startsWith(`dist/${name}`)))).toEqual([]);
    // After a build (`npm run test:dist`, in CI's builds job and the release), npm's own list: every chunk the
    // package's entries (the `.js` targets above, read from package.json) import ships.
    const builtEntries = [...new Set(targets.map((t) => t.replace(/^\.\//, "")))].filter(
      (p) => p.endsWith(".js") && paths.includes(p),
    );
    if (existsSync(resolve("dist/index.js"))) expect(builtEntries).toContain("dist/cli/link.js");
    for (const entry of builtEntries) {
      const text = readFileSync(resolve(entry), "utf8");
      for (const m of text.matchAll(/^import\s(?:[^;]*?from\s*)?"((?:\.\.?\/)+chunk-[\w-]+\.js)";?$/gm)) {
        const file = posix.normalize(posix.join(posix.dirname(entry), m[1] as string));
        expect(paths, `${entry} imports ${file}, which must ship`).toContain(file);
      }
    }
  });

  it("ships the whole CHANGELOG.md, byte for byte", () => {
    // Not a trimmed copy: a bump that skips several minors needs every entry between.
    const entry = files.find((f) => f.path === "CHANGELOG.md");
    expect(entry?.size).toBe(readFileSync(resolve("CHANGELOG.md")).length);
  });

  it("README.md says where the release notes live, in the package and on the web", () => {
    const readme = readFileSync(resolve("README.md"), "utf8");
    // `.includes` rather than `toContain`: a miss would otherwise print all 120KB of README.
    for (const where of [
      "node_modules/@chanmeng666/archlang/CHANGELOG.md",
      "https://github.com/ChanMeng666/archlang/blob/main/CHANGELOG.md",
    ]) {
      expect(readme.includes(where), `README.md names ${where}`).toBe(true);
    }
  });
});
